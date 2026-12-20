import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SQUAD_CAP } from '../../src/config';
import { OPENING_CATALOGUE, validatePlayerCatalogue } from '../../src/content/career/playerCatalogue';
import { openingLibrary, reconcileRogueliteLibrary } from '../../src/core/rogueliteProfile';
import { __setStorage, __unlockSaves, exportSave, importSave, setActiveSlot } from '../../src/core/save';
import { getState, loadState, type GameState, type OfferedCard, type Player } from '../../src/core/state';
import { CARD_PLAYER_FEE_MULTIPLE, CARDS, SIGNATURE_TRAIT } from '../../src/data/cards';
import { FINANCE_TIERS } from '../../src/data/financeRules';
import { overallRating } from '../../src/data/player';
import { deckCards, deckVersion } from '../../src/data/rogueliteDeck';
import { SPECIALISTS_EDGES, SPECIALISTS_MIDDLE, SPECIALISTS_ONE, type SpecialistCardDef } from '../../src/data/rogueliteSpecialists';
import { TRAITS, traitLevel } from '../../src/data/traits';
import { sideSheet } from '../../src/match/balance/measure';
import { carrierEdge, contestOdds, OPEN } from '../../src/match/league/contest';
import { LiveSim } from '../../src/match/league/live';
import { drainRate } from '../../src/match/league/fatigue';
import { tankSeconds } from '../../src/match/league/gas';
import { FIVE_EIGHTH, FULLBACK, KICKER, PROP } from '../../src/match/league/roles';
import { bootMult, contestTraits, interceptTraits, speedMult, stepTraits } from '../../src/match/league/traits';
import { cardPairingLines } from '../../src/systems/cardPairings';
import { salaryDemand } from '../../src/systems/cap';
import {
  cardFloor, cardFloorMan, cardHandView, cardOfferView, drawOffer, drawRogueliteOpening, openingCardAction,
  openingCardView, plantCard, playCard, playChosenCard, playPickCard, takeCard,
} from '../../src/systems/cardWeek';
import { classifyReason } from '../../src/systems/economy';
import { releasedState } from '../../src/systems/freeagency';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { effectiveRating, LINEUP_SLOTS, placeAt, resolveLineup, statsAt } from '../../src/systems/lineup';
import { validatePlayerPopulation } from '../../src/systems/playerCareer';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';
import { applyPlayerSale, quotePlayerSale } from '../../src/systems/playerTransfers';
import { buyRefusal, ownedPlays, togglePlay } from '../../src/systems/playbook';
import { newStaffMember } from '../../src/systems/staff';
import { trainWeek, traitMult } from '../../src/systems/training';
import { applyMatchWeeklyFatigue, weeklyFatigueOf } from '../../src/systems/weeklyFatigue';
import { stubLocalStorage } from '../commercial/memStorage';

const all = [...SPECIALISTS_ONE, ...SPECIALISTS_EDGES, ...SPECIALISTS_MIDDLE];
const [winger, wreckingBall, general, wonderkid, utility] = SPECIALISTS_ONE;
const [sweeper, support, corner, hawk, boot, feet] = SPECIALISTS_EDGES;
const [link, gatekeeper, impact, apprentice, sniper, picker, wide] = SPECIALISTS_MIDDLE;
const starts: GameState[] = [];

function value<T>(result: T | string): T {
  if (typeof result === 'string') throw new Error(result);
  return result;
}

function recruit(card: OfferedCard) {
  if (card.kind !== 'player') throw new Error('Expected a recruit');
  return card;
}

function reload(state: GameState): GameState {
  const saved = importSave(exportSave(state));
  if (!saved.ok) throw new Error(saved.message);
  return saved.state;
}

beforeAll(async () => {
  // The star in each ordinary Local squad keeps his own position out of the draw.
  for (const seed of [7, 30, 60, 574]) {
    const state = await prepareLeagueCareer({ clubName: 'The Specialists', roguelite: true, seed });
    state.roguelite!.opening = { ...state.roguelite!.opening, confirmed: true, remaining: [] };
    starts.push(state);
  }
});

afterEach(() => { __setStorage(null); vi.unstubAllGlobals(); });

function club(def: SpecialistCardDef): GameState {
  const state = starts.find(state => cardFloor(state.squad, def.position) < overallRating(def.profile));
  if (!state) throw new Error(`No eligible club for ${def.title}`);
  return state;
}

