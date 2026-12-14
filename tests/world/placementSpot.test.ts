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
import { migrateState } from '../../src/core/save';
import { BOOT_DEAL_SAVE_VERSION } from '../../src/core/saveVersions';
import { createNewGame, getState, setState, SAVE_VERSION, type PlacedFacility } from '../../src/core/state';
import { FACILITY_CATALOG, type FacilityDefId } from '../../src/data/facility';
import { bus } from '../../src/core/events';
import { GRID_W, GRID_H } from '../../src/config';
import { FACILITY_PLOTS, STADIUM_SITE } from '../../src/data/grounds';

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

describe('saved facility placements (#395)', () => {
  function asV60(state: ReturnType<typeof createNewGame>) {
    const { camp: _camp, ...loop } = state.clubLoop;
    const { renewed: _renewed, ...sponsors } = loop.sponsors;
    const { miniMissions: _mini, ...rest } = state;
    return { ...rest, version: BOOT_DEAL_SAVE_VERSION, clubLoop: { ...loop, sponsors } };
  }


  it('moves older buildings to different fixed plots and keeps the saved stadium level and spend', () => {
    const raw = createNewGame('Path', 395);
    raw.facilities = [
      { id: 'onpath', defId: 'trainingPaddock', level: 1, x: MID - 1, y: 5 }, // covers the entrance column
      { id: 'canteen', defId: 'canteen', level: 1, x: 3, y: 3 },
      { id: 'stand', defId: 'grandstand', level: 2, x: 5, y: 7, constructionSpend: 90_000 },
    ];
    const res = migrateState(asV60(raw));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.version).toBe(SAVE_VERSION);
    expect(res.state.facilities.map(f => f.id)).toEqual(['onpath', 'canteen', 'stand']);
    expect(res.state.facilities[2]).toMatchObject({ ...STADIUM_SITE, level: 2, constructionSpend: 90_000 });
    expect(res.repairs.some(r => r.field === 'facilities')).toBe(true);
    expect(raw.facilities[0]!.y).toBe(5);
    expect(res.state.facilities.slice(0, 2).map(f => ({ x: f.x, y: f.y }))).toEqual([
      FACILITY_PLOTS[4], FACILITY_PLOTS[0],
    ]);
  });

  it('retains the highest duplicate level, and refunds its lower copy exactly once', () => {
    const s = createNewGame('Paths', 395);
    s.facilities = [
      { id: 'kept', defId: 'weightsRoom', level: 2, x: 5, y: 8, constructionSpend: 45_000 },
      { id: 'duplicate', defId: 'weightsRoom', level: 1, x: 10, y: 7, constructionSpend: 13_500 },
    ];
    const res = migrateState(asV60(s));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.facilities).toEqual([{ ...s.facilities[0], ...FACILITY_PLOTS[1] }]);
    expect(res.state.money).toBe(s.money + 13_500);
    expect(res.state.finance[0]?.facilities).toBe(13_500);
    expect(migrateState(res.state)).toMatchObject({ state: res.state, repairs: [] });
  });
});
