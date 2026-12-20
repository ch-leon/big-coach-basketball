// Sending a player on a mission and getting him back (#997,
// docs/specs/club-loop-stage-3a.md: Send and return, Cover and guards): the
// Roundabout end to end in a played League career, a two-week trip, the same
// return however the weeks are played or reloaded, a failed save or settlement at
// the return, the sale, release and drill guards, call home, and a career whose
// matches are not changed by any of it.
//
// The two-week trip is a test mission: the Roundabout stretched to two weeks (and,
// for call home, given a Electrolytes fare). The Bush Bus and its recruit are in
// missionBushBus.test.ts (#998).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { installImportedSave, loadSlot, pendingLeagueSaveProblem, retryPendingLeagueSave } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState, type MissionReceipt } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, advanceWeeks, failedIntervalProblem, registerTickHook, TICK_ORDER, unregisterTickHook, weekHeld } from '../../src/core/time';
import { MISSIONS, type MissionDef } from '../../src/data/missions';
import { drillCandidates, drillClub } from '../../src/systems/drills';
import { releasePlayer } from '../../src/systems/freeagency';
import {
  captureCallHomePreview, captureMissionPreview, confirmCallHome, confirmMission,
} from '../../src/systems/missionCommit';
import { missionNow } from '../helpers/missionSend';
import { firstGradeIds, missionCalledHomeText, missionReturnText } from '../../src/systems/missions';
import { campDisposalProblem } from '../../src/systems/playerAssignments';
import { awayPlayerIds } from '../../src/systems/playerAvailability';
import { quotePlayerSale } from '../../src/systems/playerTransfers';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
// startLeagueCareer writes the player's own slot (no developer namespace), as clubLoopPayout.test.ts does.
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const count = (): number => getState().competitions!.calendar!.elapsedIntervals;
const saved = (): GameState => JSON.parse(bytes.get(slotKey(1))!) as GameState;
const missions = () => getState().clubLoop.missions;
const other = (s: GameState = getState()): number => s.finance.find(f => f.season === s.season)!.other;

/** The Roundabout, as the catalogue has it, so a test can stretch it and put it back. */
const ROUNDABOUT: MissionDef = { ...MISSIONS.roundabout };
const testMission = (patch: Partial<Pick<MissionDef, 'weeks' | 'cost'>>): void => { Object.assign(MISSIONS.roundabout, patch); };
afterEach(() => { Object.assign(MISSIONS.roundabout, ROUNDABOUT); });

/** Put the Roundabout on offer from the week the career is on, as #996 would. */
function offerRoundabout(): void {
  const s = getState();
  const now = count();
  const m = s.clubLoop.missions;
  setState({ clubLoop: { ...s.clubLoop, missions: { ...m,
    offers: [...m.offers.filter(o => o.missionId !== 'roundabout'), { missionId: 'roundabout', offeredAt: now, lapsesAfter: now + 2, why: 'random' }],
    lastOffered: { ...m.lastOffered, roundabout: { season: s.season, elapsedIntervals: now } } } } });
}

/** The club's best fit player: always one of the best nine. */
const ace = (s: GameState = getState()) => s.squad.find(p => firstGradeIds(s.squad).has(p.id))!;
const player = (id: string, s: GameState = getState()) => s.squad.find(p => p.id === id)!;

/** Everyone on the club's team sheet (the nine and the bench). */
function onSheet(match: Events['match:started']): string[] {
  const own = match.home.clubId === getState().clubId ? match.home : match.away;
  return [...(own.roster ?? []), ...(own.bench ?? [])].flatMap(p => p.id ? [p.id] : []);
}

/** Settle one slot: a watched match played to full time at this score, or a skipped one. Returns the match, if any. */
function playWeek(homeScore = 24, awayScore = 0): Events['match:started'] | undefined {
  const before = count();
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  if (match) bus.emit('match:finished', { fixture: match.fixture, result: { homeScore, awayScore, events: [], injuries: [],
    weather: 'clear', momentumTimeline: [], stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } } });
  expect(failedIntervalProblem()).toBeNull();
  expect(weekHeld()).toBe(false);
  expect(count()).toBe(before + 1);
  return match;
}

/** Play on until the club has a match, and return it. */
function nextMatch(): Events['match:started'] {
  for (let g = 0; g < 6; g++) { const m = playWeek(); if (m) return m; }
  throw Error('no match in six weeks');
}

