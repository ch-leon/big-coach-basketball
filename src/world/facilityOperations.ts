// Headless facility operations shared by the placement controller and Undo.
import { GRID_W, GRID_H, GROUNDS } from '../config';
import { bus } from '../core/events';
import { getState, setState, type GameState } from '../core/state';
import { weekHeld } from '../core/time';
import { FACILITY_CATALOG, upgradeCost, type FacilityDef, type FacilityDefId } from '../data/facility';
import { buildPrice } from '../systems/buildPrice';
import { awaitingCampReplay } from '../systems/parkedLeagueFixture';
import { onEntrancePath } from './path';

export interface PlaceValidation {
  ok: boolean;
  reason?: string;
}

/**
 * Grid tiles occupied by a footprint anchored at origin (x, y). Used for both
 * overlap testing and path-grid blocking. Order is row-major (y outer, x inner).
 */
export function footprintTiles(
  def: FacilityDef,
  x: number,
  y: number,
): { x: number; y: number }[] {
  const tiles: { x: number; y: number }[] = [];
  for (let dy = 0; dy < def.footprint.h; dy++) {
    for (let dx = 0; dx < def.footprint.w; dx++) {
      tiles.push({ x: x + dx, y: y + dy });
    }
  }
  return tiles;
}

/** Options for validating a move rather than a new build (GitHub #78). */
export interface PlaceOpts {
  /** The facility being moved: its own footprint doesn't count as an overlap, and it isn't a duplicate. */
  ignoreId?: string;
  /** Money needed instead of the build cost (the move fee). */
  cost?: number;
}

/**
 * Pure placement validation. Checks, in order: footprint fully inside the grid,
 * no overlap with an existing facility's footprint, the entrance path left clear
 * (#395; facilities already on it in old saves stay put), no second copy of a
 * unique (income/gate) facility, and sufficient funds.
 * Returns the first failing reason (exact strings per spec) or { ok: true }.
 */
export function validatePlacement(
  state: GameState,
  defId: FacilityDefId,
  x: number,
  y: number,
  opts: PlaceOpts = {},
): PlaceValidation {
  const def = FACILITY_CATALOG[defId];
  const { w, h } = def.footprint;

  // Bounds — exclusive upper edge (x+w / y+h).
  if (x < 0 || y < 0 || x + w > GRID_W || y + h > GRID_H) {
    return { ok: false, reason: 'out-of-bounds' };
  }

  // Overlap — any occupied tile shared with an existing facility.
  const wanted = footprintTiles(def, x, y);
  const occupied = new Set<string>();
  for (const f of state.facilities) {
    if (f.id === opts.ignoreId) continue;
    const fDef = FACILITY_CATALOG[f.defId];
    for (const t of footprintTiles(fDef, f.x, f.y)) {
      occupied.add(`${t.x},${t.y}`);
    }
  }
  for (const t of wanted) {
    if (occupied.has(`${t.x},${t.y}`)) {
      return { ok: false, reason: 'overlap' };
    }
  }

  // The entrance path stays clear for new builds and moves (#395).
  if (wanted.some((t) => onEntrancePath(t.x, t.y))) {
    return { ok: false, reason: 'path' };
  }

  // Unique facilities (income/gate): a second copy would earn nothing extra.
  if (def.unique && state.facilities.some((f) => f.defId === defId && f.id !== opts.ignoreId)) {
    return { ok: false, reason: 'duplicate' };
  }

  // Funds — build cost is the level-1 price, less Bolts & All's discount (a move pays its fee instead).
  if (state.money < (opts.cost ?? buildPrice(state, def, 1))) {
    return { ok: false, reason: 'insufficient-funds' };
  }

  return { ok: true };
}

/** Everything spent on a facility at `level`: the build plus each upgrade. */
export function facilitySpend(def: FacilityDef, level: 1 | 2 | 3): number {
  let total = def.cost;
  for (let l = 2; l <= level; l++) total += upgradeCost(def, l as 2 | 3);
  return total;
}

/** Refund for demolishing: GROUNDS.DEMOLISH_REFUND_RATE of the build plus upgrades. */
export function demolishRefund(def: FacilityDef, level: 1 | 2 | 3, constructionSpend = facilitySpend(def, level)): number {
  return Math.round(constructionSpend * GROUNDS.DEMOLISH_REFUND_RATE);
}

/**
 * Demolish a facility: remove it and refund part of what it cost (ledger reason
 * `demolish:<defId>`). Returns the refund, or null if there is no such facility.
 */
export function demolishFacility(facilityId: string): number | null {
  const s = getState();
  const facility = s.facilities.find((f) => f.id === facilityId);
  if (weekHeld() || awaitingCampReplay(s) || !facility) return null;
  const def = FACILITY_CATALOG[facility.defId];
  const refund = demolishRefund(def, facility.level, facility.constructionSpend ?? 0);
  const balance = s.money + refund;
  setState({ facilities: s.facilities.filter((f) => f.id !== facilityId), money: balance });
  if (refund > 0) bus.emit('money:changed', { delta: refund, reason: `demolish:${facility.defId}`, balance });
  return refund;
}
