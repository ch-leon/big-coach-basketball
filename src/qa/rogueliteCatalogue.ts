// QA only (#1304). Compare the first view of a choice, before a keep changes
// the price, the recipient or the other four cards on screen.
import type { GameState, OfferedCard, Position } from '../core/state';
import { CARD_WEEK, type CardDef } from '../data/cards';
import { cardFor, deckCards, deckVersion } from '../data/rogueliteDeck';
import type { DeckSource } from '../data/rogueliteSets';
import { OPENING_PACK_SIZE } from '../data/roguelite';
import { specialistById } from '../data/rogueliteSpecialists';
import { hasTrait, hasWingFinish, type TraitId } from '../data/traits';
// Slot indices in LINEUP_SLOTS order, the same order as the live sim's roles
// (match/league/roles.ts). Read from the club shell so this QA file adds no new
// import of the rugby league code (tests/qa/sportBoundary.test.ts).
import { LINEUP_SLOTS, resolveLineup } from '../systems/lineup';
import { cardFloorMan, firstCardTarget, openingCardAction, openingCardView, playCard, type CardFaceView } from '../systems/cardWeek';
import { awayPlayerIds } from '../systems/playerAssignments';
import { coachsOfficeLevel } from '../systems/playerMatchSheet';
import { applyPlayerSale, quotePlayerSale } from '../systems/playerTransfers';
import { ownsPlay } from '../systems/playbook';

export type Counts = Record<string, number>;
export function count(tally: Counts, key: string): void { tally[key] = (tally[key] ?? 0) + 1; }

// Count the definitions this save can actually resolve. Dynamic recruit
// faces, legacy imports, gifts and Finn's separate reward never add rows.
export function inventory(state: GameState) {
  const version = deckVersion(state);
  type Row = Pick<CardDef, 'id' | 'kind' | 'title' | 'tier'> & { sources: DeckSource[] };
  const rows = new Map<string, Row>();
  for (const source of ['founding', 'library', 'match', 'decree'] as const) {
    for (const def of deckCards(version, source)) {
      const { id, kind, title, tier } = def;
      const row: Row = rows.get(id) ?? { id, kind, title, tier, sources: [] };
      if (row.sources.includes(source) || cardFor(state, id) !== def) throw new Error(`Ambiguous ${id} in ${source}`);
      row.sources.push(source);
      rows.set(id, row);
    }
  }
  return [...rows.values()];
}

export function choiceTotals() {
  return { offers: 0, slots: 0, empty: 0, short: 0, staff: 0, repeats: 0, unaffordable: 0,
    refused: 0, fullHand: 0, levelII: 0, levelIII: 0,
    families: {} as Counts, kinds: {} as Counts, ids: {} as Counts, playable: {} as Counts };
}

type Face = CardFaceView & { takeRefusal?: string | null };
export function observeChoices(totals: ReturnType<typeof choiceTotals>, seen: Set<string>, money: number,
  faces: readonly Face[], source: 'founding' | 'match' | 'decree'): void {
  const expected = source === 'founding' ? OPENING_PACK_SIZE : CARD_WEEK.PICKS[source].show;
  totals.offers++;
  if (faces.length === 0) totals.empty++;
  else if (faces.length < expected) totals.short++;
  if (faces.length > expected || new Set(faces.map(f => f.cardId)).size !== faces.length)
    throw new Error(`Oversized or duplicate ${source} choice`);
  for (const face of faces) {
    totals.slots++;
    count(totals.families, face.family);
    count(totals.kinds, face.kind);
    if (face.price > Math.max(0, money)) totals.unaffordable++;
    if (face.refusal) totals.refused++;
    if (face.takeRefusal?.includes('hand is full')) totals.fullHand++;
    // A supplied slot affects the distribution. Its copy or staff-play ID
    // cannot demonstrate reachability in the ordinary draw.
    if (face.source) { totals.staff++; continue; }
    count(totals.ids, face.cardId);
    if (!face.refusal) count(totals.playable, face.cardId);
    if (seen.has(face.cardId)) totals.repeats++;
    seen.add(face.cardId);
    if (face.upgrade && (!face.refusal || face.takeRefusal === null)) {
      if (face.level === 2) totals.levelII++;
      if (face.level === 3) totals.levelIII++;
    }
  }
}

