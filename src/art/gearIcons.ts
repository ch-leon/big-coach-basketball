// Kit bag, wearer badges and rewards share one drawing per gear ID (#1427).
// Like the skill icons, the 16px version is redrawn for a single line of text.
import type { GearId } from '../data/gear';
import { brushes, gold, ink, orange } from './iconBrushes';
import { PixelBuffer } from './pixel';

export function drawGearIcon(id: GearId, size: 16 | 48, locked = false): PixelBuffer {
  const b = new PixelBuffer(size, size);
  if (size === 16) b.sprite(small[id], palette, 2, 2);
  else large[id](b);
  b.outline(ink);
  if (!locked) return b;
  // The unearned shelf shows this item's own outline at the card's muted opacity.
  const outline = new PixelBuffer(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (b.get(x, y).color === ink) outline.set(x, y, 0xffffff);
  }
  return outline;
}

const palette = {
  '#': ink, w: 0xfff9e7, s: 0xb8cccf, n: 0x374461, d: 0x63789a, B: 0xa9dadf,
  y: gold[3], f: gold[2], t: gold[1], o: orange[2], O: orange[3], u: orange[1],
  p: 0xff8caa, r: 0xee456d, R: 0xac3058, P: 0xffd9b2, h: 0xe1ad7c, H: 0xa66447,
  b: 0x4187e6, a: 0x3053a5, g: 0x2ac98c, G: 0xace967, m: 0x197365,
  l: 0xf1b1fb, v: 0xb55ad8, V: 0x64349e,
};

const small: Record<GearId, readonly string[]> = {
  nogginBucket: [
    '....yOOo....',
    '..OOuyyouo..',
    '.yOouOOouOo.',
    '.Oououuuoou.',
    'oOyyyyOOooou',
    'ouu######ouu',
    'Oou......oOu',
    'O#u......o#u',
    'Oou......oou',
    '.ou......ou.',
    '..s......d..',
    '...sswwss...',
  ],
  quietMouthguard: [
    '............',
    '............',
    '.pp......pp.',
    'pwrp....pwrp',
    'prRr....rRrp',
    'prRrprrpRrrR',
    'pprrrrrrrrrR',
    '.rwpppppppR.',
    '..rr#rr#rR..',
    '...RrrrrR...',
    '............',
    '............',
  ],
  whiteBoots: [
    '............',
    '.....ww..ws.',
    '....wswwwww.',
    '..wwwswwwss.',
    '.wsssddddd..',
    '..d..#ww..ws',
    '....wwdwwwww',
    '..wwwdwwwwss',
    'wwwwwwsssssd',
    'ssssdddddssd',
    '.d..d....d..',
    '............',
  ],
  moonBoot: [
    '......swws..',
    '.....dBBsdd.',
    '.....nnnndd.',
    '.....wsBsdn.',
    '.....nnnndn.',
    '.....wwBsdn.',
    '....dnnnndn.',
    '...dBBdsBdd.',
    '.wwBBsddBdn.',
    'wssddddddnn.',
    'dnnnnnnnnnn.',
    '.ddddddddd..',
  ],
  scrumCap: [
    '.....BBbb...',
    '...BBaBBba..',
    '..BbaBbbaba.',
    '.Bbabbaabba.',
    '.baabbBbbba.',
    '.BbbbbBBbbb.',
    '.ba..Bbbabb.',
    '.....b#baba.',
    '.....bbaaba.',
    '....wbbbaa..',
    '..ww...aa...',
    '............',
  ],
  sportsStoreSpecials: [
    '............',
    '............',
    '...gg.......',
    'Gggmgw......',
    'ggmGGgw.....',
    'ggGGgggww...',
    'mGGggmmgggG.',
    'mmgggggggggg',
    'mGGGGGGGGGGm',
    '.s..d...d.s.',
    '............',
    '............',
  ],
  strappingTape: [
    '............',
    '...wPPPh....',
    '..wPPhhhh...',
    '.wP..HPPPh..',
    'wP....HPPh..',
    'PP....HPPh..',
    'PP...hHPPh..',
    '.PhhhHhPPh..',
    '..hhHHhhhPPh',
    '....HHHHhPPP',
    '........hhPP',
    '............',
  ],
  nansScarf: [
    '...lvVVvl...',
    '..lv....Vv..',
    '.lv......Vv.',
    '.lPP....PPv.',
    '.lvvPPPPvvV.',
    '..vlvvvvlV..',
    '...PPVvlPP..',
    '...vVvlVVv..',
    '..lPPPV.PPv.',
    '..vvvV..vvV.',
    '.lPPv...l.l.',
    '.l.l........',
  ],
  goldLaces: [
    '..........y.',
    '..ww......wy',
    '.yf.yf..yy..',
    'yf...yff..y.',
    'yf..ywwy..f.',
    '.yyyfffffft.',
    '...fyfttt...',
    '...yf.yf....',
    '..yf...yf...',
    '.wy.....tyf.',
    '.f.......wy.',
    '..........f.',
  ],
  // Kev's Last Pair: two dark boots, a gold stripe along each sole, the shafts up on the left.
  kevsLastPair: [
    'nn....nn....',
    'nd....nd....',
    'nd....nd....',
    'ndnnn.ndnnn.',
    'nddddnnddddn',
    'nyyyynnyyyyn',
    '.dddd..dddd.',
    '.s.s...s.s..',
  ],
  // The Go-Fasters: a red high-cut speed boot side on, toe to the left (the other way from the
  // Sports Store Specials), two white stripes slanting down the side, gold sole.
  goFasters: [
    '.......rrrr.',
    '.......rRRr.',
    '.......rrrr.',
    '......wrrwr.',
    '.....wrrwrr.',
    '...rwrrwrrr.',
    '.rrwrrwrrrr.',
    'rrrrrrrrrrr.',
    'yyyyyyyyyyy.',
    '.s.s...s..s.',
    '............',
    '............',
  ],
};

