import { describe, expect, it } from 'vitest';
import { appearanceFor, HEAD_OPTIONS, HEIGHT, PAINT_H, MOVEMENT_POSES, prototypeUpperAt, type Movement } from '../../../src/art/prototype/player';
import { drawHead } from '../../../src/art/prototype/head';
import { buildKit, OUTLINE } from '../../../src/art/match/kit';
import { drawLivePlayer } from '../../../src/art/match/livePlayer';
import { opaqueBounds } from '../../../src/art/match/players';

const kit = buildKit(0xe6b632, 0x21394a, 'sleeves');
const movements = Object.keys(MOVEMENT_POSES) as Movement[];
const base = appearanceFor('p-art-4');

describe('movement pose artwork (#698)', () => {
  it('keeps every planted and transfer pose grounded inside the frame across builds, heads and fatigue', () => {
    for (const build of ['lean', 'athletic', 'stocky'] as const) for (const head of HEAD_OPTIONS) {
      for (const facing of ['front', 'back', 'side'] as const) for (const movement of movements) for (const gait of [0, 1, 3, 4]) {
        for (const tired of [0, 2]) {
          const look = { ...base, build, head, stature: head === 'curls' ? 2 : -2 };
          const pixels = drawLivePlayer(look, kit, 'run', gait, facing, false, gait, tired, 0, movement);
          const bounds = opaqueBounds(pixels)!;
          expect(bounds.x0).toBeGreaterThan(0); expect(bounds.y0).toBeGreaterThan(0);
          expect(bounds.x1).toBeLessThan(pixels.w - 1); expect(bounds.y1).toBe(38);
        }
      }
    }
  });
  it('distinguishes starting, braking, left/right cuts and defensive footwork silhouettes', () => {
    for (const build of ['lean', 'athletic', 'stocky'] as const) {
      const images = movements.map(movement => drawLivePlayer({ ...base, build }, kit, 'run', 0, 'side', false, 0, 0, 0, movement));
      expect(new Set(images.map(p => Array.from(p.data).join())).size).toBe(movements.length);
      // A planted cut begins with the head facing into it and the shoulders still turning.
      const a = drawLivePlayer({ ...base, build }, kit, 'run', 0, 'front', false, 0, 0, 0, 'cutForward');
      const b = drawLivePlayer({ ...base, build }, kit, 'run', 3, 'front', false, 3, 0, 0, 'cutForward');
      expect(a.data).not.toEqual(b.data);
    }
  });
  it('keeps the beaten defender on his boots from the empty reach into his standing pose', () => {
    for (const build of ['lean', 'athletic', 'stocky'] as const) for (const facing of ['front', 'back', 'side'] as const) for (const stature of [-2, 2]) {
      const look = { ...base, build, stature, tape: true };
      const [reach, gather, stand] = [0, 2, 4].map(frame => drawLivePlayer(look, kit, 'wrongFoot', frame, facing, false));
      for (const pixels of [reach!, gather!, stand!]) {
        const bounds = opaqueBounds(pixels)!;
        expect(bounds.x0).toBeGreaterThan(0);
        expect(bounds.x1).toBeLessThan(pixels.w - 1);
        expect(bounds.y1).toBe(38);
      }
      expect(opaqueBounds(reach!)!.x1).toBeGreaterThan(opaqueBounds(gather!)!.x1);
      expect(stand!.data).toEqual(drawLivePlayer(look, kit, 'idle', 0, facing, false).data);
    }
  });
  it('carries a continuous movement pose through the last catch, pass and aerial landing beats', () => {
    for (const build of ['lean', 'athletic', 'stocky'] as const) for (const movement of movements) for (const gait of [0, 3]) for (const facing of ['front', 'back', 'side'] as const) {
      const look = { ...base, build };
      const carry = drawLivePlayer(look, kit, 'carry', 0, facing, true, gait, 0, 0, movement);
      for (const action of ['catch', 'airCatch'] as const) expect(drawLivePlayer(look, kit, action, 5, facing, true, gait, 0, 0, movement).data).toEqual(carry.data);
      expect(drawLivePlayer(look, kit, 'pass', 5, facing, false, gait, 0, 0, movement).data)
        .toEqual(drawLivePlayer(look, kit, 'run', 0, facing, false, gait, 0, 0, movement).data);
    }
  }, 120_000);
  it('keeps the gaze on the moving shoulders and preserves every pixel below the chin', () => {
    for (const movement of movements) for (const gait of [0, 1, 3, 4]) for (const facing of ['front', 'back', 'side'] as const) for (const tired of [0, 2]) {
      const { headY } = prototypeUpperAt(base.build, 'run', gait, gait, tired, movement);
      const collar = headY + HEIGHT - PAINT_H - base.stature + 17;
      const straight = drawLivePlayer(base, kit, 'run', gait, facing, false, gait, tired, 0, movement);
      const up = drawLivePlayer(base, kit, 'run', gait, facing, false, gait, tired, 2, movement);
      expect(up.data).not.toEqual(straight.data);
      expect(up.data.subarray(collar * up.w * 4)).toEqual(straight.data.subarray(collar * up.w * 4));
      const bounds = opaqueBounds(up)!;
      expect(bounds.x0).toBeGreaterThan(0); expect(bounds.x1).toBeLessThan(up.w - 1);
    }
  });
  it('raises the eye line without rolling the crown, displacing the jaw, or losing the hair swing', () => {
    for (const head of HEAD_OPTIONS) for (const facing of ['front', 'side', 'back'] as const) {
      const look = { ...base, head };
      const neutral = drawHead(look, kit, facing, 1);
      const glance = drawHead(look, kit, facing, 1, 1);
      const high = drawHead(look, kit, facing, 1, 2);
      expect(glance.data).not.toEqual(neutral.data);
      expect(high.data).not.toEqual(glance.data);
      expect(high.data.subarray(0, 7 * high.w * 4)).toEqual(neutral.data.subarray(0, 7 * high.w * 4));
      for (let x = 0; x < high.w; x++) {
        expect(high.get(x, 16).alpha).toBe(neutral.get(x, 16).alpha);
      }
      if (facing === 'back') {
        expect(Array.from({ length: high.h }, (_, y) => high.get(6, y).color)).not.toContain(0xfff4dc);
      } else {
        const eyeX = facing === 'front' ? 6 : 12;
        const eyeY = ['headband', 'headgear', 'curls'].includes(head) ? 8 : 7;
        expect(high.get(eyeX, eyeY).color).toBe(OUTLINE);
        expect(high.get(eyeX, eyeY + (facing === 'front' ? 2 : 1)).color).toBe(0xfff4dc);
      }
      if (['mullet', 'ponytail', 'braids', 'headband'].includes(head)) {
        expect(high.data).not.toEqual(drawHead(look, kit, facing, -1, 2).data);
      }
    }
  });
  it('does not apply movement to shared ruck, contact and moment artwork', () => {
    for (const movement of movements) for (const action of ['ready', 'dummyHalf', 'ptb', 'kick', 'down', 'tackle', 'tackled', 'dive', 'celebrate'] as const) {
      expect(drawLivePlayer(base, kit, action, 2, 'front', false, 0, 0, 0, movement).data)
        .toEqual(drawLivePlayer(base, kit, action, 2, 'front', false, 0).data);
    }
  });
});
