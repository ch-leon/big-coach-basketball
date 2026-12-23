// src/match/hoops/view/anim.ts — what each body on the court is doing, read from the
// snapshot: the pure animation-state selector behind the art. Given a player, the tick
// on screen and the moments just gone (the last make, steal, rebound…), it picks his
// animation, its frame and how high he is off the floor; the ball's bounce, the way he
// faces, the crowd's mood and the net's frame come from here too. Nothing here draws,
// and nothing allocates when handed an `out`, so the scene calls it every frame.
//
// It only reads the match: same snapshot and history, same picture, after a seek too.
import { TICK_S } from '../../core/engine';
import { attackDir, hoopOf, zoneOf, type Dir, type Side } from '../court';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import type { HoopsAnim, View } from './art/players';
import type { Mood } from './art/crowd';
import { NET, type NetFrame } from './art/hoop';

/** The view's timings and heights (seconds, m/s, metres). They move the picture only, never the match. */
export const ANIM = {
  /** Faster than this, a body runs. */
  runSpeed: 1.1,
  /** A stride (two steps) covers this far; a run never cycles slower than `minCycles` a second. */
  strideM: 1.7,
  minCycles: 1.3,
  /** Dribbles a second standing, and more per m/s on the move. */
  dribbleRate: 1.8,
  dribblePerMs: 0.3,
  /** How long the scorer (and the passer who set it up) celebrates, the stealer lunges, a rebounder comes down with it. */
  celebrate: 1.6,
  steal: 0.5,
  reboundCatch: 0.35,
  /** The passer's wind and release. */
  passWind: 0.08,
  passRelease: 0.3,
  /** The nearest defender this close to a shooter goes up at him. */
  contestM: 2.2,
  /** A shooter's gather: crouched, then rising for the last `rise` of it. */
  gather: 0.35,
  rise: 0.2,
  /** Jump heights, metres, and how long each takes to come down. */
  jumpShot: 0.55,
  layup: 0.7,
  dunk: 0.85,
  rebound: 0.75,
  contest: 0.4,
  hop: 0.22,
  fall: 0.45,
  /** The crowd stays up this long after a basket, and after a steal. */
  cheerMake: 2.2,
  cheerSteal: 1.4,
  /** The net's swish, and the rim's rattle on a miss. */
  swish: 0.6,
  rattle: 0.45,
} as const;

/** The latest of each kind of moment, up to the tick on screen. Ticks are -Infinity when there has been none lately. */
export interface Moments {
  makeTick: number;
  makePlayer: number;
  makeSide: Side;
  makeAssist: number;
  makePoints: number;
  missTick: number;
  missSide: Side;
  stealTick: number;
  stealPlayer: number;
  stealSide: Side;
  reboundTick: number;
  reboundPlayer: number;
}

export function emptyMoments(): Moments {
  return { makeTick: -Infinity, makePlayer: -1, makeSide: 'home', makeAssist: -1, makePoints: 0, missTick: -Infinity, missSide: 'home', stealTick: -Infinity, stealPlayer: -1, stealSide: 'home', reboundTick: -Infinity, reboundPlayer: -1 };
}

/** How far back the moments look, ticks. */
const LOOK_BACK = Math.ceil(4 / TICK_S);

/** Fill `out` from the event history: the newest make, miss, steal and rebound at or before `upTo`. */
export function readMoments(history: readonly HoopsEvent[], upTo: number, out: Moments): Moments {
  out.makeTick = out.missTick = out.stealTick = out.reboundTick = -Infinity;
  out.makePlayer = out.makeAssist = out.stealPlayer = out.reboundPlayer = -1;
  out.makePoints = 0;
  let need = 4;
  for (let k = history.length - 1; k >= 0 && need > 0; k--) {
    const e = history[k]!;
    if (e.tick > upTo) continue;
    if (e.tick < upTo - LOOK_BACK) break;
    if (e.kind === 'make' && out.makeTick === -Infinity) {
      out.makeTick = e.tick;
      out.makePlayer = e.player ?? -1;
      out.makeSide = e.side;
      out.makeAssist = e.assist ?? -1;
      out.makePoints = e.points ?? 2;
      need--;
    } else if (e.kind === 'miss' && out.missTick === -Infinity) {
      out.missTick = e.tick;
      out.missSide = e.side;
      need--;
    } else if (e.kind === 'steal' && out.stealTick === -Infinity) {
      out.stealTick = e.tick;
      out.stealPlayer = e.player ?? -1;
      out.stealSide = e.side;
      need--;
    } else if (e.kind === 'rebound' && out.reboundTick === -Infinity) {
      out.reboundTick = e.tick;
      out.reboundPlayer = e.player ?? -1;
      need--;
    }
  }
  return out;
}