// The Academy shares its pack with Local but has a different incumbent.
// On a separate branch, hold the prospect and sell his incumbent to an
// actual bidder. Every price and player check still runs at confirmation.
export function signedAfterSale(state: GameState, card: OfferedCard, face: CardFaceView): boolean {
  if (!face.refusal || card.kind !== 'player' || !specialistById(card.cardId)) return false;
  const { man } = cardFloorMan(state.squad, card.player.position);
  const held = openingCardAction(state, card.cardId, 'take');
  if (!man || typeof held === 'string' || state.cardWeek!.hand.length) return false;
  const quote = quotePlayerSale(held.state, man.id);
  if (!quote.ok) return false;
  const sale = applyPlayerSale(held.state, quote.offer);
  if (!sale.ok) return false;
  const play = playCard(sale.state, 0);
  return typeof play !== 'string' && !!play.joined && play.joined.catalogueId === card.player.catalogueId
    && play.joined.deal?.salary === card.salary && sale.state.money - play.state.money === face.price
    && play.state.squad.length === state.squad.length;
}

export function targetFor(state: GameState, face: CardFaceView): string | undefined {
  if (!face.targets?.length) return firstCardTarget(face);
  const targets = face.targets;
  const starter = (id: string) => state.lineup.starters.includes(id);
  const score = (target: typeof targets[number]) =>
    Number(starter(target.playerId)) + ('suited' in target && target.suited ? 2 : 0);
  return [...targets].sort((a, b) => score(b) - score(a))[0]?.playerId;
}

// Reproduce the original #1291 observation independently of new UI hints.
// This is a potential link, even if the coach, play or lineup is missing.
export function recruitOpportunity(state: GameState, pack: readonly OfferedCard[], faces: readonly CardFaceView[]) {
  const visible = (face: CardFaceView) => face.kind === 'player' && !face.refusal && !!face.pairingLines?.length;
  if (faces.some(visible)) return 'immediate';
  for (const card of pack) {
    let targets: (string | undefined)[];
    if (card.kind === 'player' && ['halfback', 'winger', 'prop', 'fullback'].includes(card.player.position)) targets = [undefined];
    else if (card.kind === 'trait') {
      const def = cardFor(state, card.cardId);
      if (def?.kind !== 'trait') continue;
      const roles: Partial<Record<TraitId, Position[]>> = {
        finisher: ['winger'], playmaker: ['halfback'], offloadKing: ['prop'], jets: ['winger', 'fullback'],
      };
      const positions = roles[def.trait];
      if (!positions) continue;
      targets = state.squad.filter(p => positions.includes(p.position)).map(p => p.id);
    } else continue;
    for (const id of targets) {
      const first = openingCardAction(state, card.cardId, 'play', id);
      if (typeof first === 'string' || first.failed) continue;
      for (const [index, recruit] of pack.entries()) {
        if (card === recruit || recruit.kind !== 'player' || !visible(openingCardView(first.state, recruit, index))) continue;
        const second = openingCardAction(first.state, recruit.cardId, 'play');
        if (typeof second !== 'string' && !second.failed) return 'twoStep';
      }
    }
  }
  return 'neither';
}

// An equipped play or unlocked call does not guarantee the right phase,
// a successful release or metres gained.
const OFFLOAD_UNLOCK_LEVEL = 1;

export function selectedPair(state: GameState) {
  const { starters } = resolveLineup(state.lineup, state.squad, awayPlayerIds(state));
  const edge = hasTrait(starters[LINEUP_SLOTS.indexOf('halfback')]?.traits, 'playmaker')
    && starters.some((p, i) => LINEUP_SLOTS[i] === 'winger' && hasWingFinish(p?.traits));
  const middle = hasTrait(starters[LINEUP_SLOTS.indexOf('prop')]?.traits, 'offloadKing')
    && hasTrait(starters[LINEUP_SLOTS.indexOf('fullback')]?.traits, 'jets');
  const equipped = edge && ownsPlay(state, 'cut-out-winger') && state.lineup.plays.includes('cut-out-winger');
  // Offload unlocks at Coach's Office level 1 (match/league/calls.ts unlockLevel('offload')).
  const unlocked = middle && state.settings.coachCalls !== false && coachsOfficeLevel(state) >= OFFLOAD_UNLOCK_LEVEL;
  return { selected: edge || middle, available: equipped || unlocked };
}
