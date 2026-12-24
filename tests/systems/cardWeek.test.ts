// Match fingerprints in this file were pinned on the 100m field.
import '../helpers/onField100';
import { cardPairingLines } from '../../src/systems/cardPairings';
import { cardSheetBonuses } from '../../src/systems/cardBonuses';
// Card week (#846): pick one card from three before round 1 and after each
// League match. Rules, state and save; the pick screen comes later.
import { gameplayDigest } from '../helpers/gameplayDigest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { preparePack, selectPack } from '../../src/content';
import { advanceUntil } from '../../src/core/advance';
import { runMatch } from '../../src/match/league/match';
import { applyTuning } from '../../src/match/league/tuning';
import { LiveSim } from '../../src/match/league/live';
import * as matchEngine from '../../src/match/league/match';
import { eventOpportunities } from '../../src/systems/eventOpportunities';
import { registerEventsSystem } from '../../src/systems/events';
import { registerEconomySystem, registerFinanceSystem } from '../../src/systems/economy';
import { registerTrainingSystem } from '../../src/systems/training';
import { registerMoraleSystem } from '../../src/systems/morale';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, classicSlots, firstRunSlotSummaries, loadCareer, migrateState, saveIfChanged, setActiveSlot, slotHasLeagueData } from '../../src/core/save';
import { isClassicSave } from '../../src/core/classicSave';
import { isCardWeek, LEGACY_CARD_OFFER_SIZE } from '../../src/core/saveValidation';
import { careerActionClock } from '../../src/core/season';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX, slotKey } from '../../src/core/storageKeys';
import { createNewGame, getState, loadState, newCardWeek, SAVE_VERSION, setState, type GameState, type OfferedCard, type Player, type Position } from '../../src/core/state';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks, withFastForward, weekHeld } from '../../src/core/time';
import { BOARD, SQUAD_CAP, STAT_MAX } from '../../src/config';
import { CAP_BOOST_SAVE_VERSION, CARD_WEEK, CARDS, DECREES, SIGNATURE_TRAIT, TRAINING_CARD_SAVE_VERSION, cardDefById, PLAYER_CARD_MARGIN, PLAYER_CARD_WEIGHT } from '../../src/data/cards';
import { AROUND_SPREAD, overallRating, POSITIONS, shownStats } from '../../src/data/player';
import { effectiveRating, FIT, positionFit } from '../../src/systems/lineup';
import { playerRivalContext, rivalSheet } from '../../src/systems/rivalRound';
import { renewalRefusal } from '../../src/systems/contracts';
import { releasePlayer, releasedState, signingFee, signPlayer } from '../../src/systems/freeagency';
import { PLAY_IDS, PLAYS_BY_ID, playsOfFamily } from '../../src/data/plays';
import { TRAITS, traitLevel } from '../../src/data/traits';
import { leagueEntryReceiptId } from '../../src/data/leagueCareer';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import {
  activeCard, activeCardStaff, cardFloor, cardFloorMan, cardHandView, floorLine, expireSeasonDecree, cardOfferView, cardWeekTick, chooseCard, passCard, passPick, discardCard, playCard, playChosenCard, playPickCard, drawOffer, freePlayCandidates, lastMatchImpact, plantCard,
  playedLeagueMatch, registerCardWeekSystem, rerollCard, rerollCost, rerollPick, startCardWeek, takeCard, traitTargets, type CardFaceView, type CardTake,
} from '../../src/systems/cardWeek';
import { capRoomFor, commitment, publishedCap, renewalAsk, salaryDemand } from '../../src/systems/cap';
import { setupStructuralDivisionCareer } from '../../src/systems/divisionCareer';
import { createOpenCupOffer } from '../../src/systems/openCupEntry';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { changeCampBooking, currentSkillsCamp, departForCamp } from '../../src/systems/playerAssignments';
import { readLiveMatch } from '../../src/systems/liveMatchRecord';
import { registerPlayerMatchSystem, rivalMatchSheet } from '../../src/systems/matchday';
import { ATTACK_COACHES, STAFF, STAFF_APPOINTMENT_PRICES, STAFF_ROLES, attackCoachWage, hireStaff, newStaffMember, releaseStaff, staffWage } from '../../src/systems/staff';
import { classifyReason, weeklyWages } from '../../src/systems/economy';
import type { MatchEvent } from '../../src/sim/events';
import { cardTargetRows } from '../../src/ui/cardWeekPresentation';
import { FinanceLedger, financeSummary, initFinanceLedger, seasonBooks } from '../../src/ui/screens/finance';
import { discoveredFreeAgents } from '../../src/systems/playerCareer';
import { stubLocalStorage } from '../commercial/memStorage';
import { entrySnapshots } from '../data/leagueCareerFixtures';
import { asCurrent, migratedClubLoop, withoutClubLoop } from '../helpers/clubLoop';
import { cardWeekPickFile } from '../qa/saveCases';

afterEach(() => {
  vi.restoreAllMocks(); vi.unstubAllGlobals(); clearHeldWeek(); clearTickHooks(); clearSeasonHooks(); bus.clear(); setCareerNamespace(null); __setStorage(null);
});

/** A prepared card-week League career, before round 1. */
const career = async (seed = 7, cardWeek = true): Promise<GameState> => {
  selectPack('au');
  return prepareLeagueCareer({ clubName: 'Card FC', seed, cardWeek });
};

const taken = (r: CardTake | string): CardTake => {
  if (typeof r === 'string') throw new Error(`refused: ${r}`);
  return r;
};

function changed(r: GameState | string): GameState {
  if (typeof r === 'string') throw new Error(r);
  return r;
}

const planted = (s: GameState, cardId: string): GameState => {
  const r = plantCard(s, cardId);
  if (typeof r === 'string') throw new Error(`not planted: ${r}`);
  return r;
};

/** The card on show at 0, which plantCard put there. */
const first = (s: GameState): OfferedCard => s.cardWeek!.offers[0]!.cards[0]!;

/** Mark the club's fixture in `week` completed, in the instances `pick` chooses. */
const played = (s: GameState, week: number, pick: (format: string) => boolean = () => true): GameState => ({
  ...s,
  week,
  competitions: {
    ...s.competitions!,
    instances: s.competitions!.instances.map((instance) => !pick(instance.definition.format.kind) ? instance : {
      ...instance,
      fixtures: instance.fixtures.map((f) => f.slot !== week || (f.homeId !== s.clubId && f.awayId !== s.clubId) ? f : {
        ...f, status: 'completed' as const,
        result: { homeScore: 10, awayScore: 0, winnerId: f.homeId, decider: 'score' as const },
      }),
    }),
  },
});

/** The first slot with a League fixture for the club. */
const leagueSlot = (s: GameState): number => Math.min(...s.competitions!.instances
  .filter((i) => i.definition.format.kind === 'league')
  .flatMap((i) => i.fixtures.filter((f) => f.homeId === s.clubId || f.awayId === s.clubId).map((f) => f.slot!)));

it('defines the family and type for every deck card and legacy fallback', () => {
  const fallbacks = [
    cardDefById('steal-player:prop:rival:player'),
    cardDefById(`steal-play:${PLAY_IDS[0]}`),
    cardDefById(`staff-play:${PLAY_IDS[0]}`),
  ];
  const families = ['Squad', 'Club', 'Matchday', 'Special'];
  for (const card of [...CARDS, ...DECREES, ...fallbacks]) {
    expect(card).toBeDefined();
    expect(families, card!.id).toContain(card!.family);
    expect(card!.type, card!.id).toMatch(/\S/);
  }
});

describe('a new card-week career', () => {
  it('owes three picks and shows five different known cards, the same for the same seed', async () => {
    const a = await career(7);
    const b = await career(7);
    expect(a.cardWeek).toMatchObject({ owed: 0, starterLeft: 3, grants: 3 });
    const ids = a.cardWeek!.offers[0]!.cards.map((c) => c.cardId);
    expect(ids).toHaveLength(CARD_WEEK.PICKS.starter.show);
    expect(new Set(ids).size).toBe(CARD_WEEK.PICKS.starter.show);
    expect(ids.every((id) => cardDefById(id))).toBe(true);
    expect(b.cardWeek).toEqual(a.cardWeek);
    expect(isCardWeek(a.cardWeek)).toBe(true);
  });

  it('leaves the main seed, the events deck and the rest of the career exactly as a career without it', async () => {
    const a = await career(11, true);
    const b = await career(11, false);
    expect(b.cardWeek).toBeUndefined();
    const { cardWeek: _cw, ...rest } = a;
    expect(rest).toEqual(b);
  });

  it('draws the same offer from the same stream, and only moves the card week stream', async () => {
    const s = await career(19);
    const again = { ...s, cardWeek: { ...s.cardWeek!, offers: [] } };
    const one = drawOffer(again);
    const two = drawOffer(again);
    expect(one).toEqual(two);
    expect(one.offer!.cards).toHaveLength(CARD_WEEK.PICKS.match.show);
    expect(one.rng).not.toBe(s.cardWeek!.rng);
  });

  it('avoids repeating the same five starter cards when another draw is available', async () => {
    const base = await career();
    const first = drawOffer(base, 'starter').offer!;
    const signature = (offer: { cards: OfferedCard[] }) => offer.cards.map(c => c.cardId).sort();
    expect(drawOffer(base, 'starter').offer).toEqual(first);
    const redrawn = drawOffer(base, 'starter', [first]).offer!;
    expect(redrawn.cards).toHaveLength(CARD_WEEK.PICKS.starter.show);
    expect(signature(redrawn)).not.toEqual(signature(first));
    expect(drawOffer(base, 'starter', [first]).offer).toEqual(redrawn);
  });

  it('keeps the identical offer through a save and reload', async () => {
    const s = await career(23);
    const loaded = migrateState(JSON.parse(JSON.stringify(s)));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.state.cardWeek).toEqual(s.cardWeek);
    expect(cardOfferView(loaded.state)).toEqual(cardOfferView(s));
  });

  it('is only a League career option: a Classic career never has one', () => {
    const s = createNewGame('Classic FC', 5, { cardWeek: true });
    expect(s.cardWeek).toBeUndefined();
  });
});

describe('five-card picks', () => {
  async function matchPick(): Promise<GameState> {
    const s = await career();
    const passStarters = s.cardWeek!.offers.reduce(state => changed(passCard(state)), s);
    return cardWeekTick(played(passStarters, leagueSlot(s), format => format === 'league'));
  }

  it('deals five different match cards and closes after a take and a play', async () => {
    const s = planted(await matchPick(), 'cashInjection');
    const [offer] = s.cardWeek!.offers;
    expect(offer!.cards).toHaveLength(5);
    expect(new Set(offer!.cards.map(card => card.cardId)).size).toBe(5);
    const half = changed(takeCard(s, 0, offer!.grant));
    expect(half.cardWeek!.offers[0]).toMatchObject({ grant: offer!.grant, cards: offer!.cards.slice(1) });
    expect(cardOfferView(half, offer!.grant)).toMatchObject({ keepsLeft: 1 });
    expect(half.cardWeek).toMatchObject({ owed: 1, grants: s.cardWeek!.grants });
    const playable = cardOfferView(half, offer!.grant).cards.find(c => !c.refusal)!;
    const done = taken(playPickCard(half, playable.index, playable.targets?.[0]?.playerId, offer!.grant)).state;
    expect(done.cardWeek).toMatchObject({ owed: 0, offers: [], grants: s.cardWeek!.grants });
    expect(done.cardWeek!.hand.map(h => h.cardId)).toEqual(['cashInjection']);
    expect(takeCard(done, 0, offer!.grant)).toBe('That pick is no longer waiting.');
  });

  it('shows five in each starter pick and uses one keep in each', async () => {
    let s = await career();
    const grants = s.cardWeek!.grants;
    while (s.cardWeek!.starterLeft) {
      const offer = s.cardWeek!.offers[0]!;
      expect(offer.cards).toHaveLength(5);
      const face = cardOfferView(s, offer.grant).cards.find(c =>
        !c.takeRefusal && !s.cardWeek!.hand.some(held => held.cardId === c.cardId))!;
      s = changed(takeCard(s, face.index, offer.grant));
      expect(takeCard(s, 0, offer.grant)).toBe('That pick is no longer waiting.');
    }
    expect(s.cardWeek).toMatchObject({ starterLeft: 0, owed: 0, grants, offers: [] });
    expect(s.cardWeek!.hand).toHaveLength(3);
  });

  it('rerolls the remaining slots after a keep without bringing back its card or its keep', async () => {
    const s = planted(await matchPick(), 'cashInjection');
    const [offer] = s.cardWeek!.offers;
    const half = changed(takeCard(s, 0, offer!.grant));
    const rerolled = changed(rerollCard(half, offer!.grant));
    expect(rerollCard(half, offer!.grant)).toEqual(rerolled);
    expect(rerolled.money).toBe(half.money - CARD_WEEK.REROLL_BASE);
    expect(rerolled.cardWeek!.hand).toEqual(half.cardWeek!.hand);
    expect(rerolled.cardWeek!.offers[0]!.cards).toHaveLength(4);
    expect(rerolled.cardWeek!.offers[0]!.cards.every(c => c.cardId !== 'cashInjection')).toBe(true);
    expect(cardOfferView(rerolled, offer!.grant)).toMatchObject({ keepsLeft: 1 });
    const passed = changed(passCard(rerolled, offer!.grant));
    expect(passed.cardWeek).toMatchObject({ owed: 0, offers: [], grants: half.cardWeek!.grants });
    expect(passed.cardWeek!.hand).toEqual(half.cardWeek!.hand);
    expect(passed.cardWeek!.history.slice(-1)[0]).toMatchObject({ action: 'pass' });
  });

  it('refuses a second take with the hand full and allows Play now', async () => {
    let s = await matchPick();
    const offer = s.cardWeek!.offers[0]!;
    const hand = CARDS.filter(c => c.kind === 'trait')
      .slice(0, CARD_WEEK.HAND_CAP - 1)
      .map(c => ({ cardId: c.id, level: 1 as const, offered: { kind: 'trait' as const, cardId: c.id }, gotSeason: s.season, gotWeek: s.week }));
    expect(hand).toHaveLength(CARD_WEEK.HAND_CAP - 1);
    s = planted({ ...s, cardWeek: { ...s.cardWeek!, hand } }, 'cashInjection');
    const half = changed(takeCard(s, 0, offer.grant));
    const face = cardOfferView(half, offer.grant).cards.find(c => !c.refusal && !c.upgrade)!;
    expect(half.cardWeek!.hand).toHaveLength(CARD_WEEK.HAND_CAP);
    expect(takeCard(half, face.index, offer.grant)).toMatch(/hand is full/);
    const done = taken(playPickCard(half, face.index, face.targets?.[0]?.playerId, offer.grant)).state;
    expect(done.cardWeek!.offers).toEqual([]);
    expect(done.cardWeek!.hand).toEqual(half.cardWeek!.hand);
  });
});

