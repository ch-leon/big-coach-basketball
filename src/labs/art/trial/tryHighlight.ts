import type Phaser from 'phaser';
import { TRY_LANDING } from './tryDive';

const SCORCH = 0x502a28;
const RED = 0xc93624;
const ORANGE = 0xff691d;
const GOLD = 0xffbb36;
const WHITE = 0xfff4b0;

// Each row runs from its farthest point back toward the scorer. Staggered
// tips give the flame three tongues without a translucent halo over the turf.
const flameRows = [
  [39, 27, 15], [44, 33, 22], [36, 30, 19],
  [55, 41, 29], [62, 52, 42], [56, 47, 37],
  [43, 36, 28], [53, 39, 25], [57, 44, 31],
  [38, 28, 16], [30, 19, 10],
] as const;

/** Sample the same fire and sparks for the same playback frame, including seeks. */
export function tryHighlight(
  g: Phaser.GameObjects.Graphics, x: number, y: number, dir: number, age: number, lift: number,
): void {
  if (age <= 2 || age >= 19) return;

  // Offsets increase behind the scorer. Mirror around the same pixel in both directions.
  const origin = Math.round(x);
  const ground = Math.round(y);
  const bar = (from: number, to: number, row: number, colour: number, alpha = 1, height = 1) => {
    const far = Math.round(from);
    const near = Math.round(to);
    if (far <= near) return;
    const left = dir > 0 ? origin - far + 1 : origin + near;
    g.fillStyle(colour, alpha).fillRect(left, ground + Math.round(row), far - near, height);
  };

  if (age < TRY_LANDING) {
    const launch = age - 2;
    const stretch = Math.min(1, .24 + launch * .34);
    const alpha = Math.min(1, launch * 1.4);
    const root = 13;
    const centre = -lift - 7;
    const flicker = Math.floor(age * 2);
    flameRows.forEach(([edge, orange, gold], i) => {
      const pulse = (flicker * 3 + i * 7) % 5 - 2;
      const row = centre + i - 5;
      const tip = root + (edge + pulse) * stretch;
      const middle = root + (orange + pulse) * stretch;
      const hot = root + gold * stretch;
      bar(tip, root, row, SCORCH, alpha);
      bar(tip - 3, root, row, RED, alpha);
      bar(middle, root, row, ORANGE, alpha);
      bar(hot, root, row, GOLD, alpha);
      if (i >= 3 && i <= 7) bar(hot * .66 + root * .34, root, row, WHITE, alpha);
    });

    for (let i = 0; i < 9; i++) {
      const drift = ((launch + i * .73) % 3.5) / 3.5;
      const tail = root + (27 + drift * 37 + i % 3 * 4) * stretch;
      const row = centre + (i % 2 ? 1 : -1) * (6 + (i * 7 % 6) * drift);
      bar(tail, tail - 1 - (i % 3), row, i % 3 ? GOLD : ORANGE, alpha * (1 - drift * .78));
    }
    return;
  }

  const slide = age - TRY_LANDING;
  const fade = 1 - slide / (19 - TRY_LANDING);
  const length = 20 + Math.min(5, slide) * 7;
  // Broken parallel marks read as scored turf. The bright leading edge cools
  // while the red fragments at the back hang on a little longer.
  bar(length + 6, 4, 1, SCORCH, fade * .8, 2);
  bar(length, 10, -3, SCORCH, fade * .65);
  for (let i = 0; i < 6; i++) {
    const tail = 6 + length * (i + 1) / 6;
    const row = i % 2 ? -2 : 2;
    const heat = fade * (1 - i / 9);
    bar(tail, tail - 6 - i % 3, row, RED, heat);
    bar(tail - 1, tail - 4, row - 1, slide < 5 ? GOLD : ORANGE, heat);
  }

  if (slide < 2) {
    const flash = 1 - slide / 2;
    const spread = slide * 4;
    bar(23 + spread, -3, 0, RED, flash, 3);
    bar(19 + spread, -1, 1, ORANGE, flash);
    bar(15 + spread, 3, 1, WHITE, flash);
    bar(28 + spread, 19 + spread, -4, GOLD, flash);
    bar(18 + spread, 7 + spread, 4, GOLD, flash);
  }

  for (let i = 0; i < 14; i++) {
    const t = (slide - i % 4 * .6) / (6 + i % 5);
    if (t < 0 || t >= 1) continue;
    const tail = 7 + i * 5 % 20 + (18 + i * 9 % 24) * t;
    const row = (i % 4 - 1) - (9 + i * 7 % 14) * 4 * t * (1 - t);
    const width = t < .3 ? 2 + i % 3 : 1;
    const colour = t < .27 ? WHITE : t < .62 ? GOLD : RED;
    bar(tail, tail - width, row, colour, (1 - t) * fade);
  }
}
