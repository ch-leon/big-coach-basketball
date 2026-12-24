import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildFacility,
  validatePlacement,
  validatePlotPlacement,
  validateMove,
  validCells,
  suggestSpot,
  besidePath,
  overlapping,
  reasonText,
  fits,
} from '../../src/world/placement';
import { onEntrancePath } from '../../src/world/path';
import { createNewGame, getState, setState, type PlacedFacility } from '../../src/core/state';
import { FACILITY_CATALOG, type FacilityDefId } from '../../src/data/facility';
import { bus } from '../../src/core/events';
import { GRID_W, GRID_H } from '../../src/config';
import { FACILITY_PLOTS } from '../../src/data/grounds';

const MID = Math.floor(GRID_W / 2); // the entrance column

beforeEach(() => {
  bus.clear();
  createNewGame('Test Club', 1);
  setState({ money: 1_000_000 });
});

const place = (...fs: Omit<PlacedFacility, 'level'>[]): void =>
  setState({ facilities: fs.map((f) => ({ level: 1, ...f })) });

describe("validatePlacement — 'path' (#395)", () => {
  it('refuses a footprint covering the entrance path, with its own message', () => {
    expect(validatePlacement(getState(), 'trainingPaddock', MID, 5)).toEqual({ ok: false, reason: 'path' });
    expect(validatePlacement(getState(), 'trainingPaddock', MID - 1, 5)).toEqual({ ok: false, reason: 'path' });
    expect(validatePlacement(getState(), 'trainingPaddock', MID + 1, 5)).toEqual({ ok: true });
    expect(validatePlacement(getState(), 'trainingPaddock', MID - 2, 5)).toEqual({ ok: true });
    expect(reasonText('path')).toBe('Keep the entrance path clear.');
  });

  it('moves must use a fixed plot even when the existing building was placed on the old path', () => {
    place({ id: 'old', defId: 'trainingPaddock', x: MID, y: 5 }); // a save from before #395
    const f = getState().facilities[0]!;
    expect(validateMove(getState(), f, MID, 8)).toEqual({ ok: false, reason: 'plot' });
    const { x, y } = FACILITY_PLOTS[0]!;
    expect(validateMove(getState(), f, x, y).ok).toBe(true);
    // It still blocks overlap as usual.
    expect(validatePlacement(getState(), 'weightsRoom', MID - 1, 6)).toEqual({ ok: false, reason: 'overlap' });
  });

  it('bounds and overlap still come first', () => {
    expect(validatePlacement(getState(), 'trainingPaddock', MID, GRID_H - 1).reason).toBe('out-of-bounds');
  });
});

describe('validCells (#395)', () => {
  it('lists the sixteen plots, money aside, clear of the entrance path', () => {
    setState({ money: 0 });
    const cells = validCells(getState(), 'trainingPaddock');
    expect(cells).toEqual(FACILITY_PLOTS);
    expect(cells).toHaveLength(16);
    for (const c of cells) {
      expect(onEntrancePath(c.x, c.y) || onEntrancePath(c.x + 1, c.y)).toBe(false);
      expect(fits(validatePlotPlacement(getState(), 'trainingPaddock', c.x, c.y))).toBe(true);
    }
  });

  it('leaves out spots under existing facilities; a move ignores the facility itself', () => {
    const site = FACILITY_PLOTS[0]!;
    place({ id: 'a', defId: 'trainingPaddock', ...site });
    const build = validCells(getState(), 'weightsRoom');
    expect(build).not.toContainEqual(site);
    const move = validCells(getState(), 'trainingPaddock', { ignoreId: 'a' });
    expect(move).toContainEqual(site);
  });

  it('is empty for any facility already built', () => {
    place({ id: 'g', defId: 'grandstand', x: 2, y: 2 });
    expect(FACILITY_CATALOG.grandstand.unique).toBe(true);
    expect(validCells(getState(), 'grandstand')).toEqual([]);
    place({ id: 'p', defId: 'trainingPaddock', ...FACILITY_PLOTS[0]! });
    expect(validCells(getState(), 'trainingPaddock')).toEqual([]);
  });

  it('the purchase command rejects free placement, duplicate facilities, and a stand on an ordinary lot', () => {
    const [first, second] = FACILITY_PLOTS;
    expect(buildFacility('trainingPaddock', 4, 4)).toBeNull();
    expect(buildFacility('trainingPaddock', first!.x, first!.y)).not.toBeNull();
    expect(buildFacility('trainingPaddock', second!.x, second!.y)).toBeNull();
    expect(buildFacility('grandstand', second!.x, second!.y)).toBeNull();
    expect(getState().facilities).toHaveLength(1);
    expect(getState().money).toBe(992_000);
  });
});

describe('suggestSpot (#395)', () => {
  it('picks the free spot nearest the middle of the screen', () => {
    const spot = suggestSpot(getState(), 'trainingPaddock', { x: 5.5, y: 13.5 });
    expect(spot).toEqual(FACILITY_PLOTS[1]);
  });

  it('picks a plot next to the entrance rather than on it', () => {
    const spot = suggestSpot(getState(), 'trainingPaddock', { x: MID, y: 13.5 })!;
    expect(spot).not.toBeNull();
    expect(onEntrancePath(spot.x, spot.y) || onEntrancePath(spot.x + 1, spot.y)).toBe(false);
    expect(spot).toEqual(FACILITY_PLOTS[4]);
    expect(besidePath(FACILITY_CATALOG.trainingPaddock, MID + 1, spot.y)).toBe(true);
  });

  it('steps around what is already built', () => {
    const site = FACILITY_PLOTS[1]!;
    place({ id: 'a', defId: 'trainingPaddock', ...site });
    const spot = suggestSpot(getState(), 'weightsRoom', { x: site.x + 0.5, y: site.y + 0.5 })!;
    expect(validatePlacement(getState(), 'weightsRoom', spot.x, spot.y).ok).toBe(true);
    expect(spot).not.toEqual(site);
  });

  it('still suggests a spot when money is short (the bar says what is missing)', () => {
    setState({ money: 0 });
    expect(suggestSpot(getState(), 'teamGym', { x: 5, y: 5 })).not.toBeNull();
  });

  it('is null when nothing fits, and deterministic otherwise', () => {
    place({ id: 'g', defId: 'grandstand', x: 2, y: 2 });
    expect(suggestSpot(getState(), 'grandstand', { x: 5, y: 5 })).toBeNull();
    const a = suggestSpot(getState(), 'canteen', { x: 13.2, y: 7.7 });
    expect(suggestSpot(getState(), 'canteen', { x: 13.2, y: 7.7 })).toEqual(a);
  });

  it('every facility gets a spot on a fresh grounds wherever the view is', () => {
    for (const defId of Object.keys(FACILITY_CATALOG) as FacilityDefId[]) {
      for (const centre of [{ x: 0, y: 0 }, { x: MID, y: MID }, { x: GRID_W, y: GRID_H }]) {
        const spot = suggestSpot(getState(), defId, centre)!;
        expect(validatePlacement(getState(), defId, spot.x, spot.y).ok).toBe(true);
      }
    }
  });
});

describe('overlapping (#395)', () => {
  it('names the facility in the way, ignoring the one being moved', () => {
    place({ id: 'a', defId: 'teamGym', x: 2, y: 2 });
    expect(overlapping(getState(), 'trainingPaddock', 3, 3)?.defId).toBe('teamGym');
    expect(overlapping(getState(), 'trainingPaddock', 6, 6)).toBeUndefined();
    expect(overlapping(getState(), 'teamGym', 3, 3, 'a')).toBeUndefined();
  });
});