const sheet = (state: GameState) => playerMatchSheet(state, resolveLineup(state.lineup, state.squad), new Set());
const offered = (def: SpecialistCardDef, state = club(def)) => value(plantCard(state, def.id));
const signed = (def: SpecialistCardDef, state = club(def)) => value(playPickCard(offered(def, state), 0));

describe('fixed Roguelite recruits', () => {
  it('uses distinct canonical people and card IDs in the intended sources only', () => {
    expect(validatePlayerCatalogue([...OPENING_CATALOGUE, ...all.map(def => def.profile)])).toEqual([]);
    const ids = all.map(def => def.id);
    expect(new Set(ids).size).toBe(all.length);
    const deck = deckVersion(starts[0]!);
    for (const source of ['founding', 'library', 'match'] as const) {
      expect(deckCards(deck, source).map(def => def.id)).toEqual(expect.arrayContaining(ids));
    }
    for (const pool of [CARDS, deckCards(deck, 'decree'), deckCards(0, 'founding')]) {
      expect(pool.some(def => ids.includes(def.id))).toBe(false);
    }
  });

  it('finds every specialist in real eight-card packs, library picks and five-card match offers', () => {
    const wanted = all.map(def => def.id);
    const found = new Set<string>();
    const brought = new Set<string>();
    const weekly = new Set<string>();
    for (let stream = 1; stream <= 400 && [found, brought, weekly].some(seen => seen.size < all.length); stream++) {
      const state = starts[stream % starts.length]!;
      if (found.size < all.length || brought.size < all.length) {
        const opening = drawRogueliteOpening(state, stream, wanted);
        expect(opening.pack).toHaveLength(8);
        for (const card of opening.pack) if (wanted.includes(card.cardId)) found.add(card.cardId);
        for (const card of opening.library) {
          if (brought.has(card.cardId)) continue;
          const selected = { ...opening, picks: [card.cardId], confirmed: true, remaining: [card.cardId] };
          const next = { ...state, roguelite: { ...state.roguelite!, opening: selected } };
          const face = openingCardView(next, card, 0);
          const result = value(openingCardAction(next, card.cardId, 'play'));
          expect(result.joined?.name).toBe(face.player!.name);
          expect(result.state.roguelite!.opening.remaining).toEqual([]);
          brought.add(card.cardId);
        }
      }
      const draw = drawOffer({ ...state, cardWeek: { ...state.cardWeek!, rng: Math.imul(stream, 7919) } });
      expect(draw.offer?.cards).toHaveLength(5);
      for (const card of draw.offer!.cards) if (wanted.includes(card.cardId)) weekly.add(card.cardId);
    }
    for (const seen of [found, brought, weekly]) expect(seen).toEqual(new Set(wanted));
  });

  it.each(all)('quotes, reserves, signs and upgrades $title once under his own ID', def => {
    const base = club(def);
    const initial = offered(def);
    const card = recruit(initial.cardWeek!.offers[0]!.cards[0]!);
    const { profile } = def;
    const fee = CARD_PLAYER_FEE_MULTIPLE[def.tier] * FINANCE_TIERS.local.matchBase;
    expect(classifyReason('card: ' + def.title)).toBe('transfers');
    expect(card.player.catalogueId).toBe(profile.id);
    expect(overallRating(card.player)).toBeGreaterThan(cardFloor(base.squad, def.position));
    expect(card.salary).toBe(salaryDemand(profile));
    expect(initial.playerPopulation.catalogue!.admittedIds).not.toContain(profile.id);
    const view = cardOfferView(initial).cards[0]!;
    expect(view).toMatchObject({ tier: def.tier, title: def.title, price: fee, player: {
      name: profile.name, position: def.position, age: profile.age, salary: card.salary, rating: Math.round(overallRating(profile)),
    } });
    expect(view.effect).toContain(TRAITS[def.signature].name);
    expect(view.specialist?.role).toContain(def.role);
    expect(view.floor?.line).toContain(def.position);
    for (const stat of def.weaknesses) expect(view.specialist?.weakness).toContain(String(profile.stats[stat]));
    expect(new Set(def.strengths).size).toBe(2);
    for (const stat of def.strengths) expect(view.specialist?.strengths).toContain(String(profile.stats[stat]));

    const hand = reload(value(takeCard(initial, 0)));
    expect(hand.cardWeek!.hand[0]!.offered).toEqual(card);
    const result = value(playCard(hand, 0));
    const player = result.joined!;
    expect(player).toMatchObject({ name: profile.name, age: profile.age, catalogueId: profile.id, stats: profile.stats,
      ceilings: profile.ceilings, traits: profile.traits, deal: { salary: card.salary } });
    expect(result.state.money).toBe(base.money - fee);
    expect(result.state.squad).toHaveLength(base.squad.length + 1);
    expect(result.state.playerPopulation.catalogue!.admittedIds.filter(id => id === profile.id)).toHaveLength(1);
    const nine = sheet(result.state).roster!;
    expect(nine).toHaveLength(9);
    const selected = nine.find(p => p.id === player.id);
    expect(selected).toMatchObject({ position: def.position, traits: profile.traits, stats: profile.stats });
    const after = reload(result.state);
    const upgrade = value(takeCard(offered(def, after), 0));
    expect(cardHandView(upgrade)[0]!.effect).toContain(TRAITS[def.signature].name + ' II');
    const upgraded = value(playCard(upgrade, 0));
    expect(upgraded.joined).toBeUndefined();
    expect(upgraded.state.squad).toHaveLength(result.state.squad.length);
    const better = upgraded.state.squad.find(p => p.id === player.id)!;
    expect(better.stats).toEqual(profile.stats);
    expect(better.traits).toHaveLength(profile.traits.length);
    expect(traitLevel(better.traits, def.signature)).toBe(2);
    if (def.signature !== SIGNATURE_TRAIT[def.position]) expect(traitLevel(better.traits, SIGNATURE_TRAIT[def.position])).toBe(0);
    expect(validatePlayerPopulation(upgraded.state)).toBeNull();
  });

  it('shows the actual fractional advantage after training without printing arithmetic noise', () => {
    const waiting = offered(wonderkid);
    const at = (value: number) => ({ ...waiting, squad: waiting.squad.map(p => p.position !== 'centre' ? p : {
      ...p, stats: { speed: value, kicking: value, footyIQ: value, stamina: value, handling: value, strength: value },
    }) });
    const eligible = at(39.875000000000014);
    const preview = cardOfferView(eligible).cards[0]!;
    expect(preview.floor?.line).toMatch(/ 39\.875$/);
    expect(preview.floor?.gap).toBe(7.125);
    expect(preview.refusal).toBeNull();
    expect(cardFloor(eligible.squad, 'centre')).toBe(39.875000000000014);
    const refused = at(47.01250000000002);
    expect(cardOfferView(refused).cards[0]!.refusal).toContain('(47.0125 at centre)');
    expect(playPickCard(refused, 0)).toContain('(47.0125 at centre)');
    expect(playPickCard(at(47), 0)).toMatch(/must beat/);
  });

  it.each(all)('omits $title behind a stronger incumbent and checks again before spending', def => {
    const base = club(def);
    const star = { speed: 90, kicking: 90, footyIQ: 90, stamina: 90, handling: 90, strength: 90 };
    const squad = base.squad.map(p => p.position === def.position ? { ...p, stats: star } : p);
    expect(cardFloor(squad, def.position)).toBeGreaterThan(overallRating(def.profile));
    expect(plantCard({ ...base, squad }, def.id)).toEqual(expect.any(String));
    const waiting = { ...offered(def), squad };
    expect(playPickCard(waiting, 0)).toMatch(/must beat .*Hold for a squad change/);
    expect(waiting.money).toBe(base.money);
    expect(waiting.freeAgents).toBe(base.freeAgents);
  });

  it.each([
    { def: wonderkid, seed: 3, deckVersionForQA: 3 },
    { def: feet, seed: 4, deckVersionForQA: 7 },
  ])('keeps $def.title in the shared opening and lets Academy hold him through a sale', async ({ def, seed, deckVersionForQA }) => {
    const options = { clubName: 'Study', seed, roguelite: true, difficulty: 'normal' as const, deckVersionForQA };
    const local = await prepareLeagueCareer(options);
    const academy = await prepareLeagueCareer({ ...options, startingClub: 'academy' });
    const { opening } = academy.roguelite!;
    expect(opening).toEqual(local.roguelite!.opening);
    const index = opening.pack.findIndex(c => c.cardId === def.id);
    const card = recruit(opening.pack[index]!);
    expect(openingCardView(local, card, index).refusal).toBeNull();
    const incumbent = cardFloorMan(academy.squad, def.position);
    const face = openingCardView(academy, card, index);
    expect(face.refusal).toContain(`${def.profile.name} (${overallRating(def.profile)})`);
    expect(face.refusal).toContain(`${incumbent.man!.name} (${incumbent.rating} at centre)`);
    expect(face.refusal).toContain('Hold for a squad change');
    expect(face.price).toBe(8000);
    expect(card.replacesId).toBeUndefined();

    opening.confirmed = true;
    opening.remaining = opening.pack.map(c => c.cardId);
    const before = exportSave(academy);
    expect(openingCardAction(academy, def.id, 'play')).toBe(face.refusal);
    expect(exportSave(academy)).toEqual(before);
    const held = reload(value(openingCardAction(academy, def.id, 'take')).state);
    expect(held.cardWeek!.hand[0]!.offered).toEqual(card);
    expect(cardHandView(held)[0]!.refusal).toBe(face.refusal);
    expect(playCard(held, 0)).toBe(face.refusal);
    const lineup = placeAt(held.lineup, { kind: 'bench', index: 0 }, incumbent.man!.id);
    expect(lineup.bench).toContain(incumbent.man!.id);
    expect(playCard({ ...held, lineup }, 0)).toBe(face.refusal);
    expect(held.money).toBe(academy.money);

    // A separate, funded transfer changes the squad. The card never releases anybody.
    const quote = quotePlayerSale(held, incumbent.man!.id);
    if (!quote.ok) throw new Error(quote.message);
    const sale = applyPlayerSale(held, quote.offer);
    if (!sale.ok) throw new Error(sale.message);
    expect(cardHandView(sale.state)[0]!.refusal).toBeNull();
    const result = value(playCard(sale.state, 0));
    expect(result.state.money).toBe(held.money + quote.offer.fee - face.price);
    expect(result.state.squad).toHaveLength(academy.squad.length);
    expect(result.joined).toMatchObject({ catalogueId: def.profile.id, stats: def.profile.stats,
      ceilings: def.profile.ceilings, deal: { salary: card.salary } });
    expect(reload(result.state).squad.filter(p => p.catalogueId === def.profile.id)).toEqual([result.joined]);
  });

  it('refuses a redirected upgrade and a specialist smuggled into a legacy roster', () => {
    const { state } = signed(general);
    const [active] = state.cardWeek!.active;
    if (active?.kind !== 'player') throw new Error('No recruit');
    const redirected = { ...state, cardWeek: { ...state.cardWeek!, active: [{ ...active, playerId: state.squad[0]!.id }] } };
    expect(importSave(exportSave(redirected)).ok).toBe(false);
    const { roguelite: _career, cardWeek: _cards, ...excluded } = state;
    expect(validatePlayerPopulation(excluded)).toMatch(/specialist admission/);
  });

  it('does not regenerate a reserved, previously admitted or released player', () => {
    const pick = offered(winger);
    expect(plantCard(pick, winger.id)).toEqual(expect.any(String));
    const played = value(playPickCard(pick, 0));
    const waitingUpgrade = offered(winger, played.state);
    const departure = releasedState(waitingUpgrade, played.joined!.id);
    if (!('state' in departure)) throw new Error('Cannot release signed winger');
    expect(playPickCard(departure.state, 0)).toMatch(/no longer at the club/);
    expect(plantCard(departure.state, winger.id)).toEqual(expect.any(String));
    expect(departure.state.freeAgents.filter(p => p.catalogueId === winger.profile.id)).toHaveLength(1);
    expect(validatePlayerPopulation(departure.state)).toBeNull();
  });

  it('keeps identity and salary intact after a held duplicate, and rejects an edited offer', () => {
    const first = offered(wonderkid);
    const held = value(takeCard(first, 0));
    const duplicate = offered(wonderkid, held);
    const played = value(playPickCard(duplicate, 0));
    expect(played.joined?.catalogueId).toBe(wonderkid.profile.id);
    expect(traitLevel(played.joined?.traits, wonderkid.signature)).toBe(2);
    const card = recruit(first.cardWeek!.offers[0]!.cards[0]!);
    card.salary = 1;
    expect(importSave(exportSave(first)).ok).toBe(false);
    expect(playPickCard(first, 0)).toEqual(expect.any(String));
  });

  it('respects a full squad and cap, reveals a named legal swap and keeps a stale signing unpaid', () => {
    const base = club(utility);
    const extras = Array.from({ length: SQUAD_CAP - base.squad.length }, (_, i): Player => ({
      ...base.squad[0]!, id: 'reserve-' + i, position: 'prop', deal: { startSeason: 1, endSeason: 1, salary: 100 },
    }));
    const full = { ...base, squad: [...base.squad, ...extras] };
    const pick = offered(utility, full);
    const card = recruit(pick.cardWeek!.offers[0]!.cards[0]!);
    expect(card.replacesId).toBeTruthy();
    const face = cardOfferView(pick).cards[0]!;
    expect(face.player?.replacesName).toBe(card.replacesName);
    const swapped = value(playPickCard(pick, 0));
    expect(swapped.state.squad).toHaveLength(SQUAD_CAP);
    expect(swapped.state.money).toBe(base.money - face.price);
    expect(swapped.state.freeAgents.some(p => p.id === card.replacesId)).toBe(true);
    const madeRoom = { ...pick, squad: base.squad };
    const newQuote = cardOfferView(madeRoom).cards[0]!;
    expect(newQuote.player?.replacesName).toBeUndefined();
    const noRelease = value(playPickCard(madeRoom, 0));
    expect(noRelease.state.squad).toHaveLength(base.squad.length + 1);
    expect(noRelease.state.freeAgents).toEqual(base.freeAgents);
    expect(noRelease.state.money).toBe(base.money - newQuote.price);
    const waiting = offered(utility);
    expect(playPickCard({ ...waiting, squad: full.squad }, 0)).toMatch(/squad is full/);
    const bloated = base.squad.map(p => ({ ...p, deal: { ...p.deal!, salary: 50_000 } }));
    expect(plantCard({ ...base, squad: bloated }, utility.id)).toEqual(expect.any(String));
    expect(playPickCard({ ...waiting, squad: bloated }, 0)).toMatch(/salary-cap/);
    expect(waiting.money).toBe(base.money);
  });

  it('banks only after the season and keeps the discovery out of an old profile view', () => {
    const storage = stubLocalStorage();
    const state = club(wreckingBall);
    let opening = drawRogueliteOpening(state, 1, []);
    for (let seed = 2; seed <= 300 && !opening.pack.some(card => card.cardId === wreckingBall.id); seed++) {
      opening = drawRogueliteOpening(state, seed, []);
    }
    expect(opening.pack).toHaveLength(8);
    const career = { ...state.roguelite!, opening: { ...opening, confirmed: true } };
    expect(reconcileRogueliteLibrary(career, storage)).toBe(true);
    expect(openingLibrary(storage, deckVersion(state))).toEqual([]);
    expect(reconcileRogueliteLibrary({ ...career, libraryEarned: true }, storage)).toBe(true);
    expect(openingLibrary(storage, deckVersion(state))).toContain(wreckingBall.id);
    expect(openingLibrary(storage, 0)).not.toContain(wreckingBall.id);
  });

  it('does not accept a specialist after changing to an excluded slot', async () => {
    const storage = stubLocalStorage();
    __setStorage(storage); __unlockSaves(); setActiveSlot(1);
    const state = offered(general);
    loadState(state);
    const key = cardOfferView(state).cards[0]!.selectionKey;
    const regular = await prepareLeagueCareer({ clubName: 'Ordinary', cardWeek: true, seed: 7 });
    setActiveSlot(2); loadState(regular);
    expect(playChosenCard('pick', 0, undefined, undefined, key).ok).toBe(false);
    expect(getState()).toBe(regular);
    expect(plantCard(regular, general.id)).toEqual(expect.any(String));
    const held = value(takeCard(state, 0));
    const injected = { ...regular, cardWeek: held.cardWeek! };
    expect(cardHandView(injected)).toEqual([]);
    expect(playCard(injected, 0)).toEqual(expect.any(String));
    expect(importSave(exportSave(injected)).ok).toBe(false);
  });
});

