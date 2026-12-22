import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CENTRE, FOOT, WIDTH } from '../../../src/art/prototype/player';
import { referenceLook } from '../../../src/labs/art/chibi/identity';
import { palette, type PixelBuffer } from '../../../src/labs/art/chibi/ink';
import { carryStride, STRIDE_FRAMES } from '../../../src/labs/art/chibi/stride';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import { movement } from '../../../src/labs/art/trial/plant';
import { matchPose, substep, type PitchPicture } from '../../../src/labs/art/trial/pose';
import { toFieldPt } from '../../../src/match/core/field';
import type { PlayerSnap } from '../../../src/match/core/snapshot';
import { STRIDE_METRES, strideFor } from '../../../src/match/view/playerPicture';
import { screenPlayerFacing } from '../../../src/match/view/screenFacing';
import { fieldToWorldPoint } from '../../../src/scenes/matchField';
import { expectSameTurf } from './turf';

const look = referenceLook('demo-978', 'prop');
const kit = buildKit(0x263f73, 0xe43146, 'v');
const player = uniform('home', 'runner', kit, look);
const rear: PitchPicture = {
  who: 'runner', action: 'carry', frame: 0, strideFrame: -1, facing: 'back', left: false, possession: true,
};
const beats = Array.from({ length: STRIDE_FRAMES }, (_, beat) => beat);

function lowerRows(sprite: PixelBuffer, aboveTurf: number) {
  const row = (FOOT - aboveTurf) * sprite.w / WIDTH;
  return sprite.data.subarray(row * sprite.w * 4);
}

