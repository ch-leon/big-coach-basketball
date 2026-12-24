// src/data/morale.ts — what a player's head does to his match (BAK-208
// tuning, "Morale in the match"): morale over 50 sharpens his Handling and Hoops IQ for the
// match, under 50 dulls them. His legs and his size are his own: a cranky guard is as
// quick as ever, he just loses the ball. No dice and no new rule: the sim already reads
// those two stats. The club screens read it; match/club/sheets.ts puts it on the sheet.
import { MORALE, STAT_MAX } from '../config';
import type { GameState, Player, PlayerStats } from '../core/state';
import type { RosterEntry, TeamSheet } from '../sim/events';

export const MORALE_EFFECT = {
  /** Share of Handling and Hoops IQ gained at morale 100 and lost at 0; 0 turns morale off in the match. */
  swing: 0.15,
};

/** The stats morale moves. */
export const MORALE_STATS = ['handling', 'hoopsIQ'] as const satisfies readonly (keyof PlayerStats)[];

/** Inside the 1 to STAT_MAX a stat may hold. */
const clampStat = (n: number): number => Math.max(1, Math.min(STAT_MAX, n));

/** What his morale multiplies those stats by: 1 at neutral. */
export function moraleFactor(morale: number): number {
  return 1 + ((morale - MORALE.NEUTRAL) / MORALE.NEUTRAL) * MORALE_EFFECT.swing;
}

/** One stat as he plays it at that morale. */
export const moraleStat = (n: number, morale: number): number => clampStat(n * moraleFactor(morale));

/** The whole points his morale adds to (or takes off) each stat, as the player page words it. */
export function moralePoints(p: Pick<Player, 'morale' | 'stats'>): { handling: number; hoopsIQ: number } {
  const points = (n: number): number => Math.round(moraleStat(n, p.morale) - n);
  return { handling: points(p.stats.handling), hoopsIQ: points(p.stats.hoopsIQ) };
}

/** The sheet with `f` run over the five and the bench. */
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

/** The club's own sheet for match day. */
export function withMatchMorale(state: Pick<GameState, 'squad'>, sheet: TeamSheet): TeamSheet {
  return withSquadMorale(sheet, state.squad);
}
