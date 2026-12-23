// The football manager's portrait: the man who walks the grounds (grounds/manager.ts), drawn
// with the players' head and shirt painters in the same 84 × 91 frame. His mood is in the
// brows, the lids and the mouth, so it still reads beside a line of text.
import { drawBust } from '../labs/art/chibi/portrait';
import type { ChibiLook } from '../labs/art/chibi/identity';
import { dye, ink, mix, tools, PixelBuffer } from '../labs/art/chibi/ink';
import { CLUB } from './grounds/palette';
import { MANAGER_APPEARANCE as M } from './grounds/manager';
import { kitFromColors, type Kit } from './match/kit';
import { encodeCanvas, type PortraitEncoder } from './portrait';

export const COACH_MOODS = ['straight', 'pleased', 'worried'] as const;
export type CoachMood = typeof COACH_MOODS[number];

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
/** The grounds' gold polo with its navy collar. */
const POLO: Kit = { ...kitFromColors([hex(CLUB.gold), hex(CLUB.navy)], 'coach'), pattern: 'plain' };
/** The players' own fair skin, so its shades match theirs. The cap and the grey sides are painted here. */
const LOOK: ChibiLook = {
  skin: 0xf3c9a0, hair: M.hair, head: 'bald', jaw: 'square', build: 'stocky', beard: false,
  boots: ink, tape: false, stature: 0,
};
const [deep, shadow, base, skin, glow] = [0x74383a, 0xc66b56, 0xed946c, 0xffbc8f, 0xffdcaf];
/** Where drawBust puts the head. */
const HEAD_X = 9, HEAD_Y = 2;

type Tools = ReturnType<typeof tools>;

function cap({ f, g, l, r }: Tools): void {
  const [edge, dark, navy, light, glint] = dye(M.cap);
  const gold = dye(M.capTrim);
  // The crown, its panel seams and the light on top.
  g(dark, ink, 5, 26, 4, 15, 9, 7, 19, 2, 32, 1, 43, 4, 50, 11, 53, 20, 40, 22, 20, 25);
  f(navy, 7, 22, 7, 15, 12, 8, 21, 4, 32, 3, 42, 6, 48, 13, 50, 19, 36, 20, 18, 22);
  f(light, 20, 6, 30, 4, 38, 6, 33, 8, 24, 10);
  l(glint, 22, 6, 28, 5);
  l(edge, 27, 3, 24, 11, 23, 21);
  l(edge, 42, 6, 46, 13, 47, 19);
  r(gold[3], 30, 1, 3);
  // The club shield.
  g(gold[2], gold[0], 32, 8, 40, 8, 41, 13, 36, 18, 32, 13);
  r(gold[4], 34, 9, 4);
  r(dark, 35, 12, 3, 2);
  // The peak, piped in gold.
  g(dark, ink, 17, 25, 30, 20, 46, 18, 56, 21, 59, 26, 55, 27, 42, 25, 28, 27, 19, 29);
  f(light, 20, 24, 32, 21, 46, 20, 54, 22, 42, 22, 28, 24);
  l(gold[2], 20, 28, 29, 26, 42, 24, 54, 26);
}

function sides({ g, l }: Tools): void {
  const [edge, dark, grey, light] = dye(M.hair);
  g(dark, edge, 6, 23, 17, 23, 18, 30, 16, 38, 13, 35, 10, 31, 6, 33, 4, 28);
  l(grey, 7, 25, 6, 30);
  l(light, 9, 25, 9, 30);
  l(light, 12, 26, 12, 32);
  l(grey, 15, 26, 14, 34);
}

