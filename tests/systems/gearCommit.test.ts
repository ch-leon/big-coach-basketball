import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { installImportedSave, loadSlot, saveIfChanged, setActiveSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { advanceWeek } from '../../src/core/time';
import { gearDef, type GearId } from '../../src/data/gear';
import { registerAllSystems } from '../../src/qa/soak';
import { agePlayerPopulation } from '../../src/systems/aging';
import { payClubLoopSlot } from '../../src/systems/clubLoop';
import { releasePlayer } from '../../src/systems/freeagency';
import { applyGear, grantGear, previewGear, wornGear } from '../../src/systems/gear';
import { captureGearPreview, confirmGear } from '../../src/systems/gearCommit';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { parkedLeagueFixture } from '../../src/systems/parkedLeagueFixture';
import { confirmPlayerSale, quotePlayerSale } from '../../src/systems/playerTransfers';
import { leagueCareer, finishMatch, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { parkedMatch } from '../helpers/parkedMatch';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const fixture = (name: string): string => readFileSync(new URL(`../fixtures/saves/league-career/${name}`, import.meta.url), 'utf8');

function installFixture(name: string): GameState {
  const result = installImportedSave(fixture(name), 1);
  if (!result.ok) throw Error(result.message);
  loadState(result.state);
  return result.state;
}

function grant(...ids: GearId[]): void {
  const next = ids.reduce((s, id) => grantGear(s, id, gearDef(id).source).state, getState());
  setState({ clubLoop: next.clubLoop });
}

function capture(item: GearId, playerId: string | null) {
  const result = captureGearPreview(item, playerId);
  if (!result.ok) throw Error(result.message);
  return result.preview;
}

function change(item: GearId, playerId: string | null): void {
  const result = confirmGear(capture(item, playerId));
  if (!result.ok) throw Error(result.message);
}

function reload(): void {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('Expected a saved career');
  loadState(loaded.state);
}

const worn = (id: string) => wornGear(getState(), id);
const signed = (state = getState()) => state.squad.filter(p => !p.junior && !p.departed);

describe('changing gear', () => {
  beforeEach(() => {
    installFixture('week-6.json');
    grant('nogginBucket', 'whiteBoots', 'moonBoot');
  });

  it('puts owned gear on an injured and banned player, saves before publishing, and takes it off immediately', () => {
    const player = signed()[0]!;
    setState({ squad: getState().squad.map(p => p.id === player.id ? { ...p, injuredWeeks: 3, suspendedWeeks: 1 } : p) });
    const s = getState();
    const preview = capture('nogginBucket', player.id);
    expect(preview.moves).toMatchObject([{ from: null, to: { playerId: player.id, season: s.season },
      worksAfter: { season: s.season, elapsedIntervals: s.competitions!.calendar!.elapsedIntervals + 1 } }]);
    const atPublish = vi.fn(() => JSON.parse(bytes.get(slotKey(1))!).clubLoop.gear.worn);
    const off = bus.on('state:changed', atPublish);
    expect(confirmGear(preview).ok).toBe(true);
    off();
    expect(atPublish.mock.results[0]?.value).toHaveProperty('nogginBucket.playerId', player.id);
    expect(worn(player.id)).toMatchObject({ item: { id: 'nogginBucket' }, wornIn: false });
    expect(getState()).toMatchObject({ squad: s.squad, money: s.money, rngSeed: s.rngSeed });
    reload();
    expect(worn(player.id)?.wornIn).toBe(false);
    change('nogginBucket', null);
    expect(worn(player.id)).toBeNull();
    reload();
    expect(getState().clubLoop.gear.worn).toEqual({});
    expect(getState().clubLoop.gear.owned).toEqual(s.clubLoop.gear.owned);
  });

  it('exchanges items between two wearers, restarting wear-in for both, and replaces gear with only one item per player', () => {
    const [first, second] = signed();
    change('nogginBucket', first!.id);
    change('whiteBoots', second!.id);
    const preview = capture('nogginBucket', second!.id);
    expect(preview.current?.item.id).toBe('whiteBoots');
    expect(preview.moves.map(move => [move.item.id, move.from?.playerId, move.to?.playerId])).toEqual([
      ['nogginBucket', first!.id, second!.id], ['whiteBoots', second!.id, first!.id],
    ]);
    expect(confirmGear(preview).ok).toBe(true);
    expect(worn(first!.id)).toMatchObject({ item: { id: 'whiteBoots' }, wornIn: false });
    expect(worn(second!.id)).toMatchObject({ item: { id: 'nogginBucket' }, wornIn: false });

    change('moonBoot', second!.id);
    expect(getState().clubLoop.gear.worn.nogginBucket).toBeUndefined();
    expect(worn(second!.id)?.item.id).toBe('moonBoot');
    reload();
    expect(Object.keys(getState().clubLoop.gear.worn).sort()).toEqual(['moonBoot', 'whiteBoots']);
  });

  it('refuses juniors, rivals, unowned gear, and Card Week', () => {
    const s = getState();
    const player = signed()[0]!;
    const junior = { ...player, junior: true };
    expect(previewGear({ ...s, squad: [junior] }, 'nogginBucket', junior.id)).toMatchObject({ ok: false, reason: 'player' });
    const rival = s.league.clubs.find(c => c.squad?.length)!.squad![0]!;
    expect(previewGear(s, 'nogginBucket', rival.id)).toMatchObject({ ok: false, reason: 'player' });
    expect(worn(rival.id)).toBeNull();
    expect(previewGear(s, 'quietMouthguard', player.id)).toMatchObject({ ok: false, reason: 'not-owned' });
  });

  it('leaves gear on a player who goes away and blocks both taking and giving him gear', () => {
    const [first, second] = signed();
    change('nogginBucket', first!.id);
    const s = getState();
    const takeOff = capture('nogginBucket', null);
    setState({ clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions,
      out: { missionId: 'roundabout', playerId: first!.id, playerName: first!.name, season: s.season,
        leftAt: s.competitions!.calendar!.elapsedIntervals, weeksToGo: 1, ask: null, smartsPaid: 0 } } } });
    expect(confirmGear(takeOff)).toMatchObject({ ok: false, reason: 'changed', preview: { ok: false, reason: 'away' } });
    expect(captureGearPreview('nogginBucket', second!.id)).toMatchObject({ ok: false, reason: 'away' });
    expect(captureGearPreview('moonBoot', first!.id)).toMatchObject({ ok: false, reason: 'away' });
    expect(worn(first!.id)?.item.id).toBe('nogginBucket');
  });

  it('returns a fresh preview on a stale or double confirm, without changing the live career or save', () => {
    const player = signed()[0]!;
    const before = capture('whiteBoots', player.id);
    change('nogginBucket', player.id);
    const saved = bytes.get(slotKey(1));
    const live = getState();
    const stale = confirmGear(before);
    expect(stale).toMatchObject({ ok: false, reason: 'changed', preview: { ok: true, preview: { current: { item: { id: 'nogginBucket' } } } } });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
    if (stale.ok || stale.reason !== 'changed' || !stale.preview.ok) throw Error('Expected a new preview');
    expect(confirmGear(stale.preview.preview).ok).toBe(true);
    const double = confirmGear(stale.preview.preview);
    expect(double).toMatchObject({ ok: false, reason: 'changed', preview: { ok: true, preview: { moves: [] } } });
    expect(worn(player.id)?.item.id).toBe('whiteBoots');
  });

  it('requires a new review in another slot', () => {
    const preview = capture('whiteBoots', signed()[0]!.id);
    setActiveSlot(2);
    expect(confirmGear(preview)).toMatchObject({ ok: false, reason: 'changed' });
    expect(bytes.get(slotKey(2))).toBeUndefined();
  });

  it('keeps the old gear and saved bytes if writing fails', () => {
    const player = signed()[0]!;
    change('nogginBucket', player.id);
    const preview = capture('whiteBoots', player.id);
    const original = bytes.get(slotKey(1));
    const live = getState();
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === slotKey(1) && value !== original) throw Error('quota');
      bytes.set(key, value);
    });
    expect(confirmGear(preview)).toMatchObject({ ok: false, reason: 'storage' });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(original);
    expect(worn(player.id)?.item.id).toBe('nogginBucket');
  });

  it('refuses a change while a parked match holds the career', () => {
    const preview = capture('whiteBoots', signed()[0]!.id);
    bytes.set(liveMatchKey(1), parkedMatch());
    expect(parkedLeagueFixture(getState())).toBe(true);
    expect(confirmGear(preview)).toMatchObject({ ok: false, reason: 'held' });
  });
});

