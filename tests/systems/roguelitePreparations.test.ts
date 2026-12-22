import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { importSave, installImportedSave } from '../../src/core/save';
import { validDeckForWrite } from '../../src/core/saveValidation';
import { getState, loadState, type GameState, type PlayerStats } from '../../src/core/state';
import { advanceWeeks, clearHeldWeek } from '../../src/core/time';
import { deckCards, deckVersion } from '../../src/data/rogueliteDeck';
import { PREPARATIONS, type PreparationId } from '../../src/data/roguelitePreparations';
import { runMatch } from '../../src/match/league/match';
import { cancelPreparation, cardHandView, cardOfferView, expireSeasonDecree, plantCard, playCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { swapSpots } from '../../src/systems/lineup';
import { belongsToFixture, LIVE_MATCH_EXPORT_FIELD, readLiveMatch } from '../../src/systems/liveMatchRecord';
import { boosterMatch, preparationPreview } from '../../src/systems/matchBoosters';
import { applySheetBoosters } from '../../src/systems/playerMatchSheet';
import { atLeagueGame, clearMatch, kickoff } from '../helpers/rogueliteKickoff';
import { action, adopt, eligibleSide, offeredPreparation, preparedLineup, reload, sheet } from '../helpers/rogueliteSheet';

let club: GameState;
beforeAll(async () => { club = preparedLineup(await eligibleSide('academy')); });
afterEach(clearMatch);

function staged(state: GameState, id: PreparationId) {
  return action(playPickCard(offeredPreparation(state, id), 0)).state;
}

function boosted(state: GameState) {
  const side = sheet(state);
  applySheetBoosters(side, state, boosterMatch(state)!.fixture);
  return side;
}

function expected(id: PreparationId, i: number): Partial<PlayerStats> {
  switch (id) {
    case 'chaseSquad': return i === 1 || i === 2 ? { speed: 4 } : {};
    case 'heavyRotation': return i === 7 ? { stamina: -2 } : i >= 9 ? { stamina: 3 } : {};
    case 'safeHands': return i === 0 ? { handling: 5, speed: -3 } : {};
    case 'pinThemBack': return i === 5 ? { kicking: 5, handling: -2 } : {};
    case 'slideTogether': return i >= 1 && i <= 3 ? { footyIQ: 3, strength: -2 } : {};
    case 'shortSideSession': return i === 5 || i === 6 ? { footyIQ: 3, stamina: -2 } : {};
  }
}

describe('Roguelite match preparations', () => {
  it.each(PREPARATIONS)('draws $title only for a match, previews and reloads every changed player stat', def => {
    const version = deckVersion(club);
    for (const source of ['founding', 'library', 'decree'] as const) expect(deckCards(version, source)).not.toContainEqual(def);
    expect(deckCards(8, 'match')).not.toContainEqual(def);
    const offer = reload(offeredPreparation(club, def.id));
    const preview = cardOfferView(offer).cards[0]!;
    expect(preview).toMatchObject({ title: def.title, price: 0, effect: def.effect, refusal: null, level: 1, upgrade: false });
    const held = reload(action(takeCard(offer, 0)));
    expect(cardHandView(held)[0]!.preparation).toEqual(preview.preparation);
    const before = boosted(club);
    const state = reload(action(playCard(held, 0)).state);
    expect(state.squad).toEqual(club.squad);
    const side = boosted(state);
    const names: string[] = [];
    const all = [...side.roster!, ...side.bench!];
    [...before.roster!, ...before.bench!].forEach((p, i) => {
      const delta = expected(def.id, i);
      const stats = { ...p.stats! };
      if (Object.keys(delta).length) names.push(p.name);
      for (const key of Object.keys(delta) as (keyof PlayerStats)[]) stats[key] += delta[key]!;
      expect(all[i]).toEqual({ ...p, stats });
    });
    expect(preview.preparation!.rows.map(row => row.name)).toEqual(names);
    expect(side.rogueliteCards?.preparation).toEqual(state.cardWeek!.preparation);
    const first = structuredClone(side);
    applySheetBoosters(side, state, boosterMatch(state)!.fixture);
    expect(side).toEqual(first);
    expect(plantCard(state, 'chaseSquad')).toBeTypeOf('string');
    expect(expireSeasonDecree(state).cardWeek!.preparation).toBeUndefined();
    expect(state.squad).toEqual(club.squad);
    const { roguelite: _skip, ...excluded } = state;
    expect(boosted(excluded)).toEqual(before);
    expect(validDeckForWrite(excluded)).toBe(false);
    expect(validDeckForWrite(state)).toBe(true);
    const expired = structuredClone(state);
    expired.cardWeek!.preparation!.season++;
    expect(validDeckForWrite(expired)).toBe(false);
    expect(importSave(JSON.stringify(excluded)).ok).toBe(false);
    expect(preparationPreview(excluded, def.id, true)).toBeTypeOf('string');
    const { roguelite: _other, ...ordinary } = held;
    expect(playCard(ordinary, 0)).toBeTypeOf('string');
  });

  it('rejects a pending second play, invalid levels and malformed names without spending a card', () => {
    const first = action(takeCard(offeredPreparation(club, 'chaseSquad'), 0));
    const state = staged(first, 'pinThemBack');
    expect(playCard(state, 0)).toMatch(/already/);
    expect(state.cardWeek!.hand).toHaveLength(1);
    const invalid = structuredClone(state);
    invalid.cardWeek!.hand[0]!.level = 2;
    expect(importSave(JSON.stringify(invalid)).ok).toBe(false);
    invalid.cardWeek!.hand[0]!.level = 1;
    invalid.cardWeek!.preparation!.playerIds.push(invalid.cardWeek!.preparation!.playerIds[0]!);
    expect(importSave(JSON.stringify(invalid)).ok).toBe(false);
    loadState({ ...state, cardWeek: { ...state.cardWeek!, hand: Array(5).fill(first.cardWeek!.hand[0]!) } });
    expect(cancelPreparation(getState(), 1)).toMatchObject({ ok: false, reason: expect.stringMatching(/hand slot/) });
    expect(getState().cardWeek!.preparation).toEqual(state.cardWeek!.preparation);
  });

  it('checks the nominated group and both halves of the exchange after an injury or a late change', () => {
    const state = staged(club, 'heavyRotation');
    const changed = { ...state, lineup: swapSpots(state.lineup, { kind: 'starter', slot: 7 }, { kind: 'bench', index: 1 }) };
    expect(boosted(changed)).toEqual(sheet(changed));
    const few = { ...state, squad: state.squad.filter(p => !state.lineup.bench.slice(1).includes(p.id)) };
    expect(boosted(few)).toEqual(sheet(few));
    const fullback = staged(club, 'safeHands');
    const injury = { ...fullback, squad: club.squad.map(p => p.id === club.lineup.starters[0] ? { ...p, injuredWeeks: 12 } : p) };
    expect(boosted(injury)).toEqual(sheet(injury));
    expect(preparationPreview(injury, 'safeHands', true)).toMatch(/named players/);
    const kicker = staged(club, 'pinThemBack');
    const automatic = { ...kicker, lineup: { ...club.lineup, kicker: null } };
    expect(boosted(automatic)).toEqual(sheet(automatic));
    expect(plantCard({ ...club, lineup: automatic.lineup }, 'pinThemBack')).toBeTypeOf('string');
    const session = staged(club, 'shortSideSession');
    for (const changed of [{ ...session, playbook: { owned: [] } }, { ...session, lineup: { ...session.lineup, plays: [] } }]) {
      expect(boosted(changed)).toEqual(sheet(changed));
      expect(preparationPreview(changed, 'shortSideSession', true)).toMatch(/Short-side raid/);
    }
    expect(boosted(session).plays).toEqual(['short-side-raid']);
    expect(session.playbook).toEqual(club.playbook);
  });

  it('caps gains after a booster and a Decree without cancelling costs or spending bonus points twice', () => {
    const id = club.lineup.starters[1]!;
    const state = staged(club, 'chaseSquad');
    const boostedWing: GameState = { ...state, cardWeek: { ...state.cardWeek!, matchBoosters: [{ cardId: 'booster:speed', level: 1, playerId: id }] },
      squad: state.squad.map(p => p.id === id ? { ...p, position: 'winger', stats: { ...p.stats, speed: 88 } } : p) };
    const plan = action(preparationPreview(boostedWing, 'chaseSquad', true));
    expect(plan.rows[0]!.label).toContain('98 → 100');
    expect(boosted(reload(boostedWing)).roster![1]!.stats!.speed).toBe(100);
    const decree = adopt({ ...club, squad: club.squad.map(p => p.id === id ? { ...p, age: 30 } : p) }, 'oneLastDance', id);
    const side = boosted(staged(decree, 'chaseSquad'));
    expect(side.rogueliteCards?.decreeId).toBe('oneLastDance');
    expect(side.roster![1]!.stats!.speed).toBe(sheet(decree).roster![1]!.stats!.speed + 2);
    expect(side.roster![2]!.stats!.speed).toBe(sheet(decree).roster![2]!.stats!.speed + 4);
  });
});

describe('One accepted fixture', () => {
  it('keeps the preparation through a walkover and applies it to the next played game only', () => {
    const first = atLeagueGame(club);
    const next = staged(first, 'safeHands');
    loadState({ ...next, squad: next.squad.map(p => ({ ...p, injuredWeeks: 10 })) });
    advanceWeeks(1);
    const after = reload(getState());
    expect(after.cardWeek!.preparation).toEqual(next.cardWeek!.preparation);
    expect(after.cardWeek!.weeklyFatigue).toEqual({});
    const recovered = { ...after, squad: next.squad };
    loadState(recovered);
    advanceWeeks(boosterMatch(recovered)!.week - recovered.week);
    const actual = kickoff();
    expect(actual.own.rogueliteCards?.preparation?.cardId).toBe('safeHands');
    bus.emit('match:finished', { fixture: actual.fixture, result: runMatch(actual.home, actual.away, actual.live) });
    const settled = reload(getState());
    expect(settled.cardWeek!.preparation).toBeUndefined();
    expect(boosted(settled).rogueliteCards?.preparation).toBeUndefined();
  }, 30_000);

  it('rechecks Slide before kick-off, then freezes both costs and benefits through a tactic switch on reload', () => {
    const ready = staged(atLeagueGame(club), 'slideTogether');
    const rush: GameState = { ...ready, lineup: { ...ready.lineup, tactics: { ...ready.lineup.tactics, defence: 'rush' } } };
    expect(boosted(rush)).toEqual(sheet(rush));
    loadState(ready);
    const original = kickoff();
    const record = readLiveMatch()!;
    expect(record.sheets).toEqual({ home: original.home, away: original.away });
    expect(original.own.rogueliteCards?.preparation).toEqual(ready.cardWeek!.preparation);
    const plain = expireSeasonDecree(ready);
    expect(belongsToFixture(record, plain, original.fixture)).toBe(false);
    expect(installImportedSave(JSON.stringify({ ...plain, [LIVE_MATCH_EXPORT_FIELD]: record }), 2)).toMatchObject({ ok: false });
    clearHeldWeek();
    loadState(reload(rush));
    const replay = kickoff();
    expect(replay.own).toEqual(original.own);
    bus.emit('match:finished', { fixture: replay.fixture, result: runMatch(replay.home, replay.away, replay.live) });
    expect(getState().cardWeek!.preparation).toBeUndefined();
  });

  it('applies extra fatigue once to both played starting wings after resuming, and never at staging', () => {
    const ready = staged(atLeagueGame(club), 'chaseSquad');
    loadState(ready);
    const original = kickoff();
    const names = ready.cardWeek!.preparation!.playerIds;
    expect(getState().cardWeek!.weeklyFatigue).toEqual({});
    expect(cancelPreparation(getState(), 1)).toMatchObject({ ok: false });
    clearHeldWeek();
    loadState(reload(ready));
    const replay = kickoff();
    expect(replay.own).toEqual(original.own);
    const result = runMatch(replay.home, replay.away, replay.live);
    bus.emit('match:finished', { fixture: replay.fixture, result });
    const settled = getState();
    bus.emit('match:finished', { fixture: replay.fixture, result });
    expect(getState()).toBe(settled);
    const cards = reload(settled).cardWeek!;
    expect(cards.preparation).toBeUndefined();
    expect(cards.history.filter(h => h.action === 'play' && h.cardId === 'chaseSquad')).toHaveLength(1);
    for (const p of original.own.roster!) expect(cards.weeklyFatigue[p.id!]).toBe(names.includes(p.id!) ? 35 : 30);
  });

  it('adds no call, trigger or free play to the live match', () => {
    const ready = staged(preparedLineup(atLeagueGame(club)), 'shortSideSession');
    loadState(ready);
    const actual = kickoff();
    expect(actual.own.plays).toEqual(['short-side-raid']);
    expect(readLiveMatch()!.calls).toEqual([]);
    expect(actual.own.roster![5]!.stats!.footyIQ).toBe(sheet(ready).roster![5]!.stats!.footyIQ + 3);
    bus.emit('match:finished', { fixture: actual.fixture, result: runMatch(actual.home, actual.away, actual.live) });
    expect(getState().cardWeek!.preparation).toBeUndefined();
  });
});
