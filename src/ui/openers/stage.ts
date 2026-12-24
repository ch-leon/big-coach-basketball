// src/ui/openers/stage.ts — what the match openers draw on (docs/specs/match-intros.md). Everything but the
// words goes on a small grid of whole pixels, blown up by a whole number, so the doors, smoke and fire are as
// crisp as the players standing in front of them. No smoothing, no gradients, no half pixels. The words are drawn
// at the screen's own density over it, and what is drawn after them covers them. Copying the grid to the screen is
// the dear part on a phone, so it is only done when there is new art to show; small boards go straight on (`over`).

/** The grid the openers are laid out for: 844×390 at two CSS pixels each. A screen gets the nearest whole size. */
const GRID_W = 422;
const GRID_H = 195;
/** Grid pixels drawn past each edge, so a shake never shows one. */
export const BLEED = 16;

export const INK = '#05070d';
export const FIRE = '#ff6b1a';

/** Whole device pixels to a grid pixel, for a screen this big (device pixels). */
export function gridScale(w: number, h: number): number {
  return Math.max(1, Math.round(Math.min(w / GRID_W, h / GRID_H)));
}

export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const easeOut = (x: number): number => 1 - (1 - clamp01(x)) ** 4;
export const easeIn = (x: number): number => clamp01(x) ** 3;
/** 0 to 1, speeding up, there exactly on `beat`. */
export const land = (t: number, beat: number, d = 0.2): number => easeIn((t - beat + d) / d);
/** The same scatter every time: the openers roll no dice. */
export function scatter(i: number, seed = 0): number {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
/** How hard the picture shakes at `t`, after hits of the given weight. */
export function shakeAt(t: number, hits: readonly (readonly [number, number])[]): number {
  return hits.reduce((a, [at, k]) => (t >= at && t < at + 0.36 ? a + k * (1 - (t - at) / 0.36) ** 2 : a), 0);
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (c: readonly number[]): string => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
export const blend = (a: string, b: string, k: number): string => { const p = rgb(a); const q = rgb(b); return toHex(p.map((v, i) => lerp(v, q[i]!, k))); };
const channel = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const light = (hex: string): number => { const [r, g, b] = rgb(hex); return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b); };
export function contrast(a: string, b: string): number {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** Ink or white, whichever reads better on `bg`. */
export const inkOn = (bg: string): string => (contrast(INK, bg) >= contrast('#ffffff', bg) ? INK : '#ffffff');
/** `hex` made light enough to read on ink, and to look like a light. */
export function glow(hex: string): string {
  // At full strength first, so a brown is an orange light and not a grey one.
  const top = Math.max(...rgb(hex));
  let c = top > 24 ? toHex(rgb(hex).map((v) => v * 255 / top)) : '#ffffff';
  for (let i = 0; i < 12 && contrast(c, INK) < 8; i++) c = blend(c, '#ffffff', 0.14);
  return c;
}

export interface Fonts { display: string; label: string; body: string }
export type FontName = keyof Fonts;
export interface SayOptions {
  font?: FontName;
  weight?: number;
  align?: 'left' | 'center' | 'right';
  /** Grid pixels it may run to: longer is set smaller. */
  max?: number;
  shadow?: string;
  alpha?: number;
  /** Set at this many times its size (a word slamming in). */
  zoom?: number;
}

/** Words on screen in the last frame, in CSS pixels. The phone check reads them (scripts/e2e-webkit/match/matchIntro.mjs). */
export interface Said { text: string; x: number; y: number; w: number; h: number; size: number }

type Ctx = CanvasRenderingContext2D;
const canvasOf = (w: number, h: number): HTMLCanvasElement => Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) });
export function makeArt(w: number, h: number): Ctx {
  const g = canvasOf(w, h).getContext('2d');
  if (!g) throw new Error('no canvas');
  g.imageSmoothingEnabled = false;
  return g;
}

export class Stage {
  /** The grid's size, and device pixels to each. */
  w = 0;
  h = 0;
  px = 1;
  /** Grid pixels kept clear of the notch, and of Skip on the right. */
  left = 0;
  right = 0;
  private art!: Ctx;
  /** Art drawn since the last flush. Ask for it at each use: that is what says there is something to flush. */
  private fresh = false;
  get g(): Ctx { this.fresh = true; return this.art; }
  /** The screen itself. */
  readonly out: Ctx;
  said: Said[] = [];
  private dpr = 1;
  /** Text grows and shrinks with the screen, but never under 14 CSS pixels (tests/ui/textSize.test.ts). */
  private text = 1;
  private sx = 0;
  private sy = 0;

  constructor(readonly canvas: HTMLCanvasElement, private readonly fonts: Fonts) {
    const out = canvas.getContext('2d');
    if (!out) throw new Error('no canvas');
    this.out = out;
  }

