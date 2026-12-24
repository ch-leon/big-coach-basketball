// src/ui/openers/clash.ts — the big hit: both packs charge and collide, the key men go head to head, the line
// between the clubs is shoved one way and the other, then the picture freezes, cracks and shatters.
import { board, fireworks, FIREWORKS_S, line, puffs, rect } from './pixels';
import { bust, halfLine, keysCard, man, middle, names, placing, plate, SIDES, type Frame, type Look } from './show';
import { blend, BLEED, easeIn, easeOut, FIRE, glow, INK, land, lerp, makeArt, scatter, shakeAt, type Stage } from './stage';
import { occasion } from './shed';

/** The join between the colours: it leans this far each way, with a tooth every TOOTH rows, all at 45°. */
const LEAN = 30;
const TOOTH = 24;
const bolt = (y: number, h: number): number => {
  const p = ((y % TOOTH) + TOOTH) % TOOTH;
  return Math.round(LEAN * (1 - 2 * y / h)) + (p < TOOTH / 2 ? p : TOOTH - p) - TOOTH / 4;
};

/** Each club's side of the bolt, painted once a match: its colour, the paper edge, half the ink. */
let sides: { key: string; art: [HTMLCanvasElement, HTMLCanvasElement]; reach: number } | null = null;
function paintSides(s: Stage, tone: readonly [Tone, Tone]): NonNullable<typeof sides> {
  const key = `${tone[0].c}.${tone[1].c}.${s.w}.${s.h}`;
  if (sides?.key === key) return sides;
  const { h } = s; const reach = Math.ceil(s.w / 2) + 60 + BLEED; // enough for the furthest shove
  const art = tone.map((c, i) => {
    const g = makeArt(reach + LEAN + TOOTH, h + BLEED * 2); const wide = g.canvas.width; const zero = i ? LEAN + TOOTH / 2 : reach;
    for (let y = -BLEED; y < h + BLEED; y++) {
      const x = zero + bolt(y, h); const row = y + BLEED;
      if (i) { rect(g, x, row, wide - x, 1, c.c); rect(g, x + 3, row, 4, 1, c.deep); rect(g, x, row, 3, 1, INK); }
      else { rect(g, 0, row, x, 1, c.c); rect(g, x - 7, row, 4, 1, c.lit); rect(g, x - 3, row, 3, 1, INK); }
    }
    return g.canvas;
  }) as [HTMLCanvasElement, HTMLCanvasElement];
  return (sides = { key, art, reach });
}

/** Both clubs' colours with speed lines, meeting on the bolt at `mid`; `shut` brings them in from the sides. */
function halves(f: Frame, mid: number, shut: number): void {
  const { s, show, t } = f; const { g, w, h } = s; const away = Math.round((1 - shut) * (w / 2 + LEAN + BLEED * 2));
  const tone = SIDES.map((side) => { const c = show[side].colour; return { c, lit: blend(c, '#ffffff', 0.22), deep: blend(c, INK, 0.2) }; }) as [Tone, Tone];
  const { art, reach } = paintSides(s, tone);
  g.drawImage(art[0], mid - away - reach, -BLEED); g.drawImage(art[1], mid + away - LEAN - TOOTH / 2, -BLEED);
  for (let i = 0; i < 30; i++) {
    const right = i % 2 === 1; const y = Math.round(scatter(i, 1) * h); const long = Math.round(26 + scatter(i, 3) * 70); const run = w / 2 + 160;
    const x = Math.round(((scatter(i, 4) * run + t * (330 + scatter(i, 2) * 380)) % run) - 90); const thick = 1 + Math.floor(scatter(i, 5) * 3); const edge = mid + bolt(y, h);
    if (!right && x + long < edge - away - 14) rect(g, x, y, long, thick, tone[0].lit);
    if (right && w - x - long > edge + away + 14) rect(g, w - x - long, y, long, thick, tone[1].deep);
  }
}
interface Tone { c: string; lit: string; deep: string }

/** Six a side, back rows first: how far back from the hit, and how far down the picture. */
const PACK = [[4, 74, -20], [5, 80, 4], [2, 46, -13], [3, 42, 8], [1, 8, -7], [0, 4, 12]] as const;
function packs(f: Frame, mid: number, gap: number, floor: number): void {
  for (const [i, back, down] of PACK) for (const side of SIDES) {
    const dir = side === 'away' ? 1 : -1;
    man(f.s, f.cast.man(side, i, Math.floor(f.t * 12.5 + i * 2)), mid + dir * (gap + back), floor + down, side === 'away');
  }
}

