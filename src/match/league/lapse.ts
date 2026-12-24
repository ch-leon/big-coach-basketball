import { clamp } from '../core/vec';

/**
 * Ball-watching (#1203, BAK-208 §5.2): when an attacker catches an ordinary pass
 * in open play, the line defender marking him can be caught watching the ball.
 * He comes up with the line but drifts in toward where the pass came from, off
 * his man; the line still counts him on his man but he makes no tackle, and the
 * carrier runs at the hole. Overridable as `lapse.*`; `on: 0` draws nothing and
 * changes nothing.
 */
export const LAPSE = {
  on: 1,
  chance: 0.35,
  iqSafe: 70,
  iqSpan: 40,
  curve: 2,
  tired: 0.25,
  ticks: 40,
  sizeFloor: 0.5,
  shadeM: 4,
  channelM: 4,
  markM: 6,
};

/** Mixed into the match seed for the lapse's own dice, so the match's main stream is never drawn for it. */
export const LAPSE_SEED_MIX = 0x1203b0a7;

/** How far short of switched on he is: footy IQ below `iqSafe`, and tired legs reading like a duller head. 0 never lapses, 1 is full. */
export function lapseShortfall(hoopsIQ: number, tiredness: number): number {
  return clamp((LAPSE.iqSafe - hoopsIQ) / Math.max(1e-6, LAPSE.iqSpan) + LAPSE.tired * tiredness, 0, 1);
}

/** His chance when the ball goes to his man: steep on the shortfall, so an average head rarely switches off. */
export function lapseChance(shortfall: number): number {
  return shortfall <= 0 ? 0 : Math.min(1, LAPSE.chance * shortfall ** LAPSE.curve);
}

/** How long he is caught and how far he drifts: both scale from `sizeFloor` at the smallest shortfall to the full size at 1. */
export function lapseSize(shortfall: number): { ticks: number; shadeM: number } {
  const f = LAPSE.sizeFloor + (1 - LAPSE.sizeFloor) * clamp(shortfall, 0, 1);
  return { ticks: Math.max(1, Math.round(LAPSE.ticks * f)), shadeM: LAPSE.shadeM * f };
}
