import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { importSave, installImportedSave } from '../../src/core/save';
import { validDeckForWrite } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { advanceWeeks, clearHeldWeek } from '../../src/core/time';
import { DECREES_TWO } from '../../src/data/rogueliteDecrees';
import { deckCards, deckVersion } from '../../src/data/rogueliteDeck';
import { runMatch } from '../../src/match/league/match';
import { cardOfferView, expireSeasonDecree } from '../../src/systems/cardWeek';
import { leagueSeasonView } from '../../src/systems/leagueSeasonView';
import { swapSpots } from '../../src/systems/lineup';
import { belongsToFixture, LIVE_MATCH_EXPORT_FIELD, readLiveMatch } from '../../src/systems/liveMatchRecord';
import { adopt, eligibleSide, offeredDecree, reload, sheet } from '../helpers/rogueliteSheet';
import { atLeagueGame, clearMatch, kickoff } from '../helpers/rogueliteKickoff';

let club: GameState;
beforeAll(async () => {
  const start = await eligibleSide();
  const ids = start.lineup.starters;
  club = { ...start, squad: start.squad.map(p => ({ ...p, traits: ids.slice(4, 6).includes(p.id)
    ? [{ id: 'bigBoot', level: 1 }] : p.id === ids[0] ? [{ id: 'lastLine', level: 1 }] : [] })) };
});
afterEach(clearMatch);

