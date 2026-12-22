import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CENTRE, FOOT } from '../../../src/art/prototype/player';
import { CARRIERS, referenceLook } from '../../../src/labs/art/chibi/identity';
import { drawFrame, frameKey, hand, uniform } from '../../../src/labs/art/trial/frame';
import { movement, plant, travelView } from '../../../src/labs/art/trial/plant';
import { matchPose, substep, type PitchPicture } from '../../../src/labs/art/trial/pose';
import { toFieldPt } from '../../../src/match/core/field';
import type { PlayerSnap } from '../../../src/match/core/snapshot';
import { strideFor } from '../../../src/match/view/playerPicture';
import { screenPlayerFacing } from '../../../src/match/view/screenFacing';
import { fieldToWorldPoint } from '../../../src/scenes/matchField';
import { expectSameTurf } from './turf';

const kit = buildKit(0x19304d, 0xef3146, 'v');
const prop = CARRIERS[1], winger = CARRIERS[2];
const look = referenceLook(prop.id, prop.position);
const person = uniform('home', prop.id, kit, look);
const base: PlayerSnap = { side: 'home', slot: 0, who: prop.id, pose: 'carry',
  headX: 1, headY: 0, x: 48, y: 32, speed: 7, odometer: 0 };
const held: PitchPicture = { who: prop.id, facing: 'front', left: false, action: 'carry', possession: true,
  strideFrame: -1, frame: 0 };
const project = (fx: number, fy: number) => fieldToWorldPoint(fx, fy, 431);
// Remembers the exact turf point plant() aimed at last.
let aimed = { x: NaN, y: NaN };
const aiming = (fx: number, fy: number) => (aimed = project(fx, fy));
const feet = (c: PlayerSnap) => {
  const { fx, fy } = toFieldPt(c), at = project(fx, fy);
  return { x: Math.round(at.x), y: Math.round(at.y) };
};
const at = (h: number, distance: number, speed: number): PlayerSnap => ({
  ...base, headX: Math.cos(h), headY: Math.sin(h), speed, odometer: distance,
  x: base.x + Math.cos(h) * distance, y: base.y + Math.sin(h) * distance,
});

