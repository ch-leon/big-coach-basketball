import { PixelBuffer, mix, shade } from './pixel';
import { OUTLINE, type Kit } from './match/kit';
import { paintProfileHeadwear, type HeadLook } from './prototype/head';
import { paintPortraitHair } from './portraitHair';
import type { Mouth } from './playerExpression';
export { MOUTHS, type Mouth } from './playerExpression';

type Point = readonly [number, number];

// The cheeks turn down into a short, rounded chin. Each jaw keeps a different
// width through the lower face and joins the collar at the same height.
const JAW: Record<NonNullable<HeadLook['jaw']>, readonly Point[]> = {
  round: [[29, 23], [27, 28], [24, 31], [20, 33], [15, 33], [11, 31], [8, 28], [6, 24]],
  square: [[29, 24], [28, 28], [25, 31], [22, 33], [13, 33], [9, 31], [6, 27], [5, 24]],
  narrow: [[28, 23], [27, 26], [24, 30], [20, 33], [16, 33], [12, 31], [9, 28], [6, 24]],
  broad: [[29, 24], [29, 28], [26, 31], [22, 33], [12, 33], [8, 31], [5, 28], [5, 24]],
  long: [[28, 23], [26, 27], [23, 31], [20, 34], [16, 34], [12, 31], [9, 27], [6, 24]],
  soft: [[29, 23], [27, 27], [24, 30], [20, 32], [15, 32], [11, 30], [7, 27], [5, 24]],
};

/** A forward-facing close-up of the same hair, headgear, skin and jaw used in play. */
export function drawPortraitHead(look: HeadLook, kit: Kit, mouth: Mouth): PixelBuffer {
  const b = new PixelBuffer(34, 36);
  const skin = look.skin;
  const dark = shade(skin, .70);
  const shadow = mix(skin, 0x51303a, .24);
  const light = mix(skin, 0xffe3be, .20);
  const warm = mix(skin, 0xba675a, .19);
  const paint = (points: readonly Point[], color: number) => b.fillPoly(points.map(([x, y]) => ({ x, y })), color);
  const jaw = JAW[look.jaw ?? 'round'];

  paint([[5, 13], [8, 7], [13, 4], [23, 4], [28, 8], [29, 13], ...jaw, [5, 19]], dark);
  paint([[6, 13], [9, 8], [14, 6], [23, 6], [27, 10], [28, 16],
    ...jaw.map(([x, y]): Point => [x + Math.sign(17 - x), y - 1]), [6, 19]], shadow);
  paint([[10, 11], [15, 8], [23, 8], [26, 12], [27, 20], [25, 26], [22, 29],
    [17, 31], [13, 29], [10, 26], [8, 21], [8, 16]], skin);
  paint([[12, 11], [21, 10], [24, 12], [23, 15], [13, 15], [10, 14]], light);
  paint([[8, 21], [11, 21], [14, 23], [13, 26], [10, 25]], warm);
  paint([[20, 22], [26, 21], [26, 24], [24, 27], [21, 26]], warm);
  b.line(23, 22, 25, 22, light);
  b.set(28, 19, skin); // The near ear sits within the cheek edge.
  b.set(28, 20, shadow);

  paintPortraitHair(b, look, kit);

  // Keep the far eye narrower and centre both pupils for a straight-ahead gaze.
  const brow = mix(shadow, look.hair, .68);
  const pupil = mix(skin, OUTLINE, .84);
  const white = mix(skin, 0xffead9, .72);
  const whiteShade = mix(white, shadow, .25);
  if (look.features === 'strong') {
    b.line(10, 16, 14, 17, brow);
    b.line(11, 17, 14, 17, brow);
    b.line(20, 17, 24, 16, brow);
    b.line(20, 17, 24, 17, brow);
  } else if (look.features === 'fine') {
    b.line(11, 17, 13, 16, brow);
    b.line(21, 16, 24, 17, brow);
  } else {
    b.line(10, 17, 13, 16, brow);
    b.line(19, 16, 23, 16, brow);
  }
  b.fillRect(12, 19, 3, 1, white);
  b.fillRect(12, 20, 3, 1, whiteShade);
  b.fillRect(13, 19, 1, 2, pupil);
  b.fillRect(20, 19, 5, 1, white);
  b.fillRect(21, 20, 3, 1, whiteShade);
  b.fillRect(22, 19, 1, 2, pupil);

  if (look.features === 'strong') {
    paint([[16, 19], [18, 19], [21, 23], [18, 25], [14, 23]], shadow);
    b.line(17, 20, 18, 22, light);
    b.set(15, 23, dark); b.set(20, 23, dark);
  } else if (look.features === 'fine') {
    paint([[17, 19], [19, 21], [20, 23], [17, 24], [16, 23]], shadow);
    b.line(17, 19, 18, 22, light);
    b.set(19, 23, dark);
  } else {
    paint([[16, 19], [18, 20], [20, 23], [18, 24], [15, 23]], shadow);
    b.line(17, 20, 18, 22, light);
    b.set(16, 23, shadow);
    b.set(19, 23, dark);
  }

  if (look.beard) {
    paint([[8, 23], [11, 25], [15, 25], [19, 24], [23, 25], [27, 22],
      ...jaw.filter(([, y]) => y >= 26)], look.hair);
    paint([[13, 25], [20, 25], [22, 26], [21, 29], [16, 30], [13, 28]], shadow);
    b.line(16, 31, 20, 31, mix(look.hair, skin, .21));
  } else if (look.facialHair === 'stubble') {
    const bristle = mix(shadow, look.hair, .40);
    for (const [x, y] of [[10, 25], [11, 27], [13, 29], [15, 30], [18, 31], [21, 30], [24, 28], [25, 26]]) {
      b.set(x!, y!, bristle);
    }
  } else if (look.facialHair === 'moustache') {
    b.line(13, 25, 16, 24, look.hair);
    b.line(18, 24, 21, 25, look.hair);
  }

  const lip = mix(skin, 0x64343a, .52);
  const lipLight = mix(skin, 0xf2ae98, .30);
  const mouthShade = mix(skin, OUTLINE, .65);
  switch (mouth) {
    case 'closed':
      b.line(14, 27, 20, 27, lip);
      b.fillRect(16, 28, 3, 1, lipLight);
      break;
    case 'smirk':
      b.line(14, 27, 18, 28, lip);
      b.line(18, 28, 21, 26, mouthShade);
      b.line(16, 29, 18, 29, lipLight);
      break;
    case 'parted':
      b.line(14, 27, 20, 27, lip);
      b.fillRect(15, 27, 4, 2, mouthShade);
      b.fillRect(16, 29, 3, 1, lipLight);
      break;
    case 'smile':
      paint([[13, 26], [17, 27], [22, 26], [21, 29], [15, 30]], mouthShade);
      b.fillRect(15, 27, 5, 1, mix(skin, 0xffeed4, .76));
      b.line(16, 30, 19, 29, lipLight);
      break;
  }
  if (look.headwear) paintProfileHeadwear(b, look.headwear, 'front', 2);
  return b;
}
