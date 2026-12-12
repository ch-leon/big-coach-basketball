// Skills and equipment from the player study (#1426, cards.ts at e1dedca).
// Compare both sizes with npx vite-node scripts/skill-icon-sheet.ts /tmp/skill-icons.png
// Six keys come straight from the player page. Captions, including the local
// name for footyIQ, belong to the caller. Defence and captain are badges.
import type { PlayerStats } from '../core/state';
import { PixelBuffer } from './pixel';

export type SkillIcon = keyof PlayerStats | 'defence' | 'captain' | 'ball' | 'cone' | 'tacklePad' | 'cornerFlag';

const ink = 0x191629;
const skin = [0x74383a, 0xc66b56, 0xed946c, 0xffbc8f, 0xffdcaf];
const gold = [0x8a3f25, 0xd0752c, 0xf9b527, 0xffe366, 0xfffee0];
const orange = [0x813735, 0xb8472a, 0xef682b, 0xff9642, 0xffd478];

/** Native pixels for a compact label (16) or the full study drawing (48). */
export function drawSkillIcon(key: SkillIcon, size: 16 | 48): PixelBuffer {
  const b = new PixelBuffer(size, size);
  if (size === 16) b.sprite(small[key], palette, 2, 2);
  else paintLarge(b, key);
  b.outline(ink);
  return b;
}

// Rotate the vertices of the ball, hands and boot before rasterising. Both
// endpoints of a stroke belong to the drawing, including on narrow details.
function brushes(b: PixelBuffer, cx = 0, cy = 0, degrees = 0, mirror = false) {
  const angle = degrees * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  function point(x: number, y: number) {
    if (mirror) x = -x;
    return { x: Math.round(cx + x * cos - y * sin), y: Math.round(cy + x * sin + y * cos) };
  }
  function shape(colour: number, edge: number, ...coords: number[]) {
    const points = [];
    for (let i = 0; i < coords.length; i += 2) points.push(point(coords[i], coords[i + 1]));
    b.fillPoly(points, colour);
    b.strokePoly(points, edge);
  }
  function fill(colour: number, ...coords: number[]) {
    shape(colour, colour, ...coords);
  }
  function line(colour: number, ...coords: number[]) {
    let start = point(coords[0], coords[1]);
    for (let i = 2; i < coords.length; i += 2) {
      const end = point(coords[i], coords[i + 1]);
      b.line(start.x, start.y, end.x, end.y, colour);
      start = end;
    }
  }
  function rect(colour: number, x: number, y: number, w = 1, h = 1) {
    fill(colour, x, y, x + w - 1, y, x + w - 1, y + h - 1, x, y + h - 1);
  }
  return { shape, fill, line, rect };
}

function boot(b: PixelBuffer) {
  const { shape, fill, line, rect } = brushes(b, 23, 26, 18);
  const [deep, shade, base, light, glint] = [0x662439, 0xa62d38, 0xea4342, 0xfa8056, 0xfde19c];
  const stripe = gold[2], chalk = 0xfff6df;
  shape(0x4f3a3c, ink, -7, -3, -3, -2, 3, -4, 7, -2, 9, 0, 16, 1, 18, 3, 18, 6, 16, 7, 15, 9, 13, 9, 13, 8, 10, 8, 9, 10,
    7, 10, 7, 8, 0, 8, -1, 10, -3, 10, -3, 8, -6, 8, -7, 6);
  fill(shade, -6, -3, -1, -1, 3, -4, 10, 1, 16, 2, 17, 3, 17, 5, 13, 6, -4, 6, -6, 5);
  fill(base, -5, -2, -2, 0, 4, -3, 10, 1, 15, 1, 17, 3, 14, 5, 8, 4, 4, 4, -3, 3);
  fill(light, 2, -1, 5, -2, 9, 1, 15, 2, 17, 3, 12, 3, 7, 2);
  fill(stripe, -5, 2, 0, 2, 7, 0, 8, 1, 2, 4, -5, 4);
  line(stripe, 0, 5, 3, 2, 6, 3);
  line(deep, -6, 5, 0, 6, 9, 6, 17, 5);
  line(0x915e42, -4, 7, 6, 7, 10, 6, 16, 6);
  rect(glint, 12, 2, 4);
  rect(glint, -5, 0, 2);
  rect(shade, -4, 6, 2);
  for (const [x, y] of [[4, -3], [6, -2], [8, -1]]) {
    line(ink, x, y, x - 1, y + 2);
    line(chalk, x + 1, y, x, y + 2);
  }
  rect(0xc68b60, -3, 8);
  rect(0xc68b60, 7, 8);
  rect(0xc68b60, 14, 7);
}

