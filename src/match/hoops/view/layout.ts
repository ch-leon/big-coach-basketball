// src/match/hoops/view/layout.ts — how the court fits a phone (spec §10, M1's question).
// Pure: a viewport in, rectangles and sizes out, so it is tested without a browser.
//
// The framing. Upright, the court runs up the screen, its 15 m width across the
// phone's width: that is as big as a player can be drawn. The window shows the half
// being attacked and a few metres past half-way, and travels with the ball up the
// court in transition, so the move to the other end is seen, not cut. On its side the
// screen's height is the limit either way: half a court is no bigger than the whole
// court, so the whole court is shown and nothing pans; the controls sit beside it.
//
// The art (art/*) is pixel art, one art pixel a whole number of canvas pixels so it
// stays crisp at any devicePixelRatio: `artPx` is that size in CSS px. Bodies stand
// upright on the floor plan, and height is drawn straight up the screen at `liftPx`
// per metre, so a rim 3.05 m up sits where a shot's flight ends.
import type { Vec } from '../../core/vec';
import { HOOPS } from '../knobs';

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

/** What the notch and the home bar cover, px. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export interface HoopsLayout {
  vp: Viewport;
  orientation: 'portrait' | 'landscape';
  /** Pixels per metre. */
  scale: number;
  /** The scoreboard strip, the court window and the DOM panel (feed and controls). */
  board: Rect;
  court: Rect;
  panel: Rect;
  /** Metres of court length the window shows, and whether it travels with the ball. */
  windowM: number;
  pans: boolean;
  /**
   * Upright, metres the window may show past the far baseline's margin: the far hoop's
   * board is drawn up the screen from its spot, past the baseline, and must stay in view.
   * Zero on its side (the hoops rise across the court there).
   */
  headroomM: number;
  /** Sizes, px. */
  markerR: number;
  numberPx: number;
  boardPx: number;
  popupPx: number;
  panelPx: number;
  /** The panel's small print (the hint line). */
  hintPx: number;
  /** Canvas px per CSS px the layout was made for. */
  density: number;
  /** CSS px per art pixel: a whole number of canvas px. */
  artPx: number;
  /** A standing player's height on screen, CSS px, and CSS px per metre of height above the floor. */
  figureH: number;
  liftPx: number;
}

/** Room around the court for the inbounder and the stanchion behind each baseline. */
export const MARGIN_M = 1.2;
/** Beyond each sideline: the apron, the courtside crowd on one side and the benches on the other. */
export const APRON_M = 2.1;
const BOARD_PORTRAIT = 44;
const BOARD_LANDSCAPE = 34;
/** Upright, the panel below the court keeps at least this much height. */
const PANEL_MIN_PORTRAIT = 280;
/** On its side, the panel beside the court is this wide (a fraction of the width, capped). */
const PANEL_SIDE_FRACTION = 0.3;
const PANEL_SIDE_MAX = 300;
/** A marker is drawn at least this big, larger than scale if need be (spec §10's fallback). */
const MARKER_MIN_PX = 10;
const MARKER_M = 0.45;

export const MIN_TEXT_PX = 12;

/** A standing player, art px from soles to crown (art/players.ts paints to it). */
export const FIGURE_ART_PX = 28;
/** The height, metres, a standing figure is drawn as: the scale for anything lifted off the floor. */
const FIGURE_M = 2;
/** Upright figures are drawn about this many metres of floor tall, before snapping to whole canvas px. */
const FIGURE_FLOOR_M = 1.7;

/** The top of a backboard, metres up, and how far in from its baseline it stands. */
const BOARD_TOP_M = 3.95;
const BOARD_IN_M = HOOPS.court.hoopIn - 0.375;

/** Upright: metres of floor past the far baseline's margin the far board reaches up the screen (and a little air). */
function farHeadroom(scale: number, density: number): number {
  const liftPx = (FIGURE_ART_PX * artPixel((FIGURE_FLOOR_M * scale) / FIGURE_ART_PX, density)) / FIGURE_M;
  return Math.max(0, (BOARD_TOP_M * liftPx) / scale - BOARD_IN_M - MARGIN_M + 0.25);
}

/** CSS px per art px: the nearest whole number of canvas px (at least one) to `wantCss`. */
export function artPixel(wantCss: number, density: number): number {
  const d = density > 0 ? density : 1;
  return Math.max(1, Math.round(wantCss * d)) / d;
}

