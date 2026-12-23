import { mix, PixelBuffer } from '../pixel';
import type { Kit } from '../match/kit';
import { IsoPainter, setUnder } from './iso3d';

// Leave room above the rear corner for the rounded cap and air conditioning.
export const AWAY_BUS_ANCHOR = { x: 78, y: 84 };
const INK = 0x192337;

function coachWheel(iso: IsoPainter, v: number): void {
  // Draw the rim in side-panel coordinates so it shares the body's perspective.
  const hub = iso.p(20, v, 7);
  for (let x = -7; x <= 7; x++) {
    for (let y = -7; y <= 7; y++) {
      const r = x * x + y * y;
      if (r > 52) continue;
      const colour = r < 5 ? 0x415065 : r < 16 ? (y <= 0 ? 0xe1edef : 0x91a2ae)
        : r < 32 ? 0x303347 : 0x17192a;
      iso.buf.set(hub.x + x, hub.y + y - x / 2, colour);
    }
  }
}

export function awayBusArt(kit: Kit): PixelBuffer {
  const buf = new PixelBuffer(166, 126);
  const iso = new IsoPainter(buf, AWAY_BUS_ANCHOR.x, AWAY_BUS_ANCHOR.y);
  const side = 19, rear = -54, front = 55;
  const chrome = 0xb9cbd2;
  const glass = 0x29425d;
  const panel = mix(kit.jerseyShade, INK, 0.2);

  // Skirts, luggage lockers and the sweep of the club strip under the windows.
  iso.box(-19, rear, side, front, 6, 41, { left: kit.jersey, right: panel, top: chrome });
  iso.wallU(side, rear, front, 6, 9, INK);
  iso.wallU(side, rear, front, 16, 19, kit.trim);
  iso.poly([[side, -50, 18], [side, -12, 18], [side, 10, 9], [side, -28, 9]], kit.trim);
  iso.line([side, rear, 20], [side, front, 20], kit.jerseyLight);
  for (const v of [-20, 0, 20]) {
    iso.line([side, v, 9], [side, v, 16], INK, 0.55);
    if (v < 20) iso.wallU(side, v + 8, v + 12, 13, 15, chrome);
  }
  for (const v of [-34, 33]) coachWheel(iso, v);
  for (const v of [-51, -24, 23, 51]) iso.wallU(side, v, v + 3, 10, 12, 0xffb74c);

  iso.wallU(side, rear + 2, front - 1, 21, 40, INK);
  for (let v = rear + 4; v < 40; v += 16) {
    iso.wallU(side, v, v + 14, 23, 38, glass, (a, z) => {
      if (z > 36) return 0x92b6c5;
      if (z < 27) return 0x21324c;
      return (a - v + z * 0.5) % 16 < 4 ? 0x5b829a : 0x385c77;
    });
  }
  iso.wallU(side, 46, 53, 23, 38, 0x658ba1);
  iso.wallU(side, rear, rear + 2, 10, 18, 0xd94634);

  // A recessed windscreen, split wipers and an amber destination panel.
  iso.wallV(front, -18, 18, 19, 40, INK);
  iso.wallV(front, -16, 16, 21, 35, glass, (u, z) => {
    const band = u - z * 0.55;
    return band < -25 || (band > -13 && band < -10) ? 0x8fbbcd : z > 24 ? 0x4a7390 : glass;
  });
  for (const u of [-14, 1]) iso.line([u, front, 22], [u + 9, front, 25], INK);
  for (const u of [-9, -5, -1, 5]) iso.wallV(front, u, u + 3, 36, 38, 0xffbd55);
  iso.wallV(front, -9, 9, 9, 15, INK);
  iso.line([-8, front, 12], [8, front, 12], 0x657a8b);
  iso.wallV(front, -18, 18, 6, 9, chrome);
  iso.wallV(front, -4, 4, 7, 10, 0xf3bd45);
  for (const u of [-17, 10]) {
    iso.wallV(front, u, u + 7, 11, 16, INK);
    iso.wallV(front, u + 1, u + 6, 13, 15, 0xfff6c8);
  }
  iso.line([19, front, 34], [24, front, 34], INK);
  iso.wallV(front, 22, 25, 27, 34, INK);
  iso.wallV(front, 23, 25, 28, 32, chrome);

  iso.box(-18, rear + 1, 18, front - 1, 41, 43, { left: 0xf7f5e2, right: chrome, top: 0xe0e4df });
  iso.top(-16, rear + 3, 16, front - 3, 43, 0xf5f4e9);
  for (const v of [-32, 15]) {
    iso.box(-9, v, 9, v + 20, 43, 46, { left: chrome, right: 0x879bab, top: 0xd2dce0 });
    for (let i = 3; i < 18; i += 3) iso.line([-6, v + i, 46], [6, v + i, 46], 0x778d9d);
  }
  buf.outline(INK);
  // Contact shadow under the chassis, in the same texture as the wheels.
  for (let v = rear; v < front; v++) {
    for (let u = -17; u < 24; u++) {
      const p = iso.p(u, v);
      setUnder(buf, p.x, p.y, INK, 0.38);
    }
  }
  return buf;
}

