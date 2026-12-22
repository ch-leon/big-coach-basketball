import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ON_FIELD } from '../../src/config';
import { bus } from '../../src/core/events';
import { importSave } from '../../src/core/save';
import { loadState, type GameState } from '../../src/core/state';
import { DECREES } from '../../src/data/cards';
import { DECREES_ONE } from '../../src/data/rogueliteDecrees';
import { deckCards, deckVersion } from '../../src/data/rogueliteDeck';
import { cardSheetBonuses, currentDecree } from '../../src/systems/cardBonuses';
import { cardOfferView, drawOffer, expireSeasonDecree, passCard, playPickCard, rerollCard, takeCard } from '../../src/systems/cardWeek';
import { swapSpots } from '../../src/systems/lineup';
import { decreeDetail } from '../../src/systems/rogueliteDecrees';
import { applyTraining } from '../../src/systems/training';
import { applyMatchWeeklyFatigue } from '../../src/systems/weeklyFatigue';
import { action, adopt, eligibleSide, offeredDecree, reload, sheet } from '../helpers/rogueliteSheet';

let club: GameState;
beforeAll(async () => { club = await eligibleSide(); });
afterEach(() => bus.clear());

describe('Roguelite season Decrees', () => {
  it.each([
    ['oneLastDance', 'Nominate an available player aged 30 or over.'],
    ['superSub', 'You need an available player and enough men to field a bench.'],
  ] as const)('explains why no nominee is left for %s after the offer arrives', (id, reason) => {
    const { state, index } = offeredDecree(club, id);
    expect(cardOfferView(state).cards[index]!.targets?.length).toBeGreaterThan(0);
    const changed = { ...state, squad: state.squad.map((p, i) =>
      id === 'oneLastDance' ? { ...p, age: 22 } : i >= ON_FIELD ? { ...p, injuredWeeks: 2 } : p) };
    expect(cardOfferView(changed).cards[index]).toMatchObject({ targets: [], refusal: reason, takeRefusal: reason });
    expect(playPickCard(changed, index)).toBe(reason);
    expect(changed.cardWeek!.decree).toBeNull();
    expect(changed.cardWeek!.offers).toEqual(state.cardWeek!.offers);
  });

  it.each(DECREES_ONE)('$title is achievable, offered only in a three-way Decree draw and expires', def => {
    const version = deckVersion(club);
    expect(DECREES).toHaveLength(6);
    expect(deckCards(version, 'decree')).toContainEqual(def);
    for (const source of ['founding', 'library', 'match'] as const) expect(deckCards(version, source)).not.toContainEqual(def);
    const { state, index } = offeredDecree(club, def.id);
    const cards = cardOfferView(reload(state)).cards;
    expect(new Set(cards.map(c => c.cardId)).size).toBe(3);
    expect(cards[index]).toMatchObject({ title: def.title, effect: def.effect, price: 0, refusal: null, takeRefusal: null });
    expect(rerollCard(state)).toMatch(/cannot be rerolled/);
    const target = cards[index]!.targets?.[0]?.playerId;
    const adopted = reload(action(playPickCard(state, index, target)).state);
    expect(currentDecree(adopted)).toBe(def.id);
    expect(adopted.cardWeek!.decree?.playerId).toBe(target);
    expect(adopted.cardWeek!.hand).toEqual([]);
    expect(adopted.cardWeek!.offers).toEqual([]);
    expect(action(passCard(state)).cardWeek!.decree).toBeNull();
    expect(playPickCard(adopted, index)).toBeTypeOf('string');
    expect(expireSeasonDecree(adopted).cardWeek).toMatchObject({ active: [], decree: null });
  });

  it('omits impossible personnel choices, and rechecks a waiting offer before use', () => {
    const tooOld = { ...club, squad: club.squad.slice(0, 9).map(p => ({ ...p, age: 29, traits: [] })) };
    for (let rng = 0; rng < 30; rng++) {
      const offer = drawOffer({ ...tooOld, cardWeek: { ...club.cardWeek!, rng } }, 'decree').offer!;
      expect(offer.cards).toHaveLength(3);
      expect(offer.cards.some(card => DECREES_ONE.some(d => d.id === card.cardId))).toBe(false);
    }
    const { state, index } = offeredDecree(club, 'oneLastDance');
    const young = state.lineup.starters[0]!;
    expect(takeCard(state, index)).toMatch(/Nominate/);
    expect(playPickCard(state, index, young)).toMatch(/30/);
    expect(playPickCard({ ...state, squad: tooOld.squad }, index, state.lineup.starters[3]!)).toBeTypeOf('string');
    expect(state.cardWeek!.decree).toBeNull();
    expect(state.cardWeek!.offers).toHaveLength(1);
  });

  it('requires Expansive and a starting Playmaker at halfback, independently of Width', () => {
    const selected = adopt(club, 'entertainingFooty');
    const before = sheet(club);
    expect(sheet(selected).roster).toEqual(before.roster);
    const on: GameState = { ...selected, lineup: { ...club.lineup, tactics: { attack: 'expansive', defence: 'slide' } } };
    const after = sheet(on);
    for (const [index, p] of before.roster!.entries()) {
      const changed = ['winger', 'centre'].includes(p.position);
      const stats = p.stats!;
      expect(after.roster![index]!.stats).toEqual(changed ? {
        ...stats, handling: stats.handling + 3, strength: stats.strength - 1,
      } : stats);
    }
    expect(after.bench).toEqual(before.bench);
    expect(cardSheetBonuses(on, undefined).attack).toBe(0);
    const missing = { ...on, squad: on.squad.map(p => ({ ...p, traits: [] })) };
    expect(sheet(missing).roster).toEqual(sheet(expireSeasonDecree(missing)).roster);
  });

  it('uses the 21-year boundary for the starting nine and leaves training alone', () => {
    const before = sheet(club);
    const chosen = adopt(club, 'youthRevolution');
    const after = sheet(chosen);
    for (const [i, p] of before.roster!.entries()) {
      expect(after.roster![i]!.stats).toEqual({ ...p.stats, footyIQ: p.stats!.footyIQ + (i < 3 ? 2 : 0) });
    }
    loadState(chosen);
    expect(applyTraining(chosen).squad).toEqual(applyTraining(club).squad);
    const short = { ...chosen, lineup: swapSpots(chosen.lineup, { kind: 'starter', slot: 1 }, { kind: 'bench', index: 0 }) };
    expect(sheet(short)).toEqual(sheet(expireSeasonDecree(short)));
  });

  it('only boosts the named substitute and shares his eight points with equipped play upgrades', () => {
    const target = club.lineup.bench[0]!;
    const chosen = adopt(club, 'superSub', target);
    const [player, ...others] = sheet(club).bench!;
    const after = sheet(chosen);
    expect(after.bench![0]!.stats).toEqual({ ...player!.stats, speed: player!.stats!.speed + 5, strength: player!.stats!.strength + 3 });
    expect(after.bench!.slice(1)).toEqual(others);
    const promoted = { ...chosen, lineup: swapSpots(chosen.lineup, { kind: 'starter', slot: 1 }, { kind: 'bench', index: 0 }) };
    expect(sheet(promoted)).toEqual(sheet(expireSeasonDecree(promoted)));
    const capped: GameState = { ...chosen, playbook: { owned: ['block-play'] }, lineup: { ...chosen.lineup, plays: ['block-play'] },
      cardWeek: { ...chosen.cardWeek!, active: [...chosen.cardWeek!.active, { kind: 'setPlay', cardId: 'setPlay', playId: 'block-play', level: 3 }] } };
    const boosted = sheet(capped);
    expect(boosted.plays).toEqual(['block-play:III']);
    expect(boosted.bench![0]!.stats).toMatchObject({ speed: player!.stats!.speed + 5, strength: player!.stats!.strength + 1 });
    const atMax = { ...chosen, squad: chosen.squad.map(p => p.id === target ? { ...p, stats: { ...p.stats, speed: 99 } } : p) };
    expect(sheet(atMax).bench![0]!.stats!.speed).toBe(100);
    expect(atMax.squad.find(p => p.id === target)!.stats.speed).toBe(99);
  });

  it('charges the veteran only for actual starts and reports injuries and departures', () => {
    const target = club.lineup.starters[3]!;
    const chosen = adopt(club, 'oneLastDance', target);
    const before = sheet(club).roster![3]!.stats!;
    expect(sheet(chosen).roster![3]!.stats).toEqual({ ...before, stamina: before.stamina + 4, footyIQ: before.footyIQ + 2 });
    expect(applyMatchWeeklyFatigue(chosen, true, [target], []).cardWeek!.weeklyFatigue[target]).toBe(35);
    expect(applyMatchWeeklyFatigue(chosen, true, [], [target]).cardWeek!.weeklyFatigue[target]).toBe(15);
    expect(applyMatchWeeklyFatigue(chosen, false, [target], []).cardWeek!.weeklyFatigue[target]).toBe(25);
    const injured = { ...chosen, squad: club.squad.map(p => p.id === target ? { ...p, injuredWeeks: 3 } : p) };
    expect(decreeDetail(injured, 'oneLastDance', target)).toMatch(/injured/);
    expect(sheet(injured)).toEqual(sheet(expireSeasonDecree(injured)));
    const released = { ...chosen, squad: club.squad.filter(p => p.id !== target) };
    expect(decreeDetail(released, 'oneLastDance', target)).toMatch(/left the club/);
    expect(sheet(released)).toEqual(sheet(expireSeasonDecree(released)));
  });

  it('ignores an excluded slot, rejects imported nominations without a target and preserves the original six', () => {
    const drawn = offeredDecree(club, 'superSub');
    const { roguelite: _skip, ...excluded } = drawn.state;
    expect(cardOfferView(excluded).cards.some(c => c.cardId === 'superSub')).toBe(false);
    expect(playPickCard(excluded, drawn.index, club.lineup.bench[0])).toBeTypeOf('string');
    const adopted = adopt(club, 'superSub', club.lineup.bench[0]);
    const broken = structuredClone(adopted);
    delete broken.cardWeek!.decree!.playerId;
    expect(importSave(JSON.stringify(broken)).ok).toBe(false);
    const old = { ...adopted, roguelite: { ...adopted.roguelite! } };
    delete old.roguelite.deckVersion;
    expect(currentDecree(old)).toBeUndefined();
    expect(sheet(old)).toEqual(sheet(expireSeasonDecree(old)));
    expect(deckCards(0, 'decree')).toEqual(DECREES);
  });
});
