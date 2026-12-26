// src/match/hoops/view/anim.ts — what each body on the court is doing, read from the
// snapshot: the pure animation-state selector behind the art. Given a player, the tick
// on screen and the moments just gone (the last make, steal, rebound…), it picks his
// animation, its frame and how high he is off the floor; the ball's bounce, the way he
// faces, the crowd's mood and the net's frame come from here too. Nothing here draws,
// and nothing allocates when handed an `out`, so the scene calls it every frame.
//
// It only reads the match: same snapshot and history, same picture, after a seek too.
import { TICK_S } from '../../core/engine';
import { attackDir, depthFrom, hoopOf, zoneOf, type Dir, type Side } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsBall, HoopsEvent, HoopsSnapshot } from '../snapshot';
import { FRAMES, GATHERED, RELEASED, screenAction, type ScreenAnim, type HoopsAnim, type View } from './art/hooper/picture';
import type { Mood } from './art/crowd';
import { NET, type NetFrame } from './art/hoop';
import { afterwards, flopped, inFlight, ringBend, SHOW, type Show } from './show/choreo';
import { styleOf, type DunkStyle } from './show/styles';

/** The view's timings and heights (seconds, m/s, metres). They move the picture only, never the match. */
export const ANIM = {
  /** Faster than this, m/s, a body runs. */
  runSpeed: 1.1,
  /** Once moving, he stops at this share of the speed that starts him. */
  settle: 0.6,
  /** A stride (two steps) covers this far, so a planted foot stays put; a run never cycles slower than `minCycles` a second. */
  strideM: 2.7,
  minCycles: 0.9,
  /** With legs under this he stands with his hands on his knees and trudges when he runs. */
  tired: 60,
  /** Dribbles a second standing. On the move there is one to a stride, and never fewer than this. */
  dribbleRate: 1.7,
  /** A defender facing the ball slides up to this fast, a slide every `slideM`; above it he turns and runs. */
  slideFrom: 0.4,
  slideTo: 2.4,
  slideM: 1.5,
  /** Close to the on-ball defender he shortens his stride. Stay low for the first steps off the pick. */
  braceM: 2.5,
  screenStrideM: 1.95,
  screenTurn: 0.35,
  screenRead: 0.65,
  /** Frames a second of the loops: breathing, hands working in a stance, celebrating. */
  breathe: 2.6,
  stance: 7,
  party: 9,
  /** How long the scorer (and the passer who set it up) celebrates, the stealer lunges, a rebounder comes down with it. */
  celebrate: 1.6,
  steal: 0.5,
  reboundCatch: 0.2,
  /** A rebounder this near where a miss comes down goes up for it, if he is there by `reboundBy` of its fall, and takes it at `reboundTake`. */
  reboundM: 2.2,
  reboundBy: 0.25,
  reboundTake: 0.45,
  /** The passer draws the ball in for this long (or this share of a short pass) before it leaves his hands, then follows through. */
  passWind: 0.1,
  passWindShare: 0.25,
  passRelease: 0.3,
  /** A big man who gathered to dunk and has to lay it up shows the change of hand for this long. */
  tuck: 0.07,
  /** The nearest defender this close to a shooter goes up at him. */
  contestM: 2.2,
  /** A shooter's gather: crouched, then rising for the last `rise` of it. */
  gather: 0.35,
  /** He slows by this much as he gathers, m/s each second: where he will let go says whether it is a layup. */
  gatherBrake: 13,
  rise: 0.2,
  /** Jump heights, metres, and how long each takes to come down. */
  jumpShot: 0.55,
  layup: 0.7,
  rebound: 0.75,
  contest: 0.4,
  hop: 0.22,
  fall: 0.45,
  /** A blocked shot: how long until the hand gets to it, how long the shooter takes to come down, and how high the blocker goes for a shot and for a lob, metres. */
  blockHit: 0.12,
  blockDown: 0.45,
  block: 0.7,
  blockLob: 1.9,
  /** The most a body rises or falls in a second as shown, metres: no jump starts half way up. */
  riseRate: 6,
  /** The crowd stays up this long after a basket, and after a steal. */
  cheerMake: 2.2,
  cheerSteal: 1.4,
  /** The net's swish, and the rim's rattle on a miss. */
  swish: 0.6,
  rattle: 0.45,
} as const;

