import { STAT_MAX } from '../config';
import type { GameState, PlayerStats, Position } from '../core/state';
import { CARD_WEEK } from '../data/cards';
import { cardFor } from '../data/rogueliteDeck';
import { PREPARATION, type PreparationId } from '../data/roguelitePreparations';
import type { RosterEntry, TeamSheet } from '../sim/events';
import type { CardSheetBonuses } from './cardBonuses';
import { cardStatChange } from './cardStatText';

const labels: Record<keyof PlayerStats, string> = {
  speed: 'Speed', strength: 'Strength', handling: 'Handling', stamina: 'Stamina', footyIQ: 'Footy IQ', kicking: 'Kicking',
};

type Change = { entry: RosterEntry; stats: Partial<PlayerStats> };

function changes(
  state: GameState, sheet: TeamSheet, id: PreparationId, named?: readonly string[],
): Change[] | string {
  const starting = (...positions: Position[]) => sheet.roster?.filter(p => positions.includes(p.position)) ?? [];
  const apply = (entries: RosterEntry[], stats: Partial<PlayerStats>) => entries.map(entry => ({ entry, stats }));
  switch (id) {
    case 'chaseSquad': {
      const wings = starting('winger');
      return wings.length === 2 ? apply(wings, { speed: PREPARATION.chaseSquad.speed }) : 'Start both wingers.';
    }
    case 'heavyRotation': {
      const [prop] = starting('prop');
      const subs = sheet.bench?.filter(p => !named || named.slice(1).includes(p.id!)) ?? [];
      if (!prop || (named && prop.id !== named[0])) return 'Start the nominated prop.';
      if (subs.length < PREPARATION.heavyRotation.minimum) return 'Name at least two fit subs on the bench from the original group.';
      return [...apply([prop], { stamina: PREPARATION.heavyRotation.prop }), ...apply(subs, { stamina: PREPARATION.heavyRotation.bench })];
    }
    case 'safeHands': {
      const backs = starting('fullback');
      return backs.length ? apply(backs, PREPARATION.safeHands) : 'Start a fullback.';
    }
    case 'pinThemBack': {
      const kicker = sheet.roster?.find(p => p.id === sheet.kicker);
      return kicker && kicker.id === state.lineup.kicker ? apply([kicker], PREPARATION.pinThemBack)
        : 'Assign a starting goal-kicker in Lineup.';
    }
    case 'slideTogether': {
      if (sheet.tactics?.defence !== 'slide') return 'Select Slide defence in Lineup.';
      const edges = starting('winger', 'centre');
      return edges.length === 3 ? apply(edges, PREPARATION.slideTogether) : 'Start both wingers and a centre.';
    }
    case 'shortSideSession': {
      // The sheet contains only owned, equipped plays and may carry a level suffix.
      if (!sheet.plays?.some(play => play.split(':')[0] === 'short-side-raid')) return 'Own and equip Short-side raid.';
      const pair = starting('halfback', 'hooker');
      return pair.length === 2 ? apply(pair, PREPARATION.shortSideSession) : 'Start a halfback and a hooker.';
    }
  }
}

export interface PreparationRow {
  playerId: string;
  name: string;
  label: string;
  stats: PlayerStats;
}

/** Plan both sides of the exchange before changing a single stat. The same projection drives the phone and kick-off. */
export function preparationRows(
  state: GameState, sheet: TeamSheet, id: PreparationId, bonus: CardSheetBonuses, named?: readonly string[],
): PreparationRow[] | string {
  if (!state.cardWeek || cardFor(state, id)?.kind !== 'preparation' || sheet.clubId !== state.clubId) return 'No preparation available.';
  const group = changes(state, sheet, id, named);
  if (typeof group === 'string') return group;
  const rows: PreparationRow[] = [];
  let benefit = false;
  let cost = false;
  for (const { entry, stats: deltas } of group) {
    if (!entry.id || !entry.stats || (named && !named.includes(entry.id))) return 'Restore the named players to their starting roles.';
    const stats = { ...entry.stats };
    // Ordinary boosters have their own ceiling. Decrees, buffs and levelled plays get first use of the shared budget.
    let room = CARD_WEEK.SHEET_BONUS_CAP - bonus.attack - bonus.playRating - (bonus.ratingByPlayer.get(entry.id) ?? 0)
      - (bonus.strengthByPlayer.get(entry.id) ?? 0);
    for (const change of Object.values(bonus.changesByPlayer?.get(entry.id) ?? {})) room -= Math.max(0, change);
    const lines: string[] = [];
    for (const stat of Object.keys(deltas) as (keyof PlayerStats)[]) {
      const before = stats[stat];
      const amount = Math.min(deltas[stat]!, Math.max(0, room));
      stats[stat] = Math.max(1, Math.min(STAT_MAX, before + amount));
      room -= Math.max(0, amount);
      benefit ||= stats[stat] > before;
      cost ||= stats[stat] < before;
      lines.push(`${labels[stat]} ${cardStatChange(state, before, stats[stat])}`);
    }
    if (id === 'chaseSquad') {
      lines.push(`+${PREPARATION.chaseSquad.fatigue} fatigue after starting`);
      cost = true;
    }
    rows.push({ playerId: entry.id, name: entry.name, label: lines.join(' · '), stats });
  }
  return benefit && cost ? rows : 'No room for this exchange after stat and match limits.';
}
