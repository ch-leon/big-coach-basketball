import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { offloadBallCentre, standContact, type ContactBody } from '../../../src/art/prototype/contact';
import { appearanceFor } from '../../../src/art/prototype/player';
import { caseSnapshot, contactCaseAt } from '../../../src/labs/art/contactCases';
import { drawPair, pairPose } from '../../../src/labs/art/trial/duo';
import { uniform } from '../../../src/labs/art/trial/frame';
import { hold, type TrialContactPose } from '../../../src/labs/art/trial/hold';
import type { ContactPlayer } from '../../../src/match/core/snapshot';
import type { ContactAnimation } from '../../../src/match/view/contactAnimation';
import { contactLayout, type ContactLayout } from '../../../src/match/view/contactLayout';

const home = uniform('home', 'first', buildKit(0x263363, 0xdb1071, 'v'), { ...appearanceFor('first', 'prop'), stature: 1 });
const away = uniform('away', 'second', buildKit(0x5f1925, 0xeeeeee, 'hoops'), { ...appearanceFor('second', 'winger'), stature: -1 });
const wear = (p: ContactPlayer) => p.side === 'home' ? home : away;
const look = (p: ContactPlayer) => wear(p).look;

function stage(raw: ContactLayout, state: ContactAnimation, left: boolean) {
  return hold(raw, state, player => ({
    person: wear(player),
    player: { ...player, x: 40, y: 20, speed: 0, headX: 1, pose: 'tackled' },
    picture: { who: player.who, action: 'tackled', facing: 'front', left, frame: 0, possession: player.side === 'home' },
  }), left ? -1 : 1);
}

function planted(after: ContactBody, before: ContactBody) {
  expect(after.pose.foot).toBe(before.pose.foot);
  expect(after.pose.farFoot).toBe(before.pose.farFoot);
  expect(after.pose.hip).toEqual(before.pose.hip);
  expect(after.grip).toBe(before.grip);
}

const pixelDifference = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
  a.reduce((count, value, i) => count + Number(value !== b[i]), 0);

function pixels(pose: TrialContactPose, left: boolean, ball = true) {
  return drawPair(pose, wear, left ? 'back' : 'front', left, 88, ball).data;
}

describe('88 px trial contact finishes', () => {
  it.each([false, true])('counterbalances the offload while preserving the shared launch with left=%s', left => {
    const bump = contactCaseAt('bump', .61).state!;
    const carrier = bump.contact.carrier, defender = bump.contact.defenders[0]!;
    const points = [{ player: carrier, x: 400, y: 300 }, { player: defender, x: left ? 384 : 416, y: 302 }];
    const start = bump.tick;
    for (const variant of ['square', 'drag'] as const) for (const age of [0, 1, 3, 6]) {
      const state: ContactAnimation = {
        ...bump, kind: 'offload', variant, holder: null, phase: 'contact', phaseTick: start, tick: start + age,
        contact: { ...bump.contact, outcome: 'offload', resolvedTick: start, releaseTick: start + 9,
          offload: { to: { x: 42, y: 18 }, arrivesTick: start + 7 } },
      };
      const raw = contactLayout(state, points, left, { x: left ? 14 : -14, y: -6, gather: 1 })!;
      const staged = stage(raw, state, left);
      expect(staged.feet).toBe(raw.feet);
      expect(staged.pose.ball).toBe(raw.pose.ball);
      expect(staged.pose.offloadRelease).toBe(raw.pose.offloadRelease);
      const source = offloadBallCentre(state, raw.pose, home.look);
      expect(offloadBallCentre(state, staged.pose, home.look)).toEqual(source);
      const baseline = standContact(raw.pose, look);
      expect(pairPose(staged.pose, wear, 44)).toEqual(standContact(staged.pose, look));
      const picture = pairPose(staged.pose, wear, 88);
      const { finish, ...withoutFinish } = staged.pose;
      if (age === 6) {
        expect(finish).toBeUndefined();
        expect(picture).toEqual(baseline);
        continue;
      }
      expect(finish?.kind).toBe('offload');
      planted(picture.carrier, baseline.carrier);
      expect(picture.owner).toBe(baseline.owner);
      expect(picture.defenders).toEqual(baseline.defenders);
      const before = baseline.carrier.arms[baseline.carrier.arms.length - 1]!;
      const [free, flick] = picture.carrier.arms;
      expect(flick!.hand).toEqual(before.hand);
      if (age === 0) expect(Math.hypot(source![0] - flick!.hand[0], source![1] - flick!.hand[1])).toBeLessThan(2.251);
      expect(flick!.elbow).not.toEqual(before.elbow);
      const throwSide = Math.sign(raw.pose.offloadRelease![0] - raw.pose.carrier.arms[raw.pose.carrier.arms.length - 1]!.shoulder[0]);
      if (age === 1) expect((free!.hand[0] - picture.carrier.pose.shoulder[0]) * throwSide).toBeLessThan(-6);
      const sprite = pixels(staged.pose, left);
      expect(pixelDifference(sprite, pixels(withoutFinish, left))).toBeGreaterThan(200);
      expect(pixelDifference(sprite, pixels(staged.pose, left, false))).toBe(0);
    }
  });
});

describe('88 px steal at the award', () => {
  const id = 'steal';
  function frame(tick: number, left: boolean, variation: number) {
    const state = contactCaseAt(id, (tick + .01) / 20, variation).state;
    if (!state) return;
    const points = caseSnapshot(id, tick, variation).players.map(player => ({
      player: { ...player, who: player.who! }, x: 400 + (player.x - 50) * (left ? -17 : 17), y: 300 + player.y - 20,
    }));
    const raw = contactLayout(state, points, left);
    return raw ? stage(raw, state, left).pose : undefined;
  }

  it.each([false, true])('keeps the recorded grip, owner, soles and single oval with left=%s', left => {
    for (const variation of [0, 1, 2]) {
      expect(frame(11, left, variation)).toBeUndefined();
      const pose = frame(13, left, variation)!;
      expect(pose.finish?.kind).toBe(id);
      const before = standContact(pose, look);
      const after = pairPose(pose, wear, 88);
      expect(pairPose(pose, wear, 44)).toEqual(before);
      expect(after.owner).toEqual(before.defenders[0]!.player);
      expect(after.ball).toEqual(before.ball);
      planted(after.carrier, before.carrier);
      planted(after.defenders[0]!, before.defenders[0]!);
      expect(after.defenders[0]!.arms.map(a => a.hand)).toEqual(before.defenders[0]!.arms.map(a => a.hand));
      const { finish: _, ...base } = pose;
      expect(pixelDifference(pixels(pose, left), pixels(base, left))).toBeGreaterThan(50);
      expect(pixelDifference(pixels(pose, left), pixels(pose, left, false))).toBeGreaterThan(10);
      expect(after.carrier.arms).toHaveLength(2);
      const last = frame(15, left, variation)!;
      expect(pairPose(last, wear, 88).defenders).toEqual(standContact(last, look).defenders);
      expect(frame(16, left, variation)).toBeUndefined();
      expect(frame(13, left, variation)).toEqual(pose);
    }
  });
});