describe('each card does what its face says', () => {
  it('a player card brings a better man than the club has there, and signs him for the rest of the season under the cap', async () => {
    const s = await career(29);
    const clubBest = Math.max(...s.squad.map(overallRating));
    for (const def of CARDS.filter((c) => c.kind === 'player')) {
      // The position of the club's best player gets no card (the star-position rule).
      if (def.kind === 'player' && cardFloor(s.squad, def.position) >= clubBest) {
        expect(typeof plantCard(s, def.id)).toBe('string');
        continue;
      }
      const p = planted(s, def.id);
      const card = first(p);
      if (card.kind !== 'player') throw new Error('not a player card');
      const position = card.player.position;
      const best = cardFloor(s.squad, position);
      expect(position).toBe(def.kind === 'player' ? def.position : position);
      const r = taken(playPickCard(p, 0));
      const joined = r.state.squad.find((x) => x.id === r.joined!.id)!;
      expect(overallRating(joined)).toBeGreaterThan(best);
      expect(r.state.money).toBe(p.money - cardOfferView(p).cards[0]!.price);
      expect(r.state.squad).toHaveLength(p.squad.length + (card.replacesId ? 0 : 1));
      expect(joined.id).toMatch(/^career-person:/);
      expect(joined.deal).toMatchObject({ salary: card.salary, endSeason: careerActionClock(r.state).season });
      expect(r.state.cardWeek!.cardPlayers).toEqual([joined.id]);
      expect(commitment(r.state.squad, careerActionClock(r.state).season)).toBeLessThanOrEqual(publishedCap(r.state.capAccount));
      expect(r.state.playerPopulation.nextPlayerOrdinal).toBeGreaterThan(p.playerPopulation.nextPlayerOrdinal);
    }
  });

  it('takes a resolved card into the hand and keeps the next offer and both career streams intact', async () => {
    const s = await career(31);
    const r = changed(takeCard(s, 0));
    const cw = r.cardWeek!;
    expect(cw.starterLeft).toBe(2);
    expect(cw.owed).toBe(0);
    expect(cw.hand).toEqual([{ cardId: first(s).cardId, offered: first(s), level: 1, gotSeason: 1, gotWeek: 1 }]);
    expect(cw.history).toEqual([{ cardId: first(s).cardId, season: 1, week: 1, action: 'take' }]);
    expect(cw.offers).toEqual(s.cardWeek!.offers.slice(1));
    expect(cw.rng).toBe(s.cardWeek!.rng);
    const { cardWeek: _before, ...original } = s;
    const { cardWeek: _after, ...unchanged } = r;
    expect(unchanged).toEqual(original);
    expect(migrateState(JSON.parse(JSON.stringify(r)))).toMatchObject({ ok: true, state: { cardWeek: cw } });
  });

  it('holds five distinct cards and refuses a sixth until there is room', async () => {
    let s = await career(31);
    for (const id of ['analyst', 'assistantCoach', 'lastLine', 'playmaker', 'finisher']) s = changed(takeCard(planted(s, id), 0));
    expect(s.cardWeek!.hand).toHaveLength(CARD_WEEK.HAND_CAP);
    const waiting = planted(s, 'cashInjection');
    expect(takeCard(waiting, 0)).toMatch(/hand is full/i);
    const immediate = taken(playPickCard(waiting, 0));
    expect(immediate.state.cardWeek!.hand).toEqual(waiting.cardWeek!.hand);
    expect(immediate.state.cardWeek!.offers).toHaveLength(0);
    expect(immediate.state.cardWeek!.history.slice(-2).map(h => h.action)).toEqual(['take', 'play']);
    expect(immediate.money).toMatchObject([{ amount: 15_000 }]);
    expect(waiting.cardWeek!.offers).toHaveLength(1);
    expect(waiting.cardWeek!.hand).toHaveLength(5);
    const discarded = changed(discardCard(waiting, 2));
    expect(discarded.cardWeek!.history.slice(-1)[0]).toMatchObject({ cardId: 'lastLine', action: 'discard' });
    expect(discarded.cardWeek!.offers).toEqual(waiting.cardWeek!.offers);
    const afterDiscard = changed(takeCard(discarded, 0));
    expect(afterDiscard.cardWeek!.hand).toHaveLength(5);
    expect(afterDiscard.cardWeek!.offers).toHaveLength(0);
  });

  it('takes a trait without choosing a player and asks for a target at play time', async () => {
    const s = await career(43);
    const r = changed(takeCard(planted(s, 'lastLine'), 0));
    expect(r.squad).toBe(s.squad);
    expect(playCard(r, 0)).toBe('Choose a player for the trait.');
    const target = traitTargets(r, 'lastLine')[0]!;
    const out = taken(playCard(r, 0, target.player.id)).state;
    expect(out.cardWeek!.hand).toEqual([]);
    expect(out.cardWeek!.history.map(h => h.action)).toEqual(['take', 'play']);
    expect(out.cardWeek!.cardTraits).toEqual([{ playerId: target.player.id, trait: 'lastLine', level: target.level }]);
  });

  it('a staff card waives the fee and only upgrades the card hire', async () => {
    const s = await career(37);
    const p = planted(s, 'analyst');
    const r = taken(playPickCard(p, 0));
    const hire = r.state.staff.find((m) => m.role === 'analyst')!;
    expect(hire.name).toBe((first(p) as { name: string }).name);
    expect(hire.wage).toBe(staffWage(s, 'analyst'));
    expect(r.state.money).toBe(p.money);
    expect(r.money).toEqual([]);
    expect(typeof plantCard(r.state, 'analyst')).toBe('object');
    const paid = { ...s, staff: [newStaffMember(s, 'analyst', 'Paid hire')] };
    expect(plantCard(paid, 'analyst')).toBe('That card cannot be offered now.');
  });

  it('a set play card adds a play the club could buy, free, and needs an attack coach to be offered', async () => {
    const s = await career(41);
    expect(freePlayCandidates(s)).toEqual([]);
    expect(plantCard(s, 'setPlay')).toBe('That card cannot be offered now.');
    const coached = { ...s, money: 0, staff: [newStaffMember(s, { attackCoach: 'direct' }, 'Coach')] };
    const p = planted(coached, 'setPlay');
    const card = first(p);
    if (card.kind !== 'setPlay') throw new Error('not a set play');
    expect(freePlayCandidates(coached)).toContain(card.playId);
    const r = taken(playPickCard(p, 0));
    expect(r.state.playbook.owned).toEqual([card.playId]);
    expect(r.state.money).toBe(0);
  });

  it('a trait upgrade stays with the man chosen at Level I and stops at III', async () => {
    const s = await career(43);
    const target = s.squad.find(p => traitLevel(p.traits, 'lastLine') === 0)!;
    let state = s;
    for (const level of [1, 2, 3]) {
      state = planted(state, 'lastLine');
      expect(cardOfferView(state).cards[0]!.level).toBe(level);
      state = taken(playPickCard(state, 0, level === 1 ? target.id : undefined)).state;
      expect(traitLevel(state.squad.find(p => p.id === target.id)!.traits, 'lastLine')).toBe(level);
    }
    expect(traitTargets(state, 'lastLine').some(t => t.player.id === target.id)).toBe(false);
    expect(plantCard(state, 'lastLine')).toBe('That card cannot be offered now.');
  });

  it('a cash card pays into the bank through the books', async () => {
    const s = await career(47);
    loadState(planted(s, 'cashInjection'));
    const before = getState().money;
    const moves: { delta: number; reason: string }[] = [];
    bus.on('money:changed', (m) => { moves.push({ delta: m.delta, reason: m.reason }); });
    expect(playChosenCard('pick', 0)).toEqual({ ok: true, outcome: 'Cash injection: +$15,000.' });
    expect(getState().money).toBe(before + 15_000);
    expect(moves).toEqual([{ delta: 15_000, reason: 'card: Cash injection' }]);
    expect(classifyReason('card: Cash injection')).toBe('events');
    expect(playChosenCard('pick', 5)).toEqual({ ok: false, reason: 'There is no card there.' });
  });

  it('the dilemma brings a stronger man and costs one point of board patience, never the last', async () => {
    const s = { ...(await career(53)), boardPatience: 3 };
    const p = planted(s, 'marqueeGamble');
    const r = taken(playPickCard(p, 0));
    expect(r.state.boardPatience).toBe(2);
    expect(r.state.squad.some((x) => x.id === r.joined!.id)).toBe(true);
    const card = first(p);
    if (card.kind !== 'dilemma') throw new Error('not the dilemma');
    expect(overallRating(r.joined!)).toBeGreaterThan(cardFloor(s.squad, card.player.position));
    const impatient = { ...p, boardPatience: 1 };
    const refusal = "The board can't take another gamble right now.";
    expect(takeCard(impatient, 0)).toBe(refusal);
    expect(playPickCard(impatient, 0)).toBe(refusal);
    expect(playCard({ ...changed(takeCard(p, 0)), boardPatience: 1 }, 0)).toBe(refusal);
    expect(impatient.cardWeek).toBe(p.cardWeek);
    expect(plantCard({ ...s, boardPatience: 1 }, 'marqueeGamble')).toBe('That card cannot be offered now.');
    expect(BOARD.MAX_PATIENCE).toBeGreaterThanOrEqual(3);
  });
});

describe('Card Week combinations', () => {
  const cut = 'cut-out-winger' as const;
  async function pairingSide(keepCompetition = false) {
    const s = await career(37);
    // Without a fixture, the selected nine's IQ is projected before the opponent spread.
    if (!keepCompetition) {
      delete s.competitions;
      s.league.fixtures = [];
    }
    s.money = 1_000_000;
    s.lineup.plays = [cut];
    s.playbook.owned = [cut];
    for (const p of s.squad) {
      p.traits = [];
      p.stats.footyIQ = 70;
    }
    const at = (slot: number) => s.squad.find(p => p.id === s.lineup.starters[slot])!;
    at(5).traits = [{ id: 'playmaker', level: 1 }];
    at(1).traits = [{ id: 'finisher', level: 1 }];
    at(2).position = 'winger';
    at(2).traits = [{ id: 'jets', level: 1 }];
    at(0).traits = [{ id: 'jets', level: 1 }];
    at(7).traits = [{ id: 'offloadKing', level: 1 }];
    return { s, at };
  }

  it('checks all IQ jobs separately on each edge, and reads equipped and owned levels', async () => {
    const { s, at } = await pairingSide();
    at(5).stats.footyIQ = 59;
    at(3).stats.footyIQ = 48;
    at(2).stats.footyIQ = 51;
    const lines = cardPairingLines(s);
    expect(lines.find(l => l.startsWith('Left open edge'))).toContain(`${at(5).name} 3 Footy IQ short, ${at(3).name} 2 Footy IQ short`);
    expect(lines.find(l => l.startsWith('Right open edge'))).toContain(`${at(2).name} 1 Footy IQ short`);
    expect(lines.join(' ')).toContain('Projected IQ before opponent adjustment');
    at(1).traits = [];
    s.cardWeek!.active.push({ kind: 'setPlay', cardId: 'setPlay', playId: cut, level: 3 });
    expect(cardPairingLines(s).join(' ')).toContain('Cut-out III · equipped');
    expect(cardPairingLines(s).find(l => l.startsWith('Right open edge'))).toContain(`${at(5).name} 1 Footy IQ short.`);
    expect(cardPairingLines(s).some(l => l.startsWith('Left open edge'))).toBe(false);
    s.lineup.plays = [];
    expect(cardPairingLines(s).join(' ')).toContain('Cut-out III · owned, equip in Lineup');
    s.playbook.owned = [];
    expect(cardPairingLines(s).join(' ')).toContain('Learn Cut-out');
  });

  it('names the selected prop and Jets fullback, including the locked call and a bench move', async () => {
    const { s, at } = await pairingSide();
    const prop = at(7);
    const fullback = at(0);
    s.facilities = s.facilities.filter(f => f.defId !== 'coachsOffice');
    expect(cardPairingLines(s, fullback)).toEqual([
      expect.stringContaining(`${prop.name} (selected at prop) to ${fullback.name} (selected at fullback)`),
      expect.stringContaining('Offload is locked'),
    ]);
    const reserve = s.lineup.bench[0]!;
    s.lineup.starters[7] = reserve;
    s.lineup.bench[0] = prop.id;
    const benched = cardPairingLines(s, fullback).join(' ');
    expect(benched).toContain(`${prop.name} (on the bench)`);
    expect(benched).toContain('Select the Offload King at prop');
    fullback.traits = [{ id: 'lastLine', level: 3 }];
    expect(cardPairingLines(s, fullback)).toEqual([]);
    delete s.cardWeek;
    expect(cardPairingLines(s)).toEqual([]);
  });

  it('shows the playbook call without an office and gates the separate Offload call', async () => {
    const { s } = await pairingSide();
    s.facilities = s.facilities.filter(f => f.defId !== 'coachsOffice');
    const conditions = 'From a play-the-ball · tackles 2–4 · halfway to their 20 · to the open side';
    expect(cardPairingLines(s)).toEqual(expect.arrayContaining([conditions, expect.stringContaining('Offload is locked')]));
    s.facilities.push({ id: 'office', defId: 'coachsOffice', level: 1, x: 0, y: 0 });
    expect(cardPairingLines(s)).toEqual(expect.arrayContaining([conditions, expect.stringContaining('Call Offload on tackles 1–4')]));
    s.settings.coachCalls = false;
    expect(cardPairingLines(s)).toContain('Coach calls are switched off.');
    expect(cardPairingLines(s).join(' ')).not.toContain('Call Offload on tackles');
  });

  // This canonical start offers the same Common halfback card on both routes.
  it.each([{ signedStar: false, iq: 46.5 }, { signedStar: true, iq: 63.5 }])(
    'draws a signable Common halfback with $iq IQ from the first regular match offer', async ({ signedStar, iq }) => {
      const base = await career(30);
      const quote = previewLeagueEntry(base, base.competitions!.world!.profile.startingDivisionId);
      if (!quote.ok) throw new Error(quote.message);
      const entered = acceptLeagueEntry(base, quote.preview);
      if (!entered.ok) throw new Error(entered.message);
      let state = entered.state;
      if (signedStar) {
        const starter = state.cardWeek!.offers.find(o => o.cards.some(c => c.cardId === 'starHalfback'))!;
        state = taken(playPickCard(state, starter.cards.findIndex(c => c.cardId === 'starHalfback'), undefined, starter.grant)).state;
      }
      state = cardWeekTick(played(state, leagueSlot(state), format => format === 'league'));
      const offer = state.cardWeek!.offers.find(o => o.kind === 'match')!;
      const index = offer.cards.findIndex(c => c.cardId === 'halfbackSigning');
      expect(cardOfferView(state, offer.grant).cards[index]).toMatchObject({ tier: 'common', takeRefusal: null });
      const joined = taken(playPickCard(state, index, undefined, offer.grant)).joined!;
      expect(joined.stats.footyIQ).toBe(iq);
      const target = PLAYS_BY_ID[cut].roles.find(r => r.job === 'caller')!.iq;
      expect(joined.stats.footyIQ >= target).toBe(signedStar);
      expect(traitLevel(joined.traits, 'playmaker')).toBeGreaterThan(0);
    });

  it('retains the quoted Common halfback and his salary across save, reload and signing', async () => {
    const s = await career(182);
    const pick = planted({ ...s, money: 1_000_000 }, 'halfbackSigning');
    const player = first(pick);
    if (player.kind !== 'player') throw new Error('Expected the Common halfback');
    const storage = stubLocalStorage();
    vi.stubGlobal('localStorage', storage);
    __setStorage(storage); __unlockSaves(); setActiveSlot(1);
    loadState(pick);
    expect(saveIfChanged(getState())).toBe(true);
    const loaded = loadCareer(1);
    if (loaded.status !== 'ok') throw new Error('Failed to load saved offer');
    expect(first(loaded.state)).toEqual(player);
    const taken = playPickCard(loaded.state, 0);
    if (typeof taken === 'string') throw new Error(taken);
    expect(taken.joined).toMatchObject({ name: player.player.name, position: 'halfback', deal: { salary: player.salary } });
    expect(traitLevel(taken.joined!.traits, 'playmaker')).toBeGreaterThan(0);
    expect(commitment(taken.state.squad, taken.state.season)).toBeLessThanOrEqual(publishedCap(taken.state.capAccount));
  });

  it.each(['pick', 'hand'] as const)('previews the offered halfback from the %s even with a bench Playmaker', async source => {
    const { s, at } = await pairingSide(true);
    const benchHalf = s.squad.find(p => p.id === s.lineup.bench[0])!;
    benchHalf.position = 'halfback';
    benchHalf.traits = [{ id: 'playmaker', level: 1 }];
    at(5).traits = [];
    for (const p of [benchHalf, at(5)]) {
      p.stats = { speed: 45, strength: 45, kicking: 45, handling: 45, footyIQ: 45, stamina: 45 };
    }
    at(8).stats = { speed: 99, strength: 99, kicking: 99, handling: 99, footyIQ: 99, stamina: 99 };
    const offered = planted(s, 'halfbackSigning');
    const card = first(offered);
    if (card.kind !== 'player') throw new Error('Expected a Common halfback');
    expect(card.player.catalogueId).toBeDefined();
    expect(card.player.name).not.toBe(benchHalf.name);

    const inHand = source === 'hand';
    const ready = inHand ? changed(takeCard(offered, 0)) : offered;
    const index = inHand ? ready.cardWeek!.hand.length - 1 : 0;
    const before = JSON.stringify(ready);
    const face = inHand ? cardHandView(ready)[index]! : cardOfferView(ready).cards[index]!;
    expect(face.pairingLines?.find(line => line.startsWith('Left open edge')))
      .toContain(`${card.player.name} (Playmaker) to ${at(1).name} (Finisher)`);
    expect(face.pairingLines?.join(' ')).not.toContain(benchHalf.name);
    expect(JSON.stringify(ready)).toBe(before);

    const joined = taken(inHand ? playCard(ready, index) : playPickCard(ready, index));
    expect(joined.joined).toMatchObject({ catalogueId: card.player.catalogueId, deal: { salary: card.salary } });
    expect(joined.state.lineup.starters[5]).toBe(joined.joined!.id);
    expect(cardPairingLines(joined.state, joined.joined)).toEqual(face.pairingLines);
  });

  it('projects a real Common signing before purchase and excludes the winger the club must release', async () => {
    const { s, at } = await pairingSide();
    // Leave a signing available at halfback. The offered signature arrives on signing.
    at(8).stats = { speed: 99, strength: 99, kicking: 99, handling: 99, footyIQ: 99, stamina: 99 };
    const offered = planted(s, 'halfbackSigning');
    const card = first(offered);
    if (card.kind !== 'player') throw new Error('Expected a Common halfback');
    card.player.traits = [];
    card.replacesId = at(1).id;
    card.replacesName = at(1).name;
    const before = JSON.stringify(offered);
    const face = cardOfferView(offered).cards[0]!;
    expect(face.tier).toBe('common');
    expect(face.pairingLines?.join(' ')).toContain(at(2).name);
    expect(face.pairingLines?.join(' ')).not.toContain(at(1).name);
    expect(JSON.stringify(offered)).toBe(before);
    expect(cardOfferView({ ...offered, money: 0 }).cards[0]!.pairingLines).toEqual(face.pairingLines);
    const joined = taken(playPickCard(offered, 0));
    expect(joined.joined!.traits).toContainEqual({ id: 'playmaker', level: 1 });
    expect(cardPairingLines(joined.state, joined.joined)).toEqual(face.pairingLines);
    expect(joined.state.squad.some(p => p.id === card.replacesId)).toBe(false);
  });
});

describe('the card floor', () => {
  /** The squad's star moved to `away` position with a big rating, so only fit sets him near `position`. */
  const withStar = (s: GameState, at: Position): GameState => {
    const star = s.squad.find((p) => p.position === at)!;
    const boosted = { ...star, stats: Object.fromEntries(Object.entries(star.stats).map(([k]) => [k, 90])) as unknown as Player['stats'] };
    return { ...s, money: 10_000_000, squad: s.squad.map((p) => (p === star ? boosted : p)) };
  };

  it('reads the best natural player at the position, not a star from elsewhere at his fit', async () => {
    const s = withStar(await career(97), 'halfback');
    const naturals = s.squad.filter((p) => p.position === 'fullback');
    expect(naturals.length).toBeGreaterThan(0);
    const floor = Math.max(...naturals.map(overallRating));
    expect(cardFloor(s.squad, 'fullback')).toBe(floor);
    // The halfback star, at his 0.8 fit there, would read far higher than the club's fullbacks.
    expect(effectiveRating(s.squad.find((p) => overallRating(p) >= 89)!, 'fullback')).toBeGreaterThan(floor + 10);
    for (let seed = 0; seed < 12; seed++) {
      const p = planted({ ...s, cardWeek: { ...s.cardWeek!, rng: 500 + seed } }, 'fullbackSigning');
      const card = first(p);
      if (card.kind !== 'player') throw new Error('not a player card');
      const rating = overallRating(card.player);
      expect(rating).toBeGreaterThan(floor);
      // The margin, then each stat within ±AROUND_SPREAD of it.
      expect(rating).toBeLessThanOrEqual(floor + PLAYER_CARD_MARGIN.common + AROUND_SPREAD);
    }
  });

  it('offers no player card at the position of the club\'s best player', async () => {
    const s = withStar(await career(97), 'halfback');
    // The star is the halfback: a gold halfback built on his rating would land in the 90s.
    expect(typeof plantCard(s, 'starHalfback')).toBe('string');
    expect(typeof plantCard(s, 'fullbackSigning')).not.toBe('string');
  });

  it('falls back to a related position, then to anyone, when nobody plays there', async () => {
    const s = await career(101);
    const noHookers = s.squad.filter((p) => p.position !== 'hooker');
    const related = noHookers.filter((p) => positionFit(p.position, 'hooker') === FIT.related);
    expect(related.length).toBeGreaterThan(0);
    expect(cardFloor(noHookers, 'hooker')).toBe(Math.max(...related.map((p) => effectiveRating(p, 'hooker'))));
    const wingers = s.squad.filter((p) => p.position === 'winger');
    expect(cardFloor(wingers, 'prop')).toBe(Math.max(...wingers.map((p) => effectiveRating(p, 'prop'))));
    expect(cardFloor([], 'prop')).toBe(0);
  });

  it('generates Rare players between Common and Gold at the same position', async () => {
    const state = { ...(await career(103)), money: 10_000_000 };
    const rareGaps: number[] = [];
    for (let seed = 900; seed < 910; seed++) {
      const base = { ...state, cardWeek: { ...state.cardWeek!, rng: seed } };
      const gap = (id: string) => {
        const card = first(planted(base, id));
        if (card.kind !== 'player') throw new Error('not a player card');
        return overallRating(card.player) - cardFloor(base.squad, card.player.position);
      };
      const rareProp = gap('rare-signing:prop');
      const rareHalfback = gap('rare-signing:halfback');
      expect(rareProp).toBeGreaterThan(gap('propSigning'));
      expect(rareHalfback).toBeLessThan(gap('starHalfback'));
      for (const rare of [rareProp, rareHalfback]) {
        expect(rare).toBeGreaterThan(0);
        expect(Math.abs(rare - PLAYER_CARD_MARGIN.rare)).toBeLessThanOrEqual(AROUND_SPREAD);
        rareGaps.push(rare);
      }
      expect(gap('starHalfback')).toBeLessThanOrEqual(PLAYER_CARD_MARGIN.gold + AROUND_SPREAD);
    }
    expect(Math.abs(rareGaps.reduce((sum, gap) => sum + gap, 0) / rareGaps.length - 10)).toBeLessThan(2);
  });

  it('can draw a weight-5 Rare player card at every position', async () => {
    const rares = CARDS.filter(card => card.kind === 'player' && card.tier === 'rare');
    expect(rares.map(card => card.kind === 'player' && card.position)).toEqual(POSITIONS);
    expect(rares.every(card => card.weight === PLAYER_CARD_WEIGHT.rare && card.weight === 5)).toBe(true);
    const drawn = new Set<string>();
    for (const seed of [7, 83, 101, 103]) {
      const state = { ...(await career(seed)), money: 10_000_000 };
      for (const def of rares) {
        const exclude = CARDS.filter(card => card !== def).map(card => card.id);
        const card = drawOffer(state, 'match', [], { exclude }).offer?.cards[0];
        if (card?.kind !== 'player') continue;
        expect(overallRating(card.player)).toBeGreaterThan(cardFloor(state.squad, card.player.position));
        drawn.add(card.cardId);
      }
    }
    expect(drawn).toEqual(new Set(rares.map(card => card.id)));
  });

});

