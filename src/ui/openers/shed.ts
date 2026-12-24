// src/ui/openers/shed.ts — the shed doors: steel in both clubs' colours slams shut with the sides on it, opens
// on the key men in the sheds, slams again for the keys, and bursts as the riff lands. The two edges are cut to
// lock into each other: one profile, one pixel across for one down, so they meet with no gap.
import { beam, fireworks, FIREWORKS_S, puffs, rect } from './pixels';
import { bust, halfLine, keysCard, man, middle, names, placing, plate, SIDES, type Frame, type Look } from './show';
import { blend, BLEED, clamp01, easeOut, glow, INK, inkOn, land, lerp, makeArt, shakeAt, type Stage } from './stage';

/** The teeth: this deep each side of the middle, one every PITCH rows. */
const DEPTH = 6;
const PITCH = 36;
/** Out from the teeth: the steel plate, then the hazard stripes, then the club's colour. */
const PLATE = 18;
const HAZARD = 12;
/** Half the width the edge takes up: names keep clear of it. */
const EDGE = PLATE + HAZARD + 4;

/** How far the join sits from the middle on row `y`. */
export function tooth(y: number): number {
  const p = ((y % PITCH) + PITCH) % PITCH; const slope = DEPTH * 2; const flat = PITCH / 2 - slope;
  if (p < slope) return p - DEPTH;
  if (p < slope + flat) return DEPTH;
  if (p < slope * 2 + flat) return DEPTH - (p - slope - flat);
  return -DEPTH;
}

const STEEL = { base: '#8d98a9', light: '#c9d2dd', dark: '#5a6577', deep: '#363f50' } as const;

/** One door, `half` wide to the middle, painted once a match. Its own middle line is at x = half (home) or DEPTH (away). */
function paintDoor(colour: string, away: boolean, half: number, h: number): HTMLCanvasElement {
  const g = makeArt(half + DEPTH, h); const w = half + DEPTH;
  // Painted as the home door and flipped for the visitors, apart from the teeth, which must still interlock.
  const at = (x: number, wide: number): number => (away ? w - x - wide : x);
  const bar = (x: number, y: number, wide: number, tall: number, c: string): void => { g.fillStyle = c; g.fillRect(at(x, wide), y, wide, tall); };
  const panel = half - EDGE;
  const lit = blend(colour, '#ffffff', 0.3); const shade = blend(colour, INK, 0.18); const deep = blend(colour, INK, 0.38);
  bar(0, 0, panel, h, colour);
  for (let x = panel - 12; x > -12; x -= 12) { bar(x, 0, 1, h, lit); bar(x + 9, 0, 2, h, shade); bar(x + 11, 0, 1, h, deep); }
  // A rail top and bottom, bolted on.
  for (const y of [BLEED, h - BLEED - 9]) {
    bar(0, y - (y === BLEED ? BLEED : 0), panel, 9 + BLEED, deep);
    bar(0, y === BLEED ? y + 9 : y - 1, panel, 1, INK); bar(0, y === BLEED ? y + 8 : y, panel, 1, shade);
    for (let x = panel - 10; x > 0; x -= 24) { bar(x, y + 3, 3, 3, INK); bar(x, y + 2, 2, 2, lit); }
  }
  // Hazard stripes in a straight band at 45°, ink either side.
  bar(panel, 0, HAZARD + 4, h, INK);
  const stripe = blend(colour, '#ffffff', 0.12);
  for (let y = 0; y < h; y++) for (let x = 0; x < HAZARD; x++) if (((x + y) % 16) < 8) bar(panel + 2 + x, y, 1, 1, stripe);
  // The steel, cut to the teeth.
  const from = panel + HAZARD + 4;
  for (let y = 0; y < h; y++) {
    const cut = half + (away ? -tooth(y - BLEED) : tooth(y - BLEED)); const wide = cut - from;
    bar(from, y, wide, 1, STEEL.base);
    bar(from, y, 2, 1, STEEL.light);
    bar(cut - 4, y, 2, 1, STEEL.light); bar(cut - 2, y, 1, 1, STEEL.dark); bar(cut - 1, y, 1, 1, INK);
  }
  for (let y = BLEED + 5; y < h; y += PITCH / 2) { bar(from + 4, y, 4, 4, STEEL.deep); bar(from + 4, y, 3, 3, STEEL.dark); bar(from + 4, y, 2, 2, STEEL.light); }
  return g.canvas;
}