export interface AnimPick {
  anim: HoopsAnim;
  frame: number;
  /** Metres off the floor (a jump). */
  lift: number;
  /** Faces the hoop he attacks (true), the ball (false), or where he is going (null). */
  faceHoop: boolean | null;
}

export const newPick = (): AnimPick => ({ anim: 'idle', frame: 0, lift: 0, faceHoop: null });

export interface AnimContext {
  snap: HoopsSnapshot;
  /** The tick on screen, with its fraction. */
  time: number;
  moments: Moments;
}

/** Per player, kept by the scene between frames. */
export interface Motion {
  /** Metres a second. */
  speed: number;
  /** Strides (or dribbles) so far: the fraction picks the frame. */
  cycle: number;
  /** Seconds he has been gathering a shot, or -1 when he isn't. */
  gather: number;
}

const set = (out: AnimPick, anim: HoopsAnim, frame: number, lift = 0, faceHoop: boolean | null = null): AnimPick => {
  out.anim = anim;
  out.frame = frame;
  out.lift = lift;
  out.faceHoop = faceHoop;
  return out;
};

/** Seconds from `tick` to the time on screen `t`. */
const since = (t: number, tick: number): number => (t - tick) * TICK_S;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const frac = (v: number): number => v - Math.floor(v);
/** Up and down over `s` seconds: 0 → 1 → 0. */
const arc = (t: number, s: number): number => Math.sin(Math.PI * clamp01(t / s));

/** The dribble frame for a point in the bounce (0 at the hand, ½ on the floor). */
export function dribbleFrame(cycle: number): number {
  const u = frac(cycle);
  return u < 0.15 ? 0 : u < 0.35 ? 1 : u < 0.6 ? 2 : u < 0.85 ? 3 : 0;
}

/** How high the dribbled ball is, as a fraction of the hand's height. */
export function dribbleHeight(cycle: number): number {
  return 1 - Math.sin(Math.PI * frac(cycle));
}

/** The run cycle's frame. */
export const runFrame = (cycle: number): number => Math.floor(frac(cycle) * 4) % 4;

/** How fast a body's cycle turns, cycles a second, for its animation and speed. */
export function cycleRate(anim: HoopsAnim, speed: number): number {
  if (anim === 'dribble') return ANIM.dribbleRate + ANIM.dribblePerMs * speed;
  if (anim === 'run') return Math.max(ANIM.minCycles, speed / ANIM.strideM);
  return 0.9;
}

/** The defender nearest a shooter (gathering or just released), if one is within `contestM`; else -1. */
export function contester(s: HoopsSnapshot): number {
  const shooter = s.ball.kind === 'shot' ? s.ball.shooter : s.phase === 'shot' && s.ball.kind === 'held' ? s.ball.by : -1;
  if (shooter < 0) return -1;
  const sp = s.players[shooter]!;
  let best = -1;
  let bd: number = ANIM.contestM;
  for (const p of s.players) {
    if (p.side === sp.side) continue;
    const d = Math.hypot(p.at.x - sp.at.x, p.at.y - sp.at.y);
    if (d < bd) {
      bd = d;
      best = p.id;
    }
  }
  return best;
}

/** A finish at the rim that goes down as a dunk: made, and a big man or a fast break. */
export function isDunk(s: HoopsSnapshot): boolean {
  const b = s.ball;
  if (b.kind !== 'shot' || b.zone !== 'rim' || !b.made) return false;
  const pos = s.players[b.shooter]!.pos;
  return b.fast || pos === 'C' || pos === 'PF';
}

/**
 * Pick player `i`'s animation. In order: full time, celebrating a basket, shooting
 * (gather, release, follow-through; a layup or a dunk at the rim), contesting a shot,
 * stealing, rebounding (and the tip), passing, with the ball (dribbling or holding it),
 * running, in a defensive stance, and standing.
 */
