// The walk out of the sheds. Painted at sprite resolution for the demo poster.
// Keep the upper third quiet for the typeset title.
import { PixelBuffer, bayer, mix, noise2 } from './pixel';

export function finalNight(): PixelBuffer {
  const b = new PixelBuffer(256, 224);
  const dark = 0x101127;
  const shape = (colour: number, ...p: number[][]) => b.fillPoly(p.map(([x, y]) => ({ x, y })), colour);
  for (let y = 0; y < 144; y++) {
    const amount = Math.pow(y / 141, 2.2);
    for (let x = 0; x < b.w; x++) {
      const tint = Math.floor(amount * 24 + bayer(x, y)) / 24;
      const c = tint < .6 ? mix(0x08112a, 0x574381, tint / .6) : mix(0x574381, 0xff8660, (tint - .6) / .4);
      b.set(x, y, noise2(x, y) > .998 && y < 94 ? 0xd8cded : c);
    }
  }
  for (let i = 0; i < 49; i++) {
    const y = 85 + Math.floor(noise2(i, 99) * 48);
    b.fillRect(noise2(i, y) * 292 - 36, y, 4 + noise2(i, 5) * 39, 1 + i % 3, 0xff9079, .19);
  }
  // Distant city lights between the two banks of spectators.
  for (let x = 0; x < b.w; x += 6) {
    const top = 132 - Math.floor(16 * noise2(x, 9));
    b.fillRect(x, top, 6, 17, 0x35335a);
    for (let j = top + 2; j < 132; j += 3) if (noise2(x, j) > .45) b.fillRect(x + 1, j, 2, 1, 0xffc887);
  }
  for (const [x, h] of [[44, 91], [208, 83]]) {
    b.fillRect(x - 3, h, 6, 56, dark);
    b.fillRect(x + 1, h, 1, 56, 0x52618b);
    for (let y = h; y < h + 47; y += 6) b.line(x - 2, y, x + 2, y + 5, 0x81718b);
    for (let y = h - 28; y <= h + 28; y++) for (let u = x - 39; u <= x + 39; u++) {
      const k = Math.max(0, 1 - Math.hypot((x - u) / 39, (y - h) / 28));
      b.set(u, y, 0xf1edff, k * k * .88);
    }
    b.fillRect(x - 16, h - 7, 32, 14, 0x8ca0c8);
    for (let j = 0; j < 3; j++) for (let k = 0; k < 8; k++) {
      b.fillRect(x - 15 + k * 4, h - 6 + j * 4, 3, 3, 0xfffbea);
    }
    b.line(x - 24, h, x + 24, h, 0xffffff, .62);
  }
  const crowd = [0x961f42, 0xdd4243, 0xffc555, 0xd5dff2, 0x777c98, 0x63709d, 0x29335a];
  for (let x = 0; x < b.w; x++) {
    const rim = Math.floor(135 - 29 * Math.pow(Math.abs(128 - x) / 128, 2));
    b.fillRect(x, rim - 4, 1, 160 - rim, dark);
    b.set(x, rim - 4, 0xf8b78c);
    b.set(x, rim + 2, 0xb2ccff);
    for (let y = rim + 6; y < 153; y++) {
      const v = noise2(x, y);
      if (v < .43) continue;
      b.set(x, y, crowd[Math.floor(noise2(x, y, 7) * crowd.length)], v);
    }
    b.set(x, 148 - Math.abs(x - 128) / 12, 0x21213a);
    b.fillRect(x, 153, 1, 3, x % 48 < 23 ? 0xd54838 : 0xffbd61);
  }
  for (let y = 156; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const t = (y - 156) / 68;
    const stripe = Math.floor(Math.sqrt(y - 155) * 2) % 2;
    b.set(x, y, mix(0x5ec981, 0x123044, Math.min(1, t + stripe * .1 + noise2(x, y) * .09)));
  }
  for (const y of [159, 166, 179, 206]) b.fillRect(0, y, 256, y === 206 ? 2 : 1, 0xd4f9c5, .8);
  for (const x of [82, 102]) {
    b.fillRect(x, 119, 2, 42, 0xf7f3ff);
    b.fillRect(x - 1, 154, 4, 8, 0xb72d42);
  }
  b.fillRect(82, 145, 21, 2, 0xf7f3ff);
  for (const x of [15, 49, 133, 175, 217, 250]) b.line(x, 158, x * 3 - 184, 224, 0xdfedce, .65);

  // Reapers halfback, seen from behind. Gold trim picks up the floodlights.
  const red = 0x8e1c1c, gold = 0xf2c14e;
  shape(dark, [121, 224], [125, 194], [132, 182], [151, 174], [152, 162], [180, 162], [182, 174],
    [201, 181], [208, 193], [214, 224]);
  shape(0x763e3b, [122, 224], [128, 202], [142, 203], [143, 224]);
  shape(0x9d5340, [195, 209], [205, 202], [212, 224], [194, 224]);
  shape(0xb63a28, [126, 204], [130, 191], [135, 184], [154, 177], [178, 177], [201, 184],
    [205, 193], [208, 205], [197, 210], [196, 224], [139, 224], [139, 208]);
  shape(red, [143, 188], [166, 195], [196, 187], [191, 224], [141, 224]);
  shape(0x571c2e, [141, 224], [140, 201], [146, 212], [183, 221], [191, 195], [193, 224]);
  shape(gold, [128, 198], [139, 202], [139, 206], [127, 202]);
  shape(gold, [194, 201], [206, 197], [207, 202], [194, 206]);
  shape(gold, [133, 187], [153, 178], [180, 178], [201, 185], [202, 188], [178, 181], [154, 181], [131, 191]);
  shape(0x622d2c, [153, 157], [179, 155], [178, 175], [183, 178], [165, 185], [150, 178], [154, 174]);
  shape(0xae5b3b, [178, 156], [181, 155], [182, 165], [178, 170], [176, 164]);
  b.fillRect(149, 156, 4, 9, 0x944e3b);
  shape(dark, [151, 159], [149, 143], [152, 143], [153, 138], [157, 138], [157, 135], [171, 134],
    [171, 136], [177, 136], [177, 140], [181, 140], [181, 155], [178, 157], [176, 164], [171, 162], [155, 165]);
  b.fillRect(157, 135, 14, 2, 0x54415b);
  b.fillRect(177, 141, 3, 10, 0x54334b);
  for (const dx of [-1, 1]) for (let h = 0; h < 3; h++) b.line(166, 187 + h, 166 + dx * 16, 180 + h, gold);
  b.fillRect(157, 194, 19, 5, 0xfff3d6);
  shape(0xfff3d6, [170, 198], [176, 198], [166, 220], [160, 220]);
  return b;
}