describe('passing a pick', () => {
  it('spends the pick with no card, records the pass and draws the next', async () => {
    const s = await career(83);
    const r = passCard(s);
    if (typeof r === 'string') throw new Error(r);
    const cw = r.cardWeek!;
    expect(cw.starterLeft).toBe(2);
    expect(cw.owed).toBe(0);
    expect(cw.history).toEqual([{ cardId: 'pass', season: 1, week: 1, action: 'pass' }]);
    expect(cw.offers[0]!.cards).toHaveLength(CARD_WEEK.PICKS.starter.show);
    expect(r.squad).toEqual(s.squad);
    expect(r.money).toBe(s.money);
    expect(isCardWeek(cw)).toBe(true);
    const last = passCard({ ...s, cardWeek: { ...s.cardWeek!, starterLeft: 1, offers: s.cardWeek!.offers.slice(0, 1) } });
    if (typeof last === 'string') throw new Error(last);
    expect(last.cardWeek!.offers).toEqual([]);
    expect(passCard(last)).toBe('No pick is waiting.');
  });

  it('frees a pick whose three cards are all refused', async () => {
    const s = await career(89);
    // Every card on show is refused: the set play is owned, everyone already has Last Line III, and the
    // squad is full with nobody the club can afford to release for the prop.
    const prop = planted({ ...s, money: 10_000_000 }, 'propSigning').cardWeek!.offers[0]!.cards[0]!;
    const stuck: GameState = { ...s, money: -1,
      squad: s.squad.map((p) => ({ ...p, traits: [{ id: 'lastLine' as const, level: 3 as const }] })),
      cardWeek: { ...s.cardWeek!, starterLeft: 1, offers: [{ kind: 'starter', season: 1, week: 1, keptCardIds: [], cards: [
        { ...prop, replacesId: s.squad[0]!.id, replacesName: s.squad[0]!.name } as OfferedCard,
        { cardId: 'setPlay', kind: 'setPlay', playId: 'block-play' }, { cardId: 'lastLine', kind: 'trait' },
      ] }] }, playbook: { owned: ['block-play'] } };
    const view = cardOfferView(stuck);
    expect(view.cards).toHaveLength(3);
    expect(view.cards.every((c) => c.refusal !== null)).toBe(true);
    expect([0, 1, 2].every((i) => typeof playPickCard(stuck, i, 'nobody') === 'string')).toBe(true);
    loadState(stuck);
    expect(passPick()).toEqual({ ok: true });
    expect(getState().cardWeek!.owed).toBe(0);
    expect(getState().cardWeek!.offers).toEqual([]);
  });
});

describe('the squad limit and the salary cap', () => {
  /** Pad the squad to SQUAD_CAP with copies of its own men on a nominal wage, so the cap still has room. */
  const fullSquad = (s: GameState): GameState => {
    const extra: Player[] = Array.from({ length: SQUAD_CAP - s.squad.length }, (_, i) => {
      const p = s.squad[i % s.squad.length]!;
      return { ...p, id: `pad-${i}`, deal: { ...p.deal!, salary: 1 } };
    });
    return { ...s, money: 10_000_000, squad: [...s.squad, ...extra] };
  };

  // Seed moved 59 → 60 on 4 Dec 2026: the 10-player start leaves no signable prop for the planted card on seed 59.
  it('a full squad names the man he replaces, the weakest at his position, and releases exactly him', async () => {
    const s = fullSquad(await career(60));
    const p = planted(s, 'propSigning');
    const card = first(p);
    if (card.kind !== 'player') throw new Error('not a player card');
    expect(card.replacesId).toBeDefined();
    const props = s.squad.filter((x) => x.position === 'prop').sort((a, b) => overallRating(a) - overallRating(b) || a.id.localeCompare(b.id));
    expect(card.replacesId).toBe(props[0]!.id);
    expect(cardOfferView(p).cards[0]!.player!.replacesName).toBe(props[0]!.name);
    const r = taken(playPickCard(p, 0));
    expect(r.state.squad).toHaveLength(SQUAD_CAP);
    expect(r.state.squad.some((x) => x.id === card.replacesId)).toBe(false);
    expect(r.state.freeAgents.some((x) => x.id === card.replacesId)).toBe(true);
    expect(r.state.squad.filter((x) => !s.squad.some((y) => y.id === x.id))).toHaveLength(1);
  });

  it('with no cap room the replacement frees enough of it, and the club stays under the cap', async () => {
    const base = await career(61);
    const season = careerActionClock(base).season;
    const cap = publishedCap(base.capAccount);
    // One bench man's pay fills the cap to within $1,000.
    const benchId = base.lineup.bench[0]!;
    const room = cap - commitment(base.squad, season) - 1_000;
    const s: GameState = {
      ...base, money: 10_000_000,
      squad: base.squad.map((x) => x.id === benchId ? { ...x, deal: { ...x.deal!, salary: x.deal!.salary + room } } : x),
    };
    const p = planted(s, 'hookerSigning');
    const card = first(p);
    if (card.kind !== 'player') throw new Error('not a player card');
    expect(capRoomFor(s.squad, s.capAccount, season, card.salary)).toBe(false);
    expect(card.replacesId).toBeDefined();
    const r = taken(playPickCard(p, 0));
    expect(commitment(r.state.squad, season)).toBeLessThanOrEqual(cap);
    expect(r.state.squad.some((x) => x.id === card.replacesId)).toBe(false);
  });

  it('no pick ever takes the club over the squad limit or the cap, over many picks', async () => {
    let s = fullSquad(await career(67));
    const season = careerActionClock(s).season;
    for (let i = 0; i < 30; i++) {
      if (!s.cardWeek!.offers.length) {
        const draw = drawOffer(s);
        s = { ...s, cardWeek: { ...s.cardWeek!, rng: draw.rng, owed: 1, offers: [draw.offer!] } };
      }
      const r = playPickCard(s, i % s.cardWeek!.offers[0]!.cards.length, s.squad[i % s.squad.length]!.id);
      if (typeof r === 'string') { s = changed(passCard(s)); continue; }
      s = r.state;
      expect(s.squad.length).toBeLessThanOrEqual(SQUAD_CAP);
      expect(commitment(s.squad, season)).toBeLessThanOrEqual(publishedCap(s.capAccount));
    }
  });

  it('a card that cannot be made legal is never offered', async () => {
    const base = fullSquad(await career(71));
    // Nobody can be released: the club is in debt, so no payout is affordable.
    const broke = { ...base, money: -1 };
    const draws = Array.from({ length: 25 }, (_, i) => drawOffer({ ...broke, cardWeek: { ...broke.cardWeek!, rng: 1000 + i } }).offer!);
    for (const offer of draws) {
      for (const c of offer.cards) expect(['player', 'dilemma']).not.toContain(c.kind);
      expect(offer.cards.some((c) => c.kind === 'setPlay')).toBe(false);
    }
    // Every role filled: no staff card.
    const staffed = { ...base, staff: [...STAFF_ROLES.map((r) => newStaffMember(base, r, 'X')), newStaffMember(base, { attackCoach: 'width' }, 'Y')] };
    for (let i = 0; i < 25; i++) {
      const offer = drawOffer({ ...staffed, cardWeek: { ...staffed.cardWeek!, rng: 2000 + i } }).offer!;
      expect(offer.cards.some((c) => c.kind === 'staff')).toBe(false);
      expect(new Set(offer.cards.map((c) => c.cardId)).size).toBe(offer.cards.length);
    }
  });
});

describe('picks owed', () => {
  it('adds a distinct match pick while the starter draft waits, and ignores byes, trials and cup fixtures', async () => {
    const s = await career(73);
    const slot = leagueSlot(s);
    const bye = played({
      ...s,
      competitions: { ...s.competitions!, instances: s.competitions!.instances.map(i => ({
        ...i, fixtures: i.fixtures.filter(f => f.slot !== slot || (f.homeId !== s.clubId && f.awayId !== s.clubId)),
      })) },
    }, slot);
    expect(cardWeekTick(bye)).toBe(bye);
    const trial = played(s, 1);
    expect(playedLeagueMatch(trial)).toBe(false);
    expect(cardWeekTick(trial)).toBe(trial);
    const round = played(s, slot);
    expect(playedLeagueMatch(round)).toBe(true);
    const after = cardWeekTick(round);
    expect(after.cardWeek).toMatchObject({ starterLeft: 3, owed: 1, grants: 4 });
    const offers = after.cardWeek!.offers;
    expect(offers.slice(0, 3)).toEqual(s.cardWeek!.offers);
    expect(offers[3]).toMatchObject({ kind: 'match', week: slot });
    expect(offers[3]!.cards).toHaveLength(CARD_WEEK.PICKS.match.show);
    const ids = (cards: OfferedCard[]) => cards.map(c => c.cardId).sort();
    for (const waiting of s.cardWeek!.offers) expect(ids(offers[3]!.cards)).not.toEqual(ids(waiting.cards));
    expect(cardWeekTick(round)).toEqual(after);
    expect(after.rngSeed).toBe(round.rngSeed);
    expect(after.eventDeck).toBe(round.eventDeck);
    expect(after.money).toBe(round.money);
    const cup = played({
      ...s,
      competitions: { ...s.competitions!, instances: s.competitions!.instances.map((i) => i.definition.format.kind === 'league'
        ? { ...i, definition: { ...i.definition, format: { kind: 'knockout' as const } } } : i) },
    }, slot);
    expect(cardWeekTick(cup)).toBe(cup);
    const { cardWeek: _cw, ...plain } = round;
    expect(cardWeekTick(plain as GameState)).toBe(plain);
  });
});

describe('last match impact', () => {
  it('has a line per man who played, his tries, tackles and line breaks from the match events', async () => {
    const s = await career(79);
    const [a, b, c] = s.squad as [Player, Player, Player];
    const events: MatchEvent[] = [
      { kind: 'try', teamId: 'player', player: a.name } as MatchEvent,
      { kind: 'tackle', teamId: 'player', player: a.name } as MatchEvent,
      { kind: 'big-hit', teamId: 'player', player: b.name } as MatchEvent,
      { kind: 'break', teamId: 'player', player: b.name } as MatchEvent,
      { kind: 'try', teamId: 'rival', player: c.name } as MatchEvent,
    ];
    const impact = lastMatchImpact(s.squad, events, { clubId: 'player', roster: [a, b, c] }, { season: 1, week: 5, opponentName: 'Them' });
    expect(impact.rows).toEqual([
      { playerId: a.id, name: a.name, tries: 1, tackles: 1, lineBreaks: 0 },
      { playerId: b.id, name: b.name, tries: 0, tackles: 1, lineBreaks: 1 },
      { playerId: c.id, name: c.name, tries: 0, tackles: 0, lineBreaks: 0 },
    ]);
  });
});

