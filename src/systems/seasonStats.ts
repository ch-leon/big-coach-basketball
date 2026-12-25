// src/systems/seasonStats.ts — a player's season as basketball people read it (#111): a game's
// averages, shooting percentages and what he was worth, off the record each match adds to
// (systems/stats.ts applyMatchStats). Pure.
import type { FloorTally, SeasonBase, SeasonStats, StatTally } from '../core/state';
import { emptyTally } from '../data/player';
import type { PlayerBox } from '../sim/events';

/** Games that make a season's starting point: fewer say little about a man. */
export const BASE_GAMES = 6;

/** A record's game scores added up, as the match scores one (hoops/totals.ts gameScore) but for turnovers, which no season keeps. */
export const worth = (t: StatTally): number => t.points + t.rebounds + t.assists + 2 * t.steals + 2 * t.blocks;

const baseOf = (s: SeasonStats): SeasonBase => [s.season, s.games, s.points];

/** A new season's empty record, which remembers the season just gone when he played enough of it. */
export function startSeason(last: SeasonStats | undefined, season: number): SeasonStats {
  return { ...emptyTally(), season, ...(last && last.season === season - 1 && last.games >= BASE_GAMES ? { base: baseOf(last) } : {}) };
}

/** A man with no last season is measured from his first games of this one. */
export function withBase(s: SeasonStats): SeasonStats {
  return s.base || s.games < BASE_GAMES ? s : { ...s, base: baseOf(s) };
}

/** One match more on the shooting record. */
export function nextFloor(floor: FloorTally | undefined, box: PlayerBox): FloorTally {
  const one: FloorTally = [1, box.starter ? 0 : 1, box.seconds, box.shotsMade, box.shotsTaken, box.threesMade, box.threesTaken, box.freeMade, box.freeTaken];
  return floor ? floor.map((n, i) => n + one[i]!) as FloorTally : one;
}

/** A season a game at a time. Percentages are 0 to 100, and null with no shot taken or none counted. */
export interface SeasonAverages {
  games: number;
  minutes: number | null;
  points: number; rebounds: number; assists: number; steals: number; blocks: number;
  shots: number | null; threes: number | null; frees: number | null;
}

export function seasonAverages(s: SeasonStats | undefined): SeasonAverages | null {
  if (!s || s.games === 0) return null;
  const per = (n: number): number => n / s.games;
  const f = s.floor;
  const pct = (made: number, taken: number): number | null => (taken > 0 ? 100 * made / taken : null);
  return {
    games: s.games, minutes: f ? f[2] / f[0] / 60 : null,
    points: per(s.points), rebounds: per(s.rebounds), assists: per(s.assists), steals: per(s.steals), blocks: per(s.blocks),
    shots: f ? pct(f[3], f[4]) : null, threes: f ? pct(f[5], f[6]) : null, frees: f ? pct(f[7], f[8]) : null,
  };
}

/** Points a game since a man's starting point, against what it was then; null with too few games to say. */
export function improvement(s: SeasonStats): { from: number; to: number; lastSeason: boolean } | null {
  if (!s.base) return null;
  const [season, games, points] = s.base;
  const lastSeason = season < s.season;
  const since = lastSeason ? s.games : s.games - games;
  if (since < BASE_GAMES) return null;
  return { from: points / games, to: (lastSeason ? s.points : s.points - points) / since, lastSeason };
}

/** The saved shape: whole counts, with the shooting and the starting point absent on a season from before they were kept. */
export function validSeasonStats(v: unknown): boolean {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  const count = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 0;
  const list = (x: unknown, n: number): boolean => x === undefined || (Array.isArray(x) && x.length === n && x.every(count));
  return Object.keys(emptyTally()).every((k) => count(s[k])) && count(s.season) && (s.season as number) >= 1 && list(s.floor, 9) && list(s.base, 3);
}
