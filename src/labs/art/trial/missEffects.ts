import { noise2 } from '../../../art/pixel';
import { ink, palette, PixelBuffer } from '../chibi/ink';
import { boot, turn } from '../chibi/limbs';
import { reduce } from '../chibi/scale';
import type { Uniform } from './frame';
import type { MissFrame } from './miss';
import { breakHighlight } from './breakHighlight';
import { dummyHighlight } from './dummyHighlight';
import { launchHeight, missedPlayer } from './missPose';

// A local tile leaves room for turf, glass and the boot to travel past the silhouette.
export const MISS_WIDTH = 192, MISS_HEIGHT = 152;
const X = MISS_WIDTH / 2, Y = 106;
export const MISS_FOOT = Y / MISS_HEIGHT;
const { sin, cos, round, PI } = Math;
const limit = (v: number) => Math.max(0, Math.min(v, 1));

function star(b: PixelBuffer, x: number, y: number, r: number, c = 0xffe55c) {
  b.line(x - r, y, x + r, y, c);
  b.line(x, y - r, x, y + r, c);
  b.set(round(x), round(y), 0xffffff);
}

function oval(b: PixelBuffer, x: number, y: number, w: number, h: number, c: number, alpha: number) {
  for (let i = -Math.floor(h); i <= h; i++) {
    const r = round(w * Math.sqrt(1 - (i / h) ** 2));
    b.fillRect(round(x) - r, round(y) + i, r * 2 + 1, 1, c, alpha);
  }
}

function turf(b: PixelBuffer, age: number, power: number) {
  if (age < 0 || age > 25) return;
  for (let i = 0; i < 28; i++) {
    const theta = i * 2.4;
    const t = limit(age / ((7 + noise2(i, 4) * 10) * power));
    if (t >= 1) continue;
    const d = (8 + 29 * t) * power;
    const h = 4 * t * (1 - t) * (5 + noise2(i, 7) * 21) * power;
    const x = round(X + d * cos(theta)), y = round(Y + d * .4 * sin(theta) - h);
    const r = i % 4 === 0 ? round(1.6 * power) : 1;
    b.fillRect(x - r, y, 2 * r, r + 1, 0x543427);
    b.line(x - r, y, x + r, y - 1, i % 2 ? 0xa8d45e : 0xd79b58);
  }
}

function flyingBoot(b: PixelBuffer, person: Uniform, x: number, y: number, angle: number) {
  const shoe = new PixelBuffer(44, 44);
  boot(shoe, turn([22, 22], angle)(-5, -2), angle, palette(person.look, person.kit));
  shoe.outline(ink);
  b.blit(reduce(shoe, 2), round(x) - 11, round(y) - 11);
}

// The shoulder strike opens out behind the falling player, away from the ball.
function shoulderBurst(b: PixelBuffer, frame: number) {
  if (frame < 2 || frame >= 17) return;
  const t = (frame - 2) / 15;
  for (let i = 0; i < 12; i++) {
    const a = PI * (.52 + i / 11);
    const r = 18 + 40 * t;
    const tip = r + (i % 2 ? 28 : 13) * (1 - t);
    const point = (d: number, offset: number) => ({
      x: X + 9 + d * cos(a + offset), y: Y - 33 + d * sin(a + offset) * .85,
    });
    const width = .16 * (1 - t);
    b.fillPoly([point(r, -width), point(tip, 0), point(r, width)], 0xff881f);
    b.fillPoly([point(r, -width * .65), point(tip - 4, 0), point(r, width * .65)], 0xfff595);
  }
}

// Two boots spin off at different speeds. Keep the runner's lane (on
// the right in local space) clear and return each shoe as he sits up.
function pairOfBoots(b: PixelBuffer, person: Uniform, frame: number) {
  if (frame < 5 || frame >= 34) return;
  for (const far of [true, false]) {
    const flight = far ? 17 : 21;
    const point = (f: number) => {
      const t = limit((f - 5) / flight);
      const bounce = limit((f - 5 - flight) / (29 - flight));
      const x = X + (far ? -5 - 73 * t * (2 - t) : 19 - 59 * t * (2 - t));
      const h = (far ? 68 : 89) * 4 * t * (1 - t);
      return [x + (X + 15 - x) * bounce, Y - 6 - h - 4 * bounce * (1 - bounce) * 26] as const;
    };
    const [x, y] = point(frame);
    for (let i = 6; i >= 1; i--) {
      const [a, c] = point(frame - i);
      const [u, v] = point(frame - i + 1);
      const width = Math.round((6 - i) * .58);
      for (let j = -width; j <= width; j++) {
        const color = !j ? 0xfff6ac : Math.abs(j) === width ? 0xe8461a : 0xffb128;
        b.line(a + j, c, u + j, v, color, (7 - i) / 6);
      }
    }
    const angle = (far ? -1 : 1) * (frame - 5) * 31;
    flyingBoot(b, person, x, y, angle);
    if (frame > 9 && frame < 24) star(b, x + 9, y - 6, 2);
  }
}

