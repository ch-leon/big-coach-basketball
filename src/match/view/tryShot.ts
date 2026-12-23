// src/match/view/tryShot.ts — the camera and the clock on a try's celebration (#1568).
// The award already has a close-up; it let go just as the scorer began to celebrate. From
// his rise the camera holds him, the whole man with his arms up, until he is done, and at
// ×1 his reaction plays a little slower. Pure functions of one snapshot, so a pause, a
// seek or a skip cannot leave the camera behind, and a held-up carrier or a dive that
// scores nothing never has a shot: only the awarded man carries `tryTick`. Screen only:
// the sim's ticks and result are the same for a seed.
import type { Side, Snapshot } from '../core/snapshot';
import { screenDensity } from '../../world/viewport';
import { FRAME_MARGIN, kickFrame, type Frame, type FrameMargin, type WorldPt } from './kickLayer';

/** Ticks after the award: the camera moves in as he gets to his feet, and lets go once his reaction is over, before the conversion's positions (LIVE.tryTicks, 50). */
export const SHOT_IN = 13;
export const SHOT_OUT = 46;
/** Whole zoom steps in from the match's own, where the whole man fits; a close-up is one (ZOOM_CLOSE_STEPS). */
export const SHOT_ZOOM_STEPS = 2;
/** The man on screen, world px from his boots: to his raised hand, and either side of him. */
export const SHOT_UP = 52;
export const SHOT_HALF_W = 30;
/** Faster than this the whole try is over in under a second: the camera stays where it is. */
export const SHOT_MAX_SPEED = 2;

/** His reaction's pace at ×1, and the ticks it eases in and out over. The award to the conversion takes about four seconds. */
export const SHOT_PACE = 0.6;
const PACE_IN = [12, 16] as const;
const PACE_OUT = [45, 49] as const;

export interface TryShot {
  side: Side;
  slot: number;
  /** Ticks since the award. */
  age: number;
}

/** The scorer while a confirmed try is on screen, or null. */
export function tryShot(s: Snapshot): TryShot | null {
  if (s.phase?.kind !== 'try') return null;
  const scorer = s.players.find((p) => p.tryTick !== undefined);
  if (!scorer || scorer.tryTick === undefined) return null;
  const age = s.tick - scorer.tryTick;
  return age >= 0 ? { side: scorer.side, slot: scorer.slot, age } : null;
}

/** Whether the camera is on him at this age and playing speed. */
export function shotHeld(shot: TryShot | null, speed: number): shot is TryShot {
  return shot !== null && shot.age >= SHOT_IN && shot.age < SHOT_OUT && speed <= SHOT_MAX_SPEED + 0.01;
}

/** How fast his reaction plays against the rest of the match: 1 until he is rising, SHOT_PACE through it, 1 again by the conversion. */
export function shotPace(age: number): number {
  const ramp = ([a, b]: readonly [number, number]) => Math.max(0, Math.min(1, (age - a) / (b - a)));
  return 1 - (1 - SHOT_PACE) * (ramp(PACE_IN) - ramp(PACE_OUT));
}

/**
 * Screen px kept clear of him (`w`, `h` in CSS px). On a short landscape phone the Replay chip
 * sits at his height on the left and Play on at the right (matchOverlay.ts), so he stands
 * between them: the chip's line wraps at 36vw or 14rem (300 px holds that at Larger text), with
 * its edge, padding and countdown round it. Elsewhere the chip is above him, and a kick's margins do.
 */
export function shotMargin(w: number, h: number): FrameMargin {
  return w > h && h <= 450 ? { ...FRAME_MARGIN, left: Math.min(0.36 * w, 300) + 72, right: 112 } : FRAME_MARGIN;
}

/** The frame that holds the whole man, boots to raised hands, in the band the overlay leaves clear. `feet` is where he is drawn. */
export function shotFrame(feet: WorldPt, view: { width: number; height: number }, base: number, density = screenDensity()): Frame {
  // His middle comes first: kickFrame keeps the first point well inside the band.
  return kickFrame([
    { x: feet.x, y: feet.y - SHOT_UP / 2 },
    { x: feet.x - SHOT_HALF_W, y: feet.y - SHOT_UP },
    { x: feet.x + SHOT_HALF_W, y: feet.y },
  ], view, base + SHOT_ZOOM_STEPS, density, shotMargin(view.width / density, view.height / density));
}
