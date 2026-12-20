import { applyClubExpense, clubExpenseOptions, type ExpenseOption } from './clubExpenses';
import { applyPartnerDrill, NO_DRILL_PAIR, partnerDrillPairs, type DrillPair } from './partnerDrills';
import { weeklyRecovery } from './weeklyFatigue';
import { miniMissionTickFact } from './miniMissions/facts';
import { AU_PACK } from '../content';
import { UK_NAMES } from '../content/ukNames';
import { awaitingCampReplay } from './parkedLeagueFixture';
// src/systems/cardWeek.ts — the card week (#846, Labs): a League career that
// chose it gets picks before round 1 and after each League match it plays
// (up to CARD_WEEK.MAX_OWED match picks waiting). The cards are in
// data/cards.ts. Pure functions plus one tick hook and store actions for the UI.
//
// A career is a card-week career only when state.cardWeek exists; every path
// here is guarded on it, so any other career plays exactly as before. The
// cards on show are resolved when they are drawn (the player a card
// brings, who he would replace, the play, the hire's name) and saved, so a
// reload shows the same offer. Randomness comes from the card week's own
// stream (state.cardWeek.rng): drawing never moves rngSeed or the events deck.
// Cash and board patience use the existing event effects. Signing fees book
// to Transfers; cash cards and rerolls book to Events.
import { getState, setState, stateInstallation, type ActiveCard, type CardHistoryEntry, type CardOffer, type CardStrike, type CardWeekState, type StaffMember, type Fixture, type GameState, type LastMatchImpact, type OfferedCard, type Player, type Position } from '../core/state';
import { bus } from '../core/events';
import { recordLeagueMiniMissionTick, registerLeagueRolloverHook, registerTickHook, TICK_ORDER, weekHeld } from '../core/time';
import { getActiveSlot, saveIfChanged } from '../core/save';
import { careerNamespace } from '../core/storage/local';
import { careerActionClock, elapsedInterval } from '../core/season';
import { holdsSeparateCopies, BLUEPRINT_SAVE_VERSION, BOOSTER_CARD_SAVE_VERSION, BOOSTER_CARDS, CARD_BOOSTER, CAP_BOOST_SAVE_VERSION, CARD_PASS, CARD_PLAYER_FEE_MULTIPLE, CARD_RECOVERY, CARD_SPONSOR, CARD_TRAINING, CARD_WEEK, SPONSOR_CARD_SAVE_VERSION, TRAINING_CARDS, TRAINING_CARD_SAVE_VERSION, coachedPlayFromCardId, type BlueprintCardDef, type CardDef, type CardKind, type TrainingCardDef } from '../data/cards';
import { FACILITY_CATALOG } from '../data/facility';
import { FINANCE_TIERS } from '../data/financeRules';
import { generatePlayerAround, overallRating, POSITIONS, shownStats } from '../data/player';
import { profileAppearanceKey } from '../data/playerAppearance';
import { PLAYS_BY_ID, PLAY_IDS, playsOfFamily, type PlayId } from '../data/plays';
import { ROMAN, TRAITS, traitLevel, withTrait, type TraitLevel } from '../data/traits';
import { randomName } from '../data/names';
import { BOARD, SQUAD_CAP, STAT_MAX } from '../config';
import { MICK_CARD } from '../data/mickDerby';
import { mickProspect } from '../data/mickProspect';
import { finnMarlowV1 } from '../content/career/finnMarlow.v1';
import { cardFor, deckCards, deckVersion, drawWeights, expansionAllowed, hasVersionedDeck } from '../data/rogueliteDeck';
import { OPENING_PACK_SIZE, type RogueliteOpening } from '../data/roguelite';
import { makeRng, type Rng } from '../utils/rng';
import { rivalPlayer, RIVAL_POSITION_MIN, withDerivedStrength } from './rivals';
import { fmtMoney } from '../utils/money';
import { applyEffects, deckWaitsForLeagueChoice, type Applied } from './events';
import { capRoomFor, commitment, publishedCap, reconcileProtection, releaseTerms, salaryDemand, signForRestOfSeason, type CapAccount } from './cap';
import { releasedState } from './freeagency';
import { effectiveRating, FIT, placeSigning, playerFit } from './lineup';
import { awayPlayerIds, campDisposalProblem } from './playerAssignments';
import { rosterIntervalProblem } from './playerAssignmentCommit';
import { admitGeneratedPeople, bookPlayerMovement, closeClubSpell, hasFixedRecruitIntake, openClubSpell } from './playerCareer';
import { buyRefusal, ownsPlay } from './playbook';
import { appointFeeWaived, ATTACK_COACHES, hireRefusal, newStaffMember, STAFF, STAFF_APPOINTMENT_PRICES, staffWages, type StaffHire } from './staff';
import { emptyTally, foldEvents } from './stats';
import { PLAYER_ID } from './fixtures';
import { currentDecree } from './cardBonuses';
import { needsNominee } from '../data/rogueliteDecrees';
import { decreeAchievable, decreeAdoptionProblem, decreeDetail, nominees } from './rogueliteDecrees';
import { weeklyWages } from './economy';
import type { MatchEvent } from '../sim/events';
import { applyRecoveryCard, recoveryCandidates, recoveryEffect, recoveryTargetViews } from './recoveryCards';
import { advanceStaffCardCadence, coachedPlayCandidates, retainStaffCards, STAFF_CARD_SOURCE_LABEL, supplyStaffPick } from './cardWeekStaff';
import { facilityOpeningLine, isFacilityOpen } from './unlocks';
import { matchIncomeTier } from './matchIncome';
import { cardPairingLines, traitPairingLine } from './cardPairings';
import { traitMult } from './training';
import { boosterMatch, boosterStatLine, boosterTargets, preparationPreview, type PreparationPreview } from './matchBoosters';
import { cardStatChange, displayedRating, rogueliteStat } from './cardStatText';
import { specialRecruitDraw } from './specialRecruitment';
import { recruitSignature, specialistById } from '../data/rogueliteSpecialists';
import { specialistPlayer, specialistPreview, validSpecialistRecruit } from './rogueliteSpecialists';
import { signSponsorDeal, sponsorCondition, sponsorDealRefusal } from './sponsorDeals';
import { isRogueliteSponsor, ROGUELITE_SPONSORS } from '../data/rogueliteSponsors';
import { sponsorFixtureLine } from './rogueliteSponsors';
export { recoveryCandidates } from './recoveryCards';

// ── Eligibility ──────────────────────────────────────────────────────────────

/**
 * A player card's floor at `position` (the card's man must beat it): the club's
 * best natural player there, by overall. With none, the best man from a related
 * position by his rating there (×0.92), and with none of those either, the best
 * man anywhere by his rating there. A star from another position does not set
 * it: at 0.8 fit he would push a card's man far above the club's real level.
 */
export function cardFloor(squad: readonly Player[], position: Position): number {
  return cardFloorMan(squad, position).rating;
}

/** The card floor and the man who sets it; `natural` is false when it came from a fallback (nobody plays there). */
export function cardFloorMan(squad: readonly Player[], position: Position): { rating: number; man: Player | null; natural: boolean } {
  const best = (players: readonly Player[], rate: (p: Player) => number): { rating: number; man: Player } | null => {
    let top: { rating: number; man: Player } | null = null;
    for (const p of players) {
      const r = rate(p);
      if (!top || r > top.rating || (r === top.rating && p.id < top.man.id)) top = { rating: r, man: p };
    }
    return top;
  };
  const natural = best(squad.filter((p) => playerFit(p, position) === FIT.same), overallRating);
  if (natural) return { ...natural, natural: true };
  const other = best(squad.filter((p) => playerFit(p, position) === FIT.related), (p) => effectiveRating(p, position))
    ?? best(squad, (p) => effectiveRating(p, position));
  return other ? { ...other, natural: false } : { rating: 0, man: null, natural: false };
}

