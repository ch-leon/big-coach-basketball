// src/fx/particleMath.ts — Phaser-free helpers for the particle FX layer
// (BAK-201, WU-14). Kept separate from particles.ts so the pure math (world
// mapping + emitter cap allocation) is unit-testable under the node test env
// (Phaser cannot import there — it needs a DOM `navigator`). particles.ts
// imports and re-exports these; tests import them directly.
//
// See ARCHITECTURE.md §5 (events), §7 (texture keys, iso projection).
import { TILE_W, TILE_H } from '../config';

/** Global ceiling on simultaneously-live particles for any single scene's FX. */
export const MAX_LIVE_PARTICLES = 300;

/** Per-emitter `maxAliveParticles` budgets: emitters are reused, so these hard-bound the live count. */
export const GROUNDS_CAPS = {
  coinSparkle: 20, // coin-sparkle burst near the HUD money corner
  dustPuff: 12, // grey dust at a placed facility
  confetti: 120, // full-screen premiership confetti (3s)
} as const;

/** Sum a caps table's per-emitter budgets. */
export function totalCaps(caps: Record<string, number>): number {
  return Object.values(caps).reduce((a, b) => a + b, 0);
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}


/**
 * Placed-facility grid origin → world (screen) point, using the same iso
 * projection + centring offset the GroundsScene applies to its tiles
 * (screenX = (gx - gy) * TILE_W/2, screenY = (gx + gy) * TILE_H/2). Pure mirror
 * of GroundsScene.cellToWorld so the dust puff lands on the facility.
 */
export function facilityToWorld(
  gx: number,
  gy: number,
  offsetX: number,
): { x: number; y: number } {
  return {
    x: (gx - gy) * (TILE_W / 2) + offsetX,
    y: (gx + gy) * (TILE_H / 2),
  };
}
