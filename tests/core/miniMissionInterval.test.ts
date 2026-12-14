import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROGRESSION } from '../../src/config';
import { bus, type Events } from '../../src/core/events';
import { loadSlot, migrateState, pendingLeagueSaveProblem, retryPendingLeagueSave } from '../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, advanceWeeks, failedIntervalProblem, miniMissionSheetsForDraw, registerTickHook, weekHeld, withFastForward, type WeekRelease } from '../../src/core/time';
import { MINI_MISSIONS, miniMissionRunKey, type MiniMissionKind, type MiniMissionProof,
  type MiniMissionResult, type MiniMissionRun, type MiniMissionTerms } from '../../src/data/miniMissions';
import { applyGear, grantClubGear, previewGear } from '../../src/systems/gear';
import { getCurrentFixture } from '../../src/systems/fixtures';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { resolveLineup } from '../../src/systems/lineup';
import { readLiveMatch, writeLiveMatch } from '../../src/systems/liveMatchRecord';
import { MATCH_RESTARTED_TEXT, resumePlayerMatch } from '../../src/systems/matchday';
import { endMiniMission, miniMissionLastChance, stepMiniMission } from '../../src/systems/miniMissions/progress';
import { miniMissionFixtureFact, miniMissionKickoff, regularMiniMissionGames, type MiniMissionMatch } from '../../src/systems/miniMissions/facts';
import { miniMissionOpportunities, settleMiniMissions } from '../../src/systems/miniMissions/settle';
import { recoverWeeklyFatigue, weeklyRecovery } from '../../src/systems/weeklyFatigue';
import { enterOpenCup, finishMatch, leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { finisherSquad } from '../helpers/miniMissionMentoring';
import { bytes, clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const now = (s = getState()) => s.competitions!.calendar!.elapsedIntervals;
const person = ({id, name}: Player) => ({id, name});
const own = (m: Events['match:started']) => m.home.clubId === getState().clubId ? m.home : m.away;
function kickoff() {
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  if (!match) throw Error('Expected a watched match');
  return match;
}
function reload() {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('Expected a saved career');
  loadState(loaded.state);
  return getState();
}
function header(kind: MiniMissionKind, s: Pick<GameState, 'season' | 'clubId' | 'week'> = getState()) {
  const eventId = `${kind}-s${s.season}w${s.week - 1}`;
  return { ruleVersion: 1 as const, season: s.season, clubId: s.clubId, cost: 0, eventId,
    runKey: miniMissionRunKey(s.season, s.clubId, eventId) };
}
function activate(terms: MiniMissionTerms) {
  const s = getState();
  const active: MiniMissionRun = { terms, acceptedAt: now(), phase: 'active', won: 0, used: 0, log: [] };
  setState({ miniMissions: { ...s.miniMissions, offered: [terms.kind], lastOfferedAt: now(), active } });
}
async function regular() {
  await leagueCareer();
  while (getState().week < 9 && getCurrentFixture(getState(), getState().clubId)?.competitionId !==
    getState().competitions!.leagueCareer!.accepted!.quote.definitionInstanceId) playSlot();
  expect(getState().miniMissions.sheets).toEqual([]);
  const s = getState();
  expect(getCurrentFixture(s, s.clubId)?.competitionId).toBe(s.competitions!.leagueCareer!.accepted!.quote.definitionInstanceId);
  return s;
}

describe('mini mission interval ownership', () => {
  it('keeps the real starting slots and unused bench, then rotates only the last two regular sheets', async () => {
    const s = await regular();
    const starters = s.lineup.starters;
    setState({ squad: s.squad.map(p => p.id === starters[0] ? { ...p, injuredWeeks: 3 } : p) });
    const projected: string[][] = [];
    registerTickHook('read-draw', 58, () => {
      projected.push(miniMissionSheetsForDraw(getState()).map(m => m.fixtureId));
      if (projected.length === 1) expect(getState().miniMissions.sheets).toEqual([]);
    });
    const match = kickoff();
    const sheet = own(match);
    const ids = sheet.roster!.map(p => p.id!);
    expect(ids[0]).not.toBe(starters[0]);
    const bench = (sheet.bench ?? []).map(p => p.id!);
    finishMatch(match);
    expect(reload().miniMissions.sheets).toEqual([{ slot: s.week, competitionId: match.fixture.competitionId, fixtureId: match.fixture.id,
      starters: ids, bench, captain: sheet.captain }]);
    expect(projected).toEqual([[match.fixture.id]]);
    const first = getState().miniMissions.sheets[0]!;
    for (let i = 0; i < 5; i++) playSlot();
    const last = getState().miniMissions.sheets;
    expect(last).toHaveLength(2);
    expect(last[0].slot).toBeGreaterThan(first.slot);
    expect(last[1].slot).toBeGreaterThan(last[0].slot);
    expect(migrateState(getState()).ok).toBe(true);
  });

  it('uses the restored Card Week sheet even when its wingers differ from the current selection', async () => {
    const s = await regular();
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0 } });
    const parked = kickoff();
    expect(parked.live.onProgress?.([], 30, [])).toBe(true);
    const record = readLiveMatch()!;
    const side = record.sheets!.home.clubId === s.clubId ? record.sheets!.home : record.sheets!.away;
    const roster = side.roster!;
    [roster[1], roster[2]] = [roster[2], roster[1]];
    const expected = roster.map(p => p.id);
    // The simulation matches distinct roles by position, even when the saved list is reordered.
    [roster[0], roster[3]] = [roster[3], roster[0]];
    expect(writeLiveMatch(record)).toBe(true);
    reload();
    const resumed = kickoff();
    expect(resumed.live.resumeAt).toBe(30);
    expect(own(resumed).roster).toEqual(roster);
    finishMatch(resumed);
    expect(reload().miniMissions.sheets[0].starters).toEqual(expected);
  });

  it.each(['captain', 'starter ID', 'bench ID', 'duplicate role', 'duplicate ID', 'unfieldable role', 'missing starter'])(
    'restarts a parked Card Week match before playing or skipping it (%s)', async issue => {
      const s = await regular();
      setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0 } });
      playSlot();
      const previous = reload().miniMissions.sheets[0]!;
      expect(previous.slot).toBe(s.week);
      const parked = kickoff();
      expect(parked.live.onProgress?.([{tick: 10, side: 'home', call: 'hit-up'}], 30, [])).toBe(true);
      const record = readLiveMatch()!;
      const side = record.sheets!.home.clubId === s.clubId ? record.sheets!.home : record.sheets!.away;
      const roster = side.roster!;
      if (issue === 'captain') delete side.captain;
      if (issue === 'starter ID') delete roster[1].id;
      if (issue === 'bench ID') delete side.bench![0].id;
      if (issue === 'duplicate role') roster[1].position = roster[0].position;
      if (issue === 'duplicate ID') roster[1].id = roster[0].id!;
      if (issue === 'unfieldable role') roster[1].position = 'lock';
      if (issue === 'missing starter') roster.splice(1, 1);
      expect(writeLiveMatch(record)).toBe(true);
      reload();
      const warnings: string[] = [];
      bus.on('ui:notify', ({text}) => { if (text === MATCH_RESTARTED_TEXT) warnings.push(text); });
      const restarted = kickoff();
      const restored = readLiveMatch()!;
      if (issue === 'captain') finishMatch(restarted);
      else bus.emit('match:finished', { fixture: restarted.fixture, skipped: true, result: {
        homeScore: 24, awayScore: 0, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
        stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
      } });
      expect(failedIntervalProblem()).toBeNull();
      expect(restarted.live.resumeAt).toBeUndefined();
      expect(restarted.live.calls).toEqual([]);
      expect(own(restarted)).toEqual(own(parked));
      expect(restored).toMatchObject({ tick: 0, calls: [], seed: record.seed });
      expect(warnings).toEqual([MATCH_RESTARTED_TEXT]);
      expect(readLiveMatch()).toBeNull();
      const after = reload();
      expect(after.week).toBe(s.week + 2);
      expect(after.miniMissions.sheets).toEqual([previous, expect.objectContaining({
        slot: s.week + 1, fixtureId: record.fixtureId, captain: own(parked).captain,
        starters: own(parked).roster!.map(p => p.id), bench: own(parked).bench!.map(p => p.id),
      })]);
    });

  it('rejects a wrong fixture, season, club, division, trial or rival sheet', async () => {
    const s = await regular();
    const match = kickoff();
    const picked = resolveLineup(s.lineup, s.squad);
    const fixture = match.fixture;
    const read = (change: Partial<typeof fixture>) => miniMissionKickoff(s, {...fixture,...change}, own(match), picked, new Set());
    expect(read({})).toBeDefined();
    expect(read({id: 'other'})).toBeUndefined();
    expect(read({stageId: 'trial'})).toBeUndefined();
    expect(read({competitionId: 'other'})).toBeUndefined();
    expect(read({homeId: 'rival-1', awayId: 'rival-2'})).toBeUndefined();
    expect(miniMissionKickoff({...s, season: s.season + 1}, fixture, own(match), picked, new Set())).toBeUndefined();
    const rival = match.home.clubId === s.clubId ? match.away : match.home;
    expect(miniMissionKickoff(s, fixture, rival, picked, new Set())).toBeUndefined();
    finishMatch(match);
  });

  it('keeps regular sheets through the Cup and finals, including byes and a forfeit', async () => {
    await leagueCareer(43);
    enterOpenCup();
    const kinds = new Set<string>();
    let forfeited = false;
    while (getState().competitions!.leagueCareer!.phase === 'active') {
      const s = getState();
      const game = getCurrentFixture(s, s.clubId);
      const instance = s.competitions!.instances.find(i => i.id === game?.competitionId);
      const kind = instance?.definition.format.kind === 'league'
        ? instance.definition.stages.find(stage => stage.id === game?.stageId)?.kind : 'cup';
      if (game && kind === 'league' && !forfeited && s.miniMissions.sheets.length === 2) {
        setState({squad: s.squad.map(p => ({...p, injuredWeeks: 2}))});
        expect(playSlot()).toBe(false);
        forfeited = true;
      } else if (game) {
        const match = kickoff();
        kinds.add(kind!);
        const home = match.fixture.homeId === s.clubId;
        bus.emit('match:finished', {fixture: match.fixture, result: {
          homeScore: home ? 24 : 0, awayScore: home ? 0 : 24, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
          stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
        }});
      } else playSlot();
      const after = getState();
      expect(now(after)).toBe(now(s) + 1);
      const regular = regularMiniMissionGames(after).filter(f => f.result && f.result.decider !== 'forfeit')
        .sort((a,b) => a.slot! - b.slot!).slice(-2);
      expect(after.miniMissions.sheets.map(row => row.fixtureId)).toEqual(regular.map(f => f.id));
    }
    expect(forfeited).toBe(true);
    expect(kinds).toEqual(new Set(['league', 'cup', 'knockout']));
  });

  it.each([false, true])('keeps gaps in a short nine including the first winger slot (Card Week %s)', async cardWeek => {
    const s = await regular();
    const fit = s.lineup.starters.slice(2);
    if (cardWeek) setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0 } });
    setState({ squad: s.squad.map(p => fit.includes(p.id) ? p : { ...p, injuredWeeks: 3 }) });
    let match = kickoff();
    if (cardWeek) {
      expect(match.live.onProgress?.([], 30, [])).toBe(true);
      reload();
      match = kickoff();
      expect(match.live.resumeAt).toBe(30);
    }
    expect(own(match).roster).toHaveLength(7);
    finishMatch(match);
    expect(reload().miniMissions.sheets[0]?.starters).toEqual([null, null, ...fit]);
  });

  it('counts a parked bench place once after both holds and only reveals a confirmed save', async () => {
    const s = await regular();
    const reserve = resolveLineup(s.lineup, s.squad).bench[0]!;
    activate({ ...header('specialistCoach'), kind: 'specialistCoach', people: [person(reserve)] });
    const parked = kickoff();
    expect(parked.live.onProgress?.([], 50, [])).toBe(true);
    expect(resumePlayerMatch()).toBe(true);
    const checkpoint = bytes.get(slotKey(1));
    reload();
    let release: WeekRelease | undefined;
    registerTickHook('other-hold', 40, ctx => { release = ctx.hold!(); });
    const match = kickoff();
    expect(match.live.resumeAt).toBe(50);
    const confirmed: number[] = [];
    bus.on('league:fixtures-settled', ({after}) => confirmed.push(after.miniMissions.active!.won));
    const starter = own(match).roster![0]!;
    bus.emit('match:finished', { fixture: match.fixture, result: {
      homeScore: 20, awayScore: 10, events: [], weather: 'clear', momentumTimeline: [], benchPlayed: [reserve.id],
      injuries: [{ teamId: s.clubId, playerId: starter.id!, playerName: starter.name, weeks: 3 }],
      stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
    } });
    expect(weekHeld()).toBe(true);
    expect(getState().miniMissions.active!.log).toEqual([]);
    const fail = vi.spyOn(localStorage, 'setItem').mockImplementation((k,v) => {
      if (k === slotKey(1)) throw Error('quota');
      bytes.set(k,v);
    });
    release!();
    expect(pendingLeagueSaveProblem()).not.toBeNull();
    expect(confirmed).toEqual([]);
    expect(readLiveMatch()).toBeTruthy();
    expect(bytes.get(slotKey(1))).toBe(checkpoint);
    fail.mockRestore();
    expect(retryPendingLeagueSave()).toBeNull();
    expect(confirmed).toEqual([1]);
    expect(readLiveMatch()).toBeNull();
    const saved = reload();
    expect(saved.miniMissions.active).toMatchObject({won: 1, used: 1, log: [{ proof: 'bench', slot: s.week }]});
    expect(saved.miniMissions.sheets[0].starters[0]).toBe(starter.id);
    finishMatch(match);
    expect(getState()).toBe(saved);
  });

  it('leaves the checkpoint and both counters alone on stale playback and a walkover', async () => {
    const s = await regular();
    const reserve = resolveLineup(s.lineup, s.squad).bench[0]!;
    activate({ ...header('specialistCoach'), kind: 'specialistCoach', people: [person(reserve)] });
    const match = kickoff();
    const reloaded = reload();
    finishMatch(match);
    expect(getState()).toBe(reloaded);
    const rival = match.fixture.homeId === s.clubId ? match.fixture.awayId : match.fixture.homeId;
    setState({league: { ...s.league, clubs: s.league.clubs.map(c => c.id === rival
      ? { ...c, squad: c.squad!.map(p => ({ ...p, injuredWeeks: 5 })) } : c) }});
    expect(playSlot()).toBe(false);
    expect(getState().miniMissions.sheets).toEqual([]);
    expect(getState().miniMissions.active).toMatchObject({won: 0, used: 0, log: []});
  });

  it.each(['worker', 'fallback', 'in place'])('uses the same sheet for fast-forward %s', async path => {
    const s = await regular();
    const reserve = resolveLineup(s.lineup, s.squad).bench[0]!;
    activate({ ...header('specialistCoach'), kind: 'specialistCoach', people: [person(reserve)] });
    if (path === 'in place') advanceWeeks(1);
    else {
      vi.stubGlobal('window', {});
      vi.stubGlobal('Worker', class {
        onmessage!: (event: unknown) => void;
        postMessage(jobs: unknown[]) {
          queueMicrotask(() => this.onmessage({ data: path === 'fallback' ? [] : jobs.map(() => ({
            homeScore: 20, awayScore: 0, events: [], injuries: [], weather: 'clear', momentumTimeline: [],
            stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
          })) }));
        }
      });
      withFastForward(() => advanceWeek(), {holds: true});
      await vi.waitFor(() => expect(weekHeld()).toBe(false));
    }
    expect(reload().miniMissions.active).toMatchObject({won: 1, used: 1, log: [{ proof: 'bench' }]});
  });
});

