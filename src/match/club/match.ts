// src/match/club/match.ts — a club fixture on the basketball match. The watched match and the
// headless one build the same sim (`clubFactory`) and read it with the same `clubResult`, so a
// match that is skipped, resumed or never watched ends the same way.
import { MAX_MATCH_TICKS, TICK_S, type MatchSim } from '../core/engine';
import { HoopsSim } from '../hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../hoops/snapshot';
import { gameScore, playerLines, playerOfMatch, shooting, teamTotals, THREES, type PlayerLine } from '../hoops/totals';
import { HOOPS } from '../hoops/knobs';
import { backPage } from '../hoops/words/report';
import { shotMarks } from '../hoops/shots';
import { paperNames } from '../hoops/words/teamNames';
import type { MatchEvent, MatchInjury, MatchResult, PlayerBox, TeamBox, TeamSheet } from '../../sim/events';
import { makeRng } from '../../utils/rng';
import { hoopsSides, type DifficultyEdge, type HoopsSides } from './sheets';
import type { CallInput, PlanInput } from './plans';

export interface ClubMatchOptions {
  seed: number;
  /** × the injury chance (the difficulty's). */
  injuryRate?: number;
  difficultyEdge?: DifficultyEdge;
  /** Plan changes made during the match, in tick order. */
  plans?: readonly PlanInput[];
  /** Timeouts and live calls he made. */
  calls?: readonly CallInput[];
}

/** The match, with the coach's plan changes made on the ticks he made them. `plans` and `calls` are read live, so one can be added as it is played. */
export class ClubSim implements MatchSim<HoopsSnapshot> {
  readonly sim: HoopsSim;
  private readonly plans: readonly PlanInput[];

  constructor(sides: HoopsSides, seed: number, plans: readonly PlanInput[] = [], calls: readonly CallInput[] = []) {
    this.sim = new HoopsSim(sides.home, sides.away, seed, calls);
    this.plans = plans;
  }
  get tick(): number { return this.sim.tick; }
  get finished(): boolean { return this.sim.finished; }
  step(): void {
    for (const p of this.plans) if (p.tick === this.sim.tick) this.sim.state.plan[p.side] = { ...p.tactics };
    this.sim.step();
  }
  snapshot(): HoopsSnapshot { return this.sim.snapshot(); }
}

export const clubFactory = (sides: HoopsSides, plans?: readonly PlanInput[], calls?: readonly CallInput[]) => (seed: number): ClubSim => new ClubSim(sides, seed, plans, calls);

/** Play a fixture with nobody watching. */
export function runMatch(home: TeamSheet, away: TeamSheet, opts: ClubMatchOptions): MatchResult {
  const sides = hoopsSides(home, away, opts.difficultyEdge, opts.injuryRate);
  const sim = new ClubSim(sides, opts.seed, opts.plans, opts.calls);
  const events: HoopsEvent[] = [];
  while (!sim.finished) {
    if (sim.tick >= MAX_MATCH_TICKS) throw new Error(`Match did not finish in ${MAX_MATCH_TICKS} ticks (seed ${opts.seed})`);
    sim.step();
    events.push(...sim.sim.state.events);
  }
  return clubResult(home, away, sides, opts, events, sim.snapshot());
}

/** What goes into the club's log: the plays a report, a ticker or a mission can use. */
const KINDS: Partial<Record<HoopsEvent['kind'], MatchEvent['kind']>> = {
  'tip-off': 'tip-off', 'quarter-start': 'quarter-start', 'quarter-end': 'quarter-end', make: 'basket', rebound: 'rebound',
  steal: 'steal', block: 'block', turnover: 'turnover', foul: 'foul', 'foul-out': 'foul-out', injury: 'injury', end: 'full-time',
};

/** Game clock elapsed at `tick`, in seconds, from the snapshots' own clock when there is one. */
export function matchClock(snap: Pick<HoopsSnapshot, 'clock'>): number {
  const { quarter, quarters, game } = snap.clock;
  const { quarter: length, overtime } = HOOPS.clock;
  return quarter <= quarters ? quarter * length - game : quarters * length + (quarter - quarters) * overtime - game;
}

/** The club's events from the sim's. Points carry the score as it stood after them. */
export function clubEvents(home: TeamSheet, away: TeamSheet, sides: HoopsSides, events: readonly HoopsEvent[]): MatchEvent[] {
  const score = { home: 0, away: 0 };
  const id = { home: home.clubId, away: away.clubId };
  let quarter = 1;
  const who = (man: number | undefined): Pick<MatchEvent, 'player' | 'playerId'> => {
    const m = man === undefined ? undefined : sides.men[man];
    if (!m) return {};
    return { player: m.entry?.name ?? m.sheet.name, ...(m.entry?.id ? { playerId: m.entry.id } : {}) };
  };
  const out: MatchEvent[] = [];
  for (const e of events) {
    if (e.quarter) quarter = e.quarter;
    const kind = KINDS[e.kind];
    if (!kind) continue;
    const row: MatchEvent = { t: Math.round(e.tick * TICK_S), quarter, kind, teamId: id[e.side], ...who(e.man) };
    if (e.kind === 'make') {
      score[e.side] += e.points!;
      row.points = e.points!;
      row.score = [score.home, score.away];
      if (e.dunk) row.detail = 'dunk';
      else if (e.free) row.detail = 'free-throw';
      else if (e.fast) row.detail = 'fast-break';
      if (e.assist !== undefined) row.assist = who(e.assistMan);
    } else if (e.detail) row.detail = e.detail;
    if (e.kind === 'quarter-end' || e.kind === 'end') row.score = [score.home, score.away];
    out.push(row);
  }
  return out;
}

