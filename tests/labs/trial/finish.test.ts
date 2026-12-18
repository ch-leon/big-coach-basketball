import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor, FOOT } from '../../../src/art/prototype/player';
import { CornerView, finishPicture, TRY_LANDING, tryDiveTravel } from '../../../src/labs/art/trial/finish';
import { drawFrame, frameKey, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture, substep } from '../../../src/labs/art/trial/pose';
import { overlap, type Surface } from '../../../src/labs/art/trial/sight';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';
import { STRIDE_METRES } from '../../../src/match/view/playerPicture';

const who = uniform('home', 'A', buildKit(0x19304d, 0xef3146, 'v'), { ...appearanceFor('A', 'prop'), number: 9 });
const player: PlayerSnap = {
  side: 'home', slot: 8, who: 'A', x: 60, y: 15, pose: 'dive', headX: 1, speed: 0,
  odometer: 71.25, tryTick: 400, celebrationTick: 400,
};
const snap: Snapshot = { tick: 400, label: 'Try', events: [], phase: { kind: 'try', since: 400 },
  players: [player], ball: { holder: { side: 'home', slot: 8 }, x: 60, y: 15, lift: 0 } };
const reactions = ['point', 'celebrate', 'fistPump', 'kneeSlide'] as const;
type Reaction = typeof reactions[number];

function scored(age: number, left = false, cheer: Reaction = 'point', runner = player, reduced = false, visualAge = age) {
  const p: PitchPicture = { action: age < 10 ? 'dive' : age < 20 ? 'tryRise' : cheer,
    frame: age < 20 ? Math.floor(age % 10 * .6) : Math.min(5, Math.floor((age - 20) / 3)),
    who: 'A', left, facing: left ? 'back' : 'front', possession: true };
  return finishPicture(p, { ...runner, x: left ? 0 : 60 }, { ...snap, tick: 400 + age }, 1, reduced, 400 + visualAge);
}

