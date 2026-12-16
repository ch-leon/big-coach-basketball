import { describe, expect, it } from 'vitest';
import { buildKit, KIT_PATTERNS, kitFromColors, type Kit } from '../../../src/art/match/kit';
import { deltaE, resolveKits, toLab } from '../../../src/art/match/kitClash';
import { drawText } from '../../../src/art/match/font';
import { appearanceFor } from '../../../src/art/prototype/player';
import type { PixelBuffer } from '../../../src/art/pixel';
import { reflected } from '../../../src/labs/art/chibi/carry';
import { fixtureKits } from '../../../src/labs/art/chibi/fixtureKits';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import type { PitchPicture } from '../../../src/labs/art/trial/pose';

const who = 'kit-pixel-check';
const look = appearanceFor(who, 'prop');
const idle: PitchPicture = { who, action: 'idle', frame: 0, facing: 'front', left: false, possession: false };

function paint(kit: Kit, picture: PitchPicture, number?: number) {
  const frame = drawFrame(uniform('home', who, kit, number === undefined ? look : { ...look, number }), picture, 0, 88);
  return picture.left ? reflected(frame) : frame;
}

function colour(data: Uint8ClampedArray, i: number) {
  return (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
}

function* changedPixels(a: PixelBuffer, b: PixelBuffer) {
  for (let i = 0; i < a.data.length; i += 4) {
    if (!a.data[i + 3] || !b.data[i + 3]) continue;
    const first = colour(a.data, i);
    const second = colour(b.data, i);
    if (first === second) continue;
    yield { i, first, second };
  }
}

function distinctShare(a: PixelBuffer, b: PixelBuffer, distance: (a: number, b: number) => number, minimum: number) {
  // Both players have the same look and pose. Their changed pixels isolate kit
  // art. Compare colour distributions so swapping gold and dark areas alone
  // does not score as a new colour.
  const changed = [...changedPixels(a, b)];
  const side = (sprite: PixelBuffer, wearer: number[], opponent: number[]) => {
    const colours = [...new Set(opponent)];
    const distinct = new Set([...new Set(wearer)].filter(c => colours.every(d => distance(c, d) >= minimum)));
    const total = sprite.data.reduce((count, alpha, i) => count + Number(i % 4 === 3 && alpha > 0), 0);
    return wearer.filter(c => distinct.has(c)).length / total;
  };
  const from = changed.map(p => p.first);
  const to = changed.map(p => p.second);
  return Math.max(side(a, from, to), side(b, to, from));
}

describe('88px on-pitch kits (#1402)', () => {
  it('paints the resolved strip with a substantial colour cue on both flanks', () => {
    const gold = { clubId: 'player', colors: ['#f4d03f', '#1a1a2e'] } as const;
    const drovers = { clubId: 'rival-drovers', colors: ['#3e2723', '#ffb300'] } as const;
    const fixtures = [...fixtureKits(), {
      label: 'Darwin at home',
      choice: resolveKits(drovers, gold),
      before: kitFromColors(gold.colors, gold.clubId),
    }];
    for (const fixture of fixtures) {
      for (const left of [false, true]) {
        const picture: PitchPicture = { ...idle, facing: 'side', action: 'run', strideFrame: 2, left };
        const home = paint(fixture.choice.home, picture);
        const away = paint(fixture.choice.away, picture);
        const contrast = distinctShare(home, away, deltaE, 20);
        const label = `${fixture.label}, left=${left}`;
        expect(contrast, label).toBeGreaterThan(.075);
        if (fixture.choice.awayStrip !== 'home') {
          const before = paint(fixture.before, picture);
          expect(contrast - distinctShare(home, before, deltaE, 20), label).toBeGreaterThan(.04);
        }
        if (fixture.label === 'Near match') {
          const lightnessDistance = (a: number, b: number) => Math.abs(toLab(a)[0] - toLab(b)[0]);
          expect(distinctShare(home, away, lightnessDistance, 15), label).toBeGreaterThan(.05);
        }
      }
    }
  });

  it('shows the club patterns with the same palette in either direction', () => {
    for (const left of [false, true]) {
      const picture = { ...idle, left };
      const plain = paint(buildKit(0x263f73, 0xffbb40, 'plain'), picture);
      const masks = new Set<string>();
      for (const pattern of KIT_PATTERNS.filter(value => value !== 'plain')) {
        const patterned = paint(buildKit(0x263f73, 0xffbb40, pattern), picture);
        const visible = [...changedPixels(plain, patterned)].filter(({ first, second }) => deltaE(first, second) >= 20);
        expect(visible.length, pattern).toBeGreaterThan(32);
        masks.add(visible.map(({ i }) => i).join(','));
      }
      expect(masks.size).toBe(KIT_PATTERNS.length - 1);
    }
  });

  it('prints legible rear numbers after the player is mirrored in either direction', () => {
    const lightness = (c: number) => toLab(c)[0];
    for (const shirt of [0x263f73, 0xf4f1ea]) {
      const kit = buildKit(shirt, 0xffbb40, 'hoops');
      for (const left of [false, true]) {
        const picture = { ...idle, facing: 'back', left } as const;
        const bare = paint(kit, picture);
        for (const number of [6, 10]) {
          const printed = paint(kit, picture, number);
          const strokes: [number, number][] = [];
          const lightInk = lightness(shirt) < 50;
          const keyline: number[] = [];
          const letters: number[] = [];
          for (const { i, second } of changedPixels(bare, printed)) {
            const tone = lightness(second);
            if ((tone > 50) === lightInk) {
              strokes.push([(i / 4) % bare.w, Math.floor(i / 4 / bare.w)]);
              letters.push(tone);
            } else {
              keyline.push(tone);
            }
          }
          const [light, dark] = lightInk ? [letters, keyline] : [keyline, letters];
          // The opposite-polarity keyline keeps the ink readable over the hoops.
          expect(keyline.length).toBeGreaterThan(0);
          expect(Math.min(...light) - Math.max(...dark)).toBeGreaterThan(70);
          const expected: string[] = [];
          drawText(String(number), (x, y) => {
            for (let dy = 0; dy < 2; dy++) {
              for (let dx = 0; dx < 2; dx++) expected.push(`${x * 2 + dx},${y * 2 + dy}`);
            }
          });
          const leftEdge = Math.min(...strokes.map(([x]) => x));
          const topEdge = Math.min(...strokes.map(([, y]) => y));
          expect(strokes.map(([x, y]) => `${x - leftEdge},${y - topEdge}`).sort(),
            `shirt #${shirt.toString(16)}, left=${left}, number=${number}`).toEqual(expected.sort());
        }
      }
    }
  });
});