describe('first five', () => {
  it('shows the winger pairing only when a Playmaker can take the halfback role', () => {
    const base = club(winger);
    const noMaker = { ...base, squad: base.squad.map(p => ({ ...p, traits: [] })) };
    expect(cardOfferView(offered(winger, noMaker)).cards[0]!.pairingLines).toBeUndefined();
    const half = base.lineup.starters[LINEUP_SLOTS.indexOf('halfback')];
    const withMaker = { ...base, squad: base.squad.map(p => p.id !== half ? p : { ...p, traits: [{ id: 'playmaker', level: 1 } as const] }) };
    const lines = cardOfferView(offered(winger, withMaker)).cards[0]!.pairingLines;
    expect(lines?.join(' ')).toContain('Playmaker');
    expect(lines?.join(' ')).toContain(winger.profile.name + ' (Jets)');
    const runner = signed(winger).joined!;
    expect(runner.stats.speed).toBeGreaterThanOrEqual(80);
    expect(runner.stats.handling).toBeLessThan(35);
  });

  it('needs rotation, sets different ceilings, and uses normal fit at both cover spots', () => {
    const prop = signed(wreckingBall).joined!;
    expect(prop.stats.strength).toBeGreaterThanOrEqual(80);
    expect(drainRate(prop.stats.stamina, prop.traits)).toBeGreaterThan(drainRate(50));
    const old = signed(general).joined!;
    expect(old.age).toBeGreaterThanOrEqual(31);
    expect(traitLevel(old.traits, 'veteran')).toBe(1);
    expect(Math.min(old.stats.kicking, old.stats.footyIQ)).toBeGreaterThan(70);
    expect(old.ceilings.footyIQ! - old.stats.footyIQ).toBeLessThanOrEqual(4);
    const kid = signed(wonderkid).joined!;
    expect(kid.age).toBeGreaterThanOrEqual(17);
    expect(kid.age).toBeLessThanOrEqual(20);
    expect(kid.ceilings.footyIQ! - kid.stats.footyIQ).toBeGreaterThan(25);
    expect(kid.stats.speed).toBeGreaterThan(kid.stats.strength + 30);
    const cover = signed(utility).joined!;
    const role = cardOfferView(offered(utility)).cards[0]!.specialist?.role;
    expect(role).toContain('HB ' + effectiveRating(cover, 'halfback'));
    expect(role).toContain('FB ' + effectiveRating(cover, 'fullback'));
    expect(effectiveRating(cover, 'halfback')).toBeLessThan(overallRating(cover));
  });
});