function looseBoot(b: PixelBuffer, person: Uniform, t: number) {
  if (t < 9 || t > 34) return;
  const u = limit((t - 9) / 15), v = limit((t - 24) / 9);
  const x = X - 21 + 44 * u + 31 * v;
  const y = Y - 38 - 26 * u - 37 * 4 * u * (1 - u) + 59 * v - 19 * 4 * v * (1 - v);
  const angle = 90 + 630 * u + 360 * v;
  flyingBoot(b, person, x, y, angle);
  if (t >= 24 && t <= 27) {
    for (let i = -1; i <= 1; i++) star(b, X + 23 + i * 11, Y - 76 + 4 * Math.abs(i), 27 - t);
  }
}

// Split the silhouette with a fixed Voronoi pattern. Cell boundaries are shared
// across all wearers and frames, including a replay that starts mid-flight.
interface Facet { x: number; y: number; pixels: { x: number; y: number; edge: boolean }[] }
let pattern: Facet[] | undefined;
function facets() {
  if (pattern) return pattern;
  const cells: Facet[] = Array.from({ length: 56 }, (_, i) => ({
    x: 12 * (i % 7) + round(noise2(i, 1) * 10), y: 10 * Math.floor(i / 7) + round(noise2(i, 2) * 9), pixels: [],
  }));
  for (let y = 0; y < 84; y++) for (let x = 0; x < 88; x++) {
    let first = Infinity, next = Infinity, cell = cells[0]!;
    for (const c of cells) {
      const d = (x - c.x) ** 2 + (y - c.y) ** 2;
      if (d < first) { next = first; first = d; cell = c; }
      else if (d < next) next = d;
    }
    cell.pixels.push({ x, y, edge: Math.sqrt(next) - Math.sqrt(first) < 1.15 });
  }
  return pattern = cells;
}

function glass(b: PixelBuffer, src: PixelBuffer, origin: number, frame: number) {
  const t = Math.max(0, frame - 11);
  const fade = 1 - limit((frame - 26) / 8);
  for (const [i, cell] of facets().entries()) {
    const theta = Math.atan2(cell.y - 39, cell.x - origin) + (noise2(i, 3) - .5) * .8;
    const vx = cos(theta) * (1 + noise2(i, 4) * 2);
    const vy = sin(theta) * 1.6 - 1 - noise2(i, 5);
    const floor = 74 + round(24 * (noise2(i, 6) - .5));
    const landing = (-vy + Math.sqrt(vy * vy + .72 * Math.max(0, floor - cell.y))) / .36;
    const air = Math.min(landing, t * 1.45), after = t * 1.45 - air;
    const dx = vx * (air + Math.min(3, after * .35));
    const dy = air * (vy + .18 * air) - Math.max(0, after * (1.5 - .2 * after));
    const a = air * (noise2(i, 8) - .5) * .8;
    const sx = .18 + .82 * Math.abs(cos(air * (.1 + noise2(i, 9) * .25)));
    const sy = 1 - .6 * limit(after / 5);
    const cx = X - origin + cell.x + dx, cy = Y - 74 + cell.y + dy;
    const cosine = cos(a), sine = sin(a);
    let visible = false;
    for (const { x, y, edge } of cell.pixels) {
      const { color, alpha } = src.get(x, y);
      if (!alpha) continue;
      visible = true;
      const distance = Math.hypot(x - origin, y - 40) / 6;
      const glint = (x + round(.48 * y)) % 21 < 2;
      const light = ((color >> 16) + (color >> 8 & 255) + (color & 255)) / 3;
      const blue = light < 55 ? 0x185387 : light < 125 ? 0x319fce : 0x85ecff;
      const ice = glint || (edge && frame >= distance + 3) ? 0xf2ffff : blue;
      const u = (x - cell.x) * sx, v = (y - cell.y) * sy;
      b.set(round(cx + u * cosine - v * sine), round(cy + u * sine + v * cosine),
        frame < distance ? color : frame < distance + 1 ? 0xeaffff : ice, fade);
    }
    if (visible && frame >= 7 && frame < 30 && (i + frame) % 11 < 2) star(b, cx, cy, 2, 0xb4ffff);
  }
}