/** Every mission line and toast, and every booking of its fee. */
function listen(): { lines: string[]; fees: Events['money:changed'][]; off: () => void } {
  const lines: string[] = [];
  const fees: Events['money:changed'][] = [];
  const offs = [
    bus.on('ui:notify', n => { if (n.text.startsWith(MISSIONS.roundabout.name) && !n.text.includes('lapsed') && !n.text.includes('Take it by')) lines.push(n.text); }),
    bus.on('money:changed', e => { if (e.reason.startsWith('mission: ')) fees.push(e); }),
  ];
  return { lines, fees, off: () => offs.forEach(f => f()) };
}

function send(playerId: string): void {
  const sent = missionNow.send('roundabout', playerId);
  if (!sent.ok) throw Error(sent.message);
}

async function careerAt(week: number, seed = 42): Promise<void> {
  await leagueCareer(seed);
  while (getState().week < week) playSlot();
}

describe('Open the New Roundabout, end to end', () => {
  it('a best-nine player sent in a league week misses that match, its XP and training, and is back for the next with $3,000 added once', async () => {
    await careerAt(5);
    offerRoundabout();
    const goer = ace();
    const before = clone(getState());

    // A control: the same week with nobody sent. He plays and earns XP.
    const control = playWeek();
    expect(control).toBeDefined();
    expect(onSheet(control!)).toContain(goer.id);
    const controlAfter = clone(getState());
    expect(player(goer.id, controlAfter).xp).not.toBe(goer.xp);
    loadState(before);

    const preview = captureMissionPreview('roundabout', goer.id);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview).toMatchObject({ weeks: [5], backWeek: 6, reward: { kind: 'cash', amount: 3000 } });
    expect(preview.preview.matches).toHaveLength(1);
    const sent = confirmMission(preview.preview);
    expect(sent.ok).toBe(true);
    // Away from the save: the offer is used up and the mission is out.
    const out = { missionId: 'roundabout', playerId: goer.id, playerName: goer.name, season: before.season, leftAt: 4, weeksToGo: 1, ask: null, smartsPaid: 0 };
    expect(saved().clubLoop.missions).toMatchObject({ offers: [], out });
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(true);
    // Only one out at a time; the same preview can't be confirmed twice.
    expect(confirmMission(preview.preview)).toMatchObject({ ok: false, reason: 'not-offered' });
    offerRoundabout();
    expect(missionNow.send('roundabout', before.squad.find(p => p.id !== goer.id && firstGradeIds(before.squad).has(p.id))!.id))
      .toMatchObject({ ok: false, reason: 'out' });
    setState({ clubLoop: { ...getState().clubLoop, missions: { ...missions(), offers: [] } } });

    const { lines, fees, off } = listen();
    const match = playWeek();
    expect(match).toBeDefined();
    expect(onSheet(match!)).not.toContain(goer.id);
    // No match XP and no training XP for the week he was away.
    expect(player(goer.id)).toMatchObject({ xp: goer.xp, level: goer.level, unspentPoints: goer.unspentPoints });
    // Back, with the fee booked once as income.
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(false);
    const receipt: MissionReceipt = { missionId: 'roundabout', playerId: goer.id, playerName: goer.name, season: before.season,
      leftAt: 4, backAt: 5, calledHome: false, reward: { kind: 'cash', amount: 3000 } };
    expect(missions()).toMatchObject({ out: null, log: [receipt] });
    expect(getState().money - controlAfter.money).toBe(3000);
    expect(other() - other(controlAfter)).toBe(3000);
    expect(fees).toEqual([{ delta: 3000, reason: 'mission: roundabout', balance: getState().money, booked: true, stamp: { season: before.season, week: 5 } }]);
    expect(lines).toEqual([`Open the New Roundabout: ${goer.name} cut the ribbon, shook the mayor's hand and went round four times looking for the exit. The council paid up: $3,000.`]);
    expect(lines[0]).toBe(missionReturnText(receipt));
    expect(saved().clubLoop).toEqual(getState().clubLoop);
    expect(saved().money).toBe(getState().money);
    expect(validateInput(saved() as never, saved().version)).toBeNull();

    // He plays the next match, and nothing more is paid.
    expect(onSheet(nextMatch())).toContain(goer.id);
    expect(fees).toHaveLength(1);
    expect(lines).toHaveLength(1);
    expect(missions().log).toEqual([receipt]);
    off();
  });

  it('a parked match holds the confirm', async () => {
    await careerAt(5);
    offerRoundabout();
    const preview = captureMissionPreview('roundabout', ace().id);
    if (!preview.ok) throw Error(preview.message);
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    off();
    expect(weekHeld()).toBe(true);
    expect(confirmMission(preview.preview)).toMatchObject({ ok: false, reason: 'held' });
    bus.emit('match:finished', { fixture: match!.fixture, result: { homeScore: 24, awayScore: 0, events: [], injuries: [],
      weather: 'clear', momentumTimeline: [], stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } } });
    expect(missions().out).toBeNull();
  });

  it('a preview that has gone stale is handed back new, and a failed save sends nobody and spends nothing', async () => {
    await careerAt(6);
    testMission({ weeks: 2, cost: { smarts: 5 } });
    setState({ clubLoop: { ...getState().clubLoop, smarts: 10 } });
    offerRoundabout();
    const goer = ace();
    const preview = captureMissionPreview('roundabout', goer.id);
    if (!preview.ok) throw Error(preview.message);
    setState({ clubLoop: { ...getState().clubLoop, smarts: 12 } });
    const changed = confirmMission(preview.preview);
    expect(changed).toMatchObject({ ok: false, reason: 'changed', preview: { balanceAfter: { smarts: 7 } } });
    if (changed.ok || changed.reason !== 'changed') throw Error('expected a new preview');
    const key = slotKey(1);
    const was = bytes.get(key);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (k === key) throw new Error('quota'); bytes.set(k, v); });
    expect(confirmMission(changed.preview)).toMatchObject({ ok: false, reason: 'storage' });
    spy.mockRestore();
    expect(bytes.get(key)).toBe(was);
    expect(getState().clubLoop.smarts).toBe(12);
    expect(missions().out).toBeNull();
    expect(missions().offers).toHaveLength(1);
    expect(confirmMission(changed.preview)).toMatchObject({ ok: true });
    expect(getState().clubLoop.smarts).toBe(7);
  });
});

