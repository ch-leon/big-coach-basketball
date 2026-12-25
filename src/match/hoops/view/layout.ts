// src/match/hoops/view/layout.ts — how the court is projected and framed (spec §10).
// Pure: a viewport in, rectangles, a zoom and a camera position out, so it is tested
// without a browser.
//
// The projection is the rugby league pitch's: the 2:1 isometric grid of world/iso.ts, the
// length running down-right (+x, the way home attacks) and the width down-left (+y). It is
// in world px, and a world px is an art px: the floor, the hoops, the bodies and the
// ball are all painted and placed in it, so the only thing a viewport changes is the
// camera. Height goes straight up the screen, LIFT_PX to the metre.
//
// The camera sits at a whole number of canvas px per art px (as the rugby match's does),
// the biggest at which a half-court set fits the window, and frames the half in play:
// the hoop attacked, the ball and everyone up there with it. When that is more than the
// window holds (a fast break), it keeps the ball in and looks ahead to the hoop.
import { gridToScreen } from '../../../world/iso';
import { hoopAt, depthFrom, type Dir } from '../court';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Viewport {
  w: number;
  h: number;
}
export interface Point {
  x: number;
  y: number;
}

/** What the notch and the home bar cover, px. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

// ── The projection ───────────────────────────────────────────────────────────

/** Iso tiles to a court metre: 12 px sideways and 6 px down for each metre along or across. */
export const TILES_PER_M = 0.375;
/** World px for each metre above the floor. */
export const LIFT_PX = 16;

/** World px for one metre along (x) and one across (y). The projection is linear, so these are all of it. */
const ALONG = gridToScreen(TILES_PER_M, 0);
const ACROSS = gridToScreen(0, TILES_PER_M);

/** A court point (metres) and a height above it → world px. Writes into `out` when given one. */
export function courtToWorld(x: number, y: number, height = 0, out: Point = { x: 0, y: 0 }): Point {
  out.x = x * ALONG.x + y * ACROSS.x;
  out.y = x * ALONG.y + y * ACROSS.y - height * LIFT_PX;
  return out;
}

/** The floor point (metres) under a world px. */
export function worldToCourt(wx: number, wy: number, out: Point = { x: 0, y: 0 }): Point {
  const det = ALONG.x * ACROSS.y - ACROSS.x * ALONG.y;
  const x = (wx * ACROSS.y - wy * ACROSS.x) / det;
  out.y = (wy * ALONG.x - wx * ALONG.y) / det;
  out.x = x;
  return out;
}

/** A direction on the floor → the direction it points on screen (+x right, +y down; not normalised). */
export function headingToScreen(vx: number, vy: number, out: Point = { x: 0, y: 0 }): Point {
  return courtToWorld(vx, vy, 0, out);
}

// ── The layout ───────────────────────────────────────────────────────────────

export interface HoopsLayout {
  vp: Viewport;
  orientation: 'portrait' | 'landscape';
  /** The scoreboard strip, the court window and the DOM panel (feed and controls), CSS px. */
  board: Rect;
  court: Rect;
  panel: Rect;
  /** Canvas px per CSS px the layout was made for. */
  density: number;
  /** The camera: canvas px per art px, always a whole number. */
  zoom: number;
  /** CSS px per art px. */
  artPx: number;
  /** The court window in world px. */
  view: { w: number; h: number };
  /** Text sizes, CSS px. */
  boardPx: number;
  popupPx: number;
  panelPx: number;
  /** The panel's small print (the hint line). */
  hintPx: number;
}

export const MIN_TEXT_PX = 12;
/** The least a button is each way, CSS px: a fingertip. */
export const TOUCH_PX = 44;
/** A standing player, art px from soles to crown (guards a little under, centres a little over: art/hooper/), and half the room a body takes sideways. */
export const FIGURE_ART_PX = 37;
export const FIGURE_HALF_W = 13;

