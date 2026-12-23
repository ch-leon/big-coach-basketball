// #1278. Read only the saved draw. No tick hook, sponsor or extra save data.
import type { GameState } from '../core/state';
import type { CompetitionFixture } from '../data/competition';
import { hasVersionedDeck } from '../data/rogueliteDeck';
import { ownLeague, ownsFixture } from './sponsorFixture';

export const OPENING_GAMES = 5;
export interface OpeningRecord {
  fixtureIds: string[];
  played: number;
  wins: number;
  losses: number;
  draws: number;
}

/** The official opening record, including recorded forfeits. Never promote
 * game six into the opening five when a result or fixture has gone missing. */
export function openingRecord(state: GameState): OpeningRecord | undefined {
  if (!hasVersionedDeck(state) || !state.cardWeek || !state.roguelite?.opening.confirmed
    || state.season !== 1 || state.competitions?.leagueCareer?.phase === 'initial-choice') return;
  const league = ownLeague(state);
  const stage = league?.definition.stages.find(s => s.kind === 'league');
  if (!stage || league?.definition.format.kind !== 'league') return;
  const rounds = new Map<number, Map<string, CompetitionFixture>>();
  for (const f of league.fixtures) {
    if (f.competitionId !== league.id || f.stageId !== stage.id) continue;
    const round = rounds.get(f.round) ?? new Map<string, CompetitionFixture>();
    round.set(f.id, f);
    rounds.set(f.round, round);
  }
  const record: OpeningRecord = { fixtureIds: [], played: 0, wins: 0, losses: 0, draws: 0 };
  for (let n = 1; n <= stage.rounds && record.played < OPENING_GAMES; n++) {
    const round = rounds.get(n);
    if (round?.size !== Math.floor(league.entrantIds.length / 2)) return;
    const f = [...round.values()].find(item => ownsFixture(state, item));
    if (!f || f.status === 'cancelled') continue; // Bye or cancelled game.
    if (!f.id || record.fixtureIds.includes(f.id) || !f.slot) return;
    if (f.status === 'scheduled' && f.slot >= state.week) break;
    const result = f.result;
    if (f.status !== 'completed' || !result) return;
    if (result.decider === 'draw') record.draws++;
    else if (result.winnerId === state.clubId) record.wins++;
    else if (result.winnerId === f.homeId || result.winnerId === f.awayId) record.losses++;
    else return;
    record.fixtureIds.push(f.id);
    record.played++;
  }
  return record;
}

export function openingRecordText(record: OpeningRecord): string {
  return `W${record.wins} L${record.losses} D${record.draws}`;
}
