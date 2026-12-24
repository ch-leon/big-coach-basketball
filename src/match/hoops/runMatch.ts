// src/match/hoops/runMatch.ts — a whole match with nobody watching (spec §0, §13): two sheets and a
// seed in, the result out. M2's part of the contract: the score, the score by quarter,
// the event log and the totals. M7 fills in the rest.
import { MAX_MATCH_TICKS, TICK_S } from '../core/engine';
import type { Side } from './court';
import type { HoopsTeamSheet } from './sheets';
import { HoopsSim } from './sim';
import type { HoopsEvent } from './snapshot';
import { playerLines, teamTotals, type PlayerLine, type TeamTotals } from './totals';

export interface HoopsResult {
  seed: number;
  score: Record<Side, number>;
  periods: Record<Side, number[]>;
  events: HoopsEvent[];
  totals: Record<Side, TeamTotals>;
  players: PlayerLine[];
  /** Each man's legs at the end and his seconds on the floor. */
  men: { id: number; side: Side; starter: boolean; legs: number; played: number }[];
  /** Who was hurt, in order: the man's id, and the quarter it was in. */
  injuries: { id: number; side: Side; quarter: number }[];
  /** The legs of the men on the floor, averaged over the match. */
  legs: Record<Side, number>;
  /** Ticks played, stoppages included. */
  ticks: number;
}

/** Legs are looked at this often, ticks. */
const LEGS_EVERY = 20;

export function runMatch(home: HoopsTeamSheet, away: HoopsTeamSheet, opts: { seed: number }): HoopsResult {
  const sim = new HoopsSim(home, away, opts.seed);
  const events: HoopsEvent[] = [];
  const legs = { n: 0, home: 0, away: 0 };
  while (!sim.finished) {
    if (sim.tick >= MAX_MATCH_TICKS) throw new Error(`Match did not finish in ${MAX_MATCH_TICKS} ticks (seed ${opts.seed})`);
    sim.step();
    events.push(...sim.state.events);
    if (sim.tick % LEGS_EVERY === 0 && sim.state.clock.running) {
      legs.n++;
      for (const p of sim.state.players) legs[p.side] += p.man.legs / 5;
    }
  }
  const { score, periods, men, tick } = sim.state;
  return {
    seed: opts.seed,
    score: { ...score },
    periods: { home: [...periods.home], away: [...periods.away] },
    events,
    totals: teamTotals(events),
    players: playerLines(events, men),
    men: men.map((m) => ({ id: m.id, side: m.side, starter: m.place < 5, legs: m.legs, played: m.played * TICK_S })),
    injuries: events.filter((e) => e.kind === 'injury').map((e) => ({ id: e.man!, side: e.side, quarter: e.quarter! })),
    legs: { home: legs.home / legs.n, away: legs.away / legs.n },
    ticks: tick,
  };
}