/** Upright, a side's name is over its score: two lines and the legs. */
const BOARD_PORTRAIT = 52;
const BOARD_LANDSCAPE = 34;
/** Upright, the panel below the court keeps at least this much height. */
const PANEL_MIN_PORTRAIT = 280;
/** On its side, the panel beside the court is this wide (a fraction of the width, capped). */
const PANEL_SIDE_FRACTION = 0.3;
const PANEL_SIDE_MAX = 300;
/** World px a half-court set takes, bodies and hoop and all: the camera zooms in as far as this still fits. */
export const SET_VIEW = { w: 260, h: 150 } as const;
/** Upright there is more height than court: past this many world px the window would only add rafters. */
const TALLEST_VIEW = 350;

/** Canvas px per art px: the most, in whole numbers, that leaves a half-court set in a window of `w` × `h` CSS px. */
export function zoomFor(w: number, h: number, density: number): number {
  return Math.max(1, Math.floor(Math.min((w * density) / SET_VIEW.w, (h * density) / SET_VIEW.h) + 1e-6));
}

/** The panel runs under the insets on its own edges and pads itself clear of them; the board and court stay out of them. */
export function hoopsLayout(vp: Viewport, safe: Insets = NO_INSETS, density = 1): HoopsLayout {
  const d = density > 0 ? density : 1;
  if (vp.h >= vp.w) {
    const board: Rect = { x: 0, y: safe.top, w: vp.w, h: BOARD_PORTRAIT };
    const top = board.y + board.h;
    const room = Math.max(0, vp.h - top - PANEL_MIN_PORTRAIT - safe.bottom);
    const zoom = zoomFor(vp.w, room, d);
    const court: Rect = { x: 0, y: top, w: vp.w, h: Math.min(room, (TALLEST_VIEW * zoom) / d) };
    const panel: Rect = { x: 0, y: court.y + court.h, w: vp.w, h: vp.h - court.y - court.h };
    return finish(vp, 'portrait', board, court, panel, d, zoom);
  }
  const side = Math.min(PANEL_SIDE_MAX, Math.round((vp.w - safe.left - safe.right) * PANEL_SIDE_FRACTION)) + safe.right;
  const w = vp.w - side - safe.left;
  const board: Rect = { x: safe.left, y: safe.top, w, h: BOARD_LANDSCAPE };
  const court: Rect = { x: safe.left, y: safe.top + BOARD_LANDSCAPE, w, h: Math.max(0, vp.h - BOARD_LANDSCAPE - safe.top - safe.bottom) };
  const panel: Rect = { x: vp.w - side, y: 0, w: side, h: vp.h };
  return finish(vp, 'landscape', board, court, panel, d, zoomFor(court.w, court.h, d));
}

function finish(vp: Viewport, orientation: HoopsLayout['orientation'], board: Rect, court: Rect, panel: Rect, density: number, zoom: number): HoopsLayout {
  const artPx = zoom / density;
  return {
    vp,
    orientation,
    board,
    court,
    panel,
    density,
    zoom,
    artPx,
    view: { w: court.w / artPx, h: court.h / artPx },
    boardPx: orientation === 'portrait' ? 18 : 16,
    popupPx: 16,
    panelPx: 13,
    hintPx: MIN_TEXT_PX,
  };
}

// ── The camera ───────────────────────────────────────────────────────────────

/** What the camera needs of a snapshot. */
export interface Framed {
  players: readonly { at: Point }[];
  ballAt: Point;
  dir: Dir;
}

/** A body further than this from the attacked baseline (a trailer, a man still getting back) is not waited for, metres. */
const UP_COURT_M = 16;
/** The ball never comes closer to the window's edge than this share of it, or this many world px. */
const BALL_ROOM = { share: 0.2, px: 56 } as const;
/** The ball at a man's chest, world px over the floor. */
const BALL_UP = 14;
/** Top of the hoop, metres. */
const HOOP_TOP_M = 4.2;
/** World px of air over a head, and of floor under a pair of feet. */
const AIR = 6;

const pt = { x: 0, y: 0 };
const box = { x0: 0, x1: 0, y0: 0, y1: 0 };
function take(x: number, y: number, up: number): void {
  box.x0 = Math.min(box.x0, x - FIGURE_HALF_W);
  box.x1 = Math.max(box.x1, x + FIGURE_HALF_W);
  box.y0 = Math.min(box.y0, y - up);
  box.y1 = Math.max(box.y1, y + AIR);
}
const within = (v: number, c: number, room: number): number => Math.max(c - room, Math.min(c + room, v));