function ball(b: PixelBuffer, x: number, y: number, angle: number) {
  const { shape, fill, line, rect } = brushes(b, x, y, angle);
  const edge = 0x34404b,
    green = 0x309960,
    light = 0x80ce6b;
  shape(edge, ink, -18, 0, -16, -4, -10, -9, -5, -11, 4, -11, 10, -9, 16, -5, 18, -2, 18, 2, 14, 6, 8, 10, 0, 11, -7, 10,
    -13, 7, -17, 3);
  fill(0x879592, -17, -1, -14, -5, -8, -9, -1, -10, 7, -9, 14, -6, 17, -3, 17, 1, 12, 6, 6, 9, -1, 10, -9, 8, -15, 4);
  fill(0xdadcd4, -16, -2, -11, -7, -4, -10, 5, -10, 11, -7, 16, -4, 16, 0, 10, 5, 1, 8, -7, 7, -14, 4, -16, 1);
  fill(0xfff9e7, -16, -1, -13, -5, -8, -8, 0, -10, 8, -8, 15, -5, 14, -2, 7, 3, -1, 5, -10, 5);
  line(0xffffff, -10, -6, -4, -8, 4, -8, 10, -6);
  fill(green, 4, -9, 10, -7, 14, -4, 15, -1, 9, 5, 4, 6, 10, 1, 11, -4);
  line(light, 7, -7, 12, -4, 13, -1, 9, 3);
  fill(0x187357, -15, 0, -9, -6, -5, -8, -10, -5, -12, 0, -7, 5, -12, 3);
  line(green, -14, -1, -9, -6);
  line(0x788888, -13, 4, -5, 7, 2, 7, 10, 5, 14, 3);
  line(edge, -7, -4, 0, -5, 6, -4);
  for (let x = -5; x < 6; x += 2) rect(0x566267, x, -6 + Math.floor(Math.abs(x) / 4), 1, 3);
  rect(0xf7f6e6, -6, -4, 1, 2);
}

function grasp(b: PixelBuffer, x: number, y: number, angle: number, mirror = false) {
  const { shape, fill, line, rect } = brushes(b, x, y, angle, mirror);
  shape(skin[1], skin[0], -4, -3, 0, -6, 4, -7, 11, -7, 13, -6, 12, -4, 7, -3, 9, 0, 14, 1, 15, 2, 14, 4, 12, 4, 11, 6, 8, 6,
    7, 8, 4, 8, 2, 7, 0, 7, -4, 4);
  fill(skin[2], -3, -4, 1, -6, 11, -6, 12, -5, 6, -4, 6, -1, 9, 1, 14, 2, 12, 3, 8, 2, 10, 5, 7, 5, 4, 3, 6, 6, 3, 6, -2, 3);
  fill(skin[3], -3, -3, 1, -5, 10, -6, 10, -5, 5, -4, 5, -1, 7, 2, 4, 1, 3, 3, -1, 2);
  line(skin[4], 0, -5, 7, -6);
  line(skin[0], 9, 3, 12, 4);
  line(skin[0], 6, 4, 8, 6);
  line(skin[0], 2, 4, 4, 7);
  rect(skin[3], 10, 1, 3);
  rect(skin[4], 1, -4, 2);
}