describe('a two-week trip', () => {
  it('sent in Week 6 keeps him away through Week 7 and back for Week 8', async () => {
    await careerAt(6);
    testMission({ weeks: 2 });
    offerRoundabout();
    const goer = ace();
    const preview = captureMissionPreview('roundabout', goer.id);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview).toMatchObject({ weeks: [6, 7], backWeek: 8 });
    expect(confirmMission(preview.preview).ok).toBe(true);
    const { lines, fees, off } = listen();
    const w6 = playWeek();
    if (w6) expect(onSheet(w6)).not.toContain(goer.id);
    expect(getState().week).toBe(7);
    expect(missions().out).toMatchObject({ playerId: goer.id, leftAt: 5, weeksToGo: 1 });
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(true);
    expect(saved().clubLoop.missions.out).toEqual(missions().out);
    expect(validateInput(saved() as never, saved().version)).toBeNull();
    expect(fees).toEqual([]);
    const w7 = playWeek();
    if (w7) expect(onSheet(w7)).not.toContain(goer.id);
    expect(w6 ?? w7).toBeDefined();
    expect(player(goer.id)).toMatchObject({ xp: goer.xp, level: goer.level });
    expect(getState().week).toBe(8);
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(false);
    expect(missions()).toMatchObject({ out: null, log: [{ playerId: goer.id, leftAt: 5, backAt: 7, calledHome: false, reward: { kind: 'cash', amount: 3000 } }] });
    expect(fees).toHaveLength(1);
    expect(lines).toHaveLength(1);
    expect(validateInput(saved() as never, saved().version)).toBeNull();
    off();
  });
});