/** The latest of each kind of moment, up to the tick on screen. Ticks are -Infinity when there has been none lately. */
export interface Moments {
  screenTick: number;
  brokenTick: number;
  makeTick: number;
  makePlayer: number;
  makeSide: Side;
  makeAssist: number;
  makePoints: number;
  /** The make was at the rim, and on a fast break. */
  makeRim: boolean;
  makeFast: boolean;
  /** What the sim says of it: a dunk or not (undefined: it doesn't), and the finish of a lob. */
  makeDunk: boolean | undefined;
  makeOop: boolean;
  /** The clock had run out by the time it was down: the quarter ended on it. */
  makeHorn: boolean;
  /** The dunk the last shot at the rim is, if it is one (view/show/styles.ts). */
  style: DunkStyle;
  /** The last pass, if it was a lob: when it was thrown, and to whom. */
  lobTick: number;
  lobTo: number;
  missTick: number;
  missSide: Side;
  /** The last dunk that came off the ring, and whose. */
  flopTick: number;
  flopPlayer: number;
  stealTick: number;
  stealPlayer: number;
  stealSide: Side;
  reboundTick: number;
  reboundPlayer: number;
  /** The last block: who got it, whose shot it was, where from, and whether that was the finish of a lob. */
  blockTick: number;
  blockPlayer: number;
  blockOn: number;
  blockRim: boolean;
  blockOop: boolean;
}

export function emptyMoments(): Moments {
  return { screenTick: -Infinity, brokenTick: -Infinity, makeTick: -Infinity, makePlayer: -1, makeSide: 'home', makeAssist: -1, makePoints: 0, makeRim: false, makeFast: false, makeDunk: undefined, makeOop: false, makeHorn: false, style: 'tomahawk', lobTick: -Infinity, lobTo: -1, missTick: -Infinity, missSide: 'home', flopTick: -Infinity, flopPlayer: -1, stealTick: -Infinity, stealPlayer: -1, stealSide: 'home', reboundTick: -Infinity, reboundPlayer: -1, blockTick: -Infinity, blockPlayer: -1, blockOn: -1, blockRim: false, blockOop: false };
}

/** How far back the moments look, ticks. */
const LOOK_BACK = Math.ceil(4 / TICK_S);