/** Cracks running out from the middle, more of them as `k` goes from 0 to 1. */
function cracks(s: Stage, k: number): void {
  const cx = Math.round(s.w / 2); const cy = Math.round(s.h * 0.5);
  for (let i = 0; i < 14; i++) {
    if (i / 14 > 0.3 + k) break;
    let x = cx; let y = cy; const a = i * 2.4; const n = 2 + Math.floor(k * 9);
    for (let j = 0; j < n; j++) {
      const turn = a + (scatter(i * 7 + j, 1) - 0.5) * 1.2; const nx = x + Math.cos(turn) * 28; const ny = y + Math.sin(turn) * 21;
      line(s.g, x + 1, y + 1, nx + 1, ny + 1, INK, 2); line(s.g, x, y, nx, ny, '#ffffff', j < 2 ? 2 : 1);
      x = nx; y = ny;
    }
  }
}

export const clash: Look = {
  cards(f) {
    const { s, show, cast, t: now } = f; const b = show.beats; const { w, h } = s;
    const frozen = now >= b.hush; const t = Math.min(now, b.hush); const still = frozen ? { ...f, t } : f; const men = b.keys > b.men; const heads = 0.24;
    s.begin(now, frozen ? shakeAt(now, [[b.hush, 4]]) : shakeAt(t, [[b.hit, 7], [b.home, 2], [b.away, 2], [b.v, 2], ...(men ? [[b.men + heads, 7] as const] : []), ...b.lines.map((l) => [l, 3] as const), [b.mick, 2]]));
    // The line gives ground on every key, one way then the other.
    const keys = show.kind === 'full' && t >= b.keys;
    const push = keys ? [44, -44, 14].reduce((x, to, i) => lerp(x, to, easeOut((t - (b.lines[i] ?? Infinity) + 0.1) / 0.3)), 0) : 0;
    const mid = Math.round(w / 2 + push);
    halves(still, mid, easeOut((t + 0.02) / 0.2));
    if (keys) {
      packs(still, mid, 16 + Math.round(Math.sin(t * 14)), h + 26);
      keysCard(still, [glow(show.home.colour), glow(show.away.colour)]);
    } else if (men && t >= b.men) {
      const u = t - b.men; const apart = u < heads ? lerp(180, 0, easeIn(u / heads)) : 16 * Math.exp(-(u - heads) * 5) + Math.round(Math.sin(t * 15));
      bust(s, cast.face('home', u > heads), Math.round(w / 2) - 82 - apart, h + 2, false); bust(s, cast.face('away', u > heads), Math.round(w / 2) + 82 + apart, h + 2, true);
      if (u > heads && u < heads + 0.4) burstLines(s, u - heads);
      plate(still, 'home', b.plates[0], '#ffffff'); plate(still, 'away', b.plates[1], '#ffffff');
      if (u > heads) s.wash('#ffffff', 0.8 - (u - heads) / 0.12);
    } else {
      const u = t - b.hit; const floor = h - 10;
      const gap = u < 0 ? lerp(18, w * 0.62, clampUp(-u / 0.3)) : 18 + Math.round(12 * Math.exp(-u * 6) * Math.sin(Math.min(u * 30, 3.1)) + Math.sin(t * 16));
      packs(still, mid, gap, floor);
      if (u >= 0) {
        if (u < 0.8) puffs(s.g, u, mid, floor + 4, { n: 50, wide: 150, up: 60, life: 0.8, size: 11, colours: ['#6f9e42', '#4f7d2f', '#8a6a45', '#f1ecdf'], seed: 3 });
        if (u < 0.3) burstLines(s, u);
        s.wash('#ffffff', 0.95 - u / 0.14);
      }
      if (show.score === null || t >= b.home) for (const side of SIDES) banner(still, side);
      middle(still, Math.round(w / 2), Math.round(h * 0.13) + Math.round(s.css(44)));
      if (show.score === null) occasion(still);
      halfLine(still);
    }
    s.flush();
    if (frozen) { // the colour goes out of it, and it starts to go
      const c = s.out; c.save(); c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(0, 0, s.canvas.width, s.canvas.height); c.restore();
      s.wash(INK, 0.28); cracks(s, (now - b.hush) / (b.go - b.hush)); s.flush();
      if (show.score !== null) halfLine(still); // still there to read, over the cracks
    }
  },
  burst(f, u, last) {
    const { s, show, t } = f;
    if (u > FIREWORKS_S) { s.begin(t, 0); return; }
    s.begin(t, shakeAt(u, [[0, 8]]));
    fireworks(s, u, [show.home.colour, '#ffffff', show.away.colour, '#ffd84a']);
    s.flush();
    if (u < 1) shards(s, u, last);
    s.wash('#ffffff', 0.95 - u / 0.16);
  },
};
const clampUp = (x: number): number => Math.min(1, Math.max(0, x)) ** (1 / 1.6);

