// GitHub #46: individual stats folded from the match event log, player of the
// match, club legend and season reviews. Pure builders + store operations/hooks. No RNG,
// ties broken by name.
import { getState, setState, type Player, type StatTally, type GameState, type Fixture, type PotmTally, type RivalClub, type SeasonReview } from '../core/state';
import { strengthChanges } from './league';
import { isFinalsRound, knockoutWinner, PLAYER_ID } from './fixtures';
import { registerSeasonHook } from '../core/time';
import type { MatchEvent, MatchResult } from '../sim/events';
import { hasTrait, withTrait } from '../data/traits';
import { emptyTally, foldEvents } from './matchEventStats';
import { matchActors, type MatchSide } from '../sim/matchActors';

export { emptyTally, foldEvents };

export const LEGEND_SEASONS = 3;

/** Player-of-the-match weight per event kind (error is negative). */
const POTM_WEIGHT: Partial<Record<MatchEvent['kind'], number>> = {
  try: 5, break: 2, 'big-hit': 1.5, tackle: 0.3, fend: 0.5, 'break-tackle': 0.5,
  conversion: 1, 'penalty-goal': 1, 'field-goal': 1.5, error: -1, 'sin-bin': -2,
};

export interface PlayerOfMatch {
  name: string; teamId: string; playerId?: string; score: number; tries: number; tackles: number; lineBreaks: number;
}

/**
 * Highest weighted score among players on the winning side (either side on a
 * draw). Ties go to the alphabetically first name. Null when nobody acted.
 */
export function playerOfTheMatch(result: Pick<MatchResult, 'homeScore' | 'awayScore' | 'events'>,
  home: MatchSide | string, away: MatchSide | string): PlayerOfMatch | null {
  const homeId = typeof home === 'string' ? home : home.clubId;
  const awayId = typeof away === 'string' ? away : away.clubId;
  const winner = result.homeScore > result.awayScore ? homeId
    : result.awayScore > result.homeScore ? awayId : null;
  const actors = new Map([home, away].flatMap(side =>
    typeof side === 'string' ? [] : [[side.clubId, matchActors(side)] as const]));
  const scores = new Map<string, PlayerOfMatch>();
  for (const e of result.events) {
    if ((e.teamId !== homeId && e.teamId !== awayId) || (winner && e.teamId !== winner)) continue;
    const w = POTM_WEIGHT[e.kind];
    if (w === undefined) continue;
    const resolve = actors.get(e.teamId);
    const actor = resolve?.(e);
    if (resolve && !actor) continue;
    const name = e.player ?? actor?.name;
    if (!name) continue;
    const playerId = actor?.id ?? e.playerId;
    const key = JSON.stringify([e.teamId, playerId ?? null, playerId === undefined ? name : null]);
    const p = scores.get(key) ?? { name, teamId: e.teamId, ...(playerId === undefined ? {} : { playerId }),
      score: 0, tries: 0, tackles: 0, lineBreaks: 0 };
    p.score += w;
    if (e.kind === 'try') p.tries++;
    else if (e.kind === 'tackle' || e.kind === 'big-hit') p.tackles++;
    else if (e.kind === 'break') p.lineBreaks++;
    scores.set(key, p);
  }
  let best: PlayerOfMatch | null = null;
  for (const p of scores.values()) {
    if (!best || p.score > best.score || (p.score === best.score && p.name < best.name)) best = p;
  }
  return best;
}

const add = (a: StatTally, b: StatTally): StatTally => ({
  games: a.games + b.games, tries: a.tries + b.tries,
  tackles: a.tackles + b.tackles, lineBreaks: a.lineBreaks + b.lineBreaks,
  // Sin bins (#71) only once a player has one, so older tallies keep their shape.
  ...(a.sinBins !== undefined || b.sinBins !== undefined ? { sinBins: (a.sinBins ?? 0) + (b.sinBins ?? 0) } : {}),
});

/**
 * Apply one match to the squad: only starters get a game,
 * while events count for any player on the frozen sheet, including the bench.
 */
export function applyMatchStats(squad: readonly Player[], events: readonly MatchEvent[],
  sheet: MatchSide, season: number): Player[] {
  const byId = foldEvents(events, sheet);
  const starters = new Set(sheet.roster?.map(p => p.id));
  return squad.map((p) => {
    const tally = byId.get(p.id);
    const games = Number(starters.has(p.id));
    if (!games && !tally) return p;
    const delta = { ...(tally ?? emptyTally()), games };
    const cur = p.seasonStats && p.seasonStats.season === season ? p.seasonStats : { ...emptyTally(), season };
    return {
      ...p,
      career: add(p.career ?? emptyTally(), delta),
      seasonStats: { ...add(cur, delta), season },
    };
  });
}

