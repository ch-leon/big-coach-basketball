// src/match/view/walkOff.ts — the whistle's pictures (#675). At half-time and full time both
// sides walk off toward the tunnel (behind the benches, on halfway) and fade; at full time the
// winners celebrate first and the losers stand hands on hips or head, then trudge off. Before
// golden point each side gathers in a loose huddle round its captain, fades, and comes back
// huddled at the kick-off to spread to its places. Each man on his own: no handshakes or hugs
// (match-big-moments.md). Where they are drawn only, as with the try mob and the contact
// layout: the sim's positions are untouched. A pure function of the snapshot and the ticks since
// its phase began (`Snapshot.phase.since`), plus the ticks the picture has stood still at the
// break (the full-time whistle, the half-time card): pause, seek and replay agree.
import { FIELD_LENGTH, FIELD_WIDTH } from '../core/field';
import { TICK_MS } from '../core/engine';
import type { PlayerSnap, Side, Snapshot } from '../core/snapshot';
import type { LivePlayerAction } from '../../art/match/livePlayer';
import { hashString } from '../../art/match/kit';
import { NINES } from '../league/rules';
import type { Frame } from './kickLayer';

/** The tunnel: off the near touchline on halfway, behind the benches (officials.ts). Each side heads for its own half of it. */
export const TUNNEL = { x: FIELD_LENGTH / 2, y: FIELD_WIDTH + 6, sideM: 3 } as const;
/** Walking pace off the field, metres a tick (2.4 m/s). */
export const WALK_M = 0.12;
/** Full time: ticks of celebration or dejection on the spot before they walk; when they start to fade, and are gone. */
export const FT_REACT = 60;
export const FT_FADE = 136;
export const FT_GONE = 176;
/** Ticks of the reactions the full-time card waits for (`fullTimeBeat`). Well inside them: a slow device's frame clock runs ahead of the real time the card keeps. */
export const FT_BEAT = 40;
/** The card never opens sooner than this after a watched whistle (real ms), however fast the match was playing. */
export const FT_BEAT_MIN_MS = 500;
/** Half-time: they walk from the whistle and are gone by the end of the sim's break; this many ticks of fade. */
export const HT_FADE = 20;
/** The huddle before golden point: ticks to gather, its radius and how far (m) a man is drawn from where the sim has him. */
export const HUDDLE_IN = 24;
const HUDDLE_RING_M = 2.2;
const HUDDLE_MAX_M = 12;
/** …and the fade before the sim puts them on their kick-off spots (ticks before the break ends). */
const HUDDLE_FADE = 10;
/** The kick-off after a break: ticks to fade in; golden point's huddle holds, then has spread by SPREAD_END (the kick is at LIVE.restartTicks, 40). */
export const RESTART_FADE = 8;
const SPREAD_FROM = 10;
export const SPREAD_END = 34;
/** The captain the huddle forms round. The sim does not know who captains; the halfback, the side's general, stands in. */
export const CAPTAIN_SLOT = 5;
/** Ticks per frame of the walk cycle (the jog's frames, 6–11) and of the reactions. */
const STEP_TICKS = 1.6;
const NOD_TICKS = 8;

/** How far (screen px in the middle of a man) the whistle's frame keeps clear: the score bug above, and the edges. */
const WHISTLE_MARGIN = { top: 110, bottom: 24, side: 40 } as const;
/** More than this many of a side in shot adds nothing: enough to read as winners, and as losers. */
const WHISTLE_WINNERS = 5;
const WHISTLE_LOSERS = 3;

/**
 * Where the camera stands for the reactions, and whether both sides are in it. The ball
 * is often nowhere near them: after a late conversion only the beaten side is under the posts. Of the
 * frames round the men it takes the one with the most winners and some of the losers in it (after
 * a draw, the most men), the nearest to the ball when they are level. `view` is in world px.
 */