describe('Roguelite tactical Decrees', () => {
  it.each(DECREES_TWO)('offers and reloads $title only through Decrees', def => {
    expect(deckCards(3, 'decree')).not.toContainEqual(def);
    for (const source of ['match', 'founding', 'library'] as const) {
      expect(deckCards(deckVersion(club), source)).not.toContainEqual(def);
    }
    const { state, index } = offeredDecree(club, def.id);
    expect(cardOfferView(reload(state)).cards[index]).toMatchObject({ title: def.title, effect: def.effect, refusal: null });
    const chosen = reload(adopt(club, def.id));
    expect(chosen.cardWeek!.decree).toEqual({ id: def.id, season: club.season });
    const { roguelite: _skip, ...excluded } = chosen;
    expect(sheet(excluded)).toEqual(sheet(expireSeasonDecree(excluded)));
    expect(importSave(JSON.stringify(excluded)).ok).toBe(false);
  });

  it('prefers a Big Boot halfback, then the five-eighth, and only boosts the two starting wingers', () => {
    const off = adopt(club, 'kickAndChase');
    expect(sheet(off)).toEqual(sheet(club));
    const on: GameState = { ...off, lineup: { ...off.lineup, tactics: { ...off.lineup.tactics, attack: 'kick-chase' } } };
    const before = sheet(expireSeasonDecree(on));
    const after = sheet(on);
    expect(after.bench).toEqual(before.bench);
    before.roster!.forEach((p, i) => {
      const s = p.stats!;
      expect(after.roster![i]!.stats).toEqual({ ...s,
        kicking: s.kicking + Number(i === 5) * 3, speed: s.speed + Number(i === 1 || i === 2) * 2 });
    });
    const fallback = { ...on, squad: on.squad.map(p => p.id === on.lineup.starters[5] ? { ...p, traits: [] } : p) };
    expect(sheet(fallback).roster![4]!.stats!.kicking).toBe(before.roster![4]!.stats!.kicking + 3);
    const neither = { ...on, squad: on.squad.map(p => ({ ...p, traits: [] })) };
    expect(sheet(neither)).toEqual(sheet(expireSeasonDecree(neither)));
  });

  it('Compressed trades speed on both edges for strength in the three Nines middle slots, even on neutral turf', () => {
    const off = adopt(club, 'lockTheGates');
    expect(sheet(off)).toEqual(sheet(club));
    const on: GameState = structuredClone(off);
    on.lineup.tactics.defence = 'compressed';
    leagueSeasonView(on)!.next!.fixture.neutral = true;
    const before = sheet(expireSeasonDecree(on));
    const after = sheet(on);
    before.roster!.forEach((p, i) => {
      const s = p.stats!;
      expect(after.roster![i]!.stats).toEqual({ ...s,
        strength: s.strength + Number(i >= 6) * 3, speed: s.speed - Number(i === 1 || i === 2) * 2 });
    });
    expect(after.bench).toEqual(before.bench);
  });

  it('needs a Last Line fullback and Slide on the final sheet', () => {
    const on = adopt(club, 'holdTheLine');
    const before = sheet(club);
    const after = sheet(on);
    before.roster!.forEach((p, i) => {
      const s = p.stats!;
      expect(after.roster![i]!.stats).toEqual(i === 0 || i === 3
        ? { ...s, footyIQ: s.footyIQ + 3, strength: s.strength - 1 } : s);
    });
    const injured = { ...on, squad: on.squad.map(p => p.id === on.lineup.starters[0] ? { ...p, injuredWeeks: 3 } : p) };
    expect(sheet(injured)).toEqual(sheet(expireSeasonDecree(injured)));
    const rush: GameState = { ...on, lineup: { ...on.lineup, tactics: { ...on.lineup.tactics, defence: 'rush' } } };
    expect(sheet(rush)).toEqual(sheet(expireSeasonDecree(rush)));
  });

  it('remembers only a used interchange from a committed League result and carries him past a forfeit', async () => {
    const state = atLeagueGame(await eligibleSide('academy'));
    expect(state.cardWeek!.lastLeagueBench).toBeUndefined();
    loadState(adopt(state, 'freshLegs'));
    const start = kickoff();
    const [used, unused] = start.own.bench!;
    // Supply a controlled bench appearance, including unrelated and starting IDs as noise.
    const result = { ...runMatch(start.home, start.away, start.live),
      injuries: [], benchPlayed: [used!.id!, start.own.roster![0]!.id!, 'rival', used!.id!] };
    bus.emit('match:finished', { fixture: start.fixture, result });
    const after = reload(getState());
    expect(after.cardWeek!.lastLeagueBench).toEqual({
      season: 1, fixtureId: start.fixture.id, competitionId: start.fixture.competitionId, playerIds: [used!.id!],
    });
    const wrong = structuredClone(after);
    wrong.cardWeek!.lastLeagueBench!.fixtureId = 'unplayed';
    expect(validDeckForWrite(after)).toBe(true);
    expect(validDeckForWrite(wrong)).toBe(false);
    const ordinary = { ...after };
    delete ordinary.roguelite;
    expect(validDeckForWrite(ordinary)).toBe(false);
    expect(importSave(JSON.stringify(wrong)).ok).toBe(false);
    const next = leagueSeasonView(after)!.next!;
    setState({ squad: after.squad.map(p => ({ ...p, injuredWeeks: 10 })) });
    advanceWeeks(next.slot! - after.week + 1);
    const skipped = reload(getState());
    expect(skipped.cardWeek!.lastLeagueBench).toEqual(after.cardWeek!.lastLeagueBench);
    const first = swapSpots(skipped.lineup, { kind: 'starter', slot: 0 }, { kind: 'bench', index: 0 });
    const promoted: GameState = { ...skipped, squad: after.squad,
      lineup: swapSpots(first, { kind: 'starter', slot: 1 }, { kind: 'bench', index: 1 }) };
    const upcoming = leagueSeasonView(promoted)!.fixtures.find(f => f.status === 'scheduled' && f.stageKind === 'league'
      && [f.fixture.homeId, f.fixture.awayId].includes(promoted.clubId))!.bridge;
    const before = sheet(expireSeasonDecree(promoted), upcoming);
    const boosted = sheet(promoted, upcoming);
    expect(boosted.roster![0]!.id).toBe(used!.id);
    expect(boosted.roster![0]!.stats!.stamina).toBe(before.roster![0]!.stats!.stamina + 3);
    expect(boosted.roster![1]!.id).toBe(unused!.id);
    expect(boosted.roster!.slice(1)).toEqual(before.roster!.slice(1));
    const cup = { ...upcoming, competitionId: 'cup' };
    expect(sheet(promoted, cup)).toEqual(sheet(expireSeasonDecree(promoted), cup));
    expect(expireSeasonDecree(promoted).cardWeek!.lastLeagueBench).toBeUndefined();
  }, 30_000);

  it('resumes the saved opening sheet once and refuses to import it into a different career', () => {
    const base = atLeagueGame(club);
    const chosen = adopt(base, 'holdTheLine');
    loadState(chosen);
    const first = kickoff();
    const record = readLiveMatch()!;
    expect(record.sheets).toEqual({ home: first.home, away: first.away });
    expect(first.own.rogueliteCards?.decreeId).toBe('holdTheLine');
    const { roguelite: _skip, ...ordinary } = base;
    expect(belongsToFixture(record, ordinary, first.fixture)).toBe(false);
    expect(installImportedSave(JSON.stringify({ ...ordinary, [LIVE_MATCH_EXPORT_FIELD]: record }), 2)).toMatchObject({ ok: false });
    clearHeldWeek();
    loadState({ ...chosen, lineup: { ...chosen.lineup, tactics: { ...chosen.lineup.tactics, defence: 'rush' } } });
    const replay = kickoff();
    expect(replay.own).toEqual(first.own);
    const result = runMatch(replay.home, replay.away, replay.live);
    bus.emit('match:finished', { fixture: replay.fixture, result });
    const settled = getState();
    bus.emit('match:finished', { fixture: replay.fixture, result });
    expect(getState()).toBe(settled);
  }, 30_000);
});
