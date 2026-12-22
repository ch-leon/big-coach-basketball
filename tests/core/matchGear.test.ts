import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { mkEvent, type MatchInjury } from '../../src/sim/events';
import { installImportedSave, loadSlot, migrateState, pendingLeagueSaveProblem, retryPendingLeagueSave } from '../../src/core/save';
import { SUPPORTERS_SAVE_VERSION } from '../../src/core/saveVersions';
import { getState, loadState, setState, SAVE_VERSION, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { gearDef } from '../../src/data/gear';
import { advanceWeek, registerTickHook, TICK_ORDER, weekHeld, type WeekRelease } from '../../src/core/time';
import { registerAllSystems } from '../../src/qa/soak';
import { calendarFixtureContext } from '../../src/systems/competitionCalendar';
import { getCurrentFixture } from '../../src/systems/fixtures';
import { applyGear, grantGear, previewGear, readLeagueMatchGear } from '../../src/systems/gear';
import { REP_MAX } from '../../src/systems/league';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { leagueFixtureView } from '../../src/systems/leagueSeasonView';
import { resumePlayerMatch } from '../../src/systems/matchday';
import { initMatchReport, readMatchReportIncome } from '../../src/ui/screens/matchReport';
import { withoutMiniMissions } from '../helpers/clubLoop';
import { enterOpenCup, leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { stubDocument, type StubNode } from '../ui/stubDom';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

type Match = Events['match:started'];
const key = slotKey(1);
const paid = (s = getState()) => s.clubLoop.gear.season.whiteBootsPaid;
const bootDeals = (s = getState()) => s.matchIncome.flatMap(r => r.receipt?.bootDeal ?? []);
const other = (s = getState()) => s.finance.find(b => b.season === s.season)!.other;
const own = (match: Match) => match.home.clubId === getState().clubId ? match.home : match.away;

function kickoff(): Match {
  let match: Match | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  if (!match) throw Error('Expected a watched match');
  expect(weekHeld()).toBe(true);
  return match;
}

function finish(match: Match, scorer?: string, injuries: MatchInjury[] = []): void {
  const clubId = getState().clubId;
  const home = match.fixture.homeId === clubId;
  bus.emit('match:finished', { fixture: match.fixture, result: {
    homeScore: home ? 24 : 0, awayScore: home ? 0 : 24,
    events: scorer ? [5, 12].map(t => ({ kind: 'try', t, teamId: clubId, player: scorer })) : [],
    injuries, weather: 'clear', momentumTimeline: [],
    stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
  } });
}

function toFixture(kind: 'league' | 'knockout' | 'exhibition', home?: boolean): void {
  for (let i = 0; i < 25; i++) {
    const state = getState();
    const fixture = getCurrentFixture(state, state.clubId);
    if (fixture && calendarFixtureContext(state, fixture)?.instance.definition.format.kind === kind
      && (home === undefined || (fixture.homeId === state.clubId) === home)) return;
    playSlot();
  }
  throw Error('Expected a scheduled fixture');
}

function reload(): GameState {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('Expected a saved career');
  loadState(loaded.state);
  return loaded.state;
}

function equip(gearId: 'sportsStoreSpecials' | 'whiteBoots' | 'nogginBucket', playerId: string, wornIn = true): void {
  const state = grantGear(getState(), gearId, gearDef(gearId).source).state;
  const quote = previewGear(state, gearId, playerId);
  if (!quote.ok) throw Error(quote.message);
  const next = applyGear(state, quote.preview);
  const assignment = next.clubLoop.gear.worn[gearId]!;
  if (wornIn) assignment.elapsedIntervals--;
  setState({ clubLoop: next.clubLoop });
}

/** Pick the players from a real frozen sheet, then restore the same kick-off checkpoint. */
function starters(): { id: string; name: string }[] {
  const lineup = own(kickoff()).roster!.map(p => ({ id: p.id!, name: p.name }));
  reload();
  return lineup;
}

function finishInWhiteBoots(match: Match): void {
  const id = getState().clubLoop.gear.worn.whiteBoots!.playerId;
  const player = [...own(match).roster!, ...(own(match).bench ?? [])].find(p => p.id === id);
  if (!player) throw Error('Expected the White Boots wearer on the sheet');
  finish(match, player.name);
}

describe('gear payouts in the League interval', () => {
  it('uses the actual injury after the Noggin Bucket, and ignores a rival’s long injury', async () => {
    await leagueCareer();
    toFixture('league', true);
    const [wearer] = starters();
    equip('nogginBucket', wearer!.id);
    const match = kickoff();
    const rival = match.away.roster![0]!;
    finish(match, undefined, [
      { teamId: match.home.clubId, playerId: wearer!.id, playerName: wearer!.name, weeks: 3 },
      { teamId: match.away.clubId, playerId: rival.id!, playerName: rival.name, weeks: 3 },
    ]);
    expect(getState().squad.find(p => p.id === wearer!.id)?.injuredWeeks).toBe(2);
    expect(getState().clubLoop.gear.owned.map(item => item.gearId)).toEqual(['nogginBucket']);
  });

  it('recognises only the White Boots wearer when two starters share a name', async () => {
    await leagueCareer();
    toFixture('league', true);
    const [wearer, namesake] = starters();
    equip('whiteBoots', wearer!.id);
    setState({ squad: getState().squad.map(p => p.id === namesake!.id ? { ...p, name: wearer!.name } : p) });
    const sheet = own(kickoff());
    const gear = (playerId?: string) => readLeagueMatchGear(getState(), sheet, [
      mkEvent(1, 'try', sheet.clubId, { player: wearer!.name, ...(playerId === undefined ? {} : { playerId }) }),
    ], true);
    expect(gear(namesake!.id).whiteBoots).toBeUndefined();
    expect(gear().whiteBoots).toBeUndefined();
    expect(gear(wearer!.id).whiteBoots).toBe(wearer!.name);
  });

  it('holds both payments until settlement, then saves the match receipt, cash and supporters together', async () => {
    await leagueCareer();
    toFixture('league', true);
    const [boot, white] = starters();
    equip('sportsStoreSpecials', boot!.id);
    equip('whiteBoots', white!.id);
    let release: WeekRelease | undefined;
    registerTickHook('hold-other-work', TICK_ORDER.match, ctx => { release = ctx.hold!(); });
    stubDocument();
    const stopReport = initMatchReport();
    const reportPayments = () => (document.body as unknown as StubNode)
      .querySelector('[data-match-payment="ordinary"]')!.words().replace(/\s+/g, ' ');
    const notices: string[] = [];
    bus.on('ui:notify', n => notices.push(n.text));
    const before = getState();
    const match = kickoff();
    expect(own(match).roster!.some(p => p.id === boot!.id)).toBe(true);
    finishInWhiteBoots(match);
    expect(weekHeld()).toBe(true);
    expect(bootDeals()).toEqual([]);
    expect(reportPayments()).not.toContain('Boot deal');
    expect(paid()).toBe(0);
    expect(getState().reputation).toBe(before.reputation);
    const accepted = getState();
    release!();
    expect(weekHeld()).toBe(false);
    expect(bootDeals()).toEqual([200]);
    expect(reportPayments()).toContain('Boot deal $200');
    expect(reportPayments()).toContain('Total received $13,000');
    stopReport();
    expect(paid()).toBe(1);
    expect(getState().money).toBe(accepted.money + 200);
    expect(other()).toBe(other(accepted) + 200);
    expect(getState().reputation).toBe(before.reputation + 1);
    expect(notices.filter(n => n.includes('boot deal'))).toEqual([`${boot!.name}'s boot deal brought in $200.`]);
    expect(notices.filter(n => n.includes('White Boots'))).toEqual([`${white!.name} scored in the White Boots. +30 supporters.`]);
    const stored = reload();
    expect(bootDeals(stored)).toEqual([200]);
    expect(paid(stored)).toBe(1);
    const instance = stored.competitions!.instances.find(i => i.id === match.fixture.competitionId)!;
    const view = leagueFixtureView(instance, instance.fixtures.find(f => f.id === match.fixture.id)!);
    expect(readMatchReportIncome(stored, view)?.bootDeal).toBe(200);
    finishInWhiteBoots(match);
    expect(getState()).toBe(stored);
    expect(migrateState({ ...withoutMiniMissions(stored), version: SUPPORTERS_SAVE_VERSION }).ok).toBe(false);
    const forged = structuredClone(stored);
    forged.matchIncome.find(r => r.receipt?.bootDeal)!.receipt!.bootDeal = 201;
    expect(migrateState(forged).ok).toBe(false);
  });

  it('pays once after resuming a parked match and after retrying its failed save', async () => {
    await leagueCareer();
    toFixture('league', true);
    const [boot, white] = starters();
    equip('sportsStoreSpecials', boot!.id);
    equip('whiteBoots', white!.id);
    const parked = kickoff();
    expect(parked.live.onProgress?.([], 50, [])).toBe(true);
    expect(resumePlayerMatch()).toBe(true);
    const checkpoint = bytes.get(key)!;
    const old = reload();
    expect(paid(old)).toBe(0);
    expect(bootDeals(old)).toEqual([]);
    expect(migrateState({ ...withoutMiniMissions(old), version: SUPPORTERS_SAVE_VERSION })).toMatchObject({ ok: true, state: { version: SAVE_VERSION } });
    const resumed = kickoff();
    expect(resumed.live.resumeAt).toBe(50);
    const runner = own(resumed).roster![0]!;
    const finishWithInjury = (match: Match) => finish(match, white!.name, [{
      teamId: own(match).clubId, playerId: runner.id!, playerName: runner.name, weeks: 3,
    }]);
    const notices: string[] = [];
    bus.on('ui:notify', n => { if (n.text.includes('The Moon Boot')) notices.push(n.text); });
    expect(getState().clubLoop.gear.owned.some(item => item.gearId === 'moonBoot')).toBe(false);
    let fail = true;
    vi.spyOn(localStorage, 'setItem').mockImplementation((k, v) => {
      if (fail && k === key) throw Error('quota');
      bytes.set(k, v);
    });
    finishWithInjury(resumed);
    expect(pendingLeagueSaveProblem()).not.toBeNull();
    expect(bytes.get(key)).toBe(checkpoint);
    expect(bootDeals()).toEqual([200]);
    expect(paid()).toBe(1);
    const settled = getState();
    expect(settled.squad.find(p => p.id === runner.id)?.injuredWeeks).toBe(3);
    expect(settled.clubLoop.gear.owned.filter(item => item.gearId === 'moonBoot')).toMatchObject([{ source: 'longInjury' }]);
    fail = false;
    expect(retryPendingLeagueSave()).toBeNull();
    expect(reload()).toEqual(settled);
    expect(notices).toEqual(['Mick put The Moon Boot in the kit bag. The wearer can run stat drills while he is injured.']);
    // The pre-match checkpoint also remains playable and produces the same single payment.
    expect(installImportedSave(checkpoint, 1).ok).toBe(true);
    reload();
    finishWithInjury(kickoff());
    expect(bootDeals()).toEqual([200]);
    expect(paid()).toBe(1);
    expect(getState().money).toBe(settled.money);
    expect(getState().reputation).toBe(settled.reputation);
    expect(getState().clubLoop.gear).toEqual(settled.clubLoop.gear);
  });

  it('requires worn-in boots, and only pays the boot deal for starters', async () => {
    await leagueCareer();
    toFixture('league', true);
    const [first, second] = starters();
    equip('sportsStoreSpecials', first!.id, false);
    equip('whiteBoots', second!.id, false);
    finishInWhiteBoots(kickoff());
    expect(bootDeals()).toEqual([]);
    expect(paid()).toBe(0);

    toFixture('league', false);
    const sheet = own(kickoff());
    const bench = sheet.bench![0]!;
    reload();
    equip('sportsStoreSpecials', bench.id!);
    const away = kickoff();
    expect(own(away).bench!.some(p => p.id === bench.id)).toBe(true);
    const paidBefore = bootDeals();
    finishInWhiteBoots(away);
    expect(bootDeals()).toEqual(paidBefore);
    expect(paid()).toBe(0);

    toFixture('league', false);
    const [boot] = starters();
    equip('sportsStoreSpecials', boot!.id);
    const previousMatches = bootDeals().length;
    finish(kickoff());
    expect(bootDeals().slice(previousMatches)).toEqual([200]);
    expect(paid()).toBe(0);
  });

  it('pays neither item in an exhibition or an Open Cup tie', async () => {
    await leagueCareer(43);
    playSlot(); // The second trial can have already worn-in gear.
    for (const kind of ['exhibition', 'knockout'] as const) {
      if (kind === 'knockout') enterOpenCup();
      toFixture(kind);
      const [boot, white] = starters();
      equip('sportsStoreSpecials', boot!.id);
      equip('whiteBoots', white!.id);
      const match = kickoff();
      expect(own(match).roster!.some(p => p.id === boot!.id)).toBe(true);
      const paidBefore = bootDeals();
      finishInWhiteBoots(match);
      expect(bootDeals()).toEqual(paidBefore);
      expect(paid()).toBe(0);
    }
  });

  it('pays White Boots for only two scoring matches and skips a match at the supporter cap', async () => {
    await leagueCareer();
    for (const [reputation, expectedRep, expectedCount] of [[REP_MAX, REP_MAX, 0], [30, 31, 1], [31, 32, 2], [32, 32, 2]] as const) {
      toFixture('league', true);
      const [white] = starters();
      equip('whiteBoots', white!.id);
      setState({ reputation });
      finishInWhiteBoots(kickoff());
      expect(paid()).toBe(expectedCount);
      expect(getState().reputation).toBe(expectedRep);
    }
  });

  it('uses a fresh White Boots count after choosing the next season', () => {
    const fixture = readFileSync(new URL('../fixtures/saves/league-career/v32-au-next-season-choice.json', import.meta.url), 'utf8');
    const installed = installImportedSave(fixture, 1);
    if (!installed.ok) throw Error(installed.message);
    const s = reload();
    setState({ clubLoop: { ...s.clubLoop, gear: { ...s.clubLoop.gear,
      season: { season: s.season, whiteBootsPaid: 2 },
    } } });
    const preview = previewLeagueEntry(getState(), s.competitions!.leagueCareer!.access[0]!.leagueId);
    if (!preview.ok) throw Error(preview.message);
    const entered = confirmLeagueEntry(preview.preview);
    if (!entered.ok) throw Error(entered.message);
    registerAllSystems();
    toFixture('league', true);
    const [white] = starters();
    equip('whiteBoots', white!.id);
    finishInWhiteBoots(kickoff());
    expect(getState().clubLoop.gear.season).toEqual({ season: s.season + 1, whiteBootsPaid: 1 });
  });
});