describe('a try belongs to the awarded scorer', () => {
  it('retains the unmodified picture on a stop, an open dive, a different player or the next kick', () => {
    const p: PitchPicture = { action: 'dive', frame: 1, who: 'A', possession: true, facing: 'front', left: false };
    for (const kind of ['play', 'ruck', 'conversion', 'full-time']) {
      expect(finishPicture(p, player, { ...snap, phase: { kind, since: 400 } })).toBe(p);
    }
    const noTry = { ...player };
    delete noTry.tryTick;
    expect(finishPicture(p, noTry, snap)).toBe(p);
    expect(finishPicture(p, { ...player, tryTick: 401 }, snap)).toBe(p);
    expect(finishPicture(p, { ...player, slot: 7 }, snap)).toBe(p);
    expect(finishPicture(p, { ...player, side: 'away' }, snap)).toBe(p);
    expect(finishPicture(p, player, { ...snap, ball: { ...snap.ball, holder: null } })).toBe(p);
    expect(finishPicture({ ...p, possession: false }, player, snap).scoreAge).toBeUndefined();
  });

  it('starts on the last carrying stride and rolls the oval under the palm on the grass', () => {
    for (const left of [false, true]) {
      for (const odometer of [0, 1, 1.3, 2.2, 3.4, 71.25]) {
        const runner = { ...player, odometer };
        const start = scored(0, left, 'point', runner);
        const strideFrame = Math.floor((odometer / STRIDE_METRES + runner.slot * .37) * 6) % 6;
        const carry: PitchPicture = { action: 'carry', frame: strideFrame, strideFrame, who: 'A',
          facing: start.facing, possession: true, left };
        expect(hand(who, start, 0)).toEqual(hand(who, carry, substep(runner, carry)));
      }
      const path = Array.from({ length: 21 }, (_, age) => hand(who, scored(age, left), 0));
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1]!, b = path[i]!;
        expect(Math.hypot(b.x - a.x, b.y - a.y), String(i)).toBeLessThan(6);
        if (i <= 6) expect((b.x - a.x) * (left ? -1 : 1)).toBeGreaterThan(0);
        if (i >= 12) expect(b.y).toBeLessThanOrEqual(a.y);
      }
      const down = matchPose(who.look, scored(8, left), 0);
      expect(down.centre[1] + 11).toBe(FOOT * 4);
      expect(down.carry.wrist[1]).toBeLessThan(down.centre[1]);
      expect(down.nearHand).toBe('palm');
      expect(down.ballAngle).toBe(-6);
      expect(path[9]).toEqual(path[10]);
      expect(path[19]).toEqual(path[20]);
    }
  });

  it('leaves turf fully extended before its grounded slide slows into the rise', () => {
    for (const left of [false, true]) {
      const pose = (age: number) => matchPose(who.look, scored(age, left), 0);
      expect(scored(5, left).lift).toBe(6);
      expect(scored(TRY_LANDING, left).lift).toBe(0);
      const reach = pose(6);
      expect(reach.near.ankle[1]).toBeLessThan(FOOT * 4 - 20);
      expect(reach.far.ankle[1]).toBeLessThan(FOOT * 4 - 20);
      expect(reach.centre[1] + 11).toBeLessThan(FOOT * 4 - 20);
      expect(reach.centre[0] - reach.near.ankle[0]).toBeGreaterThan(130);
      expect(reach.carry.wrist[0] - reach.carry.shoulder[0]).toBeGreaterThan(30);
      for (let age = TRY_LANDING; age <= 13; age++) {
        expect(pose(age).centre[1] + 11).toBe(FOOT * 4);
        expect(pose(age).carry.wrist[1]).toBeLessThan(pose(age).centre[1]);
      }
      expect(pose(15).near.knee[0]).toBeGreaterThan(pose(15).hip[0]);
      expect(pose(15).centre[1]).toBeLessThan(pose(13).centre[1]);
    }
    const travel = Array.from({ length: 15 }, (_, age) => tryDiveTravel(age));
    expect(travel[0]).toBe(0);
    for (let age = TRY_LANDING + 2; age <= 13; age++) {
      expect(travel[age]! - travel[age - 1]!).toBeLessThan(travel[age - 1]! - travel[age - 2]!);
    }
    expect(travel[13]).toBe(travel[14]);
    expect(travel[13]).toBe(tryDiveTravel(20));
  });

  it('samples half ticks between simulation beats and retains the old motion in reduced mode', () => {
    const interpolated = scored(7, false, 'point', player, false, 6.7);
    const pose = (p: PitchPicture) => matchPose(who.look, p, 0);
    expect(interpolated.scoreAge).toBe(6.5);
    expect(pose(interpolated).centre[1]).toBeGreaterThan(pose(scored(6)).centre[1]);
    expect(pose(interpolated).centre[1]).toBeLessThan(pose(scored(7)).centre[1]);
    const reduced = scored(7, false, 'point', player, true, 6.7);
    expect(reduced.scoreAge).toBe(7);
    expect(reduced.reducedDive).toBe(true);
    expect(frameKey(who, reduced, 0, 88)).not.toBe(frameKey(who, scored(7), 0, 88));
    expect(pose(reduced).centre[1] + 11).toBe(FOOT * 4);
  });

  it('keeps a two-handed take through the turn when a chip lands inside the in-goal', () => {
    const caught = { ...player, x: -1.6, caughtTick: 397, aerialCatchTick: 397 };
    for (const dir of [1, -1]) {
      const take: PitchPicture = { who: 'A', possession: true, left: dir < 0, facing: 'back', action: 'airCatch', frame: 2 };
      const entry = { ...take, action: 'dive' as const, frame: 0 };
      const dive = (age: number) => finishPicture({ ...entry, frame: Math.floor(age * .6) }, caught, { ...snap, tick: 400 + age }, dir);
      expect(hand(who, dive(0), 0)).toEqual(hand(who, take, 0));
      expect(matchPose(who.look, dive(0), 0)).toEqual(matchPose(who.look, take, 0));
      for (let i = 1; i < 7; i++) {
        const before = hand(who, dive(i - 1), 0), now = hand(who, dive(i), 0);
        expect(now.x * dir).toBeLessThan(before.x * dir);
        expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(6);
      }
      expect(dive(6).left).toBe(dir > 0);
    }
  });

  it.each([44, 88] as const)('keeps the joins pixel-identical and gives each cheer a different silhouette at %i', size => {
    for (const left of [false, true]) {
      const pixels = (age: number, cheer: Reaction = 'point') => drawFrame(who, scored(age, left, cheer), 0, size).data;
      const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.every((v, i) => v === b[i]);
      expect(same(pixels(9), pixels(10))).toBe(false);
      const reduced = (age: number) => drawFrame(who, scored(age, left, 'point', player, true), 0, size).data;
      expect(same(reduced(9), reduced(10))).toBe(true);
      const standing = pixels(19);
      for (const cheer of reactions) expect(same(standing, pixels(20, cheer)), cheer).toBe(true);
      const silhouettes = reactions.map(cheer => pixels(29, cheer).filter((_, i) => i % 4 === 3).join(','));
      expect(new Set(silhouettes).size).toBe(4);
      const knees = matchPose(who.look, scored(35, left, 'kneeSlide'), 0);
      expect(knees.hip[1] - matchPose(who.look, scored(20, left), 0).hip[1]).toBe(24);
      expect(knees.near.knee[1]).toBe(139);
      expect(knees.centre[1]).toBeLessThan(knees.hip[1]);
    }
  });

  it('distinguishes successive grip and stride samples within a shared pose frame', () => {
    const key = (p: PitchPicture) => frameKey(who, p, 0, 88);
    expect(scored(0).frame).toBe(scored(1).frame);
    expect(key(scored(0))).not.toBe(key(scored(1)));
    expect(key(scored(0))).not.toBe(key(scored(0, false, 'point', { ...player, odometer: 72 })));
    expect(key(scored(4))).toBe(key(scored(4, false, 'point', { ...player, odometer: 72 })));
    const oldRecording = { ...player };
    delete oldRecording.odometer;
    expect(scored(0, false, 'point', oldRecording).scoreEntry?.beat).toBe(-1);
  });
});