function banner(f: Frame, side: 'home' | 'away'): void {
  const { s, show, t } = f; const k = land(t, show.beats[side], 0.18); if (k <= 0) return;
  const { w, h } = s; const away = side === 'away'; const wide = Math.round(w / 2 - (show.score === null ? 46 : 68) - (away ? s.right : s.left)); const tall = Math.round(s.css(88));
  const cx = Math.round((away ? w - s.right - 14 - wide / 2 : s.left + 14 + wide / 2) + (away ? 1 : -1) * (1 - k) * w * 0.6); const y = Math.round(h * 0.13) + Math.round(tall / 2);
  s.over((g) => board(g, cx, y, wide, tall, INK, '#ffffff'));
  names(f, side, cx, y - Math.round(s.css(24)), '#ffffff', wide - 14, 1);
  if (k >= 1) placing(f, side, cx, y + Math.round(tall / 2 + s.css(16)), wide);
}

/** Impact lines out of the hit. */
function burstLines(s: Stage, u: number): void {
  const cx = s.w / 2; const cy = s.h * 0.52;
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2 + 0.17; const from = 26 + easeOut(u / 0.3) * 110 + scatter(i, 7) * 14; const to = from + (30 + scatter(i, 8) * 34) * (1 - u / 0.4);
    line(s.g, cx + Math.cos(a) * from, cy + Math.sin(a) * from * 0.8, cx + Math.cos(a) * to, cy + Math.sin(a) * to * 0.8, i % 3 ? '#ffffff' : FIRE, 3);
  }
}

const ACROSS = 8; const DOWN = 4;
/** The last picture in pieces, thrown out past the camera. */
function shards(s: Stage, u: number, last: HTMLCanvasElement): void {
  const c = s.out; const W = s.canvas.width; const H = s.canvas.height;
  const at = (i: number, j: number): [number, number] => [
    (i / ACROSS + (i % ACROSS ? (scatter(i * 9 + j, 1) - 0.5) * 0.08 : 0)) * W, (j / DOWN + (j % DOWN ? (scatter(i * 9 + j, 2) - 0.5) * 0.14 : 0)) * H];
  c.imageSmoothingEnabled = false;
  for (let i = 0; i < ACROSS; i++) for (let j = 0; j < DOWN; j++) for (const [n, tri] of [[at(i, j), at(i + 1, j), at(i, j + 1)], [at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]].entries()) {
    const cx = (tri[0]![0] + tri[1]![0] + tri[2]![0]) / 3; const cy = (tri[0]![1] + tri[1]![1] + tri[2]![1]) / 3; const q = scatter(i * 31 + j * 2 + n, 5);
    const x = cx + (cx - W / 2) * u * (2.4 + q * 2); const y = cy + (cy - H / 2) * u * (2 + q) + H * 1.35 * u * u; if (y > H * 1.4) continue;
    c.save(); c.translate(x, y); c.rotate((q - 0.5) * u * 7); c.scale(1 + u * 0.6, 1 + u * 0.6);
    c.beginPath(); for (const [px, py] of tri) c.lineTo(px! - cx, py! - cy); c.closePath();
    c.save(); c.clip(); c.drawImage(last, -cx, -cy); c.restore();
    c.lineWidth = s.px; c.lineJoin = 'miter'; c.strokeStyle = '#ffffff'; c.stroke();
    c.restore();
  }
}
