import { describe, expect, it } from 'vitest';
import { drawText } from '../../../src/art/match/font';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { reflected } from '../../../src/labs/art/chibi/carry';
import { finishPicture } from '../../../src/labs/art/trial/finish';
import { drawFrame, frameKey, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';

const reactions = ['fistPump', 'celebrate', 'point', 'kneeSlide'] as const;
const scorer: PlayerSnap = { who: 'A', side: 'home', slot: 8, x: 60, y: 15, pose: 'dive', headX: 1, speed: 0, tryTick: 400 };
const snap: Snapshot = { tick: 400, label: 'Try', events: [], phase: { kind: 'try', since: 400 },
  players: [scorer], ball: { holder: { side: 'home', slot: 8 }, x: 60, y: 15, lift: 0 } };

const kit = buildKit(0x19304d, 0xef3146, 'v');
const look = { ...appearanceFor('A', 'lock'), stature: 2, tape: true };
const bare = uniform('home', 'A', kit, look);
const numbered = uniform('home', 'A', kit, { ...look, number: 16 });

function score(action: typeof reactions[number], tick: number, facing: PitchPicture['facing'] = 'front', left = false) {
  const frame = Math.floor(tick / 3);
  const picture: PitchPicture = { action, who: 'A', possession: true, frame: action === 'kneeSlide' ? Math.min(5, frame) : frame % 6,
    lift: action === 'celebrate' ? [0, 1, 3, 4, 2, 0][frame % 6]! : 0, left, facing };
  return finishPicture(picture, scorer, { ...snap, tick: 420 + tick }, left ? -1 : 1);
}

function pose(action: typeof reactions[number], tick: number) {
  return matchPose(look, score(action, tick), 0);
}

describe('the awarded scorer’s celebrations', () => {
  it('punches twice, hops with an open palm, points outwards, or slides and stands', () => {
    const rise = pose('fistPump', 0);
    const first = pose('fistPump', 6), recoil = pose('fistPump', 9), second = pose('fistPump', 12);
    expect(first.free.wrist[1]).toBeLessThan(first.free.shoulder[1] - 38);
    expect(recoil.free.wrist[1]).toBeGreaterThan(first.free.wrist[1] + 35);
    expect(second.free.wrist[1]).toBeLessThan(recoil.free.wrist[1] - 30);
    expect(first.near.ankle).toEqual(rise.near.ankle);

    const hop = pose('celebrate', 9), land = pose('celebrate', 13);
    expect(hop.farHand).toBe('palm');
    expect(hop.near.ankle[1]).toBeLessThan(rise.near.ankle[1] - 18);
    expect(hop.far.ankle[1]).toBeLessThan(rise.far.ankle[1] - 10);
    expect(land.near.ankle).toEqual(rise.near.ankle);
    expect(land.hip[1]).toBeGreaterThan(rise.hip[1]);

    const point = pose('point', 11);
    expect(point.farHand).toBe('point');
    expect(point.free.wrist[0]).toBeGreaterThan(point.free.shoulder[0] + 36);
    expect(Math.abs(point.free.wrist[1] - point.free.shoulder[1])).toBeLessThan(10);
    expect(point.near.ankle).toEqual(rise.near.ankle);

    const drop = pose('kneeSlide', 8), glide = pose('kneeSlide', 15);
    expect(glide.hip[0]).toBeGreaterThan(drop.hip[0] + 8);
    expect(glide.near.knee[0]).toBeGreaterThan(drop.near.knee[0] + 5);
    expect(glide.near.knee[1]).toEqual(drop.near.knee[1]);
    expect(glide.near.knee[1]).toBeGreaterThan(glide.near.ankle[1]);
    expect(pose('kneeSlide', 24).hip[1]).toBeLessThan(glide.hip[1]);
  });

  it('animates between shared frames, keeps the oval in the tuck, and finishes upright', () => {
    for (const action of reactions) {
      const first = score(action, 0);
      const second = score(action, 1);
      expect(second.frame).toBe(first.frame);
      expect(frameKey(bare, first, 0, 88)).not.toBe(frameKey(bare, second, 0, 88));
      expect(pose(action, 0)).not.toEqual(pose(action, 1));
      const entry = pose(action, 0);
      for (let tick = 1; tick < 30; tick++) {
        const p = score(action, tick);
        const q = pose(action, tick);
        expect(p.action).toBe(action);
        expect(p.possession).toBe(true);
        expect(p.lift).toBe(0);
        expect(q.carry.wrist[0] - q.centre[0]).toBeCloseTo(entry.carry.wrist[0] - entry.centre[0]);
        expect(q.carry.wrist[1] - q.centre[1]).toBeCloseTo(entry.carry.wrist[1] - entry.centre[1]);
      }
      expect(pose(action, 29)).toEqual(entry);
      expect(score(action, 40).scoreAge).toBe(score(action, 29).scoreAge);
      const next: PitchPicture = { ...first, action: 'idle', possession: false };
      expect(finishPicture(next, scorer, { ...snap, tick: 450, phase: { kind: 'conversion', since: 450 } })).toBe(next);
    }
  });

  it.each([44, 88] as const)('fits the %i-pixel tile and keeps the back digits upright after reflection', size => {
    const step = size / 44;
    const glyph: string[] = [];
    drawText('16', (x, y) => {
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) glyph.push(`${step * x + dx},${step * y + dy}`);
      }
    });

    for (const left of [false, true]) {
      for (const action of reactions) {
        for (let tick = 0; tick < 30; tick++) {
          for (const facing of ['front', 'back', 'side'] as const) {
            const p = score(action, tick, facing, left);
            const paint = (person: typeof bare) => {
              const sprite = drawFrame(person, p, 0, size);
              return left ? reflected(sprite) : sprite;
            };
            const pixels = paint(numbered);
            const label = `${action}, tick ${tick}, ${facing}, left=${left}`;
            const edge: number[] = [];
            for (let x = 0; x < pixels.w; x++) edge.push(pixels.get(x, 0).alpha, pixels.get(x, pixels.h - 1).alpha);
            for (let y = 0; y < pixels.h; y++) edge.push(pixels.get(0, y).alpha, pixels.get(pixels.w - 1, y).alpha);
            expect(edge.findIndex(alpha => alpha > 0), label).toBe(-1);
            if (facing !== 'back') continue;
            const unprinted = paint(bare);
            const strokes: [number, number][] = [];
            for (let y = 0; y < pixels.h; y++) {
              for (let x = 0; x < pixels.w; x++) {
                const colour = pixels.get(x, y);
                if (colour.alpha && colour.color === 0xfff9df && colour.color !== unprinted.get(x, y).color) {
                  strokes.push([x, y]);
                }
              }
            }
            const x0 = Math.min(...strokes.map(([x]) => x));
            const y0 = Math.min(...strokes.map(([, y]) => y));
            expect(strokes.map(([x, y]) => `${x - x0},${y - y0}`).sort(), label).toEqual(glyph.sort());
          }
        }
      }
    }
  });
});