describe('a League week with the card week on', () => {
  /** An accepted League career at week 1 in the store, as the matchday tests build it. */
  const activeLeague = (seed: number): void => {
    // A League interval needs a save slot to land in.
    const bytes = new Map<string, string>();
    const storage = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
    vi.stubGlobal('localStorage', storage); __setStorage(storage); __unlockSaves(); setActiveSlot(1);
    setCareerNamespace(DEV_TEST_PREFIX);
    createNewGame('Week FC', seed);
    const state = setupStructuralDivisionCareer(AU_CAREER_PROFILE, seed);
    const competitions = state.competitions!;
    const { profile, divisions } = competitions.world!;
    const leagueId = profile.startingDivisionId;
    competitions.leagueCareer = {
      version: 1, scheduleSeed: seed, clubId: state.clubId, phase: 'active',
      initialFields: Object.fromEntries(divisions.map((d) => [d.id, [...competitions.instances.find((i) => i.id === d.instanceId)!.entrantIds]])),
      access: [{ leagueId }],
      accepted: {
        season: 1, startInterval: 0, leagueId, ...entrySnapshots(competitions, 1, leagueId),
        receiptId: leagueEntryReceiptId(profile.id, 1, state.clubId, leagueId), allocationPolicy: 'adjacent-vacancy-v1', movements: [],
      },
    };
    setState(createOpenCupOffer({ ...state, competitions }));
    expect(saveIfChanged(getState())).toBe(true);
  };

  it('adds a pick after the League match and records its lines from the match', () => {
    activeLeague(573);
    setState({ cardWeek: startCardWeek(getState(), newCardWeek(573)).cardWeek! });
    expect(saveIfChanged(getState())).toBe(true);
    registerFixturesSystem(); registerPlayerMatchSystem(); registerCardWeekSystem();
    const slot = leagueSlot(getState());
    withFastForward(() => { for (let i = 0; i < 12 && getState().week < slot; i++) advanceWeek(); });
    // The trials before round 1 add no pick.
    expect(getState().cardWeek!.owed).toBe(0);
    const before = new Map(getState().squad.map((p) => [p.id, p.career!]));
    withFastForward(() => advanceWeek());
    const cw = getState().cardWeek!;
    expect(cw).toMatchObject({ starterLeft: 3, owed: 1, grants: 4 });
    expect(cw.lastMatch!.week).toBe(slot);
    expect(cw.lastMatch!.rows.length).toBeGreaterThanOrEqual(9);
    // Each line is what the match added to his career tallies (stats.ts folds the same events).
    for (const row of cw.lastMatch!.rows) {
      const now = getState().squad.find((p) => p.id === row.playerId)!.career!;
      const was = before.get(row.playerId)!;
      expect([row.tries, row.tackles, row.lineBreaks]).toEqual([now.tries - was.tries, now.tackles - was.tackles, now.lineBreaks - was.lineBreaks]);
    }
  }, 30_000);

  it('grants five fresh match picks via advanceWeeks while the starters wait, expiring the two oldest', () => {
    activeLeague(573);
    setState({ cardWeek: startCardWeek(getState(), newCardWeek(573)).cardWeek! });
    registerFixturesSystem(); registerPlayerMatchSystem(); registerCardWeekSystem();
    const grants: number[] = [];
    const draws: number[] = [];
    const notices: string[] = [];
    bus.on('ui:notify', ({ text }) => notices.push(text));
    bus.on('week:advanced', () => {
      const cw = getState().cardWeek!;
      if (cw.grants !== grants[grants.length - 1] && cw.owed > 0) {
        grants.push(cw.grants);
        draws.push(cw.offers[cw.offers.length - 1]!.week);
      }
    });
    for (let i = 0; i < 24 && grants.length < 5; i++) advanceWeeks(1);
    const cw = getState().cardWeek!;
    expect(grants).toEqual([4, 5, 6, 7, 8]);
    expect(cw).toMatchObject({ starterLeft: 3, owed: 3 });
    expect(cw.offers.slice(3).map(o => o.week)).toEqual(draws.slice(2));
    expect(cw.history.map(h => [h.action, h.cardId, h.week])).toEqual([
      ['expire', 'expired', draws[3]], ['expire', 'expired', draws[4]],
    ]);
    expect(notices.filter(text => text === 'A card pick expired. Up to 3 can wait.')).toHaveLength(2);
  }, 30_000);

  it('holds the live pick until match:finished and ignores an echoed result', () => {
    activeLeague(573);
    setState({ cardWeek: startCardWeek(getState(), newCardWeek(573)).cardWeek! });
    registerFixturesSystem(); registerPlayerMatchSystem(); registerCardWeekSystem();
    advanceWeeks(leagueSlot(getState()) - 1);
    let match: Parameters<typeof bus.emit<'match:finished'>>[1] | undefined;
    bus.on('match:started', ({ fixture, home, away, live }) => {
      match = { fixture, result: runMatch(home, away, { seed: live.seed, weather: live.weather, injuryRate: live.injuryRate! }) };
    });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    expect(rerollPick()).toEqual({ ok: false, reason: 'Finish the current week first.' });
    expect(getState().cardWeek!.grants).toBe(3);
    expect(match).toBeDefined();
    bus.emit('match:finished', match!);
    expect(weekHeld()).toBe(false);
    expect(getState().cardWeek).toMatchObject({ starterLeft: 3, owed: 1, grants: 4 });
    bus.emit('match:finished', match!);
    expect(getState().cardWeek!.grants).toBe(4);
  });

  it('previews the actual opponent-adjusted Cut-out caller IQ and leaves the career untouched', () => {
    activeLeague(573);
    const cut = 'cut-out-winger';
    const s = getState();
    const halfId = s.lineup.starters[5];
    const wingId = s.lineup.starters[1];
    setState({ cardWeek: startCardWeek(s, newCardWeek(573)).cardWeek!,
      playbook: { owned: [cut] }, lineup: { ...s.lineup, rotation: 'off', plays: [cut] },
      squad: s.squad.map(p => p.id === halfId ? { ...p, traits: [{ id: 'playmaker', level: 1 }], stats: { ...p.stats, footyIQ: 37 } }
        : p.id === wingId ? { ...p, traits: [{ id: 'finisher', level: 1 }] } : p) });
    registerFixturesSystem(); registerPlayerMatchSystem();
    advanceWeeks(leagueSlot(getState()) - 1);
    const before = JSON.stringify(getState());
    const preview = cardPairingLines(getState());
    expect(JSON.stringify(getState())).toBe(before);
    let started: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
    bus.on('match:started', match => { started = match; });
    advanceWeek();
    const match = started!;
    const side = match.home.clubId === s.clubId ? 'home' : 'away';
    const opponent = side === 'home' ? match.away : match.home;
    const sim = new LiveSim(match.home, match.away, match.live.seed, match.live);
    const caller = sim.playFitOf(side, cut).roles.find(r => r.job === 'caller')!;
    expect(caller.short).toBeGreaterThan(0);
    expect(caller.iq).not.toBeCloseTo(match[side].roster!.find(p => p.id === halfId)!.stats!.footyIQ);
    expect(preview.find(line => line.startsWith('Left open edge'))).toContain(`${caller.name} ${Number(caller.short.toFixed(1))} Footy IQ short`);
    expect(preview).toContain(`Cut-out I · equipped. Projected IQ vs ${opponent.name}.`);
  });

  it('reloads a held Card week from its saved sheets and replays the same match', () => {
    activeLeague(573);
    const state = getState();
    setState({ cardWeek: startCardWeek(state, newCardWeek(573)).cardWeek! });
    registerFixturesSystem(); registerPlayerMatchSystem(); registerCardWeekSystem();
    advanceWeeks(leagueSlot(getState()) - 1);
    const before = getState();
    // Exercise a real bench appearance in the short match, even when few tries are scored.
    setState({ lineup: { ...before.lineup, rotation: 'heavy' },
      cardWeek: { ...before.cardWeek!, weeklyFatigue: Object.fromEntries(before.squad.map((p, i) => [p.id, i === 0 ? 70 : 100])) } });
    expect(saveIfChanged(getState())).toBe(true);
    let started: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
    bus.on('match:started', match => { started = match; });
    advanceWeek();
    const first = started!;
    const ours = first.home.clubId === state.clubId ? first.home : first.away;
    const rivals = first.home.clubId === state.clubId ? first.away : first.home;
    expect(ours.cardWeekPairings).toBe(true);
    expect(rivals.cardWeekPairings).toBeUndefined();
    expect(ours.roster?.length).toBeGreaterThan(0);
    for (const player of ours.roster ?? []) {
      expect(player.startingEnergy).toBeCloseTo(player.id === before.squad[0]!.id ? 0.8 : 0.68);
    }
    const opponent = before.league.clubs.find(club => club.id === rivals.clubId)!;
    expect(JSON.stringify(rivals)).toBe(JSON.stringify(rivalMatchSheet(opponent, playerRivalContext(before, ours.roster ?? []))));
    expect(readLiveMatch()?.sheets).toEqual({ home: first.home, away: first.away });
    const sim = new LiveSim(first.home, first.away, first.live.seed);
    const side = ours === first.home ? 'home' : 'away';
    const meanEnergy = (entries: NonNullable<typeof ours.roster>) =>
      entries.reduce((sum, p) => sum + p.startingEnergy!, 0) / entries.length;
    expect(sim.energyOf(side)).toBeCloseTo(meanEnergy(ours.roster!));
    expect(sim.benchEnergyOf(side)).toBeCloseTo(meanEnergy(ours.bench!));
    expect(sim.energyOf(side === 'home' ? 'away' : 'home')).toBe(1);
    const result = runMatch(first.home, first.away, first.live);

    clearHeldWeek();
    const loaded = loadCareer();
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    loadState({ ...loaded.state, cardWeek: { ...loaded.state.cardWeek!, weeklyFatigue: {} } });
    started = undefined;
    advanceWeek();
    const replay = started as typeof first | undefined;
    expect(replay).toBeDefined();
    expect(replay!.home).toEqual(first.home);
    expect(replay!.away).toEqual(first.away);
    expect(runMatch(replay!.home, replay!.away, replay!.live)).toEqual(result);
    bus.emit('match:finished', { fixture: replay!.fixture, result });
    expect(weekHeld()).toBe(false);
    const fatigue = getState().cardWeek!.weeklyFatigue;
    for (const starter of ours.roster!) expect(fatigue[starter.id!]).toBe(30);
    const bench = ours.bench!;
    const used = bench.filter(p => result.benchPlayed?.includes(p.id!));
    expect(used.length).toBeGreaterThan(0);
    for (const player of bench) expect(fatigue[player.id!] ?? 0).toBe(used.includes(player) ? 15 : 0);
  }, 30_000);

  it.each(['nextManUp', 'width'] as const)('replays saved match sheets with %s and a levelled play', decree => {
    activeLeague(573);
    const s = getState();
    const playId = decree === 'width' ? PLAY_IDS.find(id => PLAYS_BY_ID[id].family === 'width')! : 'block-play';
    setState({
      cardWeek: { ...startCardWeek(s, newCardWeek(573)).cardWeek!,
        decree: { id: decree, season: s.season },
        active: [{ kind: 'setPlay', cardId: 'setPlay', playId, level: 3 },
          { kind: 'decree', cardId: decree, level: 1, season: s.season, week: s.week }] },
      playbook: { owned: [playId] },
      lineup: { ...s.lineup, plays: [playId] },
    });
    registerFixturesSystem(); registerPlayerMatchSystem();
    advanceWeeks(leagueSlot(getState()) - 1);
    // This case needs a reserve to verify the saved boost, even if the trials leave someone unavailable.
    setState({ squad: getState().squad.map(p => ({ ...p, injuredWeeks: 0, suspendedWeeks: 0 })) });
    let recorded: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
    bus.on('match:started', match => { recorded = match; });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    expect(recorded).toBeDefined();
    const { fixture, home, away, live } = recorded!;
    const ours = home.clubId === s.clubId ? home : away;
    expect(ours.plays).toEqual([`${playId}:III`]);
    expect(ours.bench?.length).toBeGreaterThan(0);
    for (const entry of ours.bench!) {
      const player = getState().squad.find(p => p.id === entry.id)!;
      const stat = decree === 'width' ? 'handling' : 'strength';
      expect(entry.stats![stat]).toBe(Math.min(STAT_MAX, player.stats[stat] + 3));
    }
    const settings = { seed: live.seed, weather: live.weather, injuryRate: live.injuryRate!, calls: live.calls ?? [],
      ...(live.aiRival ? { aiRival: live.aiRival } : {}) };
    const result = runMatch(home, away, settings);
    const saved = JSON.parse(JSON.stringify({ home, away, settings }));
    expect(runMatch(saved.home, saved.away, saved.settings)).toEqual(result);
    bus.emit('match:finished', { fixture, result });
    expect(weekHeld()).toBe(false);
  }, 30_000);

  it('keeps granting picks in the finals and saves the queue at season end', async () => {
    // Chasing late (#651, revision 30) put seed 573's season out on a starter's injury; 574 plays through.
    // Flat chat (#1581, revision 40) moves rival flyers' matches and puts 574 out on one too, so it plays with specials off.
    // Revision 46 (quick play-the-ball edge, #1630) puts 574 out on a starter's injury again; 575 plays through.
    onTestFinished(applyTuning({ 'specials.on': 0 }));
    activeLeague(575);
    const s = getState();
    setState({
      cardWeek: startCardWeek(s, newCardWeek(575)).cardWeek!,
      squad: s.squad.map(p => ({
        ...p, injuryRisk: 1, stats: { speed: 90, strength: 90, stamina: 90, handling: 90, kicking: 90, footyIQ: 90 },
        deal: { ...p.deal!, endSeason: 3 },
      })),
    });
    registerFixturesSystem(); registerPlayerMatchSystem(); registerCardWeekSystem();
    const acknowledged = new Set<string>();
    const grantsByWeek = new Map<number, number>();
    bus.on('week:advanced', () => {
      const cw = getState().cardWeek!;
      const offer = cw.offers[cw.offers.length - 1]!;
      if (offer.kind !== 'starter') grantsByWeek.set(offer.week, cw.grants);
      for (const e of eventOpportunities(getState())) acknowledged.add(e.key);
    });
    const end = await advanceUntil({ kind: 'seasonEnd' }, undefined, acknowledged);
    expect(end.stop, end.stop.text).toMatchObject({ kind: 'target' });
    const closed = getState();
    const playedFinals = closed.competitions!.instances.flatMap(instance =>
      instance.definition.format.kind === 'league' ? instance.fixtures.filter(f => f.status === 'completed'
        && (f.homeId === closed.clubId || f.awayId === closed.clubId)
        && instance.definition.stages.some(stage => stage.id === f.stageId && stage.kind === 'knockout')) : []);
    expect(playedFinals.length).toBeGreaterThan(0);
    expect(closed.competitions!.leagueCareer!.phase).toBe('next-season-choice');
    for (const fixture of playedFinals) expect(grantsByWeek.has(fixture.slot!)).toBe(true);
    expect(closed.cardWeek!.grants).toBe(3 + grantsByWeek.size);
    expect(loadCareer().status).toBe('ok');
    const loaded = loadCareer();
    if (loaded.status === 'ok') expect(loaded.state.cardWeek).toEqual(closed.cardWeek);
    expect(closed.cardWeek!.offers.every(o => o.kind !== 'decree')).toBe(true);
    expect(closed.cardWeek!.history).toContainEqual(expect.objectContaining({ cardId: 'decree-pick', action: 'expire' }));
    const used = { ...closed, cardWeek: { ...closed.cardWeek!, strikes: {
      season: closed.season, count: 1, lossRun: 2, log: [{ week: 8, reason: 'margin' as const, margin: 24 }],
    } } };
    const leagueId = used.competitions!.leagueCareer!.accepted!.leagueId;
    const preview = previewLeagueEntry(used, leagueId);
    expect(preview.ok).toBe(true);
    if (!preview.ok) throw new Error(preview.message);
    const next = acceptLeagueEntry(used, { leagueId, previewKey: preview.preview.previewKey });
    expect(next).toMatchObject({ ok: true, state: { season: 2, cardWeek: {
      strikes: { season: 2, count: 0, lossRun: 0, log: [] }, decree: null,
    } } });
  }, 30000);

  it.each([
    // #988: a club loop career no longer draws the fan day or the junior clinics, so seed 577's News, and its matches, moved.
    // #1024: nor the car yard, the food truck or the pizza shorts, so seed 577's News, and its matches, moved again
    // (was 9cc50d9a…). The match dice are untouched: with the three cards left in, the old fingerprint still holds.
    // 4 Dec 2026: the 10-player start changes who plays, so both fingerprints moved (577 was 03268b1d…, 911 was a5383b08…).
    // Revision 28 passes immediately on ordinary scrum exits.
    // Chasing late (#651, revision 30) moved both (577 was c29b97aa…, 911 was f9175d50…), and
    // ball-watching (#1203, revision 32) moved them again (577 was 1fdf7f97…, 911 was f10ec101…).
    // Revision 33's short-kick chase and revised club decisions change both careers' fingerprints.
    // Revision 35 (#1460): a binned player no longer pushes his teammate in match 16
    // of seed 577 (match seed 1895445406, 8–12 to 8–15). Seed 911 is unchanged.
    // Revision 37 (#1262) changes the matches in both careers through projected runs and fullback positioning.
    // Mini missions 6-8 (#1359-#1361) change seed 577's draws (mentor and curfew offers, delayed team talks).
    // Conditioning (#1362) adds the fitness guru to seed 577's decision draws.
    // Revision 41's bigger tank and line-break second wind change the matches in both careers
    // (577 was 93600882…, 911 was 4b6dda15…).
    // Revision 43 changes both again through goal-line defence (577 was 382663b6…, 911 was db611c69…).
    // BIFF (#329) turns the occasional incident on for these careers.
    // Revision 46 (quick play-the-ball edge, #1630) changes both again (577 was c4a79d42…, 911 was 00bc33a0…).
    // Revision 48 (dummy-half cover, #1762) changes both again (577 was 7938edb5…, 911 was 8f8ef823…).
    // Revision 50 (morale on match day) puts morale on his sheet and moves his results (577 was 1d02cd32…, 911 was 459913b0…).
    // Revision 51 (kick-off and drop-out chase) moves the matches in both careers (577 was c4d12b6e…, 911 was 740ee61e…).
    [577, '5603af5bfdc9add224b5af93e5b721a3be0329ec5cafe05edd74bcbe399fa94b'],
    // With #1625's specials off, seed 911's goal-line fingerprint is a16137af… (3bc813f0… was measured with specials on).
    [911, '702a27bfa8ed5fe4b6ee5c46d66b7a0b75400fb38b200e2ff911e81d0fbd7b2a'],
  ])('a career without a card week keeps its training, match fingerprint and cap (seed %i)', (seed, expectedFingerprint) => {
    // The big one and Line him up (#1582, revision 43) move rival kickers' and hookers' matches; with
    // specials off both careers hold their fingerprints, so the pin plays with specials off.
    onTestFinished(applyTuning({ 'specials.on': 0 }));
    let fingerprint = '';
    const run = (hook: boolean): string[] => {
      clearTickHooks(); clearSeasonHooks(); bus.clear();
      activeLeague(seed);
      // Keep the pre-change automatic-spending policy for these match fingerprints.
      setState({ settings: { ...getState().settings, spendPointsMyself: false } });
      registerTrainingSystem(); registerEconomySystem(); registerFinanceSystem();
      registerFixturesSystem(); registerPlayerMatchSystem(); registerEventsSystem(); registerMoraleSystem();
      if (hook) registerCardWeekSystem();
      const weeks: string[] = [];
      const matches: string[] = [];
      const originalMatchShape: string[] = [];
      const original = matchEngine.runMatch;
      const spy = vi.spyOn(matchEngine, 'runMatch').mockImplementation((home, away, options) => {
        const result = original(home, away, options);
        if (home.clubId === 'player' || away.clubId === 'player') {
          matches.push(JSON.stringify({ home, away, options, result }));
          // Check the historical gameplay hash with only the new actor metadata removed.
          if (!hook) {
            const events = result.events.map(({ playerId: _actorId, ...event }) => event);
            originalMatchShape.push(JSON.stringify({ home, away, options, result: { ...result, events } }));
          }
        }
        return result;
      });
      bus.on('week:advanced', () => {
        expect(getState().capAccount.purchasedLevel).toBe(0);
        expect(publishedCap(getState().capAccount)).toBe(350_000);
        weeks.push(JSON.stringify(getState()));
      });
      try { advanceWeeks(getState().competitions!.calendar!.slots.length); }
      finally { spy.mockRestore(); }
      expect(getState().competitions!.leagueCareer!.phase).toBe('next-season-choice');
      expect(weeks).toHaveLength(getState().competitions!.calendar!.slots.length);
      expect(getState().cardWeek).toBeUndefined();
      expect(matches.length).toBeGreaterThan(0);
      if (!hook) fingerprint = gameplayDigest(originalMatchShape);
      const closed = getState();
      if (closed.sacked) return [...weeks, ...matches];
      const leagueId = closed.competitions!.leagueCareer!.accepted!.leagueId;
      const preview = previewLeagueEntry(closed, leagueId);
      if (!preview.ok) throw new Error(preview.message);
      const rolled = acceptLeagueEntry(closed, { leagueId, previewKey: preview.preview.previewKey });
      expect(rolled.ok).toBe(true);
      if (!rolled.ok) throw new Error(rolled.message);
      expect(rolled.state.cardWeek).toBeUndefined();
      return [...weeks, ...matches, JSON.stringify(rolled.state)];
    };
    expect(run(true)).toEqual(run(false));
    expect(fingerprint).toBe(expectedFingerprint);
  }, 60000);
});

describe('card-week save migrations', () => {
  async function beforeBlueprints(seed = 7, home?: GameState['home']): Promise<GameState> {
    const state = await prepareLeagueCareer({ clubName: 'Card FC', seed, pack: home?.country === 'GB' ? 'uk' : 'au' });
    const version = (TRAINING_CARD_SAVE_VERSION - 1) as typeof state.version;
    return startCardWeek({ ...withoutClubLoop(state), version, unlocks: undefined } as GameState, newCardWeek(seed));
  }

  function legacy(s: GameState, owed: number) {
    const cw = s.cardWeek!;
    const current = cw.offers[0]!;
    return {
      ...withoutClubLoop(s), version: 36, cardWeek: {
        rng: cw.rng, owed, offer: { season: current.season, week: current.week, cards: current.cards.slice(0, LEGACY_CARD_OFFER_SIZE) },
        history: cw.history.filter(h => h.action !== 'play').map(({ cardId, season, week }) => ({ cardId, season, week })),
        cardPlayers: cw.cardPlayers, cardTraits: cw.cardTraits.map(({ playerId, trait }) => ({ playerId, trait })),
      },
    };
  }

  it('preserves the v36 resolved starter and fills the other owed pick with the legacy card stream', async () => {
    const s = taken(playPickCard(planted(await beforeBlueprints(37), 'analyst'), 0)).state;
    const raw = legacy(s, 2);
    const bytes = JSON.stringify(raw);
    const result = migrateState(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(JSON.stringify(raw)).toBe(bytes);
    expect(result.state.version).toBe(SAVE_VERSION);
    const cw = result.state.cardWeek!;
    expect(cw).toMatchObject({ starterLeft: 2, owed: 0, grants: 3, hand: [] });
    expect(cw.offers[0]).toEqual({ ...raw.cardWeek.offer, kind: 'starter', grant: 2, keptCardIds: [] });
    expect(cw.offers[1]!.kind).toBe('starter');
    expect(cw.history).toEqual([{ cardId: 'analyst', week: 1, season: 1, action: 'take' }]);
    expect(activeCardStaff(s)).toEqual(s.staff);
    expect(cw.active).toEqual([]);
    expect(result.state.staff).toEqual(s.staff);
    expect(result.state.rngSeed).toBe(s.rngSeed);
    expect(result.state.eventDeck).toEqual(s.eventDeck);
    expect(migrateState(JSON.parse(bytes))).toEqual(result);
  });

  it('keeps a same-season paid replacement without attributing it to the v36 staff card', async () => {
    const s = taken(playPickCard(planted(await beforeBlueprints(37), 'analyst'), 0)).state;
    loadState(s);
    expect(releaseStaff('analyst')).toBe(true);
    const replacement = hireStaff('analyst')!;
    expect(replacement.role).toBe('analyst');
    expect(replacement.hiredSeason).toBe(s.staff[0]!.hiredSeason);
    expect(replacement.name).not.toBe(s.staff[0]!.name);
    expect(getState().money).toBeLessThan(s.money);
    const raw = legacy(getState(), 2);
    expect(raw.cardWeek.history).toEqual([{ cardId: 'analyst', season: 1, week: 1 }]);
    const loaded = migrateState(JSON.parse(JSON.stringify(raw)));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.state.staff).toEqual([replacement]);
    expect(activeCardStaff(loaded.state)).toEqual([]);
    expect(loaded.state.cardWeek!.history[0]).toMatchObject({ cardId: 'analyst', action: 'take' });
  });

  it('identifies older v37 offers without treating the old watermark as proof a match offer was shown', async () => {
    const s = await beforeBlueprints();
    const offers = s.cardWeek!.offers.map(({ grant: _grant, keptCardIds: _kept, ...offer }) => ({ ...offer, cards: offer.cards.slice(0, LEGACY_CARD_OFFER_SIZE) }));
    const match = { ...offers[0]!, kind: 'match', week: leagueSlot(s) };
    const old = { ...withoutClubLoop(s), version: 37, cardWeek: { ...s.cardWeek!, offers: [...offers, match], grants: 4, seenGrant: 4, owed: 1 } };
    const loaded = migrateState(old);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.state.cardWeek!.offers.map(o => o.grant)).toEqual([1, 2, 3, 4]);
    expect(loaded.state.cardWeek!.offers[3]).toEqual({ ...match, grant: 4, keptCardIds: [] });
  });

  it('keeps a full v36 match queue, passed picks and already applied players and traits', async () => {
    const base = await beforeBlueprints(37);
    const target = base.squad[0]!.id;
    const withTrait = taken(playPickCard(planted(base, 'playmaker'), 0, target)).state;
    const withPlayer = taken(playPickCard(planted(withTrait, 'propSigning'), 0)).state;
    const afterPick = changed(passCard(withPlayer));
    const s = planted(afterPick, 'cashInjection');
    const raw = legacy(s, 3);
    const result = migrateState(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const cw = result.state.cardWeek!;
    expect(cw).toMatchObject({ starterLeft: 0, owed: 3, grants: 6, hand: [] });
    expect(cw.offers).toHaveLength(3);
    expect(cw.offers[0]).toEqual({ ...raw.cardWeek.offer, kind: 'match', grant: 4, keptCardIds: [] });
    expect(cw.history.map(h => h.action)).toEqual(['take', 'take', 'pass']);
    expect(cw.cardPlayers).toEqual(s.cardWeek!.cardPlayers);
    expect(cw.cardTraits).toEqual(s.cardWeek!.cardTraits);
    expect(result.state.squad).toEqual(s.squad);
  });

  it('resolves the remaining UK v36 picks identically before and after choosing the UK pack', async () => {
    await preparePack('uk');
    const s = await beforeBlueprints(37, { town: 'London', country: 'GB' });
    expect(s.pack).toBe('uk');
    const raw = legacy(s, 3);
    try {
      selectPack('au');
      const cold = migrateState(raw);
      expect(cold.ok).toBe(true);
      selectPack('uk');
      expect(migrateState(raw)).toEqual(cold);
    } finally {
      selectPack('au');
    }
  });

  it.each([35, 36])('only updates the version for a v%i League save without card week', async version => {
    const state = await career(11, false);
    const raw = { ...withoutClubLoop(state), version };
    expect(migrateState(raw)).toMatchObject({ ok: true, state });
    const result = migrateState(raw);
    // The migration appends the club loop (v53), so compare the rest byte for byte.
    if (result.ok) expect(JSON.stringify(withoutClubLoop(result.state))).toBe(JSON.stringify(withoutClubLoop(state)));
    expect('cardWeek' in raw).toBe(false);
  });

  it('refuses a newer save and invalid v36 card data', async () => {
    const s = await career();
    expect(migrateState({ ...s, version: SAVE_VERSION + 1 })).toMatchObject({ ok: false, reason: 'future' });
    const raw = legacy(s, 3);
    expect(migrateState({ ...raw, cardWeek: { ...raw.cardWeek, owed: 99 } })).toMatchObject({ ok: false });
  });
});