/** The panel runs under the insets on its own edges and pads itself clear of them; the board and court stay out of them. */
export function hoopsLayout(vp: Viewport, safe: Insets = NO_INSETS, density = 1): HoopsLayout {
  const c = HOOPS.court;
  const across = c.width + 2 * APRON_M;
  const full = c.length + 2 * MARGIN_M;
  if (vp.h >= vp.w) {
    const board: Rect = { x: 0, y: safe.top, w: vp.w, h: BOARD_PORTRAIT };
    const top = board.y + board.h;
    const scale = vp.w / across;
    const room = Math.max(0, vp.h - top - PANEL_MIN_PORTRAIT - safe.bottom);
    const headroomM = farHeadroom(scale, density);
    const windowM = Math.min(full + headroomM, room / scale);
    const court: Rect = { x: 0, y: top, w: vp.w, h: windowM * scale };
    const panel: Rect = { x: 0, y: court.y + court.h, w: vp.w, h: vp.h - court.y - court.h };
    return finish({ vp, orientation: 'portrait', scale, board, court, panel, windowM, pans: windowM < full + headroomM - 1e-9, headroomM }, density);
  }
  const side = Math.min(PANEL_SIDE_MAX, Math.round((vp.w - safe.left - safe.right) * PANEL_SIDE_FRACTION)) + safe.right;
  const avail = { w: vp.w - side - safe.left, h: vp.h - BOARD_LANDSCAPE - safe.top - safe.bottom };
  const board: Rect = { x: safe.left, y: safe.top, w: avail.w, h: BOARD_LANDSCAPE };
  const scale = Math.min(avail.w / full, avail.h / across);
  const court: Rect = { x: safe.left + (avail.w - full * scale) / 2, y: safe.top + BOARD_LANDSCAPE + (avail.h - across * scale) / 2, w: full * scale, h: across * scale };
  const panel: Rect = { x: vp.w - side, y: 0, w: side, h: vp.h };
  return finish({ vp, orientation: 'landscape', scale, board, court, panel, windowM: full, pans: false, headroomM: 0 }, density);
}

type Sized = 'markerR' | 'numberPx' | 'boardPx' | 'popupPx' | 'panelPx' | 'hintPx' | 'density' | 'artPx' | 'figureH' | 'liftPx';

function finish(l: Omit<HoopsLayout, Sized>, density: number): HoopsLayout {
  const markerR = Math.max(MARKER_MIN_PX, MARKER_M * l.scale);
  const artPx = artPixel((FIGURE_FLOOR_M * l.scale) / FIGURE_ART_PX, density);
  const figureH = FIGURE_ART_PX * artPx;
  return {
    ...l,
    markerR,
    numberPx: Math.max(MIN_TEXT_PX, Math.round(markerR * 1.15)),
    boardPx: l.orientation === 'portrait' ? 18 : 16,
    popupPx: Math.max(16, Math.round(l.scale * 0.8)),
    panelPx: 13,
    hintPx: MIN_TEXT_PX,
    density: density > 0 ? density : 1,
    artPx,
    figureH,
    liftPx: figureH / FIGURE_M,
  };
}

/** The court x at the middle of the window: on the ball, pushed toward the hoop it attacks, kept on the floor. */
export function cameraTarget(l: HoopsLayout, ballX: number, dir: 1 | -1): number {
  const c = HOOPS.court;
  if (!l.pans) return c.length / 2 + l.headroomM / 2;
  const half = l.windowM / 2;
  const lo = half - MARGIN_M;
  const hi = c.length + MARGIN_M + l.headroomM - half;
  // Lead the ball: with it at the top of the key, the attacked baseline sits at the window's edge.
  return Math.max(lo, Math.min(hi, ballX + dir * (half - HOOPS.spots.pg.depth)));
}

/** Court metres → screen px, for a window centred on court x `centreX`. Upright, +x is up the screen. */
export function toScreen(l: HoopsLayout, centreX: number, p: Vec): { x: number; y: number } {
  const c = HOOPS.court;
  const cx = l.court.x + l.court.w / 2;
  const cy = l.court.y + l.court.h / 2;
  if (l.orientation === 'portrait') return { x: cx + (p.y - c.width / 2) * l.scale, y: cy - (p.x - centreX) * l.scale };
  return { x: cx + (p.x - centreX) * l.scale, y: cy + (p.y - c.width / 2) * l.scale };
}

/** toScreen without the allocation, for the per-frame draw: writes into `out`. */
export function toScreenInto(l: HoopsLayout, centreX: number, x: number, y: number, out: { x: number; y: number }): { x: number; y: number } {
  const c = HOOPS.court;
  const cx = l.court.x + l.court.w / 2;
  const cy = l.court.y + l.court.h / 2;
  if (l.orientation === 'portrait') {
    out.x = cx + (y - c.width / 2) * l.scale;
    out.y = cy - (x - centreX) * l.scale;
  } else {
    out.x = cx + (x - centreX) * l.scale;
    out.y = cy + (y - c.width / 2) * l.scale;
  }
  return out;
}

/** A CSS px position on the canvas pixel grid, so art pixels land whole. */
export const snapPx = (l: HoopsLayout, v: number): number => Math.round(v * l.density) / l.density;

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
export function inCourt(l: HoopsLayout, s: { x: number; y: number }, pad = 0): boolean {
  return s.x >= l.court.x - pad && s.x <= l.court.x + l.court.w + pad && s.y >= l.court.y - pad && s.y <= l.court.y + l.court.h + pad;
}

/** Keep a pop-up of `w` × `h` px centred at (x, y) inside the court window. */
export function clampPopup(l: HoopsLayout, x: number, y: number, w: number, h: number): { x: number; y: number } {
  const r = l.court;
  return {
    x: Math.max(r.x + w / 2, Math.min(r.x + r.w - w / 2, x)),
    y: Math.max(r.y + h / 2, Math.min(r.y + r.h - h / 2, y)),
  };
}
