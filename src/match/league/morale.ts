// src/match/league/morale.ts — plays each man's morale in the match. What it
// is worth, and which stats it moves, is data/morale.ts.
import { mapMen, MORALE_EFFECT, MORALE_STATS, moraleStat } from '../../data/morale';
import type { RosterEntry, TeamSheet } from '../../sim/events';

/**
 * The two sheets with every man's morale on his Handling and Footy IQ. Applied
 * after the rating spread (spread.ts), which keeps a fifth of the gap between
 * two sides' averages and would all but cancel a whole squad's mood.
 */
export function moraleSheets(home: TeamSheet, away: TeamSheet): [TeamSheet, TeamSheet] {
  const men = (sheet: TeamSheet): readonly RosterEntry[] => [...(sheet.roster ?? []), ...(sheet.bench ?? [])];
  const play = (sheet: TeamSheet): TeamSheet => (MORALE_EFFECT.swing === 0 || men(sheet).every((e) => e.morale === undefined) ? sheet
    : mapMen(sheet, (e) => {
      if (e.morale === undefined || !e.stats) return e;
      const stats = { ...e.stats };
      for (const key of MORALE_STATS) stats[key] = moraleStat(stats[key], e.morale);
      return { ...e, stats };
    }));
  return [play(home), play(away)];
}