describe('corner grounding', () => {
  it('limits the longer silhouette cutout to scoring and keeps the ordinary ruck radius', () => {
    const scorer: Surface = { x: 59, y: 308, depth: 309, width: 44, height: 42, visible: true,
      originX: 25 / 44, originY: 37 / 42, scaleX: 1, scaleY: 1, flipX: true };
    const crossing = { ...scorer, y: 322, depth: 323 };
    expect(overlap(crossing, scorer)).toBeUndefined();
    expect(overlap(crossing, scorer, true)?.y).toBe(14);
    expect(overlap(scorer, crossing, true)).toBeUndefined();
    expect(overlap({ ...crossing, x: 119 }, scorer, true)).toBeUndefined();
  });

  it('restores the precise judge and flag depths on a seek, switch or the next play', () => {
    const corner = new CornerView();
    const scorer = { x: 59, y: 308, depth: 309.008 };
    const item = (x: number, depth: number, visible = true) =>
      ({ x, y: Math.floor(depth) - 1, depth, visible, setDepth(z: number) { this.depth = z; } });
    const items = [item(43, 321), item(39, 332.0007), item(59, 297), item(268, 333), item(50, 315, false)];
    const original = items.map(s => s.depth);
    corner.show(scorer, items);
    expect(items.slice(0, 2).every(s => s.depth < scorer.depth)).toBe(true);
    expect(items.slice(2).map(s => s.depth)).toEqual(original.slice(2));
    corner.restore();
    corner.restore();
    expect(items.map(s => s.depth)).toEqual(original);
  });
});
