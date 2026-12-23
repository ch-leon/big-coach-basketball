// src/data/morale.ts — what a player's head does to his match (BAK-208
// tuning, "Morale in the match"): morale over 50 sharpens his Handling and Footy IQ for the
// afternoon, under 50 dulls them. His legs and his size are his own: a cranky
// winger is as quick as ever, he just drops it. No dice and no new rule: the
// live sim already reads those two stats for knock-ons, spilt kicks, ball lost
// in contact, dummies, intercepts and ball-watching. Overridable as `morale.*`.
// The club screens and the sim both read it; match/league/morale.ts plays it.
import { MORALE, STAT_MAX } from '../config';
import type { GameState, Player, PlayerStats } from '../core/state';
import type { RosterEntry, TeamSheet } from '../sim/events';

export const MORALE_EFFECT = {
  /** Share of Handling and Footy IQ gained at morale 100 and lost at 0; 0 turns morale off in the match. */
  swing: 0.15,
};

/** The stats morale moves. */
export const MORALE_STATS = ['handling', 'footyIQ'] as const satisfies readonly (keyof PlayerStats)[];

/** Inside the 1 to STAT_MAX a stat may hold. */
const clampStat = (n: number): number => Math.max(1, Math.min(STAT_MAX, n));

/** What his morale multiplies those stats by: 1 at neutral. */
export function moraleFactor(morale: number): number {
  return 1 + ((morale - MORALE.NEUTRAL) / MORALE.NEUTRAL) * MORALE_EFFECT.swing;
}

/** One stat as he plays it at that morale. */
export const moraleStat = (n: number, morale: number): number => clampStat(n * moraleFactor(morale));

/** The whole points his morale adds to (or takes off) each stat, as the player page words it. */
export function moralePoints(p: Pick<Player, 'morale' | 'stats'>): { handling: number; footyIQ: number } {
  const points = (n: number): number => Math.round(moraleStat(n, p.morale) - n);
  return { handling: points(p.stats.handling), footyIQ: points(p.stats.footyIQ) };
}

/** The sheet with `f` run over the nine and the bench. */
export const mapMen = (sheet: TeamSheet, f: (e: RosterEntry) => RosterEntry): TeamSheet => ({
  ...sheet,
  ...(sheet.roster ? { roster: sheet.roster.map(f) } : {}),
  ...(sheet.bench ? { bench: sheet.bench.map(f) } : {}),
});

/** The sheet with each man's morale written beside his stats, which stay as they are. A neutral head is left off. */
export function withMorale(sheet: TeamSheet, moraleOf: (entry: RosterEntry) => number | undefined): TeamSheet {
  return mapMen(sheet, (e) => {
    const morale = moraleOf(e);
    return morale === undefined || morale === MORALE.NEUTRAL ? e : { ...e, morale };
  });
}

/** The same, from the squad the sheet was picked from. */
export function withSquadMorale(sheet: TeamSheet, squad: readonly Player[]): TeamSheet {
  const morale = new Map(squad.map((p) => [p.id, p.morale] as const));
  return withMorale(sheet, (e) => (e.id === undefined ? undefined : morale.get(e.id)));
}

/** The club's own sheet for match day. Card Week is balanced without morale, so its sheets leave it off. */
export function withMatchMorale(state: Pick<GameState, 'cardWeek' | 'squad'>, sheet: TeamSheet): TeamSheet {
  return state.cardWeek ? sheet : withSquadMorale(sheet, state.squad);
}