describe('grounding the local pose in the recorded pitch', () => {
  it('keeps the back number through the shallow bend to the corner, including a mirrored replay', () => {
    // Week 5, 5543–5546. The middle two headings barely qualify for the small profile.
    const arc = [[-.98574, .16826], [-.97667, .21476], [-.97812, .20803], [-.97949, .20148]]
      .map(([headX, headY]) => ({ headX, headY }));
    for (const dir of [1, -1]) {
      const views = arc.slice(1).map((current, i) => screenPlayerFacing(current, arc[i]!, dir));
      expect(views.map(view => view.facing)).toEqual(['back', 'side', 'back']);
      for (const [i, view] of views.entries()) {
        const p = travelView({ ...held, ...view }, arc[i + 1]!);
        expect(p.facing).toBe('back');
        expect(p.left).toBe(dir === 1);
      }
      const flat = { headX: -1, headY: 1 };
      const profile = { ...held, ...screenPlayerFacing(flat, flat, dir) };
      expect(travelView(profile, flat).facing).toBe('side');
    }
  });

  it('keeps the same planted studs within a pixel of the same turf through each contact, including the loop seam', () => {
    const views = new Set<string>();
    for (const a of [prop, winger]) for (const speed of [2, 7]) for (let direction = 0; direction < 16; direction++) {
      const who = referenceLook(a.id, a.position);
      for (const possession of [true, false]) for (const start of [0, 2, 4]) {
        const marks: number[][] = [];
        for (let i = 0; i < (speed < 3 ? 16 : 12); i++) {
          const c = at(direction * Math.PI / 8, start + i / 12, speed);
          const stride = strideFor(c, c, 100);
          const p: PitchPicture = { ...held, ...screenPlayerFacing(c, c), possession, action: possession ? 'carry' : 'run',
            strideFrame: stride, frame: stride % 6 };
          const ground = feet(c);
          const pose = movement(p, c, 100, ground, aiming);
          if (!pose.sole) throw new Error('Missing support during a ground sample');
          // The offset steps on the 2 px grid, never more than 1 px from the exact turf point.
          const [sx, sy] = pose.sole;
          if (!Number.isInteger(sx / 8) || !Number.isInteger(sy / 8)) throw new Error('Planted boot off the 2 px grid');
          expect(Math.abs(sx / 4 * (p.left ? -1 : 1) - (aimed.x - ground.x))).toBeLessThanOrEqual(1);
          expect(Math.abs(sy / 4 - (aimed.y - ground.y))).toBeLessThanOrEqual(1);
          const q = matchPose(who, pose, substep(c, p));
          const foot = start === 2 ? q.far : q.near;
          if (foot.angle !== 0) throw new Error('Rotating a planted boot');
          views.add(p.facing + (p.left ? '-left' : '-right'));
          marks.push([ground.x + (foot.ankle[0] / 4 - CENTRE) * (p.left ? -1 : 1),
            ground.y + foot.ankle[1] / 4 - FOOT]);
        }
        expectSameTurf(marks);
      }
    }
    expect(views.size).toBe(6);
  });

  it('keeps a planted foot on its turf when a shorter frame interpolates the actor before the snapshot', () => {
    const c = at(0, .6, 7), ground = feet(c);
    const p = { ...held, strideFrame: 0 };
    const fixed = matchPose(look, movement(p, c, 3, ground, project), substep(c, p));
    const marks: number[][] = [];
    for (const dx of [0, 1, 2, 3]) {
      const a = movement(p, c, 3, { x: ground.x - dx, y: ground.y }, aiming);
      const q = matchPose(look, a, substep(c, p));
      // Only the planted ankle follows the offset, in whole 2 px steps.
      expect(Number.isInteger(a.sole![0] / 8)).toBe(true);
      expect(Math.abs(a.sole![0] / 4 - (aimed.x - ground.x + dx))).toBeLessThanOrEqual(1);
      expect(q.near.ankle[0] - a.sole![0]).toBe(fixed.near.ankle[0] - movement(p, c, 3, ground, project).sole![0]);
      expect(q.centre).toEqual(fixed.centre);
      expect(q.carry.wrist).toEqual(fixed.carry.wrist);
      marks.push([ground.x - dx + q.near.ankle[0] / 4, 0]);
    }
    expectSameTurf(marks);
  });

  it('snaps the planted offset to a 2 px grid, bounding the distinct frames a run can ask for', () => {
    const soles = new Set<string>(), exact = new Set<string>();
    for (let direction = 0; direction < 32; direction++) for (const speed of [2, 4.5, 7]) {
      for (let i = 0; i < 96; i++) {
        const c = at(direction * Math.PI / 16, .05 * i, speed);
        const stride = strideFor(c, c, 100);
        const p: PitchPicture = { ...held, ...screenPlayerFacing(c, c), strideFrame: stride, frame: stride % 6 };
        // A sub-pixel world offset stands in for the interpolated actor between snapshots.
        for (const nudge of [0, .3, .7]) {
          const ground = { x: feet(c).x + nudge, y: feet(c).y - nudge };
          const sole = movement(p, c, 100, ground, aiming).sole;
          if (!sole) continue;
          expect(Number.isInteger(sole[0] / 8) && Number.isInteger(sole[1] / 8)).toBe(true);
          expect(Math.abs(sole[0])).toBeLessThanOrEqual(32);
          expect(Math.abs(sole[1])).toBeLessThanOrEqual(16);
          soles.add(sole.join());
          exact.add([Math.round(aimed.x - ground.x), Math.round(aimed.y - ground.y)].join());
        }
      }
    }
    // Nine across by five down at most. Rounding to the nearest pixel gave over three times as many.
    expect(soles.size).toBeLessThanOrEqual(45);
    expect(soles.size * 2).toBeLessThan(exact.size);
  });

  it('keeps legacy six-beat pictures and never stretches a leg across a jump', () => {
    const { odometer: _, ...old } = base;
    const pose = { ...held, strideFrame: strideFor(old, old, 10) };
    expect(plant(old, pose, 10, feet(base), project)).toBeUndefined();
    expect(substep(old, pose)).toBe(0);
    expect(plant(base, pose, 10, { x: 7000, y: 0 }, project)).toBeUndefined();
    expect(plant(base, held, 10, feet(base), project)).toBeUndefined();
  });

  it('blinks for two deterministic idle ticks and breathes without moving the ball or feet', () => {
    const c = { ...base, speed: 0 }, asOf = (tick: number) => movement(held, c, tick, feet(c), project);
    const closed = asOf(87), open = asOf(89);
    expect(closed.blink && asOf(88).blink).toBe(true);
    expect(open.blink).toBeUndefined();
    expect(asOf(87)).toEqual(closed);
    expect(frameKey(person, closed, 0, 44)).not.toBe(frameKey(person, open, 0, 44));
    const still = matchPose(look, asOf(7), 0), dip = matchPose(look, asOf(14), 0);
    expect(still.neck).not.toEqual(dip.neck);
    expect(still.centre).toEqual(dip.centre);
    expect(still.near).toEqual(dip.near);
    for (const facing of ['front', 'side', 'back'] as const) for (const size of [44, 88] as const) {
      const draw = (blink: boolean) => drawFrame(person, { ...held, facing, ...(blink ? { blink: true } : {}) }, 0, size);
      const a = draw(true), b = draw(false);
      const differences = a.data.reduce((n, byte, k) => n + Number(byte !== b.data[k]), 0);
      expect(differences > 0).toBe(facing !== 'back');
      expect(a.opaqueCount()).toBe(b.opaqueCount());
    }
  });

  it('honours both signs of a live jink, with separate keys and the same boot turf through each half', () => {
    const keys = new Set<string>();
    for (const lateral of [-1.6, 1.6]) for (const first of [true, false]) {
      const marks: number[][] = [];
      for (let i = first ? 0 : 4; i < (first ? 4 : 8); i++) {
        const c: PlayerSnap = { ...at(0, .18 * i, 3.6), y: base.y + lateral * i / 8,
          step: { startedTick: 200, untilTick: 208, role: 'carrier', lateral } };
        const state: PitchPicture = { ...held, strideFrame: first ? 0 : 3, movement: lateral < 0 ? 'cutForward' : 'cutBack' };
        const ground = feet(c);
        const p = movement(state, c, 200 + i, ground, project), q = matchPose(look, p, 0);
        const boot = first ? q.near : q.far;
        if (i === 0) keys.add(frameKey(person, p, 0, 88));
        marks.push([ground.x + boot.ankle[0] / 4, ground.y + boot.ankle[1] / 4]);
      }
      expectSameTurf(marks);
    }
    expect(keys.size).toBe(2);
  });
});

