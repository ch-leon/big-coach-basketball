import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { uniform } from '../../../src/labs/art/trial/frame';
import { missFrame, reactionFor, type Reaction } from '../../../src/labs/art/trial/miss';
import { drawMiss } from '../../../src/labs/art/trial/missEffects';
import { missedPose } from '../../../src/labs/art/trial/missPose';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import { Runner } from '../../../src/match/core/engine';
import type { MissSnap } from '../../../src/match/core/snapshot';
import { labSheet } from '../../../src/match/lab/sheets';
import { LiveSim } from '../../../src/match/league/live';

const event: MissSnap = {
  tick: 100, move: 'step', x: 38, y: 20, approachX: 6, approachY: -2,
  runX: 1, runY: 0, carrier: { side: 'away', slot: 3, who: 'runner' },
  speed: 6, special: false, consecutive: false,
};
const origin = () => ({ x: 200, y: 100 });
const actual = { x: 182, y: 110 };
const person = uniform('home', 'first', buildKit(0x263363, 0xdb1071, 'v'), appearanceFor('first', 'prop'));

function choices(move: MissSnap['move'], options: Partial<MissSnap> = {}) {
  const result = new Map<Reaction, MissSnap>();
  for (let tick = 0; tick < 1024; tick++) {
    const m = { ...event, move, tick, ...options };
    result.set(reactionFor(m), m);
  }
  return result;
}

describe('live sidesteps and fends', () => {
  it.each(['step', 'fend'] as const)('keeps highlights out of an ordinary %s', move => {
    const normal = move === 'step' ? ['dive', 'sprawl', 'skid', 'knee'] : ['toss', 'bounce', 'stagger', 'sit'];
    const extra = move === 'step' ? ['boot', 'crater', 'glass'] : ['crater', 'glass'];
    expect([...choices(move).keys()].sort()).toEqual(normal.sort());
    for (const eligible of [{ special: true }, { consecutive: true }, { speed: 8 }]) {
      expect([...choices(move, eligible).keys()].sort()).toEqual([...normal, ...extra].sort());
    }
  });

  it('follows a chasing or oncoming defender through the reach and landing, including mirrored views', () => {
    for (const m of choices('step', { consecutive: true }).values()) {
      for (const direction of [-1, 1]) for (const mirror of [-1, 1]) {
        // The runner is travelling right. The tackle must not automatically go left.
        const chase = { ...m, approachX: direction * 6, approachY: 0 };
        for (const age of [1, 4, 8]) {
          const f = missFrame(chase, chase.tick + age, mirror, actual, origin)!;
          expect(f.left).toBe(direction * mirror < 0);
          expect((f.x - origin().x) * direction * mirror).toBeGreaterThan(0);
          expect(f.back).toBe(direction < 0);
        }
      }
    }
  });

  it('pushes the fended defender away from the palm and hands every pose back to the live player', () => {
    for (const move of ['step', 'fend'] as const) for (const m of choices(move, { special: true }).values()) {
      const at = (t: number) => missFrame(m, m.tick + t, 1, actual, origin);
      expect(at(-1)).toBeUndefined();
      if (move === 'fend') expect(at(6)).toMatchObject({ left: true, x: expect.any(Number) });
      expect(at(6)!.x).toBeGreaterThan(origin().x);
      const frames = Array.from({ length: 25 }, (_, i) => at(i));
      const end = frames.findIndex(p => !p);
      expect(end).toBeGreaterThan(12);
      expect(at(end - .01)).toMatchObject({ ...actual, ground: false });
      const hit = at(7)!;
      const pixels = drawMiss(person, hit);
      expect(pixels.data.some(v => v !== 0)).toBe(true);
      expect(drawMiss(person, at(7)!).data.every((v, i) => v === pixels.data[i])).toBe(true);
      if (hit.reaction === 'boot') {
        expect(missedPose(hit).pose.near.sockOnly).toBe(true);
        expect(missedPose(at(end - 1)!).pose.near.sockOnly).toBe(false);
      }
    }
  });

  it('varies the carrier without shifting the oval or either plant', () => {
    for (const action of ['carry', 'fend'] as const) {
      const picture: PitchPicture = { who: 'runner', possession: true, facing: 'front', left: false,
        action, frame: 3, ...(action === 'carry' ? { jink: 2, movement: 'cutForward' } : {}) };
      const normal = matchPose(person.look, picture, 0);
      const low = matchPose(person.look, { ...picture, lowEscape: true }, 0);
      expect(low.free.wrist).not.toEqual(normal.free.wrist);
      expect(low.centre).toEqual(normal.centre);
      expect(low.near.ankle).toEqual(normal.near.ankle);
      expect(low.far.ankle).toEqual(normal.far.ankle);
    }
  });

  it('reconstructs a real contest from a seek and clears the miss within 24 ticks', () => {
    const home = labSheet('rival-reapers'), away = labSheet('rival-wolves');
    const runner = new Runner(seed => new LiveSim(home, away, seed), 1);
    runner.skipUntil(s => s.players.some(p => p.miss?.tick === s.tick));
    const loser = runner.cur.players.find(p => p.miss);
    expect(loser).toBeDefined();
    const miss = loser!.miss!;
    const current = () => runner.cur.players.find(p => p.side === loser!.side && p.slot === loser!.slot);
    expect(Math.hypot(miss.approachX, miss.approachY)).toBeGreaterThan(0);
    expect(runner.cur.events.find(e => e.kind === miss.move)?.duel?.loser.slot).toBe(loser!.slot);
    runner.seek(miss.tick + 24);
    expect(current()?.miss).toBeUndefined();
    runner.seek(miss.tick + 4);
    expect(current()?.miss).toEqual(miss);
  });
});