  /** Fits the screen: CSS size, density, and the notch on each side. True when anything changed. */
  fit(cssW: number, cssH: number, dpr: number, safe: { left: number; right: number }): boolean {
    const w = Math.round(cssW * dpr); const h = Math.round(cssH * dpr);
    if (w === this.canvas.width && h === this.canvas.height && this.art) return false;
    this.canvas.width = w; this.canvas.height = h;
    this.dpr = dpr;
    this.px = gridScale(w, h);
    this.w = Math.ceil(w / this.px); this.h = Math.ceil(h / this.px);
    this.text = Math.min(cssW / 844, cssH / 390);
    this.left = Math.ceil(safe.left * dpr / this.px); this.right = Math.ceil(safe.right * dpr / this.px);
    this.art = makeArt(this.w + BLEED * 2, this.h + BLEED * 2);
    return true;
  }

  /** CSS pixels as grid pixels. */
  css(n: number): number { return n * this.dpr / this.px; }
  /** The same for a box round words: it shrinks with them on a small phone, as far as they do. */
  box(n: number): number { return this.css(n * Math.min(1.25, Math.max(0.78, this.text))); }

  begin(t: number, shake: number): void {
    this.said = [];
    this.out.setTransform(1, 0, 0, 1, 0, 0);
    this.out.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.sx = Math.round(Math.sin(t * 91) * shake); this.sy = Math.round(Math.cos(t * 77) * shake * 0.7);
    this.wipe();
  }

  private wipe(): void {
    const g = this.art;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.w + BLEED * 2, this.h + BLEED * 2);
    g.setTransform(1, 0, 0, 1, BLEED, BLEED);
    g.globalAlpha = 1;
    this.fresh = false;
  }

  /** Puts the art drawn so far on the screen: words after this go over it, and art after this goes over them. */
  flush(): void {
    if (!this.fresh) return;
    this.out.imageSmoothingEnabled = false;
    this.out.drawImage(this.art.canvas, (this.sx - BLEED) * this.px, (this.sy - BLEED) * this.px, (this.w + BLEED * 2) * this.px, (this.h + BLEED * 2) * this.px);
    this.wipe();
  }

  /** Draws a few grid pixels straight onto the screen, over everything so far. */
  over(draw: (g: Ctx) => void): void {
    this.flush();
    const c = this.out;
    c.save();
    c.setTransform(this.px, 0, 0, this.px, this.sx * this.px, this.sy * this.px);
    draw(c);
    c.restore();
  }

  /** The size `css` pixels at 844×390 comes out at here, in CSS pixels. */
  private sized(css: number): number { return Math.max(14, css * this.text); }

  private set(css: number, o: SayOptions, text: string): { px: number; w: number } {
    const f = this.fonts[o.font ?? 'display'];
    const weight = o.weight ?? (o.font === 'label' ? 700 : o.font === 'body' ? 600 : 400);
    const face = (px: number): string => `${weight} ${px}px ${f}`;
    let px = this.sized(css) * this.dpr;
    this.out.font = face(px);
    let w = this.out.measureText(text).width;
    const max = o.max === undefined ? Infinity : o.max * this.px;
    if (w > max) {
      px *= max / w;
      this.out.font = face(px);
      w = this.out.measureText(text).width;
    }
    return { px, w };
  }

  /** Width and height of `text` in grid pixels. */
  measure(text: string, css: number, o: SayOptions = {}): { w: number; h: number } {
    const m = this.set(css, o, text);
    return { w: m.w / this.px, h: m.px / this.px };
  }

  /** Words centred on `y` (their capitals), at grid (x, y), over everything so far. */
  say(text: string, x: number, y: number, css: number, colour: string, o: SayOptions = {}): void {
    if (!text) return;
    this.flush();
    const c = this.out; const { px, w } = this.set(css, o, text); const zoom = o.zoom ?? 1; const align = o.align ?? 'center';
    c.save();
    c.translate((x + this.sx) * this.px, (y + this.sy) * this.px);
    c.scale(zoom, zoom);
    c.globalAlpha = o.alpha ?? 1;
    c.textAlign = align; c.textBaseline = 'alphabetic';
    const base = px * 0.36; const drop = Math.max(1, Math.round(px * 0.07));
    if (o.shadow) { c.fillStyle = o.shadow; c.fillText(text, drop, base + drop); }
    c.fillStyle = colour; c.fillText(text, 0, base);
    c.restore();
    const at = x * this.px - (align === 'center' ? w / 2 : align === 'right' ? w : 0);
    this.said.push({ text, x: at / this.dpr, y: (y * this.px - px * 0.5) / this.dpr, w: w / this.dpr, h: px / this.dpr, size: px / this.dpr });
  }

  /** One flat wash over everything so far. */
  wash(colour: string, alpha: number): void {
    if (alpha <= 0.01) return;
    this.flush();
    const c = this.out;
    c.save(); c.globalAlpha = Math.min(1, alpha); c.fillStyle = colour; c.fillRect(0, 0, this.canvas.width, this.canvas.height); c.restore();
  }
}
