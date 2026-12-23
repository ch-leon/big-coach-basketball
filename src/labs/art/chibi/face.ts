// Eyes, noses, whiskers and marks that tell two similar faces apart (#1616).
// The eye centres and mouth stay where every expression expects them.
import type { Mouth } from '../../../art/portraitHead';
import { jawTools } from './features';
import type { ChibiLook } from './identity';
import { mix, tools, type Colour, type PixelBuffer } from './ink';

const lash = 0x291b28;

/** Lower the lids over eyes that are already painted. */
export function eyelids(b: PixelBuffer, a: ChibiLook, c: Colour, side: boolean, dy = 0) {
  if (a.reference || !a.eyes || a.eyes === 'round') return;
  const { f, l } = tools(b, 0, dy);
  const lid = c.skin[2], fold = c.skin[1];
  if (a.eyes === 'narrow') {
    if (side) {
      f(lid, 34, 31, 48, 31, 48, 33, 43, 33, 36, 35);
      l(lash, 34, 38, 37, 35, 43, 34, 48, 36);
      f(lid, 37, 41, 47, 41, 45, 42, 39, 42);
      l(lash, 38, 41, 45, 41);
    } else {
      f(lid, 19, 31, 34, 31, 34, 34, 28, 33, 20, 36);
      l(lash, 19, 38, 22, 35, 28, 34, 33, 37);
      l(lash, 20, 37, 23, 35, 28, 35, 32, 36);
      f(lid, 21, 40, 32, 40, 31, 42, 22, 42);
      l(fold, 23, 40, 30, 40);
      f(lid, 41, 31, 52, 31, 51, 34, 46, 33, 41, 35);
      l(lash, 41, 37, 45, 34, 48, 34, 52, 37);
      f(lid, 42, 40, 50, 40, 49, 42, 43, 42);
      l(fold, 44, 40, 48, 40);
    }
  } else if (side) {
    f(lid, 35, 35, 37, 32, 44, 31, 48, 34, 48, 36, 35, 37);
    l(fold, 37, 34, 43, 33, 47, 34);
    l(lash, 34, 37, 41, 37, 48, 37);
  } else {
    f(lid, 20, 36, 21, 33, 29, 31, 33, 34, 33, 36, 21, 37);
    l(fold, 22, 34, 28, 33, 32, 35);
    l(lash, 19, 37, 24, 37, 29, 36, 34, 37);
    f(lid, 41, 36, 44, 32, 49, 31, 51, 34, 51, 36, 42, 37);
    l(fold, 43, 35, 47, 33, 50, 34);
    l(lash, 41, 37, 45, 36, 51, 37);
  }
}

export function noseFront(b: PixelBuffer, a: ChibiLook, c: Colour): boolean {
  if (a.reference || !a.nose || a.nose === 'button') return false;
  const { f, l, r } = tools(b);
  const [deep, shadow, base, , shine] = c.skin;
  if (a.nose === 'broad') {
    f(base, 37, 37, 41, 40, 46, 43, 45, 46, 38, 46, 33, 44, 35, 41);
    l(shadow, 46, 43, 44, 46, 38, 46, 34, 45);
    r(deep, 37, 45, 2);
    r(deep, 42, 45, 2);
    r(shine, 39, 41, 3);
  } else if (a.nose === 'bent') {
    // Broken once, set by a trainer.
    f(base, 36, 34, 40, 36, 38, 39, 43, 43, 41, 46, 37, 46, 35, 43, 37, 39);
    l(shadow, 38, 34, 41, 37, 39, 39, 43, 43, 41, 46, 37, 46);
    r(shine, 37, 36, 2);
    r(shine, 39, 42, 2);
  } else {
    f(base, 38, 34, 41, 39, 44, 44, 42, 47, 38, 47, 35, 44);
    l(shadow, 40, 36, 44, 44, 42, 47, 38, 47);
    l(shine, 39, 37, 40, 43);
  }
  return true;
}

/** The nose is part of the profile's outline. */
export function noseSide(a: ChibiLook): number[] {
  if (a.reference) return [57, 42, 56, 44, 52, 45];
  switch (a.nose) {
    case 'broad': return [56, 40, 58, 43, 56, 46, 52, 46];
    case 'bent': return [56, 37, 55, 40, 58, 43, 56, 45, 52, 45];
    case 'long': return [55, 39, 58, 45, 56, 47, 52, 47];
    default: return [57, 42, 56, 44, 52, 45];
  }
}