const chalk = 0xfff9e7;
const navy = 0x374461;
const steel = 0x63789a;
const ice = 0xa9dadf;

const large: Record<GearId, (b: PixelBuffer) => void> = {
  // Front on, with a clear gap between the cheek pads and a buckled chin strap.
  nogginBucket(b) {
    const { shape, fill, line, rect } = brushes(b);
    const [deep, shade, base, light, glint] = orange;
    shape(navy, ink, 8, 30, 13, 32, 17, 39, 30, 39, 35, 31, 39, 31, 32, 43, 15, 43);
    line(ice, 11, 32, 16, 40, 31, 40, 36, 32);
    rect(chalk, 21, 39, 6, 3);
    rect(steel, 23, 40, 2);
    shape(deep, ink, 5, 19, 7, 12, 13, 6, 20, 4, 28, 4, 35, 6, 41, 13, 43, 21, 42, 33, 38, 36, 32, 35,
      32, 26, 30, 23, 17, 23, 15, 26, 15, 35, 9, 36, 5, 32);
    for (const mirror of [false, true]) {
      const side = brushes(b, mirror ? 47 : 0, 0, 0, mirror);
      side.fill(base, 7, 17, 8, 12, 14, 7, 16, 7, 14, 14, 11, 17);
      side.fill(light, 9, 13, 12, 9, 15, 8, 13, 12);
      side.fill(base, 15, 15, 17, 8, 21, 5, 23, 5, 23, 14);
      side.line(glint, 17, 11, 19, 7, 22, 6);
      side.shape(shade, deep, 6, 21, 13, 20, 14, 32, 12, 35, 8, 34, 6, 31);
      side.fill(base, 7, 22, 11, 22, 13, 26, 11, 32, 8, 31);
      side.line(light, 8, 23, 8, 29);
      side.rect(ink, 10, 26, 2, 3);
    }
    fill(base, 6, 19, 12, 16, 26, 15, 38, 17, 42, 19, 41, 22, 30, 21, 18, 21, 7, 22);
    line(light, 7, 19, 19, 17, 30, 17, 39, 18);
    line(glint, 10, 18, 20, 16, 26, 16);
    rect(chalk, 14, 17, 5);
  },

  quietMouthguard(b) {
    const { shape, fill, line, rect } = brushes(b);
    const deep = 0x892543, base = 0xee456d, light = 0xff8caa;
    shape(deep, ink, 4, 16, 7, 10, 12, 9, 16, 12, 17, 20, 21, 22, 27, 22, 31, 19, 32, 12, 35, 9, 40, 10,
      43, 15, 43, 25, 39, 32, 31, 37, 17, 37, 9, 32, 4, 25);
    fill(base, 5, 16, 8, 11, 13, 11, 15, 14, 15, 20, 20, 24, 27, 24, 32, 21, 33, 14, 36, 11, 40, 12, 42, 16,
      41, 22, 35, 28, 28, 30, 18, 30, 10, 26, 6, 22);
    for (const mirror of [false, true]) {
      const side = brushes(b, mirror ? 47 : 0, 0, 0, mirror);
      side.fill(deep, 9, 17, 11, 14, 13, 16, 14, 21, 17, 24, 11, 22);
      side.line(light, 6, 19, 8, 13, 12, 12, 14, 14);
      side.line(chalk, 7, 15, 9, 12, 12, 12);
    }
    shape(0xd82d5b, deep, 8, 24, 16, 25, 23, 27, 31, 25, 39, 24, 38, 30, 30, 36, 18, 36, 10, 30);
    fill(base, 9, 25, 23, 28, 38, 25, 36, 29, 29, 33, 19, 33, 11, 29);
    line(light, 7, 22, 13, 24, 23, 26, 34, 24, 40, 21);
    line(chalk, 11, 24, 16, 25, 20, 25);
    for (const x of [17, 23, 29]) {
      rect(deep, x, 29, 2, 3);
      rect(light, x, 32, 2);
    }
  },

  whiteBoots(b) {
    const pair = (x: number, y: number, angle: number, front: boolean) => {
      const { shape, fill, line, rect } = brushes(b, x, y, angle);
      const shade = front ? 0xb5c9de : 0x849dbd, light = front ? chalk : 0xc7d2dc;
      shape(steel, ink, 0, 11, 3, 8, 10, 6, 17, 0, 22, 3, 27, 1, 29, 7, 29, 14, 27, 14, 27, 17, 24, 17, 24, 14,
        15, 14, 15, 17, 12, 17, 12, 14, 7, 14, 7, 17, 4, 17, 4, 14, 1, 14);
      fill(shade, 1, 11, 5, 9, 13, 6, 17, 1, 22, 4, 26, 2, 28, 6, 28, 12, 3, 12);
      fill(light, 2, 11, 5, 9, 11, 7, 18, 2, 23, 5, 27, 3, 27, 8, 18, 8, 12, 10);
      line(navy, 18, 2, 22, 4, 26, 2);
      line(0x4581ad, 17, 10, 20, 7, 26, 8);
      line(ice, 17, 11, 21, 8, 26, 9);
      for (const x of [10, 13, 16]) {
        const y = 7 - (x - 10) * 2 / 3;
        line(steel, x, y, x + 2, y + 2);
        line(chalk, x, y - 1, x + 2, y + 1);
      }
      for (const x of [5, 13, 25]) rect(light, x, 14, 2, 2);
      rect(chalk, 5, 9, 3);
    };
    pair(5, 13, -13, false);
    pair(11, 20, 6, true);
  },

  moonBoot(b) {
    const { shape, fill, line, rect } = brushes(b);
    shape(navy, ink, 17, 4, 35, 4, 37, 7, 37, 29, 39, 36, 38, 42, 11, 42, 5, 38, 5, 33, 9, 30, 15, 28, 18, 22);
    fill(steel, 18, 6, 35, 6, 36, 28, 38, 37, 11, 37, 6, 35, 11, 31, 17, 29, 20, 24);
    fill(ice, 19, 7, 24, 6, 25, 25, 19, 31, 9, 33, 16, 29, 20, 23);
    line(chalk, 18, 6, 31, 6);
    for (const y of [10, 17, 24]) {
      shape(navy, ink, 17, y, 34, y, 34, y + 3, 17, y + 3);
      rect(steel, 18, y + 1, 11);
      rect(chalk, 23, y, 4, 4);
      rect(steel, 24, y + 1, 2, 2);
    }
    shape(0x435775, ink, 30, 6, 35, 6, 35, 33, 27, 34, 27, 30, 30, 27);
    rect(ice, 31, 7, 2, 20);
    rect(steel, 29, 29, 5, 4);
    rect(chalk, 30, 29, 3, 2);
    fill(ice, 7, 33, 11, 31, 17, 31, 18, 35, 9, 35);
    rect(chalk, 10, 32, 5);
    line(ink, 6, 36, 11, 38, 38, 38);
    line(steel, 8, 38, 12, 40, 37, 40);
  },

  // Old Bluey's in profile so the padded ear and the loose strap read at a glance.
  scrumCap(b) {
    const { shape, fill, line, rect } = brushes(b);
    const deep = 0x203676, base = 0x4187e6, light = 0x73b9fc;
    shape(steel, ink, 10, 40, 16, 37, 21, 31, 25, 34, 17, 41, 11, 43);
    line(chalk, 11, 40, 16, 38, 21, 33);
    shape(deep, ink, 5, 23, 6, 15, 11, 9, 18, 5, 27, 5, 36, 9, 41, 17, 42, 29, 38, 37, 31, 40, 23, 37,
      19, 31, 19, 25, 16, 22, 8, 25);
    fill(base, 6, 21, 7, 16, 13, 10, 18, 7, 25, 6, 32, 8, 39, 15, 40, 22, 30, 18, 19, 19, 12, 21);
    fill(light, 8, 17, 12, 11, 19, 7, 25, 7, 18, 10, 14, 14);
    line(ice, 10, 14, 14, 10, 19, 8, 23, 8);
    line(deep, 12, 21, 13, 15, 18, 10, 26, 6);
    line(deep, 19, 19, 22, 10, 30, 8);
    line(deep, 27, 18, 29, 13, 36, 11);
    line(deep, 9, 14, 18, 15, 32, 17, 39, 20);
    line(light, 6, 22, 15, 19, 24, 19);
    fill(0x3053a5, 33, 20, 39, 22, 40, 29, 37, 35, 33, 37);
    line(base, 35, 21, 37, 26, 35, 32);
    shape(base, deep, 19, 24, 23, 19, 29, 19, 33, 22, 33, 32, 30, 37, 25, 37, 21, 33);
    line(light, 20, 25, 23, 21, 28, 21, 30, 23);
    shape(deep, navy, 22, 25, 25, 23, 29, 24, 30, 29, 27, 32, 23, 30);
    rect(ink, 25, 26, 3, 3);
    line(ice, 24, 30, 27, 31, 29, 29);
    rect(chalk, 24, 20, 4);
  },

  sportsStoreSpecials(b) {
    const { shape, fill, line, rect } = brushes(b, 24, 24, 9);
    const deep = 0x197365, base = 0x2ac98c, lime = 0xace967;
    shape(navy, ink, -20, -9, -13, -6, -8, -10, -3, -12, 3, -5, 10, -3, 18, -2, 20, 1, 20, 6, 18, 8,
      17, 11, 14, 11, 14, 8, 9, 8, 8, 11, 5, 11, 5, 8, -7, 8, -8, 11, -11, 11, -11, 8, -15, 8, -16, 11, -19, 11);
    fill(deep, -19, -7, -12, -4, -4, -11, 2, -4, 13, -2, 18, 0, 19, 4, 11, 6, -19, 6);
    fill(base, -19, -5, -12, -2, -5, -9, 3, -3, 16, -1, 18, 2, 12, 4, 3, 3, -8, 4, -17, 3);
    fill(lime, -18, -4, -15, -2, -14, 2, -18, 1);
    fill(lime, -13, 4, -8, -4, -3, -5, -9, 4);
    fill(lime, -5, 4, -1, -2, 3, -2, -1, 4);
    line(chalk, -12, -4, -6, -9, -4, -9);
    line(chalk, 7, -1, 15, 0, 17, 1);
    line(lime, -19, 6, 12, 6, 19, 4);
    for (const [x, y] of [[-3, -8], [0, -6], [3, -4]]) {
      line(ink, x, y, x - 2, y + 3);
      line(chalk, x + 1, y, x - 1, y + 3);
    }
    for (const x of [-18, -10, 6, 15]) rect(ice, x, 8, 2, 2);
  },

  strappingTape(b) {
    const { shape, fill, line } = brushes(b);
    const deep = 0x8c5039, base = 0xe1ad7c, light = 0xffd9b2;
    // The curl and the cardboard core stay open against the card background.
    shape(deep, ink, 9, 13, 17, 6, 27, 6, 34, 10, 38, 18, 37, 26, 33, 32, 26, 37, 14, 37, 19, 32,
      23, 25, 21, 17, 15, 15);
    fill(base, 15, 10, 20, 7, 28, 7, 35, 13, 37, 19, 27, 25, 22, 16);
    fill(light, 15, 10, 20, 7, 28, 8, 33, 11, 23, 15);
    line(chalk, 19, 8, 25, 8, 30, 10);
    shape(base, ink, 18, 33, 25, 26, 36, 21, 37, 29, 44, 34, 41, 42, 30, 41, 22, 38);
    fill(light, 27, 30, 35, 25, 37, 32, 43, 35, 35, 40, 30, 37);
    line(chalk, 30, 33, 34, 37, 40, 39);
    line(deep, 37, 36, 41, 34);
    shape(deep, ink, 4, 25, 6, 17, 11, 12, 18, 10, 25, 14, 29, 22, 27, 30, 22, 36, 15, 38, 8, 34);
    fill(light, 5, 25, 7, 18, 12, 13, 18, 12, 24, 15, 27, 22, 25, 29, 20, 35, 14, 36, 9, 33);
    line(chalk, 6, 24, 9, 17, 14, 13, 19, 13, 23, 16);
    shape(deep, 0xb57754, 10, 23, 13, 18, 18, 17, 22, 21, 22, 26, 18, 31, 13, 31, 10, 28);
    fill(ink, 11, 24, 14, 20, 17, 20, 19, 23, 17, 28, 14, 30, 11, 28);
    line(base, 20, 20, 21, 24, 19, 28);
  },

  nansScarf(b) {
    const { shape, fill, line } = brushes(b);
    const deep = 0x50286e, shade = 0x78359c, base = 0xb55ad8, light = 0xf1b1fb;
    const stripe = 0xff9b6f;
    shape(shade, ink, 6, 16, 8, 9, 15, 5, 29, 4, 37, 7, 41, 14, 37, 17, 31, 12, 21, 11, 13, 14, 10, 19);
    line(base, 8, 13, 10, 9, 17, 6, 27, 6, 35, 8);
    line(light, 11, 9, 17, 6, 23, 6);
    line(deep, 12, 13, 19, 9, 31, 10, 38, 14);
    shape(shade, ink, 7, 13, 14, 17, 30, 18, 34, 25, 39, 37, 29, 40, 25, 27, 12, 25, 6, 21);
    fill(base, 7, 14, 13, 18, 22, 19, 20, 24, 12, 23, 7, 20);
    fill(stripe, 13, 18, 17, 19, 15, 24, 11, 23);
    fill(base, 29, 26, 33, 26, 37, 36, 31, 38);
    fill(stripe, 28, 32, 36, 30, 37, 33, 29, 35);
    for (let x = 30; x <= 38; x += 3) line(light, x, 40, x + 1, 43 - (x - 30) / 3);
    shape(shade, ink, 6, 37, 14, 27, 23, 19, 33, 16, 40, 12, 41, 20, 37, 24, 27, 28, 21, 33, 16, 42);
    fill(base, 8, 36, 16, 26, 24, 20, 33, 17, 39, 14, 38, 20, 27, 25, 19, 32, 15, 39);
    line(light, 11, 33, 17, 26, 26, 20, 35, 17);
    fill(stripe, 23, 21, 27, 19, 31, 25, 27, 27);
    fill(stripe, 11, 32, 13, 29, 22, 33, 20, 36);
    line(chalk, 11, 32, 14, 29);
    for (let x = 7; x <= 15; x += 3) line(light, x, 37 + (x - 7) / 2, x - 2, 41 + (x - 7) / 2);
  },

  // Kev's Last Pair: two tall boots standing side by side, shafts up, a gold stripe on each. Not the White Boots' tilted pair.
  kevsLastPair(b) {
    const boot = (x: number, shade: number, light: number) => {
      const { shape, fill, line, rect } = brushes(b, x, 4);
      shape(navy, ink, 0, 2, 4, 0, 14, 0, 16, 3, 16, 22, 24, 25, 28, 30, 28, 36, 0, 36);
      fill(shade, 1, 3, 4, 1, 13, 1, 15, 4, 15, 22, 23, 26, 27, 30, 27, 35, 1, 35);
      fill(light, 2, 4, 4, 2, 7, 2, 7, 21, 2, 21);
      line(gold[3], 1, 30, 27, 30);
      line(gold[2], 1, 31, 27, 31);
      line(chalk, 3, 9, 13, 9);
      line(chalk, 3, 14, 13, 14);
      line(chalk, 3, 19, 13, 19);
      rect(ink, 0, 37, 28, 2);
      for (const stud of [3, 11, 19, 25]) rect(steel, stud, 37, 2, 3);
    };
    boot(3, 0x2a3550, 0x4b5f8f);
    boot(17, 0x1f2740, 0x3a4a73);
  },

  // The Go-Fasters: a red high-cut speed boot side on, toe to the left and the heel up (the
  // Sports Store Specials sits low, toe to the right), two white stripes slanting down the
  // side from the laces to the sole. Gold tier, so the sole is gold.
  goFasters(b) {
    const { shape, fill, line, rect } = brushes(b, 24, 23, -8, true);
    const deep = 0xac3058, base = 0xee456d, light = 0xff8caa;
    shape(deep, ink, -19, -17, -10, -17, -9, -9, -1, -7, 8, -4, 16, -2, 21, 2, 20, 7,
      17, 7, 17, 11, 14, 11, 14, 7, 5, 7, 5, 11, 2, 11, 2, 7, -7, 7, -7, 11, -10, 11, -10, 7,
      -15, 7, -15, 11, -18, 11, -19, 7, -21, -2);
    fill(base, -18, -15, -12, -15, -11, -7, -1, -5, 8, -2, 15, 0, 19, 3, 18, 5, -18, 5, -19, -2);
    fill(light, -17, -14, -14, -14, -14, -3, -17, -3);
    line(light, 0, -4, 8, -1, 15, 1);
    line(chalk, -12, -16, -11, -14);
    // The stripes do the work.
    for (const dx of [0, 7]) {
      line(chalk, -4 + dx, -6, -9 + dx, 5);
      line(chalk, -3 + dx, -6, -8 + dx, 5);
    }
    line(gold[3], -19, 6, 20, 6);
    line(gold[2], -19, 7, 19, 7);
    for (const x of [-17, -9, 3, 15]) rect(ice, x, 9, 2, 2);
  },

  goldLaces(b) {
    const { shape, fill, line, rect } = brushes(b);
    const [deep, shade, base, light, glint] = gold;
    for (const mirror of [false, true]) {
      const side = brushes(b, mirror ? 47 : 0, mirror ? 1 : 0, mirror ? 6 : 0, mirror);
      side.shape(shade, ink, 22, 21, 26, 24, 19, 30, 14, 39, 7, 43, 5, 40, 10, 35, 15, 26);
      side.fill(base, 21, 23, 23, 24, 17, 30, 13, 37, 11, 36, 16, 27);
      side.line(light, 11, 35, 15, 28, 21, 23);
      side.line(glint, 6, 40, 10, 36);
      side.line(light, 7, 41, 11, 37);
      side.shape(shade, ink, 23, 18, 19, 22, 13, 13, 9, 13, 8, 17, 11, 20, 21, 20, 21, 25, 10, 25, 4, 21,
        3, 14, 6, 9, 12, 7, 18, 10);
      side.line(light, 5, 17, 6, 12, 11, 9, 16, 11, 22, 18);
      side.line(base, 6, 17, 7, 13, 11, 10, 15, 12, 21, 19);
      side.line(light, 7, 19, 10, 21, 21, 21);
      side.line(base, 8, 21, 10, 23, 20, 23);
      side.line(glint, 6, 12, 10, 9, 13, 9);
    }
    shape(base, ink, 19, 18, 23, 16, 27, 17, 29, 21, 26, 26, 21, 26, 18, 22);
    fill(light, 20, 19, 24, 17, 27, 19, 22, 23, 20, 22);
    line(deep, 22, 25, 26, 24, 28, 21);
    rect(glint, 21, 19, 3, 2);
    fill(light, 30, 8, 33, 7, 34, 3, 35, 7, 38, 8, 35, 9, 34, 13, 33, 9);
    rect(glint, 34, 6, 1, 4);
  },
};
