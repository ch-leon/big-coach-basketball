import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CENTRE, FOOT } from '../../../src/art/prototype/player';
import { CARRIERS, referenceLook } from '../../../src/labs/art/chibi/identity';
import { drawCarry } from '../../../src/labs/art/chibi/carry';
import { uniform } from '../../../src/labs/art/trial/frame';
import { movement } from '../../../src/labs/art/trial/plant';
import { matchPose, substep } from '../../../src/labs/art/trial/pose';
import type { PlayerSnap, Side } from '../../../src/match/core/snapshot';
import { playerPicture } from '../../../src/match/view/playerPicture';
import { toFieldPt } from '../../../src/match/core/field';
import { fieldOffsetX, fieldToWorldPoint } from '../../../src/scenes/matchField';
import { expectSameTurf } from './turf';

const prop = CARRIERS[1];
const kit = buildKit(0x19304d, 0xef3146, 'v');
const project = (fx: number, fy: number) => fieldToWorldPoint(fx, fy, fieldOffsetX());
const ground = (p: PlayerSnap) => {
  const field = toFieldPt(p), at = project(field.fx, field.fy);
  return { x: Math.round(at.x), y: Math.round(at.y) };
};
const person = (side: Side) => uniform(side, prop.id, kit, referenceLook(prop.id, prop.position));

function transition(side: Side, direction: -1 | 1) {
  const slot = 0, holder = { side, slot };
  const before: PlayerSnap = {
    side, slot, who: prop.id, x: 48, y: 32, pose: 'run', speed: 1,
    headX: direction, headY: 0, odometer: .4,
  };
  const previous: PlayerSnap = { ...before, x: before.x + direction * .1, odometer: .5 };
  const current: PlayerSnap = { ...previous, x: previous.x + direction * .07, odometer: .57, speed: .4, pose: 'idle' };
  const tick = 121;
  const last = playerPicture(previous, before, tick - 1, holder, 1);
  const braking = playerPicture(current, previous, tick, holder, 1);
  return { previous, current, tick, holder, last, braking };
}

describe('stopping a carrying runner', () => {
  it.each((['home', 'away'] as const).flatMap(side => ([-1, 1] as const).map(direction => [side, direction] as const)))(
    'plants the last braking support in the same turf for %s heading %s and settles the ball hand', (side, direction) => {
      const { previous, current, tick, holder, last, braking } = transition(side, direction);
      expect(braking).toMatchObject({ action: 'carry', movement: 'brake', strideFrame: -1, possession: true });
      expect(last.strideFrame).toBeGreaterThanOrEqual(0);

      const cast = person(side);
      const movingSnap = { ...current, speed: .7, pose: 'run' };
      const movingBrake = playerPicture(movingSnap, previous, tick, holder, 1);
      expect(movingBrake).toMatchObject({ action: 'carry', movement: 'brake', possession: true });
      const compact = movement(movingBrake, movingSnap, tick, ground(movingSnap), project);
      expect(compact.sole).toBeDefined();
      const supported = (movingBrake.strideFrame ?? -1) < 3 ? 'near' : 'far';
      expect(compact.stop).toBeUndefined();

      const stop = movement(braking, current, tick, ground(current), project);
      expect(stop.sole).toBeDefined();
      expect(stop.stop).toBe(supported);
      expect(stop.strideFrame).toBe(-1);
      const stoppedPose = matchPose(cast.look, stop, substep(current, stop));
      const stopFoot = stoppedPose[supported];
      expect(stopFoot.angle).toBe(0);

      // A fractional actor position changes the local offset by the opposite amount,
      // leaving the same boot within a pixel of the same projected pitch point.
      const mark = (feet: { x: number; y: number }, pose: typeof stoppedPose) => {
        const boot = pose[supported];
        return [feet.x + (boot.ankle[0] / 4 - CENTRE) * (stop.left ? -1 : 1), feet.y + boot.ankle[1] / 4 - FOOT];
      };
      const marks = [mark(ground(current), stoppedPose)];
      for (const [dx, dy] of [[.25, .5], [1.5, -.25], [-2.75, 1.25]]) {
        const feet = { x: ground(current).x + dx, y: ground(current).y + dy };
        const fractional = movement(braking, current, tick, feet, project);
        expect(fractional.stop).toBe(stop.stop);
        marks.push(mark(feet, matchPose(cast.look, fractional, substep(current, fractional))));
      }
      expectSameTurf(marks);

      const stopArt = drawCarry(cast.look, {
        resolution: 44, pose: stoppedPose, kit, facing: stop.facing, left: stop.left, possession: stop.possession,
      });
      const settledSnap = { ...current, speed: .4, pose: 'idle' };
      const settled = playerPicture(settledSnap, current, tick + 1, holder, 1);
      expect(settled.action).toBe('carry');
      expect(settled.movement).toBeUndefined();
      const still = movement(settled, settledSnap, tick + 1, ground(settledSnap), project);
      expect(still.stop).toBeUndefined();
      const settledPose = matchPose(cast.look, still, substep(settledSnap, still));
      const settledArt = drawCarry(cast.look, {
        resolution: 44, pose: settledPose, kit, facing: settled.facing, left: settled.left, possession: settled.possession,
      });
      expect(stopArt.anchors.heldBall).toEqual(settledArt.anchors.heldBall);
      expect(stopArt.anchors.carryingHand).toEqual(settledArt.anchors.carryingHand);
    },
  );

  it('keeps the last brake support visible with no ball holder', () => {
    const look = referenceLook(prop.id, prop.position);
    for (const direction of [-1, 1] as const) {
      const { previous, current, tick } = transition('home', direction);
      const braking = playerPicture(current, previous, tick, null, 1);
      expect(braking).toMatchObject({ action: 'idle', movement: 'brake', possession: false });
      expect(braking.strideFrame).toBeUndefined();
      const stop = movement(braking, current, tick, ground(current), project);
      expect(stop.sole).toBeDefined();
      expect(['near', 'far']).toContain(stop.stop);
      expect(matchPose(look, stop, substep(current, stop))[stop.stop!].angle).toBe(0);
      const settled = playerPicture(current, current, tick + 1, null, 1);
      expect(settled.movement).toBeUndefined();
      expect(movement(settled, current, tick + 1, ground(current), project).stop).toBeUndefined();
    }
  });

  it('does not invent a final support from a legacy recording without odometer distance', () => {
    const { previous, current, tick, holder } = transition('home', 1);
    const { odometer: _previous, ...legacyPrevious } = previous;
    const { odometer: _current, ...legacyCurrent } = current;
    const braking = playerPicture(legacyCurrent, legacyPrevious, tick, holder, 1);
    const stop = movement(braking, legacyCurrent, tick, ground(legacyCurrent), project);
    expect(stop.movement).toBe('brake');
    expect(stop.stop).toBeUndefined();
    expect(stop.sole).toBeUndefined();

    const settled = playerPicture(legacyCurrent, legacyCurrent, tick + 1, holder, 1);
    const still = movement(settled, legacyCurrent, tick + 1, ground(legacyCurrent), project);
    expect(still.stop).toBeUndefined();
    expect(still.sole).toBeUndefined();
  });
});