it('wears gear in only after the next League slot settles, through a held match and a reload', async () => {
  await leagueCareer();
  while (getState().week < 5) playSlot();
  grant('whiteBoots', 'moonBoot');
  const player = signed()[0]!;
  change('whiteBoots', player.id);
  const swap = capture('moonBoot', player.id);
  expect(worn(player.id)?.wornIn).toBe(false);
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  if (!match) throw Error('Expected a League match');
  expect(worn(player.id)?.wornIn).toBe(false);
  expect(confirmGear(swap)).toMatchObject({ ok: false, reason: 'held' });
  finishMatch(match);
  expect(worn(player.id)?.wornIn).toBe(true);
  reload();
  expect(worn(player.id)?.wornIn).toBe(true);
  expect(confirmGear(swap)).toMatchObject({ ok: false, reason: 'changed' });
  change('whiteBoots', null);
  change('whiteBoots', player.id);
  expect(worn(player.id)?.wornIn).toBe(false);
});

describe('gear stays at the club when a player leaves', () => {
  const item = 'nogginBucket';
  function wear(playerId: string): void {
    // Only this item: a week played on the way here can earn one of its own.
    setState({ clubLoop: { ...getState().clubLoop, gear: { ...getState().clubLoop.gear, owned: [], worn: {} } } });
    grant(item);
    change(item, playerId);
  }
  function expectReturn(playerId: string, news: ReturnType<typeof vi.fn>): void {
    const s = getState();
    expect(s.squad.some(p => p.id === playerId)).toBe(false);
    expect(s.clubLoop.gear.owned.map(o => o.gearId)).toEqual([item]);
    expect(s.clubLoop.gear.worn).toEqual({});
    expect(validateInput(s as never)).toBeNull();
    const lines = news.mock.calls.map(([notice]) => notice.text).filter(text => text.includes('back in the kit bag'));
    expect(lines).toHaveLength(1);
  }

  it('returns gear after release', async () => {
    await leagueCareer();
    const player = signed()[0]!;
    wear(player.id);
    const news = vi.fn();
    bus.on('ui:notify', news);
    expect(releasePlayer(getState(), player.id).ok).toBe(true);
    expectReturn(player.id, news);
    expect(saveIfChanged(getState())).toBe(true);
    reload();
    expect(getState().clubLoop.gear.worn).toEqual({});
  });

  it('returns gear after a funded sale', async () => {
    await leagueCareer();
    const player = signed()[0]!;
    setState({ squad: getState().squad.map(p => p.id === player.id ? { ...p,
      stats: { ...p.stats, speed: 85, strength: 85, stamina: 85, handling: 85, shooting: 85, hoopsIQ: 85 } } : p) });
    wear(player.id);
    const sale = quotePlayerSale(getState(), player.id);
    if (!sale.ok) throw Error(sale.message);
    const news = vi.fn();
    bus.on('ui:notify', news);
    expect(confirmPlayerSale(sale.offer).ok).toBe(true);
    expectReturn(player.id, news);
    expect(saveIfChanged(getState())).toBe(true);
    reload();
    expect(getState().clubLoop.gear.worn).toEqual({});
  });

  it.each(['expiry', 'retirement'] as const)('returns gear on the annual entry after %s', departure => {
    const s = installFixture('next-season-choice.json');
    const player = signed().find(p => p.deal && p.deal.endSeason > s.season)!;
    setState({ squad: s.squad.map(p => p.id !== player.id ? p : departure === 'expiry'
      ? { ...p, deal: { salary: p.deal!.salary, startSeason: s.season, endSeason: s.season } }
      : { ...p, age: 37 }) });
    wear(player.id);
    const news = vi.fn();
    bus.on('ui:notify', news);
    const quote = previewLeagueEntry(getState(), s.competitions!.leagueCareer!.access[0]!.leagueId);
    if (!quote.ok) throw Error(quote.message);
    const result = confirmLeagueEntry(quote.preview);
    if (!result.ok) throw Error(result.message);
    expectReturn(player.id, news);
    reload();
    expect(getState().clubLoop.gear.worn).toEqual({});
  });
});

