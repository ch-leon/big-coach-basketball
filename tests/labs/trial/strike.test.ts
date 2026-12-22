import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor, CENTRE, FOOT } from '../../../src/art/prototype/player';
import { turn } from '../../../src/labs/art/chibi/limbs';
import { drawFrame, frameKey, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import { bootRelease, kickBeat, RESTART_STRIKE, STRIKE, type Strike } from '../../../src/labs/art/trial/strike';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';
import { toFieldPt } from '../../../src/match/core/field';
import { fieldToWorldPoint } from '../../../src/scenes/matchField';

const kit = buildKit(0x19304d, 0xef3146, 'v');
const player = uniform('home', 'A', kit, { ...appearanceFor('A', 'prop'), number: 10 });
const picture = (action: Strike, frame: number, left = false): PitchPicture =>
  ({ who: 'A', action, frame, left, facing: 'front', possession: frame < 3 && action !== 'teeKick' });

const from = { x: 52, y: 25 };
const project = (x: number, y: number) => fieldToWorldPoint(x, y, 450);
const spot = toFieldPt(from);
const foot = project(spot.fx, spot.fy);

describe('trial kick at the boot', () => {
  it.each(['kick', 'grubberKick', 'dropKick', 'teeKick'] as const)('strikes and then swings through the %s', action => {
    for (const stature of [-1, 0, 1]) for (const left of [false, true]) {
      const who = { ...player, look: { ...player.look, stature } };
      const p = picture(action, 3, left);
      const contact = matchPose(who.look, p, 0);
      const through = { ...p, followThrough: true as const };
      const next = matchPose(who.look, through, 0);
      const toe = turn(contact.near.ankle, contact.near.angle)(18, 3);
      // The boot meets the lower rear edge, with the far studs still on the turf.
      expect((contact.centre[0] - toe[0]) / 4).toBeCloseTo(2.75);
      expect((toe[1] - contact.centre[1]) / 4).toBeCloseTo(1);
      expect(next.far.ankle).toEqual(contact.far.ankle);
      expect(next.near.ankle[0]).toBeGreaterThan(contact.near.ankle[0]);
      expect(next.near.ankle[1]).toBeLessThan(contact.near.ankle[1]);
      if (action === 'grubberKick') expect(next.near.ankle[1] / 4).toBeGreaterThan(FOOT - 6);
      expect(hand(who, p, 0)).toEqual({ x: (left ? -1 : 1) * STRIKE[action].x, y: STRIKE[action].y });
      if (action !== 'teeKick') {
        const drop = [0, 1, 2].map(f => matchPose(who.look, picture(action, f, left), 0));
        expect(drop[0].centre[0]).toBeLessThan(CENTRE * 4);
        expect(drop[0].centre[1]).toBeLessThan(drop[1].centre[1]);
        expect(drop[1].centre[1]).toBeLessThan(drop[2].centre[1]);
        expect(drop[2].centre[1]).toBeLessThan(contact.centre[1]);
        expect(drop[2].carry.wrist[1]).toBeLessThan(drop[2].centre[1] - 10);
        expect(drop.every(q => q.far.ankle[0] === contact.far.ankle[0] && q.far.ankle[1] === contact.far.ankle[1])).toBe(true);
      }
      for (const size of [44, 88] as const) {
        expect(frameKey(who, through, 0, size)).not.toBe(frameKey(who, p, 0, size));
        const a = drawFrame(who, p, 0, size), b = drawFrame(who, through, 0, size);
        expect(a.data.some((v, i) => v !== b.data[i])).toBe(true);
      }
    }
  });

  it.each([1, -1] as const)('drops a restart to turf, clears the knee and steps down (mirror %s)', dir => {
    // The player has approached the mark facing the opposite way.
    const kicker: PlayerSnap = { who: 'A', slot: 0, side: 'home', ...from, pose: 'kick', headX: 1, speed: 0,
      kick: { kind: 'punt', restartDir: -1, strikeTick: 30, startedTick: 27, untilTick: 35 } };
    const beats = [0, 1, 2, 3, 3, 4, 4, 5].map((frame, i) => kickBeat(picture('kick', frame), kicker, 27 + i, dir));
    expect(beats.every(p => p.facing === 'back' && p.left === (dir === 1))).toBe(true);
    const poses = beats.map(p => matchPose(player.look, p, 0));
    const drop = poses[2]!, strike = poses[3]!, drive = poses[4]!, rise = poses[5]!, recover = poses[6]!;
    expect(drop.centre[1] + 18).toBe(4 * FOOT);
    expect(drop.centre[1]).toBeGreaterThan(strike.centre[1]);
    expect(drop.neck[0]).toBeGreaterThan(drop.hip[0]);
    const toe = turn(strike.near.ankle, strike.near.angle)(18, 3);
    expect(toe[0]).toBeCloseTo(strike.centre[0] - 11);
    expect(toe[1]).toBeCloseTo(strike.centre[1] + 4);
    expect(poses.slice(0, 7).map(q => q.far.ankle)).toEqual(Array(7).fill(drop.far.ankle));
    expect(drive.near.ankle[1]).toBeLessThan(strike.near.ankle[1]);
    expect(drive.near.ankle[1]).toBeGreaterThan(drive.hip[1]);
    expect(rise.neck[0]).toBeLessThan(rise.hip[0]);
    expect(rise.free.wrist[0]).toBeLessThan(rise.free.shoulder[0] - 25);
    expect(rise.carry.wrist[0]).toBeLessThan(rise.near.knee[0]);
    expect(rise.near.ankle[1]).toBeLessThan(rise.hip[1]);
    expect(recover.near.ankle[1]).toBeGreaterThan(drive.near.ankle[1]);
    for (const size of [44, 88] as const) {
      expect(new Set(beats.map(p => frameKey(player, p, 0, size))).size).toBe(8);
      const { restartKick: _restart, ...punt } = beats[2]!;
      expect(frameKey(player, beats[2]!, 0, size)).not.toBe(frameKey(player, punt, 0, size));
    }
    const snap: Snapshot = { players: [kicker], label: '', tick: 30, events: [], ball: {
      ...from, holder: null, lift: .4, flight: { via: 'kick', from, to: { x: 20, y: 24 }, fromLift: .4, startedTick: 30, arrivesTick: 55 },
    } };
    const offset = hand(player, beats[3]!, 0);
    expect(offset).toEqual({ x: -dir * RESTART_STRIKE.x, y: RESTART_STRIKE.y });
    expect(bootRelease(snap, snap, 1, dir, project)).toEqual({
      x: Math.round(foot.x) + offset.x, y: Math.round(foot.y) + offset.y,
    });
  });

  it.each(['kick', 'grubberKick', 'dropKick', 'teeKick'] as const)('keeps the %s balanced over the planted boot and sets the foot down after it', action => {
    const kicker: PlayerSnap = { who: 'A', slot: 0, side: 'home', ...from, pose: 'kick', headX: 1, speed: 0,
      kick: { kind: 'punt', strikeTick: 30, startedTick: 27, untilTick: 35 } };
    const first = action === 'teeKick' ? 3 : 0;
    for (const stature of [-1, 0, 1]) for (const facing of ['front', 'back'] as const) for (const left of [false, true]) {
      const look = { ...player.look, stature };
      const beats = [0, 1, 2, 3, 3, 4, 4].map((frame, i) => kickBeat({ ...picture(action, frame, left), facing }, kicker, 27 + i));
      const poses = beats.map(p => matchPose(look, p, 0));
      const support: [number, number] = [62, 4 * FOOT - 10]; // planted on the turf
      for (const q of poses.slice(first)) {
        expect(q.far.ankle).toEqual(support);
        expect(q.far.angle).toBe(0);
        // The hips stay just ahead of the planted boot, and the support knee bends the way a knee does.
        expect(q.hip[0] - support[0]).toBeGreaterThan(0);
        expect(q.hip[0] - support[0]).toBeLessThan(24);
        expect(q.far.knee[0]).toBeGreaterThan((q.far.hip[0] + support[0]) / 2);
        for (const leg of [q.near, q.far]) for (const [a, b] of [[leg.hip, leg.knee], [leg.knee, leg.ankle]] as const) {
          expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(31);
        }
      }
      const [, , , contact, drive, extend, land] = poses;
      // Up through the ball, highest after it has gone, then down next to the support boot.
      expect(drive!.near.ankle[1]).toBeLessThan(contact!.near.ankle[1]);
      expect(extend!.near.ankle[0]).toBeGreaterThan(drive!.near.ankle[0]);
      expect(land!.near.ankle[1]).toBeGreaterThan(extend!.near.ankle[1]);
      expect(land!.near.ankle[1]).toBeGreaterThan(4 * FOOT - 22);
      // The body straightens out of the strike rather than freezing over the ball.
      expect(contact!.tilt!).toBeGreaterThan(extend!.tilt!);
      expect(new Set(poses.slice(3).map(q => q.carry.wrist.join())).size).toBe(4);
      expect(new Set(beats.slice(3).map(p => frameKey(player, p, 0, 88))).size).toBe(4);
    }
  });

  it.each([['an ordinary kick', 35], ['a goal kick or a tap punt', 38]] as const)('sets the boot down once, on the last beat of %s', (_, untilTick) => {
    const kicker: PlayerSnap = { who: 'A', slot: 0, side: 'home', ...from, pose: 'kick', headX: 1, speed: 0,
      kick: { kind: 'punt', strikeTick: 30, startedTick: 27, untilTick } };
    for (const action of ['kick', 'grubberKick', 'dropKick', 'teeKick'] as const) {
      const down: number[] = [];
      for (let tick = 30; tick < untilTick; tick++) {
        const frame = Math.min(5, Math.floor(3 + (tick - 30) * 2 / (untilTick - 31))); // as playerPicture counts it
        if (kickBeat(picture(action, frame), kicker, tick).kickLanding) down.push(tick);
      }
      expect(down).toEqual([untilTick - 2]);
    }
  });

  it('keeps a grubber low, arms and all, and lets the other kicks swing high', () => {
    const through = (action: Strike) => [{ frame: 3, followThrough: true as const }, { frame: 4 }]
      .map(beat => matchPose(player.look, { ...picture(action, 4), ...beat }, 0));
    const top = (action: Strike) => Math.min(...through(action).map(q => q.near.ankle[1]));
    const hands = (action: Strike) => Math.min(...through(action).flatMap(q => [q.carry.wrist[1], q.free.wrist[1]]));
    for (const action of ['kick', 'dropKick', 'teeKick'] as const) {
      expect(top(action)).toBeLessThan(top('grubberKick') - 15);
      expect(hands(action)).toBeLessThan(hands('grubberKick') - 15);
    }
  });

  it('runs in and plants without moving the ball on the tee or replaying the strike', () => {
    const p: PlayerSnap = { who: 'A', slot: 0, side: 'home', ...from, pose: 'idle', headX: 1, speed: 0,
      goalKick: { readyTick: 100, strikeTick: 130, toward: 1 } };
    const routine: PitchPicture = { ...picture('teeKick', 5), action: 'goalRoutine', possession: true };
    const approach = [124, 125, 126, 127, 128, 129].map(t => kickBeat(routine, p, t));
    expect(approach.map(q => q.runUp)).toEqual([undefined, undefined, 1, 1, 2, 2]);
    const spot = hand(player, routine, 0);
    expect(approach.map(q => hand(player, q, 0))).toEqual(approach.map(() => spot));
    expect(new Set(approach.map(q => frameKey(player, q, 0, 44))).size).toBe(3);
    const impact = picture('teeKick', 3);
    const plant = matchPose(player.look, approach[5], 0);
    const strike = matchPose(player.look, impact, 0);
    expect(plant.far.ankle).toEqual(strike.far.ankle);
    const shooter: PlayerSnap = { ...p, pose: 'kick', kick: { kind: 'drop', startedTick: 130, strikeTick: 130, untilTick: 138 } };
    expect(kickBeat(impact, shooter, 130).followThrough).toBeUndefined();
    expect(kickBeat(impact, shooter, 131).followThrough).toBe(true);
    expect(kickBeat(impact, shooter, 130)).toEqual(impact);
    expect(kickBeat({ ...impact, action: 'pass' }, shooter, 131).followThrough).toBeUndefined();
  });

  it('keeps the shirt print behind the ball crossing a back number', () => {
    for (const size of [44, 88] as const) for (const left of [false, true]) for (const frame of [0, 1]) {
      const p: PitchPicture = { ...picture('kick', frame, left), facing: 'back' };
      const a = drawFrame(player, p, 0, size);
      const other = { ...player, look: { ...player.look, number: 8 } };
      const b = drawFrame(other, p, 0, size);
      const q = matchPose(player.look, p, 0);
      const [x, y] = q.centre.map(v => Math.floor(v / 4 * size / 44));
      expect(a.get(x, y)).toEqual(b.get(x, y));
      expect(a.get(x, y).alpha).toBeGreaterThan(0);
    }
  });

  it.each([['punt', 'kick'], ['grubber', 'grubberKick'], ['drop', 'dropKick']] as const)(
    'starts a %s at the painted contact across mirrors and ignores unrelated snapshots', (kind, action) => {
      const p: PlayerSnap = { who: 'A', slot: 0, side: 'home', ...from, pose: 'kick', headX: 1, speed: 0,
        kick: { kind, strikeTick: 30, startedTick: 27, untilTick: 35 } };
      const { kick: _kick, ...standing } = p;
      const s: Snapshot = { players: [p], label: '', tick: 30, events: [], ball: {
        ...from, holder: null, lift: .4, flight: { via: 'kick', from, to: { x: 59, y: 24 }, fromLift: .4, startedTick: 30, arrivesTick: 55 },
      } };
      const last: Snapshot = { ...s, tick: 29, ball: { ...from, lift: 1, holder: p } };
      for (const dir of [1, -1]) {
        const contact = hand(player, picture(action, 3, dir < 0), 0);
        const start = { x: Math.round(foot.x) + contact.x, y: Math.round(foot.y) + contact.y };
        for (const alpha of [0, .25, .85, 1]) expect(bootRelease(last, s, alpha, dir, project)).toEqual(start);
        expect(bootRelease(s, s, 1, dir, project)).toEqual(start);
        expect(bootRelease(last, { ...s, players: [standing] }, 1, dir, project)).toBeUndefined();
        expect(bootRelease(last, { ...s, players: [{ ...p, absent: true }] }, 1, dir, project)).toBeUndefined();
        expect(bootRelease(last, { ...s, ball: { ...s.ball, holder: p } }, 1, dir, project)).toBeUndefined();
        expect(bootRelease(last, { ...s, tick: 34 }, 1, dir, project)).toBeUndefined();
      }
    },
  );
});