describe('rear running stride', () => {
  it('hides the tucked ball behind the torso and shows it again on the turn', () => {
    // Panel colours unique to the oval in this strip.
    const panels = new Set([0xfff9e7, 0xdadcd4, 0x879592, 0x309960, 0x187357, 0x80ce6b]);
    function visible(sprite: PixelBuffer) {
      let count = 0;
      for (let y = 0; y < sprite.h; y++) for (let x = 0; x < sprite.w; x++) {
        if (panels.has(sprite.get(x, y).color)) count++;
      }
      return count;
    }
    for (const build of ['lean', 'athletic', 'stocky'] as const) {
      const runner = uniform('home', rear.who, kit, { ...look, build, reference: false, number: 12 });
      for (const beat of [-1, ...beats]) for (const size of [44, 88] as const) {
        const picture = { ...rear, strideFrame: Math.floor(beat / 2) };
        const half = beat < 0 ? 0 : beat % 2;
        const q = matchPose(runner.look, picture, half);
        expect(q.carry.wrist[0]).toBeGreaterThan(q.carry.elbow[0]);
        for (const facing of ['front', 'side', 'back'] as const) {
          const count = visible(drawFrame(runner, { ...picture, facing }, half, size));
          expect(count > 0, `${build} ${facing} at ${size}px, beat ${beat}`).toBe(facing !== 'back');
        }
      }
    }
  });

  it('shows the carrying elbow as the free hand drives up, then hides it on the other step', () => {
    const skin = new Set(palette(look, kit).skin);
    for (const size of [44, 88] as const) {
      function elbowPixels(strideFrame: number) {
        const sprite = drawFrame(player, { ...rear, strideFrame }, 0, size);
        const scale = size / WIDTH;
        let visible = 0;
        // Below the sleeve and above the shorts on the carrying side.
        for (let y = 20 * scale; y < 24 * scale; y++) for (let x = 0; x < CENTRE * scale; x++) {
          if (skin.has(sprite.get(x, y).color)) visible++;
        }
        return visible;
      }
      expect(elbowPixels(0)).toBeGreaterThan(elbowPixels(1));
      expect(elbowPixels(3)).toBe(0);
      expect(elbowPixels(-1)).toBe(0);
    }
    const sprint = matchPose(look, { ...rear, strideFrame: 0 }, 0);
    const jog = matchPose(look, { ...rear, strideFrame: 6 }, 0);
    const tired = matchPose(look, { ...rear, strideFrame: 0, tired: 2 }, 0);
    for (const slower of [jog, tired]) {
      expect(slower.backswing).toBeLessThan(sprint.backswing!);
      expect(slower.carry.wrist).toEqual(sprint.carry.wrist);
      expect(slower.centre).toEqual(sprint.centre);
    }
  });

  it('changes the recovering leg geometry and the boot silhouette from the front view', () => {
    for (const beat of beats) {
      const recovering = beat < STRIDE_FRAMES / 2 ? 'far' : 'near';
      const back = carryStride(look, 'back', beat)[recovering];
      const front = carryStride(look, 'front', beat)[recovering];
      expect([back.knee, back.ankle], `beat ${beat}`).not.toEqual([front.knee, front.ankle]);
    }

    for (const size of [44, 88] as const) for (const left of [false, true]) for (const possession of [true, false]) {
      const changed = beats.filter(beat => {
        const picture: PitchPicture = {
          ...rear, left, possession, action: possession ? 'carry' : 'run', strideFrame: Math.floor(beat / 2),
        };
        const back = lowerRows(drawFrame(player, picture, beat % 2, size), 8);
        const front = lowerRows(drawFrame(player, { ...picture, facing: 'front' }, beat % 2, size), 8);
        return back.some((value, i) => i % 4 === 3 && Boolean(value) !== Boolean(front[i]));
      });
      expect(changed.some(beat => beat < STRIDE_FRAMES / 2)).toBe(true);
      expect(changed.some(beat => beat >= STRIDE_FRAMES / 2)).toBe(true);
    }
  });

  it('keeps both rear boots grounded while the player stands and breathes', () => {
    for (const left of [false, true]) {
      const stand = { ...rear, left };
      const breathe = { ...stand, breathe: true } as const;
      const still = matchPose(look, stand, 0);
      const inhaling = matchPose(look, breathe, 0);
      expect(inhaling.neck).not.toEqual(still.neck);
      for (const side of ['near', 'far'] as const) {
        expect(inhaling[side].ankle).toEqual(still[side].ankle);
        expect(still[side].angle).toBe(0);
      }
      const boots = lowerRows(drawFrame(player, stand, 0, 88), 4);
      const breathing = lowerRows(drawFrame(player, breathe, 0, 88), 4);
      const fronts = lowerRows(drawFrame(player, { ...stand, facing: 'front' }, 0, 88), 4);
      expect(boots.some((value, i) => i % 4 === 3 && value !== 0)).toBe(true);
      expect(boots.every((value, i) => value === breathing[i])).toBe(true);
      expect(boots.some((value, i) => value !== fronts[i])).toBe(true);
    }
  });

  it('alternates planted rear boots without turf drift and recreates every beat on seek', () => {
    const base: PlayerSnap = {
      side: 'home', slot: 0, who: rear.who, pose: 'carry', headX: -1, headY: 0,
      x: 48, y: 32, speed: 7, odometer: 0,
    };
    const recorded = beats.map(beat => {
      const odometer = (beat + .5) * STRIDE_METRES / STRIDE_FRAMES;
      return { ...base, x: base.x - odometer, odometer };
    });

    for (const dir of [1, -1]) {
      function project(fx: number, fy: number) {
        const { x, y } = fieldToWorldPoint(fx, fy, 431);
        return { x: 431 + (x - 431) * dir, y };
      }
      function sample(beat: number) {
        const snap = recorded[beat]!;
        const previous = recorded[beat - 1] ?? base;
        const strideFrame = strideFor(snap, previous, 100 + beat);
        const picture = { ...rear, ...screenPlayerFacing(snap, previous, dir), strideFrame, frame: strideFrame % 6 };
        const { fx, fy } = toFieldPt(snap);
        const at = project(fx, fy);
        const ground = { x: Math.round(at.x), y: Math.round(at.y) };
        const pose = movement(picture, snap, 100 + beat, ground, project);
        const half = substep(snap, picture);
        return { picture, pose, half, ground };
      }

      const marks: number[][] = [];
      const frames = beats.map(beat => {
        const { picture, pose, half, ground } = sample(beat);
        expect(pose.facing).toBe('back');
        expect(pose.left).toBe(dir === 1);
        expect(2 * pose.strideFrame! + half).toBe(beat);
        const support = beat < STRIDE_FRAMES / 2 ? 'near' : 'far';
        const recovering = support === 'near' ? 'far' : 'near';
        // A sprint has three contact beats and three flight beats per half-cycle.
        expect(Boolean(pose.sole)).toBe(beat % (STRIDE_FRAMES / 2) < 3);
        if (pose.sole) {
          const planted = matchPose(look, pose, half);
          const free = matchPose(look, picture, half);
          const [x, y] = planted[support].ankle;
          expect(planted[support].angle).toBe(0);
          expect(planted[recovering].ankle).toEqual(free[recovering].ankle);
          marks.push([ground.x + (x / 4 - CENTRE) * (pose.left ? -1 : 1), ground.y + y / 4 - FOOT]);
        }
        return drawFrame(player, pose, half, 88).data;
      });
      expectSameTurf(marks.slice(0, 3));
      expectSameTurf(marks.slice(3));
      expect(marks[0]).not.toEqual(marks[3]);

      for (const beat of [...beats].reverse()) {
        const { pose, half } = sample(beat);
        const replay = drawFrame(player, pose, half, 88).data;
        expect(replay.every((value, i) => value === frames[beat]![i]), `seek to beat ${beat}`).toBe(true);
      }
    }
  });
});