/** The position with the lowest card floor (the dilemma card's man plays there); ties go to the formation order. */
function weakestPosition(squad: readonly Player[]): Position {
  const order: Position[] = ['fullback', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row', 'lock'];
  return order.reduce((weak, pos) => (cardFloor(squad, pos) < cardFloor(squad, weak) ? pos : weak), order[0]!);
}

/** A staff card's hire. */
function hireOf(def: Extract<CardDef, { kind: 'staff' }>): StaffHire {
  return typeof def.role === 'string' ? def.role : { attackCoach: def.role.attackCoach };
}

/** The plays the club could buy today with money no object, and doesn't own. */
export function freePlayCandidates(state: GameState): PlayId[] {
  const rich = { ...state, money: Number.MAX_SAFE_INTEGER };
  return PLAY_IDS.filter((id) => buyRefusal(rich, id) === null);
}

/** Squad members a trait card could go to now, with the level each would reach: not away, and not already at III. */
export function traitTargets(state: GameState, trait: Extract<CardDef, { kind: 'trait' }>['trait']): { player: Player; level: TraitLevel }[] {
  const away = awayPlayerIds(state);
  return state.squad
    .filter((p) => !away.has(p.id) && traitLevel(p.traits, trait) < 3)
    .map((p) => ({ player: p, level: (traitLevel(p.traits, trait) + 1) as TraitLevel }));
}

/** Use the same ceiling for the offer, its target preview and actual play. */
function trainingTargets(state: GameState, stat: TrainingCardDef['stat']): { player: Player; after: number }[] {
  const away = awayPlayerIds(state);
  return state.squad.flatMap(player => {
    const before = player.stats[stat];
    const ceiling = Math.min(STAT_MAX, player.ceilings[stat] ?? before);
    return away.has(player.id) || ceiling - before < 1
      ? [] : [{ player, after: Math.min(ceiling, before + CARD_TRAINING.GAIN) }];
  });
}

const TRAINING_NO_TARGET = 'No available squad player can improve this stat.';

/** A recruit or hire stops being active when they leave. Cash records its last payout. */
export function activeCard(state: GameState, cardId: string): ActiveCard | undefined {
  if (!expansionAllowed(deckVersion(state), cardId)) return undefined;
  return state.cardWeek?.active.find(card => {
    if (card.cardId !== cardId) return false;
    switch (card.kind) {
      case 'player': case 'dilemma': case 'trait': return state.squad.some(p => p.id === card.playerId);
      case 'staff': return state.staff.some(member => sameHire(card.member, member));
      case 'setPlay': return ownsPlay(state, card.playId);
      case 'cash': return true;
      case 'decree': return currentDecree(state) === card.cardId;
      default: return false;
    }
  });
}

function nextCardLevel(state: GameState, cardId: string): TraitLevel | null {
  const def = cardFor(state, cardId);
  if (def && (holdsSeparateCopies(def.kind) || def.kind === 'blueprint')) return 1;
  const held = state.cardWeek?.hand.find(h => h.cardId === cardId);
  const active = activeCard(state, cardId);
  const player = active?.kind === 'trait' ? state.squad.find(p => p.id === active.playerId) : undefined;
  const trait = player && def?.kind === 'trait' ? traitLevel(player.traits, def.trait) : 0;
  const level = Math.max(held?.level ?? 0, active?.level ?? 0, trait);
  return level === 3 ? null : (level + 1) as TraitLevel;
}

const CAP_BOOST_MAX_REASON = 'Your salary cap is already at the maximum level.';

function boostedCapAccount(account: CapAccount): CapAccount | null {
  const level = account.purchasedLevel;
  return level === 3 ? null : { ...account, purchasedLevel: (level + 1) as CapAccount['purchasedLevel'] };
}

function capBoostTakeRefusal(state: GameState): string | null {
  const level = state.capAccount.purchasedLevel;
  if (level === 3) return CAP_BOOST_MAX_REASON;
  const held = state.cardWeek?.hand.filter(card => card.offered.kind === 'capBoost').length ?? 0;
  return level + held >= 3 ? 'Your held Cap boosts already take your salary cap to the maximum level.' : null;
}

function blueprintRefusal(state: GameState, def: BlueprintCardDef): string | null {
  if (isFacilityOpen(state, def.facility)) return `${FACILITY_CATALOG[def.facility].name} is already open.`;
  return state.cardWeek?.hand.some(card => card.cardId === def.id) ? 'This blueprint is already in your hand.' : null;
}

// A held appointment can become ineligible while another offer is waiting.
// Only the same card hire can receive the duplicate's wage reduction.
function coachCardProblem(state: GameState, def: CardDef): string | null {
  if (def.kind !== 'staff' || expansionAllowed(0, def.id) || activeCard(state, def.id)) return null;
  return hireRefusal(state, hireOf(def));
}

/** Can `def` go in a pick now, before any dice? A player card may still sit out once it is rolled (resolveCard). */
function eligibleBeforeDice(state: GameState, def: CardDef): boolean {
  if (def.kind === 'recovery') return recoveryCandidates(state).some(card => card.id === def.id);
  if (def.kind === 'blueprint') return state.version >= BLUEPRINT_SAVE_VERSION && blueprintRefusal(state, def) === null;
  if (def.kind === 'capBoost') return state.version >= CAP_BOOST_SAVE_VERSION && capBoostTakeRefusal(state) === null;
  if (def.kind === 'preparation') return typeof preparationPreview(state, def.id) !== 'string';
  if (def.kind === 'sponsor') return state.version >= SPONSOR_CARD_SAVE_VERSION && sponsorDealRefusal(state, def.id) === null;
  if (def.kind === 'booster') {
    if (state.version < BOOSTER_CARD_SAVE_VERSION || !nextCardLevel(state, def.id)) return false;
    const match = boosterMatch(state);
    return !!match && boosterTargets(state, match, def.stat).some(({ before }) => before < STAT_MAX);
  }
  if (def.kind === 'clubExpense') return clubExpenseOptions(state, def.id).length > 0;
  if (def.kind === 'partnerDrill') return partnerDrillPairs(state, def.id, true).length > 0;
  if (def.kind === 'training') return state.version >= TRAINING_CARD_SAVE_VERSION && trainingTargets(state, def.stat).length > 0;
  if (!nextCardLevel(state, def.id)) return false;
  if (coachCardProblem(state, def)) return false;
  if (gambleRefusal(state, def)) return false;
  const held = state.cardWeek?.hand.find(h => h.cardId === def.id);
  if (held && recruitUpgradeRefusal(state, held.offered)) return false;
  const active = activeCard(state, def.id);
  if (active?.kind === 'player' || active?.kind === 'dilemma') {
    const player = state.squad.find(p => p.id === active.playerId)!;
    return overallRating(player) < STAT_MAX
      || (active.kind === 'player' && traitLevel(player.traits, recruitSignature(def.id, player.position)) < 3);
  }
  if (held || active) {
    return active?.kind !== 'trait' || !awayPlayerIds(state).has(active.playerId);
  }
  switch (def.kind) {
    case 'player': return true;
    // The dilemma never takes the board's last point of patience: at zero the board sacks the coach.
    case 'dilemma': return gambleRefusal(state, def) === null;
    case 'staff': return hireRefusal(state, hireOf(def)) === null;
    case 'setPlay': return freePlayCandidates(state).length > 0;
    case 'trait': return traitTargets(state, def.trait).length > 0;
    case 'cash': return true;
    case 'decree': return false;
  }
}

// ── Room for a card player ───────────────────────────────────────────────────

/** Would a man on `salary` fit the squad limit and this season's cap, with `without` gone? */
function fits(state: GameState, salary: number, without?: string): boolean {
  const squad = without ? state.squad.filter((p) => p.id !== without) : state.squad;
  return squad.length < SQUAD_CAP && capRoomFor(squad, state.capAccount, careerActionClock(state).season, salary);
}

/** Could he be released now to make room: in the squad, not away or booked, no running scholarship, and the payout affordable? */
function releasable(state: GameState, p: Player): boolean {
  const clock = careerActionClock(state);
  if (awayPlayerIds(state).has(p.id) || campDisposalProblem(state, p.id) !== null) return false;
  if (p.emergencyDealEndSeason !== undefined && p.emergencyDealEndSeason >= clock.season) return false;
  return state.money >= releaseTerms(p, clock.season, clock.week, clock.duration).payout;
}

/**
 * Who a card player on `salary` replaces when the squad or the cap has no room:
 * the weakest man at his position, else the weakest man outside the nine, whose
 * release makes the signing legal. Undefined when he fits as things are; null
 * when no release would make room (the card is not offered).
 */
export function replacementFor(state: GameState, position: Position, salary: number, protectedId?: string): Player | null | undefined {
  if (fits(state, salary)) return undefined;
  const starters = new Set(state.lineup.starters.filter((id): id is string => id !== null));
  const weakest = (a: Player, b: Player): number => overallRating(a) - overallRating(b) || a.id.localeCompare(b.id);
  const candidates = [
    ...state.squad.filter((p) => p.position === position).sort(weakest),
    ...state.squad.filter((p) => p.position !== position && !starters.has(p.id)).sort(weakest),
  ];
  return candidates.find((p) => p.id !== protectedId && releasable(state, p) && fits(state, salary, p.id)) ?? null;
}

// ── Drawing ──────────────────────────────────────────────────────────────────

/** A player card's man: generated around the card floor at his position plus the card's margin, and better than the floor. */
function resolvePlayer(state: GameState, def: Extract<CardDef, { kind: 'player' | 'dilemma' }>, rng: Rng,
  fixed: ReturnType<typeof specialRecruitDraw>): OfferedCard | null {
  const position = def.kind === 'player' ? def.position : weakestPosition(state.squad);
  const floor = cardFloor(state.squad, position);
  // No card at the position of the club's best player: built on his rating, a gold man there came out in the 90s.
  if (floor >= Math.max(0, ...state.squad.map(overallRating))) return null;
  const specialist = specialistById(def.id);
  if (specialist) {
    if (overallRating(specialist.profile) <= floor) return null;
    const salary = salaryDemand(specialist.profile);
    const replaces = replacementFor(state, position, salary);
    if (replaces === null || !fixed.reserve(specialist.profile.id, specialist.profile.name)) return null;
    return { cardId: def.id, kind: 'player', player: specialistPlayer(specialist), salary,
      ...(replaces ? { replacesId: replaces.id, replacesName: replaces.name } : {}) };
  }
  const target = Math.min(99, floor + def.margin);
  for (let i = 0; i < CARD_WEEK.PLAYER_TRIES; i++) {
    const player = generatePlayerAround(rng, target, {
      position, names: state.pack === 'uk' ? UK_NAMES : AU_PACK.names, seasonWeeks: careerActionClock(state).duration,
    });
    if (overallRating(player) <= floor) continue;
    const salary = salaryDemand(player);
    const replaces = replacementFor(state, position, salary);
    if (replaces === null) return null;
    return {
      cardId: def.id, kind: def.kind, player: fixed.draw(player, 'card-week-offer', target, floor), salary,
      ...(replaces ? { replacesId: replaces.id, replacesName: replaces.name } : {}),
    };
  }
  return null;
}

function existingCardFace(state: GameState, def: CardDef): OfferedCard | undefined {
  // Consumables have their own face (a held recovery card may be staff-marked).
  if (holdsSeparateCopies(def.kind) || def.kind === 'blueprint') return undefined;
  const held = state.cardWeek?.hand.find(h => h.cardId === def.id);
  if (held) return held.offered;
  const active = activeCard(state, def.id);
  switch (active?.kind) {
    case 'player': case 'dilemma': {
      const player = state.squad.find(p => p.id === active.playerId)!;
      return { cardId: def.id, kind: active.kind, player, salary: player.deal?.salary ?? salaryDemand(player) };
    }
    case 'staff': return { cardId: def.id, kind: 'staff', name: active.member.name };
    case 'setPlay': return { cardId: def.id, kind: 'setPlay', playId: active.playId };
  }
  return undefined;
}

/** Settle what a drawn card brings (pure, rolls `rng`), or null when it can't be offered after all. */
function resolveCard(state: GameState, def: CardDef, rng: Rng, fixed: ReturnType<typeof specialRecruitDraw>,
  excludePlays: readonly PlayId[] = []): OfferedCard | null {
  const existing = existingCardFace(state, def);
  if (existing) return existing.kind === 'setPlay' && excludePlays.includes(existing.playId) ? null : existing;
  switch (def.kind) {
    case 'player': case 'dilemma': return resolvePlayer(state, def, rng, fixed);
    case 'staff': return { cardId: def.id, kind: 'staff', name: randomName(rng, state.pack === 'uk' ? UK_NAMES : AU_PACK.names) };
    case 'setPlay': {
      const plays = freePlayCandidates(state).filter(id => !excludePlays.includes(id));
      return plays.length ? { cardId: def.id, kind: 'setPlay', playId: rng.pick(plays) } : null;
    }
    case 'trait': case 'cash': case 'decree': case 'blueprint': case 'capBoost': case 'training': case 'booster': case 'sponsor': case 'partnerDrill': case 'preparation': case 'clubExpense': return { cardId: def.id, kind: def.kind };
    case 'recovery': return { cardId: def.id, kind: 'recovery' };
  }
}

type RecruitCard = Extract<OfferedCard, { kind: 'player' | 'dilemma' }>;

/** An upgrade carries the signed player's old snapshot. A saved steal uses the rival's live roster instead. */
function recruitUpgradeRefusal(state: GameState, card: OfferedCard): string | null {
  if (card.kind !== 'player' && card.kind !== 'dilemma') return null;
  if (!validSpecialistRecruit(card.cardId, card.player, card.salary)) return 'That recruit no longer matches this card.';
  if (card.fromClubId || !card.player.clubHistory?.spells.some(spell => !spell.end)) return null;
  const specialist = specialistById(card.cardId);
  if (!state.squad.some(player => player.id === card.player.id && (!specialist || player.catalogueId === specialist.profile.id))) {
    return `${card.player.name} is no longer at the club. This upgrade can't be played.`;
  }
  const active = activeCard(state, card.cardId);
  return active && (active.kind === 'player' || active.kind === 'dilemma') && active.playerId === card.player.id
    ? null : `This upgrade for ${card.player.name} is no longer available.`;
}

function rivalHasDepth(squad: readonly Player[]): boolean {
  return POSITIONS.every(position => squad.filter(p => p.position === position).length >= RIVAL_POSITION_MIN);
}

/** Founding faces use the standard Local squad. Admissibility is checked against the selected club at play time. */
export function drawRogueliteOpening(reference: GameState, seed: number, owned: readonly string[],
  club: GameState = reference, protectedId?: string): RogueliteOpening {
  const rng = makeRng((seed ^ 0x6ac1753d) >>> 0);
  const fixed = specialRecruitDraw(club);
  const deck = deckVersion(club);
  const resolved = deckCards(deck, 'founding').flatMap(def => {
    if (coachCardProblem(club, def)) return [];
    const card = resolveCard(reference, def, rng, fixed);
    return card ? [{ def, card }] : [];
  });
  const weights = drawWeights(deck, resolved.map(({ def }) => def));
  const pack: OfferedCard[] = [];
  const draw = (pool: typeof resolved): void => {
    const def = pickWeighted(pool.map(entry => entry.def), rng, weights);
    const at = resolved.findIndex(entry => entry.def === def);
    if (at < 0) throw new Error('The opening card pool is incomplete.');
    pack.push(resolved.splice(at, 1)[0]!.card);
  };
  draw(resolved.filter(({def}) => def.kind === 'player'));
  draw(resolved.filter(({def}) => def.kind === 'staff' || def.kind === 'blueprint'));
  while (pack.length < OPENING_PACK_SIZE) draw(resolved);
  const library = resolved.filter(({def}) => owned.includes(def.id)).map(({card}) => card);
  if (owned.includes(MICK_CARD)) {
    const legacy = mickProspect('mick-' + seed.toString(36));
    const { name, age, position, stats, ceilings, traits, injuryRisk } = finnMarlowV1;
    const player = hasFixedRecruitIntake(club)
      ? { ...legacy, appearanceKey: profileAppearanceKey(finnMarlowV1.id), name, age, position, stats: { ...stats }, ceilings: { ...ceilings },
        traits: traits.map(trait => ({ ...trait })), injuryRisk }
      : legacy;
    const salary = salaryDemand(player);
    library.push({cardId: MICK_CARD, kind: 'player', player, salary});
  }
  // The standard squad fixes the draw. Salary and release quotes belong to the receiving club.
  const quote = (card: OfferedCard) => openingFaceForClub(club,card,protectedId);
  return { pack: rng.shuffle(pack).map(quote), library: library.map(quote),
    picks: [], confirmed: false, remaining: [] };
}

/** Weighted pick; null when nothing is left. */
function pickWeighted(cards: readonly CardDef[], rng: Rng, weights?: ReadonlyMap<CardDef, number>): CardDef | null {
  const weight = (card: CardDef): number => weights?.get(card) ?? card.weight;
  const total = cards.reduce((t, c) => t + weight(c), 0);
  if (total <= 0) return null;
  let roll = rng.next() * total;
  for (const c of cards) {
    roll -= weight(c);
    if (roll < 0) return c;
  }
  return cards[cards.length - 1] ?? null;
}

/**
 * Draw a pick (pure): up to the offer size for its kind in different eligible cards,
 * weighted, each resolved. Fewer only when fewer can be offered. Rolls the card
 * week's own stream and returns its new state with the offer.
 */
export function drawOffer(
  state: GameState, kind: CardOffer['kind'] = 'match', waiting: readonly CardOffer[] = [],
  { size = CARD_WEEK.PICKS[kind].show, exclude = [], excludePlays = [] }:
    { size?: number; exclude?: readonly string[]; excludePlays?: readonly PlayId[] } = {},
): { offer: CardOffer | null; rng: number } {
  const cw = state.cardWeek;
  if (!cw) return { offer: null, rng: 0 };
  const rng = makeRng(cw.rng);
  if (kind === 'decree') {
    const pool = deckCards(deckVersion(state), 'decree').filter(def => decreeAchievable(state, def.id));
    const cards: OfferedCard[] = [];
    while (cards.length < size && pool.length) {
      const [decree] = pool.splice(rng.int(0, pool.length - 1), 1);
      cards.push({ cardId: decree!.id, kind: 'decree' });
    }
    return { offer: { season: state.season, week: state.week, kind, cards, keptCardIds: [] }, rng: rng.state() };
  }
  const deck = kind === 'match' ? deckVersion(state) : 0;
  let left = deckCards(deck, 'match').filter((c) => c.weight > 0 && !exclude.includes(c.id) && eligibleBeforeDice(state, c));
  const weights = drawWeights(deck, left);
  const signature = (cards: readonly OfferedCard[]): string => cards.map(c => c.cardId).sort().join(',');
  const repeats = new Set(waiting.map(o => signature(o.cards)));
  const cards: OfferedCard[] = [];
  const fixed = specialRecruitDraw(state, waiting.flatMap(offer => offer.cards));
  const drawNext = (): void => {
    const def = pickWeighted(left, rng, weights)!;
    left = left.filter((c) => c !== def);
    const card = resolveCard(state, def, rng, fixed, excludePlays);
    if (card) cards.push(card);
  };
  while (cards.length < size && left.length > 0) drawNext();

  let chosen = cards.slice();
  // Keep the normal weighted draw unless it repeats a waiting pick. In that
  // case consider the remaining eligible cards in weighted order as well.
  if (chosen.length > 0 && repeats.has(signature(chosen))) {
    while (left.length > 0) drawNext();
    const findFresh = (prefix: OfferedCard[], start: number): OfferedCard[] | undefined => {
      if (prefix.length === chosen.length) return repeats.has(signature(prefix)) ? undefined : prefix;
      for (let i = start; i <= cards.length - (chosen.length - prefix.length); i++) {
        const found = findFresh([...prefix, cards[i]!], i + 1);
        if (found) return found;
      }
      return undefined;
    };
    chosen = findFresh([], 0) ?? chosen;
  }
  return { offer: chosen.length ? {
    season: state.season, week: state.week, kind, cards: chosen, keptCardIds: [],
  } : null, rng: rng.state() };
}

/** Give old v37 queues stable IDs. Their watermark could have been set by a different offer. */
export function identifyCardOffers(cw: CardWeekState): CardWeekState {
  if (cw.offers.every(o => o.grant !== undefined)) return cw;
  return { ...cw, offers: cw.offers.map((o, i) => ({
    ...o, grant: cw.grants - cw.offers.length + i + 1,
  })) };
}

/** The newest waiting match offer, or the first starter pick if there are no match picks. */
export function preferredCardOffer(state: GameState): CardOffer | undefined {
  const cw = state.cardWeek;
  return cw && (cw.owed ? cw.offers[cw.offers.length - 1] : cw.offers[0]);
}

export function unshownCardOffer(state: GameState): CardOffer | undefined {
  const cw = state.cardWeek;
  if (!cw) return undefined;
  for (let i = cw.offers.length - 1; i >= cw.starterLeft; i--) {
    const offer = cw.offers[i]!;
    if (!offer.seen) return offer;
  }
  return cw.seenGrant === 0 ? cw.offers[0] : undefined;
}

function offerIndex(cw: CardWeekState, grant?: number): number {
  return grant === undefined ? 0 : cw.offers.findIndex(o => o.grant === grant);
}

/** Fill the opening queue. Migration can supply the already-resolved v36 pick first. */
export function fillCardOffers(state: GameState, size?: number): GameState {
  const cw = state.cardWeek!;
  const offers = [...cw.offers];
  let rng = cw.rng;
  while (offers.length < cw.starterLeft + cw.owed) {
    const kind = offers.length < cw.starterLeft ? 'starter' : 'match';
    const draw = drawOffer({ ...state, cardWeek: { ...cw, rng } }, kind, offers, size === undefined ? {} : { size });
    if (!draw.offer) break;
    offers.push(draw.offer);
    rng = draw.rng;
  }
  return { ...state, cardWeek: identifyCardOffers({ ...cw, offers, rng }) };
}

/**
 * Put card `cardId` first in the pick on show (pure), resolved the way a draw
 * resolves it, with a pick owed. The tests and the e2e hook use it to show a
 * chosen card; the other cards on show stay. Why not, when the card can't be
 * offered now.
 */
export function plantCard(state: GameState, cardId: string): GameState | string {
  const cw = state.cardWeek;
  if (!cw) return 'This career has no card week.';
  const def = deckCards(deckVersion(state), 'match').find(c => c.id === cardId);
  if (!def) return 'No such card.';
  if (!eligibleBeforeDice(state, def)) return 'That card cannot be offered now.';
  const rng = makeRng(cw.rng);
  const card = resolveCard(state, def, rng, specialRecruitDraw(state));
  if (!card) return 'That card cannot be offered now.';
  const current = cw.offers[0];
  if (current?.kind === 'decree') return 'A Decree pick is waiting.';
  if (current?.keptCardIds.includes(cardId)) return 'That card was already kept from this pick.';
  const rest = (current?.cards ?? []).filter((c) => c.cardId !== cardId);
  const offer: CardOffer = {
    ...(current ?? { season: state.season, week: state.week, kind: 'match', grant: cw.grants + 1, keptCardIds: [] }),
    cards: [card, ...rest].slice(0, current?.cards.length ?? CARD_WEEK.PICKS.match.show),
  };
  return { ...state, cardWeek: {
    ...cw, rng: rng.state(), owed: current ? cw.owed : 1,
    grants: cw.grants + (current ? 0 : 1), offers: [offer, ...cw.offers.slice(1)],
  } };
}

/** A new card-week career's three opening picks, drawn on its own stream. */
export function startCardWeek(state: GameState, cardWeek: CardWeekState): GameState {
  return fillCardOffers({ ...state, cardWeek });
}

// ── Taking a card ────────────────────────────────────────────────────────────

/** What taking a card did, for the store wrapper to commit. Money not yet booked goes through earnMoney. */
export type CardTake = Applied & { joined?: Player; built?: GameState['facilities'][number] };

/** Move the actual person, adding a fit same-position replacement at his former club. */
function moveStolenPlayer(state: GameState, card: RecruitCard): { state: GameState; player: Player } | string {
  const club = state.league.clubs.find(c => c.id === card.fromClubId);
  const player = club?.squad?.find(p => p.id === card.player.id);
  if (!player || !club?.squad || !club.capAccount) return 'That player is no longer at the beaten club.';
  if (!rivalHasDepth(club.squad)) return 'The beaten club is too short to release him.';
  const clock = careerActionClock(state);
  const depth = club.squad.filter(p => p.position === player.position && p.id !== player.id
    && p.injuredWeeks === 0 && !p.suspendedWeeks).length;
  if (depth + 1 < RIVAL_POSITION_MIN) return 'The beaten club is too short at his position.';
  const remaining = club.squad.filter(p => p.id !== player.id);
  const capAccount = reconcileProtection(remaining, club.capAccount, clock.season);
  const room = publishedCap(capAccount) - commitment(remaining, clock.season);
  if (room < 1) return 'The beaten club has no cap room for his replacement.';

  const cw = state.cardWeek!;
  const rng = makeRng(cw.rng);
  const target = Math.round(overallRating(player));
  const generated = rivalPlayer(rng, club.id, player.position, target);
  const fixed = specialRecruitDraw(state).draw(generated, 'card-week-replacement', target);
  const admitted = admitGeneratedPeople(state, [fixed], club.id, 'signing');
  if (!admitted) return 'The player register is full.';
  const replacement = signForRestOfSeason(admitted.players[0]!, clock.season, clock.week, clock.duration);
  const squad = [...remaining, { ...replacement, deal: { ...replacement.deal!, salary: Math.min(salaryDemand(generated), room) } }];
  const updated = withDerivedStrength({ ...club, squad, capAccount });
  return { player: closeClubSpell(player, clock, 'transfer'), state: {
    ...state, playerPopulation: admitted.playerPopulation, cardWeek: { ...cw, rng: rng.state() },
    league: { ...state.league, clubs: state.league.clubs.map(c => c === club ? updated : c) },
  } };
}

function withRatingBonus(player: Player, points: number): Player {
  if (!points) return player;
  const stats = { ...player.stats };
  const ceilings = { ...player.ceilings };
  for (const stat of shownStats(player.position)) {
    stats[stat] = Math.min(STAT_MAX, stats[stat] + points);
    ceilings[stat] = Math.max(ceilings[stat] ?? 0, stats[stat]);
  }
  return { ...player, stats, ceilings };
}

function withRecruitUpgrade(player: Player, levels: number, cardId: string): Player {
  const trait = recruitSignature(cardId, player.position);
  const desired = Math.max(1, traitLevel(player.traits, trait)) + levels;
  const withSignature = { ...player, traits: withTrait(player.traits, trait, Math.min(3, desired) as TraitLevel) };
  return withRatingBonus(withSignature, Math.max(0, desired - 3) * CARD_WEEK.RECRUIT_RATING_STEP);
}

function recruitBenefit(before: Player, after: Player, cardId: string): string {
  const trait = recruitSignature(cardId, after.position);
  const original = traitLevel(before.traits, trait);
  const improved = traitLevel(after.traits, trait);
  const points = overallRating(after) - overallRating(before);
  const benefits: string[] = [];
  if (improved && improved > original) benefits.push(`${TRAITS[trait].name} ${ROMAN[improved]}`);
  if (points > 0) benefits.push(`+${Number(points.toFixed(2))} recruit rating`);
  return benefits.join(' and ');
}

/** The card man as he joins at card `level`: the dilemma's margin step per level above I, or a player card's signature trait (and rating past III). The face reads this too. */
function recruitAtLevel(player: Player, card: RecruitCard, level: TraitLevel): Player {
  return upgradedRecruit(player, card, level - 1);
}

function upgradedRecruit(player: Player, card: RecruitCard, levels: number): Player {
  return card.kind === 'dilemma' ? withRatingBonus(player, levels * CARD_WEEK.DILEMMA_MARGIN_STEP) : withRecruitUpgrade(player, levels, card.cardId);
}

/** A held recruit may still be on show in a later pick. Once signed, those
 * copies point to the real player and use the usual upgrade and stale-card rules. */
function bindSignedRecruit(state: GameState, joined: Player): GameState {
  if (!joined.catalogueId) return state;
  const bind = (card: OfferedCard): OfferedCard => (card.kind === 'player' || card.kind === 'dilemma')
    && !card.fromClubId && card.player.catalogueId === joined.catalogueId && card.player.id === joined.catalogueId
    ? { ...card, player: joined } : card;
  const cw = state.cardWeek!;
  const career = state.roguelite;
  const opening = career?.opening;
  return { ...state, cardWeek: { ...cw,
    offers: cw.offers.map(offer => ({ ...offer, cards: offer.cards.map(bind) })),
    hand: cw.hand.map(held => ({ ...held, offered: bind(held.offered) })) },
    ...(career && opening ? { roguelite: { ...career, opening: {
      ...opening, pack: opening.pack.map(bind), library: opening.library.map(bind),
    } } } : {}) };
}

// A waiting specialist can outlive a full squad. Drop an unnecessary payout
// from both the preview and the deal. Never substitute an unquoted release.
function currentRecruitQuote(state: GameState, card: RecruitCard): RecruitCard {
  if (!card.replacesId || !specialistById(card.cardId) || !fits(state, card.salary)) return card;
  const { replacesId: _id, replacesName: _name, ...withoutRelease } = card;
  return withoutRelease;
}

/** The card man joins (pure): any named replacement released first, then signed on for the rest of the season. */
function joinPlayer(state: GameState, card: RecruitCard, level: TraitLevel, fee: number): { state: GameState; money: Applied['money']; joined: Player; released?: string } | string {
  const specialist = specialistById(card.cardId);
  if (specialist) {
    card = currentRecruitQuote(state, card);
    if (state.playerPopulation.catalogue?.admittedIds.includes(specialist.profile.id))
      return `${card.player.name} has already joined this career.`;
    // A shared founding pack can fit Local before it fits Academy.
    const floor = cardFloorMan(state.squad, card.player.position);
    const rating = overallRating(card.player);
    if (rating <= floor.rating)
      return `${card.player.name} (${displayedRating(rating)}) must beat ${floor.man?.name ?? 'your cover'} (${displayedRating(floor.rating)} at ${card.player.position}). Hold for a squad change.`;
  }
  const authoredFinn = card.cardId === MICK_CARD && hasFixedRecruitIntake(state) ? finnMarlowV1.id : undefined;
  if (card.cardId === MICK_CARD && state.squad.some(p => p.id === state.roguelite?.mick?.participantId || p.id === card.player.id))
    return 'Finn Marlow is already in your squad.';
  if (authoredFinn && state.playerPopulation.catalogue?.admittedIds.includes(authoredFinn))
    return 'Finn Marlow has already joined this career.';
  let s = state;
  const money: Applied['money'] = [];
  let released: string | undefined;
  if (card.replacesId) {
    const problem = campDisposalProblem(s, card.replacesId);
    if (problem) return problem;
    if (!s.squad.some((p) => p.id === card.replacesId)) return `${card.replacesName ?? 'The man he replaces'} has already left the club.`;
    const out = releasedState(s, card.replacesId);
    if (!('state' in out)) return out.message ?? 'He could not be released.';
    s = out.state;
    released = out.released.name;
    if (out.terms.payout) money.push({ amount: -out.terms.payout, reason: `release:${card.replacesId}`, booked: true });
  }
  const clock = careerActionClock(s);
  if (s.squad.length >= SQUAD_CAP) return 'The squad is full. A player has to go first.';
  if (!capRoomFor(s.squad, s.capAccount, clock.season, card.salary)) {
    const gap = commitment(s.squad, clock.season) + card.salary - publishedCap(s.capAccount);
    return `Not enough salary-cap room for his ${fmtMoney(card.salary)}. Need ${fmtMoney(gap)} more cap room.`;
  }
  let fresh: Player;
  if (card.fromClubId) {
    const out = moveStolenPlayer(s, card);
    if (typeof out === 'string') return out;
    if (overallRating(out.player) <= cardFloor(state.squad, out.player.position)) {
      return 'He no longer improves the squad at his position.';
    }
    s = out.state;
    fresh = out.player;
  } else {
    const admitted = admitGeneratedPeople(s, [{ ...card.player, career: emptyTally(),
      ...(authoredFinn ? { catalogueId: authoredFinn } : {}) }]);
    if (!admitted) return 'The player register is full.';
    s = { ...s, playerPopulation: admitted.playerPopulation };
    fresh = admitted.players[0]!;
  }
  // The offer's quoted salary still applies if a player develops while the pick waits.
  const improved = recruitAtLevel(fresh, card, level);
  const signed = signForRestOfSeason({ ...improved, joinedSeason: clock.season }, clock.season, clock.week, clock.duration);
  const joined = openClubSpell({ ...signed, deal: { ...signed.deal!, salary: card.salary } }, s.clubId, clock,
    card.fromClubId ? 'transfer' : 'signing', fee);
  const squad = [...s.squad, joined];
  const placed = placeSigning(s.lineup, squad, joined, awayPlayerIds(s));
  s = { ...s, squad, lineup: placed.lineup };
  return { state: card.fromClubId ? s : bindSignedRecruit(s, joined), money, joined, ...(released ? { released } : {}) };
}

function gambleRefusal(state: GameState, def: CardDef): string | null {
  return def.kind === 'dilemma' && state.boardPatience + def.patience < CARD_WEEK.PATIENCE_FLOOR
    ? "The board can't take another gamble right now."
    : null;
}

export function recordCard(cw: CardWeekState, when: Pick<GameState, 'season' | 'week'>, cardId: string, action: NonNullable<CardHistoryEntry['action']>): CardHistoryEntry[] {
  return [...cw.history, { cardId, season: when.season, week: when.week, action }];
}

function spendPick(cw: CardWeekState, at: number, history: CardHistoryEntry[]): CardWeekState {
  const starter = cw.offers[at]!.kind === 'starter';
  return {
    ...cw, history, offers: cw.offers.filter((_, index) => index !== at),
    starterLeft: cw.starterLeft - Number(starter),
    owed: cw.owed - Number(!starter),
  };
}

function keepsRemaining(offer: CardOffer): number {
  return Math.min(offer.cards.length, CARD_WEEK.PICKS[offer.kind].keep - offer.keptCardIds.length);
}

function keepCard(cw: CardWeekState, at: number, index: number, cardId: string, when: GameState): CardWeekState {
  const offer = cw.offers[at]!;
  const history = recordCard(cw, when, cardId, 'take');
  if (keepsRemaining(offer) <= 1) return spendPick(cw, at, history);
  const half = { ...offer, cards: offer.cards.filter((_, i) => i !== index), keptCardIds: [...offer.keptCardIds, cardId] };
  return { ...cw, history, offers: cw.offers.map((o, i) => i === at ? half : o) };
}

function pickedCard(state: GameState, cw: CardWeekState, index: number, grant?: number): { at: number; card: OfferedCard } | string {
  const at = offerIndex(cw, grant);
  const offer = cw.offers[at];
  if (!offer) return grant === undefined ? 'No pick is waiting.' : 'That pick is no longer waiting.';
  const card = offer.cards[index];
  if (!card) return 'There is no card there.';
  const deck = offer.kind === 'starter' || card.staffSource ? 0 : deckVersion(state);
  if (!expansionAllowed(deck, card.cardId, offer.kind === 'decree' ? 'decree' : 'match')) return 'That card is no longer in the deck.';
  const def = card.kind === 'blueprint' ? cardFor(state, card.cardId) : undefined;
  const refusal = def?.kind === 'blueprint' ? blueprintRefusal(state, def) : recruitUpgradeRefusal(state, card);
  return refusal ?? { at, card };
}

/** Take a pick into the hand, or apply its upgrade to a card already in play. */
function takeCardResult(state: GameState, index: number, grant?: number): CardTake | string {
  const cw = state.cardWeek;
  if (!cw) return 'This career has no card week.';
  const picked = pickedCard(state, cw, index, grant);
  if (typeof picked === 'string') return picked;
  const { at, card } = picked;
  return takeAvailableCard(state, card, keepCard(cw, at, index, card.cardId, state));
}

function takeAvailableCard(state: GameState, card: OfferedCard, spent: CardWeekState): CardTake | string {
  const cw = state.cardWeek!;
  const def = cardFor(state, card.cardId);
  if (!def || def.kind !== card.kind) return 'That card is no longer in the deck.';
  if (def.kind === 'blueprint') {
    const refusal = blueprintRefusal(state, def);
    if (refusal) return refusal;
  }
  const held = holdsSeparateCopies(card.kind) ? undefined : cw.hand.find(h => h.cardId === card.cardId);
  if (card.kind === 'capBoost') {
    const refusal = capBoostTakeRefusal(state);
    if (refusal) return refusal;
  }
  if (card.kind === 'recovery' && cw.hand.filter(h => h.offered.kind === 'recovery').length >= CARD_RECOVERY.HAND_CAP) {
    return `You can hold ${CARD_RECOVERY.HAND_CAP} recovery cards. Play one first.`;
  }
  if (def.kind === 'clubExpense' && !clubExpenseOptions(state, def.id).length) return def.unavailable;
  if (def.kind === 'partnerDrill' && !partnerDrillPairs(state, def.id, true).length) return NO_DRILL_PAIR;
  if (def.kind === 'training' && !trainingTargets(state, def.stat).length) return TRAINING_NO_TARGET;
  const refusal = coachCardProblem(state, def) ?? (held ? recruitUpgradeRefusal(state, held.offered) : null) ?? gambleRefusal(state, def);
  if (refusal) return refusal;
  const level = nextCardLevel(state, card.cardId);
  if (!level) return 'That card is already Level III.';
  const existing = activeCard(state, card.cardId);
  // A paid upgrade can wait in the hand until the coach wants to spend the fee.
  if (card.kind === 'decree' || (!held && existing && existing.kind !== 'cash' && card.kind !== 'player')) return applyCard({ ...state, cardWeek: spent }, card, level);
  if (!held && cw.hand.length >= CARD_WEEK.HAND_CAP) return 'Your hand is full. Play or discard a card first.';
  // A named pick can become an upgrade while it waits if another offer
  // brought the club this card. Keep the actual incumbent on its saved face.
  const recruitUpgrade = !!existing && card.kind === 'player' && !card.fromClubId && !!card.player.catalogueId;
  const offered = recruitUpgrade ? existingCardFace(state, def) ?? card : card;
  const hand = held ? cw.hand.map(h => h === held ? { ...h, level } : h)
    : [...cw.hand, { cardId: card.cardId, offered, level, gotSeason: state.season, gotWeek: state.week }];
  return {
    state: { ...state, cardWeek: { ...spent, hand } }, money: [],
    news: [{ kind: 'success', text: held ? `${def.title} upgraded to Level ${ROMAN[level]} in your hand.` : `${def.title} added to your hand.` }],
  };
}

export function takeCard(state: GameState, index: number, grant?: number): GameState | string {
  const result = takeCardResult(state, index, grant);
  return typeof result === 'string' ? result : result.state;
}

/** Apply a held card using today's club, salary cap and board patience. Refusals spend nothing. */
export function playCard(state: GameState, index: number, targetId?: string): CardTake | string {
  const cw = state.cardWeek;
  if (!cw) return 'This career has no card week.';
  const held = cw.hand[index];
  if (!held) return 'There is no card there.';
  if (!expansionAllowed(deckVersion(state), held.cardId, 'match')) return 'That card is no longer in the deck.';
  const existing = activeCard(state, held.cardId);
  if (existing?.level === 3) return 'That card is already Level III.';
  const level = Math.max(held.level, (existing?.level ?? 0) + 1) as TraitLevel;
  const withoutHeld = { ...cw, hand: cw.hand.filter((_, i) => i !== index) };
  return applyCard({ ...state, cardWeek: withoutHeld }, held.offered, level, targetId);
}

function applyCard(state: GameState, card: OfferedCard, level: TraitLevel, targetId?: string): CardTake | string {
  const cw = state.cardWeek!;
  const def = cardFor(state, card.cardId);
  if (!def || def.kind !== card.kind) return 'That card is no longer in the deck.';
  if (card.kind === 'blueprint') {
    if (def.kind !== 'blueprint') return 'That card is no longer in the deck.';
    const refusal = blueprintRefusal(state, def);
    if (refusal) return refusal;
    const unlocks = state.unlocks!;
    return {
      state: { ...state, unlocks: { ...unlocks, facilities: [...unlocks.facilities, def.facility] },
        cardWeek: { ...cw, history: recordCard(cw, state, def.id, 'play') } },
      money: [], news: [{ kind: 'info', from: 'coach', text: facilityOpeningLine([def.facility]) }],
    };
  }
  const refusal = recruitUpgradeRefusal(state, card) ?? gambleRefusal(state, def);
  if (refusal) return refusal;
  if (card.kind === 'recovery') {
    if (def.kind !== 'recovery') return 'That card is no longer in the deck.';
    const out = applyRecoveryCard(state, def, targetId);
    if (typeof out === 'string') return out;
    return {
      state: { ...out.state, cardWeek: { ...out.state.cardWeek!, history: recordCard(cw, state, def.id, 'play') } },
      money: [], news: [{ kind: 'success', text: out.outcome }],
    };
  }
  if (card.kind === 'capBoost') {
    const capAccount = boostedCapAccount(state.capAccount);
    if (!capAccount) return CAP_BOOST_MAX_REASON;
    return {
      state: { ...state, capAccount, cardWeek: { ...cw, history: recordCard(cw, state, def.id, 'play') } },
      money: [], news: [{ kind: 'success', text: `Your salary cap is now ${fmtMoney(publishedCap(capAccount))} a year.` }],
    };
  }
  if (card.kind === 'clubExpense') return applyClubExpense(state, def.id, targetId);
  if (card.kind === 'partnerDrill') {
    const result = applyPartnerDrill(state, def.id, targetId);
    if (typeof result === 'string') return result;
    return {
      state: { ...result.state, cardWeek: { ...result.state.cardWeek!, history: recordCard(cw, state, def.id, 'play') } },
      money: [], news: [{ kind: 'success', text: result.outcome }],
    };
  }
  if (card.kind === 'training') {
    if (def.kind !== 'training') return 'That card is no longer in the deck.';
    const targets = trainingTargets(state, def.stat);
    if (!targets.length) return TRAINING_NO_TARGET;
    if (!targetId) return 'Choose a player for training.';
    const target = targets.find(({ player }) => player.id === targetId);
    if (!target) return 'That player is unavailable or has reached his ceiling for this stat.';
    const { player, after } = target;
    return {
      state: { ...state, squad: state.squad.map(p => p === player ? { ...p, stats: { ...p.stats, [def.stat]: after } } : p),
        cardWeek: { ...cw, history: recordCard(cw, state, def.id, 'play') } },
      money: [], news: [{ kind: 'success', text: `${player.name}: ${def.statLabel} ${cardStatChange(state, player.stats[def.stat], after)}.` }],
    };
  }
  if (card.kind === 'sponsor') {
    if (def.kind !== 'sponsor') return 'That card is no longer in the deck.';
    const sponsorDeal = signSponsorDeal(state, def.id, sponsorQuote(state, def.id));
    if (typeof sponsorDeal === 'string') return sponsorDeal;
    return {
      state: { ...state, cardWeek: { ...cw, sponsorDeal,
        history: recordCard(cw, state, def.id, 'play') } },
      money: [], news: [{ kind: 'success', text: `${def.title} deal started. ${sponsorCondition(def.id)}` }],
    };
  }
  if (card.kind === 'preparation') {
    if (def.kind !== 'preparation' || level !== 1 || targetId !== undefined) return 'Use the named line-up for this preparation.';
    const plan = preparationPreview(state, def.id);
    if (typeof plan === 'string') return plan;
    const preparation = { cardId: def.id, season: state.season, playerIds: plan.rows.map(r => r.playerId) };
    // Stage only. Recording a play now would let repeated cancellations farm the history.
    return {
      state: { ...state, cardWeek: { ...cw, preparation } }, money: [],
      news: [{ kind: 'success', text: `${def.title} ready for ${plan.match}.` }],
    };
  }
  if (card.kind === 'booster') {
    if (def.kind !== 'booster') return 'That card is no longer in the deck.';
    const match = boosterMatch(state);
    if (!match) return 'There is no scheduled match to boost yet.';
    if (targetId && cw.matchBoosters?.some(b => b.playerId === targetId)) return 'That player already has a booster for this match.';
    const targets = boosterTargets(state, match, def.stat);
    if (!targets.length) return 'No eligible squad players can take a booster for this match.';
    if (!targetId) return targets.some(({ before }) => before < STAT_MAX) ? 'Choose a player for the booster.'
      : `All eligible players are already at maximum ${def.statLabel} for this match.`;
    const target = targets.find(({ player }) => player.id === targetId);
    if (!target) return 'That player is unavailable for this match.';
    const { player, before } = target;
    if (before >= STAT_MAX) return `That player is already at maximum ${def.statLabel} for this match.`;
    const line = boosterStatLine(state, before, def, level, match.label);
    return {
      state: { ...state, cardWeek: { ...cw, matchBoosters: [...(cw.matchBoosters ?? []), { cardId: def.id, level, playerId: player.id }],
        history: recordCard(cw, state, def.id, 'play') } },
      money: [], news: [{ kind: 'success', text: `${player.name}: ${line}.` }],
    };
  }
  const ctx = { cardId: def.id, reason: `card: ${def.title}`, now: elapsedInterval(state), clubName: state.clubName };
  let s = state;
  const money: Applied['money'] = [];
  const news: Applied['news'] = [];
  let joined: Player | undefined;
  let traitGiven: CardWeekState['cardTraits'][number] | undefined;
  const previous = activeCard(state, def.id);
  let active: ActiveCard;

  switch (card.kind) {
    case 'decree': {
      if (currentDecree(s)) return 'A Decree is already active this season.';
      const problem = decreeAdoptionProblem(s, def.id, targetId);
      if (problem) return problem;
      const nominee = needsNominee(def.id) ? s.squad.find(p => p.id === targetId) : undefined;
      active = { kind: 'decree', cardId: def.id, level: 1, season: s.season, week: s.week };
      s = { ...s, cardWeek: { ...cw, decree: { id: def.id, season: s.season, ...(nominee ? { playerId: nominee.id } : {}) } } };
      news.push({ text: `${def.title} is your Decree for the rest of the season.${nominee ? ` You nominated ${nominee.name}.` : ''}`, kind: 'success' });
      break;
    }
    case 'player': case 'dilemma': {
      const upgraded = previous?.kind === 'player' || previous?.kind === 'dilemma'
        ? s.squad.find(p => p.id === previous.playerId) : undefined;
      const fee = cardPlayPrice(s, def);
      const total = cardPlayPrice(s, def, card);
      if (fee && s.money < total) return `Need ${fmtMoney(total - s.money)} more`;
      let released: string | undefined;
      let benefit = '';
      if (upgraded) {
        const levels = level - previous!.level;
        const player = upgradedRecruit(upgraded, card, levels);
        benefit = recruitBenefit(upgraded, player, card.cardId);
        if (!benefit) {
          const limit = card.kind === 'player' ? 'signature trait and rating' : 'recruit rating';
          return `${player.name} already has the maximum ${limit}.`;
        }
        s = { ...s, squad: s.squad.map(p => p === upgraded ? player : p) };
        active = { ...previous!, kind: card.kind, cardId: def.id, level, playerId: player.id };
      } else {
        const out = joinPlayer(s, card, level, fee);
        if (typeof out === 'string') return out;
        s = out.state;
        joined = out.joined;
        released = out.released;
        money.push(...out.money);
        active = { kind: card.kind, cardId: def.id, level, playerId: joined.id,
          ...(card.fromClubId ? { fromClubId: card.fromClubId } : {}) };
      }
      if (fee) {
        s = bookPlayerMovement(s, -fee, 'transfers', careerActionClock(s));
        money.push({ amount: -fee, reason: ctx.reason, booked: true });
      }
      const board = def.kind === 'dilemma' ? applyEffects(s, [{ kind: 'boardPatience', amount: def.patience }], ctx) : null;
      if (board) s = board.state;
      const update = joined
        ? `${joined.name} (${Math.round(overallRating(joined))}) joins${level > 1 ? ` at Level ${ROMAN[level]}` : ''}${fee ? '.' : ', no signing fee.'}`
        : `${upgraded!.name} reaches Level ${ROMAN[level]}${benefit ? ` with ${benefit}` : ''}.`;
      news.push({
        text: `${def.title}: ${update}${released ? ` ${released} is released.` : ''}${board ? ' The board is less patient.' : ''}`,
        kind: 'success',
      });
      break;
    }
    case 'staff': {
      if (def.kind !== 'staff') return 'That card is no longer in the deck.';
      const base = previous?.kind === 'staff' ? previous.member : undefined;
      if (!base) {
        const out = appointFeeWaived(s, hireOf(def), card.name, `card-hire:${def.id}:${cw.history.length}`);
        if (typeof out === 'string') return out;
        s = out;
      }
      const member = base ?? s.staff[s.staff.length - 1]!;
      const wage = Math.round(member.wage * CARD_WEEK.STAFF_WAGE_FACTOR[level]);
      s = { ...s, staff: s.staff.map(m => sameHire(m, member) ? { ...m, wage } : m) };
      active = { kind: 'staff', cardId: def.id, level, member };
      news.push({ text: base ? `${member.name} reaches Level ${ROMAN[level]} at ${fmtMoney(wage)}/week.`
        : `${def.title}: ${member.name} joins, appointment fee waived.`, kind: 'success' });
      break;
    }
    case 'setPlay': {
      const playId = previous?.kind === 'setPlay' ? previous.playId : card.playId;
      if (!previous) {
        if (ownsPlay(s, playId)) return 'That play is already yours.';
        if (!card.fromClubId && card.staffSource !== 'attackCoach') {
          const problem = buyRefusal({ ...s, money: Number.MAX_SAFE_INTEGER }, playId);
          if (problem) return problem;
        }
        s = { ...s, playbook: { owned: [...s.playbook.owned, playId] } };
      }
      active = { kind: 'setPlay', cardId: def.id, level, playId };
      news.push({ text: previous ? `${PLAYS_BY_ID[playId].name} reaches Level ${ROMAN[level]}.`
        : `${PLAYS_BY_ID[playId].name} is in your playbook, free.`, kind: 'success' });
      break;
    }
    case 'trait': {
      if (def.kind !== 'trait') return 'That card is no longer in the deck.';
      if (previous?.kind === 'trait' && targetId && previous.playerId !== targetId && !expansionAllowed(0, def.id))
        return 'That trait already belongs to another player. Check the upgrade.';
      const recipient = previous?.kind === 'trait' ? previous.playerId : targetId;
      if (!recipient) return 'Choose a player for the trait.';
      const player = s.squad.find(p => p.id === recipient);
      if (!player) return 'That player is no longer at the club.';
      const before = traitLevel(player.traits, def.trait);
      if (before === 3) return `${player.name} already has ${TRAITS[def.trait].name} III.`;
      if (awayPlayerIds(s).has(recipient)) return `${player.name} is away.`;
      const applied = previous ? level : Math.min(3, before + level) as TraitLevel;
      s = { ...s, squad: s.squad.map(p => p === player ? { ...p, traits: withTrait(p.traits, def.trait, applied) } : p) };
      traitGiven = { playerId: recipient, trait: def.trait, level: applied };
      active = { kind: 'trait', cardId: def.id, level: applied, playerId: recipient };
      news.push({ text: `${player.name} has ${TRAITS[def.trait].name} ${ROMAN[applied]}.`, kind: 'success' });
      break;
    }
    case 'cash': {
      if (def.kind !== 'cash') return 'That card is no longer in the deck.';
      const amount = def.amount * CARD_WEEK.CASH_FACTOR[level];
      const out = applyEffects(s, [{ kind: 'money', amount }], ctx);
      s = out.state;
      money.push(...out.money);
      active = { kind: 'cash', cardId: def.id, level };
      news.push({ text: `${def.title}: +${fmtMoney(amount)}.`, kind: 'success' });
      break;
    }
  }

  const next: CardWeekState = {
    ...s.cardWeek!, active: [...cw.active.filter(c => c.cardId !== def.id && (card.kind !== 'decree' || c.kind !== 'decree')), active],
    history: recordCard(cw, state, def.id, 'play'),
    cardPlayers: joined && !cw.cardPlayers.includes(joined.id) ? [...cw.cardPlayers, joined.id] : cw.cardPlayers,
    cardTraits: traitGiven
      ? [...cw.cardTraits.filter((t) => t.playerId !== traitGiven.playerId || t.trait !== traitGiven.trait), traitGiven]
      : cw.cardTraits,
  };
  return { state: { ...s, cardWeek: next }, money, news, ...(joined ? { joined } : {}) };
}

/** Take and play as one operation, so a refused play leaves the pick waiting. */
export function playPickCard(state: GameState, index: number, targetId?: string, grant?: number): CardTake | string {
  const cw = state.cardWeek;
  if (!cw) return 'This career has no card week.';
  const picked = pickedCard(state, cw, index, grant);
  if (typeof picked === 'string') return picked;
  const { at, card } = picked;
  const level = nextCardLevel(state, card.cardId);
  if (!level) return 'That card is already Level III.';
  const held = holdsSeparateCopies(card.kind) ? undefined : cw.hand.find(h => h.cardId === card.cardId);
  const spent = keepCard(cw, at, index, card.cardId, state);
  return applyCard({ ...state, cardWeek: { ...spent, hand: cw.hand.filter(h => h !== held) } }, held?.offered ?? card, level, targetId);
}

export function discardCard(state: GameState, index: number): GameState | string {
  const cw = state.cardWeek;
  if (!cw) return 'This career has no card week.';
  const held = cw.hand[index];
  if (!held) return 'There is no card there.';
  if (!expansionAllowed(deckVersion(state), held.cardId, 'match')) return 'That card is no longer in the deck.';
  return { ...state, cardWeek: {
    ...cw, hand: cw.hand.filter((_, i) => i !== index), history: recordCard(cw, state, held.cardId, 'discard'),
  } };
}

/** Pass the rest of a pick even if none of its cards can currently be played. */
export function passCard(state: GameState, grant?: number): GameState | string {
  const cw = state.cardWeek;
  if (!cw) return 'This career has no card week.';
  const at = offerIndex(cw, grant);
  if (!cw.offers[at]) return grant === undefined ? 'No pick is waiting.' : 'That pick is no longer waiting.';
  return { ...state, cardWeek: spendPick(cw, at, recordCard(cw, state, CARD_PASS, 'pass')) };
}

// ── The week ─────────────────────────────────────────────────────────────────

/** Our completed League rounds and finals, excluding cup, trial and camp. */
function completedLeagueFixtures(state: GameState) {
  return state.competitions?.instances.filter(i => i.season === state.season && i.definition.format.kind === 'league')
    .flatMap(i => i.fixtures).filter(f => f.slot !== null && f.status === 'completed' && f.result
      && (f.homeId === state.clubId || f.awayId === state.clubId)) ?? [];
}

export function playedLeagueMatch(state: GameState): boolean {
  return completedLeagueFixtures(state).some(f => f.slot === state.week);
}

export function strikeText(strike: CardStrike, showAbsorbed = true): string {
  if (showAbsorbed && strike.absorbed) return 'Strike absorbed';
  return strike.reason === 'run' ? 'Strike: third loss in a row'
    : strike.margin === undefined ? 'Strike: heavy loss' : `Strike: lost by ${strike.margin}`;
}

/** Settle the current League result and the week's Decree saving once. */
export function cardWeekTick(state: GameState): GameState {
  const cw = state.cardWeek;
  if (!cw || (cw.lastSettled?.season === state.season && cw.lastSettled.week >= state.week)) return state;
  const fixtures = completedLeagueFixtures(state);
  const fixture = fixtures.find(f => f.slot === state.week);
  const tightShip = currentDecree(state) === 'tightShip';
  if (!fixture && !tightShip) return state;
  // Regular wage bills were retired. Book the Decree's saving on the wages line.
  let next = tightShip ? bookPlayerMovement(state,
    Math.round((weeklyWages(state) + staffWages(state)) * CARD_WEEK.WAGE_SAVING_RATE), 'wages') : state;
  const settled: CardWeekState = { ...cw, lastSettled: { season: state.season, week: state.week } };
  if (!fixture) return { ...next, cardWeek: settled };

  const { homeScore, awayScore, winnerId } = fixture.result!;
  const lost = winnerId !== undefined && winnerId !== state.clubId;
  const margin = fixture.homeId === state.clubId ? awayScore - homeScore : homeScore - awayScore;
  const strikes = cw.strikes.season === state.season ? cw.strikes : { season: state.season, count: 0, lossRun: 0, log: [] };
  const run = lost ? strikes.lossRun + 1 : 0;
  const thirdLoss = run >= CARD_WEEK.STRIKE_LOSS_RUN;
  const reason = lost && margin >= CARD_WEEK.STRIKE_MARGIN ? 'margin' : thirdLoss ? 'run' : undefined;
  let log = strikes.log;
  if (reason) {
    const amount = -CARD_WEEK.STRIKE_PATIENCE_COST;
    const absorbed = state.boardPatience + amount < CARD_WEEK.PATIENCE_FLOOR;
    log = [...log, { week: state.week, reason, ...(reason === 'margin' ? { margin } : {}), ...(absorbed ? { absorbed: true } : {}) }];
    if (!absorbed) next = applyEffects(next, [{ kind: 'boardPatience', amount }], {
      cardId: 'strike', reason: 'League strike', now: elapsedInterval(state), clubName: state.clubName,
    }).state;
  }
  settled.strikes = { ...strikes, count: log.length, lossRun: thirdLoss ? 0 : run, log };
  settled.active = cw.active.filter(c => c.kind !== 'buff');

  const played = fixtures.filter(f => f.slot! <= state.week);
  const decree = played.length === CARD_WEEK.DECREE_MATCH;
  const playedOnField = fixture.result!.decider !== 'forfeit';
  const staff = playedOnField ? advanceStaffCardCadence(next.staff) : next.staff;
  const { offer, rng } = drawOffer(next, decree ? 'decree' : 'match', cw.offers);
  if (!offer) return { ...next, staff, cardWeek: settled };
  const supplied = !decree && playedOnField ? supplyStaffPick(staff, offer.cards, rng, (source, member) => {
    switch (source) {
      case 'welfare': return recoveryCandidates(next).map(def => ({ cardId: def.id, kind: 'recovery' }));
      case 'attackCoach': return coachedPlayCandidates(next, member);
      case 'assistantCoach': return TRAINING_CARDS.filter(def => eligibleBeforeDice(next, def))
        .map(def => ({ cardId: def.id, kind: 'training' }));
      case 'analyst': return BOOSTER_CARDS.filter(def => eligibleBeforeDice(next, def))
        .map(def => ({ cardId: def.id, kind: 'booster' }));
    }
  })
    : { staff, cards: offer.cards, rng };
  const expireAt = cw.owed >= CARD_WEEK.MAX_OWED ? cw.offers.findIndex(o => o.kind === 'match') : -1;
  const waiting = cw.offers.filter((_, i) => i !== expireAt);
  return { ...next, staff: supplied.staff, cardWeek: {
    ...settled, rng: supplied.rng, owed: cw.owed + Number(expireAt < 0), grants: cw.grants + 1,
    offers: [...waiting, { ...offer, cards: supplied.cards, grant: cw.grants + 1 }],
    history: expireAt >= 0 ? recordCard(cw, state, 'expired', 'expire') : cw.history,
  } };
}

/** Expire the season's Decree as soon as its League campaign closes. */
export function expireSeasonDecree(state: GameState): GameState {
  const cw = state.cardWeek;
  if (!cw) return state;
  const waiting = cw.offers.filter(o => o.kind === 'decree');
  if (!waiting.length && !cw.decree && !cw.lastLeagueBench && !cw.preparation) return state;
  const { lastLeagueBench: _last, preparation: _pending, ...kept } = cw;
  return { ...state, cardWeek: {
    ...kept, decree: null, active: cw.active.filter(c => c.kind !== 'decree'),
    offers: cw.offers.filter(o => o.kind !== 'decree'), owed: cw.owed - waiting.length,
    history: waiting.length ? recordCard(cw, state, 'decree-pick', 'expire') : cw.history,
  } };
}

/**
 * The last match's impact (#846): a line per player who played (and any bench
 * man who got on the sheet), with his tries, tackles and line breaks. The
 * events name players, so names are matched to ids through the squad.
 */
export function lastMatchImpact(
  squad: readonly Player[], events: readonly MatchEvent[], playedIds: readonly string[], participantIds: ReadonlySet<string>,
  when: { season: number; week: number; opponentName: string },
): LastMatchImpact {
  const byName = foldEvents(events, PLAYER_ID);
  const played = new Set(playedIds);
  const rows = squad.flatMap((p) => {
    if (!participantIds.has(p.id) && !played.has(p.id)) return [];
    const t = byName.get(p.name) ?? emptyTally();
    if (!played.has(p.id) && t.tries + t.tackles + t.lineBreaks === 0) return [];
    return [{ playerId: p.id, name: p.name, tries: t.tries, tackles: t.tackles, lineBreaks: t.lineBreaks }];
  });
  return { ...when, rows };
}

/** Record the player's match on a card-week career (pure); any other career comes back as it was. */
export function withLastMatch(
  state: GameState, fixture: Pick<Fixture, 'homeId' | 'awayId'>, events: readonly MatchEvent[],
  playedIds: readonly string[], participantIds: ReadonlySet<string>, when: { season: number; week: number },
): GameState {
  if (!state.cardWeek) return state;
  const rivalId = fixture.homeId === PLAYER_ID ? fixture.awayId : fixture.homeId;
  const opponentName = state.league.clubs.find((c) => c.id === rivalId)?.name ?? '';
  const lastMatch = lastMatchImpact(state.squad, events, playedIds, participantIds, { ...when, opponentName });
  return { ...state, cardWeek: { ...state.cardWeek, lastMatch } };
}

// ── The pick, for the UI ─────────────────────────────────────────────────────

function sponsorQuote(state: GameState, id: Extract<CardDef, { kind: 'sponsor' }>['id']): number {
  const terms = isRogueliteSponsor(id) ? ROGUELITE_SPONSORS[id] : CARD_SPONSOR[id];
  return Math.round(terms.payoutMultiple * FINANCE_TIERS[matchIncomeTier(state)].matchBase);
}

/** The cash price of playing a card. */
export function cardPlayPrice(state: GameState, def: CardDef, card?: OfferedCard): number {
  if (def.kind !== 'player') return 0;
  const fee = CARD_PLAYER_FEE_MULTIPLE[def.tier] * FINANCE_TIERS[matchIncomeTier(state)].matchBase;
  if (card?.kind !== 'player' || !card.replacesId || activeCard(state, def.id)) return fee;
  if (!currentRecruitQuote(state, card).replacesId) return fee;
  const replacement = state.squad.find(p => p.id === card.replacesId);
  if (!replacement) return fee;
  const clock = careerActionClock(state);
  return fee + releaseTerms(replacement, clock.season, clock.week, clock.duration).payout;
}

export type CardFaceDetails = Pick<CardDef, 'family' | 'type' | 'tier'> & { price: number };

export function cardFaceDetails(state: GameState, def: CardDef, card?: OfferedCard): CardFaceDetails {
  return { family: def.family, type: def.type, tier: def.tier, price: cardPlayPrice(state, def, card) };
}

/** One card on show, as the pick screen draws it. */
export interface CardFaceView extends CardFaceDetails {
  selectionKey?: string;
  drillPairs?: DrillPair[];
  expenses?: ExpenseOption[];
  index: number;
  cardId: string;
  kind: CardKind;
  title: string;
  /** What it does, in a line. */
  effect: string;
  buildCost?: number;
  pairingLines?: string[];
  specialist?: ReturnType<typeof specialistPreview>;
  preparation?: PreparationPreview;
  /** A player card's man (and the dilemma's). */
  player?: Pick<Player, 'id' | 'appearanceKey' | 'name' | 'position' | 'age'> & {
    overall: number; rating: number; salary: number; replacesName?: string; releaseCost?: number;
  };
  /** Eligible squad members and the effect each would get. */
  targets?: ({ playerId: string; name: string } & ({ level: TraitLevel; current: 0 | 1 | 2 | 3; suited: boolean } | { label: string; starter?: boolean }))[];
  /** A player card (and the dilemma) whose man has not joined: the club's best there now, and his gap over him as he would join (null when nobody plays there). */
  floor?: { line: string; gap: number | null };
  /** The dilemma: board patience now and after playing it. */
  board?: { from: number; to: number; max: number; line: string };
  /** A trait card: what the trait does, and the positions it suits (null: any). */
  trait?: { blurb: string; suits: Position[] | null };
  /** A staff card: what the job does, his wage a week as paid at this level, the fee saved (0 on an upgrade) and an attack coach's plays. */
  staff?: { blurb: string; wage: number; feeSaved: number; plays?: string[]; teaches?: boolean };
  /** A set play card: the play, what it is, and the price saved (0 on an upgrade). */
  play?: { name: string; blurb: string; priceSaved: number };
  detail?: string;
  source?: string;
  level: TraitLevel;
  upgrade: boolean;
  hint: string;
  /** Why it can't be played now, or null. */
  refusal: string | null;
}

/**
 * "Your best five-eighth now: Jai Smith 41" and the card man's gap over him; or "Nobody
 * plays there now" with no gap (null), since the floor then comes from an unnamed man
 * at another position. Keep fractional ratings on specialist comparisons.
 */
export function floorLine(squad: readonly Player[], position: Position, rating: number, exact = false): { line: string; gap: number | null } {
  const floor = cardFloorMan(squad, position);
  if (!floor.natural || !floor.man) return { line: 'Nobody plays there now', gap: null };
  const best = exact ? displayedRating(floor.rating) : Math.round(floor.rating);
  const gap = exact ? displayedRating(rating - floor.rating) : rating - best;
  return { line: `Your best ${position} now: ${floor.man.name} ${best}`, gap };
}

/** The effect line on the face; the specific hire, recruit or play is also named. */
function effectLine(state: GameState, def: CardDef, card: OfferedCard, level: TraitLevel): string {
  switch (card.kind) {
    case 'player': {
      const active = activeCard(state, card.cardId);
      const player = active?.kind === 'player' ? state.squad.find(p => p.id === active.playerId)! : card.player;
      const levels = Math.max(0, level - (active?.level ?? 1));
      const improved = withRecruitUpgrade(player, levels, card.cardId);
      const benefit = recruitBenefit(player, improved, card.cardId);
      if (benefit) return `${benefit}.`;
      const trait = recruitSignature(card.cardId, player.position);
      const current = traitLevel(player.traits, trait);
      return levels ? 'Signature trait and rating already at maximum.' : `${TRAITS[trait].name} ${ROMAN[current || 1]}.`;
    }
    case 'dilemma': {
      const active = activeCard(state, card.cardId);
      const player = active?.kind === 'dilemma' ? state.squad.find(p => p.id === active.playerId)! : card.player;
      const points = Math.max(0, level - (active?.level ?? 1)) * CARD_WEEK.DILEMMA_MARGIN_STEP;
      const benefit = recruitBenefit(player, withRatingBonus(player, points), card.cardId);
      return benefit ? `${benefit}. Board patience −1.` : 'Board patience −1.';
    }
    case 'staff': return level === 1 ? 'No hiring fee.' : `Weekly wage −${(1 - CARD_WEEK.STAFF_WAGE_FACTOR[level]) * 100}%.`;
    case 'setPlay': return level === 1 ? 'Free set play.' : 'Better execution when called.';
    case 'trait': return `+${level} trait ${level === 1 ? 'level' : 'levels'}.`;
    case 'decree': case 'preparation': return def.kind === 'decree' || def.kind === 'preparation' ? def.effect : def.title;
    case 'recovery': return def.kind === 'recovery' ? recoveryEffect(def.id) : def.title;
    case 'blueprint': return def.kind === 'blueprint' ? `Unlocks the ${FACILITY_CATALOG[def.facility].name}: ${def.benefit}.` : def.title;
    case 'capBoost': {
      const next = boostedCapAccount(state.capAccount);
      return next ? `Raises your cap to ${fmtMoney(publishedCap(next))}` : `Your cap is ${fmtMoney(publishedCap(state.capAccount))}`;
    }
    case 'clubExpense': return def.kind === 'clubExpense' ? def.effect : def.title;
    case 'partnerDrill': return def.kind === 'partnerDrill' ? def.effect : def.title;
    case 'training': return def.kind === 'training' ? `Up to +${CARD_TRAINING.GAIN} ${def.statLabel} permanently for one player.` : def.title;
    case 'sponsor': return def.kind === 'sponsor' ? `${sponsorCondition(def.id)} Pays ${fmtMoney(sponsorQuote(state, def.id))}.` : def.title;
    case 'booster': return def.kind === 'booster' ? `Up to +${CARD_BOOSTER.GAIN[level]} ${def.statLabel} for one player, for one match.` : def.title;
    case 'cash': return def.kind === 'cash' ? `Bank +${fmtMoney(def.amount * CARD_WEEK.CASH_FACTOR[level])}.` : def.title;
  }
}

const GOOD_IF: Record<Exclude<CardKind, 'decree'>, string> = {
  player: 'you need a better starter.',
  dilemma: 'you can spare board patience.',
  staff: 'you have a vacant role.',
  setPlay: 'your playbook needs options.',
  trait: 'a player needs a boost.',
  cash: 'you need money now.',
  recovery: 'you have tired or injured players.',
  blueprint: 'you want to build this facility.',
  capBoost: 'you want more room for salaries.',
  clubExpense: 'you want the club to cover part of a bill.',
  partnerDrill: 'you want permanent gains from a pair.',
  training: 'a player has room to improve.',
  booster: 'you have a match coming up.',
  preparation: 'you know your starting side.',
  sponsor: 'you can meet the deal.',
};

function cardSelectionKey(card: OfferedCard | undefined): string | undefined {
  if (card?.kind === 'player' || card?.kind === 'dilemma') return `${card.cardId}:${card.player.id}`;
  return card?.cardId;
}

function cardFaceView(state: GameState, card: OfferedCard, index: number, level: TraitLevel, upgrade: boolean): CardFaceView[] {
  const def = cardFor(state, card.cardId);
  if (!def || def.kind !== card.kind) return [];
  const selectionKey = cardSelectionKey(card)!;
  const current = upgrade ? existingCardFace(state, def) : undefined;
  const staffSource = card.staffSource;
  if (current) card = { ...current, ...(card.fromClubId ? { fromClubId: card.fromClubId } : {}) };
  if (card.kind === 'player') card = currentRecruitQuote(state, card);
  const view: CardFaceView = {
    index, selectionKey, cardId: def.id, kind: def.kind, title: def.title, ...cardFaceDetails(state, def, card), level, upgrade, effect: effectLine(state, def, card, level),
    ...(staffSource ? { source: STAFF_CARD_SOURCE_LABEL[staffSource] }
      : card.fromClubId ? { source: state.league.clubs.find(c => c.id === card.fromClubId)?.name ?? card.fromClubId } : {}),
    hint: def.kind === 'decree' ? '' : `Good if ${GOOD_IF[def.kind]}`, refusal: null,
  };
  // The facts to choose with (#846 play-test), as applyCard would settle them today.
  const previous = activeCard(state, def.id);
  if (def.kind === 'decree') {
    const detail = decreeDetail(state, def.id);
    if (detail) view.detail = detail;
    if (needsNominee(def.id)) {
      view.targets = nominees(state, def.id).map(p => ({
        playerId: p.id, name: p.name,
        label: def.id === 'oneLastDance' ? `Age ${p.age} · +5 fatigue per start` : 'Bench only · +5 speed, +3 strength',
      }));
    }
  }
  if (def.kind === 'sponsor' && isRogueliteSponsor(def.id)) view.detail = sponsorFixtureLine(state, def.id);
  if (def.kind === 'preparation') {
    const plan = preparationPreview(state, def.id);
    if (typeof plan !== 'string') {
      view.preparation = plan;
      view.detail = plan.match;
    }
  }
  if (def.kind === 'blueprint') view.buildCost = FACILITY_CATALOG[def.facility].cost;
  if (card.kind === 'staff' && def.kind === 'staff') {
    view.detail = card.name;
    // The wage as applyCard sets it: the hire's wage (or the card hire's, on an upgrade) cut by the level's factor. Only a first hire waives a fee.
    const base = previous?.kind === 'staff' ? previous.member : newStaffMember(state, hireOf(def), card.name);
    const job = typeof def.role === 'string' ? STAFF[def.role] : ATTACK_COACHES[def.role.attackCoach];
    view.staff = {
      blurb: job.blurb, wage: Math.round(base.wage * CARD_WEEK.STAFF_WAGE_FACTOR[level]),
      feeSaved: previous ? 0 : STAFF_APPOINTMENT_PRICES[typeof def.role === 'string' ? def.role : def.role.attackCoach],
      ...(typeof def.role !== 'string' && !previous ? { plays: playsOfFamily(def.role.attackCoach).map((p) => p.name) } : {}),
    };
    if (typeof def.role !== 'string' && !expansionAllowed(0, def.id)) {
      view.staff.teaches = true;
      view.staff.plays = playsOfFamily(def.role.attackCoach).filter(p => !ownsPlay(state, p.id)).map(p => p.name);
      view.hint = 'Learn a play in the Playbook or from a coach card. Equip it in Lineup.';
    }
  }
  if (card.kind === 'setPlay') {
    const play = PLAYS_BY_ID[card.playId];
    view.detail = play.name;
    view.play = { name: play.name, blurb: play.blurb, priceSaved: previous ? 0 : play.price };
  }
  if (card.kind === 'player' || card.kind === 'dilemma') {
    const clock = careerActionClock(state);
    const out = card.replacesId ? state.squad.find((p) => p.id === card.replacesId) : undefined;
    // A man not yet here is rated as he would join at this level; an upgrade's man as he is now.
    const here = state.squad.some(p => p.id === card.player.id);
    const specialist = specialistById(def.id);
    const live = specialist && here ? state.squad.find(p => p.id === card.player.id) : undefined;
    const player = live && previous ? upgradedRecruit(live, card, level - previous.level)
      : here ? card.player : recruitAtLevel(card.player, card, level);
    if (specialist) {
      view.specialist = specialistPreview(specialist, player);
      view.hint = view.specialist.role;
    }
    const { id, appearanceKey, name, position, age } = player;
    const overall = overallRating(player);
    const rating = Math.round(overall);
    view.player = {
      id, name, position, age, overall, rating, salary: live?.deal?.salary ?? card.salary,
      ...(appearanceKey ? { appearanceKey } : {}),
      ...(card.replacesName ? { replacesName: card.replacesName } : {}),
      ...(out && (card.kind === 'dilemma' || specialist) ? { releaseCost: releaseTerms(out, clock.season, clock.week, clock.duration).payout } : {}),
    };
    // A kept card can be inspected before the club can afford to play it.
    // Use the signing's real traits, required release and usual placement, without spending anything.
    const incumbent = previous?.kind === 'player' || previous?.kind === 'dilemma'
      ? state.squad.find(p => p.id === previous.playerId) : undefined;
    if (['halfback', 'winger', 'fullback', 'prop'].includes(card.player.position)
      && (!card.replacesId || out)) {
      const candidate = incumbent && previous ? upgradedRecruit(incumbent, card, level - previous.level)
        : recruitAtLevel(card.player, card, level);
      const squad = incumbent ? state.squad.map(p => p.id === incumbent.id ? candidate : p)
        : [...state.squad.filter(p => p.id !== card.replacesId), candidate];
      const lineup = incumbent ? state.lineup : placeSigning(state.lineup, squad, candidate, awayPlayerIds(state)).lineup;
      const pairingLines = cardPairingLines({ ...state, lineup, squad }, candidate);
      if (pairingLines.length) view.pairingLines = pairingLines;
    }
    // An upgrade's man is already here: the floor would set him against himself.
    if (!here) view.floor = floorLine(state.squad, card.player.position, specialist ? overall : rating, !!specialist);
    if (def.kind === 'dilemma') {
      // Every play of the dilemma, an upgrade too, costs its patience (applyCard).
      const to = Math.max(0, Math.min(BOARD.MAX_PATIENCE, state.boardPatience + def.patience));
      view.board = { from: state.boardPatience, to, max: BOARD.MAX_PATIENCE, line: `Board patience ${state.boardPatience} → ${to} of ${BOARD.MAX_PATIENCE}` };
    }
  }
  if (def.kind === 'recovery') {
    const targets = recoveryTargetViews(state, def.id);
    if (targets) view.targets = targets;
  }
  if (def.kind === 'trait') {
    const fit = TRAITS[def.trait].fit;
    view.trait = { blurb: TRAITS[def.trait].blurb, suits: fit ? [...fit] : null };
    if (def.trait === 'bigBoot' && !previous) {
      const halves = traitTargets(state, def.trait).map(t => t.player)
        .filter(p => p.position === 'halfback' || p.position === 'five-eighth');
      const kicker = halves.find(p => p.id === state.lineup.kicker)
        ?? halves.sort((a, b) => b.stats.kicking - a.stats.kicking)[0];
      if (kicker) {
        const stat = state.roguelite ? rogueliteStat(kicker.stats.kicking) : kicker.stats.kicking;
        view.pairingLines = [`Try ${kicker.name} (${stat} kicking) for a longer kick chase.`];
      }
    }
    if (def.trait === 'workhorse') {
      const gains = ([1, 2, 3] as const).map(l => ROMAN[l] + ' ×' + Number(traitMult({ traits: [{ id: 'workhorse', level: l }] }).toFixed(2)));
      view.trait.blurb = 'Training XP · ' + gains.join(' · ');
    }
    if (def.trait === 'jets' || def.trait === 'offloadKing') {
      view.pairingLines = [traitPairingLine(state, def.trait, previous?.kind === 'trait' ? previous.playerId : undefined)];
    }
    if (previous?.kind === 'trait') {
      const player = state.squad.find(p => p.id === previous.playerId);
      view.detail = player?.name ?? '';
      view.effect = `Raises the trait to ${ROMAN[level]}.`;
      if (player && !expansionAllowed(0, def.id)) {
        const current = traitLevel(player.traits, def.trait);
        view.effect = `${player.name} · ${current ? ROMAN[current] : 'new'} → ${ROMAN[level]}`;
      }
    } else view.targets = traitTargets(state, def.trait).map(t => {
      const current = traitLevel(t.player.traits, def.trait);
      return {
        playerId: t.player.id, name: t.player.name, level: Math.min(3, current + level) as TraitLevel, current,
        suited: !fit || fit.includes(t.player.position),
      };
    });
  }
  if (def.kind === 'booster') {
    const match = boosterMatch(state);
    view.targets = [];
    if (match) {
      const targets = boosterTargets(state, match, def.stat).filter(({ before }) => before < STAT_MAX)
        .map(({ player, starter, before }) => ({
          playerId: player.id, name: player.name, starter, label: boosterStatLine(state, before, def, level, match.label),
        }));
      view.targets = targets;
      const first = targets[0];
      view.detail = first ? `${first.name}: ${first.label}` : match.label;
    }
  }
  if (def.kind === 'clubExpense') {
    view.expenses = clubExpenseOptions(state, def.id);
    const first = view.expenses[0];
    if (first) {
      view.price = first.due;
      view.detail = `Up to ${fmtMoney(first.limit)}${first.status === 'pending' ? ` · ${first.label}` : ''}`;
    }
  }
  if (def.kind === 'partnerDrill') view.drillPairs = partnerDrillPairs(state, def.id);
  if (def.kind === 'training') view.targets = trainingTargets(state, def.stat).map(({ player, after }) => ({
    playerId: player.id, name: player.name, label: `${def.statLabel} ${cardStatChange(state, player.stats[def.stat], after)}`,
  }));
  return [view];
}

export function firstCardTarget(view: CardFaceView): string | undefined {
  return view.expenses?.[0]?.key ?? view.drillPairs?.[0]?.key ?? view.targets?.[0]?.playerId;
}

export function cardOfferView(state: GameState, grant?: number): { owed: number; starterLeft: number; keepsLeft: number; cards: (CardFaceView & { takeRefusal: string | null })[] } {
  const cw = state.cardWeek;
  const offer = cw?.offers[offerIndex(cw, grant)];
  if (!cw || !offer) return { owed: 0, starterLeft: 0, keepsLeft: 0, cards: [] };
  const blocked = pickBlocked(state);
  const cards = offer.cards.flatMap((card, index) => cardFaceView(state, card, index, nextCardLevel(state, card.cardId) ?? 3,
    !holdsSeparateCopies(card.kind) && card.kind !== 'blueprint'
    && (!!activeCard(state, card.cardId) || cw.hand.some(h => h.cardId === card.cardId))).map((view) => {
    const probe = blocked ?? playPickCard(state, index, firstCardTarget(view), grant);
    const taken = view.kind === 'decree' && view.targets ? probe : blocked ?? takeCard(state, index, grant);
    const takeRefusal = typeof taken === 'string' ? taken : null;
    return { ...view, takeRefusal, refusal: playRefusal(view, probe) };
  }));
  return { owed: cw.offers.length, starterLeft: cw.starterLeft, keepsLeft: keepsRemaining(offer), cards };
}

function playRefusal(view: CardFaceView, probe: CardTake | string): string | null {
  if (typeof probe !== 'string') return null;
  return view.targets?.length === 0 && probe === 'Choose a player for the trait.'
    ? 'No eligible players are available.'
    : probe;
}

function openingFaceForClub(state: GameState, card: OfferedCard,
  protectedId = state.roguelite?.mick?.participantId): OfferedCard {
  if (card.kind !== 'player') return card;
  const { replacesId: _id, replacesName: _name, ...recruit } = card;
  const replacement = replacementFor(state, recruit.player.position, recruit.salary, protectedId);
  return replacement ? { ...recruit, replacesId: replacement.id, replacesName: replacement.name } : recruit;
}

export function openingCardView(state: GameState, card: OfferedCard, index: number): CardFaceView {
  if (!expansionAllowed(deckVersion(state), card.cardId, 'founding') || cardFor(state, card.cardId)?.kind !== card.kind) {
    return { index, cardId: card.cardId, kind: card.kind, title: 'Card unavailable', family: 'Special', type: 'Unavailable',
      effect: '', price: 0, tier: 'common', level: 1, upgrade: false, hint: '', refusal: 'That card is no longer in the deck.' };
  }
  const face = openingFaceForClub(state, card);
  const current = activeCard(state, card.cardId);
  const held = state.cardWeek?.hand.find(h => h.cardId === card.cardId);
  const level = nextCardLevel(state, card.cardId);
  const view = cardFaceView(state, face, index, level ?? 3, !!(current || held))[0]!;
  view.refusal = playRefusal(view, !level ? 'That card is already Level III.'
    : playAvailableOpeningCard(state, face, firstCardTarget(view)));
  return view;
}

function playAvailableOpeningCard(state: GameState, card: OfferedCard, targetId?: string): CardTake | string {
  const cw = state.cardWeek!;
  const level = nextCardLevel(state, card.cardId);
  if (!level) return 'That card is already Level III.';
  const held = holdsSeparateCopies(card.kind) ? undefined : cw.hand.find(h => h.cardId === card.cardId);
  return applyCard({ ...state, cardWeek: { ...cw, hand: cw.hand.filter(h => h !== held) } }, held?.offered ?? card, level, targetId);
}

export function openingCardAction(state: GameState, cardId: string, action: 'take' | 'play' | 'discard', targetId?: string): CardTake | string {
  const opening = state.roguelite?.opening;
  const cw = state.cardWeek;
  if (!opening?.confirmed || !cw || !opening.remaining.includes(cardId)) return 'That opening card is no longer available.';
  const card = [...opening.pack, ...opening.library].find(entry => entry.cardId === cardId);
  if (!card || !expansionAllowed(deckVersion(state), cardId, opening.picks.includes(cardId) ? 'library' : 'founding')
    || cardFor(state, cardId)?.kind !== card.kind) return 'That opening card is no longer available.';
  const face = openingFaceForClub(state, card);
  const spent = { ...cw, history: recordCard(cw, state, cardId, action) };
  const result = action === 'discard' ? { state: { ...state, cardWeek: spent }, money: [], news: [] }
    : action === 'take' ? takeAvailableCard(state, face, spent) : playAvailableOpeningCard(state, face, targetId);
  if (typeof result === 'string') return result;
  const updated = result.state.roguelite!;
  return { ...result, state: { ...result.state, roguelite: { ...updated,
    opening: { ...updated.opening, remaining: opening.remaining.filter(id => id !== cardId) },
  } } };
}

export function cardHandView(state: GameState): (CardFaceView & { level: TraitLevel })[] {
  const blocked = pickBlocked(state);
  return (state.cardWeek?.hand ?? []).flatMap((held, index) => cardFaceView(state, held.offered, index, held.level, false).map((view) => ({
    ...view, level: held.level, refusal: playRefusal(view, blocked ?? playCard(state, index, firstCardTarget(view))),
  })));
}

function sameHire(a: StaffMember, b: StaffMember): boolean {
  return a.cardHireId !== undefined && a.cardHireId === b.cardHireId;
}

export function activeCardStaff(state: GameState): StaffMember[] {
  return state.staff.filter((member) => state.cardWeek?.active.some((card) => card.kind === 'staff' && sameHire(card.member, member)));
}

// ── Store glue ───────────────────────────────────────────────────────────────

/** A modal can outlive a reload or slot change, even when both saves have
 * the same seed, grant, card ID and player. Bind callbacks to the installed run. */
export function captureCardSession(): () => boolean {
  const slot = getActiveSlot(), installation = stateInstallation(), namespace = careerNamespace();
  const pin = getState().roguelite?.deckVersion;
  return () => slot === getActiveSlot() && installation === stateInstallation()
    && namespace === careerNamespace() && pin === getState().roguelite?.deckVersion;
}

const CARD_SAVE_FAILED = 'The change could not be saved. The card and money are still yours.';

/** Publish the pick, squad and any payment together. */
function commit(t: CardTake): boolean {
  const s = t.money.reduce((state, m) => m.booked ? state
    : bookPlayerMovement(state, m.amount, 'events', careerActionClock(state)), t.state);
  const saveFirst = hasVersionedDeck(s) || (!!t.joined && hasFixedRecruitIntake(s));
  if (saveFirst && !saveIfChanged(s, true)) return false;
  setState({
    squad: s.squad, freeAgents: s.freeAgents, playerPopulation: s.playerPopulation, lineup: s.lineup,
    league: s.league, capAccount: s.capAccount, money: s.money, finance: s.finance, staff: s.staff,
    playbook: s.playbook, boardPatience: s.boardPatience, cardWeek: s.cardWeek!, unlocks: s.unlocks, clubLoop: s.clubLoop, miniMissions: s.miniMissions,
    ...(s.roguelite ? { roguelite: s.roguelite } : {}),
    ...(s.facilities !== getState().facilities ? { facilities: s.facilities, rngSeed: s.rngSeed } : {}),
  });
  if (t.built) bus.emit('facility:placed', t.built);
  if (t.joined) bus.emit('player:signed', t.joined);
  for (const m of t.money) bus.emit('money:changed', {
    delta: m.amount, reason: m.reason, balance: s.money, booked: true, stamp: careerActionClock(s),
  });
  if (!saveFirst) saveIfChanged(getState());
  return true;
}

type CardActionResult = { ok: true; outcome: string } | { ok: false; reason: string };

export function chooseCard(index: number, grant?: number, expected?: string): CardActionResult {
  const s = getState();
  const cw = s.cardWeek;
  if (expected !== undefined && cw && cardSelectionKey(cw.offers[offerIndex(cw, grant)]?.cards[index]) !== expected)
    return { ok: false, reason: 'That card has changed. Check the current pick.' };
  const out = pickBlocked(s) ?? takeCardResult(s, index, grant);
  if (typeof out === 'string') return { ok: false, reason: out };
  if (!commit(out)) return { ok: false, reason: CARD_SAVE_FAILED };
  return { ok: true, outcome: out.news.map(n => n.text).join(' ') };
}

export function playChosenCard(source: 'pick' | 'hand', index: number, targetId?: string, grant?: number,
  expected?: string): CardActionResult {
  const s = getState();
  const cw = s.cardWeek;
  if (expected !== undefined && cw) {
    const offered = source === 'pick' ? cw.offers[offerIndex(cw, grant)]?.cards[index] : cw.hand[index]?.offered;
    if (cardSelectionKey(offered) !== expected) return { ok: false, reason: 'That card has changed. Check the current pick.' };
  }
  const out = pickBlocked(s) ?? (source === 'pick' ? playPickCard(s, index, targetId, grant) : playCard(s, index, targetId));
  if (typeof out === 'string') return { ok: false, reason: out };
  if (!commit(out)) return { ok: false, reason: CARD_SAVE_FAILED };
  for (const n of out.news) bus.emit('ui:notify', n);
  return { ok: true, outcome: out.news.map((n) => n.text).join(' ') };
}

export function useOpeningCard(cardId: string, action: 'take' | 'play' | 'discard', targetId?: string): CardActionResult {
  const state = getState();
  const out = pickBlocked(state) ?? openingCardAction(state, cardId, action, targetId);
  if (typeof out === 'string') return { ok: false, reason: out };
  if (!commit(out)) return { ok: false, reason: CARD_SAVE_FAILED };
  for (const note of out.news) bus.emit('ui:notify', note);
  return { ok: true, outcome: out.news.map(note => note.text).join(' ') };
}

function commitCardWeek(next: GameState, paid = false): boolean {
  const saveFirst = hasVersionedDeck(next);
  if (saveFirst && !saveIfChanged(next, true)) return false;
  setState({ cardWeek: next.cardWeek!, ...(paid ? { money: next.money, finance: next.finance } : {}) });
  if (!saveFirst) saveIfChanged(getState());
  return true;
}

export function discardHeldCard(index: number): CardActionResult {
  const s = getState();
  const out = pickBlocked(s) ?? discardCard(s, index);
  if (typeof out === 'string') return { ok: false, reason: out };
  if (!commitCardWeek(out)) return { ok: false, reason: CARD_SAVE_FAILED };
  return { ok: true, outcome: 'Card discarded.' };
}

/** Return one staged card to its owner, with no extra pick, reward or level. */
export function cancelPreparation(expected: GameState, slot: number): CardActionResult {
  const state = getState();
  const cw = state.cardWeek;
  const pending = cw?.preparation;
  if (state !== expected || slot !== getActiveSlot() || !cw || !pending
    || pending.season !== state.season || cardFor(state, pending.cardId)?.kind !== 'preparation') {
    return { ok: false, reason: 'That preparation is no longer waiting.' };
  }
  const problem = pickBlocked(state);
  if (problem) return { ok: false, reason: problem };
  if (cw.hand.length >= CARD_WEEK.HAND_CAP) return { ok: false, reason: 'Free a hand slot to cancel this preparation.' };
  const { preparation: _cancelled, ...rest } = cw;
  const cardId = pending.cardId;
  const cardWeek: CardWeekState = { ...rest, hand: [...cw.hand, {
    cardId, offered: { cardId, kind: 'preparation' }, level: 1, gotSeason: state.season, gotWeek: state.week,
  }] };
  if (!saveIfChanged({ ...state, cardWeek }, true)) return { ok: false, reason: 'Could not save. Your preparation is still waiting.' };
  setState({ cardWeek });
  return { ok: true, outcome: 'Preparation back in your hand.' };
}

export function rerollCost(state: GameState): number {
  const receipt = state.cardWeek?.rerolls;
  const count = receipt?.season === state.season && receipt.week === state.week ? receipt.count : 0;
  return CARD_WEEK.REROLL_BASE + count * CARD_WEEK.REROLL_STEP;
}

export function rerollRefusal(state: GameState, offer: CardOffer | undefined): string | null {
  const blocked = pickBlocked(state);
  if (blocked) return blocked;
  if (!offer) return 'No pick is waiting.';
  if (offer.kind === 'decree') return 'Decree picks cannot be rerolled.';
  if (offer.cards.every(card => card.staffSource)) return 'There are no other cards to reroll.';
  return state.money < rerollCost(state) ? 'The club cannot afford a reroll.' : null;
}

const REROLL_REASON = 'card: reroll';

export function rerollCard(state: GameState, grant?: number): GameState | string {
  const cw = state.cardWeek;
  const at = cw ? offerIndex(cw, grant) : -1;
  const offer = cw?.offers[at];
  const refusal = rerollRefusal(state, offer);
  if (refusal) return refusal;
  if (!cw || !offer) return 'No pick is waiting.';
  const cost = rerollCost(state);
  const paid = bookPlayerMovement(state, -cost, 'events', careerActionClock(state));
  const pinned = offer.cards.filter(card => card.staffSource);
  const redraw = pinned.length ? { ...offer, cards: offer.cards.filter(card => !card.staffSource) } : offer;
  const draw = drawOffer(paid, offer.kind, [redraw], {
    size: redraw.cards.length,
    exclude: [...offer.keptCardIds, ...pinned.map(card => card.cardId)],
    excludePlays: [...pinned.flatMap(card => card.kind === 'setPlay' ? [card.playId] : []),
      ...offer.keptCardIds.flatMap(id => coachedPlayFromCardId(id) ?? [])],
  });
  if (!draw.offer) return 'There are no eligible cards to draw.';
  const rerolls = { season: state.season, week: state.week, count: (cost - CARD_WEEK.REROLL_BASE) / CARD_WEEK.REROLL_STEP + 1 };
  const { fromClubId: _legacySource, ...waiting } = offer;
  const rerolled = { ...waiting, cards: pinned.length ? retainStaffCards(offer.cards, draw.offer.cards) : draw.offer.cards };
  return { ...paid, cardWeek: {
    ...cw, rng: draw.rng, rerolls, history: recordCard(cw, state, 'reroll', 'reroll'),
    offers: cw.offers.map((o, i) => i === at ? rerolled : o),
  } };
}

export function rerollPick(grant?: number): CardActionResult {
  const s = getState();
  const result = rerollCard(s, grant);
  if (typeof result === 'string') return { ok: false, reason: result };
  if (!commitCardWeek(result, true)) return { ok: false, reason: CARD_SAVE_FAILED };
  const cost = rerollCost(s);
  bus.emit('money:changed', { delta: -cost, reason: REROLL_REASON, balance: result.money, booked: true, stamp: careerActionClock(s) });
  return { ok: true, outcome: `Pick rerolled for ${fmtMoney(cost)}.` };
}

/** The player passed the pick on show. Refused only where a take would be (a held week, the league choice). */
export function passPick(grant?: number): { ok: true } | { ok: false; reason: string } {
  const s = getState();
  const blocked = pickBlocked(s);
  if (blocked) return { ok: false, reason: blocked };
  const out = passCard(s, grant);
  if (typeof out === 'string') return { ok: false, reason: out };
  if (!commitCardWeek(out)) return { ok: false, reason: CARD_SAVE_FAILED };
  return { ok: true };
}

/** Why no pick can be made in the store's state now, or null. */
export function pickBlocked(s: GameState): string | null {
  if (!s.cardWeek) return 'This career has no card week.';
  if (s.sacked) return 'The board has sacked the coach.';
  if (awaitingCampReplay(s) || weekHeld()) return 'Finish the current week first.';
  const held = rosterIntervalProblem(s);
  if (held) return held;
  if (deckWaitsForLeagueChoice(s)) return "Picks wait until next season's league is confirmed.";
  return null;
}

/** Install the card-week tick: after the week's results, before the autosave. Careers without a card week are untouched. */
export function registerCardWeekSystem(): void {
  registerTickHook('card-week-recovery', TICK_ORDER.weekStart + 1, () => {
    const state = getState();
    const { state: recovered, clinicLoss, clinicPaused } = weeklyRecovery(state);
    const run = state.miniMissions.active;
    if (state.cardWeek && run?.terms.kind === 'councilClinics') {
      const name = run.terms.people[run.won]?.name;
      const fact = miniMissionTickFact(run, elapsedInterval(state), 'recovery', clinicPaused ? 'pause' : clinicLoss ? 'clinic' : 'miss',
        clinicPaused ? `${name} was unavailable for the clinic.`
          : clinicLoss ? `${name} gave up ${clinicLoss} recovery at the clinic.` : 'No new volunteer gave up recovery.');
      if (!recordLeagueMiniMissionTick(state, fact)) return;
    }
    if (recovered !== state) setState({ cardWeek: recovered.cardWeek! });
  }, { trials: true });
  // After results, ladder and morale, before the unlocks and autosave.
  registerTickHook('card-week', TICK_ORDER.autosave - 2, () => {
    const s = getState();
    if (!s.cardWeek || s.sacked || deckWaitsForLeagueChoice(s)) return;
    const next = cardWeekTick(s);
    if (next === s) return;
    setState({ cardWeek: next.cardWeek!, staff: next.staff, boardPatience: next.boardPatience, money: next.money, finance: next.finance });
    if (next.money !== s.money) bus.emit('money:changed', {
      delta: next.money - s.money, reason: 'Tight ship wage saving', balance: next.money, booked: true,
      stamp: { season: s.season, week: s.week },
    });
    if (next.cardWeek!.history.length > s.cardWeek.history.length) {
      bus.emit('ui:notify', { text: `A card pick expired. Up to ${CARD_WEEK.MAX_OWED} can wait.`, kind: 'info' });
    }
  });
  registerLeagueRolloverHook('card-week-season', 26, () => {
    const state = getState();
    const next = expireSeasonDecree(state);
    if (next !== state) setState({ cardWeek: next.cardWeek! });
  });
}