describe('a card-week career after Classic was retired (#819)', () => {
  it('is a League career: never Classic, saved, continued and listed', async () => {
    const s = await career(11);
    expect(s.cardWeek).toBeDefined();
    expect(isClassicSave(s)).toBe(false);
    expect(isClassicSave(JSON.stringify(s))).toBe(false);
    const bytes = new Map<string, string>();
    const storage = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
    vi.stubGlobal('localStorage', storage); __setStorage(storage); __unlockSaves(); setActiveSlot(1);
    loadState(s);
    expect(saveIfChanged(getState())).toBe(true);
    expect(slotHasLeagueData(1)).toBe(true);
    expect(classicSlots()).toEqual([]);
    const loaded = loadCareer(1);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') expect(loaded.state.cardWeek).toEqual(s.cardWeek);
    expect(firstRunSlotSummaries().find((x) => x.slot === 1)?.status).not.toBe('empty');
  });
});

describe('Phase 2 rerolls', () => {
  it('charges $1,500, $3,000 and $4,500 for the shown grant only, then resets each week or season', async () => {
    let s = await career();
    const original = s;
    const grant = s.cardWeek!.offers[1]!.grant!;
    for (const cost of [1500, 3000, 4500]) {
      expect(rerollCost(s)).toBe(cost);
      const next = changed(rerollCard(s, grant));
      expect(rerollCard(s, grant)).toEqual(next);
      expect(next.money).toBe(s.money - cost);
      expect(next.finance[0]!.events).toBe(s.finance[0]!.events - cost);
      expect(next.cardWeek!.offers[0]).toEqual(s.cardWeek!.offers[0]);
      expect(next.cardWeek!.offers[2]).toEqual(s.cardWeek!.offers[2]);
      expect(next.cardWeek!.offers[1]).toMatchObject({ kind: 'starter', grant, season: 1, week: 1 });
      expect(next.cardWeek!.offers[1]!.cards).not.toEqual(s.cardWeek!.offers[1]!.cards);
      expect(next.cardWeek!.grants).toBe(original.cardWeek!.grants);
      expect(next.rngSeed).toBe(original.rngSeed);
      expect(next.eventDeck).toEqual(original.eventDeck);
      s = next;
    }
    expect(s.cardWeek!.history.map(h => h.action)).toEqual(['reroll', 'reroll', 'reroll']);
    expect(rerollCost({ ...s, week: s.week + 1 })).toBe(1500);
    expect(rerollCost({ ...s, season: s.season + 1 })).toBe(1500);
  });

  it('refuses a Decree or an unaffordable reroll without moving the pick or either stream', async () => {
    const s = await career();
    const cardWeek = s.cardWeek!;
    const decree = { ...s, cardWeek: { ...cardWeek, starterLeft: 0, owed: 1,
      offers: [{ ...cardWeek.offers[0]!, kind: 'decree' as const }] } };
    expect(rerollCard(decree)).toBe('Decree picks cannot be rerolled.');
    expect(rerollCard({ ...s, money: 1499 })).toBe('The club cannot afford a reroll.');
    expect(rerollCard(s, 100)).toBe('No pick is waiting.');
    expect(s.money).toBe((await career()).money);
    expect(s.cardWeek).toEqual((await career()).cardWeek);
  });

  it('saves the charged draw and restores it without a new charge or RNG roll', async () => {
    const bytes = new Map<string, string>();
    const storage = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
    __setStorage(storage); __unlockSaves(); setActiveSlot(1);
    loadState(await career());
    registerFinanceSystem();
    const before = getState();
    const moves: string[] = [];
    bus.on('money:changed', ({ reason }) => moves.push(reason));
    expect(rerollPick()).toEqual({ ok: true, outcome: 'Pick rerolled for $1,500.' });
    const after = getState();
    const loaded = loadCareer();
    expect(loaded).toMatchObject({ status: 'ok', state: { cardWeek: after.cardWeek, money: before.money - 1500 } });
    expect(after.finance[0]!.events).toBe(before.finance[0]!.events - 1500);
    loadState(planted(getState(), 'cashInjection'));
    expect(playChosenCard('pick', 0)).toMatchObject({ ok: true, outcome: 'Cash injection: +$15,000.' });
    const paid = loadCareer();
    expect(paid).toMatchObject({ status: 'ok', state: { money: before.money + 13_500 } });
    expect(moves).toEqual(['card: reroll', 'card: Cash injection']);
  });
});

describe('League match offers', () => {
  async function afterWin(): Promise<GameState> {
    const base = { ...(await career(573)), money: 1_000_000 };
    const state = played(base, leagueSlot(base), format => format === 'league');
    const fixture = state.competitions!.instances.flatMap(instance => instance.fixtures).find(f =>
      f.slot === state.week && f.status === 'completed' && (f.homeId === state.clubId || f.awayId === state.clubId))!;
    const home = fixture.homeId === state.clubId;
    fixture.result = { homeScore: home ? 12 : 0, awayScore: home ? 0 : 12, winnerId: state.clubId, decider: 'score' };
    return state;
  }

  it('draws and rerolls only normal cards after League wins across 128 card-stream seeds', async () => {
    const state = await afterWin();
    const strongSquad = state.squad.map(p => ({
      ...p, stats: { speed: STAT_MAX, strength: STAT_MAX, stamina: STAT_MAX, handling: STAT_MAX, kicking: STAT_MAX, footyIQ: STAT_MAX },
    }));
    const normalIds = new Set(CARDS.map(card => card.id));
    const draws = [];
    // A strong squad used to trigger the fallback to a rival set play.
    for (let rng = 0; rng < 128; rng++) {
      const squad = rng % 2 === 0 ? state.squad : strongSquad;
      const before = { ...state, squad, unlocks: undefined, cardWeek: { ...state.cardWeek!, rng } };
      const dealt = cardWeekTick(before);
      expect(cardWeekTick(before)).toEqual(dealt);
      const offer = dealt.cardWeek!.offers.slice(-1)[0]!;
      const rerolled = changed(rerollCard(dealt, offer.grant));
      expect(rerollCard(dealt, offer.grant)).toEqual(rerolled);
      for (const match of [offer, rerolled.cardWeek!.offers.slice(-1)[0]!]) {
        expect(match).toMatchObject({ kind: 'match', week: state.week });
        expect(match.fromClubId).toBeUndefined();
        expect(match.cards).toHaveLength(CARD_WEEK.PICKS.match.show);
        expect(match.cards.every(card => !card.fromClubId && normalIds.has(card.cardId))).toBe(true);
      }
      expect(rerolled.rngSeed).toBe(state.rngSeed);
      expect(rerolled.eventDeck).toEqual(state.eventDeck);
      draws.push([offer.cards, dealt.cardWeek!.rng, rerolled.cardWeek!.offers.slice(-1)[0]!.cards, rerolled.cardWeek!.rng]);
    }
    // Pin the Common/Rare/Gold draw stream, including the Common halfback, all facilities open and no staff supplying cards.
    expect(gameplayDigest(draws)).toMatchInlineSnapshot(`"457dfdc7089ddc693bb57e660d2b49333c58cd19acca45aafc69194d86fe6cb1"`);
  });

  it('keeps rival team sheets identical through a League win offer and reroll', async () => {
    const state = await afterWin();
    const dealt = cardWeekTick(state);
    const rerolled = changed(rerollCard(dealt, dealt.cardWeek!.offers.slice(-1)[0]!.grant));
    const sheets = (s: GameState) => s.league.clubs.filter(club => club.id !== s.clubId).map(club => ({
      vsPlayer: rivalMatchSheet(club, playerRivalContext(s)),
      vsRival: rivalSheet(club),
    }));
    const before = sheets(state);
    expect(before.length).toBeGreaterThan(0);
    // Both kinds of career match now carry the rival's two scrum moves.
    for (const { vsPlayer, vsRival } of before) {
      expect(vsPlayer.scrumPlays).toEqual(['tap-rambo', 'long-ball']);
      expect(vsRival.scrumPlays).toEqual(vsPlayer.scrumPlays);
    }
    expect(gameplayDigest(before)).toMatchInlineSnapshot(`"8552f77055c37e76e21fb74989b85f99ca6f36fd69aa5c6a07cf937ed406d667"`);
    expect(sheets(dealt)).toEqual(before);
    expect(sheets(rerolled)).toEqual(before);
  });
});

describe('Phase 2 card levels', () => {
  it('merges in a full hand, stops offering Level III, and pays the upgraded cash amount only when played', async () => {
    let s = await career(31);
    for (const id of ['cashInjection', 'assistantCoach', 'lastLine', 'playmaker', 'finisher']) s = changed(takeCard(planted(s, id), 0));
    for (const level of [2, 3]) {
      s = changed(takeCard(planted(s, 'cashInjection'), 0));
      expect(s.cardWeek!.hand).toHaveLength(5);
      expect(s.cardWeek!.hand[0]).toMatchObject({ cardId: 'cashInjection', level });
    }
    expect(plantCard(s, 'cashInjection')).toBe('That card cannot be offered now.');
    expect(taken(playCard(s, 0)).money).toMatchObject([{ amount: 30_000 }]);
  });

  it('cash pays $15,000, $22,500 and $30,000 with no payments past III', async () => {
    let s = await career();
    for (const [i, amount] of [15_000, 22_500, 30_000].entries()) {
      const out = taken(playPickCard(planted(s, 'cashInjection'), 0));
      expect(out.money).toMatchObject([{ amount }]);
      expect(activeCard(out.state, 'cashInjection')).toMatchObject({ level: i + 1 });
      s = out.state;
    }
    expect(plantCard(s, 'cashInjection')).toBe('That card cannot be offered now.');
  });

  it('gives a recruit with Playmaker II Playmaker III at card Level II and extra rating at Level III', async () => {
    const base = planted(await career(150), 'hookerSigning');
    const card = first(base);
    if (card.kind !== 'player') throw new Error('Expected a hooker signing');
    card.player.traits = [{ id: 'playmaker', level: 2 }];
    const hired = taken(playPickCard(base, 0));
    const harley = hired.joined!;
    expect(traitLevel(harley.traits, 'playmaker')).toBe(2);
    expect(activeCard(hired.state, 'hookerSigning')).toMatchObject({ level: 1, playerId: harley.id });
    loadState(planted(hired.state, 'hookerSigning'));
    expect(cardOfferView(getState()).cards[0]).toMatchObject({ level: 2, effect: 'Playmaker III.' });
    expect(chooseCard(0).ok).toBe(true);
    expect(playChosenCard('hand', 0)).toMatchObject({ ok: true, outcome: expect.stringContaining('Playmaker III') });
    const upgraded = getState().squad.find(p => p.id === harley.id)!;
    expect(traitLevel(upgraded.traits, 'playmaker')).toBe(3);
    expect(activeCard(getState(), 'hookerSigning')).toMatchObject({ level: 2 });

    loadState(planted(getState(), 'hookerSigning'));
    expect(cardOfferView(getState()).cards[0]).toMatchObject({ level: 3, effect: '+2 recruit rating.' });
    const capped = { ...getState(), squad: getState().squad.map(p => p.id === harley.id
      ? { ...p, stats: { ...p.stats, handling: STAT_MAX, footyIQ: STAT_MAX, stamina: STAT_MAX, strength: STAT_MAX } }
      : p) };
    expect(playPickCard(capped, 0)).toMatch(/already has the maximum signature trait and rating/);
    expect(activeCard(capped, 'hookerSigning')).toMatchObject({ level: 2 });
    expect(plantCard(capped, 'hookerSigning')).toBe('That card cannot be offered now.');
    expect(chooseCard(0).ok).toBe(true);
    expect(playChosenCard('hand', 0)).toMatchObject({ ok: true, outcome: expect.stringContaining('+2 recruit rating') });
    const maxed = getState().squad.find(p => p.id === harley.id)!;
    expect(overallRating(maxed)).toBe(overallRating(upgraded) + 2);
    expect(activeCard(getState(), 'hookerSigning')).toMatchObject({ level: 3 });
    expect(plantCard(getState(), 'hookerSigning')).toBe('That card cannot be offered now.');
  });

  it.each(CARDS.filter(card => card.kind === 'player'))('levels $id’s signature trait on the same player', async ({ id }) => {
    let s = { ...(await career(37)), money: 1_000_000 };
    const def = cardDefById(id);
    if (def?.kind !== 'player') throw new Error('Expected player definition');
    // Keep the best natural player at a different position, so the card can be drawn.
    s = { ...s, squad: s.squad.map(p => p.position !== def.position ? p : {
      ...p, stats: { speed: 35, strength: 35, stamina: 35, handling: 35, kicking: 35, footyIQ: 35 },
    }) };
    const joined = taken(playPickCard(planted(s, id), 0));
    const player = joined.joined!;
    const count = joined.state.squad.length;
    for (const level of [1, 2, 3]) {
      const result = level === 1 ? joined.state : taken(playCard(changed(takeCard(planted(s, id), 0)), 0)).state;
      expect(activeCard(result, id)).toMatchObject({ kind: 'player', playerId: player.id, level });
      expect(result.squad).toHaveLength(count);
      expect(traitLevel(result.squad.find(p => p.id === player.id)!.traits, SIGNATURE_TRAIT[player.position])).toBeGreaterThanOrEqual(level);
      s = result;
    }
    expect(plantCard(s, id)).toBe('That card cannot be offered now.');
  });

  it.each(['propSigning', 'marqueeGamble'])('refuses a waiting %s upgrade after its recruit leaves', async id => {
    const base = { ...await career(37), money: 1_000_000 };
    const hired = taken(playPickCard(planted(base, id), 0));
    const player = hired.joined!;
    const waiting = planted(hired.state, id);
    const stale = first(waiting);
    expect(stale).toMatchObject({ player: { id: player.id, clubHistory: player.clubHistory } });
    const departure = releasedState(waiting, player.id);
    if (!('state' in departure)) throw new Error(departure.message);
    loadState(departure.state);
    const before = getState();
    const reason = `${player.name} is no longer at the club. This upgrade can't be played.`;
    expect(cardOfferView(before).cards[0]).toMatchObject({ takeRefusal: reason, refusal: reason });
    expect(chooseCard(0)).toEqual({ ok: false, reason });
    expect(playChosenCard('pick', 0)).toEqual({ ok: false, reason });
    expect(getState()).toBe(before);

    const fresh = first(planted(before, id));
    expect(fresh).toMatchObject({ cardId: id });
    expect(fresh).not.toMatchObject({ player: { id: player.id } });
    const held = { ...before, cardWeek: { ...before.cardWeek!, hand: [
      { cardId: id, level: 2 as const, offered: stale, gotSeason: before.season, gotWeek: before.week },
    ] } };
    expect(playCard(held, 0)).toBe(reason);
    expect(plantCard(held, id)).toBe('That card cannot be offered now.');
  });

  it.each(CARDS.filter(card => card.kind === 'staff'))('takes 25% and 50% off $id’s original wage', async ({ id }) => {
    const base = await career(37);
    const hired = taken(playPickCard(planted({ ...base, reputation: 100 }, id), 0)).state;
    const member = hired.staff[0]!;
    expect(hired.money).toBe(base.money);
    let s = hired;
    for (const [level, factor] of [[2, 0.75], [3, 0.5]]) {
      s = changed(takeCard(planted(s, id), 0));
      expect(s.staff).toEqual([{ ...member, wage: Math.round(member.wage * factor!) }]);
      expect(activeCard(s, id)).toMatchObject({ level });
      expect(s.money).toBe(base.money);
    }
    expect(plantCard(s, id)).toBe('That card cannot be offered now.');
  });

  it('increases the same dilemma player’s margin by two per level and costs patience each time', async () => {
    let s = { ...(await career(37)), boardPatience: 5 };
    const id = 'marqueeGamble';
    const hired = taken(playPickCard(planted(s, id), 0));
    const player = hired.joined!;
    s = hired.state;
    for (const level of [2, 3]) {
      s = changed(takeCard(planted(s, id), 0));
      expect(s.boardPatience).toBe(5 - level);
      expect(activeCard(s, id)).toMatchObject({ playerId: player.id, level });
      const upgraded = s.squad.find(p => p.id === player.id)!;
      for (const stat of shownStats(player.position)) expect(upgraded.stats[stat]).toBe(player.stats[stat] + 2 * (level - 1));
    }
    expect(plantCard(s, id)).toBe('That card cannot be offered now.');
  });

  it('bakes the selected set play level into the next match sheet', async () => {
    const base = await career();
    const coached = { ...base, staff: [newStaffMember(base, { attackCoach: 'direct' }, 'Coach')] };
    let s = taken(playPickCard(planted(coached, 'setPlay'), 0)).state;
    const id = s.playbook.owned[0]!;
    for (const level of [1, 2, 3]) {
      if (level > 1) s = changed(takeCard(planted(s, 'setPlay'), 0));
      expect(s.playbook.owned).toEqual([id]);
      expect(activeCard(s, 'setPlay')).toMatchObject({ level });
      const fixture = { round: 1, homeId: s.clubId, awayId: 'rival' };
      const selected = { ...s, lineup: { ...s.lineup, plays: [id] } };
      const bonus = cardSheetBonuses(selected, fixture);
      expect(bonus.plays).toEqual([level === 1 ? id : `${id}:${level === 2 ? 'II' : 'III'}`]);
      expect(bonus.playRating).toBe(level - 1);
      expect(cardSheetBonuses(s, fixture).playRating).toBe(0);
    }
    expect(plantCard(s, 'setPlay')).toBe('That card cannot be offered now.');
  });
});