/** A partial beard in place of the full one. False leaves the full beard to draw itself. */
export function partBeard(b: PixelBuffer, a: ChibiLook, c: Colour, side: boolean): boolean {
  if (a.reference || a.whiskers !== 'goatee' && a.whiskers !== 'chops') return false;
  const { f, g, l } = jawTools(b, a, side ? 'side' : 'front');
  const [edge, lo, mid, hi] = c.hair;
  const skin = c.skin[2];
  if (a.whiskers === 'goatee') {
    if (side) {
      g(lo, edge, 37, 49, 41, 45, 51, 45, 52, 53, 47, 59, 40, 60, 36, 55);
      f(mid, 40, 54, 46, 55, 49, 53, 46, 57, 41, 58);
      l(hi, 41, 56, 45, 57);
      f(skin, 41, 48, 50, 47, 50, 52, 43, 52);
    } else {
      g(lo, edge, 24, 50, 28, 45, 35, 44, 38, 46, 42, 44, 47, 45, 49, 50, 46, 58, 40, 61, 31, 61, 26, 57);
      f(mid, 27, 54, 33, 57, 41, 57, 46, 54, 43, 58, 39, 59, 32, 59);
      l(hi, 31, 58, 35, 59);
      f(skin, 28, 48, 32, 47, 41, 47, 45, 48, 43, 54, 36, 55, 30, 54);
    }
  } else if (side) {
    g(lo, edge, 20, 32, 27, 30, 27, 42, 34, 46, 38, 49, 36, 55, 30, 56, 24, 51, 19, 42);
    f(mid, 25, 40, 29, 45, 35, 49, 33, 53, 28, 52);
    l(hi, 27, 47, 31, 51);
  } else {
    g(lo, edge, 11, 29, 15, 27, 16, 40, 20, 44, 27, 47, 28, 51, 24, 57, 17, 54, 12, 49, 12, 44, 14, 43, 13, 37);
    f(mid, 16, 43, 21, 47, 25, 49, 23, 54, 18, 51);
    l(hi, 18, 46, 22, 50);
    g(lo, edge, 48, 47, 53, 42, 53, 49, 50, 53, 47, 52);
  }
  return true;
}

export function finishFace(b: PixelBuffer, a: ChibiLook, c: Colour, side: boolean, mouth?: Mouth) {
  if (a.reference) return;
  const { f, g, l, r } = tools(b);
  const [deep, shadow, base, light] = c.skin;
  if (a.whiskers === 'handlebar' && a.facialHair === 'moustache') {
    // The ends run down past the mouth.
    const [edge, lo, mid] = c.hair;
    if (side) {
      g(lo, edge, 34, 48, 39, 46, 40, 49, 39, 55, 37, 58, 34, 56);
      l(mid, 36, 49, 37, 54);
    } else {
      g(lo, edge, 21, 48, 26, 46, 26, 50, 27, 56, 24, 58, 21, 54);
      l(mid, 23, 49, 24, 55);
      g(lo, edge, 47, 47, 51, 48, 51, 53, 49, 57, 47, 55);
    }
  }
  if (a.mark === 'freckles') {
    const spot = mix(base, deep, .42);
    for (const [x, y] of side
      ? [[32, 44], [35, 46], [38, 44], [41, 46], [45, 44], [36, 43], [50, 41]]
      : [[19, 43], [22, 45], [25, 43], [28, 45], [21, 47], [31, 43], [38, 40], [41, 42], [45, 43], [48, 44], [46, 46]] as const)
      r(spot, x!, y!, 2, 1);
  } else if (a.mark === 'scar') {
    // Healed skin splits the near brow.
    const healed = mix(light, 0xffe9dc, .5);
    if (side) f(healed, 38, 23, 40, 23, 38, 32, 36, 32);
    else f(healed, 27, 22, 29, 22, 26, 32, 24, 32);
    l(shadow, side ? 41 : 30, 23, side ? 39 : 27, 32);
  } else if (a.mark === 'gap' && mouth && mouth !== 'closed') {
    const gum = 0x421e2a;
    if (side) r(gum, 46, 48, 2, 2);
    else if (mouth === 'parted') r(gum, 37, 48, 2, 2);
    else if (mouth === 'smirk') r(gum, 36, 50, 3, 2);
    else r(gum, 35, 48, 3, 3);
  } else if (a.mark === 'ear') {
    if (side) swollenEar(b, c, 19, 38);
    else swollenEar(b, c, 9, 39);
  }
}

/** Twenty seasons of scrums. */
export function swollenEar(b: PixelBuffer, c: Colour, x: number, y: number) {
  const { f, g, l } = tools(b, x, y);
  const [deep, shadow, base, light, shine] = c.skin;
  g(base, deep, -7, -5, -3, -9, 3, -8, 6, -4, 6, 3, 2, 8, -3, 8, -7, 3);
  f(light, -5, -4, -2, -7, 2, -6, 3, -3, -2, -2);
  f(light, -4, 3, 0, 1, 3, 3, 1, 6, -3, 6);
  l(shadow, -4, 0, 0, -1, 4, 0);
  l(shine, -4, -4, -2, -6, 1, -6);
}
