// src/ui/openers/show.ts — what every opener is handed to draw, and the pieces all three share: a man, a key
// man's plate, the keys, the score. Layout is in the stage's grid pixels; a frame is a pure function of the time.
import type { FormResult } from '../../systems/league';
import type { Beats, IntroKind } from './beats';
import type { Cast, Side } from './cast';
import { board, disc, rect, slab } from './pixels';
import { easeOut, FIRE, INK, inkOn, land, lerp, type SayOptions, type Stage } from './stage';

export interface ShowSide { /** "Port Augusta" over "Dust Devils". */ first: string; last: string; place: string; form: readonly FormResult[]; colour: string }
export interface ShowMan { surname: string; about: string; rating: number }
export interface Show {
  kind: IntroKind;
  beats: Beats;
  occasion: string;
  home: ShowSide;
  away: ShowSide;
  men: Record<Side, ShowMan> | null;
  keys: readonly string[];
  mick: string;
  /** The second half's: "12–6", and one thing to say. */
  score: string | null;
  line: string;
}
export interface Frame {
  s: Stage;
  show: Show;
  cast: Cast;
  /** Seconds since the cards opened. */
  t: number;
  /** Is the ground painted behind this yet? */
  ground: boolean;
}
/** One way to open a match: the cards up to the riff, then `burst`, over the live pitch, `u` seconds after it. */
export interface Look {
  cards(f: Frame): void;
  burst(f: Frame, u: number, last: HTMLCanvasElement): void;
}

export const SIDES = ['home', 'away'] as const;
/** How far up the words can sit: clear of Skip and its margin. */
export const skipTop = (s: Stage): number => s.h - Math.ceil(s.css(62));
/** The width Skip takes off the right-hand edge. */
export const skipWide = (s: Pick<Stage, 'css' | 'right'>): number => Math.ceil(s.css(96)) + s.right;
/** A line along the bottom, between the notch and Skip: its middle, and the most its words can take. */
export function lowLine(s: Stage): { x: number; max: number } {
  const from = s.left + 17; const to = s.w - skipWide(s) + 3;
  return { x: Math.round((from + to) / 2), max: to - from - 20 };
}

/** A man standing on (x, floor), facing right unless `flip`. */
export function man(s: Stage, art: HTMLCanvasElement | null, x: number, floor: number, flip: boolean): void {
  if (!art) return;
  const { g } = s;
  g.save(); g.translate(Math.round(x), Math.round(floor)); if (flip) g.scale(-1, 1);
  g.drawImage(art, -Math.round(art.width * 0.48), -Math.round(art.height * 0.88));
  g.restore();
}
/** A key man's head and shoulders at two grid pixels to one of his. */
export function bust(s: Stage, art: HTMLCanvasElement | null, x: number, floor: number, flip: boolean): void {
  if (!art) return;
  const { g } = s;
  g.save(); g.translate(Math.round(x), Math.round(floor)); if (flip) g.scale(-1, 1);
  g.drawImage(art, -art.width, -art.height * 2, art.width * 2, art.height * 2);
  g.restore();
}

/** Where a key man's plate rests: the two share what the notch and Skip leave, and never meet. */
export function plateSpan(s: Pick<Stage, 'w' | 'left' | 'right' | 'css'>, side: Side): { x: number; w: number } {
  const from = s.left + 22; const to = s.w - skipWide(s) - 5;
  const w = Math.min(156, Math.floor((to - from - 20) / 2)); // 20: their slanted ends, and air
  return { x: side === 'away' ? to - w : from, w };
}

/** His name, what he is, and his rating counting up. Lands on `beat`. */
export function plate(f: Frame, side: Side, beat: number, edge?: string): void {
  const { s, show, t } = f; const m = show.men?.[side]; const k = land(t, beat, 0.18);
  if (!m || k <= 0) return;
  const right = side === 'away'; const dir = right ? 1 : -1;
  const { x: rest, w } = plateSpan(s, side); const h = Math.round(s.box(66));
  const cx = Math.round(rest + w / 2 + dir * (1 - k) * s.w * 0.6);
  const cy = s.h - Math.round(h / 2) - 6;
  const box = Math.round(h * 0.95); const at = right ? cx - w / 2 + box / 2 : cx + w / 2 - box / 2; const colour = show[side].colour;
  s.over((g) => { board(g, cx, cy, w, h, INK, edge ?? colour); slab(g, at - box / 2 - h / 8, cy - h / 2, box, h, colour); });
  s.say(String(Math.round(m.rating * easeOut((t - beat) / 0.7))), at, cy, 36, inkOn(colour));
  const x = right ? cx + w / 2 - 6 : cx - w / 2 + 6; const o: SayOptions = { align: right ? 'right' : 'left', max: w - box - 14 };
  s.say(m.surname.toUpperCase(), x, cy - h * 0.17, 25, '#ffffff', o);
  s.say(m.about, x, cy + h * 0.24, 15, '#c4ccdc', { ...o, font: 'body', weight: 500 });
}