/** Season's top try-scorer (most tries, then name), or undefined when none scored. */
export function topTryScorer(squad: readonly Player[], season: number): { name: string; tries: number } | undefined {
  let best: { name: string; tries: number } | undefined;
  for (const p of squad) {
    const t = p.seasonStats && p.seasonStats.season === season ? p.seasonStats.tries : 0;
    if (t <= 0) continue;
    if (!best || t > best.tries || (t === best.tries && p.name < best.name)) best = { name: p.name, tries: t };
  }
  return best;
}

/** Stamp unseen players with their join season; award clubLegend after LEGEND_SEASONS. */
export function applyTenure(squad: readonly Player[], endedSeason: number, season: number): Player[] {
  return squad.map((p) => {
    const joined = p.joinedSeason ?? endedSeason;
    const legend = season - joined >= LEGEND_SEASONS && !hasTrait(p.traits, 'clubLegend');
    if (p.joinedSeason === joined && !legend) return p;
    return { ...p, joinedSeason: joined, traits: legend ? withTrait(p.traits, 'clubLegend') : p.traits };
  });
}

export function registerStatsSystem(): void {
  registerSeasonHook('stats-tenure', 12, () => {
    const s = getState();
    setState({ squad: applyTenure(s.squad, s.season - 1, s.season) });
  });
}

/** What the review needs from before the rollover's hooks run. */
export interface RolloverSnapshot {
  /** The season that is ending. */
  season: number;
  squad: { id: string; name: string; age: number }[];
  rivals: RivalClub[];
  unsignedIds?: string[];
  reputation: number;
  /** How the club's finals ended; the fixtures are gone by the time the review is built. */
  finals?: SeasonReview['finals'];
}

/** `endedSeason`: the rollover has already moved the counter on when its hooks run, so the hook passes `season - 1`. */
export function snapshotBeforeRollover(s: Pick<GameState, 'season' | 'squad' | 'league' | 'reputation' | 'clubId'> & Partial<Pick<GameState, 'freeAgents'>>, endedSeason: number = s.season): RolloverSnapshot {
  const finals = finalsRun(s.league.fixtures, s.clubId);
  return {
    season: endedSeason,
    unsignedIds: s.freeAgents?.map(p => p.id) ?? [],
    squad: s.squad.map((p) => ({ id: p.id, name: p.name, age: p.age })),
    rivals: s.league.clubs.map((c) => ({ id: c.id, name: c.name, colors: c.colors, strength: c.strength })),
    reputation: s.reputation,
    ...(finals ? { finals } : {}),
  };
}

/** The club's last played finals tie and whether it won, or undefined when it played none (#351 E2). */
export function finalsRun(fixtures: readonly Fixture[], clubId: string): SeasonReview['finals'] {
  let last: Fixture | undefined;
  for (const f of fixtures) {
    if (!isFinalsRound(f.round) || !f.result || (f.homeId !== clubId && f.awayId !== clubId)) continue;
    if (!last || f.round > last.round) last = f;
  }
  return last ? { round: last.round, won: knockoutWinner(last) === clubId } : undefined;
}

/** How many movers the review names. */
export const MOVERS_SHOWN = 3;

/** The tally with one more award in this season. Old awards may only have a display name. */
export function addPotm(tally: PotmTally | undefined, season: number, name: string, playerId?: string): PotmTally {
  const current = tally?.season === season ? tally : { season, counts: {} };
  if (playerId === undefined) {
    const oldCount = Object.prototype.hasOwnProperty.call(current.counts, name) ? current.counts[name]! : 0;
    return { ...current, counts: { ...current.counts, [name]: oldCount + 1 } };
  }
  const byPlayer = current.byPlayer ?? {};
  const oldCount = Object.prototype.hasOwnProperty.call(byPlayer, playerId) ? byPlayer[playerId]!.count : 0;
  return { ...current, byPlayer: { ...byPlayer, [playerId]: { name, count: oldCount + 1 } } };
}

/** The season's awards: how many, and who took most (ties to the first name). */
export function potmSummary(tally: PotmTally | undefined, season: number): SeasonReview['potm'] | undefined {
  if (!tally || tally.season !== season) return undefined;
  let total = 0;
  let best: { name: string; count: number } | undefined;
  const legacy = Object.entries(tally.counts).map(([name, count]) => ({ name, count }));
  for (const { name, count } of [...legacy, ...Object.values(tally.byPlayer ?? {})]) {
    total += count;
    if (!best || count > best.count || (count === best.count && name < best.name)) best = { name, count };
  }
  return total > 0 ? { total, ...(best ? { best } : {}) } : undefined;
}