describe('weekly costs and close', () => {
  it('checks the pupil before injury recovery and leaves match XP and banked points intact', async () => {
    const s = await regular();
    const squad = finisherSquad(s);
    const [teacher,pupil] = squad;
    setState({squad:squad.map(p => p === pupil ? {...p,injuredWeeks:1,unspentPoints:3,xp:0} : p)});
    activate({ ...header('veteranMentor'), kind:'veteranMentor', people:[person(teacher),person(pupil)], skill:'finisher',teacherLevel:2,cost:3000 });
    const match = kickoff();
    expect(own(match).roster!.map(p => p.id)).toContain(pupil.id);
    finishMatch(match);
    expect(getState().miniMissions.active).toMatchObject({won: 0, used: 0, log: [{proof: 'pause'}]});
    const xp = () => getState().squad.find(p => p.id === pupil.id)!;
    const before = xp();
    const next = kickoff();
    expect(xp()).toMatchObject({ xp: before.xp, unspentPoints: before.unspentPoints });
    finishMatch(next);
    expect((xp().level! - before.level!) * PROGRESSION.XP_PER_LEVEL + xp().xp! - before.xp!).toBe(PROGRESSION.STARTER_XP * 1.5);
    expect(reload().miniMissions.active?.log[1]).toMatchObject({ proof: 'lesson', reason: expect.stringContaining('15 XP') });
  });

  it('settles the last real training award before close and retains the outcome through annual entry', async () => {
    await leagueCareer();
    while (getState().week < getState().competitions!.calendar!.slots.length - 1) playSlot();
    setState({squad:finisherSquad(getState())});
    const [teacher, pupil] = getState().squad;
    activate({ ...header('veteranMentor'), kind:'veteranMentor', people:[person(teacher),person(pupil)], skill:'finisher',teacherLevel:2,cost:3000 });
    playSlot();
    playSlot();
    const closed = reload();
    expect(closed.miniMissions.results).toMatchObject([{phase: 'complete', won: 2, closedAt: now(closed)}]);
    expect(closed.miniMissions.lessons).toMatchObject([{skill:'finisher',teacher:person(teacher),pupil:person(pupil)}]);
    expect(closed.squad.find(p => p.id === pupil.id)!.traits).toContainEqual({id:'finisher',level:1});
    expect(closed.miniMissions.active).toBeNull();
    const pick = previewLeagueEntry(closed, closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!pick.ok) throw Error(pick.message);
    const next = acceptLeagueEntry(closed, pick.preview);
    if (!next.ok) throw Error(next.message);
    expect(next.state.miniMissions.results).toEqual(closed.miniMissions.results);
    expect(next.state.miniMissions.sheets).toEqual([]);
  });

  it('ends a season on the last clinic without carrying a pending choice across entry', async () => {
    await leagueCareer();
    while (getState().week < getState().competitions!.calendar!.slots.length - 1) playSlot();
    const [a,b] = getState().squad;
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0, weeklyFatigue: { [a.id]: 6, [b.id]: 24 } } });
    activate({ ...header('councilClinics'), kind: 'councilClinics', people: [person(a), person(b)], position: 'prop',
      prospects: [{id:'junior-a', name:'A'}, {id:'junior-b', name:'B'}] });
    expect(weeklyRecovery(getState()).clinicLoss).toBe(6);
    playSlot();
    playSlot();
    const closed = reload();
    expect(closed.miniMissions.results).toMatchObject([{phase:'complete', won:2, closedAt: now(closed)}]);
    expect(closed.miniMissions.choices).toEqual([]);
  });

  it('pauses an injured volunteer at order 1 and clears only the unearned booking after reload', async () => {
    const s = await regular();
    const [a,b] = s.squad;
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0, weeklyFatigue: { [a.id]: 50 } } });
    activate({ ...header('councilClinics'), kind: 'councilClinics', people: [person(a), person(b)], position: 'prop',
      prospects: [{id:'junior-a', name:'A'}, {id:'junior-b', name:'B'}] });
    playSlot();
    const prior = reload();
    setState({ squad: prior.squad.map(p => p.id === b.id ? {...p, injuredWeeks: 1} : p),
      cardWeek: {...prior.cardWeek!, weeklyFatigue: {[b.id]: 50}} });
    expect(recoverWeeklyFatigue(getState()).cardWeek!.weeklyFatigue[b.id]).toBe(30);
    const match = kickoff();
    expect(getState().cardWeek!.weeklyFatigue[b.id]).toBe(30);
    expect(getState().squad.find(p => p.id === b.id)!.injuredWeeks).toBe(0);
    finishMatch(match);
    const paused = reload();
    expect(paused.miniMissions.active).toMatchObject({ won:1, used:1, terms:{people:[person(a)]},
      log:[{proof:'clinic'}, {proof:'pause', reason:expect.stringContaining(b.name)}] });
    expect(weeklyRecovery(paused).clinicLoss).toBe(0);
    playSlot();
    expect(reload().miniMissions.active).toMatchObject({won:1, used:2, log:[{proof:'clinic'}, {proof:'pause'}, {proof:'miss'}]});
  });

  it('spends a clinic chance for a fit volunteer with no fatigue, then requires a new booking', async () => {
    const s = await regular();
    const [a] = s.squad;
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0, weeklyFatigue: {} } });
    activate({ ...header('councilClinics'), kind: 'councilClinics', people: [person(a)], position: 'prop',
      prospects: [{id:'junior-a', name:'A'}, {id:'junior-b', name:'B'}] });
    playSlot();
    const missed = reload();
    expect(missed.miniMissions.active).toMatchObject({won:0, used:1, terms:{people:[]}, log:[{proof:'miss'}]});
    expect(weeklyRecovery(missed).clinicLoss).toBe(0);
  });

  it('charges only real clinic recovery using the same preview and banks the choice in Card Week', async () => {
    const s = await regular();
    const [a,b] = s.squad;
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0, weeklyFatigue: { [a.id]: 50, [b.id]: 24 } } });
    activate({ ...header('councilClinics'), kind: 'councilClinics', people: [person(a), person(b)], position: 'prop',
      prospects: [{id:'junior-a', name:'A'}, {id:'junior-b', name:'B'}] });
    const preview = recoverWeeklyFatigue(getState());
    expect(preview.cardWeek!.weeklyFatigue[a.id]).toBe(40);
    expect(preview.cardWeek!.weeklyFatigue[b.id]).toBe(4);
    const match = kickoff();
    expect(getState().cardWeek!.weeklyFatigue).toEqual(preview.cardWeek!.weeklyFatigue);
    finishMatch(match);
    expect(reload().miniMissions.active?.log).toMatchObject([{ proof: 'clinic' }]);
    playSlot();
    expect(reload().miniMissions.choices).toMatchObject([{kind: 'junior', picksLeft: 2}]);
  });
});

