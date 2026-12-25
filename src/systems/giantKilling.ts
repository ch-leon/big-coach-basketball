// src/systems/giantKilling.ts — a Cup win over a club from a higher league
// (docs/specs/basketball-seasons.md §3). Read from the saved tie. Pure.
import type { GameState } from '../core/state';
import { underdogOf, type CompetitionFixture, type CompetitionInstance } from '../data/competition';
import { isOpenCupInstance } from './openCup';

export interface GiantKilling {
  winnerId: string;
  loserId: string;
  /** Leagues between them: 1 or 2. */
  gap: number;
  /** The final: the winners take the Cup, not just the tie. */
  final: boolean;
  /** The winners' points and the losers'. */
  score: readonly [number, number];
}

/** The giant-killing a finished tie was, or undefined. A walkover kills nobody. */
export function giantKilling(instance: CompetitionInstance, fixture: CompetitionFixture): GiantKilling | undefined {
  const { result } = fixture;
  if (!isOpenCupInstance(instance) || fixture.status !== 'completed' || !result?.winnerId || result.decider === 'forfeit'
    || underdogOf(instance, fixture) !== result.winnerId) return undefined;
  const loserId = result.winnerId === fixture.homeId ? fixture.awayId : fixture.homeId;
  const ranks = instance.leagueRanks!;
  return {
    winnerId: result.winnerId, loserId, gap: ranks[loserId]! - ranks[result.winnerId]!,
    final: fixture.stageId === instance.definition.stages[0]!.id && fixture.round === instance.definition.stages[0]!.rounds,
    score: result.winnerId === fixture.homeId ? [result.homeScore, result.awayScore] : [result.awayScore, result.homeScore],
  };
}

/** The News line for one of our ties. `rival` is the other club, `league` the losers', `supporters` the bonus as text ("" for none). */
export function giantKillingNews(killing: GiantKilling, us: { id: string; name: string }, rival: string, league: string, supporters: string): string {
  if (killing.winnerId !== us.id) return `FRONT PAGE: ${rival} ${killing.final ? 'win the Cup' : 'knock us out of the Cup'} from a lower league. The group chat has gone quiet.`;
  const what = killing.final ? `beat ${rival} of the ${league} to win the Cup.` : `knock ${rival} of the ${league} out of the Cup.`;
  return `FRONT PAGE: Giant-killers! ${us.name} ${what}${supporters ? ` ${supporters} for the upset.` : ''}`;
}

/** A league's name by its place, 0 the lowest: "Local League". */
export const leagueNameAt = (state: Pick<GameState, 'competitions'>, rank: number): string | undefined =>
  state.competitions?.world?.divisions.find(d => d.rank === rank)?.name;

/** The reputation a tie's giant-killing paid its winner: less than the prize when the club was near the top already. */
export function giantKillingReputation(state: Pick<GameState, 'competitionRewards'>, fixtureId: string): number {
  const record = state.competitionRewards.find(r => r.fixtureId === fixtureId);
  if (record?.status !== 'settled') return 0;
  const policy = record.policies.find(p => p.policy.execution.trigger === 'giant-killing')?.policy.id;
  return record.receipts.reduce((sum, r) => sum + (r.kind === 'reputation' && r.policyId === policy ? r.delta : 0), 0);
}