describe('carrying through a change of direction', () => {
  it('keeps the ball on the same arm as the view turns through profile and back', () => {
    for (const left of [true, false]) for (const strideFrame of [-1, 0, 3, 7]) {
      for (const from of ['back', 'front'] as const) {
        const at = (facing: PitchPicture['facing']) => hand(person, { ...held, facing, left, strideFrame }, 0);
        const before = at(from), profile = at('side');
        expect(Math.abs(profile.x - before.x)).toBeLessThan(3.5);
        expect(Math.sign(profile.x)).toBe(Math.sign(before.x));
        expect(profile.y).toBe(before.y);
      }
      const pickup = hand(person, { ...held, action: 'dummyHalf', frame: 5, facing: 'side', left }, 0);
      expect(pickup).toEqual(hand(person, { ...held, facing: 'side', left }, 0));
    }
  });

  it('loads, compresses, cuts and exits on the recorded time without a wandering hand', () => {
    for (const lateral of [-1.6, 1.6]) {
      const sample = (i: number) => {
        const c: PlayerSnap = { ...at(0, .28 * i, 5.6), y: base.y + lateral * i / 4,
          step: { startedTick: 156, untilTick: 160, role: 'carrier', lateral } };
        const picture: PitchPicture = { ...held, movement: lateral < 0 ? 'cutForward' : 'cutBack',
          strideFrame: i < 2 ? 0 : 3 };
        const p = movement(picture, c, 156 + i, feet(c), project);
        const q = matchPose(look, p, 0);
        const unchanged = matchPose(look, picture, 0);
        expect(q.centre).toEqual(unchanged.centre);
        expect(q.carry.wrist).toEqual(unchanged.carry.wrist);
        return { p, q };
      };
      const beats = [0, 1, 2, 3].map(sample);
      expect(beats.map(({ p }) => p.jink)).toEqual([0, 1, 2, 3]);
      expect(beats[1]!.q.hip[1]).toBeGreaterThan(beats[3]!.q.hip[1]);
      expect(Math.sign(beats[2]!.q.neck[0] - beats[0]!.q.neck[0])).toBe(-Math.sign(lateral));
      expect(sample(4).p.jink).toBeUndefined();
      expect(sample(1)).toEqual(beats[1]);
      for (const size of [44, 88] as const) {
        const keys = beats.map(({ p }) => frameKey(person, { ...p, sole: [0, 0] }, 0, size));
        expect(new Set(keys).size).toBe(4);
        const pictures = beats.map(({ p }) => drawFrame(person, p, 0, size).data);
        expect(pictures[0]).not.toEqual(pictures[1]);
        expect(pictures[2]).not.toEqual(pictures[3]);
      }
    }
  });

  it('shortens the free arm swing at a jog without losing the grip', () => {
    const sprint = matchPose(look, { ...held, strideFrame: 0 }, 0);
    const jog = matchPose(look, { ...held, strideFrame: 6 }, 0);
    expect(jog.free.wrist[0] - jog.free.shoulder[0]).toBeLessThan(sprint.free.wrist[0] - sprint.free.shoulder[0]);
    expect(jog.centre).toEqual(sprint.centre);
    expect(jog.carry.wrist).toEqual(sprint.carry.wrist);
  });
});