/**
 * The review of `before.season`, read off the state as the rollover's hooks
 * (ageing, youth, fixtures, the board review) have left it and before the
 * board sets the new season's objectives.
 */
export function buildSeasonReview(before: RolloverSnapshot, after: GameState): SeasonReview {
  return {...buildCompletedSeasonReview(before, after), ...buildAnnualReviewAdditions(before, after)};
}

/** Frozen completed-year facts, independent of next year's annual population work. */
export function buildCompletedSeasonReview(before: Pick<RolloverSnapshot, 'season' | 'finals' | 'reputation'>, after: GameState): SeasonReview {
  const ended = before.season;
  const review: SeasonReview = {};

  if (before.finals) review.finals = before.finals;

  const potm = potmSummary(after.potmTally, ended);
  if (potm) review.potm = potm;

  const reviewed = after.objectives.filter((o) => o.status !== 'pending');
  if (reviewed.length > 0) {
    const met = reviewed.filter((o) => o.status === 'met').length;
    review.board = {
      met,
      missed: reviewed.length - met,
      patience: after.boardPatience,
      sacked: after.sacked?.season === ended,
      objectives: reviewed.map((o) => ({ text: o.text, met: o.status === 'met' })),
    };
  }

  const books = after.finance.find((f) => f.season === ended);
  if (books) {
    let moneyIn = 0;
    let moneyOut = 0;
    for (const [line, v] of Object.entries(books)) {
      if (line === 'season' || typeof v !== 'number') continue;
      if (v > 0) moneyIn += v;
      else moneyOut -= v;
    }
    review.money = { in: Math.round(moneyIn), out: Math.round(moneyOut) };
  }

  review.reputation = { from: before.reputation, to: after.reputation };
  return review;
}

/** Acceptance can append these facts without rebuilding completed books/board/reputation. */
export function buildAnnualReviewAdditions(before: RolloverSnapshot, after: GameState): Pick<SeasonReview, 'retired' | 'juniors' | 'movers'> {
  const review: Pick<SeasonReview, 'retired' | 'juniors' | 'movers'> = {};
  const retiredIds = new Set(after.playerPopulation.retired.filter(p => p.retiredAt.season === after.season).map(p => p.id));
  const retired = before.squad.filter(p => retiredIds.has(p.id)).map(p => ({ name: p.name, age: p.age + 1 }));
  if (retired.length > 0) review.retired = retired;

  const priorUnsigned = new Set(before.unsignedIds ?? []);
  const juniors = after.freeAgents.filter(p => p.junior && !priorUnsigned.has(p.id)).length;
  if (juniors > 0) review.juniors = juniors;

  const movers = strengthChanges(before.rivals, after.league.clubs)
    .filter((c) => c.clubId !== after.clubId)
    .slice(0, MOVERS_SHOWN)
    .map((c) => ({ name: c.name, from: c.from, to: c.to }));
  if (movers.length > 0) review.movers = movers;

  return review;
}

/** Install review hooks at the existing boot boundary; no new listeners or save timing. */
export function registerSeasonReview(): void {
  let snapshot: RolloverSnapshot | null = null;
  // Before ageing (5), youth (6), fixtures (10) and the board (10 / 20).
  registerSeasonHook('season-review-before', 1, ({ season }) => {
    snapshot = snapshotBeforeRollover(getState(), season - 1);
  });
  // After fixtures (10) and tenure (12), before the board's new objectives (20).
  registerSeasonHook('season-review', 15, () => {
    const s = getState();
    const before = snapshot;
    snapshot = null;
    if (!before) return;
    const i = s.history.findIndex((h) => h.season === before.season);
    if (i < 0) return;
    const review = buildSeasonReview(before, s);
    setState({ history: s.history.map((h, k) => (k === i ? { ...h, review } : h)) });
  });
}

/** Full-time award and its season tally. Called at the report's existing event position, before rollover. */
export function recordMatchAward(result: Pick<MatchResult, 'homeScore' | 'awayScore' | 'events'>,
  home: MatchSide | string, away: MatchSide | string): PlayerOfMatch | null {
  const p = playerOfTheMatch(result, home, away);
  const s = getState();
  if (p && p.teamId === PLAYER_ID) setState({ potmTally: addPotm(s.potmTally, s.season, p.name, p.playerId) });
  return p;
}
