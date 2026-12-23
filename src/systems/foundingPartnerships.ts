import type { GameState, OfferedCard, Player } from '../core/state';
import { PLAYS_BY_ID } from '../data/plays';
import { OPENING_LIBRARY_PICKS } from '../data/roguelite';
import { cardFor, hasVersionedDeck } from '../data/rogueliteDeck';
import { hasWingFinish, TRAITS, traitLevel, type TraitId } from '../data/traits';
import { CALLS, unlockLevel } from '../match/league/calls';
import { PLAYS, playWhenLine, roleSlot } from '../match/league/plays';
import { FULLBACK, KICKER, PROP } from '../match/league/roles';
import { fmtMoney } from '../utils/money';
import { activeCard, openingCardAction, pickBlocked, traitTargets } from './cardWeek';
import { isSelectable, LINEUP_SLOTS, placeAt, positionFit, resolveLineup } from './lineup';
import { ownsPlay, validPlays } from './playbook';
import { awayPlayerIds } from './playerAvailability';
import { coachsOfficeLevel } from './playerMatchSheet';
import { attackCoach } from './staff';
import { isFacilityOpen } from './unlocks';

interface Step {
  cardId: string;
  playerId: string;
  trait?: TraitId;
  released?: string;
}

export interface FoundingPartnership {
  steps: [Step, Step];
  ready: boolean;
  line: string;
  detail: string;
}

const CUT_OUT = 'cut-out-winger';
const left = roleSlot('wing', 'left');
const right = roleSlot('wing', 'right');
const roles = [KICKER, left, right, PROP, FULLBACK];

function supports(player: Player, slot: number): boolean {
  switch (slot) {
    case KICKER: return !!traitLevel(player.traits, 'playmaker');
    case PROP: return !!traitLevel(player.traits, 'offloadKing');
    case FULLBACK: return !!traitLevel(player.traits, 'jets');
    default: return hasWingFinish(player.traits);
  }
}

function targets(state: GameState, card: OfferedCard): (string | undefined)[] {
  if (card.kind === 'player') return [undefined];
  const def = cardFor(state, card.cardId);
  if (def?.kind !== 'trait') return [];
  const slots = def.trait === 'finisher' ? [left, right] : def.trait === 'jets' ? [left, right, FULLBACK]
    : def.trait === 'offloadKing' ? [PROP] : def.trait === 'playmaker' ? [KICKER] : [];
  if (!slots.length || activeCard(state, card.cardId)) return [];
  const { starters } = resolveLineup(state.lineup, state.squad, awayPlayerIds(state));
  // An upgrade to an existing pairing isn't a second route to discover.
  return traitTargets(state, def.trait).flatMap(({ player }) =>
    slots.some(slot => !supports(player, slot) && (player.position === LINEUP_SLOTS[slot] || starters[slot]?.id === player.id))
      ? [player.id] : []);
}

/** Play directly, including with a full hand. Use the actual new identity, release
 * and placement from Play, never the prospect's pre-admission id or its old quote. */
function plays(state: GameState, card: OfferedCard) {
  return targets(state, card).flatMap(target => {
    const result = openingCardAction(state, card.cardId, 'play', target);
    if (typeof result === 'string') return [];
    const playerId = result.joined?.id ?? target;
    if (!playerId) return [];
    const def = cardFor(state, card.cardId);
    const released = result.joined && state.squad.find(p => !result.state.squad.some(q => p.id === q.id));
    const step: Step = { cardId: card.cardId, playerId,
      ...(def?.kind === 'trait' ? { trait: def.trait } : {}), ...(released ? { released: released.name } : {}) };
    return [{ state: result.state, step }];
  });
}

function callNeeds(state: GameState, cutOut: boolean): string[] {
  const needs: string[] = [];
  if (cutOut) {
    const plays = validPlays(state.lineup.plays, state.playbook.owned);
    if (!ownsPlay(state, CUT_OUT)) {
      const coach = attackCoach(state);
      if (coach?.speciality !== PLAYS_BY_ID[CUT_OUT].family) needs.push(coach ? 'switch to a Width coach' : 'hire a Width coach');
      needs.push('learn and equip Cut-out');
    } else if (!plays.includes(CUT_OUT)) needs.push('equip Cut-out');
    if (!plays.includes(CUT_OUT) && plays.length >= PLAYS.takeMax) needs.push('leave one play out');
  } else if (coachsOfficeLevel(state) < unlockLevel('offload')) {
    if (!isFacilityOpen(state, 'coachsOffice')) needs.push('get the blueprint');
    needs.push(`build Coach’s Office level ${unlockLevel('offload')}`);
  }
  if (state.settings.coachCalls === false) needs.push('turn on coach calls');
  return needs;
}

