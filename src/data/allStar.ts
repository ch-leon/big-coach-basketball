// src/data/allStar.ts — the All-Star weekend as the save keeps it (docs/specs/basketball-all-star.md):
// who went, what the coach has picked, and where our man came. The whole field is kept as it was
// on entry, so a contest left half way is the same one when he comes back.
import type { StarPicks } from '../match/hoops/allstar/contest';
import { ALLSTAR, type Pace, type Tier } from '../match/hoops/allstar/knobs';
import type { StarEvent } from '../match/hoops/allstar/words';
import { validAppearanceKey } from './playerAppearance';
import type { Position } from '../core/state';
import { POSITIONS } from './player';

export const STAR_EVENTS: readonly StarEvent[] = ['dunk', 'threes'];
const TIERS: readonly Tier[] = ['easy', 'mid', 'hard'];
const PACES: readonly Pace[] = ['quick', 'steady', 'slow'];

export interface AllStarMan {
  id: string;
  clubId: string;
  name: string;
  position: Position;
  heightCm: number;
  stats: { speed: number; strength: number; stamina: number; shooting: number };
  appearanceKey?: string;
}
export interface AllStarEntry {
  seed: number;
  /** Our man, then the other three. */
  field: AllStarMan[];
  picks: StarPicks;
  /** Our man's place, 0 the winner. Absent until it is over. */
  place?: number;
}
export interface AllStarWeekend {
  season: number;
  dunk?: AllStarEntry;
  threes?: AllStarEntry;
}
export interface AllStarWin {
  season: number;
  event: StarEvent;
}

// ── The save boundary ──────────────────────────────────────────────────────

const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const whole = (v: unknown, lo: number, hi = Number.MAX_SAFE_INTEGER): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const text = (v: unknown): boolean => typeof v === 'string' && v.length > 0;
const within = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && v >= lo && v <= hi;
const oneOf = (v: unknown, of: readonly unknown[]): boolean => of.includes(v);

function validMan(v: unknown): boolean {
  if (!record(v) || !text(v.id) || !text(v.clubId) || !text(v.name) || !oneOf(v.position, POSITIONS) || !whole(v.heightCm, 150, 240)) return false;
  const { stats } = v;
  return record(stats) && ['speed', 'strength', 'stamina', 'shooting'].every((k) => within(stats[k], 1, 100))
    && (v.appearanceKey === undefined || validAppearanceKey(v.appearanceKey));
}
function validPicks(v: unknown, event: StarEvent): boolean {
  if (!record(v) || v.event !== event) return false;
  // Every round's dunk, and a second go at each.
  if (event === 'dunk') return Array.isArray(v.dunks) && v.dunks.length <= ALLSTAR.dunk.rounds * 2 && v.dunks.every((t) => oneOf(t, TIERS));
  return v.threes === null || (record(v.threes) && whole(v.threes.rack, 0, ALLSTAR.threes.racks - 1) && oneOf(v.threes.pace, PACES));
}
function validEntry(v: unknown, event: StarEvent): boolean {
  if (!record(v) || !whole(v.seed, 0, 0xffffffff) || !Array.isArray(v.field)) return false;
  const { field } = v;
  return field.length === ALLSTAR.field.men && field.every(validMan)
    && new Set(field.map((m) => (m as AllStarMan).id)).size === field.length
    && validPicks(v.picks, event) && (v.place === undefined || whole(v.place, 0, field.length - 1));
}
export function validAllStar(v: unknown, season: number): v is AllStarWeekend {
  return record(v) && whole(v.season, 1, season) && STAR_EVENTS.every((e) => v[e] === undefined || validEntry(v[e], e));
}
export function validAllStarWins(v: unknown): v is AllStarWin[] {
  return Array.isArray(v) && v.length > 0 && v.every((w) => record(w) && whole(w.season, 1) && oneOf(w.event, STAR_EVENTS))
    && new Set(v.map((w: AllStarWin) => `${w.season}|${w.event}`)).size === v.length;
}