let painted: { key: string; doors: [HTMLCanvasElement, HTMLCanvasElement]; room: HTMLCanvasElement } | null = null;
function art(s: Stage, colours: readonly [string, string]): NonNullable<typeof painted> {
  const key = `${colours.join()}.${s.w}.${s.h}`;
  if (painted?.key === key) return painted;
  const h = s.h + BLEED * 2; const half = Math.floor(s.w / 2) + BLEED;
  return (painted = { key, doors: [paintDoor(colours[0], false, half, h), paintDoor(colours[1], true, half, h)], room: paintRoom(s) });
}

/** The sheds: lockers, a bench, the floor. */
function paintRoom(s: Stage): HTMLCanvasElement {
  const w = s.w + BLEED * 2; const h = s.h + BLEED * 2; const g = makeArt(w, h); const floor = Math.round(h * 0.74);
  rect(g, 0, 0, w, h, '#0b101d');
  for (let x = (w / 2) % 36 - 36; x < w; x += 36) {
    rect(g, x, 12, 34, floor - 20, '#18223a'); rect(g, x, 12, 34, 1, '#2b3a5c'); rect(g, x, 12, 1, floor - 20, '#2b3a5c'); rect(g, x + 33, 12, 1, floor - 20, '#0d1424');
    for (let i = 0; i < 4; i++) rect(g, x + 9, 30 + i * 4, 16, 2, '#0b101d');
    rect(g, x + 27, 74, 2, 9, '#5a6577');
  }
  rect(g, 0, floor - 8, w, 3, '#3a4a6c'); rect(g, 0, floor - 5, w, 5, '#1f2b47'); rect(g, 0, floor, w, h, '#080c16');
  for (let x = 0; x < w; x += 24) rect(g, x, floor, 1, h, '#0f1627');
  return g.canvas;
}

/** Both doors, `open` of the way from shut to out of sight, plus `gap` pixels ajar. */
function doors(s: Stage, colours: readonly [string, string], open: number, gap = 0): void {
  if (open >= 1) return;
  const { doors: [l, r] } = art(s, colours); const mid = Math.floor(s.w / 2); const x = Math.round(open * (mid + BLEED + DEPTH)) + gap;
  // What they shade behind them.
  s.g.globalAlpha = 0.4; if (open > 0) { rect(s.g, -BLEED, -BLEED, mid - x + BLEED + 10, s.h + BLEED * 2, INK); rect(s.g, mid + x - 10, -BLEED, s.w, s.h + BLEED * 2, INK); } s.g.globalAlpha = 1;
  s.g.drawImage(l, mid - x - l.width + DEPTH, -BLEED);
  s.g.drawImage(r, mid + x - DEPTH, -BLEED);
}

const DUST = ['#e9e2d2', '#cfc6b2', '#b3a88f'] as const;
const slamDust = (f: Frame, at: number): void => { if (f.t >= at && f.t < at + 0.5) puffs(f.s.g, f.t - at, f.s.w / 2, f.s.h / 2, { n: 44, wide: 78, up: 0, tall: f.s.h, life: 0.5, size: 8, colours: DUST, seed: at }); };

/** Light pressing through the join while the music holds its breath. */
function leak(s: Stage, k: number, thump: number): void {
  const mid = Math.floor(s.w / 2); const { g } = s;
  for (const [wide, a, c] of [[26, 0.1, '#ffb84a'], [16, 0.16, '#ffc966'], [8, 0.3, '#ffe2a0']] as const) {
    const w = Math.round(wide * (0.35 + k * 0.65) + thump * 3); g.globalAlpha = a; g.fillStyle = c;
    for (let y = -BLEED; y < s.h + BLEED; y++) g.fillRect(mid + tooth(y) - w, y, w * 2, 1);
  }
  g.globalAlpha = 1; g.fillStyle = '#fffbe8';
  const gap = 1 + Math.round(k * 2 + thump);
  for (let y = -BLEED; y < s.h + BLEED; y++) g.fillRect(mid + tooth(y) - gap, y, gap * 2, 1);
}

