import { STAT_MAX } from '../config';
import type { GameState, Player, PlayerStats, Position } from '../core/state';
import { CARD_BOOSTER, cardDefById, type BoosterCardDef } from '../data/cards';
import { cardFor } from '../data/rogueliteDeck';
import type { PreparationId } from '../data/roguelitePreparations';
import { preparationRows } from './roguelitePreparations';
import { cardStatChange } from './cardStatText';
import { applySheetBoosters, playerMatchSheet } from './playerMatchSheet';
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

function matchSelection(state: GameState, match: NonNullable<ReturnType<typeof boosterMatch>>) {
  const away = new Set(clubReservations(state).filter(r => reservationCovers(r, match.week)).map(r => r.playerId));
  const injuryRecovery = match.recoveries * injuryRecoveryPerWeek(state.facilities);
  // Recovery runs before kick-off. A ban is served on the fixture, so a gap
  // before the next match cannot use up any of its remaining weeks.
  const squad = state.squad.map(player => ({
    ...player,
    injuredWeeks: Math.max(0, player.injuredWeeks - injuryRecovery),
  }));
  return { away, squad, selection: resolveLineup(state.lineup, squad, away) };
}

export interface PreparationPreview {
  match: string;
  rows: { playerId: string; name: string; label: string }[];
}

export function preparationPreview(state: GameState, id: PreparationId, staged = false): PreparationPreview | string {
  const cw = state.cardWeek;
  if (!cw || cardFor(state, id)?.kind !== 'preparation') return 'This preparation is unavailable.';
  const pending = cw.preparation;
  if (!staged && pending) return 'You already have a preparation waiting. Cancel it in Cards first.';
  if (staged && (pending?.cardId !== id || pending.season !== state.season)) return 'No preparation waiting.';
  const match = boosterMatch(state);
  if (!match || match.fixture.unplayed) return 'No scheduled match this season yet.';
  const { away, squad, selection } = matchSelection(state, match);
  const competition = state.competitions?.instances.find(i => i.id === match.fixture.competitionId);
  const rivalId = match.fixture.homeId === state.clubId ? match.fixture.awayId : match.fixture.homeId;
  const rival = state.league.clubs.find(c => c.id === rivalId);
  if (!selection.starters.some(Boolean)
    || (competition && (rival?.squad?.filter(p => isSelectable(p)).length ?? 0) < competition.definition.lineup.minSquad)) {
    return `${match.label} looks like a walkover.`;
  }
  const projected = { ...state, squad };
  const sheet = playerMatchSheet(projected, selection, away, match.fixture);
  applySheetBoosters(sheet, projected); // No fixture here. Preview the pending card exactly once, below.
  const bonus = cardSheetBonuses(projected, match.fixture, selection);
  const rows = preparationRows(projected, sheet, id, bonus, staged ? pending?.playerIds : undefined);
  return typeof rows === 'string' ? `${match.label} · ${rows}`
    : { match: match.label, rows: rows.map(({ playerId, name, label }) => ({ playerId, name, label })) };
}

function availableForMatch(state: GameState, match: NonNullable<ReturnType<typeof boosterMatch>>) {
  const { squad, away, selection } = matchSelection(state, match);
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

export function boosterStatLine(state: GameState, before: number, def: BoosterCardDef, level: TraitLevel, match: string): string {
  const after = Math.min(STAT_MAX, before + CARD_BOOSTER.GAIN[level]);
  return `${def.statLabel} ${cardStatChange(state, before, after)} for ${match}`;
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
        : boosterStatLine(state, (stats ?? player.stats)[def.stat], def, boost.level, match?.label ?? 'the next match'));
    }
  }
  return labels;
}
