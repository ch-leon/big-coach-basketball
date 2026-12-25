// src/match/hoops/highlights/record.ts — a match played out with nobody watching, kept as
// what the highlights are picked from: every event, and the clock and the score as each
// one left them. It runs a sim of its own from the same seed, so the one on screen is
// not touched and will play the very same match.
import { MAX_MATCH_TICKS, type SimFactory } from '../../core/engine';
import type { Side } from '../court';
import type { Position } from '../sheets';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';

/** The clock and the score on a tick, once its events have happened. */
export interface Mark {
  tick: number;
  quarter: number;
  /** Seconds left in the quarter. */
  game: number;
  score: Record<Side, number>;
}

export interface MatchRecord {
  events: readonly HoopsEvent[];
  /** One for each tick an event names, in order. A coach's call names the tick it was made on, the one before the step that takes it. */
  marks: readonly Mark[];
  /** Quarters in the match, how many periods were played (more, with overtime), and the tick it ended on. */
  quarters: number;
  periods: number;
  ticks: number;
  /** Each of the twenty's position, by `man`. */
  pos: readonly Position[];
}

export function recordMatch(factory: SimFactory<HoopsSnapshot>, seed: number): MatchRecord {
  const sim = factory(seed);
  const events: HoopsEvent[] = [];
  const marks: Mark[] = [];
  let s = sim.snapshot();
  while (!sim.finished) {
    if (sim.tick >= MAX_MATCH_TICKS) throw new Error(`Match did not finish in ${MAX_MATCH_TICKS} ticks (seed ${seed})`);
    sim.step();
    s = sim.snapshot();
    if (!s.events.length) continue;
    events.push(...s.events);
    for (const { tick } of s.events) {
      if (marks.length && marks[marks.length - 1]!.tick >= tick) continue;
      marks.push({ tick, quarter: s.clock.quarter, game: s.clock.game, score: s.score });
    }
  }
  return { events, marks, quarters: s.clock.quarters, periods: s.clock.quarter, ticks: s.tick, pos: s.men.map((m) => m.pos) };
}