function crater(b: PixelBuffer, t: number) {
  const size = Math.min(1, .24 + t * .24) * (1 - limit((t - 20) / 8));
  if (size <= 0) return;
  for (let j = 0; j < 14; j++) {
    const angle = j * PI / 7 + noise2(j, 5) * .2;
    let x = X + 38 * size * cos(angle), y = Y + 18 * size * sin(angle);
    for (let n = 0; n < 4; n++) {
      const r = size * (4 + noise2(n, j) * 7), a = angle + 1.5 * noise2(n, j, 4) - .75;
      const u = x + r * cos(a), v = y + r * sin(a) * .55;
      b.line(x, y + 1, u, v + 1, 0x95be54);
      b.line(x, y, u, v, 0x253725);
      x = u; y = v;
    }
  }
  for (let y = -26; y <= 26; y++) for (let x = -52; x <= 52; x++) {
    const a = Math.atan2(y * 2, x), j = Math.floor(22 + a * 6.68);
    const r = Math.hypot(x, y * 2) / size + sin(a * 7) * 1.4 + sin(11 * a) + sin(a * 17) * 1.3 + noise2(j, 6) * 2;
    if (r > 51) continue;
    const d = r + Math.max(0, -y * .94) / size + (noise2(j, 7) - .5) * 2;
    const c = r > 49 ? 0x273825 : r > 44 ? 0x41622e : r > 40 ? (j % 4 ? 0x79a642 : 0x97633a)
      : r > 38 ? (j % 4 ? 0xb4d65e : 0xda995a) : d > 48 ? 0xa36737 : d > 40 ? 0x6e3d26
        : d > 36 ? 0x542b23 : d > 30 ? 0x341e24 : 0x100f19;
    b.set(X + x, Y + y, c);
  }
}

function dust(b: PixelBuffer, t: number) {
  for (let j = 0; j < 18; j++) {
    const u = (t - j % 3) / (11 + noise2(j, 2) * 8);
    if (u <= 0 || u >= 1) continue;
    const d = 13 + 44 * Math.sqrt(u), a = 2 * j * PI / 18, r = 3 + sin(PI * u) * 8;
    const x = X + d * cos(a), y = Y + d * .41 * sin(a) - u * 13;
    oval(b, x, y, r + 2, r * .86, 0x865638, 1 - u);
    oval(b, x, y - 1, r + 1, r * .75, 0xce9e60, 1 - u);
    oval(b, x - 1, y - 4, r * .83, r * .45, 0xeed798, 1 - u);
  }
}

export function drawMiss(person: Uniform, m: MissFrame) {
  const b = new PixelBuffer(MISS_WIDTH, MISS_HEIGHT);
  const { reaction, frame } = m;
  const { pixels, origin, inset } = missedPlayer(person, m);
  const body = () => b.blit(pixels, X - origin, Y - 74 + inset - launchHeight(m));
  if (reaction === 'glass') {
    if (frame >= 34) body();
    else {
      glass(b, pixels, origin, frame);
      if (frame > 28) {
        const rise = frame - 28;
        for (let y = 0; y < pixels.h; y++) for (let x = 0; x < pixels.w; x++) {
          const p = pixels.get(x, y);
          if (p.alpha) b.set(X - origin + x, Y - 74 + y, p.color, rise / 6);
        }
      }
    }
  } else if (reaction === 'crater' && frame >= 6 && frame < 34) {
    const t = frame - 6;
    crater(b, t);
    const sink = Math.min(t * t * 3, Math.max(0, 28 - t) * 6);
    for (let y = 0; y < Math.min(84, 80 - sink); y++) for (let x = 0; x < 88; x++) {
      const p = pixels.get(x, y);
      if (p.alpha) b.set(X - origin + x, Y - 74 + y + sink, p.color);
    }
    dust(b, t);
    turf(b, t, 1.9);
  } else {
    const dazed = m.highlight && reaction === 'collapse';
    if (dazed) breakHighlight(b, frame, 'under');
    if (m.highlight && reaction === 'shoulder') shoulderBurst(b, frame);
    if (m.highlight && reaction === 'airWrap') dummyHighlight(b, frame);
    body();
    if (dazed) breakHighlight(b, frame, 'over');
    if (m.highlight && reaction === 'shoulder') pairOfBoots(b, person, frame);
    if (reaction === 'boot') looseBoot(b, person, frame);
    const land = reaction === 'shoulder' ? 11 : reaction === 'airWrap' ? 21 : reaction === 'dive' ? 18 : reaction === 'toss' ? 19 : reaction === 'boot' ? 12 : 15;
    turf(b, frame - land, reaction === 'collapse' ? .36 : .94);
    if (frame >= land + 3 && frame < 29 && (reaction === 'dive' || reaction === 'toss' || reaction === 'bounce')) {
      const face = reaction === 'dive' ? 27 : -28;
      for (let i = 0; i < 3; i++) star(b, X + face + 15 * cos(frame * .4 + i * 2.1), Y - 37 + 3 * sin(frame * .4 + i * 2.1), 2);
    }
  }
  return b;
}