function whistleSpot(s: Snapshot, world: (p: { x: number; y: number }) => { x: number; y: number }, view: { width: number; height: number }, density: number, zoom: number): { x: number; y: number; both: boolean } | null {
  const score = s.score ?? { home: 0, away: 0 };
  const winner: Side | null = score.home === score.away ? null : score.home > score.away ? 'home' : 'away';
  const men = s.players.filter((p) => !p.binned && !p.absent).map((p) => ({ ...world(p), won: p.side === winner }));
  const ball = world(s.ball);
  const px = density / zoom;
  const shift = (WHISTLE_MARGIN.top - WHISTLE_MARGIN.bottom) / 2 * px;
  const halfW = view.width / 2 - WHISTLE_MARGIN.side * px;
  const halfH = view.height / 2 - (WHISTLE_MARGIN.top + WHISTLE_MARGIN.bottom) / 2 * px;
  const inShot = (c: { x: number; y: number }) => men.filter((m) => Math.abs(m.x - c.x) <= halfW && Math.abs(m.y - c.y) <= halfH);
  let best: { x: number; y: number; both: boolean; value: number; far: number } | null = null;
  // Every man, and halfway between every two: two groups at the edges of one frame are only found from between them.
  for (const [i, m] of men.entries()) for (const n of men.slice(i)) {
    const spot = { x: (m.x + n.x) / 2, y: (m.y + n.y) / 2 };
    const held = inShot(spot);
    if (!held.length) continue;
    // Centred on the men it holds, if that loses none of them.
    const mid = {
      x: (Math.min(...held.map((h) => h.x)) + Math.max(...held.map((h) => h.x))) / 2,
      y: (Math.min(...held.map((h) => h.y)) + Math.max(...held.map((h) => h.y))) / 2,
    };
    for (const c of [spot, mid]) {
      const shot = inShot(c);
      const won = shot.filter((h) => h.won).length;
      const value = winner ? 2 * Math.min(WHISTLE_WINNERS, won) + 2 * Math.min(WHISTLE_LOSERS, shot.length - won) : shot.length;
      const far = Math.hypot(c.x - ball.x, c.y - ball.y);
      if (!best || value > best.value || (value === best.value && far < best.far)) best = { x: c.x, y: c.y - shift, both: !winner || (won >= 3 && shot.length - won >= 2), value, far };
    }
  }
  return best;
}

/**
 * The camera on the reactions at full time (#1728), or null with nobody to show. `view` and the zooms
 * are canvas px, `density` to a CSS px. At the match's own zoom it nearly always holds both sides; when
 * they are too far apart (a conversion on the siren) it stands one step further out, as for a kick.
 */
export function whistleFrame(s: Snapshot, world: (p: { x: number; y: number }) => { x: number; y: number }, view: { width: number; height: number }, zoom: number, density: number): Frame | null {
  const at = (z: number): (Frame & { both: boolean }) | null => {
    const spot = whistleSpot(s, world, { width: view.width / z, height: view.height / z }, density, z);
    return spot && { cx: spot.x, cy: spot.y, zoom: z, both: spot.both };
  };
  const near = at(zoom);
  const out = near && !near.both && zoom - 1 >= Math.round(density) ? at(zoom - 1) : null;
  const pick = out?.both ? out : near;
  return pick && { cx: pick.cx, cy: pick.cy, zoom: pick.zoom };
}

/** Real ms the full-time card leaves the pitch in view at this playing speed (#1728): the reactions, two seconds at ×1. */
export function fullTimeBeat(speed: number): number {
  return Math.max(FT_BEAT_MIN_MS, FT_BEAT * TICK_MS / Math.max(1, speed));
}

/**
 * The whistle's picture when the last snapshot is not one to react in: a match finished off screen (Skip
 * in the Worker), or a man left holding the ball. The men are where that snapshot has them, on their feet,
 * the ball on the ground, at full time with the final score. Nothing of the play they were
 * in is left on them, so nobody celebrates mid-tackle.
 */