/** Weeks out for a man hurt in the match: the odds of each. */
export const INJURY_WEEKS: readonly (readonly [number, number])[] = [[1, 0.45], [2, 0.25], [3, 0.14], [4, 0.08], [6, 0.05], [8, 0.03]];

/** The men the match says were hurt, and for how long: a roll for each off the match's seed. */
function injuriesOf(sides: HoopsSides, ids: Record<'home' | 'away', string>, end: HoopsSnapshot, seed: number): MatchInjury[] {
  const rng = makeRng((seed ^ 0x2b8e6f11) >>> 0);
  return sides.men.flatMap((m, i): MatchInjury[] => {
    // The same rolls whoever was hurt, so one man never changes another's luck.
    let left = rng.next(), weeks = 1;
    if (!m.entry || !end.men[i]!.hurt) return [];
    for (const [w, odds] of INJURY_WEEKS) { weeks = w; left -= odds; if (left < 0) break; }
    return [{ teamId: ids[m.side], playerName: m.entry.name, ...(m.entry.id ? { playerId: m.entry.id } : {}), weeks }];
  });
}

/**
 * The Monday back page on the match, numbered by its seed. An upset goes by the starters on paper,
 * before any difficulty edge. A side with a volunteer in its five has no fair rating (the club's
 * leaves him out), so nobody is called the favourite.
 */
function paper(sides: HoopsSides, seed: number, events: readonly HoopsEvent[], end: HoopsSnapshot, lines: readonly PlayerLine[], best: PlayerLine): NonNullable<MatchResult['page']> {
  const rated = sides.men.every((m) => !m.starter || m.entry);
  const told = backPage({
    events, lines, best, score: end.score, periods: end.periods, quarters: end.clock.quarters,
    men: end.men.map((m) => ({ ...m, name: m.name || `Number ${m.num}` })),
    teams: paperNames(end.teams), ratings: rated ? { home: sides.home.rating, away: sides.away.rating } : undefined,
  }, seed);
  return { headline: told.headline.text, story: told.story.map((s) => s.text) };
}

/** The finished match as the club keeps it. */
export function clubResult(home: TeamSheet, away: TeamSheet, sides: HoopsSides, opts: Pick<ClubMatchOptions, 'seed'>,
  events: readonly HoopsEvent[], end: HoopsSnapshot): MatchResult {
  const ids = { home: home.clubId, away: away.clubId };
  const lines = playerLines(events, sides.men.map((m, id) => ({ id, side: m.side })));
  const best = playerOfMatch(lines, end.score);
  const players = lines.map((l, i): PlayerBox => {
    const m = sides.men[i]!;
    const { id: _man, side, ...box } = l;
    return { teamId: ids[side], name: m.entry?.name ?? m.sheet.name, ...(m.entry?.id ? { playerId: m.entry.id } : {}),
      position: m.sheet.pos, num: m.sheet.num, starter: m.starter, seconds: Math.round(end.men[i]!.played), ...box, score: gameScore(l),
      ...(best.id === l.id ? { best: true as const } : {}) };
  });
  const totals = teamTotals(events);
  const team = (side: 'home' | 'away'): TeamBox => {
    const t = totals[side], all = shooting(t), threes = shooting(t, THREES);
    return { shotsMade: all.made, shotsTaken: all.taken, threesMade: threes.made, threesTaken: threes.taken, freeMade: t.freeMade, freeTaken: t.freeTaken,
      rebounds: t.offReb + t.defReb, offensiveRebounds: t.offReb, assists: t.assists, steals: t.steals, blocks: t.blocks, turnovers: t.turnovers, fouls: t.fouls };
  };
  return {
    homeScore: end.score.home, awayScore: end.score.away,
    periods: { home: [...end.periods.home], away: [...end.periods.away] },
    events: clubEvents(home, away, sides, events),
    players, stats: { home: team('home'), away: team('away') },
    injuries: injuriesOf(sides, ids, end, opts.seed),
    shots: shotMarks(events),
    // A hand-edited save can hold a blank club name, which the paper can't print.
    ...(home.name.trim() && away.name.trim() ? { page: paper(sides, opts.seed, events, end, lines, best) } : {}),
  };
}
