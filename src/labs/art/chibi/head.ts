// Each view shares the same 60 × 64 mount and keeps the eye line near row 36.
import type { Mouth } from '../../../art/portraitHead';
import type { Facing } from '../../../art/prototype/player';
import type { ChibiLook } from './identity';
import { jawTools, drawBrows, finishHead, facialHair, capColours, capPattern } from './features';
import { PixelBuffer, tools, ink, chalk, cloth, dye, mix, studyBand, type Colour } from './ink';
import { crownCut, hairBehind, newCut, underCap } from './cuts';
import { eyelids, finishFace, noseFront, partBeard } from './face';
import { baseLook, wearFlair } from './flair';
import { rearColour } from './rearHair';
import { otherHair, profile, rear, rearCap } from './turns';

export function head(look: ChibiLook, colour: Colour, facing: Facing = 'front', sway = 0, blink = false, brace = false, mouth?: Mouth): PixelBuffer {
  const b = new PixelBuffer(60, 64);
  const worn = baseLook(look);
  const a: ChibiLook = worn.headwear?.kind === 'cap' ? { ...worn, head: 'headgear' } : worn;
  const col = facing === 'back' && !a.reference ? rearColour(colour) : colour;
  const resting = mouth ?? (a.reference || brace ? undefined : a.restingMouth);
  if (facing === 'front') front(b, a, col, blink, brace, a.reference ? 0 : sway, resting);
  else if (facing === 'side') profile(b, a, col, blink, resting, brace, sway);
  else rear(b, a, col, sway);
  crown(b, a, col, sway, facing);
  if (facing === 'back' && a.head === 'headgear') {
    rearCap(b, a);
    underCap(b, a, col, sway, 'back');
  }
  finishHead(b, a, col, facing);
  wearFlair(b, a, col, facing, sway, blink);
  b.outline(ink);
  return b;
}

