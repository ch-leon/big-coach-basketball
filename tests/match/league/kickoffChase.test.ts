// The kick-off and drop-out chase: the kicking side runs at the ball while it is in the air
// (up to the 10 m line short of a deep catch; a Short's chasers contest it), and the
// catcher's nearest teammates come in to support him instead of waiting in shape.
import { describe, it, expect } from 'vitest';
import type { Side } from '../../../src/match/core/snapshot';
import type { CallInput } from '../../../src/match/league/calls';
import { regatherChance } from '../../../src/match/league/kickoff';
import { LiveSim } from '../../../src/match/league/live';
import { LIVE } from '../../../src/match/league/live/knobs';
import { sideSheet } from '../../../src/match/balance/measure';

const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
const FULLBACK = 0;
type Call = 'kickoff-short' | 'kickoff-long' | null;
type Kind = 'kickoff' | 'drop-out';

class RestartSim extends LiveSim {
  arrange(kind: Kind, side: Side, secondHalf: boolean): void {
    if (secondHalf) this.ends = -1;
    if (kind === 'kickoff') this.setForKickoff(side);
    else this.startDropOut(side);
  }
}

type Spot = { x: number; y: number };
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** One restart, sampled a quarter of the way through the flight and the tick before it lands. */
function restart(kind: Kind, side: Side, call: Call, secondHalf: boolean, seed: number) {
  const calls: CallInput[] = call ? [{ tick: 1, side, call, restartLane: 'left' }] : [];
  const sim = new RestartSim(sideSheet('H', { rating: 60 }), sideSheet('A', { rating: 60 }), seed, { calls });
  sim.arrange(kind, side, secondHalf);
  while (sim.tick < 1000 && !sim.tickEvents.some((e) => e.kind === kind)) sim.step();
  const flight = sim.snapshot().ball.flight!;
  const to = flight.to;
  const catcher = flight.receiver!;
  const at = () => sim.snapshot().players;
  const kicked = at();
  const early = sim.tick + Math.round((flight.arrivesTick - sim.tick) / 4);
  while (sim.tick < early) sim.step();
  const first = at();
  while (sim.tick < flight.arrivesTick - 1) sim.step();
  const last = at();
  const chase = (ps: typeof last) => ps.filter((p) => p.side === side && p.slot !== FULLBACK).map((p) => gap(p, to)).sort((a, b) => a - b);
  // The chasers still moving the tick before it lands.
  const moving = last.filter((p) => p.side === side && p.slot !== FULLBACK && p.speed > 1).length;
  const support = last.filter((p) => p.side !== side && p.slot !== catcher.slot);
  return {
    to, sim, moving,
    chaseEarly: chase(first), chaseLate: chase(last),
    catcherGap: gap(last.find((p) => p.side !== side && p.slot === catcher.slot)!, to),
    catcherFrom: gap(kicked.find((p) => p.side !== side && p.slot === catcher.slot)!, to),
    // Receiving teammates in support at the catch: within 8 m of it, having come in (or held) since the kick.
    closing: support.filter((p) => {
      const was = kicked.find((q) => q.side === p.side && q.slot === p.slot)!;
      return gap(p, to) < 8 && gap(p, to) <= gap(was, to) + 1;
    }).length,
  };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('the kick-off and drop-out chase', () => {
  const cases: [Kind, Call][] = [
    ['kickoff', null], ['kickoff', 'kickoff-long'], ['kickoff', 'kickoff-short'],
    ['drop-out', null], ['drop-out', 'kickoff-long'], ['drop-out', 'kickoff-short'],
  ];
  it.each(cases)('%s (%s): the kicking side keeps running at the ball and the catcher gets support, both sides, both halves', (kind, call) => {
    for (const side of ['home', 'away'] as const) {
      for (const secondHalf of [false, true]) {
        for (const seed of [1, 2, 3]) {
          const r = restart(kind, side, call, secondHalf, seed);
          const where = `${side} ${secondHalf ? '2nd' : '1st'} half seed ${seed}`;
          // The chase closes on the landing spot through the flight.
          expect(mean(r.chaseLate.slice(0, 5)), where).toBeLessThan(mean(r.chaseEarly.slice(0, 5)) + 0.5);
          expect(mean(r.chaseLate), where).toBeLessThan(mean(r.chaseEarly));
          // Still running as it comes down (before, a kick-off chase had stopped by then), and closed in across the field.
          expect(r.moving, where).toBeGreaterThanOrEqual(4);
          expect(mean(r.chaseLate), where).toBeLessThan(call === 'kickoff-short' ? 14 : kind === 'kickoff' ? 17 : 20);
          if (call === 'kickoff-short') {
            // The Short's chasers go all the way to contest it.
            expect(r.chaseLate[0], where).toBeLessThanOrEqual(LIVE.kickCatchReach + 1);
          } else {
            // A deep catch: the chase arrives on the 10 m line, no closer.
            expect(r.chaseLate[0], where).toBeGreaterThan(LIVE.onsideM - 2);
            expect(r.chaseLate[0], where).toBeLessThan(LIVE.onsideM + 4);
            expect(mean(r.chaseLate.slice(0, 5)), where).toBeLessThan(LIVE.onsideM + 8);
          }
          // The catcher gets under it (a wide drop-out can leave him short: it bounces); two teammates come in behind him.
          if (kind === 'kickoff') expect(r.catcherGap, where).toBeLessThanOrEqual(LIVE.kickCatchReach);
          else expect(r.catcherGap, where).toBeLessThan(Math.max(LIVE.kickCatchReach, r.catcherFrom / 3));
          expect(r.closing, where).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('keeps the Short kick-off contest: about 25% regathered with even sides, within 15–40%', () => {
    expect(regatherChance(60, 60)).toBe(0.25);
    let won = 0, settled = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const calls: CallInput[] = [];
      const sim = new LiveSim(sideSheet('H', { rating: 60 }), sideSheet('A', { rating: 60 }), seed, { calls });
      const kicking = other(sim.inPossession);
      calls.push({ tick: 1, side: kicking, call: 'kickoff-short' });
      while (sim.tick < 2000 && !sim.verdicts[0]) sim.step();
      const v = sim.verdicts[0];
      if (!v || v.how === 'lapsed') continue;
      settled++;
      if (v.how === 'regather') won++;
    }
    expect(settled).toBeGreaterThan(250);
    expect(won / settled).toBeGreaterThan(0.15);
    expect(won / settled).toBeLessThan(0.4);
  }, 120_000);
});