describe('remaining opportunities', () => {
  it('ends early when a bye leaves only one eligible bench date after a one-game ban', async () => {
    const s = await regular();
    const subject = resolveLineup(s.lineup, s.squad).bench[0]!;
    activate({ ...header('specialistCoach'), kind: 'specialistCoach', people: [person(subject)] });
    const state = clone(getState());
    const run = state.miniMissions.active!;
    const games = regularMiniMissionGames(state).sort((a,b) => a.slot! - b.slot!);
    for (const game of games.slice(0, -2)) game.status = 'cancelled';
    state.squad.find(p => p.id === subject.id)!.suspendedWeeks = 1;
    const fromWeek = state.week + 1;
    expect(games[games.length - 2].slot!).toBeGreaterThan(fromWeek);
    expect(miniMissionOpportunities(state, run, fromWeek)).toBe(1);
    expect(settleMiniMissions(state, {}).miniMissions.results).toMatchObject([{phase: 'ended', used: 0, won: 0}]);

    // A scheduled non-League game can serve a ban. A pending date, a rival's
    // game and a second fixture in the same slot cannot serve additional games.
    const trial = state.competitions!.instances.find(i => i.definition.format.kind === 'exhibition'
      && i.fixtures.some(f => f.homeId === s.clubId || f.awayId === s.clubId))!;
    const fixture = trial.fixtures.find(f => f.homeId === s.clubId || f.awayId === s.clubId)!;
    trial.status = 'scheduled';
    fixture.slot = fromWeek;
    delete fixture.result;
    fixture.status = 'pending';
    expect(miniMissionOpportunities(state, run, fromWeek)).toBe(1);
    fixture.status = 'scheduled';
    expect(miniMissionOpportunities(state, run, fromWeek)).toBe(2);
    state.squad.find(p => p.id === subject.id)!.suspendedWeeks = 2;
    trial.fixtures.push({...fixture, id: 'same-date'}, {...fixture, id: 'rivals', slot: fromWeek + 1, homeId: 'x', awayId: 'y'});
    expect(miniMissionOpportunities(state, run, fromWeek)).toBe(1);
  });

  it('waits until after the ban is served to count the next eligible training tick', async () => {
    const s = await regular();
    setState({squad:finisherSquad(s)});
    const [teacher,pupil] = getState().squad;
    activate({ ...header('veteranMentor'), kind:'veteranMentor', people:[person(teacher),person(pupil)], skill:'finisher',teacherLevel:2,cost:3000 });
    const state = clone(getState());
    const run = state.miniMissions.active!;
    state.squad[0].suspendedWeeks = 1;
    const end = state.competitions!.calendar!.slots.length;
    const fromWeek = end - 2;
    for (const game of regularMiniMissionGames(state)) game.status = 'cancelled';
    expect(miniMissionOpportunities(state, run, fromWeek)).toBe(0);
    const game = regularMiniMissionGames(state)[0]!;
    game.status = 'scheduled';
    game.slot = end - 1;
    expect(miniMissionOpportunities(state, run, fromWeek)).toBe(1);
    game.slot = fromWeek;
    expect(miniMissionOpportunities(state, run, fromWeek)).toBe(2);
  });

  it('moves the warning for a forced absence and closes when the calendar cannot cover the missing steps', async () => {
    const s = await regular();
    const subject = resolveLineup(s.lineup, s.squad).bench[0]!;
    activate({ ...header('specialistCoach'), kind: 'specialistCoach', people: [person(subject)] });
    const state = clone(getState());
    const run = state.miniMissions.active!;
    const games = regularMiniMissionGames(state).sort((a,b) => a.slot! - b.slot!);
    for (const game of games.slice(3)) game.status = 'cancelled';
    const p = state.squad.find(p => p.id === subject.id)!;
    expect(miniMissionOpportunities(state, run)).toBe(3);
    p.suspendedWeeks = 1;
    expect(miniMissionLastChance(run, miniMissionOpportunities(state, run))).toBe(true);
    p.suspendedWeeks = 0;
    p.injuredWeeks = 1;
    expect(miniMissionOpportunities(state, run)).toBe(3);
    p.injuredWeeks = 2;
    expect(miniMissionOpportunities(state, run)).toBe(2);
    const gear = grantClubGear(state, 'strappingTape');
    const quote = previewGear(gear, 'strappingTape', p.id);
    if (!quote.ok) throw Error(quote.message);
    const taped = applyGear(gear, quote.preview);
    taped.clubLoop.gear.worn.strappingTape!.elapsedIntervals--;
    expect(miniMissionOpportunities(taped, run)).toBe(3);
    games[2].status = 'cancelled';
    const ended = settleMiniMissions(state, {});
    expect(ended.miniMissions.results).toMatchObject([{ phase: 'ended', won: 0, used: 0, log: [] }]);
  });

  it('does not invent a booking or count an unrelated suspension as the curfew omission', async () => {
    const s = await regular();
    const [subject] = s.squad;
    activate({ ...header('missedCurfew'), kind: 'missedCurfew', people: [person(subject)], from: 'hothead', to: 'brickWall', level: 1 });
    const state = clone(getState());
    state.squad[0].suspendedWeeks = 1;
    for (const game of regularMiniMissionGames(state).sort((a,b) => a.slot! - b.slot!).slice(3)) game.status = 'cancelled';
    const run = state.miniMissions.active!;
    const booking = { runKey: run.terms.runKey, playerId: subject.id, slot: now(state) + 1 };
    expect(miniMissionOpportunities(state, run)).toBe(2);
    expect(miniMissionOpportunities(state, run, state.week, { ...booking, runKey: 'another' })).toBe(2);
    expect(miniMissionOpportunities(state, run, state.week, { ...booking, slot: now(state) })).toBe(2);
    expect(miniMissionOpportunities(state, run, state.week, { ...booking, playerId: 'another' })).toBe(2);
    expect(miniMissionOpportunities(state, run, state.week, booking)).toBe(3);
  });

  it('requires a home match after two leave games, and pauses away games once back', async () => {
    const s = await regular();
    const [player,cover] = s.squad;
    activate({ ...header('homesick'), kind: 'homesick', people: [person(player),person(cover)] });
    const state = clone(getState());
    const run = state.miniMissions.active!;
    const games = regularMiniMissionGames(state).sort((a,b) => a.slot! - b.slot!);
    for (const game of games.slice(2)) game.neutral = true;
    expect(miniMissionOpportunities(state, run)).toBe(2);
    const ended = settleMiniMissions(state, {});
    expect(ended.miniMissions.results[0]?.reason).toMatch(/home start/);
    const home = games.slice(3).find(f => f.homeId === s.clubId)!;
    home.neutral = false;
    expect(miniMissionOpportunities(state, run)).toBe(3);
    expect(miniMissionOpportunities(state, {...run, won: 2, used: 2})).toBe(1);
  });
});

