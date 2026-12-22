// Partner training (#1301). Only complete, useful pairs reach the review screen.
// A selection is a quote for these two players and these values, never a patch.
import type { GameState, Player } from '../core/state';
import { STAT_MAX } from '../config';
import { SHOWN_STAT_LABELS, WEEKLY_FATIGUE } from '../data/cards';
import type { DrillStat, PartnerDrillCardDef, PartnerRole } from '../data/partnerDrills';
import { POSITION_GROUPS, positionLabel } from '../data/player';
import { cardFor } from '../data/rogueliteDeck';
import { FIT, LINEUP_SLOTS, positionFit } from './lineup';
import { awayPlayerIds } from './playerAvailability';
import { weeklyFatigueOf } from './weeklyFatigue';
import { rogueliteStat } from './cardStatText';

export interface DrillPartner {
  playerId: string;
  name: string;
  role: string;
  changes: { stat: DrillStat | 'fatigue'; before: number; after: number; ceiling: number }[];
}

export interface DrillPair {
  key: string;
  players: [DrillPartner, DrillPartner];
}

export const NO_DRILL_PAIR = 'No available pair can complete this drill. Check positions, ceilings and fatigue.';

function roleLabel(state: GameState, player: Player, role: PartnerRole, chase: boolean): string | undefined {
  const { position, id, age } = player;
  const slot = LINEUP_SLOTS[state.lineup.starters.indexOf(id)];
  const natural = positionLabel(position);
  switch (role) {
    case 'half': return POSITION_GROUPS[position] === 'halves' ? natural : undefined;
    case 'outside back':
      if (POSITION_GROUPS[position] === 'outside-backs') return natural;
      // Most natural outside backs have no stamina ceiling. Cover named in
      // the outside backs may chase too, using only their own stored ceilings.
      return chase && slot && POSITION_GROUPS[slot] === 'outside-backs' ? `${positionLabel(slot)} cover · ${natural}` : undefined;
    case 'middle': return position === 'prop' || position === 'lock' ? natural : undefined;
    case 'hooker': return position === 'hooker' ? natural : undefined;
    case 'mentor': return age >= 30 ? `Mentor · ${age}` : undefined;
    case 'junior': return age <= 21 ? `Junior · ${age}` : undefined;
    case 'bench': return state.lineup.bench.includes(id) ? `Bench · ${natural}` : undefined;
    case 'starter': return slot ? `Starter · ${positionLabel(slot)}` : undefined;
    case 'second-rower': return position === 'second-row' ? natural : undefined;
    case 'centre': return position === 'centre' ? natural : undefined;
  }
}

function partner(state: GameState, player: Player, assignment: PartnerDrillCardDef['pair'][number], chase: boolean): DrillPartner | undefined {
  const role = roleLabel(state, player, assignment.role, chase);
  if (!role) return;
  const changes: DrillPartner['changes'] = [];
  for (const stat of assignment.gains) {
    const before = player.stats[stat];
    const ceiling = Math.min(STAT_MAX, player.ceilings[stat] ?? before);
    if (ceiling - before < 1) return;
    changes.push({ stat, before, after: before + 1, ceiling });
  }
  if (assignment.fatigue) {
    const before = weeklyFatigueOf(state, player.id);
    const after = before + assignment.fatigue;
    if (after > WEEKLY_FATIGUE.MAX) return;
    changes.push({ stat: 'fatigue', before, after, ceiling: WEEKLY_FATIGUE.MAX });
  }
  return { playerId: player.id, name: player.name, role, changes };
}

export function partnerDrillPairs(state: GameState, cardId: string, firstOnly = false): DrillPair[] {
  const def = cardFor(state, cardId);
  if (!state.cardWeek || def?.kind !== 'partnerDrill') return [];
  const away = awayPlayerIds(state);
  const chase = def.id === 'chaseInPairs';
  const candidates = state.squad.filter(p => !p.departed && !p.junior && !away.has(p.id) && p.injuredWeeks <= 0);
  const pairs: DrillPair[] = [];
  const second = candidates.flatMap(p => partner(state, p, def.pair[1], chase) ?? []);
  for (const player of candidates) {
    const first = partner(state, player, def.pair[0], chase);
    if (!first) continue;
    for (const other of second) {
      if (player.id === other.playerId || chase && player.id > other.playerId) continue;
      if (def.id === 'coverTraining') {
        const slot = LINEUP_SLOTS[state.lineup.starters.indexOf(other.playerId)]!;
        if (positionFit(player.position, slot) !== FIT.related) continue;
      }
      const players: DrillPair['players'] = [first, other];
      pairs.push({ key: JSON.stringify([cardId, state.season, state.week, players]), players });
      if (firstOnly) return pairs;
    }
  }
  return pairs;
}

export function drillChangeLine(change: DrillPartner['changes'][number]): string {
  const label = change.stat === 'fatigue' ? 'Fatigue' : SHOWN_STAT_LABELS[change.stat];
  const limit = change.stat === 'fatigue' ? 'max' : 'ceiling';
  return `${label} ${rogueliteStat(change.before)} → ${rogueliteStat(change.after)} · ${limit} ${rogueliteStat(change.ceiling)}`;
}

export function applyPartnerDrill(state: GameState, cardId: string, key?: string): { state: GameState; outcome: string } | string {
  const pairs = partnerDrillPairs(state, cardId);
  if (!pairs.length) return NO_DRILL_PAIR;
  if (!key) return 'Choose two players for this drill.';
  const pair = pairs.find(option => option.key === key);
  if (!pair) return 'That pair has changed or is unavailable. Choose again.';
  const cardWeek = state.cardWeek!;
  let weeklyFatigue = cardWeek.weeklyFatigue;
  const squad = state.squad.map(player => {
    const member = pair.players.find(p => p.playerId === player.id);
    if (!member) return player;
    const stats = { ...player.stats };
    for (const { stat, after } of member.changes) {
      if (stat === 'fatigue') weeklyFatigue = { ...weeklyFatigue, [player.id]: after };
      else stats[stat] = after;
    }
    return { ...player, stats };
  });
  return {
    state: { ...state, squad, cardWeek: { ...cardWeek, weeklyFatigue } },
    outcome: pair.players.map(p => `${p.name} · ${p.changes.map(drillChangeLine).join(', ')}.`).join(' '),
  };
}