describe('specialists for the edges and kicking game', () => {
  it('offers different fullbacks for a break and a long support run', () => {
    const cover = signed(sweeper).joined!;
    const runner = signed(support).joined!;
    expect(cover.stats.strength).toBeLessThan(30);
    expect(cover.stats.speed).toBeGreaterThan(runner.stats.speed);
    expect(speedMult(cover.traits, 'lastLine')).toBeGreaterThan(speedMult(runner.traits, 'lastLine'));
    expect(runner.stats.kicking).toBeLessThan(15);
    expect(tankSeconds(runner.stats.stamina, runner.traits)).toBeGreaterThan(tankSeconds(cover.stats.stamina, cover.traits));
    const base = club(support);
    const prop = base.lineup.starters[PROP];
    const squad = base.squad.map(p => p.id !== prop ? p : { ...p, traits: [{ id: 'offloadKing', level: 1 } as const] });
    const { state, joined } = signed(support, { ...base, squad });
    expect(sheet(state).roster![FULLBACK]!.id).toBe(joined!.id);
    expect(cardPairingLines(state, joined).join(' ')).toContain(runner.name + ' (selected at fullback)');
    const defence = signed(sweeper, { ...base, squad });
    expect(cardPairingLines(defence.state, defence.joined)).toEqual([]);
  });

  it('uses the incumbent fit floor even with no natural centre', () => {
    const base = club(feet);
    const squad = base.squad.filter(p => p.position !== 'centre').map(p =>
      p.position === 'winger' || p.position === 'fullback' ? { ...p, stats: { ...p.stats, speed: 35,
        footyIQ: 35, strength: 35, handling: 35 } } : p);
    expect(cardFloor(squad, 'centre')).toBe(Math.round(35 * 0.92));
    const pick = offered(feet, { ...base, squad });
    expect(cardOfferView(pick).cards[0]!.floor).toEqual({ line: 'Nobody plays there now', gap: null });
    expect(value(playPickCard(pick, 0)).joined?.position).toBe('centre');
    const covering = squad.map(p => p.position === 'winger' ? { ...p, stats: winger.profile.stats } : p);
    expect(cardFloor(covering, 'centre')).toBeGreaterThan(overallRating(feet.profile));
    expect(plantCard({ ...base, squad: covering }, feet.id)).toEqual(expect.any(String));
  });

  it('trades a near-line finish against repeated chases, and a pass read against footwork', () => {
    const post = signed(corner).joined!;
    const kid = signed(feet).joined!;
    const reader = signed(hawk).joined!;
    expect(stepTraits(post.traits, [], true).bonus).toBeGreaterThan(stepTraits(post.traits, [], false).bonus);
    expect(post.stats.handling).toBeGreaterThan(winger.profile.stats.handling);
    expect(drainRate(post.stats.stamina)).toBeGreaterThan(drainRate(winger.profile.stats.stamina));
    expect(interceptTraits(reader.traits).bonus).toBeGreaterThan(0);
    expect(reader.stats.footyIQ).toBeGreaterThan(kid.stats.footyIQ);
    expect(kid.stats.speed).toBeGreaterThan(reader.stats.speed);
    expect(kid.stats.strength).toBeLessThan(30);
    expect(stepTraits(kid.traits, [], false).bonus).toBeGreaterThan(0);
  });

  it('requires the kicking coach, purchase and equipped play, then uses the halfback slot for Kick-pass', () => {
    const { state, joined } = signed(boot);
    expect(bootMult(joined!.traits).dist).toBeGreaterThan(1);
    expect(joined!.stats.strength).toBeLessThan(20);
    expect(sheet(state).roster![FIVE_EIGHTH]!.id).toBe(joined!.id);
    expect(sheet(state).roster![KICKER]!.id).not.toBe(joined!.id);
    expect(buyRefusal(state, 'kick-pass')).toMatch(/Hire the kicking coach/i);
    expect(togglePlay(state.lineup, 'kick-pass', ownedPlays(state))).toBe(state.lineup);
    const staff = [newStaffMember(state, { attackCoach: 'kicking' }, 'Kicking coach')];
    expect(buyRefusal({ ...state, staff, money: 0 }, 'kick-pass')).toBe('Not enough money');
    expect(buyRefusal({ ...state, staff }, 'kick-pass')).toBeNull();
    const owned: GameState = { ...state, staff, playbook: { owned: ['kick-pass'] } };
    expect(sheet(owned).plays).toBeUndefined();
    const equipped = togglePlay(state.lineup, 'kick-pass', ownedPlays(owned));
    const lineup = placeAt(equipped, { kind: 'starter', slot: KICKER }, joined!.id);
    const match = sheet({ ...owned, lineup });
    expect(match.plays).toEqual(['kick-pass']);
    expect(match.roster![KICKER]).toMatchObject({ id: joined!.id, stats: statsAt(joined!, 'halfback') });
    expect(match.roster![KICKER]!.stats!.kicking).toBeLessThan(joined!.stats.kicking);
  });
});