describe('the same return however the weeks are played', () => {
  /** Weeks 1–5 played alike, a two-week trip sent in Week 6, and Weeks 6–7 played `way`. */
  async function played(way: () => void): Promise<unknown> {
    await careerAt(6);
    testMission({ weeks: 2 });
    offerRoundabout();
    const goer = ace();
    send(goer.id);
    const { fees, off } = listen();
    way();
    off();
    expect(getState().week).toBe(8);
    return { missions: clone(missions()), goer: { xp: player(goer.id).xp, level: player(goer.id).level },
      fee: fees.reduce((n, f) => n + f.delta, 0), away: [...awayPlayerIds(getState())] };
  }
  const runs: Record<string, unknown> = {};
  it('watched', async () => { runs.watched = await played(() => { playWeek(); playWeek(); }); });
  it('skipped to full time with another score', async () => { runs.skipped = await played(() => { playWeek(6, 30); playWeek(6, 30); }); });
  it('fast-forwarded', async () => { runs.fastForward = await played(() => advanceWeeks(2)); });
  it('reloaded from the save in the middle of the trip', async () => {
    runs.reloaded = await played(() => {
      playWeek();
      const reloaded = loadSlot(1);
      if (reloaded.status !== 'ok') throw Error('expected the career');
      expect(reloaded.state.clubLoop.missions.out).toMatchObject({ weeksToGo: 1 });
      loadState(reloaded.state);
      expect(awayPlayerIds(getState()).size).toBe(1);
      playWeek();
    });
  });
  it('gives the same return each way', () => {
    expect(Object.keys(runs).sort()).toEqual(['fastForward', 'reloaded', 'skipped', 'watched']);
    expect(runs.watched).toMatchObject({ fee: 3000, away: [] });
    for (const way of ['skipped', 'fastForward', 'reloaded']) expect(runs[way]).toEqual(runs.watched);
  });
});

describe('nothing is paid twice', () => {
  it('a failed save at the return leaves him away and unpaid in the slot; the retry pays once, and so does replaying the old slot', async () => {
    await careerAt(5);
    offerRoundabout();
    const goer = ace();
    send(goer.id);
    const key = slotKey(1);
    const before = bytes.get(key)!;
    const money = getState().money;
    let fail = true;
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (fail && k === key) throw new Error('quota'); bytes.set(k, v); });
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    off();
    bus.emit('match:finished', { fixture: match!.fixture, result: { homeScore: 24, awayScore: 0, events: [], injuries: [],
      weather: 'clear', momentumTimeline: [], stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } } });
    expect(pendingLeagueSaveProblem()).not.toBeNull();
    // The slot still has him away, with nothing paid.
    expect(bytes.get(key)).toBe(before);
    expect(saved().clubLoop.missions).toMatchObject({ out: { playerId: goer.id }, log: [] });
    expect(saved().money).toBe(money);
    // Advancing again only retries the save; nothing pays twice.
    advanceWeek();
    expect(missions().log).toHaveLength(1);
    fail = false;
    expect(retryPendingLeagueSave()).toBeNull();
    expect(saved().clubLoop.missions).toMatchObject({ out: null, log: [{ playerId: goer.id, reward: { amount: 3000 } }] });
    expect(saved().clubLoop.missions.log).toHaveLength(1);
    expect(saved().money).toBe(getState().money);
    const paid = getState().money;
    // Had the app closed before the retry, the old slot settles the return once.
    expect(installImportedSave(before, 1).ok).toBe(true);
    const old = loadSlot(1);
    if (old.status !== 'ok') throw Error('expected the career');
    loadState(old.state);
    expect(missions().out).toMatchObject({ playerId: goer.id });
    playWeek();
    expect(missions()).toMatchObject({ out: null });
    expect(missions().log).toHaveLength(1);
    expect(getState().money).toBe(paid);
  });

  it('a failed settlement returns nobody and pays nothing; the reloaded slot pays once', async () => {
    await careerAt(5);
    offerRoundabout();
    send(ace().id);
    const { fees, off: quiet } = listen();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    registerTickHook('boom', TICK_ORDER.ladder, () => { throw new Error('boom'); }, { trials: true });
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    off();
    if (match) bus.emit('match:finished', { fixture: match.fixture, result: { homeScore: 24, awayScore: 0, events: [], injuries: [],
      weather: 'clear', momentumTimeline: [], stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } } });
    expect(failedIntervalProblem()).not.toBeNull();
    expect(missions().out).not.toBeNull();
    expect(missions().log).toEqual([]);
    expect(fees).toEqual([]);
    unregisterTickHook('boom');
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the career');
    loadState(reloaded.state);
    playWeek();
    expect(missions().out).toBeNull();
    expect(missions().log).toHaveLength(1);
    playWeek();
    expect(missions().log).toHaveLength(1);
    expect(fees.map(f => f.delta)).toEqual([3000]);
    quiet();
  });
});