/** Where he sits on the ladder and his last few, under a side's name. */
export function placing(f: Frame, side: Side, x: number, y: number, max: number): void {
  const { s, show } = f; const d = show[side]; if (!d.place && !d.form.length) return;
  const size = 15; const w = s.measure(d.place, size, { font: 'body', max: max - 10 }).w; const pip = Math.round(s.css(14)); const gap = 2;
  const pips = d.form.length ? d.form.length * (pip + gap) + 4 : 0; const both = w + pips + 10 <= max;
  const tall = Math.round(s.css(24));
  const wide = (both ? w + pips : w) + 10;
  s.over((g) => {
    rect(g, x - wide / 2, y - tall / 2, wide, tall, INK);
    if (both) d.form.forEach((r, i) => rect(g, x + wide / 2 - 4 - (d.form.length - i) * (pip + gap), y - pip / 2, pip, pip, r === 'W' ? '#3fbf6f' : r === 'L' ? '#d8453a' : '#8490a8'));
  });
  s.say(d.place, x - wide / 2 + 5, y, size, '#ffffff', { font: 'body', align: 'left', max: max - 10 });
}

/** A line of words on its own board, slid in from one side by `k`. */
export function strap(s: Stage, text: string, cx: number, cy: number, css: number, k: number, o: SayOptions & { bg?: string; colour?: string; edge?: string; from?: 1 | -1; tall?: number } = {}): void {
  if (k <= 0) return;
  const max = o.max ?? s.w - 48 - Math.max(s.left, s.right) * 2; const m = s.measure(text, css, { ...o, max });
  const x = Math.round(cx + (o.from ?? 1) * (1 - k) * s.w); const h = Math.round(o.tall ?? m.h * 1.65);
  s.over((g) => board(g, x, cy, Math.ceil(m.w) + 20, h, o.bg ?? INK, o.edge ?? INK));
  s.say(text, x, cy, css, o.colour ?? '#ffffff', { ...o, max });
}

/** The keys, slapped up one a beat, then what Mick reckons. */
export function keysCard(f: Frame, colours: readonly [string, string]): void {
  const { s, show, t } = f; const b = show.beats; const { w, h } = s; const mid = Math.round(w / 2);
  const title = easeOut((t - b.keys) / 0.15); if (title <= 0) return;
  strap(s, 'KEYS TO THE GAME', mid, Math.round(h * 0.13), 24, 1, { bg: FIRE, colour: INK, zoom: lerp(1.5, 1, title) });
  show.keys.forEach((text, i) => strap(s, text, mid, Math.round(h * (0.31 + i * 0.155)), 20, land(t, b.lines[i] ?? b.mick, 0.18), { font: 'body', from: i % 2 ? 1 : -1, edge: colours[i % 2]! }));
  const k = land(t, b.mick, 0.18); const low = lowLine(s);
  if (k > 0) strap(s, `Mick: ${show.mick}`, low.x, Math.round(h * 0.82 + (1 - k) * 60), 17, 1, { font: 'body', bg: '#f4f1e8', colour: INK, max: low.max });
}

/** The second half's one thing to say. Drawn again over whatever comes over the card, so there is time to read it. */
export function halfLine(f: Frame): void {
  const { s, show, t } = f; if (!show.line) return;
  const low = lowLine(s);
  strap(s, show.line, low.x, Math.round(s.h * 0.85), 20, land(t, show.beats.lines[0]!, 0.18), { font: 'body', edge: FIRE, max: low.max });
}

/** The v, spun in, or the score, at (x, y). */
export function middle(f: Frame, x: number, y: number): void {
  const { s, show, t } = f; const k = land(t, show.beats.v, 0.16); if (k <= 0) return;
  if (show.score !== null) {
    const m = s.measure(show.score, 54); const zoom = lerp(2.2, 1, k);
    s.over((g) => board(g, x, y, Math.max(74, m.w + 26), Math.round(m.h * 1.35), FIRE));
    s.say(show.score, x, y, 54, INK, { zoom });
    return;
  }
  const r = Math.round(20 * lerp(2.4, 1, k));
  s.over((g) => { disc(g, x, y, r + 3, INK); disc(g, x, y, r, FIRE); });
  s.say('V', x, y, 40, INK, { zoom: lerp(2.4, 1, k) });
}

/** The two names a side goes by, the second the big one. */
export function names(f: Frame, side: Side, x: number, y: number, colour: string, max: number, k: number, o: SayOptions = {}): void {
  const d = f.show[side]; const zoom = lerp(2.2, 1, k); const gap = Math.round(f.s.css(42));
  const opts: SayOptions = { ...o, max, zoom, alpha: k };
  if (d.first) f.s.say(d.first.toUpperCase(), x, y, 26, colour, opts);
  f.s.say(d.last.toUpperCase(), x, y + (d.first ? gap : gap / 2), 44, colour, opts);
}
