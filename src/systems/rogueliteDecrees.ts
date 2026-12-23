import { ON_FIELD } from '../config';
import type { Fixture, GameState, Player, PlayerStats, Position } from '../core/state';
import { CARD_WEEK } from '../data/cards';
import { cardFor } from '../data/rogueliteDeck';
import { isStrategy, needsNominee, STRATEGY, validLeagueBench } from '../data/rogueliteDecrees';
import { traitLevel } from '../data/traits';
import { isSelectable, LINEUP_SLOTS, resolveLineup, type Selection } from './lineup';
import { nextSeasonFixture } from './leagueSeasonView';
import { awayPlayerIds } from './playerAvailability';

export interface SheetChange {
  player: Player;
  stats: Partial<PlayerStats>;
}

function available(state: GameState): Player[] {
  const away = awayPlayerIds(state);
  return state.squad.filter(player => isSelectable(player, away));
}

function young(player: Player): boolean {
  return player.age <= CARD_WEEK.YOUTH_MAX_AGE;
}

export function nominees(state: GameState, id: string): Player[] {
  if (!needsNominee(id) || !cardFor(state, id)) return [];
  const players = available(state);
  return id === 'oneLastDance' ? players.filter(p => p.age >= STRATEGY.oneLastDance.age)
    : players.length > ON_FIELD ? players : [];
}

/** Let the coach change tactics or selection after adopting, but require the personnel now. */
export function decreeAchievable(state: GameState, id: string): boolean {
  switch (id) {
    case 'entertainingFooty': {
      const fit = available(state);
      return fit.length >= 2 && fit.some(p => traitLevel(p.traits, 'playmaker'));
    }
    case 'youthRevolution': return available(state).filter(young).length >= STRATEGY.youthRevolution.starters;
    case 'superSub': case 'oneLastDance': return nominees(state, id).length > 0;
    case 'kickAndChase': return available(state).some(p => traitLevel(p.traits, 'bigBoot'));
    case 'lockTheGates': return available(state).length >= 2;
    case 'freshLegs': {
      const fit = available(state);
      const last = state.cardWeek?.lastLeagueBench;
      return fit.length > ON_FIELD || fit.some(p => last?.playerIds.includes(p.id));
    }
    case 'holdTheLine': return available(state).some(p => traitLevel(p.traits, 'lastLine'));
    default: return true;
  }
}

export function decreeAdoptionProblem(state: GameState, id: string, playerId?: string): string | null {
  if (needsNominee(id)) {
    const eligible = nominees(state, id);
    if (!playerId && eligible.length) return 'Nominate a player for the rest of the season.';
    if (!eligible.some(p => p.id === playerId)) return id === 'oneLastDance'
      ? 'Nominate an available player aged 30 or over.' : 'You need an available player and enough men to field a bench.';
  } else if (!decreeAchievable(state, id)) return 'Your squad can no longer meet this Decree.';
  return null;
}

/** Resolve the Nines slots. A winger filling in at halfback is the caller today. */
export function startersAt(picked: Selection, ...positions: Position[]): Player[] {
  return picked.starters.flatMap((player, i) => player && positions.includes(LINEUP_SLOTS[i]!) ? [player] : []);
}