const paths: Record<MiniMissionKind, [string, string]> = {
  unhappyTalk: ['start miss start start', 'start miss miss'],
  veteranMentor: ['lesson pause lesson', 'lesson close'],
  rivalUnsettled: ['beside prop miss prop', 'prop prop'],
  missedCurfew: ['out bench start', 'out start'],
  preseasonCamp: ['pair miss pair', 'miss miss'],
  specialistCoach: ['bench miss bench', 'miss bench miss'],
  tvFeature: ['miss vote vote', 'vote miss miss'],
  homesick: ['leave leave pause homeStart', 'leave leave pause miss'],
  stormDamage: ['crew crew', 'crew miss'],
  captainFuming: ['miss filmAndCaptain filmAndCaptain', 'miss miss'],
  councilClinics: ['clinic miss clinic', 'clinic miss miss'],
};

const a = { id: 'a', name: 'Ezra' }, b = { id: 'b', name: 'Mick' };
function run(kind: MiniMissionKind): MiniMissionRun {
  const vote = {reserveId: a.id, starterId: b.id, slot: 8};
  const h = header(kind, {season:1, clubId:'player', week:2});
  const terms: Record<MiniMissionKind, MiniMissionTerms> = {
    unhappyTalk: {...h, kind:'unhappyTalk', people:[a,b], profile:'forwards', slot:8},
    veteranMentor: {...h, kind:'veteranMentor', people:[a,b], skill:'bigBoot',teacherLevel:2,cost:3000},
    rivalUnsettled: {...h, kind:'rivalUnsettled', people:[a,b], rivalId:'rival', position:'lock', cost:15200,
      deal:{salary:15200,startSeason:1,endSeason:1}},
    missedCurfew: {...h, kind:'missedCurfew', people:[a], from:'hothead', to:'brickWall', level:1},
    preseasonCamp: {...h, kind:'preseasonCamp', people:[a,b], slots:[8,7]},
    specialistCoach: {...h, kind:'specialistCoach', people:[a]},
    tvFeature: {...h, kind:'tvFeature', people:[a,b], votes:[vote, {...vote, slot:7}, vote]},
    homesick: {...h, kind:'homesick', people:[a,b]},
    stormDamage: {...h, kind:'stormDamage', people:[a,b]},
    captainFuming: {...h, kind:'captainFuming', people:[a]},
    councilClinics: {...h, kind:'councilClinics', people:[a,b], position:'prop',
      prospects:[{id:'new-a', name:'Junior A'}, {id:'new-b', name:'Junior B'}]},
  };
  return { terms: terms[kind], acceptedAt: 1, phase: 'active', won: 0, used: 0, log: [] };
}