function routes(original: GameState, state: GameState, steps: [Step, Step]): FoundingPartnership[] {
  const away = awayPlayerIds(state);
  const { starters } = resolveLineup(state.lineup, state.squad, away);
  const candidates = (slot: number) => state.squad.filter(p => isSelectable(p, away) && supports(p, slot)
    && (p.position === LINEUP_SLOTS[slot] || starters[slot]?.id === p.id));
  const found: FoundingPartnership[] = [];
  for (const first of [KICKER, PROP]) {
    const cutOut = first === KICKER;
    const runners = cutOut ? [...new Set([...candidates(left), ...candidates(right)])] : candidates(FULLBACK);
    for (const passer of candidates(first)) for (const runner of runners) {
      if (passer === runner || !steps.every(s => s.playerId === passer.id || s.playerId === runner.id)) continue;
      const edge = starters[right]?.id === runner.id ? 'right' : 'left';
      const second = cutOut ? roleSlot('wing', edge) : FULLBACK;
      const needs: string[] = [];
      const fit: string[] = [];
      let lineup = state.lineup;
      for (const [slot, player] of [[first, passer], [second, runner]] as const) {
        const position = LINEUP_SLOTS[slot]!;
        if (starters[slot]?.id !== player.id) {
          needs.push(`start ${player.name} at ${position === 'winger' ? edge + ' wing' : position}`);
          lineup = placeAt(lineup, { kind: 'starter', slot }, player.id, away);
        }
        const rating = positionFit(player.position, position);
        if (rating < 1) fit.push(`${player.name} plays out of position at ${Math.round(rating * 100)}%.`);
      }
      const projected = resolveLineup(lineup, state.squad, away).starters;
      if (projected[first]?.id !== passer.id || projected[second]?.id !== runner.id) continue;
      needs.push(...callNeeds(state, cutOut));
      const plan = steps.map(s => {
        const player = s.playerId === passer.id ? passer : runner;
        return s.trait ? `Give ${player.name} ${TRAITS[s.trait].name}`
          : `Sign ${player.name}${s.released ? ' (release ' + s.released + ')' : ''}`;
      });
      const trait = steps.find(s => s.trait);
      const label = (p: Player) => {
        const firstName = p.name.split(' ')[0]!;
        const name = state.squad.some(q => q.id !== p.id && q.name.split(' ')[0] === firstName) ? p.name : firstName;
        return name + (trait?.playerId === p.id && trait.trait ? ` + ${TRAITS[trait.trait].name}` : '');
      };
      const call = cutOut ? `Cut-out ${edge}` : 'Offload';
      const cost = cutOut && !ownsPlay(state, CUT_OUT) ? [`Cut-out costs ${fmtMoney(PLAYS_BY_ID[CUT_OUT].price)} in the Playbook.`] : [];
      const when = cutOut ? playWhenLine(PLAYS_BY_ID[CUT_OUT], true)
        : `Call on tackles 1–${CALLS.offload.beforeTackle}. The Jets fullback supports the prop for ${CALLS.offload.plays} carries.`;
      found.push({
        steps, ready: !needs.length,
        line: `${call} · ${label(passer)} → ${label(runner)}. ${needs.length ? 'First ' + needs.join(', ') : 'Ready after both cards'}.`,
        detail: [`${plan.join(' → ')}. ${fmtMoney(original.money - state.money)} for the cards.`, ...cost, ...fit, when].join(' '),
      });
    }
  }
  return found;
}

/** The shadow opening contains only faces the coach can use together. Even
 * rebinding a recruit during a probe can't visit a face-down prospect. */
export function foundingPartnerships(state: GameState, revealed: number, selectedLibraryId?: string): FoundingPartnership[] {
  const career = state.roguelite;
  if (!career || !hasVersionedDeck(state) || pickBlocked(state)) return [];
  const opening = career.opening;
  const available = (card: OfferedCard) => !opening.confirmed || opening.remaining.includes(card.cardId);
  const pack = opening.pack.slice(0, Math.max(0, revealed)).filter(available);
  const library = !opening.picks.length && !selectedLibraryId ? [] : opening.library.filter(card => available(card) && (opening.picks.includes(card.cardId)
    || (!opening.confirmed && opening.picks.length < OPENING_LIBRARY_PICKS && card.cardId === selectedLibraryId)));
  const cards = [...pack, ...library].filter(c => c.kind === 'trait'
    || (c.kind === 'player' && roles.some(slot => LINEUP_SLOTS[slot] === c.player.position)));
  if (cards.length < 2 || !cards.some(c => c.kind === 'player')) return [];
  const probe = { ...state, roguelite: { ...career, opening: { confirmed: true, pack, library,
    picks: library.map(c => c.cardId), remaining: cards.map(c => c.cardId) } } };
  const found = new Map<string, FoundingPartnership>();
  for (const a of cards) for (const first of plays(probe, a)) {
    for (const b of cards) {
      if (a === b || (a.kind !== 'player' && b.kind !== 'player')) continue;
      for (const second of plays(first.state, b)) {
        for (const route of routes(state, second.state, [first.step, second.step])) {
          // Both orders must be tested. Only advertise one working order per pairing.
          const key = [a.cardId, b.cardId].sort().join('/') + route.line;
          if (!found.has(key)) found.set(key, route);
        }
      }
    }
  }
  return [...found.values()].sort((a, b) => Number(b.ready) - Number(a.ready) || a.line.length - b.line.length);
}