export function whistlePicture(s: Snapshot, score: Record<Side, number>): Snapshot {
  return {
    tick: s.tick, label: '', events: [], score: { ...score },
    ...(s.clock ? { clock: { ...s.clock, finished: true } } : {}),
    ...(s.touchJudges ? { touchJudges: s.touchJudges } : {}),
    phase: { kind: 'full-time', since: s.tick, ...(s.phase?.golden ? { golden: true } : {}) },
    ball: { x: s.ball.x, y: s.ball.y, lift: 0, holder: null },
    players: s.players.map((p) => ({
      side: p.side, slot: p.slot, x: p.x, y: p.y, pose: 'idle', headX: p.headX, speed: 0,
      ...(p.headY !== undefined ? { headY: p.headY } : {}),
      ...(p.who !== undefined ? { who: p.who } : {}),
      ...(p.odometer !== undefined ? { odometer: p.odometer } : {}),
      ...(p.binned ? { binned: true } : {}),
      ...(p.absent ? { absent: true } : {}),
    })),
  };
}

export interface BreakMan {
  side: Side; slot: number;
  /** Field-metre offset from where the sim has him, and how opaque he is drawn (0..1). */
  dx: number; dy: number; alpha: number;
  /** The picture: a walk (or the trudge), a reaction on the spot, or null for his own. */
  action: LivePlayerAction | null; frame: number; gait: number; slump: boolean;
  /** Walking: the field direction he is going (for his facing on screen). */
  toward?: { x: number; y: number };
}
/** `run-on`: the sides running out for a half (runOn.ts), which no snapshot asks for by itself. */
export interface BreakScene { kind: 'walk-off' | 'huddle' | 'walk-on' | 'spread' | 'run-on'; men: BreakMan[] }

const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/** Has this snapshot a break picture: the whistle's phase, or the first ticks of the kick-off after one. */
export function breakKind(s: Snapshot): Exclude<BreakScene['kind'], 'run-on'> | null {
  const ph = s.phase;
  if (!ph) return null;
  if (ph.kind === 'full-time') return 'walk-off';
  if (ph.kind === 'half-time') return ph.golden ? 'huddle' : 'walk-off';
  // The kick-off of a half (its clock not yet started) after the break: the second half, or golden point.
  if (ph.kind === 'restart' && s.clock && s.clock.half >= 2 && s.clock.seconds === 0 && s.tick - ph.since <= SPREAD_END) {
    return ph.golden ? 'spread' : 'walk-on';
  }
  return null;
}

/**
 * The break picture for snapshot `s` drawn `age` ticks after its phase began (fractional; the
 * stood-still ticks included), or null outside one. `simAge` is the ticks the sim itself has
 * run of the phase: the huddle fades on the sim's clock, so a card held over it keeps it formed.
 */