describe('actual v37 save bytes', () => {
  it.each(['starters', 'after-starters'])('migrates the %s save and preserves the resolved queue, hand and applied effects', name => {
    const raw = JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/saves/v37-card-week-${name}.json.gz`, import.meta.url))).toString()) as GameState;
    expect(raw.version).toBe(37);
    const migrated = migrateState(raw as unknown as Record<string, unknown>);
    expect(migrated).toMatchObject({ ok: true, state: { version: SAVE_VERSION } });
    if (!migrated.ok) throw new Error(migrated.message);
    const { version, cardWeek, staff, clubLoop, miniMissions: _track, ...rest } = migrated.state;
    const { version: _oldVersion, cardWeek: original, staff: oldStaff, ...originalRest } = raw;
    expect(clubLoop).toEqual(migratedClubLoop(raw));
    expect(version).toBe(SAVE_VERSION);
    expect(rest).toEqual(originalRest);
    expect(staff).toEqual(name === 'after-starters'
      ? oldStaff.map(member => ({ ...member, cardHireId: 'legacy-card-hire:analyst' })) : oldStaff);
    const { active: oldActive, offers: _oldOffers, ...kept } = original!;
    expect(cardWeek).toMatchObject(kept);
    expect(cardWeek!.active).toEqual(expect.arrayContaining(oldActive.map(card => expect.objectContaining(card.kind === 'staff'
      ? { ...card, member: expect.objectContaining(card.member) } : card))));
    expect(Object.keys(cardWeek!)).toEqual(expect.arrayContaining(Object.keys(original!)));
    expect(cardWeek!.offers).toEqual(original!.offers.map(offer => ({ ...offer, keptCardIds: [] })));
    expect(cardWeek!.history).toEqual(original!.history);
    if (name === 'after-starters') {
      expect(cardWeek!.hand).toMatchObject([{ cardId: 'cashInjection', level: 1 }]);
      expect(cardWeek!.active).toMatchObject([
        { kind: 'staff', cardId: 'analyst', level: 1, member: { cardHireId: 'legacy-card-hire:analyst' } },
        { kind: 'player', cardId: 'propSigning', playerId: original!.cardPlayers[0], level: 1 },
      ]);
    }
    expect(migrateState(JSON.parse(JSON.stringify(migrated.state)))).toEqual(migrated);
  });
});

describe('League strikes and Decree picks', () => {
  function leagueMatch(state: GameState, slot: number, margin: number, format = 'league',
    outcome: 'score' | 'forfeit' | 'tiebreak-win' | 'tiebreak-loss' = 'score'): GameState {
    const instances = state.competitions!.instances;
    const instance = instances.find(i => i.definition.format.kind === format && i.fixtures.some(f => f.homeId === state.clubId || f.awayId === state.clubId))
      ?? instances.find(i => i.definition.format.kind === 'league' && i.fixtures.some(f => f.homeId === state.clubId || f.awayId === state.clubId))!;
    const fixture = instance.fixtures.find(f => f.homeId === state.clubId || f.awayId === state.clubId)!;
    const us = margin > 0 ? 0 : -margin;
    const them = margin > 0 ? margin : 0;
    const home = fixture.homeId === state.clubId;
    const score = { homeScore: home ? us : them, awayScore: home ? them : us };
    const rivalId = home ? fixture.awayId : fixture.homeId;
    const winnerId = margin > 0 || outcome === 'tiebreak-loss' ? rivalId : state.clubId;
    const knockout = instance.definition.stages.find(stage => stage.kind === 'knockout');
    const tiebreak = outcome === 'tiebreak-win' || outcome === 'tiebreak-loss';
    const settled = { ...fixture, id: `result-${slot}`, slot, status: 'completed' as const,
      ...(tiebreak && knockout ? { stageId: knockout.id } : {}),
      result: tiebreak ? { homeScore: 12, awayScore: 12, winnerId, decider: 'higher-seed' as const }
        : margin === 0 ? { ...score, decider: 'draw' as const } : { ...score, winnerId, decider: outcome } };
    const updated = format === instance.definition.format.kind
      ? instances.map(i => i === instance ? { ...i, fixtures: [...i.fixtures, settled] } : i)
      : [...instances, { ...instance, id: `other-${slot}`, definition: {
        ...instance.definition, format: { ...instance.definition.format, kind: format } as typeof instance.definition.format,
      }, fixtures: [settled] }];
    return cardWeekTick({ ...state, week: slot, competitions: { ...state.competitions!, instances: updated } });
  }

  it.each([[23, 0], [24, 1], [30, 1]])('records a %d-point loss as %d strikes', async (margin, count) => {
    const base = { ...await career(), boardPatience: 5 };
    const after = leagueMatch(base, 1, margin);
    expect(after.cardWeek!.strikes.count).toBe(count);
    expect(after.boardPatience).toBe(5 - count);
    expect(after.sacked).toBeUndefined();
    if (count) expect(after.cardWeek!.strikes.log).toEqual([{ week: 1, reason: 'margin', margin }]);
  });

  it('records every third consecutive loss and ignores other competitions', async () => {
    let state = { ...await career(), boardPatience: 5 };
    state = leagueMatch(leagueMatch(state, 1, 1), 2, 1);
    expect(state.cardWeek!.strikes).toMatchObject({ count: 0, lossRun: 2 });
    for (const [slot, format] of [[3, 'knockout'], [4, 'exhibition'], [5, 'camp']] as const) {
      state = leagueMatch(state, slot, 30, format);
      expect(state.cardWeek!.strikes).toMatchObject({ count: 0, lossRun: 2 });
      expect(state.boardPatience).toBe(5);
    }
    state = leagueMatch(state, 6, 1);
    expect(state.cardWeek!.strikes).toMatchObject({ count: 1, lossRun: 0, log: [{ week: 6, reason: 'run' }] });
    expect(state.boardPatience).toBe(4);
    for (const slot of [7, 8, 9]) state = leagueMatch(state, slot, 1);
    expect(state.cardWeek!.strikes).toMatchObject({ count: 2, lossRun: 0 });
    expect(state.boardPatience).toBe(3);
  });

  it('counts a tied semifinal lost on seeding as the third consecutive League loss', async () => {
    let s = { ...await career(44), boardPatience: 5 };
    s = leagueMatch(leagueMatch(s, 20, 1), 21, 1);
    s = leagueMatch(s, 22, 0, 'league', 'tiebreak-loss');
    expect(s.cardWeek!.strikes).toMatchObject({ count: 1, lossRun: 0, log: [{ week: 22, reason: 'run' }] });
    expect(s.boardPatience).toBe(4);
  });

  it.each([
    { label: 'a score win', margin: -1, outcome: 'score' },
    { label: 'a recorded draw', margin: 0, outcome: 'score' },
    { label: 'a tied semifinal won on seeding', margin: 0, outcome: 'tiebreak-win' },
  ] as const)('resets the loss run after $label', async ({ margin, outcome }) => {
    let s = { ...await career(44), boardPatience: 5 };
    s = leagueMatch(leagueMatch(s, 20, 1), 21, 1);
    s = leagueMatch(s, 22, margin, 'league', outcome);
    expect(s.cardWeek!.strikes).toMatchObject({ count: 0, lossRun: 0, log: [] });
    expect(s.boardPatience).toBe(5);
  });

  it('counts a third straight loss by forfeit as one margin strike', async () => {
    let s = { ...await career(44), boardPatience: 5 };
    s = leagueMatch(leagueMatch(s, 1, 1), 2, 1);
    s = leagueMatch(s, 3, 24, 'league', 'forfeit');
    expect(s.cardWeek!.strikes).toMatchObject({ count: 1, lossRun: 0, log: [{ week: 3, reason: 'margin', margin: 24 }] });
    expect(s.boardPatience).toBe(4);
  });

  it.each([[1, true], [2, false]])('counts a heavy third loss once at patience %d', async (patience, absorbed) => {
    let state = { ...await career(), boardPatience: patience };
    state = leagueMatch(leagueMatch(leagueMatch(state, 1, 1), 2, 1), 3, 26);
    expect(state.cardWeek!.strikes).toEqual({ season: 1, count: 1, lossRun: 0,
      log: [{ week: 3, reason: 'margin', margin: 26, ...(absorbed ? { absorbed: true } : {}) }] });
    expect(state.boardPatience).toBe(1);
    expect(state.sacked).toBeUndefined();
    expect(cardWeekTick(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(takeCard(planted({ ...state, boardPatience: 2 }, 'marqueeGamble'), 0)).not.toBeTypeOf('string');
    expect(takeCard({ ...planted({ ...state, boardPatience: 2 }, 'marqueeGamble'), boardPatience: 1 }, 0))
      .toBe("The board can't take another gamble right now.");
  });

  it('grants one deterministic Decree after five played League matches and protects it in the queue', async () => {
    const base = await career();
    const run = () => [1, 2, 3, 7, 8].reduce((s, slot) => leagueMatch(s, slot, 1), base);
    const four = [1, 2, 3, 7].reduce((s, slot) => leagueMatch(s, slot, 1), base);
    expect(four.cardWeek!.offers.some(o => o.kind === 'decree')).toBe(false);
    expect(expireSeasonDecree(four).cardWeek!.history.some(h => h.cardId === 'decree-pick')).toBe(false);
    const fifth = run();
    expect(run().cardWeek).toEqual(fifth.cardWeek);
    const offer = fifth.cardWeek!.offers.slice(-1)[0]!;
    expect(offer).toMatchObject({ kind: 'decree', week: 8 });
    expect(new Set(offer.cards.map(c => c.cardId)).size).toBe(3);
    expect(offer.cards.every(c => c.kind === 'decree')).toBe(true);
    expect(drawOffer(fifth, 'starter').offer?.cards.every(c => c.kind !== 'decree')).toBe(true);
    expect(drawOffer(fifth, 'match').offer?.cards.every(c => c.kind !== 'decree')).toBe(true);
    expect(rerollCard(fifth, offer.grant)).toBe('Decree picks cannot be rerolled.');
    expect(cardWeekTick(JSON.parse(JSON.stringify(fifth)))).toEqual(fifth);
    const sixth = leagueMatch(fifth, 9, 1);
    const later = [10, 11, 12].reduce((s, slot) => leagueMatch(s, slot, 1), sixth);
    expect(later.cardWeek!.offers.filter(o => o.kind === 'decree')).toEqual([offer]);
    expect(later.cardWeek!.owed).toBe(CARD_WEEK.MAX_OWED);
    const expired = expireSeasonDecree(later);
    expect(expired.cardWeek!.history.slice(-1)[0]).toMatchObject({ cardId: 'decree-pick', action: 'expire' });

    const chosen = changed(takeCard(later, 0, offer.grant));
    const id = offer.cards[0]!.cardId;
    expect(chosen.cardWeek!.decree).toEqual({ season: chosen.season, id });
    expect(activeCard(chosen, id)).toMatchObject({ kind: 'decree', level: 1 });
    expect(chosen.cardWeek!.hand).toEqual(later.cardWeek!.hand);
    expect(takeCard(JSON.parse(JSON.stringify(chosen)), 0, offer.grant)).toBe('That pick is no longer waiting.');
    expect(expireSeasonDecree(chosen).cardWeek).toMatchObject({ decree: null });
    expect(activeCard(expireSeasonDecree(chosen), id)).toBeUndefined();

    const passed = changed(passCard(fifth, offer.grant));
    const next = leagueMatch(passed, 9, 1);
    expect(next.cardWeek!.decree).toBeNull();
    expect(next.cardWeek!.offers.some(o => o.kind === 'decree')).toBe(false);
  });

  it.each([4, 5])('counts a forfeit in League match %d toward the fifth-match Decree', async forfeitAt => {
    let s = { ...await career(), boardPatience: 5 };
    for (const slot of [1, 2, 3, 4, 5]) {
      const forfeit = slot === forfeitAt;
      s = leagueMatch(s, slot, forfeit ? 24 : 0, 'league', forfeit ? 'forfeit' : 'score');
      expect(s.cardWeek!.offers.filter(o => o.kind === 'decree').map(o => o.week)).toEqual(slot < 5 ? [] : [5]);
    }
    expect(s.cardWeek!.strikes.log).toEqual([{ week: forfeitAt, reason: 'margin', margin: 24 }]);
    expect(s.boardPatience).toBe(4);
  });

  it('clears one-week buffs at the next League result', async () => {
    const s = await career();
    const buff = { kind: 'buff' as const, cardId: 'future-buff', level: 2 as const, season: 1, week: 1 };
    const base = { ...s, cardWeek: { ...s.cardWeek!, active: [buff] } };
    const cup = leagueMatch(base, 1, 5, 'knockout');
    expect(cup.cardWeek!.active).toEqual([buff]);
    expect(leagueMatch(cup, 2, 1).cardWeek!.active).toEqual([]);
  });

  it('books Tight ship as a single wage saving in club cash and the season books', async () => {
    const base = await career();
    const wage = Math.round(weeklyWages(base) * 0.05);
    const state: GameState = { ...base, cardWeek: { ...base.cardWeek!, decree: { season: base.season, id: 'tightShip' } } };
    const next = cardWeekTick(state);
    expect(next.money - base.money).toBe(wage);
    expect(next.finance[0]!.wages - base.finance[0]!.wages).toBe(wage);
    expect(cardWeekTick(JSON.parse(JSON.stringify(next)))).toEqual(next);
    expect(cardWeekTick(expireSeasonDecree({ ...next, week: next.week + 1 })).money).toBe(next.money);
  });
});

describe('weekly fatigue saves', () => {
  it('loads the v41 fatigue fixture and rejects missing, out-of-range and malformed fatigue', () => {
    const bytes = gunzipSync(readFileSync(new URL('../fixtures/saves/v41-card-week-fatigue.json.gz', import.meta.url))).toString();
    const raw = JSON.parse(bytes) as GameState;
    const storage = new Map([[slotKey(1), bytes]]);
    __setStorage({ getItem: key => storage.get(key) ?? null, setItem: (key, value) => { storage.set(key, value); },
      removeItem: key => { storage.delete(key); } });
    __unlockSaves(); setActiveSlot(1);
    const loaded = loadCareer();
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(asCurrent(raw));
    expect(loaded.state.cardWeek!.weeklyFatigue).toEqual({ [raw.squad[0]!.id]: 50, [raw.squad[1]!.id]: 100 });
    for (const weeklyFatigue of [undefined, null, [], { bad: -1 }, { bad: 101 }, { bad: 50.5 }, { bad: '50' }, { '': 20 }]) {
      expect(migrateState({ ...raw, cardWeek: { ...raw.cardWeek, weeklyFatigue } }).ok).toBe(false);
    }
  });
});

describe('five-card pick saves', () => {
  it(`${cardWeekPickFile} migrates with zero fatigue and reloads after its last keep`, () => {
    const bytes = gunzipSync(readFileSync(new URL(`../fixtures/saves/${cardWeekPickFile}`, import.meta.url))).toString();
    const storage = new Map([[slotKey(1), bytes]]);
    __setStorage({ getItem: key => storage.get(key) ?? null, setItem: (key, value) => { storage.set(key, value); },
      removeItem: key => { storage.delete(key); } });
    __unlockSaves(); setActiveSlot(1);
    const raw = JSON.parse(bytes) as GameState;
    expect(raw.version).toBe(40);
    const loaded = loadCareer();
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual({ ...asCurrent(raw), cardWeek: { ...raw.cardWeek, weeklyFatigue: {} } });
    expect(storage.get(slotKey(1))).toBe(bytes);
    const offer = raw.cardWeek!.offers.slice(-1)[0]!;
    expect(offer).toMatchObject({ kind: 'match', keptCardIds: ['assistantCoach'] });
    expect(offer.cards).toHaveLength(4);
    const [first] = offer.cards;
    expect(cardOfferView(loaded.state, offer.grant)).toMatchObject({ keepsLeft: 1 });

    loadState(loaded.state);
    expect(chooseCard(0, offer.grant)).toMatchObject({ ok: true });
    expect(chooseCard(0, offer.grant)).toEqual({ ok: false, reason: 'That pick is no longer waiting.' });
    const saved = loadCareer();
    if (saved.status !== 'ok') throw new Error(JSON.stringify(saved));
    expect(saved.state.cardWeek).toMatchObject({ grants: raw.cardWeek!.grants, starterLeft: 3, owed: 0 });
    expect(saved.state.cardWeek!.offers).toEqual(raw.cardWeek!.offers.slice(0, -1));
    expect(saved.state.cardWeek!.hand.map(h => h.cardId)).toEqual(['assistantCoach', first!.cardId]);
    loadState(saved.state);
    expect(chooseCard(0, offer.grant)).toEqual({ ok: false, reason: 'That pick is no longer waiting.' });
  });

  it('migrates v39 waiting picks, hand, levels, Decree and strikes without redrawing', () => {
    const raw = JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/saves/v39-card-week-legacy-steals.json.gz', import.meta.url))).toString()) as GameState;
    expect(raw.version).toBe(39);
    const cw = raw.cardWeek!;
    const migrate = (cardWeek: NonNullable<GameState['cardWeek']>) => {
      const result = migrateState({ ...raw, cardWeek });
      if (!result.ok) throw new Error(result.message);
      expect(result.state.cardWeek).toEqual({ ...cardWeek, weeklyFatigue: {}, offers: cardWeek.offers.map(o => ({ ...o, keptCardIds: [] })) });
    };
    migrate(cw);
    const decree = cw.offers.find(o => o.kind === 'decree')!.cards[0]!.cardId;
    const { season } = raw;
    migrate({ ...cw, owed: cw.owed - 1, offers: cw.offers.filter(o => o.kind !== 'decree'),
      active: [...cw.active, { kind: 'decree', cardId: decree, season, week: raw.week, level: 1 }],
      decree: { id: decree, season }, strikes: { season, count: 1, lossRun: 0, log: [{ week: raw.week - 1, reason: 'run' }] },
    });
  });
});

describe('v38 save exports', () => {
  it.each(['card-week-waiting', 'card-week-empty', 'no-card-week'])('migrates %s mid-season', name => {
    const raw = JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/saves/v38-${name}.json.gz`, import.meta.url))).toString()) as GameState;
    expect(raw).toMatchObject({ version: 38, week: 8 });
    const loaded = migrateState(raw);
    expect(loaded).toMatchObject({ ok: true, state: { version: SAVE_VERSION } });
    if (!loaded.ok) return;
    if (!raw.cardWeek) {
      expect(loaded.state).toEqual(asCurrent(raw));
      return;
    }
    expect(loaded.state.cardWeek?.offers).toEqual(raw.cardWeek.offers.map(offer => ({ ...offer, keptCardIds: [] })));
    expect(loaded.state.cardWeek?.history).toEqual(raw.cardWeek.history);
    const [hire] = loaded.state.staff;
    expect(hire).toMatchObject({ cardHireId: 'legacy-card-hire:assistantCoach', wage: raw.staff[0]!.wage });
    expect(activeCardStaff(loaded.state)).toEqual([hire]);
    expect(activeCard(loaded.state, 'assistantCoach')).toMatchObject({ level: 2, member: { cardHireId: hire!.cardHireId } });

    const paid = { ...raw, staff: [{ ...raw.staff[0]!, wage: staffWage(raw, 'assistantCoach') }] };
    const replacement = migrateState(paid);
    expect(replacement.ok && replacement.state.staff).toEqual(paid.staff);
    expect(replacement.ok && activeCardStaff(replacement.state)).toEqual([]);
  });

  it('links and upgrades a Level I staff card from an original v38 save', () => {
    const raw = JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/saves/v38-card-week-level-one-hire.json.gz', import.meta.url))).toString()) as GameState;
    expect(raw.version).toBe(38);
    expect(raw.cardWeek!.active).toMatchObject([{ cardId: 'assistantCoach', level: 1 }]);
    const loaded = migrateState(raw);
    if (!loaded.ok) throw new Error(loaded.message);
    const s = loaded.state;
    const [hire] = s.staff;
    expect(s.version).toBe(SAVE_VERSION);
    expect(hire).toMatchObject({ cardHireId: 'legacy-card-hire:assistantCoach', wage: raw.staff[0]!.wage });
    expect(activeCardStaff(s)).toEqual([hire]);
    expect(activeCard(s, 'assistantCoach')).toMatchObject({ level: 1 });
    const upgraded = changed(takeCard(planted(s, 'assistantCoach'), 0));
    expect(activeCard(upgraded, 'assistantCoach')).toMatchObject({ level: 2 });
    expect(upgraded.staff).toEqual([{ ...hire, wage: Math.round(hire!.wage * 0.75) }]);

    const differentHire = { ...raw, staff: [{ ...raw.staff[0]!, name: 'Another Coach' }] };
    const replaced = migrateState(differentHire);
    if (!replaced.ok) throw new Error(replaced.message);
    expect(activeCardStaff(replaced.state)).toEqual([]);
  });

  it('reloads a Decree offer and its active effect without granting or adopting twice', () => {
    const raw = JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/saves/v38-card-week-empty.json.gz', import.meta.url))).toString());
    const migrated = migrateState(raw);
    if (!migrated.ok) throw new Error(migrated.message);
    const s = migrated.state;
    const cw = s.cardWeek!;
    const draw = drawOffer(s, 'decree');
    const grant = cw.grants + 1;
    const withPick = { ...s, cardWeek: { ...cw, owed: 1, rng: draw.rng, grants: grant,
      offers: [{ ...draw.offer!, grant }] } };
    const waiting = migrateState(JSON.parse(JSON.stringify(withPick)));
    if (!waiting.ok) throw new Error(waiting.message);
    expect(waiting.state.cardWeek).toEqual(withPick.cardWeek);
    const adopted = changed(takeCard(waiting.state, 0, grant));
    const loaded = migrateState(JSON.parse(JSON.stringify(adopted)));
    if (!loaded.ok) throw new Error(loaded.message);
    expect(loaded.state.cardWeek).toEqual(adopted.cardWeek);
    expect(takeCard(loaded.state, 0, grant)).toBe('That pick is no longer waiting.');
  });

  it('keeps a same-name paid hire at full wage when a stale staff card is taken', async () => {
    const card = 'analyst';
    let s = taken(playPickCard(planted(await career(), card), 0)).state;
    s = changed(takeCard(planted(s, card), 0));
    const offered = planted(s, card);
    loadState(offered);
    expect(releaseStaff('analyst')).toBe(true);
    const paid = hireStaff('analyst')!;
    const member = { ...paid, name: s.staff[0]!.name };
    setState({ staff: [member] });
    expect(activeCardStaff(getState())).toEqual([]);
    expect(activeCard(getState(), card)).toBeUndefined();
    const attempted = playPickCard(getState(), 0);
    expect(attempted).toContain('already');
    expect(getState().staff).toEqual([member]);
    expect(member.wage).toBe(staffWage(s, 'analyst'));
  });

  it('announces a levelled signing and advances the recruit tutorial event only on joining', async () => {
    __setStorage(stubLocalStorage());
    let state = planted(await career(37), 'propSigning');
    state = changed(takeCard(state, 0));
    state = changed(takeCard(planted(state, 'propSigning'), 0));
    loadState(state);
    const signed = vi.fn();
    bus.on('player:signed', signed);
    const result = playChosenCard('hand', 0);
    expect(result).toMatchObject({ ok: true, outcome: expect.stringContaining('joins at Level II.') });
    expect(signed).toHaveBeenCalledOnce();
    expect(signed).toHaveBeenCalledWith(getState().squad.slice(-1)[0]);
    loadState(await career(37, false));
    expect(playChosenCard('hand', 0)).toMatchObject({ ok: false });
    expect(signed).toHaveBeenCalledOnce();
  });
});

