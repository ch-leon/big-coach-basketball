// src/match/view/tryMob.ts — after a try (#668) the scorer's nearest team-mates are drawn
// gathering round him to cheer, each on his own (no hugs or chest-bumps: match-big-moments.md),
// and eased back before the conversion. Where they are drawn only: the sim's positions are
// untouched, as with the contact layout. A pure function of one snapshot, so pause, seek and
// replay agree; the view interpolates two of them like any position.
import { MID_X } from '../core/field';
import type { PlayerSnap, Side, Snapshot } from '../core/snapshot';

/** Ticks to gather (about a second at ×1), the hold, and the ease back; all back by MOB_BACK, before the try phase ends (LIVE.tryTicks) and the conversion's positions take over. */
export const MOB_IN = 18;
export const MOB_HOLD = 31;
export const MOB_BACK = 48;
/** Metres from the scorer they gather at. */
const RING_M = 2.6;
/** A mate is drawn at most this far (m) from where the sim has him: no streaking after a man who has run off. */
const MOB_MAX_M = 6;
/** Mates within MOB_NEAR_M of the scorer join; the pull fades out by MOB_FAR_M (continuous, so nobody pops). */
const MOB_NEAR_M = 10;
const MOB_FAR_M = 14;
/** At most this many: the fifth-nearest's distance fades the fourth out as they meet. */
const MOB_COUNT = 4;

/**
 * The camera's side of the scorer, as an angle on the field: the pitch is drawn on a diagonal, so
 * it lies between infield and the near touchline when he scores at the left end, just where his
 * mates run in from. There they pull up beside and behind him, MOB_OPEN round from the camera at
 * least, so nobody stands over his celebration (#1568). At the right end infield is behind him.
 */
const CAMERA_SIDE = Math.atan2(7.68, 8.47);
export const MOB_OPEN = (65 * Math.PI) / 180;
/** A man still crossing the camera's side keeps back this far (m): his head is then no higher than the scorer's boots. */
const FRONT_M = 6;

/**
 * Each slot's own place round a scorer at the left end, as an angle from the camera's side
 * (positive is towards the near touchline). It follows the side of him the sim walks that slot to
 * (live/positioning.ts) and never changes during a try, so nobody swaps sides. Two mates can still pass close on the way in.
 */
function placeOf(slot: number): number {
  const deg = Math.PI / 180;
  return slot >= 6 ? MOB_OPEN + (slot - 6) * 32 * deg : -(MOB_OPEN + (5 - slot) * 22 * deg);
}

/** A mate's spot at the left end, `k` of the way into the gather: round the scorer, never through him. */
function besideHim(p: PlayerSnap, d: number, scorer: PlayerSnap, k: number): { x: number; y: number } {
  const place = placeOf(p.slot);
  const a = Math.atan2(p.y - scorer.y, p.x - scorer.x) - CAMERA_SIDE;
  const is = Math.atan2(Math.sin(a), Math.cos(a));
  const angle = is + (place - is) * k * Math.min(1, MOB_MAX_M / Math.max(.01, Math.abs(place - is) * Math.max(d, RING_M)));
  const front = 1 - smooth(Math.abs(angle) / MOB_OPEN);
  const far = d + Math.max(-MOB_MAX_M, RING_M + (FRONT_M - RING_M) * front - d) * k;
  return { x: scorer.x + Math.cos(CAMERA_SIDE + angle) * far, y: scorer.y + Math.sin(CAMERA_SIDE + angle) * far };
}

export interface MobOffset { side: Side; slot: number; dx: number; dy: number }
export interface TryScene {
  /** The scoring side and ticks since the try. */
  side: Side;
  age: number;
  scorer: PlayerSnap;
  /** Field-metre offsets for the mates drawn gathered round him (zero for everyone else). */
  offsets: MobOffset[];
}

const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/** How far into the gather a try `age` ticks old is: 0 → 1 → 0, and 0 well before the conversion. */
export function mobWeight(age: number): number {
  if (age < 0 || age >= MOB_BACK) return 0;
  if (age < MOB_IN) return smooth(age / MOB_IN);
  if (age < MOB_HOLD) return 1;
  return 1 - smooth((age - MOB_HOLD) / (MOB_BACK - MOB_HOLD));
}

export function tryScene(s: Snapshot): TryScene | null {
  const scorer = s.players.find(p => p.tryTick !== undefined);
  if (!scorer || scorer.tryTick === undefined) return null;
  const age = s.tick - scorer.tryTick;
  const w = mobWeight(age);
  const mates = s.players.filter(p => p.side === scorer.side && p !== scorer && !p.binned)
    .map(p => ({ p, d: Math.hypot(p.x - scorer.x, p.y - scorer.y) }))
    .sort((a, b) => a.d - b.d || a.p.slot - b.p.slot);
  const cut = mates[MOB_COUNT]?.d ?? Infinity;
  const offsets: MobOffset[] = [];
  for (const { p, d } of mates.slice(0, MOB_COUNT)) {
    const near = 1 - smooth((d - MOB_NEAR_M) / (MOB_FAR_M - MOB_NEAR_M));
    const k = w * near * Math.min(1, (cut - d) / 2);
    if (k <= 0) continue;
    if (scorer.x < MID_X) {
      const to = besideHim(p, d, scorer, k);
      const dx = to.x - p.x; const dy = to.y - p.y;
      const fit = Math.min(1, MOB_MAX_M / Math.max(.01, Math.hypot(dx, dy)));
      offsets.push({ side: p.side, slot: p.slot, dx: dx * fit, dy: dy * fit });
      continue;
    }
    // Each comes in from his own side of the scorer and stops a stride short of him.
    const ux = d > .01 ? (p.x - scorer.x) / d : 1; const uy = d > .01 ? (p.y - scorer.y) / d : 0;
    let dx = scorer.x + ux * RING_M - p.x; let dy = scorer.y + uy * RING_M - p.y;
    const len = Math.hypot(dx, dy);
    if (len > MOB_MAX_M) { dx *= MOB_MAX_M / len; dy *= MOB_MAX_M / len; }
    offsets.push({ side: p.side, slot: p.slot, dx: dx * k, dy: dy * k });
  }
  return { side: scorer.side, age, scorer, offsets };
}