export function breakScene(s: Snapshot, age: number, simAge = age): BreakScene | null {
  const kind = breakKind(s);
  if (!kind) return null;
  const t = Math.max(0, age);
  const men: BreakMan[] = [];
  const on = s.players.filter((p) => !p.binned);
  const full = s.phase!.kind === 'full-time';
  const score = s.score ?? { home: 0, away: 0 };
  for (const p of s.players) {
    const man: BreakMan = { side: p.side, slot: p.slot, dx: 0, dy: 0, alpha: 1, action: null, frame: 0, gait: -1, slump: false };
    if (kind === 'walk-off') {
      const won = full && score[p.side] > score[p.side === 'home' ? 'away' : 'home'];
      const lost = full && score[p.side] < score[p.side === 'home' ? 'away' : 'home'];
      const start = full ? FT_REACT : 0;
      const fade = full ? FT_FADE : NINES.halfTimeTicks - HT_FADE;
      const gone = full ? FT_GONE : NINES.halfTimeTicks;
      man.alpha = 1 - smooth((t - fade) / (gone - fade));
      // The bin's own seat/pose remains the officials' picture; he fades there with his side.
      if (p.binned) { men.push(man); continue; }
      const goal = { x: TUNNEL.x + (p.side === 'home' ? -TUNNEL.sideM : TUNNEL.sideM), y: TUNNEL.y };
      const ux = goal.x - p.x; const uy = goal.y - p.y; const d = Math.hypot(ux, uy);
      const walked = Math.min(d, WALK_M * Math.max(0, t - start));
      if (d > 0.01) { man.dx = ux / d * walked; man.dy = uy / d * walked; }
      const who = hashString(`${p.who ?? p.slot}/${s.phase!.since}`);
      if (t < start) {
        // On the spot at full time: the winners each celebrate their own way, the losers hang their heads.
        if (won) { man.action = (['fistPump', 'celebrate', 'point'] as const)[who % 3]!; man.frame = Math.floor(t / 3 + p.slot) % 6; }
        else if (lost) { man.action = who % 2 ? 'handsOnHips' : 'handsOnHead'; man.frame = Math.floor(t / NOD_TICKS + p.slot) % 2; }
      } else if (walked < d) {
        man.action = 'run'; man.gait = 6 + Math.floor(t / STEP_TICKS + p.slot) % 6; man.frame = man.gait % 6;
        man.slump = lost; man.toward = { x: ux, y: uy };
      }
    } else {
      const huddle = kind === 'huddle' || kind === 'spread';
      if (kind === 'huddle') man.alpha = 1 - smooth((simAge - (NINES.goldenPointBreakTicks - HUDDLE_FADE)) / HUDDLE_FADE);
      else man.alpha = smooth(t / RESTART_FADE);
      if (huddle && !p.binned) {
        const w = kind === 'huddle' ? smooth(t / HUDDLE_IN) : 1 - smooth((t - SPREAD_FROM) / (SPREAD_END - SPREAD_FROM));
        const cap = on.find((q) => q.side === p.side && q.slot === CAPTAIN_SLOT);
        if (cap && cap !== p && w > 0) {
          const d = Math.hypot(p.x - cap.x, p.y - cap.y);
          // Each in from his own side of the captain, a stride off him; no further than HUDDLE_MAX_M from his place.
          const ux = d > 0.01 ? (p.x - cap.x) / d : 1; const uy = d > 0.01 ? (p.y - cap.y) / d : 0;
          let dx = cap.x + ux * HUDDLE_RING_M - p.x; let dy = cap.y + uy * HUDDLE_RING_M - p.y;
          const len = Math.hypot(dx, dy);
          if (len > HUDDLE_MAX_M) { dx *= HUDDLE_MAX_M / len; dy *= HUDDLE_MAX_M / len; }
          man.dx = dx * w; man.dy = dy * w;
          // On the move while the gather or the spread carries him.
          const moving = kind === 'huddle' ? t < HUDDLE_IN : t > SPREAD_FROM && t < SPREAD_END;
          if (moving && len > 0.5) {
            man.action = 'run'; man.gait = 6 + Math.floor(t / STEP_TICKS + p.slot) % 6; man.frame = man.gait % 6;
            const sign = kind === 'huddle' ? 1 : -1;
            man.toward = { x: dx * sign, y: dy * sign };
          }
        }
      }
    }
    men.push(man);
  }
  return { kind, men };
}

/** Where the picture's clock stands: the ticks a break has stood still on screen, added to the sim's. */
export class BreakClock {
  private since = -1;
  private tick = -1;
  private held = 0;

  /**
   * Called once a frame with the snapshot on screen. `stalled`: the sim is not stepping (full time,
   * or held for a card) though the picture should play on; a sim held by the player's own pause
   * is not stalled, so the picture stands still with it. Resets when the phase changes or the
   * picture jumps (#682): back, or forward by more ticks than this frame's time can have played
   * (a seek; the clock it carried belonged to the other end of the break).
   */
  advance(cur: Snapshot, deltaMs: number, speed: number, stalled: boolean): number {
    const since = cur.phase?.since ?? -1;
    const played = Math.ceil(Math.max(0, deltaMs) * Math.max(0, speed) / TICK_MS) + 1;
    const jumped = this.tick >= 0 && (cur.tick < this.tick || cur.tick - this.tick > played);
    if (since !== this.since || jumped) { this.since = since; this.held = 0; }
    this.tick = cur.tick;
    if (stalled && (cur.phase?.kind === 'half-time' || cur.phase?.kind === 'full-time')) {
      // Enough to see every break picture through; no further, so it never grows without bound.
      this.held = Math.min(FT_GONE, this.held + Math.max(0, deltaMs) * speed / TICK_MS);
    }
    return this.held;
  }
}

/** The man's entry in a break scene. */
export function breakMan(scene: BreakScene | null, p: Pick<PlayerSnap, 'side' | 'slot'>): BreakMan | undefined {
  return scene?.men.find((m) => m.side === p.side && m.slot === p.slot);
}