describe('while he is away', () => {
  it('he can\'t be sold, released or drilled; nobody else is held back, as there is no cover rule', async () => {
    await careerAt(6);
    testMission({ weeks: 2 });
    offerRoundabout();
    const goer = ace();
    send(goer.id);
    for (const week of [6, 7]) {
      expect(getState().week).toBe(week);
      const s = getState();
      expect(campDisposalProblem(s, goer.id)).toBe('This player is away at Open the New Roundabout.');
      expect(quotePlayerSale(s, goer.id)).toMatchObject({ ok: false, reason: 'assignment' });
      expect(releasePlayer(s, goer.id)).toMatchObject({ ok: false, reason: 'assignment' });
      expect(drillCandidates(drillClub(s), 'chaseTheUte').find(c => c.player.id === goer.id)!.block).toBe('away');
      // There is no cover rule (4 Dec 2026): with everyone else fit bar one crock, any of them may leave.
      const others = s.squad.filter(p => p.id !== goer.id);
      const crock = others[others.length - 1]!;
      const tight: GameState = { ...s, squad: s.squad.map(p => p.id === crock.id ? { ...p, injuredWeeks: 9 }
        : { ...p, injuredWeeks: 0, suspendedWeeks: 0 }) };
      expect(campDisposalProblem(tight, others[0]!.id)).toBeNull();
      expect(quotePlayerSale(tight, others[0]!.id)).not.toMatchObject({ ok: false, reason: 'assignment' });
      // An injured man's leaving breaks nothing.
      expect(campDisposalProblem(tight, crock.id)).toBeNull();
      playWeek();
    }
    expect(campDisposalProblem(getState(), goer.id)).toBeNull();
    expect(drillCandidates(drillClub(getState()), 'chaseTheUte').find(c => c.player.id === goer.id)!.block).not.toBe('away');
  });
});

describe('call home', () => {
  it('brings him back for the next match with nothing, and the Electrolytes stay spent', async () => {
    await careerAt(6);
    testMission({ weeks: 2, cost: { smarts: 5 } });
    setState({ clubLoop: { ...getState().clubLoop, smarts: 10 } });
    offerRoundabout();
    const goer = ace();
    send(goer.id);
    expect(getState().clubLoop.smarts).toBe(5);
    playWeek();
    expect(getState().week).toBe(7);
    const smarts = getState().clubLoop.smarts;
    const { lines, fees, off } = listen();
    const preview = captureCallHomePreview();
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview).toMatchObject({ playerId: goer.id, smartsPaid: 5, backWeek: 7, weeksToGo: 1 });
    const done = confirmCallHome(preview.preview);
    expect(done.ok).toBe(true);
    expect(confirmCallHome(preview.preview)).toMatchObject({ ok: false, reason: 'none' });
    const receipt: MissionReceipt = { missionId: 'roundabout', playerId: goer.id, playerName: goer.name, season: getState().season,
      leftAt: 5, backAt: 6, calledHome: true, reward: null };
    expect(missions()).toMatchObject({ out: null, log: [receipt] });
    expect(saved().clubLoop.missions).toEqual(missions());
    expect(validateInput(saved() as never, saved().version)).toBeNull();
    expect(getState().clubLoop.smarts).toBe(smarts);
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(false);
    expect(lines).toEqual([missionCalledHomeText(receipt)]);
    expect(lines[0]).toBe(`Open the New Roundabout: ${goer.name} is back before the ribbon's cut. The council keeps its fee and its sausage roll.`);
    expect(onSheet(nextMatch())).toContain(goer.id);
    expect(fees).toEqual([]);
    expect(missions().log).toEqual([receipt]);
    off();
  });
});

describe('a career that sends nobody', () => {
  it('plays the same matches as one that sent a player and called him home before kick-off', async () => {
    await careerAt(5);
    offerRoundabout();
    const start = clone(getState());
    const results = (): unknown => {
      const s = getState();
      return { rng: s.rngSeed, money: s.money, squad: s.squad.map(p => [p.id, p.xp, p.level, p.injuredWeeks]),
        fixtures: s.competitions!.instances.flatMap(i => i.fixtures.filter(f => f.result).map(f => [f.id, f.result!.homeScore, f.result!.awayScore])) };
    };
    advanceWeeks(6);
    const nobody = results();
    loadState(start);
    send(ace().id);
    const back = missionNow.callHome();
    expect(back.ok).toBe(true);
    advanceWeeks(6);
    expect(results()).toEqual(nobody);
    expect(missions().log).toMatchObject([{ calledHome: true, reward: null }]);
  }, 30_000);
});
