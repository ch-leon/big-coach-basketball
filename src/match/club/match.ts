// src/match/club/match.ts — a club fixture on the basketball match. The watched match and the
// headless one build the same sim (`clubFactory`) and read it with the same `clubResult`, so a
// match that is skipped, resumed or never watched ends the same way.
import { MAX_MATCH_TICKS, TICK_S, type MatchSim } from '../core/engine';
import { HoopsSim } from '../hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../hoops/snapshot';
import { gameScore, playerLines, playerOfMatch, shooting, teamTotals, THREES, type PlayerLine } from '../hoops/totals';
import { HOOPS } from '../hoops/knobs';
import { backPage } from '../hoops/words/report';
import { paperNames } from '../hoops/words/teamNames';
import type { MatchEvent, MatchInjury, MatchResult, PlayerBox, TeamBox, TeamSheet } from '../../sim/events';
import { makeRng } from '../../utils/rng';
import { hoopsSides, type DifficultyEdge, type HoopsSides } from './sheets';
import type { PlanInput } from './plans';

export interface ClubMatchOptions {
  seed: number;
  /** × the injury chance (the difficulty's). */
  injuryRate?: number;
  difficultyEdge?: DifficultyEdge;
  /** Plan changes made during the match, in tick order. */
  plans?: readonly PlanInput[];
}

/** The match, with the coach's plan changes made on the ticks he made them. `plans` is read live, so a change can be added as it is played. */
export class ClubSim implements MatchSim<HoopsSnapshot> {
  readonly sim: HoopsSim;
  private readonly plans: readonly PlanInput[];

  constructor(sides: HoopsSides, seed: number, plans: readonly PlanInput[] = []) {
    this.sim = new HoopsSim(sides.home, sides.away, seed);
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

export const clubFactory = (sides: HoopsSides, plans?: readonly PlanInput[]) => (seed: number): ClubSim => new ClubSim(sides, seed, plans);

/** Play a fixture with nobody watching. */
export function runMatch(home: TeamSheet, away: TeamSheet, opts: ClubMatchOptions): MatchResult {
  const sides = hoopsSides(home, away, opts.difficultyEdge);
  const sim = new ClubSim(sides, opts.seed, opts.plans);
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
  steal: 'steal', block: 'block', turnover: 'turnover', foul: 'foul', 'foul-out': 'foul-out', end: 'full-time',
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

/** Injuries (the match has none of its own): a chance for each man by his minutes and his risk, off the match's seed. */
export const INJURY = {
  /** The chance for a man of risk 20 who plays the whole match. */
  chance: 0.022,
  /** Weeks out: the odds of each. */
  weeks: [[1, 0.45], [2, 0.25], [3, 0.14], [4, 0.08], [6, 0.05], [8, 0.03]] as readonly (readonly [number, number])[],
};

function rollInjuries(sides: HoopsSides, ids: Record<'home' | 'away', string>, share: readonly number[], seed: number, rate: number): MatchInjury[] {
  const rng = makeRng((seed ^ 0x1f7a5c3d) >>> 0);
  const out: MatchInjury[] = [];
  sides.men.forEach((m, i) => {
    // The same rolls whoever is on the sheet, so one man never changes another's luck.
    const hurt = rng.next(), length = rng.next();
    if (!m.entry) return;
    const prone = m.entry.traits?.some((t) => t.id === 'injuryProne') ? 1.6 : 1;
    if (hurt >= INJURY.chance * share[i]! * ((m.entry.injuryRisk ?? 20) / 20) * rate * prone) return;
    let left = length, weeks = 1;
    for (const [w, odds] of INJURY.weeks) { weeks = w; left -= odds; if (left < 0) break; }
    out.push({ teamId: ids[m.side], playerName: m.entry.name, ...(m.entry.id ? { playerId: m.entry.id } : {}), weeks });
  });
  return out;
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
export function clubResult(home: TeamSheet, away: TeamSheet, sides: HoopsSides, opts: Pick<ClubMatchOptions, 'seed' | 'injuryRate'>,
  events: readonly HoopsEvent[], end: HoopsSnapshot): MatchResult {
  const ids = { home: home.clubId, away: away.clubId };
  const lines = playerLines(events, sides.men.map((m, id) => ({ id, side: m.side })));
  const best = playerOfMatch(lines, end.score);
  const length = end.men.reduce((n, m) => n + m.played, 0) / 10;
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
    injuries: rollInjuries(sides, ids, end.men.map((m) => (length > 0 ? m.played / length : 0)), opts.seed, opts.injuryRate ?? 1),
    // A hand-edited save can hold a blank club name, which the paper can't print.
    ...(home.name.trim() && away.name.trim() ? { page: paper(sides, opts.seed, events, end, lines, best) } : {}),
  };
}