describe("Old Bluey's Headband at rollover", () => {
  function career(age: number, rngSeed = 7) {
    const s = installFixture('next-season-choice.json');
    const player = { ...s.squad[0]!, age };
    const competitions = s.competitions!;
    const calendar = competitions.calendar!;
    const before = grantGear({ ...s, rngSeed, squad: [player, ...s.squad.slice(1)], competitions: {
      ...competitions, calendar: { ...calendar, elapsedIntervals: calendar.elapsedIntervals - 1 },
    } }, 'scrumCap', 'leagueTitle').state;
    const fit = previewGear(before, 'scrumCap', player.id);
    if (!fit.ok) throw Error(fit.message);
    const unworn = payClubLoopSlot({ ...before, competitions }, calendar);
    const wornIn = applyGear(unworn, fit.preview);
    const freshFit = previewGear(unworn, 'scrumCap', player.id);
    if (!freshFit.ok) throw Error(freshFit.message);
    return { player, unworn, wornIn, fresh: applyGear(unworn, freshFit.preview) };
  }

  it.each([34, 35, 36, 37])('keeps a wearer turning %i after a retirement roll without changing the other rolls', age => {
    const { player, unworn, wornIn } = career(age - 1);
    const baseline = agePlayerPopulation(unworn);
    const actual = agePlayerPopulation(wornIn);
    expect(baseline.state.playerPopulation.retired.map(p => p.id)).toContain(player.id);
    expect(actual.state.squad.find(p => p.id === player.id)?.age).toBe(age);
    expect(actual.state.squad.filter(p => p.id !== player.id)).toEqual(baseline.state.squad);
    expect(actual.state.freeAgents).toEqual(baseline.state.freeAgents);
    expect(actual.state.playerPopulation.retired).toEqual(baseline.state.playerPopulation.retired.filter(p => p.id !== player.id));
    expect(actual.state.rngSeed).toBe(baseline.state.rngSeed);
    expect(actual.notices.filter(n => n.text.includes(gearDef('scrumCap').name)))
      .toEqual([{ text: `${player.name} is going around again thanks to Old Bluey's Headband.`, kind: 'info' }]);
  });

  it('keeps the unworn and newly fitted careers on the same retirement results', () => {
    const { player, unworn, fresh } = career(33);
    const baseline = agePlayerPopulation(unworn);
    const noGear = agePlayerPopulation({ ...unworn, clubLoop: {
      ...unworn.clubLoop, gear: { ...unworn.clubLoop.gear, owned: [] },
    } });
    expect(baseline.state.squad.some(p => p.id === player.id)).toBe(false);
    for (const actual of [noGear, agePlayerPopulation(fresh)]) {
      expect(actual.state.squad).toEqual(baseline.state.squad);
      expect(actual.state.freeAgents).toEqual(baseline.state.freeAgents);
      expect(actual.state.playerPopulation.retired).toEqual(baseline.state.playerPopulation.retired);
      expect(actual.state.rngSeed).toBe(baseline.state.rngSeed);
      expect(actual.notices.some(n => n.text.includes('going around again'))).toBe(false);
    }
  });

  it('does not announce the cap if the wearer would have played on anyway', () => {
    const { player, wornIn } = career(33, 42);
    const actual = agePlayerPopulation(wornIn);
    expect(actual.state.squad.find(p => p.id === player.id)?.age).toBe(34);
    expect(actual.notices.some(n => n.text.includes(gearDef('scrumCap').name))).toBe(false);
  });

  it.each([37, 38])('saves the annual entry and publishes the right gear notice when the wearer turns %i', age => {
    const { player, wornIn } = career(age - 1);
    setState(wornIn);
    const news = vi.fn();
    bus.on('ui:notify', news);
    const quote = previewLeagueEntry(getState(), wornIn.competitions!.leagueCareer!.access[0]!.leagueId);
    if (!quote.ok) throw Error(quote.message);
    const result = confirmLeagueEntry(quote.preview);
    if (!result.ok) throw Error(result.message);
    reload();
    const saved = getState();
    const lines = news.mock.calls.map(([notice]) => notice.text).filter(text => text.includes(gearDef('scrumCap').name));
    expect(lines).toHaveLength(1);
    expect(saved.clubLoop.gear.owned).toEqual(wornIn.clubLoop.gear.owned);
    if (age === 38) {
      expect(saved.squad.some(p => p.id === player.id)).toBe(false);
      expect(saved.clubLoop.gear.worn).toEqual({});
      expect(lines[0]).toContain('back in the kit bag');
    } else {
      expect(saved.squad.find(p => p.id === player.id)?.age).toBe(age);
      expect(worn(player.id)?.wornIn).toBe(true);
      expect(lines[0]).toContain(`${player.name} is going around again`);
    }
  });
});

it('does not wear gear in when choosing the next season before settling its first slot', () => {
  const s = installFixture('next-season-choice.json');
  const player = signed().find(p => p.deal && p.deal.endSeason > s.season && p.age < 33)!;
  grant('whiteBoots');
  const preview = capture('whiteBoots', player.id);
  expect(preview.moves[0]?.worksAfter).toEqual({
    season: s.season + 1, elapsedIntervals: s.competitions!.calendar!.elapsedIntervals + 1,
  });
  expect(confirmGear(preview).ok).toBe(true);
  const quote = previewLeagueEntry(getState(), s.competitions!.leagueCareer!.access[0]!.leagueId);
  if (!quote.ok) throw Error(quote.message);
  expect(confirmLeagueEntry(quote.preview).ok).toBe(true);
  expect(worn(player.id)?.wornIn).toBe(false);
  registerAllSystems();
  playSlot();
  expect(worn(player.id)?.wornIn).toBe(true);
});
