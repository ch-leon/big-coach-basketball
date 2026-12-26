// src/systems/legs.ts — a big game stays in a player's legs for a week (docs/specs/basketball-grounds.md §2,
// Physio Centre). A man who plays most of a match starts his next one a little short if it comes
// within a week. The Physio Centre gives some of it back, all of it at level 3. The four who went to
// the Concrete Classic start the next match short too. Pure, no dice.
import type { GameState, Player } from '../core/state';
import { CLASSIC } from '../data/classic';
import type { MatchResult, RosterEntry, TeamSheet } from '../sim/events';

export const HEAVY_LEGS = {
  /** This share of the match, overtime and all, is a big game. */
  share: 0.8,
  /** What it leaves him short by at the next tip, of 100. */
  short: 9,
  /** What each Physio Centre level gives back. */
  physio: 3,
} as const;

/** What the Physio Centre gives back at `level` (0 is none built). */
export const physioLegs = (level: number): number => Math.min(HEAVY_LEGS.short, HEAVY_LEGS.physio * level);

const physioLevel = (state: Pick<GameState, 'facilities'>): number =>
  state.facilities.reduce((m, f) => (f.defId === 'physioCentre' ? Math.max(m, f.level) : m), 0);

type Now = Pick<GameState, 'season' | 'week' | 'facilities'>;

/** The legs he starts a match with this week, of 100. */
export function startingLegs(state: Now, p: Pick<Player, 'bigGame' | 'classicLegs'>): number {
  const { bigGame } = p;
  const fresh = p.classicLegs ? 100 - CLASSIC.legs : 100;
  if (!bigGame || bigGame.season !== state.season || state.week - bigGame.week > 1) return fresh;
  return Math.min(fresh, 100 - HEAVY_LEGS.short + physioLegs(physioLevel(state)));
}

/** The squad after a match: who has a big game in his legs, and who has none. */
export function afterMatchLegs(squad: readonly Player[], sim: Pick<MatchResult, 'players'>, clubId: string, at: { season: number; week: number }): Player[] {
  const ours = sim.players.filter(b => b.teamId === clubId);
  const length = ours.reduce((n, b) => n + b.seconds, 0) / 5;
  const big = new Set(ours.filter(b => length > 0 && b.seconds >= HEAVY_LEGS.share * length).map(b => b.playerId));
  return squad.map(q => {
    const { classicLegs, ...rested } = q;
    const p: Player = classicLegs ? rested : q;
    if (big.has(p.id)) return { ...p, bigGame: { season: at.season, week: at.week } };
    if (!p.bigGame) return p;
    const { bigGame: _gone, ...rest } = p;
    return rest;
  });
}

/** The sheet with the week's legs on it. A fresh man's entry is left as it was. */
export function withStartingLegs(state: Now & Pick<GameState, 'squad'>, sheet: TeamSheet): TeamSheet {
  const legs = new Map(state.squad.map(p => [p.id, startingLegs(state, p)]));
  const entry = (r: RosterEntry): RosterEntry => {
    const left = r.id === undefined ? 100 : legs.get(r.id) ?? 100;
    return left < 100 ? { ...r, startingEnergy: left / 100 } : r;
  };
  return { ...sheet, ...(sheet.roster ? { roster: sheet.roster.map(entry) } : {}), ...(sheet.bench ? { bench: sheet.bench.map(entry) } : {}) };
}