export function kitBagArt(): PixelBuffer {
  const buf = new PixelBuffer(12, 10);
  buf.sprite([
    '....####....',
    '...#....#...',
    '..########..',
    '.#llggllll#.',
    '#mmbggmmbbm#',
    '#mbbggbbbdm#',
    '#dbbggbbbdd#',
    '#dddooddddd#',
    '.##########.',
  ], { '#': INK, l: 0x7087a8, m: 0x4b6588, b: 0x34466c, d: 0x26314b, g: 0xf2c252, o: 0xba7939 }, 0, 0);
  return buf;
}

export const CLUB_LIGHT_ANCHOR = { x: 59, y: 139 };
export function clubLightArt(): PixelBuffer {
  const buf = new PixelBuffer(118, 144);
  for (let y = 0; y < 95; y++) {
    for (let x = 0; x < buf.w; x++) {
      const glow = Math.max(0, 1 - Math.hypot((x - 59) / 59, (y - 43) / 47));
      if (glow > 0) buf.set(x, y, 0xffefb8, glow * glow * 0.62);
    }
  }
  buf.fillRect(57, 46, 4, 93, 0x859aa4);
  buf.fillRect(58, 46, 1, 91, 0xa9b6b7);
  for (const side of [-1, 1]) buf.line(59, 61, 59 + side * 13, 46, 0x69788c);
  buf.fillRect(39, 30, 40, 19, INK);
  buf.fillRect(40, 31, 38, 16, 0x627283);
  for (let x = 42; x < 78; x += 6) {
    for (let y = 33; y < 46; y += 5) {
      buf.fillRect(x, y, 4, 4, 0xfcca79);
      buf.fillRect(x, y, 4, 3, 0xfffee3);
    }
  }
  buf.fillRect(54, 134, 10, 5, 0x536276);
  return buf;
}

export const CLUB_FLAG_ANCHOR = { x: 4, y: 61 } as const;
export const CLUB_FLAG_FRAMES = 10;

export function clubFlagArt(colours: readonly [number, number], frame = 0): PixelBuffer {
  const buf = new PixelBuffer(52, 64);
  const phase = frame * 2 * Math.PI / CLUB_FLAG_FRAMES;
  const width = 37 + Math.round(4 * Math.cos(phase));
  for (let x = 0; x < width; x++) {
    const u = x / (width - 1);
    // The hoist is tied fast. Folds travel across the cloth and grow toward the fly.
    const fold = u * 7.5 - phase;
    const top = 11 + Math.round(u * (2 + Math.sin(fold) * 8));
    const height = 21 - Math.round(u * (3 + Math.sin(fold + 0.8) * 2));
    const light = Math.cos(fold);
    for (let y = 0; y < height; y++) {
      const weave = y >= 7 && y < 12 ? colours[1] : colours[0];
      const selvedge = y === 0 || y === height - 1;
      const colour = selvedge ? mix(weave, 0x202936, 0.44) : light > 0
        ? mix(weave, 0xfff3db, 0.2 * light)
        : mix(weave, 0x202936, -0.26 * light);
      buf.set(6 + x, top + y, colour);
    }
  }
  buf.fillRect(2, 6, 4, 56, 0x796d60);
  buf.fillRect(3, 7, 2, 54, 0xe1d3b4);
  buf.fillRect(2, 3, 4, 4, 0xd2b16e);
  buf.fillRect(3, 3, 2, 1, 0xffe7a3);
  buf.fillRect(5, 12, 2, 2, 0xe1d3b4);
  buf.fillRect(5, 29, 2, 2, 0xe1d3b4);
  buf.fillRect(1, 60, 6, 2, 0x796d60);
  return buf;
}