/** Bushy grey brows: level, lifted, or up in the middle. */
function brows({ g, l }: Tools, mood: CoachMood): void {
  const [edge, dark, grey, light] = dye(M.hair);
  const rim = mix(edge, dark, 0.5);
  if (mood === 'worried') {
    g(grey, rim, 18, 34, 24, 31, 32, 28, 34, 30, 27, 33, 19, 36);
    g(grey, rim, 41, 30, 43, 28, 49, 30, 54, 34, 53, 36, 47, 33);
    l(light, 22, 33, 31, 29);
    l(light, 44, 29, 51, 33);
  } else if (mood === 'pleased') {
    g(grey, rim, 18, 32, 22, 28, 28, 28, 34, 31, 28, 31, 21, 33);
    g(grey, rim, 41, 31, 46, 28, 51, 28, 54, 32, 49, 31, 43, 33);
    l(light, 22, 30, 28, 29);
    l(light, 46, 29, 50, 29);
  } else {
    g(grey, rim, 18, 31, 21, 29, 33, 30, 34, 32, 26, 32, 19, 33);
    g(grey, rim, 41, 31, 46, 29, 53, 29, 54, 32, 48, 32, 42, 33);
    l(light, 21, 30, 31, 31);
    l(light, 44, 31, 51, 30);
  }
}

function mouth({ f, g, l, r }: Tools, mood: CoachMood): void {
  const lip = 0x421e2a;
  if (mood === 'pleased') {
    // Up in the cheeks, the lower lids pushed up with it.
    f(skin, 22, 40, 26, 40, 32, 40, 31, 42, 23, 42);
    f(skin, 43, 40, 46, 40, 50, 40, 49, 42, 43, 42);
    l(deep, 22, 40, 26, 39, 31, 39);
    l(deep, 43, 39, 47, 39, 50, 38);
    l(shadow, 24, 45, 23, 48);
    l(shadow, 49, 45, 50, 47);
    return;
  }
  // The painter's mouth goes; his own is a plain line, or a tight one with the corners down.
  f(skin, 26, 48, 33, 47, 41, 47, 46, 48, 45, 53, 38, 55, 30, 54);
  if (mood === 'worried') {
    g(0x8e3f45, lip, 28, 53, 31, 50, 36, 49, 41, 50, 44, 53, 40, 52, 36, 51, 32, 52);
    l(shadow, 32, 55, 40, 55);
    l(shadow, 36, 27, 36, 30);
    l(shadow, 39, 27, 39, 30);
  } else {
    l(lip, 29, 50, 43, 50);
    l(lip, 30, 51, 41, 51);
    r(shadow, 44, 49);
    l(shadow, 32, 53, 40, 53);
    l(glow, 33, 54, 39, 54);
  }
  l(shadow, 25, 46, 24, 50);
  l(shadow, 48, 46, 49, 49);
}

/** Drawn fresh each time. Use coachFaceDataUrl for the interface. */
export function buildCoachFace(mood: CoachMood = 'straight'): PixelBuffer {
  const bust = drawBust(LOOK, POLO, mood === 'pleased' ? 'smile' : 'closed');
  const t = tools(bust, HEAD_X, HEAD_Y);
  // The peak's shadow, over the brows the player's head came with.
  t.f(base, 18, 27, 30, 25, 44, 24, 52, 26, 52, 31, 42, 31, 32, 32, 19, 33);
  brows(t, mood);
  mouth(t, mood);
  // Years on the sideline: crow's feet.
  t.l(shadow, 17, 38, 19, 39);
  t.l(shadow, 17, 41, 19, 40);
  sides(t);
  cap(t);
  bust.outline(ink);
  const frame = new PixelBuffer(84, 91);
  frame.fillRect(0, 0, 84, 91, 0x0d0b14);
  frame.fillRect(2, 3, 80, 85, 0x4a5862);
  frame.fillRect(2, 39, 80, 49, 0x414e58);
  frame.fillRect(2, 62, 80, 26, 0x37414c);
  frame.blit(bust, 2, 8);
  return frame;
}

const cache = new Map<PortraitEncoder, Map<CoachMood, string>>();

/** Each mood is drawn and encoded once, as with player portraits. The encoder is injectable for node tests. */
export function coachFaceDataUrl(mood: CoachMood = 'straight', encode: PortraitEncoder = encodeCanvas): string {
  let faces = cache.get(encode);
  if (!faces) cache.set(encode, faces = new Map());
  let url = faces.get(mood);
  if (url === undefined) {
    url = encode(buildCoachFace(mood));
    faces.set(mood, url);
  }
  return url;
}
