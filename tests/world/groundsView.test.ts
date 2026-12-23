import { describe, expect, it } from 'vitest';
import { CLUB_PITCH, FACILITY_PLOTS, PITCH_COACH, PITCH_KEEPER, PITCH_PASS_PAIR, PITCH_PHYSIO, PLOT_SIZE, TRAINING_KIT, PITCH_DRILL_LANES } from '../../src/data/grounds';
import { FACILITY_CATALOG, type FacilityDefId } from '../../src/data/facility';
import { facilityArt, facilityOrigin } from '../../src/art/grounds/facilities';
import { gridToScreen } from '../../src/world/iso';
import { densityFor } from '../../src/world/viewport';
import { BUILDING_ROOM, MIN_OPENING_SCALE, openingFocus, openingZoom } from '../../src/world/groundsView';

// A phone's clear view in art px: the screen less the side navigation and the top strip.
const PHONE = { width: 844 - 156, height: 390 - 32 };
const SMALL_PHONE = { width: 667 - 124, height: 375 - 32 };

const shows = (view: typeof PHONE, focus: { x: number; y: number }, cell: { x: number; y: number }) => {
  const p = gridToScreen(cell.x, cell.y);
  return Math.abs(p.x - focus.x) < view.width / 2 && Math.abs(p.y - focus.y) < view.height / 2;
};
const middle = (plot: { x: number; y: number }) => ({ x: plot.x + PLOT_SIZE / 2, y: plot.y + PLOT_SIZE / 2 });

describe('the opening view of the grounds (#1727)', () => {
  it.each([1, 1.5, 2, 2.625, 3, 3.5, 4])('opens a phone at a whole, readable zoom on a %s× screen', ratio => {
    const density = densityFor(ratio);
    // The whole club fits a phone at about 0.32 CSS px per art px.
    const zoom = openingZoom(0.32 * density, 0.25 * density, density);
    expect(Number.isInteger(zoom)).toBe(true);
    expect(zoom / density).toBeGreaterThanOrEqual(MIN_OPENING_SCALE);
    expect(zoom / density).toBeLessThan(1.4);
  });

  it('shows the whole club where it is already readable, and never opens past the scenery', () => {
    expect(openingZoom(2.4, 1.1, 2)).toBe(2);
    expect(openingZoom(1.3, 1.2, 1)).toBe(2);
  });

  it.each([['844 × 390', PHONE], ['667 × 375', SMALL_PHONE]])('frames a new club’s session and an empty plot at %s', (_, view) => {
    const focus = openingFocus(view, [], false);
    for (const cell of [...PITCH_PASS_PAIR, PITCH_COACH, PITCH_PHYSIO, { x: 18, y: 14 }]) expect(shows(view, focus, cell)).toBe(true);
    expect(FACILITY_PLOTS.filter(plot => shows(view, focus, middle(plot))).length).toBeGreaterThanOrEqual(2);
  });

  it.each([['844 × 390', PHONE], ['667 × 375', SMALL_PHONE]])('brings the whole of any single building into view at %s', (_, view) => {
    for (const plot of FACILITY_PLOTS) {
      for (const departing of [false, true]) {
        const focus = openingFocus(view, [plot], departing);
        const { x, y } = middle(plot);
        const at = gridToScreen(x, y);
        expect(Math.abs(at.x - focus.x) + BUILDING_ROOM.side, `${plot.x},${plot.y}`).toBeLessThanOrEqual(view.width / 2);
        expect(focus.y - at.y + BUILDING_ROOM.up, `${plot.x},${plot.y}`).toBeLessThanOrEqual(view.height / 2);
        expect(at.y - focus.y + BUILDING_ROOM.down, `${plot.x},${plot.y}`).toBeLessThanOrEqual(view.height / 2);
      }
    }
  });

  it('leaves room for every building at every level', () => {
    for (const defId of Object.keys(FACILITY_CATALOG) as FacilityDefId[]) {
      if (defId === 'grandstand') continue;
      const { w, h } = FACILITY_CATALOG[defId].footprint;
      for (const level of [1, 2, 3] as const) {
        const { buf } = facilityArt(defId, level);
        const origin = facilityOrigin({ w, h }, buf.h);
        const top = gridToScreen(0, 0).y - gridToScreen(PLOT_SIZE / 2, PLOT_SIZE / 2).y - origin.y * buf.h;
        expect(-top, `${defId} ${level}`).toBeLessThan(BUILDING_ROOM.up);
        expect(top + buf.h, `${defId} ${level}`).toBeLessThan(BUILDING_ROOM.down);
        expect(buf.w / 2, `${defId} ${level}`).toBeLessThan(BUILDING_ROOM.side);
      }
    }
  });

  it('moves for the nearest building only', () => {
    expect(openingFocus(PHONE, [{ x: 13, y: 13 }, { x: 32, y: 17 }], false)).toEqual(openingFocus(PHONE, [{ x: 13, y: 13 }], false));
  });

  it('shows the gate while the squad boards the bus', () => {
    expect(shows(PHONE, openingFocus(PHONE, [], true), { x: 18, y: 23 })).toBe(true);
    expect(shows(PHONE, openingFocus(PHONE, [], false), { x: 18, y: 23 })).toBe(false);
  });

  it('keeps training gear on the turf, clear of everyone working there', () => {
    const { x, y, w, h } = CLUB_PITCH;
    const taken = [...PITCH_DRILL_LANES.flat(), ...PITCH_PASS_PAIR, ...PITCH_KEEPER, PITCH_COACH, PITCH_PHYSIO].map(c => `${c.x},${c.y}`);
    for (const kit of TRAINING_KIT) {
      expect(kit.x >= x && kit.x < x + w && kit.y >= y && kit.y < y + h).toBe(true);
      expect(taken).not.toContain(`${kit.x},${kit.y}`);
    }
  });
});