function play(kind: MiniMissionKind, path: string) {
  let p: MiniMissionRun | MiniMissionResult = run(kind);
  for (const [i,proof] of path.split(' ').entries()) {
    const slot = i + 2;
    if (proof === 'close') return endMiniMission(p, slot, 'Season over.');
    const fact = { slot, key: 'slot-' + slot, unit: MINI_MISSIONS[kind].unit, proof: proof as MiniMissionProof, reason: proof };
    const prior = p;
    p = stepMiniMission(p, fact);
    if (proof === 'pause') expect([p.won,p.used]).toEqual([prior.won,prior.used]);
    const reloaded = clone(p);
    expect(stepMiniMission(reloaded, fact)).toBe(reloaded);
  }
  return p;
}

describe('ordered progress', () => {
  it.each(Object.keys(paths) as MiniMissionKind[])('keeps %s idempotent and ends on impossibility', kind => {
    const [success, failure] = paths[kind];
    const done = play(kind, success);
    expect(done).toMatchObject({phase: 'complete', won: MINI_MISSIONS[kind].goals.length});
    expect(play(kind, failure).phase).toBe('ended');
    expect(stepMiniMission(done, { slot: 9, key: 'late', unit: MINI_MISSIONS[kind].unit, proof: 'miss', reason: 'Late' })).toBe(done);
  });
  it('counts the last opportunity before expiry, and ignores other units', () => {
    const p = play('unhappyTalk', 'start miss start');
    expect([p.won, p.used, miniMissionLastChance(p)]).toEqual([2,3,true]);
    const last = {slot: 7, key: 'last', unit: 'league', proof: 'start', reason: 'Started'} as const;
    expect(stepMiniMission(p, {...last, unit:'training', proof:'lesson'})).toBe(p);
    expect(stepMiniMission(p, {...last, proof:'miss'}).phase).toBe('ended');
    expect(stepMiniMission(p, last).phase).toBe('complete');
  });
});