/** Fill `out` from the event history: the newest make, miss, steal, rebound and block at or before `upTo`. */
export function readMoments(history: readonly HoopsEvent[], upTo: number, out: Moments, men?: HoopsSnapshot['men']): Moments {
  out.screenTick = out.brokenTick = -Infinity;
  out.makeTick = out.missTick = out.flopTick = out.stealTick = out.reboundTick = out.blockTick = -Infinity;
  out.makePlayer = out.makeAssist = out.flopPlayer = out.stealPlayer = out.reboundPlayer = out.blockPlayer = out.blockOn = -1;
  out.makePoints = 0;
  out.makeRim = out.makeFast = out.makeOop = out.makeHorn = out.blockRim = out.blockOop = false;
  out.makeDunk = undefined;
  out.lobTick = -Infinity;
  out.lobTo = -1;
  let need = 9;
  let shot = false;
  let pass = false;
  let horn = NaN;
  for (let k = history.length - 1; k >= 0 && need > 0; k--) {
    const e = history[k]!;
    if (e.tick > upTo) continue;
    if (e.tick < upTo - LOOK_BACK) break;
    if (e.kind === 'quarter-end') horn = e.tick;
    if (e.kind === 'screen' && out.screenTick === -Infinity) {
      out.screenTick = e.tick;
      need--;
    } else if (e.kind === 'play' && (e.detail === 'lost' || e.detail === 'covered' || e.detail === 'late') && out.brokenTick === -Infinity) {
      out.brokenTick = e.tick;
      need--;
    } else if (e.kind === 'make' && out.makeTick === -Infinity) {
      out.makeTick = e.tick;
      out.makePlayer = e.player ?? -1;
      out.makeSide = e.side;
      out.makeAssist = e.assist ?? -1;
      out.makePoints = e.points ?? 2;
      out.makeRim = e.zone === 'rim';
      out.makeFast = e.fast === true;
      out.makeDunk = e.dunk;
      out.makeOop = e.oop === true;
      out.makeHorn = e.tick === horn;
      need--;
    } else if (e.kind === 'miss' && out.missTick === -Infinity) {
      out.missTick = e.tick;
      out.missSide = e.side;
      if (e.flop) {
        out.flopTick = e.tick;
        out.flopPlayer = e.player ?? -1;
      }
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
    } else if (e.kind === 'block' && out.blockTick === -Infinity) {
      out.blockTick = e.tick;
      out.blockPlayer = e.player ?? -1;
      out.blockOn = e.to ?? -1;
      // The shot is the event before it.
      const on = history[k - 1];
      out.blockRim = on?.kind === 'shot' && on.zone === 'rim';
      out.blockOop = on?.kind === 'shot' && on.oop === true;
      need--;
    } else if (e.kind === 'shot' && !shot && e.zone === 'rim') {
      shot = true;
      out.style = styleOf(history, k, men);
      need--;
    } else if (e.kind === 'pass' && !pass) {
      pass = true;
      if (e.lob) {
        out.lobTick = e.tick;
        out.lobTo = e.to ?? -1;
      }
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
  /** His feet are moving under a dribble or a stance. */
  moving: boolean;
  /** The ball is his: drawn in his hands in the frames that hold it (`holding`). */
  ball: boolean;
  /** How far he has gone from where he stands to where his hands meet the ring, 0..1: a dunk. */
  toRim: number;
  /** In a dunk: how far down onto the ring he has come (0..1), sixths of a turn on his axis, degrees head over heels, and the way he is turned whatever he does. */
  slam: number;
  yaw: number;
  roll: number;
  view: View | null;
  /** He is the one to watch: where his show has got to. Null for everyone else. */
  show: Show | null;
  blink: boolean;
}

export const newPick = (): AnimPick => ({ anim: 'idle', frame: 0, lift: 0, faceHoop: null, moving: false, ball: false, toRim: 0, slam: 0, yaw: 0, roll: 0, view: null, show: null, blink: false });

export interface AnimContext {
  snap: HoopsSnapshot;
  /** The tick on screen, with its fraction. */
  time: number;
  moments: Moments;
  /** The man a dunk in the air is over, settled as it took off (-1 for nobody); otherwise whoever is nearest contests. */
  under?: number | undefined;
}

/** Per player, kept by the scene between frames. */
export interface Motion {
  /** Metres a second. */
  speed: number;
  /** Strides (or dribbles, or slides) so far: the fraction picks the frame. */
  cycle: number;
  /** Seconds he has been gathering a shot, or -1 when he isn't. */
  gather: number;
  /** The shot he is gathering will be at the rim: settled as the gather begins, so he doesn't change his mind. */
  atRim: boolean;
  /** He is going up for the miss coming down to him. Settled early in its fall: one who gets there late picks it up instead. */
  boarding: boolean;
  /** How high he is off the floor as shown, metres, on its way to his pick's. */
  lift: number;
  /** His feet were moving in the last picture: he keeps going until he is well under the pace that started him. */
  moving: boolean;
  /** The tick a dunk came down on top of him, or NaN. */
  floored?: number;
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

const smooth = (v: number): number => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
/** Frames `from`..`to` played over `u` = 0..1. */
const play = (u: number, from: number, to: number): number => Math.min(to, from + Math.floor(clamp01(u) * (to - from + 1)));

/** A looping action's frame for a point in its cycle. */
export const cycleFrame = (anim: HoopsAnim, cycle: number): number => Math.floor(frac(cycle) * FRAMES[anim]) % FRAMES[anim];

/** How fast a body's cycle turns, cycles a second, for its animation and speed. */
export function cycleRate(anim: HoopsAnim, speed: number): number {
  if (anim === 'dribble') return speed > ANIM.runSpeed ? Math.max(ANIM.dribbleRate, speed / ANIM.strideM) : ANIM.dribbleRate;
  if (anim === 'run' || anim === 'trudge') return Math.max(ANIM.minCycles, speed / ANIM.strideM);
  if (screenAction(anim)) return speed / (anim === 'roll' || anim === 'trail' ? ANIM.strideM : ANIM.screenStrideM);
  if (anim === 'defend') return speed / ANIM.slideM;
  return 0.9;
}

/** `lift` a frame of `dt` seconds later, on its way to `target`: a body rises and falls, it doesn't jump-cut. */
export function easeLift(lift: number, target: number, dt: number): number {
  const most = ANIM.riseRate * dt;
  return lift + Math.max(-most, Math.min(most, target - lift));
}

/** Whether a man starting his gather at `speed` will let go at the rim: he runs on as he slows. */
export function gathersAtRim(p: HoopsSnapshot['players'][number], speed: number): boolean {
  const t = Math.min(ANIM.gather, speed / ANIM.gatherBrake);
  const on = speed * t - (ANIM.gatherBrake * t * t) / 2;
  return zoneOf({ x: p.at.x + p.heading.x * on, y: p.at.y + p.heading.y * on }, attackDir(p.side)) === 'rim';
}

/** The defender nearest a shooter (gathering or just released), if one is within `contestM`; else -1. */
export function contester(s: HoopsSnapshot): number {
  if (s.exhibition) return -1;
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

/** Who finishes a make at the rim with a dunk when the sim doesn't say: a big man, or anyone on a fast break. */
const dunks = (s: HoopsSnapshot, i: number, fast: boolean): boolean => fast || s.players[i]!.pos === 'C' || s.players[i]!.pos === 'PF';

/** A finish at the rim that goes down as a dunk (or, in a contest, is meant to). The ball stays in his hands until it is through the ring. */
export function isDunk(s: HoopsSnapshot): boolean {
  const b = s.ball;
  return b.kind === 'shot' && b.zone === 'rim' && (b.made || b.flop === true) && (b.dunk ?? (b.oop === true || dunks(s, b.shooter, b.fast)));
}

/** The last basket was a dunk. */
const wasDunk = (s: HoopsSnapshot, m: Moments): boolean => m.makeRim && m.makePlayer >= 0 && (m.makeDunk ?? (m.makeOop || dunks(s, m.makePlayer, m.makeFast)));

/** Seconds since the last dunk went in at the `dir` end, or -1. */
export function sinceDunk(s: HoopsSnapshot, m: Moments, time: number, dir: Dir): number {
  const sm = (time - m.makeTick) * TICK_S;
  return sm >= 0 && sm < SHOW.back && attackDir(m.makeSide) === dir && wasDunk(s, m) ? sm : -1;
}

/** How long a passer draws the ball in before it goes, ticks. */
export const passWind = (b: Extract<HoopsBall, { kind: 'pass' }>): number => Math.min(ANIM.passWind / TICK_S, b.ticks * ANIM.passWindShare);

/** How far a pass has gone as shown, 0..1: it leaves his hands after the wind and still arrives on time. */
export function passShown(b: Extract<HoopsBall, { kind: 'pass' }>, time: number): number {
  const w = passWind(b);
  return clamp01((time - b.t0 - w) / (b.ticks - w));
}

/** Ticks before a shot is seen to leave the hands: only for a big man who has to turn a dunk into a layup. */
const shotWind = (s: HoopsSnapshot): number => {
  const b = s.ball;
  return b.kind === 'shot' && b.zone === 'rim' && !b.made && !b.oop && dunks(s, b.shooter, false) ? ANIM.tuck / TICK_S : 0;
};

/** How far a shot has gone as shown, 0..1. */
export function shotShown(s: HoopsSnapshot, time: number): number {
  const b = s.ball;
  if (b.kind !== 'shot') return 0;
  const w = shotWind(s);
  return clamp01((time - b.t0 - w) / (b.ticks - w));
}

/**
 * Pick player `i`'s animation. In order: full time, a dunk's finish, celebrating a
 * basket, shooting (gather, release, follow-through; a layup or a dunk at the rim),
 * contesting a shot, stealing, rebounding (and the tip), passing, with the ball
 * (dribbling or holding it), running, in a defensive stance, and standing. The frames
 * are the painter's own reels (art/hooper/picture.ts).
 */
export function pickAnim(i: number, motion: Motion, ctx: AnimContext, out: AnimPick): AnimPick {
  out.moving = false;
  out.toRim = out.slam = out.yaw = out.roll = 0;
  out.view = null;
  out.show = null;
  out.blink = Math.floor(ctx.time * TICK_S * 7 + i * 11.3) % 29 === 0;
  const b = ctx.snap.ball;
  out.ball = b.kind === 'held' && b.by === i;
  return act(i, motion, ctx, out);
}

/** A free throw is being set up, shot or on its way: only then is the defence told to find its places and guard nobody. */
export function freeThrow(s: HoopsSnapshot): boolean {
  if (s.phase === 'free-throw') return true;
  if (s.phase !== 'shot') return false;
  return s.ball.kind === 'shot' ? s.ball.points === 1 : s.players.every((p) => p.side === s.offence || p.job === 'space');
}

/** Player `i` has a place along the key for a free throw (not the shooter, nor the men back past the arc). */
export function onLane(s: HoopsSnapshot, i: number): boolean {
  const p = s.players[i]!;
  const f = HOOPS.free;
  return p.job === 'space' && depthFrom(p.at, s.dir) < f.highDepth + 0.8 && Math.abs(Math.abs(p.at.y - HOOPS.court.width / 2) - f.laneAcross) < 0.8;
}

/** Player `i` is coming down from a shot that was blocked. */
export function beaten(s: HoopsSnapshot, m: Moments, i: number, time: number): boolean {
  const sb = since(time, m.blockTick);
  return i === m.blockOn && sb >= 0 && sb < ANIM.blockDown && s.phase === 'rebound' && s.ball.kind === 'loose';
}

/** Follow the four players on the ball screen. The call can precede the decision by just one tick.
 * The scene already knows the next tick's events, so use the snapshot on screen for the assignments. */
function atScreen(i: number, ctx: AnimContext): ScreenAnim | null {
  const { snap: s, moments: m, time } = ctx;
  const sc = s.screen;
  if (!sc || (s.play && s.play.id !== 'highscreen') || (m.brokenTick >= sc.start && m.brokenTick <= time)) return null;
  const b = s.ball;
  const big = s.players[sc.by]!;
  // On Up High the guard can throw the pass on the very tick the big man sets.
  if (b.kind === 'pass' && b.t0 === m.screenTick && b.passer === sc.user && i === sc.by && big.job === 'screen') return 'brace';
  if (b.kind !== 'held' || b.by !== sc.user) return null;
  if (!sc.choice) {
    if (i !== sc.by) return null;
    const d = s.players[sc.onBall]!;
    return Math.hypot(d.at.x - big.at.x, d.at.y - big.at.y) <= ANIM.braceM ? 'brace' : null;
  }
  const age = since(time, m.screenTick);
  if (m.screenTick < sc.start || age < 0 || age >= ANIM.screenRead) return null;
  if (i === sc.by) {
    if (big.job === 'screen') return 'brace';
    return big.job === 'cut' && age < ANIM.screenTurn ? 'roll' : null;
  }
  if (i === sc.user && !b.dribbling) return 'protect';
  if (sc.choice === 'switch' && (i === sc.onBall || i === sc.onBig)) return 'switch';
  if (i === sc.onBall && sc.choice === 'over') return 'trail';
  if (i === sc.onBall && sc.choice === 'under') return 'drop';
  if (i === sc.onBig && sc.choice === 'hedge' && s.players[i]!.job === 'help') return 'hedge';
  return null;
}

function act(i: number, motion: Motion, ctx: AnimContext, out: AnimPick): AnimPick {
  const s = ctx.snap;
  const p = s.players[i]!;
  const m = ctx.moments;
  const t = ctx.time;
  /** A loop on the clock, each man at his own point in it. */
  const beat = (anim: HoopsAnim, fps: number): number => Math.floor(t * TICK_S * fps + i * 2.7) % FRAMES[anim];
  const b = s.ball;
  /** Moving faster than `v`, or still going at a pace not far under it. */
  const faster = (v: number): boolean => motion.speed > (motion.moving ? v * ANIM.settle : v);

  const spent = s.men[p.man]!.legs < ANIM.tired;
  if (s.phase === 'over') {
    const won = s.score[p.side] > s.score[p.side === 'home' ? 'away' : 'home'];
    if (won) return set(out, 'celebrate', beat('celebrate', ANIM.party), 0);
    return set(out, spent ? 'spent' : 'idle', beat('idle', ANIM.breathe));
  }

  const sm = since(t, m.makeTick);
  if (sm >= 0 && sm < SHOW.back && i === m.makePlayer && !out.ball && wasDunk(s, m)) {
    // On the ring, down off it, and pleased with himself.
    out.show = { part: 'after', who: i, style: m.style, oop: m.makeOop, a: 1, s: sm };
    out.faceHoop = sm < SHOW.strut ? true : null;
    out.lift = 0;
    afterwards(m.style, m.makeOop, sm, m.makeTick, motion.cycle, out);
    return out;
  }
  const sf = since(t, m.flopTick);
  if (sf >= 0 && sf < SHOW.slunk && i === m.flopPlayer && !out.ball) {
    out.show = { part: 'flop', who: i, style: m.style, oop: false, a: 1, s: sf };
    out.faceHoop = true;
    flopped(sf, out);
    return out;
  }
  if (s.exhibition && !out.ball) {
    // The rest are up on their toes for a dunk, and can't look at a bad one.
    if (s.exhibition.cheer === i || (sm > 0.1 + (i % 4) * 0.08 && sm < SHOW.strut && wasDunk(s, m) && i % 5 !== 1)) return set(out, 'celebrate', beat('celebrate', ANIM.party));
    if (sf > 0.1 && sf < 1 && i % 3 !== 1) return set(out, 'cower', beat('cower', ANIM.stance), 0, true);
  }
  const down = motion.floored === undefined ? NaN : since(t, motion.floored);
  if (down >= 0 && down < SHOW.floored && !out.ball) {
    const f = down < 0.12 ? 0 : down > SHOW.floored - 0.16 ? 3 : 1 + (Math.floor(down * 5) % 2);
    return set(out, 'floored', f, f === 0 ? 0.25 : 0, true);
  }
  if (sm >= 0 && sm < ANIM.celebrate && i === m.makeAssist && m.makeOop && !s.exhibition) return set(out, 'swagger', 4 + (Math.floor(sm * SHOW.strutFps) % 2));
  if (sm >= 0 && sm < ANIM.celebrate && !s.exhibition && (i === m.makePlayer || i === m.makeAssist)) {
    return set(out, 'celebrate', Math.floor(sm * ANIM.party + (i === m.makePlayer ? 0 : 4)) % FRAMES.celebrate);
  }

  // A blocked shot: a hand gets to it on its way up, and he comes down without it.
  const sb = since(t, m.blockTick);
  if (sb >= 0 && s.phase === 'rebound' && b.kind === 'loose') {
    if (beaten(s, m, i, t)) {
      const hit = sb >= ANIM.blockHit;
      const down = Math.cos((Math.PI / 2) * clamp01((sb - ANIM.blockHit) / (ANIM.blockDown - ANIM.blockHit)));
      out.ball = !hit;
      if (m.blockOop) {
        out.toRim = SHOW.lobOver * down;
        return hit ? set(out, 'layup', sb < 0.3 ? 5 : 6, SHOW.lob * down, true) : set(out, 'lob', 3, SHOW.lob, true);
      }
      if (m.blockRim) return set(out, 'layup', hit ? (sb < 0.3 ? 5 : 6) : RELEASED.layup! - 1, ANIM.layup * down, true);
      return set(out, 'jumpShot', hit ? (sb < 0.3 ? 5 : 6) : RELEASED.jumpShot! - 1, ANIM.jumpShot * down, true);
    }
    if (i === m.blockPlayer && sb < 0.55) return set(out, 'contest', sb < 0.05 ? 2 : sb < 0.38 ? 3 : sb < 0.48 ? 4 : 5, (m.blockOop ? ANIM.blockLob : ANIM.block) * arc(sb, 0.55), false);
  }

  // The shooter: the gather with the ball, then the flight.
  // (A man who comes down with a lob, or shoots again after one, has the ball to handle: only one still in the air is on his way in.)
  const lobbed = i === m.lobTo && since(t, m.lobTick) < 3 && p.job !== 'handle';
  if (s.phase === 'shot' && b.kind === 'held' && b.by === i) {
    if (lobbed) {
      // He has it in the air, and hasn't come down.
      const u = clamp01(Math.max(0, motion.gather) / ANIM.gather);
      out.show = { part: 'catch', who: i, style: m.style, oop: true, a: SHOW.lobCaught * u, s: -1 };
      out.toRim = SHOW.lobOver * smooth(u);
      return set(out, 'lob', u < 0.45 ? 2 : 3, SHOW.lob, true);
    }
    const g = clamp01((motion.gather < 0 ? 0 : motion.gather) / ANIM.gather);
    const rim = motion.atRim;
    const rising = clamp01((g * ANIM.gather - (ANIM.gather - ANIM.rise)) / ANIM.rise);
    // A big man gathers to go up strong.
    if (rim && dunks(s, i, false)) return set(out, 'dunk', play(g, 0, 2), ANIM.layup * 0.5 * rising, true);
    if (rim) return set(out, 'layup', play(g, 0, RELEASED.layup! - 1), ANIM.layup * 0.5 * rising, true);
    return set(out, 'jumpShot', play(g, 0, RELEASED.jumpShot! - 1), ANIM.jumpShot * Math.sin((Math.PI / 2) * rising), true);
  }
  if (b.kind === 'shot' && b.shooter === i) {
    const e = Math.max(0, since(t, b.t0));
    if (isDunk(s)) {
      const u = clamp01(e / (b.ticks * TICK_S));
      const oop = b.oop === true;
      const a = oop ? SHOW.lobCaught + (1 - SHOW.lobCaught) * u : u;
      out.ball = true;
      out.faceHoop = true;
      out.show = { part: 'air', who: i, style: m.style, oop, a, s: e - b.ticks * TICK_S };
      inFlight(m.style, a, ANIM.layup * 0.5, oop, out);
      return out;
    }
    if (b.zone === 'rim') {
      if (b.oop) {
        // He got to it and couldn't finish: down again, the ball gone.
        out.toRim = SHOW.lobOver * (1 - smooth(e / 0.5));
        return set(out, 'layup', e < 0.15 ? 5 : e < 0.45 ? 6 : 7, SHOW.lob * Math.cos((Math.PI / 2) * clamp01(e / 0.5)), true);
      }
      // Up from half height at the release, the top just after, down by `fall`.
      const lift = e < 0.15 ? ANIM.layup * (0.5 + 0.5 * clamp01(e / 0.15)) : ANIM.layup * Math.cos((Math.PI / 2) * clamp01((e - 0.15) / ANIM.fall));
      out.ball = t - b.t0 < shotWind(s);
      return set(out, 'layup', out.ball ? RELEASED.layup! - 1 : e < 0.15 ? 5 : e < 0.45 ? 6 : 7, lift, true);
    }
    if (e < 0.6) return set(out, 'jumpShot', e < 0.14 ? 5 : e < 0.38 ? 6 : 7, ANIM.jumpShot * Math.cos((Math.PI / 2) * clamp01(e / 0.4)), true);
  }

  // Along the key: waiting, down as the shooter gathers, up on his toes once it is on its way.
  if (freeThrow(s) && !out.ball && motion.speed < ANIM.runSpeed && onLane(s, i)) {
    return set(out, 'lane', b.kind === 'shot' ? 3 : s.phase === 'shot' ? 2 : Math.floor(t * TICK_S * 1.6 + i * 0.7) % 2, 0, null);
  }

  if ((ctx.under ?? contester(s)) === i) {
    // Loaded while the shooter gathers, up with the release.
    if (b.kind !== 'shot') return set(out, 'contest', 1, 0, false);
    const e = Math.max(0, since(t, b.t0));
    if (isDunk(s)) {
      // He goes up, sees what is coming, and thinks better of it.
      const u = e / (b.ticks * TICK_S);
      if (u >= SHOW.beaten || b.oop) return set(out, 'cower', beat('cower', ANIM.stance), 0, false);
      return set(out, 'contest', u < 0.24 ? 3 : 4, ANIM.contest * arc(u, SHOW.beaten), false);
    }
    if (e < 0.6) return set(out, 'contest', e < 0.08 ? 2 : e < 0.38 ? 3 : e < 0.48 ? 4 : 5, ANIM.contest * arc(e, 0.46), false);
  }

  const st = since(t, m.stealTick);
  if (st >= 0 && st < ANIM.steal && i === m.stealPlayer) return set(out, 'steal', play(st / ANIM.steal, 0, 5), 0, false);
  if (b.kind === 'pass' && b.by === i && (t - b.t0) / b.ticks > 0.55) return set(out, 'steal', play(((t - b.t0) / b.ticks - 0.55) / 0.45, 0, 2), 0, false);

  // The sim gives him the ball when it has come down; when he is under it he is seen to take it out of the air and bring it down.
  // It is his from then on, as it will be the sim's: only the buzzer can take a miss off its chaser.
  if (b.kind === 'loose' && b.chaser === i && s.phase === 'rebound' && motion.boarding) {
    const u = (t - b.t0) / b.ticks;
    const got = u >= ANIM.reboundTake;
    out.ball = got;
    const f = got ? play((u - ANIM.reboundTake) / (1 - ANIM.reboundTake), GATHERED.rebound!, 6) : play(u / ANIM.reboundTake, 0, GATHERED.rebound! - 1);
    return set(out, 'rebound', f, ANIM.rebound * arc(u - 0.15, 2 * (ANIM.reboundTake - 0.15)), false);
  }
  const sr = since(t, m.reboundTick);
  if (sr >= 0 && sr < ANIM.reboundCatch && i === m.reboundPlayer) return set(out, 'rebound', FRAMES.rebound - 1, 0, false);
  if (b.kind === 'toss' && p.job === 'jump') {
    const u = clamp01((t - b.t0) / b.ticks);
    return set(out, 'rebound', u < 0.45 ? 0 : u < 0.6 ? 1 : 2, ANIM.rebound * clamp01((u - 0.45) / 0.45), false);
  }

  if (b.kind === 'pass' && b.passer === i) {
    const w = passWind(b);
    const e = t - b.t0;
    if (e < w) {
      out.ball = true;
      return set(out, 'pass', play(e / w, 1, RELEASED.pass! - 1), 0, null);
    }
    const after = ((e - w) * TICK_S) / ANIM.passRelease;
    if (after < 1) return set(out, 'pass', play(after, RELEASED.pass!, 5), 0, null);
  }
  if (b.kind === 'pass' && b.lob && b.receiver === i && b.fate === 'complete') {
    const u = clamp01((t - b.t0) / b.ticks);
    if (u > SHOW.lobFrom) {
      // Off the floor to meet it, up there when it comes.
      const w = (u - SHOW.lobFrom) / (1 - SHOW.lobFrom);
      out.show = { part: 'lob', who: i, style: m.style, oop: true, a: w, s: -1 };
      return set(out, 'lob', w < 0.45 ? 0 : 1, SHOW.lob * (1 - (1 - w) ** 2.2), true);
    }
  }
  if (b.kind === 'pass' && b.receiver === i && (t - b.t0) / b.ticks > 0.65) return set(out, 'hold', beat('hold', ANIM.breathe), 0, false);

  if (s.screen) {
    const action = atScreen(i, ctx);
    if (action) {
      // A slowing runner must still step through the brace, including on a seek.
      out.moving = (s.screen.by === i ? s.screen.speed : motion.speed) > ANIM.slideFrom;
      return set(out, action, out.moving ? cycleFrame(action, motion.cycle) : beat(action, ANIM.stance), 0, action === 'protect' || action === 'roll');
    }
  }
  if (b.kind === 'held' && b.by === i) {
    if (!b.dribbling) return set(out, 'hold', beat('hold', ANIM.breathe), 0, true);
    out.moving = faster(ANIM.runSpeed);
    return set(out, 'dribble', cycleFrame('dribble', motion.cycle), 0, out.moving ? null : true);
  }

  const live = !s.exhibition && (s.phase === 'half-court' || s.phase === 'shot' || s.phase === 'bring-up' || s.phase === 'fast-break');
  const guarding = (live && p.side !== s.offence && !freeThrow(s)) || p.job === 'box-out';
  if (guarding ? motion.speed > ANIM.slideTo : faster(ANIM.runSpeed)) return set(out, spent ? 'trudge' : 'run', cycleFrame('run', motion.cycle), 0, null);
  if (guarding) {
    out.moving = faster(ANIM.slideFrom);
    return set(out, 'defend', out.moving ? cycleFrame('defend', motion.cycle) : beat('defend', ANIM.stance), 0, false);
  }
  return set(out, spent ? 'spent' : 'idle', beat('idle', ANIM.breathe), 0, null);
}

/** Which way a body faces on screen: toward the camera, away from it, or across it, and to the left or the right. */
export interface Facing {
  view: View;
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

/** The point a body looks at, for its pick: the hoop it attacks, the ball, or nothing (its own heading). */
export function lookAt(s: HoopsSnapshot, i: number, pick: AnimPick, out: { x: number; y: number }): boolean {
  const p = s.players[i]!;
  if (s.screen && (pick.anim === 'switch' || pick.anim === 'brace')) {
    const sc = s.screen;
    // On a switch the big still screens the original defender, now assigned to him.
    const screened = sc.choice === 'switch' ? sc.onBig : sc.onBall;
    const target = s.players[pick.anim === 'brace' ? screened : i === sc.onBall ? sc.user : sc.by]!;
    out.x = target.at.x - p.at.x;
    out.y = target.at.y - p.at.y;
    return true;
  }
  if (pick.faceHoop === true) {
    const h = hoopOf(p.side);
    out.x = h.x - p.at.x;
    out.y = h.y - p.at.y;
    return true;
  }
  if (pick.faceHoop === false) {
    out.x = s.ballAt.x - p.at.x;
    out.y = s.ballAt.y - p.at.y;
    // A ball in his hands or at his feet doesn't turn him.
    return Math.hypot(out.x, out.y) > 0.5;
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

/** How far down the ring at the `dir` end is pulled, metres: a dunker's weight, then the spring of it. */
export function rimBend(s: HoopsSnapshot, m: Moments, time: number, dir: Dir): number {
  return ringBend(sinceDunk(s, m, time, dir));
}
