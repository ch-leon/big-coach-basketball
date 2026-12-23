// Where the club grounds open (#1727). Pure and Phaser-free: the scene passes its viewport in
// canvas px and the buildings in grid cells, and gets back the camera's zoom and centre.
import { gridToScreen } from './iso';
import { PLOT_SIZE, type GroundCell } from '../data/grounds';

/** The least CSS px an art px covers when the grounds open, so a 24 px person is never a speck. */
export const MIN_OPENING_SCALE = 0.6;
/** The art px the tallest and widest buildings take from the middle of their plot, plus a small gap. */
export const BUILDING_ROOM = { side: 112, up: 104, down: 56 } as const;
/** Between the passing pair on the pitch and the two plots either side of the entrance path. */
const TRAINING_FOCUS: GroundCell = { x: 17, y: 10 };
/** The squad is on its way out of the gate, with the near side of the pitch still in view. */
const DEPARTURE_FOCUS: GroundCell = { x: 17, y: 17 };

/**
 * Zoom in canvas px per art px. It is always a whole number, so every art pixel is the same
 * size and stays crisp. Below 2 the whole club (`whole`) rarely lands on a whole number, so a
 * phone, a tablet and most laptops open closer in than that and only a big desktop window shows
 * all of it. `floor` is the least zoom that stays inside the scenery.
 */
export function openingZoom(whole: number, floor: number, density: number): number {
  return Math.max(1, Math.floor(whole), Math.ceil(floor), Math.ceil(MIN_OPENING_SCALE * density - 1e-9));
}

/**
 * The projected point (gridToScreen's space) to open on, for a clear view of `view` art px. It
 * is moved only as far as it takes to bring in the nearest building.
 */
export function openingFocus(
  view: { width: number; height: number }, buildings: readonly GroundCell[], departing: boolean,
): { x: number; y: number } {
  const cell = departing ? DEPARTURE_FOCUS : TRAINING_FOCUS;
  const focus = gridToScreen(cell.x, cell.y);
  const { side, up, down } = BUILDING_ROOM;
  const roomX = Math.max(0, view.width / 2 - side);
  const above = Math.max(0, view.height / 2 - up);
  const below = Math.max(0, view.height / 2 - down);
  let best: { x: number; y: number } | undefined;
  for (const b of buildings) {
    const at = gridToScreen(b.x + PLOT_SIZE / 2, b.y + PLOT_SIZE / 2);
    const x = Math.max(at.x - roomX, Math.min(at.x + roomX, focus.x));
    const y = Math.max(at.y - below, Math.min(at.y + above, focus.y));
    if (!best || Math.hypot(x - focus.x, y - focus.y) < Math.hypot(best.x - focus.x, best.y - focus.y)) best = { x, y };
  }
  return best ?? focus;
}