function paintLarge(b: PixelBuffer, key: SkillIcon) {
  const { shape, fill, line, rect } = brushes(b);
  const spark = (x: number, y: number) => {
    fill(gold[3], x - 3, y, x - 1, y - 1, x, y - 4, x + 1, y - 1, x + 3, y, x + 1, y + 1, x, y + 4, x - 1, y + 1);
    rect(gold[4], x, y - 1, 1, 3);
  };
  switch (key) {
    case 'speed':
      shape(0xdbedf3, ink, 18, 27, 13, 25, 9, 22, 12, 21, 6, 17, 6, 14, 10, 15, 5, 10, 5, 6, 15, 11, 22, 17, 23, 22);
      fill(0x92b6d4, 8, 14, 16, 17, 20, 22, 18, 24, 13, 20, 16, 20);
      line(0xffffff, 6, 8, 12, 11, 18, 15);
      line(0xf8ffed, 4, 30, 13, 30);
      line(0x82adcb, 9, 34, 21, 34);
      line(0xa9e2e2, 15, 38, 26, 38);
      boot(b);
      spark(35, 15);
      break;
    case 'strength':
      shape(skin[1], skin[0], 4, 33, 5, 25, 10, 13, 13, 8, 20, 7, 24, 11, 23, 15, 20, 17, 16, 15, 15, 21, 17, 24, 20, 24,
        26, 20, 32, 21, 38, 26, 41, 24, 42, 40, 36, 37, 31, 36, 25, 38, 18, 37, 11, 38);
      fill(skin[2], 6, 32, 8, 24, 13, 10, 19, 8, 23, 11, 21, 15, 14, 14, 13, 21, 15, 27, 23, 27, 27, 21, 32, 22, 38, 28,
        40, 27, 40, 35, 34, 33, 27, 35, 18, 33, 11, 36);
      fill(skin[3], 8, 30, 11, 20, 13, 19, 12, 24, 15, 30, 22, 29, 24, 31, 15, 32, 12, 34);
      fill(skin[3], 21, 28, 26, 23, 32, 23, 35, 26, 34, 31, 30, 32, 25, 31);
      fill(skin[3], 12, 12, 15, 9, 20, 9, 22, 11, 18, 12, 14, 12, 11, 17);
      line(skin[0], 17, 10, 16, 13, 21, 13);
      line(skin[0], 17, 26, 20, 29, 24, 29);
      line(skin[0], 31, 34, 36, 31, 38, 27);
      line(skin[4], 26, 24, 30, 23, 32, 24);
      line(skin[4], 11, 19, 13, 15);
      line(0xffedc3, 8, 22, 13, 25);
      line(0xdcbb94, 7, 24, 14, 27);
      break;
    case 'stamina':
      shape(0x702442, ink, 4, 17, 7, 11, 12, 9, 17, 9, 23, 14, 29, 9, 36, 9, 42, 14, 43, 20, 40, 25, 23, 41, 6, 25);
      fill(0xb83049, 6, 17, 9, 12, 16, 11, 23, 16, 30, 11, 35, 11, 40, 15, 41, 20, 37, 26, 23, 38, 8, 23);
      fill(0xf74e50, 7, 17, 11, 12, 17, 13, 23, 18, 31, 12, 36, 13, 39, 17, 37, 22, 24, 34, 8, 21);
      line(0xffaaa1, 8, 18, 12, 14, 15, 14);
      rect(0xffeec4, 10, 15, 3, 2);
      for (const dy of [1, 0, -1]) {
        line(dy === 1 ? 0x922036 : 0xfff8dc, 3, 24 + dy, 14, 24 + dy, 18, 18 + dy,
          23, 29 + dy, 28, 21 + dy, 31, 24 + dy, 43, 24 + dy);
      }
      break;
    case 'handling':
      ball(b, 24, 23, -32);
      shape(skin[2], ink, 3, 33, 10, 31, 14, 36, 8, 42, 4, 43);
      grasp(b, 14, 32, -19);
      shape(skin[2], ink, 36, 8, 41, 4, 45, 6, 45, 14, 39, 17);
      grasp(b, 36, 13, -17, true);
      break;
    case 'kicking':
      shape(0x276146, ink, 12, 39, 18, 35, 20, 28, 28, 28, 30, 35, 36, 39, 34, 42, 15, 42);
      fill(0x62b844, 15, 38, 20, 35, 21, 31, 26, 31, 27, 36, 32, 39, 18, 40);
      line(0xc4ec69, 20, 37, 23, 33, 26, 33);
      ball(b, 25, 19, -48);
      break;
    case 'footyIQ': {
      shape(0x305863, ink, 6, 7, 42, 7, 42, 39, 6, 39);
      fill(0x237967, 9, 10, 39, 10, 39, 36, 9, 36);
      line(0x8bcdb0, 10, 23, 38, 23);
      rect(0x182432, 16, 5, 16, 5);
      rect(0xe6cf94, 17, 5, 14, 4);
      rect(0xfff1c1, 18, 5, 11, 1);
      const marker = [
        '...###...', '.##www##.', '##wwwww##', '#ww...ww#', '#ww...ww#',
        '#ww...ww#', '##wwwww##', '.##www##.', '...###...',
      ];
      for (const [x, y] of [[14, 29], [25, 30], [33, 14]]) {
        b.sprite(marker, { '#': ink, w: 0xe6f1dd }, x - 4, y - 4);
      }
      line(gold[2], 22, 25, 21, 21, 24, 17, 29, 15);
      line(gold[3], 23, 25, 22, 21, 25, 18, 29, 16);
      line(gold[3], 26, 14, 30, 15, 28, 19);
      line(0xff9c7c, 12, 13, 17, 18);
      line(0xff9c7c, 17, 13, 12, 18);
      break;
    }
    case 'defence':
      shape(0x52678c, ink, 24, 4, 31, 8, 41, 11, 40, 23, 36, 32, 31, 38, 24, 43, 17, 38, 11, 31, 7, 21, 7, 11, 15, 9);
      fill(0xdfece8, 9, 12, 17, 10, 24, 6, 31, 10, 39, 12, 38, 24, 33, 33, 24, 40, 16, 33, 11, 24);
      fill(0x7395b8, 24, 6, 31, 10, 39, 12, 38, 24, 33, 33, 24, 40);
      shape(0x79adca, 0x2f5371, 12, 15, 24, 10, 36, 15, 34, 25, 30, 31, 24, 36, 18, 31, 14, 24);
      fill(0xa9dadf, 14, 16, 24, 12, 24, 33, 19, 30, 16, 24);
      fill(0x39638e, 24, 12, 34, 16, 32, 25, 28, 30, 24, 34);
      line(0xd2eff1, 15, 18, 19, 16, 23, 15);
      line(0xffffff, 9, 13, 16, 11, 23, 7);
      break;
    case 'captain':
      shape(gold[1], ink, 23, 4, 29, 16, 42, 17, 33, 26, 35, 40, 23, 34, 10, 40, 13, 26, 4, 17, 17, 16);
      fill(gold[2], 23, 6, 28, 18, 39, 18, 30, 25, 33, 37, 23, 31, 13, 37, 15, 25, 7, 18, 19, 18);
      fill(gold[3], 23, 7, 23, 25, 14, 34, 16, 25, 8, 19, 19, 18);
      fill(gold[4], 23, 9, 23, 16, 20, 18);
      line(gold[4], 10, 19, 18, 19, 21, 18);
      fill(gold[1], 23, 25, 31, 25, 33, 36, 24, 30, 14, 35);
      spark(37, 8);
      spark(6, 31);
      spark(41, 29);
      break;
    case 'ball':
      line(0x819eb4, 4, 40, 12, 33);
      line(0xebf4e6, 10, 38, 16, 33);
      ball(b, 26, 22, -35);
      break;
    case 'cone':
      shape(orange[1], ink, 4, 36, 12, 31, 34, 31, 43, 36, 43, 40, 35, 43, 12, 43, 4, 39);
      fill(orange[2], 6, 36, 14, 32, 34, 32, 41, 36, 34, 40, 14, 40);
      shape(orange[2], orange[0], 12, 34, 18, 8, 21, 5, 26, 5, 29, 9, 35, 34, 30, 37, 20, 38);
      fill(orange[3], 14, 34, 20, 9, 24, 7, 24, 36, 19, 36);
      fill(orange[1], 28, 10, 34, 33, 32, 35, 29, 35);
      fill(0xfff6df, 16, 19, 31, 19, 32, 24, 15, 24);
      fill(0xe4c7af, 29, 19, 31, 19, 32, 24, 30, 24);
      line(orange[4], 17, 29, 17, 32);
      rect(orange[4], 20, 8, 5);
      break;
    case 'tacklePad':
      shape(orange[1], ink, 7, 35, 17, 4, 21, 3, 39, 10, 41, 14, 30, 43, 26, 45, 9, 39);
      fill(orange[2], 18, 5, 21, 4, 38, 11, 39, 14, 29, 41, 26, 40);
      fill(orange[3], 20, 5, 35, 11, 31, 15, 17, 10);
      shape(0x32405c, ink, 7, 35, 17, 6, 21, 5, 34, 11, 35, 14, 25, 42, 9, 37);
      fill(0x455472, 9, 33, 18, 7, 31, 12, 29, 19, 23, 36);
      line(0x8da6b7, 11, 28, 18, 9, 22, 10);
      line(0xd2e0e7, 18, 16, 28, 20);
      rect(0xf8f2dc, 16, 18, 4, 1);
      break;
    case 'cornerFlag':
      fill(0x3c8e60, 3, 34, 44, 34, 45, 43, 3, 43);
      line(0xe4efd0, 6, 43, 15, 37, 40, 43);
      line(0xe4efd0, 15, 37, 5, 34);
      rect(ink, 13, 5, 5, 34);
      rect(0xfff6e8, 14, 4, 2, 32);
      rect(0x8a8a95, 14, 23, 2, 7);
      shape(orange[2], ink, 17, 6, 24, 5, 33, 9, 41, 8, 41, 22, 33, 23, 25, 20, 17, 21);
      fill(gold[2], 18, 7, 24, 6, 33, 10, 40, 9, 40, 19, 33, 21, 24, 17, 18, 18);
      fill(orange[2], 25, 7, 30, 9, 30, 20, 25, 18);
      line(gold[3], 19, 8, 23, 7, 25, 8);
      break;
  }
}

