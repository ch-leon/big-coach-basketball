import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { standContact } from '../../../src/art/prototype/contact';
import { appearanceFor } from '../../../src/art/prototype/player';
import type { Point } from '../../../src/art/prototype/tackle';
import { caseDefinition, caseSnapshot, contactCaseAt } from '../../../src/labs/art/contactCases';
import { collisionBallArm, collisionWeight } from '../../../src/labs/art/trial/collisions';
import { drawPair, pairPose } from '../../../src/labs/art/trial/duo';
import { uniform } from '../../../src/labs/art/trial/frame';
import { hold } from '../../../src/labs/art/trial/hold';
import type { ContactPlayer } from '../../../src/match/core/snapshot';
import { BUMP_TICKS, contactLayout } from '../../../src/match/view/contactLayout';

const heavy = uniform('home', 'first', buildKit(0x263363, 0xdb1071, 'v'), { ...appearanceFor('first', 'prop'), stature: 2 });
const light = uniform('away', 'second', buildKit(0x5f1925, 0xeeeeee, 'hoops'), { ...appearanceFor('second', 'winger'), stature: -1 });
const wear = (p: ContactPlayer) => p.side === 'home' ? heavy : light;
const look = (p: ContactPlayer) => wear(p).look;
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const differentPixels = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((n, v, i) => n + Number(v !== b[i]), 0);

type Collision = 'dominant' | 'bump' | 'break';
function frame(id: Collision, age: number, variation = 0, left = false) {
  const tick = caseDefinition(id).end + age;
  const snap = caseSnapshot(id, tick, variation);
  const state = contactCaseAt(id, (tick + .01) / 20, variation).state;
  if (!state) return;
  const raw = contactLayout(state, snap.players.map(p => ({
    player: { ...p, who: p.who! }, x: 300 + (p.x - 50) * (left ? -16 : 16), y: 200 + (p.slot % 4) * 1.5,
  })), left);
  if (!raw) return;
  const stage = (reduced: boolean) => hold(raw, state, player => {
    const p = snap.players.find(p => p.who === player.who)!;
    return { person: wear(player), player: p, picture: {
      who: player.who, action: 'carry', facing: 'front', left, frame: 0, possession: player.side === 'home',
    } };
  }, left ? -1 : 1, reduced);
  const layout = stage(false);
  return { raw, layout, reduced: stage(true), pose: pairPose(layout.pose, wear, 88), state };
}

describe('default chibi collision outcomes', () => {
  it('folds the hit carrier backward with his boots coming off the ground', () => {
    for (const variation of [0, 1, 2]) {
      const hit = frame('dominant', 1, variation)!;
      const { carrier } = hit.pose;
      expect(hit.layout.pose.collision?.kind).toBe('dominant');
      expect(carrier.pose.shoulder[0]).toBeLessThan(carrier.pose.hip[0] - 9);
      expect(carrier.tilt).toBeLessThan(-70);
      expect(Math.max(carrier.pose.foot[1], carrier.pose.farFoot[1])).toBeLessThan(Math.max(hit.raw.pose.carrier.pose.foot[1], hit.raw.pose.carrier.pose.farFoot[1]) - 1);
      expect(frame('dominant', 7, variation)!.layout.pose.collision).toBeUndefined();
    }
  });

  it('loads the shoulder then throws the bumped defender away from a prop', () => {
    for (const variation of [0, 1]) {
      const side = variation === 1 ? -1 : 1;
      const load = frame('bump', 1, variation)!;
      const peak = frame('bump', 3, variation)!;
      const beaten = peak.pose.defenders[0]!;
      expect(load.layout.pose.collision?.kind).toBe('bump');
      expect((load.pose.carrier.pose.shoulder[0] - load.pose.carrier.pose.hip[0]) * side).toBeGreaterThan(4);
      expect((beaten.pose.shoulder[0] - beaten.pose.hip[0]) * side).toBeGreaterThan(9);
      expect(beaten.tilt * side).toBeGreaterThan(70);
      expect(beaten.grip).toBe(0);
      expect(frame('bump', BUMP_TICKS)).toBeUndefined();
    }
  });

  it('pulls both tacklers along before their grips slip and the runner tears clear', () => {
    const holding = frame('break', -1)!;
    const dragging = frame('break', 0)!;
    const release = frame('break', 3)!;
    expect(holding.layout.pose.collision).toBeUndefined();
    expect(dragging.layout.pose.collision?.kind).toBe('break');
    expect(dragging.state.joined.length).toBe(2);
    expect(dragging.pose.defenders.every(d => d.grip > .8)).toBe(true);
    for (const d of dragging.pose.defenders) {
      expect(Math.min(...d.arms.map(a => gap(a.hand, dragging.pose.carrier.pose.hip)))).toBeLessThan(5);
    }
    expect(release.pose.defenders.every(d => d.grip < .15)).toBe(true);
    expect(release.pose.carrier.pose.shoulder[0]).toBeGreaterThan(release.pose.carrier.pose.hip[0] + 8);
    expect(release.pose.carrier.arms[0]!.hand[1]).toBeLessThan(release.pose.carrier.pose.shoulder[1] - 3);
    expect(frame('break', BUMP_TICKS)).toBeUndefined();
  });

  it.each([false, true])('paints one oval still attached to the carrier with left=%s', left => {
    for (const id of ['dominant', 'bump', 'break'] as const) for (const age of [0, 1, 3, 6]) {
      const { raw, layout, reduced, pose, state } = frame(id, age, 0, left)!;
      const finish = layout.pose.collision!;
      expect(layout.feet).toBe(raw.feet);
      expect(pose.owner).toBe(state.contact.carrier);
      expect(pose.defenders.map(d => d.player)).toEqual(state.joined.map(d => d.player));
      expect(pairPose(layout.pose, wear, 44)).toEqual(standContact(layout.pose, look));
      expect(reduced.pose.collision).toBeUndefined();
      expect(pairPose(reduced.pose, wear, 88)).toEqual(standContact(reduced.pose, look));
      const grip = collisionBallArm(pose.carrier, pose.ball, collisionWeight(finish, true));
      expect(grip.hand[0]).toBeCloseTo(pose.ball[0] + 1.25);
      expect(grip.hand[1]).toBeCloseTo(pose.ball[1] + 5);
      for (const arm of [grip, ...pose.carrier.arms, ...pose.defenders.flatMap(d => d.arms)]) {
        expect(gap(arm.shoulder, arm.elbow)).toBeLessThanOrEqual(5.001);
        expect(gap(arm.elbow, arm.hand)).toBeLessThanOrEqual(5.001);
      }
      const facing = left ? 'back' : 'front';
      const rendered = drawPair(layout.pose, wear, facing, left, 88).data;
      const withoutBall = drawPair(layout.pose, wear, facing, left, 88, false).data;
      expect(differentPixels(rendered, withoutBall)).toBeGreaterThan(20);
      expect(differentPixels(rendered, drawPair(reduced.pose, wear, facing, left, 88).data)).toBeGreaterThan(100);
    }
  });
});
