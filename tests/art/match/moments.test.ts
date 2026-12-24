import { describe, expect, it } from 'vitest';
import { MOMENT_ACTIONS, drawMomentPlayer, highBallAnchor, momentLift, momentPoseAt } from '../../../src/art/match/moments';
import { appearanceFor, CENTRE, FOOT, HEAD_OPTIONS, drawPrototypePlayer } from '../../../src/art/prototype/player';
import { opaqueBounds } from '../../../src/art/match/players';
import { buildKit } from '../../../src/art/match/kit';
import { add } from '../../../src/art/prototype/tackle';
import { bentContactArm } from '../../../src/art/match/limbs';

const kit = buildKit(0xd2aa34, 0x243444, 'v');
const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
describe('big-moment artwork', () => {
  it('keeps both legs and arms within the approved reach, including kicks and horizontal dives', () => {
    for (const action of MOMENT_ACTIONS) for (let frame = 0; frame < 6; frame++) for (const possession of [false, true]) {
      const { pose: p, near, far, lift } = momentPoseAt(action, frame, possession);
      expect(lift).toBeGreaterThanOrEqual(0); expect(lift).toBeLessThanOrEqual(6);
      for (const [offset, knee, foot] of [[2, p.knee, p.foot], [-2, p.farKnee, p.farFoot]] as const) {
        const hip = add(p.hip, offset, 0);
        expect(distance(hip, knee)).toBeLessThanOrEqual(5.001);
        expect(distance(knee, foot)).toBeLessThanOrEqual(5.001);
        expect(distance(hip, foot)).toBeLessThanOrEqual(9.501);
      }
      for (const [offset, hand] of [[3, near], [-3, far]] as const) {
        const a = bentContactArm(add(p.shoulder, offset, 1), hand);
        expect(distance(a.shoulder, a.elbow)).toBeLessThanOrEqual(5.001);
        expect(distance(a.elbow, a.hand)).toBeLessThanOrEqual(5.001);
        expect(distance(a.shoulder, a.hand)).toBeLessThanOrEqual(9.001);
      }
    }
  });
  it('fits every head and build in the existing texture, with both views and possession states', () => {
    for (const action of MOMENT_ACTIONS) for (const head of HEAD_OPTIONS) for (const build of ['lean', 'athletic', 'stocky'] as const) for (const facing of ['front', 'back'] as const) for (let f = 0; f < 6; f++) {
      const pixels = drawMomentPlayer({ ...appearanceFor('captain'), head, build }, kit, action, f, facing, f % 2 === 0, 2);
      const b = opaqueBounds(pixels)!;
      expect(b.x0, `${action}/${head}/${f}`).toBeGreaterThan(0); expect(b.y0).toBeGreaterThan(0);
      expect(b.x1).toBeLessThan(pixels.w - 1); expect(b.y1).toBeLessThan(pixels.h - 1);
    }
  }, 120_000);
  it('joins the landing to recovery, and the high take to the continuing carry', () => {
    expect(momentPoseAt('tryRise', 0, true).pose).toEqual(momentPoseAt('dive', 5, true).pose);
    expect(momentPoseAt('tryRise', 0, true).ball).toEqual(momentPoseAt('dive', 5, true).ball);
    expect(momentPoseAt('tryRise', 5, true).tilt).toBe(0);
    expect(momentPoseAt('airCatch', 5, true).lift).toBe(0);
    const look = appearanceFor('captain');
    for (const gait of [-1, 0, 1, 2, 3, 4, 5]) {
      expect(drawMomentPlayer(look, kit, 'airCatch', 5, 'front', true, gait).data)
        .toEqual(drawPrototypePlayer(look, kit, 'carry', 0, 'front', true, gait).data);
    }
  });
  it('brings both short arms up to the high ball with sleeves joining them to the jersey', () => {
    const darkKit = buildKit(0x583d33, 0x191720, 'sleeves');
    for (const build of ['lean', 'stocky'] as const) for (const frame of [2, 3]) {
      const look = { ...appearanceFor('captain'), build, skin: 0x78513c, stature: 0 };
      const pixels = drawMomentPlayer(look, darkKit, 'highReach', frame, 'front', false);
      const { pose, near, far, ball } = momentPoseAt('highReach', frame);
      const y = pose.shoulder[1]; // raised shoulder row −2, plus two spare rows in the final texture
      for (const [side, color] of [[1, darkKit.jersey], [-1, darkKit.jerseyShade]] as const) {
        for (let row = y + 2; row <= y + 3; row++) {
          const shoulder = pose.shoulder[0] + side * 3;
          expect([shoulder - 1, shoulder, shoulder + 1, shoulder + 2].some(x => pixels.get(x, row).color === color)).toBe(true);
        }
      }
      for (const [shoulder, palm] of [[-2, far], [5, near]] as const) {
        const at = bentContactArm(add(pose.shoulder, shoulder, -2), palm).hand;
        expect(pixels.get(at[0] + 1, at[1] + 1).color).toBe(look.skin); // open fingertip, including the two spare rows
        if (frame === 3) expect(distance(at, add(ball, 4.5, 3.5))).toBeLessThan(7);
      }
    }
  });
  it('uses the same palms and ball centre on the final empty reach and first owned frame', () => {
    expect([0, 1, 2, 3].map(f => momentLift('highReach', f))).toEqual([0, 1, 3, 6]);
    expect([0, 1, 2, 3, 4, 5].map(f => momentLift('airCatch', f))).toEqual([6, 4, 2, 0, 0, 0]);
    for (const facing of ['front', 'side', 'back'] as const) for (const stature of [-2, 2]) {
      const look = { ...appearanceFor('captain'), stature };
      const empty = drawMomentPlayer(look, kit, 'highReach', 3, facing, false);
      const missed = drawMomentPlayer(look, kit, 'airCatch', 0, facing, false);
      const caught = drawMomentPlayer(look, kit, 'airCatch', 0, facing, true);
      const at = highBallAnchor(look);
      const x0 = at.x + CENTRE - 4.5, y0 = at.y + FOOT - 3.5;
      expect(missed.data).toEqual(empty.data);
      // Both white panels stay exposed between the hands on the first owned frame.
      for (const x of [x0 + 2, x0 + 6]) {
        expect(caught.get(x, y0 + 2).color).toBe(0xffffff);
        expect(empty.get(x, y0 + 2).color).not.toBe(0xffffff);
      }
      for (let y = 0; y < caught.h; y++) for (let x = 0; x < caught.w; x++) {
        // Allow the edge outline that appears where the ball meets transparent turf.
        if (x < x0 - 1 || x > x0 + 9 || y < y0 - 1 || y > y0 + 6) expect(caught.get(x, y)).toEqual(empty.get(x, y));
      }
    }
  });
  it('plants both boots as the hand dips to the turf and tucks into the carry', () => {
    const reach = momentPoseAt('groundPickup', 1);
    const take = momentPoseAt('groundPickup', 2, true);
    const tuck = momentPoseAt('groundPickup', 4, true);
    expect(reach.pose.hip[1]).toBeGreaterThan(momentPoseAt('groundPickup', 0).pose.hip[1]);
    expect(take.ball).toEqual(reach.ball);
    expect(tuck.ball[1]).toBeLessThan(take.ball[1]);
    for (const { pose, lift } of [reach, take, tuck]) {
      expect(lift).toBe(0);
      expect([pose.foot[1], pose.farFoot[1]]).toEqual([35, 35]);
    }
    const hand = bentContactArm(add(reach.pose.shoulder, 3, 1), reach.near).hand;
    expect(distance(hand, add(reach.ball, 4.5, 3.5))).toBeLessThan(4);
    const look = appearanceFor('captain');
    for (const gait of [-1, 0, 6]) {
      expect(drawMomentPlayer(look, kit, 'groundPickup', 5, 'front', true, gait).data)
        .toEqual(drawPrototypePlayer(look, kit, 'carry', 0, 'front', true, gait).data);
    }
  });
});