export const shed: Look = {
  cards(f) {
    const { s, show, cast, t } = f; const b = show.beats; const { w, h } = s; const mid = Math.floor(w / 2);
    const colours = [show.home.colour, show.away.colour] as const; const full = b.keys > b.men || b.hush > b.keys;
    s.begin(t, shakeAt(t, [[b.hit, 6], [b.home, 2], [b.away, 2], [b.v, 2], ...(full ? [[b.men, 2], [b.keys, 6], ...b.lines.map((l) => [l, 1.5] as const)] as const : []), [b.hush, 3]]));
    const men = b.keys > b.men;
    const open = t < b.hit ? 1 - land(t, b.hit, 0.3) : !men || t < b.men ? 0 : t < b.keys - 0.22 ? easeOut((t - b.men) / 0.45) : t < b.keys ? 1 - land(t, b.keys, 0.22) : 0;
    const quiet = t >= b.hush;
    if (men && t >= b.men && t < b.keys) {
      const u = t - b.men; const near = easeOut(u / 0.35); const creep = Math.round(clamp01(u / 3.2) * 10);
      s.g.drawImage(art(s, colours).room, -BLEED, -BLEED);
      const at = Math.round(w * 0.26);
      beam(s.g, at - 40, at, h - 8, 96, glow(colours[0]), 1); beam(s.g, w - at + 40, w - at, h - 8, 96, glow(colours[1]), 1);
      bust(s, cast.face('home', t > b.plates[0]), lerp(-90, at, near) + creep, h + 2, false);
      bust(s, cast.face('away', t > b.plates[1]), lerp(w + 90, w - at, near) - creep, h + 2, true);
      plate(f, 'home', b.plates[0]); plate(f, 'away', b.plates[1]);
    }
    if (quiet) { // three knocks, each harder, and the light behind it
      const k = (t - b.hush) / (b.go - b.hush); const thump = Math.abs(Math.sin((t - b.hush) * 10)) ** 8 * (0.5 + k);
      doors(s, colours, 0);
      if (show.kind !== 'full') matchup(f, mid); s.flush();
      s.wash(INK, 0.35 * easeOut((t - b.hush) / 0.12)); leak(s, k, thump);
      if (show.score !== null) { middle(f, mid, Math.round(h * 0.5)); halfLine(f); } // the light stays behind what there is to read
    } else {
      doors(s, colours, open);
      if (open < 0.01 && t < b.men) matchup(f, mid);
      if (open < 0.01 && t >= b.keys && b.hush > b.keys) keysCard(f, [glow(colours[0]), glow(colours[1])]);
    }
    slamDust(f, b.hit); if (men) slamDust(f, b.keys);
    s.flush();
  },
  burst(f, u) {
    const { s, show, t } = f; const colours = [show.home.colour, show.away.colour] as const;
    if (u > FIREWORKS_S) { s.begin(t, 0); return; }
    s.begin(t, shakeAt(u, [[0, 8]]));
    fireworks(s, u, [colours[0], '#ffffff', colours[1], '#ffd84a']);
    doors(s, colours, easeOut(u / 0.5));
    puffs(s.g, u, s.w / 2, s.h * 0.85, { n: 90, wide: s.w * 0.6, up: 46, tall: 70, life: 0.75, size: 14, colours: ['#ffffff', '#e6e9f0', '#c6cddb'], seed: 9 });
    s.flush(); s.wash('#fff6d8', 0.95 - u / 0.2);
  },
};

function matchup(f: Frame, mid: number): void {
  const { s, show, cast, t } = f; const b = show.beats; const { w, h } = s;
  for (const side of SIDES) {
    const beat = b[side]; const k = land(t, beat, 0.2); if (k <= 0) continue;
    const away = side === 'away'; const room = mid - EDGE - (away ? s.right : s.left); const cx = Math.round(away ? mid + EDGE + room / 2 : mid - EDGE - room / 2);
    // Skip sits on the visitors' corner: their men stand in from it.
    const span = away ? Math.min(room, w - skipEdge(s) - mid - EDGE + 20) : room; const stand = away ? mid + EDGE + span / 2 : cx;
    for (const [i, dx] of [[1, -44], [2, 44], [0, 0]] as const) man(s, cast.man(side, i, 0), stand + dx, h - (i ? 5 : -3) + (1 - land(t, beat + (i ? 0.08 : 0), 0.2)) * 120, away);
    if (t < beat + 0.45) puffs(s.g, t - beat, stand, h - 4, { n: 16, wide: 80, up: 14, life: 0.45, size: 7, colours: DUST, seed: 3 });
    const top = Math.round(h * 0.17);
    names(f, side, cx, top, inkOn(show[side].colour), room - 12, k);
    if (k >= 1) placing(f, side, cx, top + Math.round(s.css(82)), room - 12);
  }
  middle(f, mid, Math.round(h * 0.5));
  halfLine(f);
  occasion(f);
}
const skipEdge = (s: Stage): number => Math.ceil(s.css(92)) + s.right;

export function occasion(f: Frame): void {
  const { s, show, t } = f; const words = show.occasion.toUpperCase(); if (!words) return;
  const k = easeOut((t - show.beats.hit) / 0.25); const m = s.measure(words, 17, { font: 'label' }); const tall = Math.round(m.h * 1.5); const y = lerp(-tall, tall / 2 + 2, k);
  s.over((g) => rect(g, s.w / 2 - m.w / 2 - 9, y - tall / 2 - 3, m.w + 18, tall + 3, INK));
  s.say(words, s.w / 2, y, 17, '#ffffff', { font: 'label' });
}