/** The world point the window wants to be centred on. */
export function cameraTarget(l: HoopsLayout, s: Framed, out: Point = { x: 0, y: 0 }): Point {
  const hoop = hoopAt(s.dir);
  courtToWorld(hoop.x, hoop.y, 0, pt);
  box.x0 = box.y0 = Infinity;
  box.x1 = box.y1 = -Infinity;
  take(pt.x, pt.y, HOOP_TOP_M * LIFT_PX);
  for (const p of s.players) {
    if (depthFrom(p.at, s.dir) > UP_COURT_M) continue;
    courtToWorld(p.at.x, p.at.y, 0, pt);
    take(pt.x, pt.y, FIGURE_ART_PX + AIR);
  }
  courtToWorld(s.ballAt.x, s.ballAt.y, 0, pt);
  take(pt.x, pt.y, FIGURE_ART_PX + AIR);
  const { w, h } = l.view;
  out.x = within((box.x0 + box.x1) / 2, pt.x, w / 2 - Math.min(BALL_ROOM.px, w * BALL_ROOM.share));
  out.y = within((box.y0 + box.y1) / 2, pt.y - BALL_UP, h / 2 - Math.min(BALL_ROOM.px, h * BALL_ROOM.share));
  return out;
}

/** How fast the window eases to its target, per second of play. */
const PAN_RATE = 2.6;

/** One frame of the pan: `dt` seconds of play closer to the target. The same path at any frame rate. */
export function panCamera(cam: Point, target: Point, dt: number): Point {
  const k = 1 - Math.exp(-PAN_RATE * Math.max(0, dt));
  cam.x += (target.x - cam.x) * k;
  cam.y += (target.y - cam.y) * k;
  return cam;
}

/** World px → CSS px on the page, for a window centred on `cam`. */
export function toScreen(l: HoopsLayout, cam: Point, w: Point, out: Point = { x: 0, y: 0 }): Point {
  const x = l.court.x + l.court.w / 2 + (w.x - cam.x) * l.artPx;
  out.y = l.court.y + l.court.h / 2 + (w.y - cam.y) * l.artPx;
  out.x = x;
  return out;
}

/** A world px position on the canvas pixel grid, so art pixels land whole. */
export const snapPx = (l: HoopsLayout, v: number): number => Math.round(v * l.zoom) / l.zoom;

/**
 * A height (px above its floor point) eased so it never passes `room`: untouched below
 * 70% of the room, then flattened smoothly toward it, so an arc keeps its shape.
 */
export function keepInWindow(height: number, room: number): number {
  if (room <= 0) return 0;
  const knee = room * 0.7;
  if (height <= knee) return height;
  const span = room - knee;
  return knee + span * (1 - Math.exp(-(height - knee) / span));
}

/** Is a screen point inside the court window (with a pad)? */
export function inCourt(l: HoopsLayout, s: Point, pad = 0): boolean {
  return s.x >= l.court.x - pad && s.x <= l.court.x + l.court.w + pad && s.y >= l.court.y - pad && s.y <= l.court.y + l.court.h + pad;
}

/** Keep a pop-up of `w` × `h` centred at (x, y) inside a window `r` (any units, the same for all). */
export function clampPopup(r: Rect, x: number, y: number, w: number, h: number): Point {
  return {
    x: Math.max(r.x + w / 2, Math.min(r.x + r.w - w / 2, x)),
    y: Math.max(r.y + h / 2, Math.min(r.y + r.h - h / 2, y)),
  };
}

/**
 * Where a pop-up of `w` × `h` centred at (x, y) goes so it does not cover `keep` (the ring, as a
 * shot drops): over it, or under it when the window has no room above. Stays in the window `r`.
 */
export function popupClearOf(r: Rect, keep: Rect, x: number, y: number, w: number, h: number): Point {
  const at = clampPopup(r, x, y, w, h);
  if (Math.abs(at.x - keep.x - keep.w / 2) >= (w + keep.w) / 2 || at.y + h / 2 <= keep.y || at.y - h / 2 >= keep.y + keep.h) return at;
  const over = keep.y - h / 2;
  at.y = over - h / 2 >= r.y ? over : keep.y + keep.h + h / 2;
  return at;
}