export function pickAnim(i: number, motion: Motion, ctx: AnimContext, out: AnimPick): AnimPick {
  const s = ctx.snap;
  const p = s.players[i]!;
  const m = ctx.moments;
  const t = ctx.time;
  const slow = Math.floor(t * TICK_S * 2.5 + i * 0.37) % 2;
  const b = s.ball;

  if (s.phase === 'over') {
    const won = s.score[p.side] > s.score[p.side === 'home' ? 'away' : 'home'];
    if (won) {
      const beat = Math.floor(t * TICK_S * 3 + i * 0.5) % 2;
      return set(out, 'celebrate', beat, beat === 0 ? ANIM.hop * arc(frac(t * TICK_S * 1.5 + i * 0.3), 1) : 0);
    }
    return set(out, 'idle', slow);
  }

  const sm = since(t, m.makeTick);
  if (sm >= 0 && sm < ANIM.celebrate && (i === m.makePlayer || i === m.makeAssist)) {
    const beat = Math.floor(sm * 4) % 2;
    return set(out, 'celebrate', i === m.makePlayer ? beat : 1, beat === 0 ? ANIM.hop * arc(frac(sm * 2), 1) : 0);
  }

  // The shooter: the gather with the ball, then the flight.
  if (s.phase === 'shot' && b.kind === 'held' && b.by === i) {
    const rim = zoneOf(p.at, attackDir(p.side)) === 'rim';
    const g = motion.gather < 0 ? 0 : motion.gather;
    const rising = clamp01((g - (ANIM.gather - ANIM.rise)) / ANIM.rise);
    if (rim) return set(out, 'layup', 0, ANIM.layup * 0.5 * rising, true);
    return set(out, 'jumpShot', rising > 0.5 ? 1 : 0, ANIM.jumpShot * Math.sin((Math.PI / 2) * rising), true);
  }
  if (b.kind === 'shot' && b.shooter === i) {
    const e = since(t, b.t0);
    if (b.zone === 'rim') {
      const dunk = isDunk(s);
      const h = dunk ? ANIM.dunk : ANIM.layup;
      // Up from half height at the release, the top just after, down by `fall`.
      const lift = e < 0.15 ? h * (0.5 + 0.5 * clamp01(e / 0.15)) : h * Math.cos((Math.PI / 2) * clamp01((e - 0.15) / ANIM.fall));
      if (dunk) return set(out, 'dunk', e < 0.18 ? 0 : 1, lift, true);
      return set(out, 'layup', e < 0.2 ? 1 : 2, lift, true);
    }
    if (e < 0.6) return set(out, 'jumpShot', e < 0.16 ? 1 : 2, ANIM.jumpShot * Math.cos((Math.PI / 2) * clamp01(e / 0.4)), true);
  }

  if (contester(s) === i) {
    const e = b.kind === 'shot' ? since(t, b.t0) : 0;
    if (b.kind !== 'shot' || e < 0.6) return set(out, 'contest', e > 0.12 ? 1 : 0, ANIM.contest * arc(e + 0.15, 0.6), false);
  }

  const st = since(t, m.stealTick);
  if (st >= 0 && st < ANIM.steal && i === m.stealPlayer) return set(out, 'steal', st < ANIM.steal / 2 ? 0 : 1, 0, false);
  if (b.kind === 'pass' && b.by === i && (t - b.t0) / b.ticks > 0.55) return set(out, 'steal', 0, 0, false);

  if (b.kind === 'loose' && b.chaser === i && s.phase === 'rebound' && s.ballLift > 1.5) {
    const d = Math.hypot(s.ballAt.x - p.at.x, s.ballAt.y - p.at.y);
    if (d < 2.2) return set(out, 'rebound', 0, ANIM.rebound * clamp01((s.ballLift - 1.3) / 1.4), false);
  }
  const sr = since(t, m.reboundTick);
  if (sr >= 0 && sr < ANIM.reboundCatch && i === m.reboundPlayer) return set(out, 'rebound', 1, ANIM.rebound * 0.6 * (1 - sr / ANIM.reboundCatch), false);
  if (b.kind === 'toss' && p.job === 'jump') {
    const u = clamp01((t - b.t0) / b.ticks);
    return set(out, 'rebound', u > 0.85 ? 1 : 0, ANIM.rebound * clamp01((u - 0.45) / 0.45), false);
  }

  if (b.kind === 'pass' && b.passer === i) {
    const e = since(t, b.t0);
    if (e < ANIM.passRelease) return set(out, 'pass', e < ANIM.passWind ? 0 : 1, 0, null);
  }
  if (b.kind === 'pass' && b.receiver === i && (t - b.t0) / b.ticks > 0.65) return set(out, 'hold', 0, 0, false);

  if (b.kind === 'held' && b.by === i) {
    if (b.dribbling) return set(out, 'dribble', dribbleFrame(motion.cycle), 0, motion.speed > ANIM.runSpeed ? null : true);
    return set(out, 'hold', slow, 0, true);
  }

  if (motion.speed > ANIM.runSpeed) return set(out, 'run', runFrame(motion.cycle), 0, null);
  const live = s.phase === 'half-court' || s.phase === 'shot' || s.phase === 'bring-up' || s.phase === 'fast-break';
  if ((live && p.side !== s.offence) || p.job === 'box-out') return set(out, 'defend', slow, 0, false);
  return set(out, 'idle', slow, 0, null);
}