describe('specialists for the middle, dummy-half and bench', () => {
  it('takes the signed prop and fullback through the real Offload call', () => {
    const base = starts.find(s => cardFloor(s.squad, 'prop') < overallRating(link.profile)
      && cardFloor(s.squad, 'fullback') < overallRating(support.profile))!;
    const runner = signed(support, base);
    const { state, joined } = signed(link, runner.state);
    const locked = { ...state, facilities: state.facilities.filter(f => f.defId !== 'coachsOffice') };
    expect(cardPairingLines(locked, joined).join(' ')).toContain('Offload is locked');
    const ready: GameState = { ...locked, settings: { ...state.settings, coachCalls: true },
      facilities: [...locked.facilities, { id: 'office', defId: 'coachsOffice', level: 1, x: 0, y: 0 }] };
    const lines = cardPairingLines(ready, joined).join(' ');
    expect(lines).toContain(joined!.name + ' (selected at prop)');
    expect(lines).toContain(runner.joined!.name + ' (selected at fullback)');
    expect(lines).toContain('Call Offload on tackles');
    // Use the signed players, including their unmodified traits, in a legal passing lane.
    class Offload extends LiveSim {
      target(called: boolean) {
        this.attacking = 'home';
        this.dir = 1;
        this.phase = { kind: 'play' };
        this.callState.home.attack = called ? 'offload' : null;
        const prop = this.at('home', PROP);
        this.ball = { kind: 'held', by: this.indexOf(prop) };
        for (const p of this.players) p.body.pos = { x: 90, y: 60 };
        prop.body.pos = { x: 50, y: 34 };
        this.at('home', FULLBACK).body.pos = { x: 45, y: 31 };
        this.at('home', KICKER).body.pos = { x: 49, y: 40 };
        return this.offloadTarget(prop);
      }
    }
    const match = new Offload(sheet(ready), sideSheet('Away', { rating: 55 }), 543);
    expect(match.target(true)).toEqual({ receiver: FULLBACK, preferred: true });
    expect(match.target(false).preferred).toBe(false);
  });

  it('trades a low-stamina starter for a shorter interchange spell', () => {
    const { state, joined } = signed(impact);
    const id = joined!.id;
    const reserve = { ...state, lineup: placeAt(state.lineup, { kind: 'bench', index: 0 }, id) };
    const loads = (team: GameState) => {
      const chosen = sheet(team);
      const applied = applyMatchWeeklyFatigue(team, true, chosen.roster!.map(p => p.id!), chosen.bench!.map(p => p.id!));
      return weeklyFatigueOf(applied, id);
    };
    expect(sheet(state).roster![PROP]!.id).toBe(id);
    expect(sheet(reserve).bench![0]!.id).toBe(id);
    expect(loads(state)).toBeGreaterThan(loads(reserve));
    expect(drainRate(joined!.stats.stamina)).toBeGreaterThan(drainRate(link.profile.stats.stamina));
    expect(contestTraits([], joined!.traits, OPEN, false).mods.bigHit).toBeGreaterThan(0);
  });

  it('develops a young hooker through Workhorse and normal Footy IQ training', () => {
    const hooker = signed(apprentice).joined!;
    expect(hooker.age).toBeGreaterThanOrEqual(17);
    expect(hooker.age).toBeLessThanOrEqual(20);
    expect(hooker.stats.footyIQ).toBeLessThan(30);
    expect(hooker.stats.kicking).toBeLessThan(20);
    expect(hooker.ceilings.footyIQ).toBeGreaterThan(80);
    expect(cardOfferView(offered(apprentice)).cards[0]!.specialist!.role).toContain('Footy IQ ceiling ' + hooker.ceilings.footyIQ);
    expect(traitMult(hooker)).toBeGreaterThan(traitMult({ traits: [] }));
    let trained = hooker;
    for (let week = 0; week < 12; week++) trained = trainWeek(trained, [], 'footyIQ');
    expect(trained.stats.footyIQ).toBeGreaterThan(hooker.stats.footyIQ);
    expect(trained.stats.kicking).toBe(hooker.stats.kicking);
    const quick = signed(sniper).joined!;
    expect(quick.stats.speed).toBeGreaterThan(hooker.stats.speed);
    expect(quick.stats.stamina).toBeLessThan(hooker.stats.stamina);
    expect(stepTraits(quick.traits, [], false).bonus).toBeGreaterThan(0);
  });

  it('keeps strips one-on-one and Brick Wall to a two-man tackle', () => {
    const prop = signed(link).joined!;
    const wall = signed(gatekeeper).joined!;
    const hooker = signed(picker).joined!;
    const edge = signed(wide).joined!;
    expect(prop.stats.handling).toBeGreaterThan(prop.stats.strength);
    expect(wall.stats.strength).toBeGreaterThan(edge.stats.strength);
    expect(edge.stats.speed).toBeGreaterThan(wall.stats.speed);
    expect(contestTraits(edge.traits, [], OPEN, false).mods.fend).toBeGreaterThan(0);
    const odds = (defender: Player, defenders: 1 | 2, useTrait: boolean) => {
      const situation = { ...OPEN, defenders, support: true };
      const { mods } = contestTraits(prop.traits, useTrait ? defender.traits : [], situation, false);
      return contestOdds(carrierEdge(prop.stats, defender.stats), situation, mods);
    };
    expect(odds(hooker, 1, true).strip).toBeGreaterThan(odds(hooker, 1, false).strip);
    expect(odds(hooker, 2, true).strip).toBe(0);
    expect(odds(wall, 1, true)).toEqual(odds(wall, 1, false));
    expect(odds(wall, 2, true).offload).toBeLessThan(odds(wall, 2, false).offload);
    expect(odds(wall, 2, true).broken).toBeLessThan(odds(wall, 2, false).broken);
  });

  it('signs an eligible specialist into an Academy squad and resumes his own identity', async () => {
    const state = await prepareLeagueCareer({ clubName: 'The Juniors', roguelite: true, startingClub: 'academy', seed: 7 });
    state.roguelite!.opening = { ...state.roguelite!.opening, confirmed: true, remaining: [] };
    const def = SPECIALISTS_MIDDLE.find(d => typeof plantCard(state, d.id) !== 'string')!;
    const result = signed(def, state);
    const restored = reload(result.state);
    expect(restored.roguelite!.startingClub).toBe('academy');
    expect(restored.squad.filter(p => p.catalogueId === def.profile.id)).toEqual([result.joined]);
  });
});
