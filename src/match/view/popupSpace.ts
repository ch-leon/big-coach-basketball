// Layout in world pixels. The text has a screen-sized footprint, the players don't.
import { POPUP_EDGE, type PopupView } from './popups';

type Point = { x: number; y: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/**
 * Find the nearest clear rectangle for a whole call. A closest position is
 * either directly over the anchor or flush with an obstacle on at least one
 * axis. Sweep the gaps in each of those columns, including the screen edges.
 */
function findGap(
  anchor: Point, width: number, height: number, view: PopupView, zoom: number,
  occupied: readonly PopupView[], previous?: Point,
): (PopupView & { offset: Point }) | undefined {
  const margin = POPUP_EDGE / zoom, gap = 5 / zoom;
  const left = view.left + margin, right = view.left + view.width - margin - width;
  const top = view.top + margin, bottom = view.top + view.height - margin - height;
  if (right < left || bottom < top) return undefined;

  const x0 = clamp(anchor.x - width / 2, left, right);
  const y0 = clamp(anchor.y - height, top, bottom);
  // Keep a call on the same side while the players cross or the camera pans.
  const px = previous ? clamp(x0 + previous.x, left, right) : x0;
  const py = previous ? clamp(y0 + previous.y, top, bottom) : y0;
  const blocks = occupied.filter(b => b.left < right + width + gap && b.left + b.width > left - gap &&
    b.top < bottom + height + gap && b.top + b.height > top - gap);
  if (!blocks.some(b => b.left < px + width + gap && b.left + b.width > px - gap &&
      b.top < py + height + gap && b.top + b.height > py - gap)) {
    return { left: px, top: py, width, height, offset: { x: px - x0, y: py - y0 } };
  }

  blocks.sort((a, b) => a.top - b.top);
  let best: PopupView | undefined;
  let score = Infinity;
  function column(x: number) {
    if (x < left || x > right) return;
    const cost = (x - x0) ** 2 + (previous ? 3 * (x - px) ** 2 : 0);
    if (cost >= score) return;
    let start = top;
    function consider(end: number) {
      if (end < start) return;
      const y = clamp(previous ? (y0 + 3 * py) / 4 : y0, start, end);
      const distance = cost + (y - y0) ** 2 + (previous ? 3 * (y - py) ** 2 : 0);
      if (distance < score) {
        best = { left: x, top: y, width, height };
        score = distance;
      }
    }
    for (const b of blocks) {
      if (b.left - gap >= x + width - 1e-6 || b.left + b.width + gap <= x + 1e-6) continue;
      consider(b.top - height - gap);
      start = Math.max(start, b.top + b.height + gap);
      if (start > bottom) return;
    }
    consider(bottom);
  }
  column(previous ? (x0 + 3 * px) / 4 : x0);
  for (const b of blocks) {
    column(b.left + b.width + gap);
    column(b.left - width - gap);
  }
  if (best) return { ...best, offset: { x: best.left - x0, y: best.top - y0 } };
  return undefined;
}

/** Keep the whole call legible. Only compress a group if no full-size gap fits. */
export function popupSpace(
  anchor: Point, width: number, height: number, peak: number, view: PopupView,
  zoom: number, occupied: readonly PopupView[], previous?: Point,
) {
  const margin = POPUP_EDGE / zoom;
  const scale = Math.min(peak / zoom, (view.width - 2 * margin) / width, (view.height - 2 * margin) / height);
  if (!(scale > 0)) return;
  for (const size of [scale, scale * .84]) {
    const box = findGap(anchor, width * size, height * size, view, zoom, occupied, previous);
    if (box) return { ...box, scale: size / peak };
  }
  return undefined;
}
