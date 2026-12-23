// src/match/hoops/runMatch.ts — a whole match with nobody watching (spec §0, §13): two sheets and a
// seed in, the result out. M2's part of the contract: the score, the score by quarter,
// the event log and the totals. M7 fills in the rest.
import { MAX_MATCH_TICKS } from '../core/engine';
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
  /** Ticks played, stoppages included. */
  ticks: number;
}

export function runMatch(home: HoopsTeamSheet, away: HoopsTeamSheet, opts: { seed: number }): HoopsResult {
  const sim = new HoopsSim(home, away, opts.seed);
  const events: HoopsEvent[] = [];
  while (!sim.finished) {
    if (sim.tick >= MAX_MATCH_TICKS) throw new Error(`Match did not finish in ${MAX_MATCH_TICKS} ticks (seed ${opts.seed})`);
    sim.step();
    events.push(...sim.state.events);
  }
  const { score, periods, players, tick } = sim.state;
  return {
    seed: opts.seed,
    score: { ...score },
    periods: { home: [...periods.home], away: [...periods.away] },
    events,
    totals: teamTotals(events),
    players: playerLines(events, players),
    ticks: tick,
  };
}
