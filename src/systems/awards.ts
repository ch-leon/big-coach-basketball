// src/systems/awards.ts — who leads a league and who wins its awards (#111), read off the players'
// own records (systems/seasonStats.ts), the rivals' men beside the club's. Pure: no dice and no votes,
// so a card can always say which numbers won it.
import type { GameState, Player, Position } from '../core/state';
import { improvement, seasonAverages, worth, type SeasonAverages } from './seasonStats';

/** A man in the league, with his club and his season so far. */
export interface LeagueMan { player: Player; clubId: string; averages: SeasonAverages }

type Clubs = Pick<GameState, 'squad' | 'clubId' | 'season' | 'league'>;

/**
 * Everyone in these clubs who has played enough to be compared: at least half the games of the man
 * who has played most, so one hot night leads nothing.
 */
export function leagueMen(state: Clubs, clubIds: readonly string[]): LeagueMan[] {
  const all = clubIds.flatMap((clubId) => (clubId === state.clubId ? state.squad : state.league.clubs.find((c) => c.id === clubId)?.squad ?? [])
    .flatMap((player): LeagueMan[] => {
      const averages = player.seasonStats?.season === state.season ? seasonAverages(player.seasonStats) : null;
      return averages ? [{ player, clubId, averages }] : [];
    }));
  const most = Math.max(0, ...all.map((m) => m.averages.games));
  return all.filter((m) => m.averages.games * 2 >= most);
}

/** Highest first; level, the man with more games, then by name. */
export function ranked(men: readonly LeagueMan[], of: (m: LeagueMan) => number): LeagueMan[] {
  return [...men].sort((a, b) => of(b) - of(a) || b.averages.games - a.averages.games || (a.player.name < b.player.name ? -1 : a.player.name > b.player.name ? 1 : 0));
}

export const LEADER_KINDS = ['points', 'rebounds', 'assists', 'steals', 'blocks'] as const;
export type LeaderKind = (typeof LEADER_KINDS)[number];

/** The league's order in one category; a man with none of it is not in it. */
export const leaders = (men: readonly LeagueMan[], kind: LeaderKind): LeagueMan[] =>
  ranked(men.filter((m) => m.averages[kind] > 0), (m) => m.averages[kind]);

// ── Awards night ─────────────────────────────────────────────────────────────

export const AWARD_IDS = ['improved', 'junior', 'bench', 'defender', 'best'] as const;
export type AwardId = (typeof AWARD_IDS)[number];

/** Games, then points, rebounds, assists, steals and blocks a game, in tenths. */
export type AwardLine = [games: number, points: number, rebounds: number, assists: number, steals: number, blocks: number];

/** A winner as the season's record keeps him: he may be long gone when it is next read. */
export interface AwardWinner {
  id: string; name: string; clubId: string; position: Position; age: number;
  line: AwardLine;
  /** Most improved: points a game before and since, in tenths, and 1 when "before" was last season (0: his first games of this one). */
  rise?: [from: number, to: number, lastSeason: 0 | 1];
  /** Best off the bench: how many of his games he started on the bench. */
  bench?: number;
}

export interface SeasonAwards {
  /** In the order the night reads them out, the biggest last. One nobody qualified for is left out. */
  winners: Partial<Record<AwardId, AwardWinner>>;
  /** The best five: the best man at each position, point guard to centre. */
  five: AwardWinner[];
}

/** Too old for best junior. */
export const JUNIOR_UNDER = 21;

const POSITIONS: readonly Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];
const tenths = (n: number): number => Math.round(n * 10);

/** What he was worth a game: points, rebounds and assists, with steals and blocks counting double. */
const value = (m: LeagueMan): number => worth(m.player.seasonStats!) / m.averages.games;
/** What he did without the ball: steals and blocks double, and half his rebounds. */
const defence = (m: LeagueMan): number => 2 * m.averages.steals + 2 * m.averages.blocks + m.averages.rebounds / 2;
const benchGames = (m: LeagueMan): number => m.player.seasonStats!.floor?.[1] ?? 0;

/** The season's awards in the league of `clubIds`, or null when nobody has played. */
export function seasonAwards(state: Clubs, clubIds: readonly string[]): SeasonAwards | null {
  const men = leagueMen(state, clubIds);
  if (men.length === 0) return null;
  const winner = (m: LeagueMan): AwardWinner => {
    const a = m.averages;
    return { id: m.player.id, name: m.player.name, clubId: m.clubId, position: m.player.position, age: m.player.age,
      line: [a.games, tenths(a.points), tenths(a.rebounds), tenths(a.assists), tenths(a.steals), tenths(a.blocks)] };
  };
  const best = (from: readonly LeagueMan[], of = value): LeagueMan | undefined => ranked(from, of)[0];

  const winners: SeasonAwards['winners'] = {};
  const rise = (m: LeagueMan): number => { const r = improvement(m.player.seasonStats!); return r ? r.to - r.from : 0; };
  const improved = best(men.filter((m) => tenths(rise(m)) > 0), rise);
  if (improved) {
    const r = improvement(improved.player.seasonStats!)!;
    winners.improved = { ...winner(improved), rise: [tenths(r.from), tenths(r.to), r.lastSeason ? 1 : 0] };
  }
  const junior = best(men.filter((m) => m.player.age < JUNIOR_UNDER));
  if (junior) winners.junior = winner(junior);
  // Off the bench in more than half of the games it is counted for.
  const bench = best(men.filter((m) => benchGames(m) * 2 > (m.player.seasonStats!.floor?.[0] ?? 0)));
  if (bench) winners.bench = { ...winner(bench), bench: benchGames(bench) };
  winners.defender = winner(best(men, defence)!);
  winners.best = winner(best(men)!);
  return { winners, five: POSITIONS.flatMap((p) => best(men.filter((m) => m.player.position === p)) ?? []).map(winner) };
}

/** The saved shape, for the save's own check. */
export function validSeasonAwards(v: unknown): boolean {
  const record = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
  const count = (n: unknown): boolean => Number.isSafeInteger(n) && (n as number) >= 0;
  const list = (x: unknown, n: number): boolean => Array.isArray(x) && x.length === n && x.every(count);
  const winner = (x: unknown): boolean => record(x) && Object.keys(x).every((k) => ['id', 'name', 'clubId', 'position', 'age', 'line', 'rise', 'bench'].includes(k))
    && [x.id, x.name, x.clubId].every((t) => typeof t === 'string' && t.length > 0) && POSITIONS.includes(x.position as Position) && count(x.age)
    && list(x.line, 6) && (x.rise === undefined || list(x.rise, 3)) && (x.bench === undefined || count(x.bench));
  return record(v) && Object.keys(v).every((k) => k === 'winners' || k === 'five')
    && record(v.winners) && Object.entries(v.winners).every(([k, w]) => AWARD_IDS.includes(k as AwardId) && winner(w))
    && Array.isArray(v.five) && v.five.length <= POSITIONS.length && v.five.every(winner);
}