describe('what a card face shows (#846 play-test)', () => {
  const face = (s: GameState, cardId: string) => {
    const p = planted({ ...s, money: 10_000_000 }, cardId);
    return { state: p, view: cardOfferView(p).cards[0]! };
  };
  const SIGNINGS = { propSigning: 'prop', hookerSigning: 'hooker', centreSigning: 'centre', fullbackSigning: 'fullback' } as const;
  /** The first player card that can be offered to this club (none is offered at its best man's position). */
  const signing = (s: GameState): keyof typeof SIGNINGS =>
    (Object.keys(SIGNINGS) as (keyof typeof SIGNINGS)[]).find((id) => typeof plantCard({ ...s, money: 10_000_000 }, id) !== 'string')!;

  it('keeps the card floor as it was: the best natural player, else a related position, else anyone', async () => {
    const old = (squad: readonly Player[], position: Position): number => {
      const best = (players: readonly Player[], rate: (p: Player) => number): number | null =>
        players.length ? Math.max(...players.map(rate)) : null;
      return best(squad.filter((p) => p.position === position), overallRating)
        ?? best(squad.filter((p) => positionFit(p.position, position) === FIT.related), (p) => effectiveRating(p, position))
        ?? best(squad, (p) => effectiveRating(p, position)) ?? 0;
    };
    for (const seed of [107, 109, 113]) {
      const s = await career(seed);
      for (const position of POSITIONS) {
        const without = s.squad.filter((p) => p.position !== position);
        for (const squad of [s.squad, without, []]) {
          expect(cardFloor(squad, position)).toBe(old(squad, position));
          expect(cardFloorMan(squad, position).natural).toBe(squad.some((p) => p.position === position));
        }
      }
    }
  });

  it('a player card names the club\'s best man there and his gap over him', async () => {
    const s = await career(107);
    const id = signing(s);
    const { view } = face(s, id);
    const best = s.squad.filter((p) => p.position === SIGNINGS[id])
      .sort((a, b) => overallRating(b) - overallRating(a) || a.id.localeCompare(b.id))[0]!;
    expect(view.floor).toEqual({
      line: `Your best ${SIGNINGS[id]} now: ${best.name} ${Math.round(overallRating(best))}`,
      gap: view.player!.rating - Math.round(overallRating(best)),
    });
    expect(view.floor!.gap).toBeGreaterThan(0);
  });

  it('says nobody plays there when the floor came from a fallback, and claims no gap over an unnamed man', async () => {
    const s = await career(107);
    const noProps = s.squad.filter((p) => p.position !== 'prop');
    expect(floorLine(noProps, 'prop', 60)).toEqual({ line: 'Nobody plays there now', gap: null });
    const props = new Set(s.squad.filter((p) => p.position === 'prop').map((p) => p.id));
    const bare = { ...s, squad: noProps, lineup: { ...s.lineup, starters: s.lineup.starters.map((id) => (id && props.has(id) ? null : id)) } };
    expect(face(bare, 'propSigning').view.floor).toEqual({ line: 'Nobody plays there now', gap: null });
  });

  /** Take `id` into the hand `times` times (Level `times` in the hand). */
  const heldAt = (s: GameState, id: string, times: number): GameState => {
    let state = s;
    for (let i = 0; i < times; i++) state = changed(takeCard(face(state, id).state, 0));
    return state;
  };
  /** The face's rating and gap must be the man as he actually joins, against the floor before he does. */
  const expectJoinedGap = (before: GameState, view: CardFaceView, out: CardTake) => {
    const joined = Math.round(overallRating(out.joined!));
    const floor = Math.round(cardFloor(before.squad, out.joined!.position));
    expect(view.player!.rating).toBe(joined);
    expect(view.floor!.gap).toBe(joined - floor);
  };

  for (const kind of ['dilemma', 'player'] as const) {
    it(`a ${kind} card at Level II and III rates its man as he joins, held in the hand and on a pick`, async () => {
      const s = { ...(await career(37)), boardPatience: 5, money: 10_000_000 };
      const id = kind === 'dilemma' ? 'marqueeGamble' : signing(s);
      for (const level of [2, 3] as const) {
        // On a pick while the card is held at the level below.
        const below = heldAt(s, id, level - 1);
        const onPick = face(below, id);
        expect(onPick.view.level).toBe(level);
        expectJoinedGap(onPick.state, onPick.view, taken(playPickCard(onPick.state, 0)));
        // Held in the hand at this level.
        const held = heldAt(s, id, level);
        const at = held.cardWeek!.hand.findIndex((h) => h.cardId === id);
        const inHand = cardHandView(held).find((v) => v.cardId === id)!;
        expect(inHand.level).toBe(level);
        expectJoinedGap(held, inHand, taken(playCard(held, at)));
      }
      if (kind === 'dilemma') {
        // The dilemma's margin step shows: Level III is two steps above Level I.
        const one = face(s, id).view;
        const three = cardHandView(heldAt(s, id, 3)).find((v) => v.cardId === id)!;
        expect(three.floor!.gap! - one.floor!.gap!).toBeGreaterThanOrEqual(2 * CARD_WEEK.DILEMMA_MARGIN_STEP - 1);
      }
    });
  }

  it('an upgrade of a man already here shows no floor: it would set him against himself', async () => {
    const s = await career(107);
    const id = signing(s);
    const joined = taken(playPickCard(face(s, id).state, 0));
    const { view } = face(joined.state, id);
    expect(view).toMatchObject({ upgrade: true, level: 2 });
    expect(view.player!.name).toBe(joined.joined!.name);
    expect(view.floor).toBeUndefined();
  });

  it('the dilemma shows board patience before and after, on every level, since each play costs it', async () => {
    const s = { ...(await career(37)), boardPatience: 5 };
    const first = face(s, 'marqueeGamble');
    expect(first.view.board).toEqual({ from: 5, to: 4, max: BOARD.MAX_PATIENCE, line: `Board patience 5 → 4 of ${BOARD.MAX_PATIENCE}` });
    expect(first.view.floor).toBeDefined();
    const hired = taken(playPickCard(first.state, 0)).state;
    expect(hired.boardPatience).toBe(4);
    const upgrade = face(hired, 'marqueeGamble').view;
    expect(upgrade).toMatchObject({ upgrade: true, level: 2, board: { from: 4, to: 3, line: `Board patience 4 → 3 of ${BOARD.MAX_PATIENCE}` } });
    expect(upgrade.floor).toBeUndefined();
  });

  it('a trait card says what it does and whom it suits; each target has his real step, a Level II card too', async () => {
    const s = await career(113);
    const holder = s.squad[0]!;
    const withOne = { ...s, squad: s.squad.map((p) => (p === holder ? { ...p, traits: [{ id: 'lastLine' as const, level: 1 as const }] } : p)) };
    const one = face(withOne, 'lastLine');
    expect(one.view.trait).toEqual({ blurb: TRAITS.lastLine.blurb, suits: ['fullback', 'winger'] });
    expect(one.view.targets!.find((t) => t.playerId === holder.id)).toMatchObject({ current: 1, level: 2 });
    for (const t of one.view.targets!) {
      expect('suited' in t ? t.suited : undefined).toBe(['fullback', 'winger'].includes(withOne.squad.find((x) => x.id === t.playerId)!.position));
    }
    // Taken into the hand, the next copy is Level II: two levels at once, capped at III.
    const two = face(changed(takeCard(one.state, 0)), 'lastLine').view;
    expect(two.level).toBe(2);
    expect(two.targets!.find((t) => t.playerId === holder.id)).toMatchObject({ current: 1, level: 3 });
    expect(two.targets!.find((t) => t.playerId !== holder.id)).toMatchObject({ current: 0, level: 2 });
    expect(face(s, 'wreckingBall').view.trait!.suits).toEqual([...TRAITS.wreckingBall.fit!]);
  });

  it('a trait already bound to his man still says what the trait does', async () => {
    const s = await career(43);
    const target = s.squad.find((p) => traitLevel(p.traits, 'lastLine') === 0)!;
    const bound = taken(playPickCard(face(s, 'lastLine').state, 0, target.id)).state;
    const view = face(bound, 'lastLine').view;
    expect(view.targets).toBeUndefined();
    expect(view.detail).toBe(target.name);
    expect(view.trait!.blurb).toBe(TRAITS.lastLine.blurb);
  });

  it('a staff card says what the job does, the wage as paid and the fee saved; an attack coach lists his plays', async () => {
    const s = await career(127);
    expect(face(s, 'analyst').view.staff).toEqual({ blurb: STAFF.analyst.blurb, wage: staffWage(s, 'analyst'), feeSaved: STAFF_APPOINTMENT_PRICES.analyst });
    const coach = face(s, 'directAttackCoach').view.staff!;
    expect(coach).toEqual({
      blurb: ATTACK_COACHES.direct.blurb, wage: attackCoachWage(s, 'direct'), feeSaved: STAFF_APPOINTMENT_PRICES.direct,
      plays: playsOfFamily('direct').map((p) => p.name),
    });
    expect(coach.plays!.length).toBeGreaterThan(0);
  });

  it('a staff upgrade shows the cut wage he will be paid and no fee', async () => {
    const s = await career(37);
    const hired = taken(playPickCard(face(s, 'analyst').state, 0)).state;
    const { state, view } = face(hired, 'analyst');
    expect(view).toMatchObject({ upgrade: true, level: 2 });
    expect(view.staff).toEqual({ blurb: STAFF.analyst.blurb, wage: Math.round(staffWage(s, 'analyst') * CARD_WEEK.STAFF_WAGE_FACTOR[2]), feeSaved: 0 });
    const upgraded = changed(takeCard(state, 0));
    expect(upgraded.staff.find((m) => m.role === 'analyst')!.wage).toBe(view.staff!.wage);
  });

  it('a first hire held at Level II still saves the fee, at the cut wage', async () => {
    const s = await career(37);
    const held = changed(takeCard(face(changed(takeCard(face(s, 'analyst').state, 0)), 'analyst').state, 0));
    const view = cardHandView(held)[0]!;
    expect(view.level).toBe(2);
    expect(view.staff).toMatchObject({ wage: Math.round(staffWage(s, 'analyst') * 0.75), feeSaved: STAFF_APPOINTMENT_PRICES.analyst });
    expect(taken(playCard(held, 0)).state.staff.find((m) => m.role === 'analyst')!.wage).toBe(view.staff!.wage);
  });

  it('a set play card says what the play is and the price saved, and nothing saved on an upgrade', async () => {
    const s = await career(131);
    const coached = { ...s, staff: [newStaffMember(s, { attackCoach: 'direct' }, 'Coach')] };
    const { state, view } = face(coached, 'setPlay');
    const card = first(state);
    if (card.kind !== 'setPlay') throw new Error('not a set play');
    const play = PLAYS_BY_ID[card.playId];
    expect(view.play).toEqual({ name: play.name, blurb: play.blurb, priceSaved: play.price });
    expect(view.detail).toBe(play.name);
    const owned = taken(playPickCard(state, 0)).state;
    expect(face(owned, 'setPlay').view.play).toEqual({ name: play.name, blurb: play.blurb, priceSaved: 0 });
  });

  it('a cash card adds nothing', async () => {
    const view = face(await career(137), 'cashInjection').view;
    expect([view.floor, view.board, view.trait, view.staff, view.play]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});


describe('Cap boost', () => {
  const maxReason = 'Your salary cap is already at the maximum level.';

  function storage() {
    const bytes = stubLocalStorage();
    vi.stubGlobal('localStorage', bytes);
    __setStorage(bytes); __unlockSaves(); setActiveSlot(1);
    return bytes;
  }

  it.each([
    ['local', 17_500, '367,500'],
    ['championship', 22_500, '472,500'],
    ['premier', 30_000, '630,000'],
  ] as const)('adds one permanent level free and shows the new %s cap', async (tier, increase, cap) => {
    const base = await career();
    const state = planted({ ...base, capAccount: { ...base.capAccount, tier } }, 'capBoost');
    expect(cardOfferView(state).cards[0]).toMatchObject({
      tier: 'gold', upgrade: false, effect: `Raises your cap to $${cap}`,
    });
    const out = taken(playPickCard(state, 0));
    expect(out.money).toEqual([]);
    expect(out.state).toMatchObject({ money: state.money, finance: state.finance, squad: state.squad });
    expect(out.state.capAccount).toEqual({ ...state.capAccount, purchasedLevel: 1 });
    const published = publishedCap(out.state.capAccount);
    expect(published - publishedCap(state.capAccount)).toBe(increase);
    expect(financeSummary(out.state).cap).toBe(published);
    expect(out.state.cardWeek!.active).toEqual(state.cardWeek!.active);
    expect(out.state.cardWeek!.offers).toEqual(state.cardWeek!.offers.slice(1));
  });

  it('keeps separate copies, stops drawing at level plus hand three, and refuses stale plays at level three', async () => {
    storage();
    const base = await career();
    const state = planted({ ...base, capAccount: { ...base.capAccount, purchasedLevel: 1 } }, 'capBoost');
    const card = first(state);
    const cw = state.cardWeek!;
    const pending = { ...state, cardWeek: { ...cw, offers: cw.offers.map(o => ({
      ...o, cards: [card, ...o.cards.filter(c => c.cardId !== card.cardId)].slice(0, o.cards.length),
    })) } };
    const one = changed(takeCard(pending, 0));
    expect(cardOfferView(one).cards[0]).toMatchObject({ level: 1, upgrade: false });
    const two = changed(takeCard(one, 0));
    expect(two.cardWeek!.hand.map(h => [h.cardId, h.level])).toEqual([['capBoost', 1], ['capBoost', 1]]);
    const pool = (s: GameState) => drawOffer(s, 'match', [], { size: CARDS.length }).offer!.cards;
    expect(pool(one)).toContainEqual(card);
    expect(pool(two)).not.toContainEqual(card);
    expect(takeCard(two, 0)).toBe('Your held Cap boosts already take your salary cap to the maximum level.');

    // This pick was drawn before the held copies filled the remaining levels.
    const fromPick = taken(playPickCard(two, 0)).state;
    expect(fromPick.cardWeek!.hand).toEqual(two.cardWeek!.hand);
    const maxed = taken(playCard(fromPick, 0)).state;
    expect(maxed.capAccount.purchasedLevel).toBe(3);
    expect(pool(maxed)).not.toContainEqual(card);
    expect(pool({ ...maxed, cardWeek: { ...maxed.cardWeek!, hand: [] } })).not.toContainEqual(card);

    // A separate saved pick can also be stale. A refusal consumes neither source.
    const stale = { ...maxed, cardWeek: { ...maxed.cardWeek!, offers: two.cardWeek!.offers, starterLeft: 1 } };
    loadState(stale);
    const grant = stale.cardWeek!.offers[0]!.grant;
    expect(playChosenCard('pick', 0, undefined, grant)).toEqual({ ok: false, reason: maxReason });
    expect(playChosenCard('hand', 0)).toEqual({ ok: false, reason: maxReason });
    expect(getState()).toBe(stale);
    expect(saveIfChanged(stale)).toBe(true);
    const loaded = loadCareer();
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state.capAccount).toEqual(stale.capAccount);
    expect(loaded.state.cardWeek).toEqual(stale.cardWeek);
  });

  it('loads the previous save version without redrawing and gates Cap boost faces and levels', async () => {
    const bytes = storage();
    const seed = 872;
    const state = await career(seed);
    const previousVersion = CAP_BOOST_SAVE_VERSION - 1;
    const previous = startCardWeek({ ...withoutClubLoop(state), version: previousVersion } as GameState, newCardWeek(seed));
    bytes.setItem(slotKey(1), JSON.stringify(previous));
    const loaded = loadCareer();
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(asCurrent(previous));
    const offered = planted(loaded.state, 'capBoost');
    expect(isCardWeek(offered.cardWeek, previousVersion)).toBe(false);
    const held = changed(takeCard(offered, 0));
    expect(isCardWeek(held.cardWeek, previousVersion)).toBe(false);
    expect(isCardWeek(held.cardWeek)).toBe(true);
    const cw = held.cardWeek!;
    expect(isCardWeek({ ...cw, hand: [{ ...cw.hand[0]!, level: 2 }] })).toBe(false);
  });

  it('accepts the same free-agent signing after Cap boost covers the cap-room gap', async () => {
    const base = await career();
    const leagueId = base.competitions!.world!.profile.startingDivisionId;
    const quote = previewLeagueEntry(base, leagueId);
    if (!quote.ok) throw new Error(quote.message);
    const entered = acceptLeagueEntry(base, quote.preview);
    if (!entered.ok) throw new Error(entered.message);
    const state = entered.state;
    const agent = state.freeAgents.find(p => salaryDemand(p) > 1_000)!;
    const [firstPlayer, ...rest] = state.squad;
    const gap = 1_000;
    const salary = firstPlayer!.deal!.salary + publishedCap(state.capAccount)
      - commitment(state.squad, state.season) - salaryDemand(agent) + gap;
    const waiting = planted({ ...state, squad: [{ ...firstPlayer!, deal: { ...firstPlayer!.deal!, salary } }, ...rest] }, 'capBoost');
    loadState(waiting);
    expect(signPlayer(waiting, agent.id)).toMatchObject({ ok: false, reason: 'over-cap' });
    const boosted = taken(playPickCard(waiting, 0)).state;
    loadState(boosted);
    expect(signPlayer(boosted, agent.id)).toEqual({ ok: true });
    expect(getState().squad).toContainEqual(expect.objectContaining({ id: agent.id }));
  });

  it('uses the raised cap when Contracts checks a renewal', async () => {
    const base = await career();
    const [player, teammate, ...rest] = base.squad;
    const season = careerActionClock(base).season;
    const renewal = { ...player!, deal: { ...player!.deal!, endSeason: season } };
    const nextSeason = season + 1;
    const salary = publishedCap(base.capAccount) - renewalAsk(renewal, false).salary
      - commitment(rest, nextSeason) + 1_000;
    const signed = { ...teammate!, deal: { ...teammate!.deal!, salary, endSeason: nextSeason } };
    const waiting = planted({ ...base, squad: [renewal, signed, ...rest] }, 'capBoost');
    expect(renewalRefusal(waiting, renewal)).toMatchObject({ reason: 'over-cap' });
    expect(renewalRefusal(taken(playPickCard(waiting, 0)).state, renewal)).toBeNull();
  });
});

describe('Training cards', () => {
  it.each(['strength', 'speed', 'stamina', 'footyIQ'] as const)('permanently adds 2 %s to the chosen player only', async stat => {
    const base = await career(871);
    const chosen = base.squad.find(p => shownStats(p.position).includes(stat))!;
    const player = { ...chosen, stats: { ...chosen.stats, [stat]: 50 }, ceilings: { ...chosen.ceilings, [stat]: 55 } };
    const state = planted({ ...base, squad: base.squad.map(p => p === chosen ? player : p) }, `training:${stat}`);
    expect(cardOfferView(state).cards[0]).toMatchObject({ family: 'Matchday', type: 'Training', tier: 'common', price: 0 });
    const result = taken(playPickCard(state, 0, player.id));
    expect(result.state.squad).toEqual(state.squad.map(p => p === player ? { ...p, stats: { ...p.stats, [stat]: 52 } } : p));
    expect(result.money).toEqual([]);
    expect(result.state.cardWeek!.active).toEqual(state.cardWeek!.active);
    expect(result.state.cardWeek!.history.slice(-1)[0]).toMatchObject({ action: 'play', cardId: `training:${stat}` });
  });

  it('lists starters first, excludes players at their ceiling and trims gains at both limits', async () => {
    const base = await career(871);
    const starter = base.squad.find(p => p.id === base.lineup.starters[0])!;
    const reserve = base.squad.find(p => !base.lineup.starters.includes(p.id))!;
    const squad = base.squad.map(p => ({
      ...p, name: p === starter ? 'Zac Starter' : p === reserve ? 'Aaron Reserve' : p.name,
      stats: { ...p.stats, footyIQ: p === reserve ? STAT_MAX - 1 : 50 },
      ceilings: { ...p.ceilings, footyIQ: p === reserve ? STAT_MAX : p === starter ? 51 : 50 },
    })).reverse();
    const state = planted({ ...base, squad }, 'training:footyIQ');
    const face = cardOfferView(state).cards[0]!;
    const rows = cardTargetRows(state, face);
    expect(rows.map(r => [r.playerId, r.label])).toEqual([
      [starter.id, 'Footy IQ 50 → 51'], [reserve.id, `Footy IQ ${STAT_MAX - 1} → ${STAT_MAX}`],
    ]);
    expect(taken(playPickCard(state, 0, starter.id)).state.squad.find(p => p.id === starter.id)!.stats.footyIQ).toBe(51);
    expect(taken(playPickCard(state, 0, reserve.id)).state.squad.find(p => p.id === reserve.id)!.stats.footyIQ).toBe(STAT_MAX);
  });

  it('leaves a player who is away off the training target list', () => {
    const migrated = migrateState(JSON.parse(readFileSync(new URL('../fixtures/saves/v33-assignments/v33-au-week-4.json', import.meta.url), 'utf8')));
    if (!migrated.ok) throw new Error(migrated.message);
    const base = startCardWeek(migrated.state, newCardWeek(871));
    const state = planted(base, 'training:footyIQ');
    const playerId = cardOfferView(state).cards[0]!.targets![0]!.playerId;
    const camp = currentSkillsCamp(state)!;
    const booked = changeCampBooking(state, camp.id, camp.revision, { kind: 'book', participantId: playerId, focus: 'balanced' });
    if (!booked.ok) throw new Error(booked.message);
    const away = departForCamp({ ...booked.state, week: camp.rules.departureWeek });
    expect(cardOfferView(away).cards[0]!.targets!.map(t => t.playerId)).not.toContain(playerId);
    expect(playPickCard(away, 0, playerId)).toMatch(/unavailable/);
  });

  it('omits training without room and refuses a stale offer without spending a keep', async () => {
    const base = planted(await career(871), 'training:strength');
    const state = { ...base, squad: base.squad.map(p => ({ ...p, ceilings: { ...p.ceilings, strength: p.stats.strength } })) };
    expect(drawOffer(state, 'match', [], { size: CARDS.length }).offer!.cards).not.toContainEqual(first(state));
    expect(plantCard(state, 'training:strength')).toBe('That card cannot be offered now.');
    loadState(state);
    const reason = 'No available squad player can improve this stat.';
    expect(cardOfferView(state).cards[0]).toMatchObject({ refusal: reason, takeRefusal: reason, targets: [] });
    expect(chooseCard(0)).toEqual({ ok: false, reason });
    expect(playChosenCard('pick', 0, state.squad[0]!.id)).toEqual({ ok: false, reason });
    expect(getState()).toBe(state);
  });

  it('reloads separate held copies and uses one at a time', async () => {
    const bytes = stubLocalStorage();
    __setStorage(bytes); __unlockSaves(); setActiveSlot(1);
    const base = await career(871);
    const chosen = base.squad.find(p => shownStats(p.position).includes('stamina'))!;
    const state = { ...base, squad: base.squad.map(p => p === chosen
      ? { ...p, stats: { ...p.stats, stamina: 50 }, ceilings: { ...p.ceilings, stamina: 55 } } : p) };
    const keep = (s: GameState) => changed(takeCard(planted(s, 'training:stamina'), 0));
    const held = keep(keep(state));
    expect(held.cardWeek!.hand.map(h => [h.cardId, h.level])).toEqual([['training:stamina', 1], ['training:stamina', 1]]);
    expect(saveIfChanged(held)).toBe(true);
    const loaded = loadCareer();
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state.cardWeek!.hand).toEqual(held.cardWeek!.hand);
    const once = taken(playCard(loaded.state, 0, chosen.id)).state;
    expect(once.cardWeek!.hand).toEqual(held.cardWeek!.hand.slice(1));
    const twice = taken(playCard(once, 0, chosen.id)).state;
    expect(twice.squad.find(p => p.id === chosen.id)!.stats.stamina).toBe(54);
    expect(twice.cardWeek!.hand).toEqual([]);
  });

  it('loads the previous version without redrawing or inventing Assistant Coach progress', async () => {
    const bytes = stubLocalStorage();
    __setStorage(bytes); __unlockSaves(); setActiveSlot(1);
    const base = await career(871);
    const previousVersion = (TRAINING_CARD_SAVE_VERSION - 1) as typeof base.version;
    const assistant = newStaffMember(base, 'assistantCoach', 'Assistant');
    const previous = startCardWeek({ ...withoutClubLoop(base), staff: [assistant], version: previousVersion } as GameState, newCardWeek(871));
    bytes.setItem(slotKey(1), JSON.stringify(previous));
    const loaded = loadCareer();
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(asCurrent(previous));
    const offered = planted(loaded.state, 'training:strength');
    expect(isCardWeek(offered.cardWeek, previousVersion)).toBe(false);
    expect(isCardWeek(changed(takeCard(offered, 0)).cardWeek, previousVersion)).toBe(false);
    expect(migrateState({ ...previous, staff: [{ ...assistant, cardSupplyMatches: 1 }] }).ok).toBe(false);
  });
});

describe('player card fees', () => {
  it.each([
    [0, 'Local', [8_000, 16_000, 24_000]],
    [1, 'Championship', [12_000, 24_000, 36_000]],
    [2, 'Premier', [18_000, 36_000, 54_000]],
  ] as const)('shows and charges Common, Rare and Gold fees at rank %s (%s)', async (rank, _league, fees) => {
    const base = await career(103);
    const comps = base.competitions!;
    const world = comps.world!;
    const clubDivision = comps.instances.find(i => i.definition.format.kind === 'league' && i.entrantIds.includes(base.clubId))!;
    const state: GameState = { ...base, money: 200_000, capAccount: { ...base.capAccount, tier: 'premier' },
      competitions: { ...comps, world: { ...world, divisions: world.divisions.map(d => d.instanceId === clubDivision.id ? { ...d, rank } : d) } },
      facilities: [...base.facilities, { id: 'scoutOffice', defId: 'scoutOffice', level: 3, x: 0, y: 0 }],
      settings: { ...base.settings, difficulty: 'hard' },
    };
    for (const [i, id] of ['propSigning', 'rare-signing:prop', 'starHalfback'].entries()) {
      const offer = planted(state, id);
      const card = first(offer);
      expect(card).not.toHaveProperty('replacesId');
      expect(cardOfferView(offer).cards[0]!.price).toBe(fees[i]);
      expect(taken(playPickCard(offer, 0)).state.money).toBe(state.money - fees[i]!);
    }
  });

  it('takes a card while short of cash and refuses plays with the exact shortfall and identical saved bytes', async () => {
    const bytes = stubLocalStorage();
    vi.stubGlobal('localStorage', bytes);
    __setStorage(bytes); __unlockSaves(); setActiveSlot(1);
    loadState({ ...planted(await career(37), 'propSigning'), money: 6_700 });
    const unchangedBy = (source: 'pick' | 'hand') => {
      const before = getState();
      saveIfChanged(before);
      const saved = bytes.getItem(slotKey(1));
      expect(saved).toBeTruthy();
      expect(playChosenCard(source, 0)).toEqual({ ok: false, reason: 'Need $1,300 more' });
      expect(getState()).toBe(before);
      expect(bytes.getItem(slotKey(1))).toBe(saved);
    };
    expect(cardOfferView(getState()).cards[0]).toMatchObject({ takeRefusal: null, refusal: 'Need $1,300 more' });
    unchangedBy('pick');
    expect(chooseCard(0).ok).toBe(true);
    const loaded = loadCareer(1);
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') throw new Error('Expected a saved hand');
    loadState(loaded.state);
    expect(cardHandView(getState())[0]).toMatchObject({ price: 8_000, refusal: 'Need $1,300 more' });
    unchangedBy('hand');
    setState({ money: 8_000 });
    expect(cardHandView(getState())[0]!.refusal).toBeNull();
    expect(playChosenCard('hand', 0).ok).toBe(true);
    expect(getState().money).toBe(0);
  });

  it('shows one total for the signing and release, charges that total, and balances the books', async () => {
    __setStorage(stubLocalStorage());
    const base = planted(await career(37), 'propSigning');
    const target = base.squad[0]!;
    const card = first(base);
    if (card.kind !== 'player') throw new Error('Expected a player card');
    Object.assign(card, { replacesId: target.id, replacesName: target.name });
    const release = releasedState(base, target.id);
    if (!('state' in release)) throw new Error(release.message);
    const payout = release.terms.payout;
    expect(payout).toBeGreaterThan(0);
    const total = 8_000 + payout;
    expect(cardOfferView(base).cards[0]).toMatchObject({ price: total, player: { replacesName: target.name } });
    expect(cardOfferView(base).cards[0]!.player!.releaseCost).toBeUndefined();
    expect(playPickCard({ ...base, money: total - 1 }, 0)).toBe('Need $1 more');
    loadState(base);
    const cash = vi.fn();
    const ledger = new FinanceLedger();
    initFinanceLedger(ledger);
    bus.on('money:changed', cash);
    expect(playChosenCard('pick', 0).ok).toBe(true);
    const after = getState();
    expect(after.money).toBe(base.money - total);
    expect(cash).toHaveBeenCalledWith(expect.objectContaining({ delta: -8_000, reason: 'card: Prop off the market', booked: true }));
    const beforeBooks = seasonBooks(base, base.season)!;
    const books = seasonBooks(after, base.season)!;
    expect(books.rows.find(r => r.line === 'transfers')!.amount - beforeBooks.rows.find(r => r.line === 'transfers')!.amount).toBe(-8_000);
    expect(books.rows.find(r => r.line === 'contracts')!.amount - beforeBooks.rows.find(r => r.line === 'contracts')!.amount).toBe(-payout);
    expect(ledger.rows()[0]).toMatchObject({ otherLines: { transfers: -8_000, contracts: -payout }, net: -total });
    expect(books.net - beforeBooks.net).toBe(-total);
    expect(books.closing - books.net).toBe(beforeBooks.closing - beforeBooks.net);
  });

  it('keeps a card player out of Recruit until he has signed and been released', async () => {
    const offer = planted(await career(37), 'propSigning');
    const card = first(offer);
    if (card.kind !== 'player') throw new Error('Expected a player card');
    const held = changed(takeCard(offer, 0));
    const played = taken(playCard(held, 0));
    const ids = [card.player.id, played.joined!.id];
    for (const state of [offer, held, played.state]) {
      expect(discoveredFreeAgents(state).some(p => ids.includes(p.id))).toBe(false);
      expect(state.freeAgents.some(p => ids.includes(p.id))).toBe(false);
    }
    loadState(played.state);
    expect(releasePlayer(getState(), played.joined!.id).ok).toBe(true);
    expect(discoveredFreeAgents(getState()).map(p => p.id)).toContain(played.joined!.id);
  });

  it('keeps the main free-agent fee and Scout Office discount for the same rating', async () => {
    const state = planted(await career(37), 'propSigning');
    const card = first(state);
    if (card.kind !== 'player') throw new Error('Expected a player card');
    const agent = { ...card.player, junior: false };
    const withScout: GameState = { ...state, freeAgents: [agent],
      facilities: [...state.facilities, { id: 'scoutOffice', defId: 'scoutOffice', level: 2, x: 0, y: 0 }] };
    const mainFee = Math.round(salaryDemand(agent) * 0.8);
    expect(signingFee(state, agent)).toBe(salaryDemand(agent));
    expect(signingFee(withScout, agent)).toBe(mainFee);
    expect(cardOfferView(withScout).cards[0]!.price).toBe(8_000);
    loadState(withScout);
    expect(signPlayer(getState(), agent.id).ok).toBe(true);
    expect(getState().money).toBe(withScout.money - mainFee);
  });

  it('refuses a card player over the cap and states the wage gap', async () => {
    const state = planted(await career(37), 'propSigning');
    const card = first(state);
    if (card.kind !== 'player') throw new Error('Expected a player card');
    const season = careerActionClock(state).season;
    const room = publishedCap(state.capAccount) - commitment(state.squad, season);
    card.salary = room + 1_200;
    loadState(state);
    const before = getState();
    expect(playChosenCard('pick', 0)).toEqual({ ok: false,
      reason: expect.stringContaining('Need $1,200 more cap room.') });
    expect(getState()).toBe(before);
  });
});

describe('rare signing titles', () => {
  const labels: Record<Position, string> = {
    fullback: 'Fullback', winger: 'Winger', centre: 'Centre', 'five-eighth': 'Five-Eighth',
    halfback: 'Halfback', hooker: 'Hooker', prop: 'Prop', 'second-row': 'Second-Row', lock: 'Lock',
  };

  it.each(POSITIONS)('gives %s a plain title and books both titles under transfers', position => {
    const id = `rare-signing:${position}`;
    const card = cardDefById(id)!;
    expect(card).toMatchObject({ id, kind: 'player', tier: 'rare', position, title: `${labels[position]} off the market` });

    const ledger = new FinanceLedger();
    ledger.record({ season: 1, week: 5, reason: `card: Signing: ${position}`, delta: -1_000 });
    ledger.record({ season: 1, week: 5, reason: `card: ${card.title}`, delta: -2_000 });
    const [row] = ledger.rows();
    expect(row!.otherLines).toEqual({ transfers: -3_000 });
    expect(row!.net).toBe(-3_000);
  });
});
