import { STAT_MAX } from '../config';
import type { GameState, Player, PlayerStats, Position } from '../core/state';
import { CARD_BOOSTER, cardDefById, type BoosterCardDef } from '../data/cards';
import type { TraitLevel } from '../data/traits';
import { cardSheetBonuses, withCardAttackBonus, withCardPlayerBonuses } from './cardBonuses';
import { leagueSeasonView } from './leagueSeasonView';
import { isSelectable, learningProp, LINEUP_SLOTS, resolveLineup, statsAt } from './lineup';
import { clubReservations, reservationCovers } from './playerAvailability';
import { injuryRecoveryPerWeek } from './training';

export function boosterMatch(state: GameState) {
  const view = leagueSeasonView(state);
  const next = view?.next;
  if (!view || !next || next.slot === null) return;
  const { fixture } = next;
  const rivalId = fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId;
  const opponent = state.league.clubs.find(c => c.id === rivalId)?.name ?? rivalId;
  const stage = next.stageKind === 'league' ? `Round ${fixture.round}` : next.stageLabel;
  const recovered = view.currentFixtures.some(f => f.status === 'completed'
    && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId));
  return { fixture: next.bridge, week: next.slot, recoveries: next.slot - state.week + Number(!recovered),
    label: `${stage} v ${opponent}` };
}

function availableForMatch(state: GameState, match: NonNullable<ReturnType<typeof boosterMatch>>) {
  const away = new Set(clubReservations(state).filter(r => reservationCovers(r, match.week)).map(r => r.playerId));
  const injuryRecovery = match.recoveries * injuryRecoveryPerWeek(state.facilities);
  // Recovery runs before kick-off. A ban is served on the fixture, so a gap
  // before the next match cannot use up any of its remaining weeks.
  const squad = state.squad.map(player => ({
    ...player,
    injuredWeeks: Math.max(0, player.injuredWeeks - injuryRecovery),
  }));
  const selection = resolveLineup(state.lineup, squad, away);
  const bonus = cardSheetBonuses(state, match.fixture, selection);
  const selectedStats = (player: Player, slot?: Position): PlayerStats => {
    const stats = slot ? statsAt(player, slot, learningProp(state)) : player.stats;
    return withCardAttackBonus(withCardPlayerBonuses(stats, player.id, bonus), bonus.attack);
  };
  const starters = selection.starters.flatMap((player, i) =>
    player ? [{ player, starter: true, stats: selectedStats(player, LINEUP_SLOTS[i]!) }] : []);
  const starterIds = new Set(starters.map(({ player }) => player.id));
  const benchIds = new Set(selection.bench.map(player => player.id));
  // Reserves can take a booster too. They have no team-sheet bonuses until picked.
  const others = squad.filter(p => !starterIds.has(p.id) && isSelectable(p, away))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(player => ({ player, starter: false, stats: benchIds.has(player.id) ? selectedStats(player) : player.stats }));
  return [...starters, ...others];
}

export function boosterTargets(state: GameState, match: NonNullable<ReturnType<typeof boosterMatch>>, stat: BoosterCardDef['stat']) {
  const boosted = new Set(state.cardWeek?.matchBoosters?.map(b => b.playerId));
  return availableForMatch(state, match).flatMap(({ player, starter, stats }) =>
    boosted.has(player.id) ? [] : [{ player, starter, before: stats[stat] }]);
}

export function boosterStatLine(before: number, def: BoosterCardDef, level: TraitLevel, match: string): string {
  return `${def.statLabel} ${before} → ${Math.min(STAT_MAX, before + CARD_BOOSTER.GAIN[level])} for ${match}`;
}

export function lineupBoosterLabels(state: GameState): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  const boosts = state.cardWeek?.matchBoosters;
  if (!boosts?.length) return labels;
  const match = boosterMatch(state);
  const statsByPlayer = new Map(match ? availableForMatch(state, match).map(t => [t.player.id, t.stats]) : []);
  for (const boost of boosts) {
    const player = state.squad.find(p => p.id === boost.playerId);
    const def = cardDefById(boost.cardId);
    if (player && def?.kind === 'booster') {
      const stats = statsByPlayer.get(player.id);
      labels.set(player.id, match && !stats ? `${def.statLabel} booster · unavailable for ${match.label}`
        : boosterStatLine((stats ?? player.stats)[def.stat], def, boost.level, match?.label ?? 'the next match'));
    }
  }
  return labels;
}