// At 16px reserve one pixel each for the contour and the transparent margin.
// Draw the features that carry the meaning by hand, especially the tee,
// the space between the hands and the flight lines on the loose ball.
const palette = {
  '#': ink, w: 0xfff9e7, s: 0xb8cccf, n: 0x374461, d: 0x63789a, b: 0x7395b8, B: 0xa9dadf,
  p: skin[2], P: skin[4], a: skin[1], r: 0xf74e50, R: 0xb83049,
  f: gold[2], y: gold[3], o: orange[2], O: orange[3], u: orange[1],
  g: 0x329965, G: 0xace967, m: 0x237967,
};
const small: Record<SkillIcon, readonly string[]> = {
  speed: [
    'ww..........',
    '.Bwww....y..',
    'wwbBww..ywy.',
    '.BwwBw...y..',
    '..bBBw......',
    '....w#rr....',
    '.ww.rRfrw...',
    '....rffrrrw.',
    'BBB.RRrfrrro',
    '.....#RRooRR',
    '...BB..b..b.',
    '............',
  ],
  strength: [
    '...PPP......',
    '..PpPPp.....',
    '..PpaaP.....',
    '.Ppa........',
    '.Ppa...PP...',
    '.wwp.PPppp.a',
    'pPPpapppppap',
    'pPpppaapppap',
    'appppppppaap',
    '.pppppppppaa',
    '..aaaaaa..aa',
    '............',
  ],
  stamina: [
    '............',
    '..rr....rr..',
    '.rwPr..rrrr.',
    'rrrrrrrrrrrR',
    'rrrwrrrrrrrR',
    'rrwRwrwrrrRR',
    'wwrRwrRwRwww',
    '.rrrRwRrrRR.',
    '..rrrRrrRR..',
    '....rrRR....',
    '.....RR.....',
    '............',
  ],
  handling: [
    '..........pp',
    '......PPpppp',
    '....wgappppa',
    '...www##aPp.',
    '..wnnwPpppa.',
    '..wnwww#as..',
    '..sa#wwwwg..',
    '.apppPwwwg..',
    '.pPa##wws...',
    'apppaggs....',
    'apppPP......',
    'pa..........',
  ],
  kicking: [
    '......wggw..',
    '.....wwwwg..',
    '....wwnwwg..',
    '....wnwwws..',
    '...wnwwwgs..',
    '...gwwwws...',
    '...gwwws....',
    '...wggs.....',
    '.....#m.....',
    '....GGgg....',
    '..GGgggggg..',
    '.gggggggggm.',
  ],
  footyIQ: [
    '....wyyw....',
    'bbbb#ff#bbbb',
    'bmmmmmmmmmmb',
    'bmPmPmmmyyyb',
    'bmmPmmmmmyyb',
    'bmPmPmmmymyb',
    'bmmmmmmymmmb',
    'bmwwwmymmmmb',
    'bmwmwmmmmmmb',
    'bmwwwmmmmmmb',
    'bbbbbbbbbbbb',
    '............',
  ],
  defence: [
    '.....ws.....',
    '...wwsbbb...',
    '.wwnnnnnnbb.',
    '.wnwwwbbbnb.',
    '.wnBBBbbbnb.',
    '.snBBBbbbnb.',
    '.snBBBbbbnb.',
    '..snBBbbnb..',
    '..snBBbbnb..',
    '...snBbnb...',
    '....snnb....',
    '.....sb.....',
  ],
  captain: [
    '.....yy.....',
    '.....wf.....',
    '....ywff....',
    '....yyff....',
    'wwyyyyfffffo',
    '.yyyyyffffo.',
    '..yyyffffo..',
    '...yyfffo...',
    '..yyyffffo..',
    '..yyoooofo..',
    '..yo....oo..',
    '..o......o..',
  ],
  ball: [
    '............',
    '.......wwgw.',
    '.....wwwwggw',
    '....wwnwwwgg',
    '...wwnwwwwgs',
    '...wnwwwwgs.',
    '..gwwwwwws..',
    '..ggwwwss...',
    '..sggss.....',
    '.b.w........',
    'b.s.........',
    '............',
  ],
  cone: [
    '.....OO.....',
    '....OPOo....',
    '....OOou....',
    '...OOOooo...',
    '...wwwwws...',
    '...wwwwws...',
    '..OOOOooou..',
    '..OOOOooou..',
    '..OPOOooou..',
    '.oOOOOooouo.',
    'ooouuuuuuooo',
    '.uuuuuuuuuu.',
  ],
  tacklePad: [
    '.....sOO....',
    '.....bbOOO..',
    '....sdddbbo.',
    '...sbdddn#o.',
    '...bwwddn#o.',
    '...bddww#Oo.',
    '..sddddn#o..',
    '..bddddn#o..',
    '.sddddd#o...',
    '.bddddn#o...',
    '..nnnn#u....',
    '....nou.....',
  ],
  cornerFlag: [
    '...wyff.....',
    '...wyyffo.ff',
    '...wyffoofff',
    '...wfffoooff',
    '...woffoooff',
    '...w....oooo',
    '...s........',
    '...s........',
    '...w........',
    'gggwgggggggg',
    'gwggwwwwgggg',
    'wgggggggwwwg',
  ],
};
