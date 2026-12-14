import type { GameState, Player } from '../src/core/state';
import type { weeksAdvanced } from './e2e-week-count.mjs';

type CareerClock = Parameters<typeof weeksAdvanced>[0];
type RivalEntrySave = Pick<GameState, 'season' | 'clubId'> & {
  league: { clubs: readonly { id: string; squad?: readonly Pick<Player, 'clubHistory' | 'junior' | 'emergencyDealEndSeason'>[] }[] };
};

export function midseasonAdvanceNote(before: CareerClock, after: CareerClock): string;
export function rivalEntrySigningsNote(save: RivalEntrySave): string;