function front(b: PixelBuffer, a: ChibiLook, col: Colour, blink: boolean, brace: boolean, sway: number, mouth?: Mouth) {
  const { f, g, l, r } = jawTools(b, a, 'front');
  const { skin: s, hair: h } = col;
  const [sd, ss, sm, skin, shine] = s;
  const [d, brown, base, light] = h;
  const wide = a.build === 'stocky';
  const cheek = wide ? 2 : 0;
  const lip = mix(sd, 0x5d1f35, 0.62);
  const bruise = mix(sd, 0xcc5944, 0.59);
  const tape = cloth;
  hairBehind(b, a, col, sway);
  if (a.head === 'mullet' && !newCut(a)) {
    g(brown, d, 6, 22, 20, 16, 17, 43, 21, 51, 13, 50 + sway, 9, 48 + sway, 4, 50 + sway, 6, 44, 1, 46 + sway, 5, 37, 2, 39, 4, 31);
    f(base, 6, 33, 9, 40, 5, 45 + sway, 6, 42, 4, 43);
    l(d, 10, 39, 10, 45, 8, 48 + sway);
    l(light, 4, 38, 4, 40);
    r(light, 7, 46 + sway, 2);
  }
  // A fuller jaw for the prop and an open ear, a warm bounce under the chin.
  g(sd, ink, 7, 21, 14, 12, 39, 9, 49, 16, 53, 25, 53, 36, 52 + cheek, 42, 52 + cheek, 48, 49 + cheek, 53,
    43 + cheek, 58, 39, 60, 30, 60, 24 - cheek, 58, 18 - cheek, 54, 13 - cheek, 47, 8, 45, 4, 40, 6, 34);
  f(ss, 9, 24, 18, 16, 43, 12, 50, 20, 52, 28, 51, 38, 51 + cheek, 43, 51 + cheek, 48, 48 + cheek, 53, 42, 58,
    36, 59, 30, 58, 23 - cheek, 55, 17 - cheek, 50, 13, 43, 10, 39);
  f(sm, 14, 25, 30, 17, 45, 14, 50, 21, 52, 27, 51, 38, 51 + cheek, 44, 50 + cheek, 48, 47 + cheek, 53, 42, 57,
    37, 58, 29, 56, 23, 52, 16, 46, 15, 40, 12, 37);
  f(skin, 21, 23, 35, 16, 46, 17, 49, 22, 50, 29, 50, 34, 48, 38, 50 + cheek, 43, 50 + cheek, 48, 46 + cheek, 52,
    41, 56, 34, 56, 27, 53, 22, 49, 21, 42, 18, 39, 17, 33);
  l(shine, 45, 21, 48, 23, 49, 26);
  r(shine, 48, 28, 2, 2);
  r(shine, 47, 44, 3, 2);
  r(shine, 45, 46, 3);
  l(shine, 40, 55, 42, 55, 47, 51);
  // Cheek planes, ear cartilage, and the shadow under the near temple.
  f(ss, 15, 28, 18, 26, 16, 34, 16, 39, 19, 42, 16, 43, 14, 40, 13, 35);
  l(sm, 20, 36, 19, 40, 21, 43, 24, 44);
  l(sm, 27, 28, 38, 33, 36, 36, 32, 35);
  r(sm, 19, 28, 3);
  f(sm, 19, 33, 24, 32, 29, 33, 32, 36, 31, 41, 28, 43, 24, 43, 20, 40);
  f(sm, 42, 35, 48, 31, 51, 31, 50, 40, 48, 42, 44, 42);
  g(sm, sd, 12, 35, 9, 32, 6, 32, 3, 35, 3, 39, 6, 44, 10, 46, 14, 45, 15, 42, 13, 39);
  f(skin, 5, 36, 7, 34, 10, 35, 12, 38, 9, 39, 8, 42, 10, 44, 7, 43, 5, 40);
  l(shine, 5, 36, 6, 34, 9, 34);
  l(sd, 8, 42, 7, 39, 8, 37, 11, 37, 12, 40);
  l(ss, 10, 39, 10, 41, 12, 42);
  r(sm, 14, 38, 2, 5);
  if (a.beard && !partBeard(b, a, col, false)) {
    g(brown, d, 11, 29, 15, 27, 16, 40, 20, 44, 24, 46, 31, 46, 36, 48, 44, 46, 50, 45, 53, 42, 53, 49, 50, 54,
      43, 59, 38, 61, 29, 61, 22, 58, 16, 54, 12, 49, 12, 44, 14, 43, 13, 37);
    f(base, 16, 42, 21, 46, 28, 47, 33, 51, 40, 53, 46, 48, 51, 46, 52, 49, 49, 53, 44, 57, 38, 59, 31, 59, 25, 56,
      21, 52, 19, 51);
    f(d, 13, 42, 17, 48, 19, 53, 24, 58, 17, 54, 13, 49);
    for (const [x, y] of [
      [19, 48],
      [22, 51],
      [21, 49],
      [24, 53],
      [28, 55],
      [32, 58],
      [37, 57],
      [40, 58],
      [47, 52],
      [48, 50],
      [16, 44],
    ])
      r(light, x, y, 1, 2);
    f(sm, 26, 48, 31, 46, 41, 46, 46, 48, 43, 54, 36, 56, 30, 54);
  }
  // Eye sockets. Paint the iris and the specular by hand so the whites still read at 2x.
  const eye = 0xfffaf2,
    gray = 0xb1b5cf,
    lash = 0x291b28;
  const eyes = tools(b, 0, a.beard ? 0 : -1);
  if (blink) {
    // Cover the open eye paint with a soft socket, then draw the relaxed lids.
    eyes.f(sm, 21, 36, 23, 33, 29, 33, 32, 35, 32, 39, 30, 41, 25, 41, 22, 40, 21, 39);
    eyes.l(mix(sm, lash, 0.58), 21, 37, 23, 38, 27, 38, 30, 37, 32, 35);
    eyes.l(lash, 21, 37, 22, 36);
    eyes.l(mix(sm, lash, 0.42), 24, 40, 28, 40, 30, 39);
    eyes.f(sm, 42, 35, 46, 32, 49, 33, 51, 36, 50, 40, 48, 41, 44, 41, 42, 39);
    eyes.l(mix(sm, lash, 0.58), 42, 36, 44, 37, 47, 37, 49, 36, 51, 35);
    eyes.l(lash, 50, 35, 50, 34);
    eyes.l(mix(sm, lash, 0.42), 44, 40, 47, 40, 49, 39);
  } else {
    eyes.f(eye, 21, 36, 23, 33, 29, 33, 32, 35, 32, 39, 30, 41, 25, 41, 22, 40, 21, 39);
    eyes.f(gray, 21, 35, 23, 33, 28, 33, 32, 35, 32, 37, 27, 35, 24, 35, 21, 38);
    eyes.l(lash, 20, 37, 21, 34, 23, 33, 29, 32, 32, 34, 33, 36);
    eyes.l(lash, 20, 35, 23, 32, 28, 32, 32, 34);
    eyes.l(bruise, 24, 42, 29, 42, 31, 41);
    eyes.f(lash, 25, 34, 30, 33, 32, 35, 32, 39, 30, 41, 27, 41, 25, 39);
    const iris = a.reference ? undefined : a.iris;
    eyes.r(iris?.[0] ?? 0x89452f, 27, 39, 4, 2);
    eyes.r(iris?.[1] ?? 0xd48b41, 28, 40, 2);
    eyes.r(0x221929, 28, 36, 3, 4);
    eyes.r(0xffffff, 27, 35, 2, 2);
    eyes.r(0xffffff, 29, 35);
    eyes.r(chalk, 31, 38);
    eyes.f(eye, 42, 35, 46, 32, 49, 33, 51, 36, 50, 40, 48, 41, 44, 41, 42, 39);
    eyes.f(gray, 42, 35, 46, 32, 49, 33, 50, 36, 47, 35, 44, 36, 42, 38);
    eyes.l(lash, 41, 36, 44, 33, 47, 32, 49, 32, 51, 35);
    eyes.l(lash, 41, 37, 44, 34, 48, 33, 50, 34);
    eyes.l(bruise, 44, 42, 48, 42, 49, 41);
    eyes.f(lash, 45, 34, 48, 33, 50, 35, 50, 39, 48, 41, 46, 41, 45, 39);
    eyes.r(iris?.[0] ?? 0x914a2c, 46, 39, 3, 2);
    eyes.r(iris?.[1] ?? 0xeca25d, 47, 40);
    eyes.r(0x211526, 47, 36, 2, 4);
    eyes.r(0xffffff, 46, 35, 2, 2);
    eyelids(b, a, col, false, a.beard ? 0 : -1);
  }
  // A half-smile raises the far cheek. Contact tightens both lids without
  // obscuring the iris highlights or reopening a blink.
  if (!blink && !a.reference) {
    if (mouth === 'smirk' || brace) {
      eyes.f(sm, 42, 40, 46, 39, 50, 39, 50, 42, 42, 42);
      eyes.l(lash, 43, 40, 47, 39, 50, 39);
      eyes.l(shine, 44, 41, 48, 41);
    }
    if (brace) {
      eyes.f(sm, 21, 39, 26, 39, 32, 40, 32, 42, 21, 42);
      eyes.l(lash, 21, 39, 27, 39, 31, 40);
    } else if (mouth === 'parted') {
      eyes.l(ss, 21, 41, 24, 43, 28, 43);
      eyes.l(shine, 22, 42, 25, 43);
    }
  }
  if (!a.reference && a.features) drawBrows(b, a, col, false);
  else if (!a.beard) {
    f(d, 18, 31, 21, 28, 26, 27, 30, 28, 33, 30, 27, 29, 23, 30);
    f(d, 42, 30, 45, 28, 49, 27, 52, 29, 51, 30, 46, 29);
  } else {
    f(ss, 19, 30, 24, 29, 31, 32, 34, 32, 34, 35, 28, 32, 22, 31);
    f(d, 18, 30, 20, 28, 24, 27, 29, 28, 35, 31, 35, 33, 32, 33, 26, 30, 22, 29);
    l(brown, 22, 28, 26, 28, 29, 29);
    f(d, 41, 32, 47, 28, 51, 28, 52, 30, 48, 30, 43, 34, 41, 34);
    r(brown, 47, 29, 3);
    l(sm, 33, 28, 35, 30);
    r(sm, 41, 29, 1, 2);
    r(shine, 37, 27, 2, 1);
  }
  // Nose and cheek tape are design accents for the taped half.
  if (!noseFront(b, a, col)) {
    f(sm, 38, 37, 40, 41, 43, 43, 42, 45, 39, 46, 36, 43);
    l(ss, 43, 43, 40, 45, 38, 45);
    r(shine, 39, 41, 2);
  }
  if (a.noseTape) {
    g(tape[2], tape[1], 33, 41, 37, 39, 40, 39, 42, 41, 41, 42, 38, 41, 35, 43, 33, 43);
    r(tape[4], 37, 40, 3);
    r(tape[3], 34, 42, 2);
    r(tape[0], 35, 41);
  }
  if (a.cheekTape) {
    g(tape[2], tape[0], 15, 46, 21, 42, 23, 42, 25, 45, 18, 50, 16, 49);
    l(tape[4], 17, 46, 21, 43, 23, 43);
    l(tape[3], 19, 47, 23, 44);
    r(tape[1], 18, 48);
    r(tape[0], 22, 45);
    g(tape[3], tape[1], 3, 37, 6, 33, 9, 33, 11, 35, 9, 36, 5, 40, 4, 39);
    r(tape[4], 6, 35, 2);
    r(tape[2], 5, 37, 2);
  } else if (!a.beard) {
    l(bruise, 21, 44, 19, 45);
    l(bruise, 24, 44, 22, 45);
    r(sm, 47, 44, 2);
  }
  // Keep the four expressions legible after reduction to a squad row.
  if (mouth === 'closed') {
    l(0x421e2a, 28, 51, 31, 49, 41, 49, 44, 51);
    l(0x421e2a, 29, 51, 32, 50, 40, 50, 43, 51);
    l(lip, 32, 51, 40, 51);
    l(shine, 33, 53, 39, 53);
  } else if (mouth === 'smirk') {
    g(lip, 0x421e2a, 27, 50, 35, 50, 41, 49, 46, 46, 44, 51, 39, 54, 33, 54, 29, 52);
    f(chalk, 32, 51, 37, 51, 43, 49, 41, 51, 37, 52);
    l(ss, 46, 46, 48, 48);
    l(shine, 34, 56, 39, 55);
  } else if (mouth === 'parted') {
    g(lip, 0x421e2a, 30, 50, 33, 47, 40, 47, 43, 50, 41, 54, 38, 55, 33, 54);
    l(chalk, 33, 49, 35, 48, 39, 48, 41, 49);
    l(0x421e2a, 32, 51, 41, 51);
    l(0xe26466, 34, 53, 39, 53);
    l(shine, 34, 56, 38, 56);
  } else if (brace && (!a.beard || !a.reference)) {
    // Set the jaw and pull the corners down on impact.
    g(lip, 0x421e2a, 28, 51, 31, 48, 41, 48, 45, 51, 44, 53, 40, 52, 34, 52, 29, 53);
    f(chalk, 30, 51, 33, 49, 41, 49, 43, 51, 38, 50, 34, 51);
    l(ss, 32, 54, 39, 54);
  } else if (!a.beard || mouth === 'smile') {
    g(lip, 0x421e2a, 26, 47, 31, 48, 39, 48, 45, 47, 44, 51, 41, 54, 33, 55, 29, 53, 27, 49);
    f(0xfffcf4, 28, 48, 34, 49, 40, 49, 44, 48, 42, 50, 34, 50, 30, 49);
    l(0xc7bdce, 29, 49, 31, 50, 34, 50);
    f(0xaa3b4d, 30, 52, 33, 52, 40, 53, 38, 54, 33, 54);
    l(0xff7273, 32, 53, 35, 53, 38, 54);
    l(ss, 34, 57, 37, 57);
  } else {
    f(lip, 29, 50, 34, 49, 41, 49, 44, 50, 40, 50, 34, 50, 30, 51);
    l(ss, 34, 53, 38, 53);
    r(shine, 39, 52, 2);
    f(brown, 22, 48, 28, 46, 32, 45, 36, 46, 35, 47, 29, 47, 25, 49);
    f(brown, 37, 46, 42, 45, 46, 46, 49, 49, 43, 47, 38, 47);
    l(light, 29, 46, 32, 46);
  }

  facialHair(b, a, col, false);
  finishFace(b, a, col, false, mouth);
}