/** The preview and the saved kick-off sheet use the same conditions and player IDs. */
export function decreeChanges(
  state: GameState, id: string, picked: Selection, playerId?: string, fixture?: Fixture,
): SheetChange[] | string {
  if (cardFor(state, id)?.kind !== 'decree') return [];
  const tactic = picked.tactics ?? state.lineup.tactics;
  switch (id) {
    case 'entertainingFooty': {
      if (tactic.attack !== 'expansive') return 'Select Expansive in Lineup.';
      const [half] = startersAt(picked, 'halfback');
      if (!half || !traitLevel(half.traits, 'playmaker')) return 'Start a Playmaker at halfback.';
      return startersAt(picked, 'centre', 'winger').map(player => ({ player, stats: STRATEGY.entertainingFooty }));
    }
    case 'youthRevolution': {
      const players = picked.starters.filter((p): p is Player => !!p && young(p));
      if (players.length < STRATEGY.youthRevolution.starters) return 'Start three aged 21 or under.';
      return players.map(player => ({ player, stats: { footyIQ: STRATEGY.youthRevolution.footyIQ } }));
    }
    case 'superSub': case 'oneLastDance': {
      if (!playerId) return 'Nominate a player at adoption.';
      const player = (id === 'superSub' ? picked.bench : picked.starters).find(p => p?.id === playerId);
      if (!player) {
        const member = state.squad.find(p => p.id === playerId);
        if (!member) return 'Your nominee has left the club.';
        if (member.injuredWeeks) return `${member.name} is injured.`;
        if (member.suspendedWeeks) return `${member.name} is suspended.`;
        if (awayPlayerIds(state).has(playerId)) return `${member.name} is away.`;
        return id === 'superSub' ? `Name ${member.name} on the bench.` : `Start ${member.name} in the nine.`;
      }
      if (id === 'superSub') return [{ player, stats: STRATEGY.superSub }];
      const { age, stamina, footyIQ } = STRATEGY.oneLastDance;
      return player.age >= age ? [{ player, stats: { stamina, footyIQ } }] : 'Your nominee must be 30 or over.';
    }
    case 'kickAndChase': {
      if (tactic.attack !== 'kick-chase') return 'Select Kick-chase in Lineup.';
      const half = [...startersAt(picked, 'halfback'), ...startersAt(picked, 'five-eighth')]
        .find(p => traitLevel(p.traits, 'bigBoot'));
      if (!half) return 'Start a half with Big Boot.';
      const { kicking, speed } = STRATEGY.kickAndChase;
      return [{ player: half, stats: { kicking } },
        ...startersAt(picked, 'winger').map(player => ({ player, stats: { speed } }))];
    }
    case 'lockTheGates': {
      if (tactic.defence !== 'compressed') return 'Select Compressed defence in Lineup.';
      const { strength, speed } = STRATEGY.lockTheGates;
      return [...startersAt(picked, 'hooker', 'prop', 'second-row').map(player => ({ player, stats: { strength } })),
        ...startersAt(picked, 'winger').map(player => ({ player, stats: { speed } }))];
    }
    case 'freshLegs': {
      const last = state.cardWeek?.lastLeagueBench;
      const instance = state.competitions?.instances.find(i => i.id === fixture?.competitionId);
      if (!fixture?.id || instance?.definition.format.kind !== 'league') return 'Applies in League games only.';
      if (!last || last.season !== state.season || last.competitionId !== instance.id || last.fixtureId === fixture.id
        || !last.playerIds.length || !validLeagueBench(state)) return 'No substitutes came on last League game.';
      const promoted = picked.starters.filter((p): p is Player => !!p && last.playerIds.includes(p.id));
      if (!promoted.length) {
        const names = state.squad.filter(p => last.playerIds.includes(p.id)).map(p => p.name);
        return names.length ? `Promote a used sub · ${names.join(' · ')}` : 'No used substitutes are still at the club.';
      }
      return promoted.map(player => ({ player, stats: STRATEGY.freshLegs }));
    }
    case 'holdTheLine': {
      if (tactic.defence !== 'slide') return 'Select Slide defence in Lineup.';
      const [fullback] = startersAt(picked, 'fullback');
      if (!fullback || !traitLevel(fullback.traits, 'lastLine')) return 'Start a fullback with Last Line.';
      return startersAt(picked, 'fullback', 'centre').map(player => ({ player, stats: STRATEGY.holdTheLine }));
    }
    default: return [];
  }
}

export function decreeDetail(state: GameState, id: string, playerId?: string): string | undefined {
  if (!isStrategy(id) || !cardFor(state, id)) return;
  const changes = decreeChanges(state, id, resolveLineup(state.lineup, state.squad, awayPlayerIds(state)), playerId,
    id === 'freshLegs' ? nextSeasonFixture(state) : undefined);
  if (typeof changes === 'string') return changes;
  return changes.length ? changes.map(c => c.player.name).join(' · ') : undefined;
}
