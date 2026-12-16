import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { FOOT, WIDTH, type Facing } from '../../../src/art/prototype/player';
import { drawCarry, reflected } from '../../../src/labs/art/chibi/carry';
import { referenceLook } from '../../../src/labs/art/chibi/identity';
import { ink, palette, PixelBuffer } from '../../../src/labs/art/chibi/ink';
import { leg } from '../../../src/labs/art/chibi/limbs';
import { carryStride, STRIDE_FRAMES } from '../../../src/labs/art/chibi/stride';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const base = referenceLook('demo-978', 'prop');
const stocky = { ...base, build: 'stocky' as const };
const lean = { ...base, build: 'lean' as const };
const athletic = { ...base, build: 'athletic' as const };
const facings: Facing[] = ['front', 'side', 'back'];
const kit = buildKit(0x263f73, 0xe43146, 'v');
const carry: PitchPicture = {
  who: 'runner', action: 'carry', frame: 3, strideFrame: 3, facing: 'front', left: false, possession: true,
};

describe('chibi running builds', () => {
  it('keeps the athletic stride on the original motion for every facing and beat', () => {
    for (const facing of facings) {
      for (let beat = 0; beat < STRIDE_FRAMES; beat++) {
        expect(carryStride(athletic, facing, beat)).toEqual(carryStride(athletic, facing, beat, false));
      }
    }
  });

  it('mirrors the running sprite and its anchors for every build and facing', () => {
    for (const look of [stocky, athletic, lean]) {
      for (const facing of facings) {
        for (let beat = 0; beat < STRIDE_FRAMES; beat++) {
          const pose = carryStride(look, facing, beat);
          const right = drawCarry(look, { kit, resolution: 88, facing, pose });
          const left = drawCarry(look, { kit, resolution: 88, facing, pose, left: true });
          const expected = reflected(right.pixels);
          expect(left.pixels.data.every((value, index) => value === expected.data[index])).toBe(true);
          for (const anchor of Object.keys(right.anchors) as (keyof typeof right.anchors)[]) {
            const [x, y] = right.anchors[anchor];
            expect(left.anchors[anchor]).toEqual([WIDTH - x, y]);
          }
        }
      }
    }
  });

  it('keeps the stocky recovery boot above the turf through both steps', () => {
    const colours = palette(stocky, kit);
    const turf = 4 * FOOT;
    for (const facing of facings) {
      for (let beat = 0; beat < STRIDE_FRAMES; beat++) {
        const pose = carryStride(stocky, facing, beat);
        const recovering = beat < STRIDE_FRAMES / 2 ? pose.far : pose.near;
        // Isolate the recovering leg so the planted cleat cannot mask a turf crossing.
        const pixels = new PixelBuffer(4 * WIDTH, turf + 32);
        leg(pixels, recovering, colours, stocky, false);
        pixels.outline(ink);
        const turfPixels = pixels.data.subarray(turf * pixels.w * 4);
        expect(turfPixels.some((value, index) => index % 4 === 3 && value !== 0), `${facing} beat ${beat}`).toBe(false);
      }
    }
  });

  it('drives the stocky shoulder and folds the lean heel higher with a longer free-arm swing', () => {
    for (const facing of facings) {
      const drive = carryStride(stocky, facing, 7);
      const reach = carryStride(lean, facing, 7);
      expect(drive.neck[0] - drive.hip[0]).toBeGreaterThan(reach.neck[0] - reach.hip[0]);
      expect(drive.near.ankle[1] - reach.near.ankle[1]).toBeGreaterThanOrEqual(10);
      expect(Math.abs(reach.free.wrist[0] - reach.free.shoulder[0]))
        .toBeGreaterThan(Math.abs(drive.free.wrist[0] - drive.free.shoulder[0]) + 4);
    }
  });

  it('preserves the support boot and the grip through both steps of each build', () => {
    for (const look of [stocky, lean]) {
      for (const facing of facings) {
        for (let beat = 0; beat < STRIDE_FRAMES; beat++) {
          const prior = carryStride(look, facing, beat, false);
          const pose = carryStride(look, facing, beat);
          const support = beat < 6 ? 'near' : 'far';
          if (beat % 6 < 4) expect(pose[support]).toEqual(prior[support]);
          expect(pose.centre).toEqual(prior.centre);
          expect(pose.carry.wrist).toEqual(prior.carry.wrist);
          expect(pose.ballAngle).toBe(prior.ballAngle);
        }
      }
    }
  });

  it('paints both builds at 88 px and reproduces a sought frame and its ball for either attack', () => {
    for (const look of [stocky, lean]) {
      for (const left of [false, true]) {
        const player = uniform(left ? 'away' : 'home', carry.who, kit, look);
        const picture = { ...carry, left };
        const wanted = drawFrame(player, picture, 1, 88);
        const catchExit = drawFrame(player, { ...picture, action: 'catch', frame: 5 }, 1, 88);
        expect(wanted.data.some((value, i) => value !== catchExit.data[i])).toBe(true);
        drawFrame(player, { ...picture, frame: 0, strideFrame: 0 }, 0, 88);
        expect(drawFrame(player, picture, 1, 88).data).toEqual(wanted.data);

        const ball = hand(player, picture, 1);
        const grip = drawCarry(look, { kit, resolution: 88, left, pose: matchPose(look, picture, 1) }).anchors;
        expect(ball).toEqual({ x: grip.heldBall[0] - grip.ground[0], y: grip.heldBall[1] - grip.ground[1] });
      }
    }
  });
});