function crown(b: PixelBuffer, a: ChibiLook, col: Colour, sway: number, facing: Facing) {
  if (crownCut(b, a, col, sway, facing) || otherHair(b, a, col, sway, facing)) return;
  const { f, g, l, r, oval } = tools(b);
  const { hair: h } = col;
  const [d, brown, base, light, tip] = h;
  const cap = a.head === 'headgear',
    short = a.head === 'curls';
  if (cap) {
    const c = capColours(a) ?? [0x141527, 0x28283f, 0x414763, 0x697898, 0xabbad1];
    g(c[1], ink, 5, 35, 2, 29, 3, 19, 6, 12, 12, 7, 20, 4, 34, 4, 42, 6, 49, 11, 53, 19, 54, 27, 47, 24, 33, 23,
      20, 25, 16, 28, 15, 36, 13, 42, 7, 42);
    g(c[2], c[0], 6, 17, 10, 11, 16, 8, 20, 9, 16, 14, 15, 19, 7, 21);
    const panel = !a.reference && a.capPanel === 'crown';
    const ear = !a.reference && a.capPanel === 'ear';
    const accent = a.reference || a.capAccent === undefined ? undefined : dye(a.capAccent);
    g(panel ? accent?.[1] ?? 0xc4ced8 : c[2], c[0], 18, 17, 20, 10, 24, 6, 35, 5, 39, 10, 41, 16, 30, 17);
    g(c[2], c[0], 42, 16, 41, 10, 39, 7, 46, 10, 50, 14, 51, 18);
    f(c[3], 7, 16, 11, 11, 16, 10, 14, 12, 10, 14);
    f(panel ? accent?.[2] ?? 0xeff6fb : c[3], 20, 14, 23, 8, 30, 6, 34, 7, 26, 9);
    l(panel ? accent?.[4] ?? 0xffffff : c[4], 22, 10, 25, 8, 29, 7);
    l(c[3], 44, 11, 48, 13, 50, 16);
    if (accent) capPattern(b, a, accent, false);
    g(c[2], ink, 4, 24, 18, 18, 37, 16, 48, 17, 53, 20, 54, 26, 48, 24, 33, 23, 19, 25, 14, 29, 5, 32);
    l(c[3], 6, 25, 19, 20, 33, 18, 47, 18, 51, 20);
    l(c[4], 21, 20, 29, 19);
    l(0xf8f4dc, 6, 30, 19, 24, 33, 22, 47, 23, 53, 25);
    l(a.reference ? studyBand[2] : c[1], 7, 28, 20, 23, 34, 21, 48, 22, 53, 24);
    g(c[1], c[0], 5, 27, 11, 24, 16, 26, 16, 38, 13, 45, 7, 45, 3, 41, 2, 33);
    g(ear ? accent?.[2] ?? 0xdbe5ea : c[2], c[0], 7, 29, 11, 28, 14, 30, 14, 38, 11, 43, 7, 43, 5, 40, 5, 33);
    l(ear ? accent?.[4] ?? 0xffffff : c[3], 6, 34, 8, 30, 11, 30);
    r(c[0], 8, 35, 2, 2);
    r(c[0], 11, 37, 2, 2);
    r(c[0], 8, 39, 2, 2);
    g(c[1], ink, 11, 44, 15, 40, 19, 50, 25, 56, 35, 59, 44, 57, 40, 61, 32, 62, 23, 59, 16, 53);
    l(c[3], 15, 46, 19, 52, 24, 56);
    r(c[4], 17, 48, 3, 2);
    // A little hair escapes below the padded rim. Keep the player's own
    // colour visible even when two squad members wear the same cap.
    if (!a.reference && facing !== 'back') {
      const width = facing === 'side' ? 6 : 0;
      g(brown, d, 17, 27, 24 + width, 25, 21 + width, 29, 19 + width, 29, 17, 36);
      l(light, 18, 28, 22 + width, 26);
      f(base, 24 + width, 25, 31 + width, 24, 27 + width, 27);
      l(c[0], 16, 26, 30 + width, 23, 45, 23);
      r(c[4], 32, 11, 2, 2);
    }
  } else if (short && !a.reference) {
    const back = facing === 'back';
    const side = facing === 'side';
    if (back) {
      g(brown, d, 5, 23, 8, 13, 17, 8, 28, 5, 43, 8, 50, 15, 53, 23, 49, 31, 42, 35, 39, 43, 32, 45,
        28, 48, 20, 46, 13, 42, 8, 36, 5, 32);
    } else {
      g(brown, d, 4, 27, 3, 19, 8, 11, 18, 7, 30, 5, 41, 7, 50, 12, 53, 20, 51, 25, 47, 23, 43, 24,
        37, 22, 31, 24, 24, 22, 18, 26, 14, 34, 11, 35, 9, 30);
    }
    const coils = [
      [8, 19, 5], [13, 12, 6], [22, 8, 6], [32, 7, 6], [41, 10, 6], [48, 15, 5],
      [8, 26, 4], [16, 20, 6], [25, 16, 6], [34, 15, 6], [43, 18, 6], [49, 21, 4],
      ...(back
        ? [[10, 31, 4], [15, 36, 5], [19, 28, 6], [27, 25, 6], [36, 25, 6], [44, 26, 5],
          [23, 41, 5], [28, 34, 6], [36, 35, 6], [40, 31, 4], [30, 43, 4]]
        : [[13, 27, 4], [21, 23, 4], [30, 21, 4], [38, 21, 4], [side ? 51 : 47, 22, 4]]),
    ];
    const coil = back ? mix(brown, base, 0.62) : brown;
    for (const [x, y, radius] of coils) {
      oval(d, x, y, radius, radius - 1);
      oval(coil, x, y - 1, radius - 1, radius - 2);
      l(back ? light : base, x - radius + 2, y - 1, x - 1, y - radius + 2, x + 2, y - radius + 2, x + 3, y - 1);
      l(back ? tip : light, x - 1, y - radius + 2, x + 1, y - radius + 2);
      if (radius > 4) r(d, x + 1, y + 1);
    }
  } else if (short) {
    f(d, 4, 31, 3, 19, 8, 11, 20, 6, 37, 6, 48, 11, 52, 18, 51, 27, 48, 23, 42, 21, 32, 22, 24, 21, 17, 24, 14, 34,
      11, 35, 9, 31);
    f(brown, 6, 29, 5, 20, 14, 17, 18, 22, 13, 29, 11, 32);
    for (const [x, y, rad] of [
      [6, 22, 4],
      [7, 16, 4],
      [10, 12, 5],
      [15, 10, 5],
      [21, 8, 5],
      [27, 8, 5],
      [33, 7, 4],
      [38, 9, 5],
      [44, 11, 4],
      [48, 15, 4],
      [49, 19, 3],
      [41, 16, 5],
      [34, 15, 5],
      [28, 14, 6],
      [21, 15, 5],
      [14, 16, 5],
      [10, 20, 4],
      [17, 20, 4],
      [24, 18, 4],
      [32, 18, 4],
      [39, 18, 4],
      [45, 18, 4],
    ]) {
      oval(d, x, y, rad, rad - 1);
      oval(brown, x, y - 1, rad - 1, rad - 2);
      l(base, x - rad + 2, y, x - 1, y - rad + 2, x + 2, y - rad + 2);
      r(light, x - 1, y - rad + 2, 2);
    }
    l(base, 7, 25, 10, 25, 12, 23);
    r(light, 8, 27, 2);
    for (const [x, y] of [
      [12, 24],
      [14, 24],
      [9, 29],
      [11, 28],
      [13, 26],
      [10, 26],
      [7, 23],
      [17, 22],
      [15, 26],
      [12, 30],
    ])
      r(d, x, y);
  } else if (a.head === 'braids') {
    // Swept-back twists and tied ends. The roots are stationary.
    f(d, 5, 32, 3, 23, 8, 12, 19, 8, 35, 7, 46, 13, 51, 21, 49, 24, 43, 21, 33, 20, 22, 25, 13, 35, 11, 34);
    for (const [x, y, v] of [
      [6, 24, 5],
      [9, 18, 0],
      [16, 14, -4],
      [22, 11, -1],
      [29, 10, 2],
      [36, 12, 1],
      [40, 16, 3],
      [25, 17, 1],
      [14, 20, -1],
    ]) {
      const z = y + v + sway;
      g(brown, d, x + 4, y + 4, x - 2, y, x - 7, z - 2, Math.max(2, x - 13), z - 6, Math.max(1, x - 12), z - 2,
        Math.max(2, x - 10), z + 2, x - 1, y + 6);
      l(base, Math.max(3, x - 11), z - 2, x - 5, z + 1, x + 1, y + 4);
      r(light, x - 4, z + 1, 2);
    }
    for (const [x, y] of [
      [47, 20],
      [40, 18],
      [33, 18],
      [25, 21],
      [17, 25],
    ]) {
      g(brown, d, x + 2, y + 3, x - 2, y - 3, x - 12, y - 12, x - 14, y - 12, x - 11, y - 6, x - 4, y + 1);
      f(base, x - 10, y - 9, x - 5, y - 5, x, y + 1, x - 5, y - 3);
      l(light, x - 8, y - 7, x - 6, y - 6);
    }
    if (!a.reference) return;
    g(studyBand[2], d, 6, 25, 17, 21, 31, 17, 41, 16, 49, 18, 51, 23, 40, 21, 31, 22, 18, 26, 9, 31, 5, 30);
    l(chalk, 6, 26, 18, 22, 31, 18, 41, 17, 49, 19);
    l(studyBand[1], 10, 29, 19, 25, 31, 21, 41, 20, 49, 22);
    r(studyBand[4], 37, 18, 3, 2);
  } else if (!a.reference && facing === 'back') {
    g(brown, d, 4, 29, 3, 23, 7, 19, 5, 15, 12, 11, 17, 8, 15, 6, 24, 7, 30, 4, 37, 6, 42, 5, 47, 9, 47, 12,
      52, 14, 54, 21, 51, 25, 48, 30, 44, 29, 39, 25, 31, 26, 24, 28, 19, 31, 14, 29, 8, 33);
    f(base, 7, 24, 11, 18, 21, 13, 17, 13, 25, 9, 32, 7, 41, 8, 47, 12, 50, 17, 46, 16, 48, 22, 43, 19,
      36, 16, 27, 18, 20, 21, 17, 24, 17, 21);
    f(light, 14, 16, 23, 12, 22, 11, 31, 8, 40, 9, 34, 11, 27, 12, 24, 14);
    l(light, 24, 19, 31, 15, 37, 14, 44, 16);
    l(tip, 29, 10, 33, 9, 37, 9);
    l(base, 8, 27, 14, 23, 22, 20);
    l(base, 25, 24, 31, 21, 37, 20, 44, 23);
  } else {
    // Broken outline and stepped locks. The warm streaks point along the sweep.
    if (!a.reference && facing === 'side') {
      const drift = Math.min(3, Math.max(-3, sway));
      g(brown, d, 6, 23, 16, 23, 13, 33, 11, 42, 16 + drift, 47, 12 + drift, 47, 12 + drift, 52,
        8 + drift, 49, 5 + drift, 52, 4 + drift, 47, Math.max(1, 1 + drift), 46, 4, 40, 2, 38, 4, 32);
      f(base, 7, 30, 10, 29, 9, 36, 7, 41, 10 + drift, 47, 6 + drift, 45, 5, 41);
      l(light, 7, 36, 6, 40, 7 + drift, 44);
    }
    const S = a.reference ? sway : 0;
    g(brown, d, 5, 32, 4, 28, 1, 29 + S, 2, 24, 7, 18, 2, 19 + S, 5, 14 + S, 14, 10, 10, 8 + S, 23, 7 + S, 19, 4 + S,
      32, 4 + S, 40, 7, 38, 2 + S, 45, 6 + S, 49, 12, 51, 7 + S, 54, 12, 54, 18, 57, 16 + S, 56, 22, 53, 26, 50, 25,
      48, 22, 41, 22, 39, 20, 35, 19, 30, 21, 24, 27, 25, 23, 21, 25, 17, 25, 14, 31, 13, 36, 11, 35, 10, 32);
    f(d, 4, 29, 10, 24, 17, 21, 13, 25, 20, 21, 25, 21, 29, 19, 24, 24, 17, 26, 14, 32, 13, 35, 10, 31, 7, 31);
    f(base, 4, 24, 9, 18, 17, 14, 9, 15, 15, 11, 25, 9 + S, 22, 6 + S, 31, 5 + S, 40, 9, 46, 14, 43, 8, 48, 12,
      50, 17, 53, 13, 52, 19, 48, 21, 44, 18, 38, 16, 42, 20, 35, 17, 30, 18, 25, 22, 27, 18, 20, 19, 16, 20, 19, 17,
      12, 19);
    f(light, 7, 15 + S, 13, 11, 22, 10, 17, 12, 21, 12, 17, 14);
    f(light, 19, 8 + S, 25, 8 + S, 23, 6 + S, 32, 6 + S, 38, 8, 28, 8, 22, 10);
    f(light, 14, 18, 19, 15, 29, 12, 35, 12, 43, 15, 34, 14, 28, 16, 24, 16, 29, 14, 20, 16);
    f(light, 41, 5 + S, 45, 7 + S, 48, 13, 46, 12);
    l(light, 51, 16, 52, 12, 52, 10 + S);
    l(tip, 26, 6 + S, 32, 6 + S);
    l(tip, 10, 14 + S, 15, 12, 17, 12);
    r(tip, 26, 13, 3);
    r(tip, 32, 12, 3);
    r(tip, 45, 9, 1, 2);
    l(base, 4, 28, 7, 25, 14, 22);
    l(base, 29, 21, 33, 17, 36, 17);
    l(d, 26, 24, 32, 19, 35, 19);
    l(d, 44, 19, 47, 20, 50, 19);
    l(light, 4, 23, 10, 19, 13, 19);
    r(light, 21, 17, 2);
    r(base, 53, 21, 2);
    for (const [x, y] of [
      [7, 29],
      [9, 28],
      [11, 26],
      [14, 26],
      [12, 28],
      [10, 30],
      [8, 27],
      [12, 31],
    ])
      r(base, x, y);
  }
}