/** Which way a body faces on screen: toward the camera, away from it, or across it, and to the left or the right. */
export type FacingView = 'front' | 'side' | 'back';
export interface Facing {
  view: FacingView;
  left: boolean;
}

/**
 * The rugby match's bands (match/view/screenFacing.ts): across the screen within about 17°
 * of level is side-on, and within about 12° of straight up or down left and right are not
 * told apart. A body already side-on stays so a little longer (`sideOut`), so it doesn't flicker.
 */
const FACE = { leftRight: 0.2, sideIn: 0.27, sideOut: 0.34 } as const;

/**
 * Face a screen direction (dx, dy), as headingToScreen gives it: up the screen is the
 * back view, down it the front, level the side. In the bands between, he keeps his last facing.
 */
export function faceToward(dx: number, dy: number, out: Facing): Facing {
  const n = Math.hypot(dx, dy);
  if (n < 1e-6) return out;
  const ux = dx / n;
  const uy = dy / n;
  if (Math.abs(ux) > FACE.leftRight) out.left = ux < 0;
  if (Math.abs(uy) < (out.view === 'side' ? FACE.sideOut : FACE.sideIn)) out.view = 'side';
  else out.view = uy < 0 ? 'back' : 'front';
  return out;
}

/** The atlas view for a facing. The present sprites have no profile, so side-on is drawn from the front; art with one drops this. */
export const spriteView = (view: FacingView): View => (view === 'back' ? 'back' : 'front');

/** The point a body looks at, for its pick: the hoop it attacks, the ball, or nothing (its own heading). */
export function lookAt(s: HoopsSnapshot, i: number, pick: AnimPick, out: { x: number; y: number }): boolean {
  const p = s.players[i]!;
  if (pick.faceHoop === true) {
    const h = hoopOf(p.side);
    out.x = h.x - p.at.x;
    out.y = h.y - p.at.y;
    return true;
  }
  if (pick.faceHoop === false) {
    out.x = s.ballAt.x - p.at.x;
    out.y = s.ballAt.y - p.at.y;
    return Math.abs(out.x) + Math.abs(out.y) > 0.05;
  }
  out.x = p.heading.x;
  out.y = p.heading.y;
  return true;
}

/** The crowd: on its feet for the side that just scored (or stole it, or won), else calm. `beat` alternates. */
export function crowdMood(s: HoopsSnapshot, m: Moments, time: number): { mood: Mood; beat: number } {
  const sm = (time - m.makeTick) * TICK_S;
  if (sm >= 0 && sm < ANIM.cheerMake) return { mood: m.makeSide, beat: Math.floor(sm * 6) % 2 };
  const ss = (time - m.stealTick) * TICK_S;
  if (ss >= 0 && ss < ANIM.cheerSteal) return { mood: m.stealSide, beat: Math.floor(ss * 6) % 2 };
  if (s.phase === 'over' && s.score.home !== s.score.away) return { mood: s.score.home > s.score.away ? 'home' : 'away', beat: Math.floor(time * TICK_S * 5) % 2 };
  return { mood: 'calm', beat: Math.floor(time * TICK_S * 0.8) % 2 };
}

/** The net at the `dir` end: the swish after a make there, a sway after a miss, else at rest. */
export function netFrame(m: Moments, time: number, dir: Dir): NetFrame {
  const sm = (time - m.makeTick) * TICK_S;
  if (sm >= 0 && sm < ANIM.swish && attackDir(m.makeSide) === dir) {
    const k = Math.floor((sm / ANIM.swish) * 5);
    return ([NET.swish, NET.swish, NET.whip, NET.swayA, NET.swayB] as const)[k] ?? NET.rest;
  }
  const ms = (time - m.missTick) * TICK_S;
  if (ms >= 0 && ms < ANIM.rattle && attackDir(m.missSide) === dir) return Math.floor(ms / 0.08) % 2 === 0 ? NET.swayA : NET.swayB;
  return NET.rest;
}

/** The rim's rattle after a miss at the `dir` end: an art px either way, then still. */
export function rimShake(m: Moments, time: number, dir: Dir): number {
  const ms = (time - m.missTick) * TICK_S;
  if (ms < 0 || ms >= ANIM.rattle || attackDir(m.missSide) !== dir) return 0;
  return Math.floor(ms / 0.05) % 2 === 0 ? 1 : -1;
}