describe('proofs from a frozen match', () => {
  const match: MiniMissionMatch = {
    season: 1, clubId: 'player', home: true, unavailable: [],
    sheet: { slot: 3, competitionId: 'division', fixtureId: 'fixture', starters: [null,null,null,null,null,null,null,b.id,a.id], bench: [], captain: a.id }
  };
  function proof(kind: MiniMissionKind, won = 0, change: Partial<MiniMissionMatch> = {}, used = won) {
    return miniMissionFixtureFact({...run(kind), won, used}, {...match, ...change})?.proof;
  }
  const prop = { ...match.sheet, starters: [null,null,null,null,null,null,null,a.id,null] };
  const out = { ...match.sheet, starters: [null,null,null,null,null,null,null,b.id,null], captain: b.id };
  it('distinguishes position, appointment, bench, absence, a miss and a forced pause', () => {
    expect(proof('unhappyTalk')).toBe('start');
    expect(proof('unhappyTalk', 0, {sheet:{...prop, starters:[a.id]}})).toBe('miss');
    expect(proof('rivalUnsettled')).toBe('beside');
    expect(proof('rivalUnsettled', 0, {sheet:prop})).toBe('miss');
    expect(proof('rivalUnsettled', 1, {sheet:prop, unavailable:[b.id]})).toBe('prop');
    expect(proof('preseasonCamp')).toBe('pair');
    expect(proof('preseasonCamp', 0, {sheet:prop, unavailable:[b.id]})).toBe('pause');
    expect(proof('missedCurfew', 0, {sheet:out})).toBe('out');
    expect(proof('missedCurfew', 1, {sheet:{...out,bench:[a.id]}})).toBe('bench');
    expect(proof('missedCurfew', 2)).toBe('start');
    expect(proof('specialistCoach', 0, {sheet:out})).toBe('miss');
    expect(proof('specialistCoach', 0, {sheet:out, unavailable:[a.id]})).toBe('pause');
    expect(proof('tvFeature', 0, {sheet:prop}, 0)).toBe('miss');
    expect(proof('tvFeature', 0, {sheet:prop}, 1)).toBe('vote');
    expect(proof('homesick', 2, {home:false})).toBe('pause');
    expect(proof('homesick', 2)).toBe('homeStart');
  });
  it('requires matching proof for an authorised absence or committed session', () => {
    const signed = (kind: MiniMissionKind) => ({runKey: run(kind).terms.runKey, slot: 3, playerId: a.id});
    expect(proof('homesick', 0, {sheet:out})).toBe('miss');
    expect(proof('homesick', 0, {sheet:out, leave:signed('homesick')})).toBe('leave');
    expect(proof('stormDamage', 0, {sheet:out, crew:signed('stormDamage')})).toBe('crew');
    expect(proof('stormDamage', 0, {sheet:out, crew:signed('stormDamage'), unavailable:[a.id]})).toBe('pause');
    expect(proof('stormDamage', 1, {sheet:out, crew:signed('stormDamage')})).toBe('miss');
    expect(proof('captainFuming')).toBe('miss');
    expect(proof('captainFuming', 0, {film:signed('captainFuming')})).toBe('filmAndCaptain');
    expect(proof('captainFuming', 0, {film:{...signed('captainFuming'),slot:2}})).toBe('miss');
    expect(proof('captainFuming', 0, {film:signed('captainFuming'), sheet:{...match.sheet,captain:b.id}})).toBe('miss');
    expect(proof('missedCurfew', 0, {sheet:out, unavailable:[a.id]})).toBe('pause');
    expect(proof('missedCurfew', 0, {sheet:out, unavailable:[a.id], standDown:signed('missedCurfew')})).toBe('out');
  });
});
