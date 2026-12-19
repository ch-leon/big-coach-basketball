// The named plays reproduced here were found on seeds played on the 100m field.
import '../helpers/stagedReplay';
import '../helpers/onField100';
import { BEFORE_RUNNING_LINES } from '../helpers/runningLines';
import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
// tests/systems/liveMatch.test.ts — live matches (BAK-207; every match since the
// Phase 4 switch-over) with the result at full time (coach calls #73,
// docs/specs/coach-calls.md §5): matchday holds the week at kick-off and hands the
// Match scene the seed; the match the scene plays (a Runner on the LiveSim and
// a MatchRecorder, as LivePlayback builds it) is the result, applied with the
// rest of the week at 'match:finished'. With no calls it equals runMatch on
// that seed. A killed app resumes the same match with its calls. Fast-forward
// still plays headless, and a whole season plays end to end.
import { describe, it, expect, beforeEach, afterEach, onTestFinished } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';
import { exportSave, __setStorage, save } from '../../src/core/save';
import { bus, type LiveMatchData } from '../../src/core/events';
import { getState, newCardWeek, setState, type Fixture } from '../../src/core/state';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearTickHooks, clearSeasonHooks, weekHeld } from '../../src/core/time';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { isLiveMatchRecord, LIVE_MATCH_SAVE_SECONDS, LIVE_MATCH_SAVE_TICKS, liveMatchSaveDue, liveMatchSameRules, readLiveMatch, writeLiveMatch } from '../../src/systems/liveMatchRecord';
import { MATCH_RESTARTED_TEXT, playerMatchPending, resumePlayerMatch } from '../../src/systems/matchday';
import { advanceUntil } from '../../src/core/advance';
import { MATCH_STILL_ON_TEXT } from '../../src/ui/hud';
import { MatchRecorder, runMatch } from '../../src/match/league/match';
import { Runner } from '../../src/match/core/engine';
import { LiveSim, type PlanInput } from '../../src/match/league/live';
import type { TeamTactics } from '../../src/match/league/presets';
import type { CallInput } from '../../src/match/league/calls';
import { FULLBACK, KICKER, PROP } from '../../src/match/league/roles';
import { NINES } from '../../src/match/league/rules';
import { initLiveState, reduceEvent } from '../../src/ui/screens/matchOverlay';
import { SEASON_ROUNDS } from '../../src/config';
import type { MatchResult, TeamSheet } from '../../src/sim/events';

/** The options the Match scene plays: weather, the edge, the rival's coach and his break rule. */
function asPlayed(live: LiveMatchData) {
  return {
    weather: live.weather,
    ...(live.scuffles ? {scuffles:live.scuffles} : {}),
    ...(live.injuryRate !== undefined ? { injuryRate: live.injuryRate } : {}),
    ...(live.difficultyEdge ? { difficultyEdge: live.difficultyEdge } : {}),
    ...(live.aiCoach?.length ? { aiCoach: live.aiCoach } : {}),
    ...(live.breakRuleSides?.length ? { breakRuleSides: live.breakRuleSides } : {}),
    ...(live.goldenPoint ? { goldenPoint: true } : {}),
  };
}

interface Started {
  fixture: Fixture;
  sim?: MatchResult;
  home: TeamSheet;
  away: TeamSheet;
  live?: LiveMatchData;
}

function newGame(seed: number): void {
  clearTickHooks();
  clearSeasonHooks();
  clearHeldWeek();
  createNewGame('Tester', seed);
  initLeague(getState());
  registerPlayerMatchSystem();
}

/**
 * Play the match the way the Match scene's LivePlayback does: a Runner on the
 * live sim with the calls list, recording the result; optionally the player's
 * coach calls `call` whenever he may. Stops at `stopAt` (a killed app) or full time.
 */
function watch(
  s: Started,
  call?: Omit<CallInput, 'tick'>,
  stopAt = Infinity,
  plan?: { side: 'home' | 'away'; tactics: TeamTactics },
  stopWhen?: (sim: LiveSim) => boolean,
): { result: MatchResult | null; calls: CallInput[]; plans: PlanInput[]; tick: number } {
  const live = s.live!;
  const calls = live.calls ?? [];
  const plans = live.plans ?? [];
  const rec = new MatchRecorder({ home: s.home.clubId, away: s.away.clubId });
  const r = new Runner((seed) => new LiveSim(s.home, s.away, seed, { ...asPlayed(live), calls, plans }), live.seed);
  r.onEvents = (events) => rec.add(events, r.cur);
  r.onStep = () => rec.clock((r.current as LiveSim).matchSeconds);
  while (!r.finished && r.tick < stopAt && !stopWhen?.(r.current as LiveSim)) {
    const sim = r.current as LiveSim;
    if (call && r.tick >= (live.resumeAt ?? 0) && (call.call === 'scrum-delegate'
      ? sim.scrumOffer?.side === call.side : call.call !== 'specials-held' && call.call !== 'specials-auto' && sim.callRefusal(call.side, call.call, call.play) === null)) {
      calls.push({ tick: r.tick + 1, ...call });
      live.onProgress?.(calls, r.tick, plans);
    }
    // The coach changes the plan at half-time (N11), once.
    if (plan && r.tick >= (live.resumeAt ?? 0) && sim.phaseKind === 'half-time' && plans.length === 0) {
      plans.push({ tick: r.tick + 1, side: plan.side, tactics: plan.tactics });
      live.onProgress?.(calls, r.tick, plans);
    }
    r.step();
  }
  if (!r.finished) {
    live.onProgress?.(calls, r.tick, plans);
    return { result: null, calls, plans, tick: r.tick };
  }
  return { result: rec.result(r.current as LiveSim), calls, plans, tick: r.tick };
}

/** A tiny localStorage for the resume record. */
function fakeStorage(): void {
  const m = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('live match (beta): the match on screen is the match', () => {
  let started: Started[] = [];
  let off: () => void = () => {};
  beforeEach(() => {
    off();
    started = [];
    off = bus.on('match:started', (e) => started.push(e));
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('keeps uncontrolled record and mid-match export bytes free of empty controls', () => {
    fakeStorage();
    const storage = globalThis.localStorage;
    __setStorage(storage);
    try {
      newGame(42);
      save(getState());
      advanceWeek();
      const live = started[0]!.live!;
      expect(live).not.toHaveProperty('controls');
      const initial = readLiveMatch()!;
      expect(initial).not.toHaveProperty('controls');
      expect(storage.getItem('nrl-live-match-1')).toBe(JSON.stringify(initial));
      live.onProgress?.([], 40, [], []);
      const expected = { ...initial, tick: 40 };
      expect(storage.getItem('nrl-live-match-1')).toBe(JSON.stringify(expected));
      const exported = exportSave(getState());
      expect(exported).not.toContain('"controls"');
      expect(JSON.parse(exported).nrlLiveMatch).toEqual(expected);
      const inputs = [{ tick: 41, side: 'home' as const, kind: 'pass-left' as const }];
      live.onProgress?.([], 40, [], inputs);
      expect(readLiveMatch()?.controls).toEqual(inputs);
      expect(live.controls).toEqual(inputs);
      expect(JSON.parse(exportSave(getState())).nrlLiveMatch.controls).toEqual(inputs);
      // Older Labs heads wrote an empty list: reading that record also omits it.
      storage.setItem('nrl-live-match-1', JSON.stringify({ ...expected, controls: [] }));
      expect(exportSave(getState())).toBe(exported);
      expect(writeLiveMatch({ ...expected, controls: [] })).toBe(true);
      expect(storage.getItem('nrl-live-match-1')).toBe(JSON.stringify(expected));
    } finally { __setStorage(null); }
  });

  it('the week holds at kick-off; the watched match is the result, applied with the rest of the week at full time', () => {
    newGame(42);
    const week = getState().week;
    advanceWeek();
    expect(started).toHaveLength(1);
    const s = started[0]!;
    expect(s.sim).toBeUndefined();
    expect(weekHeld()).toBe(true);
    expect(getState().week).toBe(week);
    advanceWeek(); // nothing while the week is held
    expect(started).toHaveLength(1);
    // With no calls, the watched match is runMatch's on that seed.
    const { result } = watch(s);
    const head = runMatch(s.home, s.away, { seed: s.live!.seed, ...asPlayed(s.live!) });
    expect(result).toEqual(head);
    let st = initLiveState();
    for (const ev of result!.events) st = reduceEvent(st, ev, s.home.clubId, NINES.halfMinutes);
    expect([st.homeScore, st.awayScore]).toEqual([result!.homeScore, result!.awayScore]);
    // Full time: the result lands, then the rest of the week.
    bus.emit('match:finished', { fixture: s.fixture, result: result! });
    expect(weekHeld()).toBe(false);
    expect(getState().week).toBe(week + 1);
    const f = getState().league.fixtures.find((x) => x.round === s.fixture.round && x.homeId === s.fixture.homeId)!;
    expect(f.result).toEqual({ homeScore: result!.homeScore, awayScore: result!.awayScore });
  }, 30_000);

  it('the coach’s calls change the match, and the match with its calls is what counts', () => {
    newGame(42);
    advanceWeek();
    const s = started[0]!;
    const side = s.fixture.homeId === PLAYER_ID ? 'home' : 'away';
    const { result, calls } = watch(s, { side, call: 'kick-early' });
    expect(calls.length).toBeGreaterThan(3);
    const plain = runMatch(s.home, s.away, { seed: s.live!.seed, ...asPlayed(s.live!) });
    expect(result!.events).not.toEqual(plain.events);
    expect(runMatch(s.home, s.away, { seed: s.live!.seed, ...asPlayed(s.live!), calls: [...calls] })).toEqual(result);
    bus.emit('match:finished', { fixture: s.fixture, result: result! });
    const f = getState().league.fixtures.find((x) => x.round === s.fixture.round && x.homeId === s.fixture.homeId)!;
    expect(f.result).toEqual({ homeScore: result!.homeScore, awayScore: result!.awayScore });
  }, 30_000);

  it('enables BIFF for fresh fixtures and preserves both legacy and decided records on reload', () => {
    fakeStorage();
    newGame(42);
    const saved = JSON.stringify(getState());
    advanceWeek();
    expect(started[0]!.live!.scuffles).toEqual({mode:'occasional'});
    const record = readLiveMatch()!;
    const reopen = () => {
      clearHeldWeek();
      setState(JSON.parse(saved));
      advanceWeek();
      return started[started.length - 1]!.live!;
    };
    record.tick = 90;
    delete record.scuffles;
    expect(writeLiveMatch(record)).toBe(true);
    expect(reopen().scuffles).toBeUndefined();
    record.scuffles = {mode:'occasional', decision:{tick:80, winner:'away'}};
    expect(writeLiveMatch(record)).toBe(true);
    expect(reopen().scuffles).toEqual(record.scuffles);
  });

  it('a killed app resumes the same match with its calls and chosen playback speed', () => {
    fakeStorage();
    newGame(42);
    setState({ settings: { ...getState().settings, playbackSpeed: 8 } });
    const saved = JSON.stringify(getState()); // the game saves only at a week's end
    advanceWeek();
    const first = started[0]!;
    expect(first.live!.playbackSpeed).toBeUndefined();
    const side = first.fixture.homeId === PLAYER_ID ? 'home' : 'away';
    const cut = watch(first, { side, call: 'shift-left' }, 4000);
    expect(cut.result).toBeNull();
    expect(first.live!.onProgress?.(cut.calls, cut.tick, [], [], 4)).toBe(true);
    const rec = readLiveMatch()!;
    expect(rec.tick).toBe(cut.tick);
    expect(rec.playbackSpeed).toBe(4);
    expect(rec.calls.length).toBeGreaterThan(0);
    // Killed: back to the saved week, advance again — the same match, resumed.
    clearHeldWeek();
    setState(JSON.parse(saved));
    advanceWeek();
    const again = started[1]!;
    expect(getState().settings.playbackSpeed).toBe(8);
    expect(again.live!.seed).toBe(first.live!.seed);
    expect(again.live!.resumeAt).toBe(cut.tick);
    expect(again.live!.playbackSpeed).toBe(4);
    expect(again.live!.calls).toEqual(rec.calls);
    const done = watch(again, { side, call: 'shift-left' });
    // Straight through with the same calls gives the same full time.
    const straight = runMatch(first.home, first.away, { seed: first.live!.seed, ...asPlayed(first.live!), calls: [...done.calls] });
    expect(done.result).toEqual(straight);
    bus.emit('match:finished', { fixture: again.fixture, result: done.result! });
    expect(readLiveMatch()).toBeNull();
  }, 60_000);

  it.each([
    { play: 'cut-out-winger', seed: 2 },
    { play: 'offload', seed: 1 },
  ] as const)('reproduces a named $play carry on watch, skip and reload from a Card Week kickoff', ({ play, seed }) => {
    // Ball-watching (engine revision 32) changes these seeds' matches; the test is about each named carry they contain, so it plays without it.
    onTestFinished(applyTuning({ ...BEFORE_RUNNING_LINES, 'lapse.on': 0 }));
    fakeStorage();
    newGame(seed);
    const state = getState();
    const cutOut = play === 'cut-out-winger';
    const receivers = cutOut ? state.lineup.starters.slice(1, 3) : [state.lineup.starters[FULLBACK]!];
    const passer = state.lineup.starters[cutOut ? KICKER : PROP]!;
    setState({
      cardWeek: newCardWeek(seed),
      ...(cutOut ? { playbook: { owned: ['cut-out-winger'] } } : {
        facilities: [...state.facilities, { id: 'office', defId: 'coachsOffice', x: 0, y: 0, level: 1 }],
      }),
      lineup: { ...state.lineup, plays: cutOut ? ['cut-out-winger'] : [], rotation: 'off' },
      squad: state.squad.map(p => ({ ...p,
        ...(cutOut ? { stats: { ...p.stats, footyIQ: 80 } } : {}),
        traits: p.id === passer ? [{ id: cutOut ? 'playmaker' : 'offloadKing', level: 1 }]
          : receivers.includes(p.id) ? [{ id: 'jets', level: 1 }] : p.traits,
      })),
    });
    const saved = JSON.stringify(getState());
    advanceWeek();
    const first = started[0]!;
    const side = first.fixture.homeId === PLAYER_ID ? 'home' : 'away';
    const call = cutOut ? { call: 'set-play', play } as const : { call: 'offload' } as const;
    if (!cutOut) expect(first.live!.unlockedCalls).toContain(call.call);
    const shown = watch(first, { side, ...call });
    const carry = shown.result!.events.find(e => e.cardWeekPlay?.matched && e.cardWeekPlay.outcome === 'carry');
    expect(carry?.cardWeekPlay).toMatchObject({
      play, passer: { name: state.squad.find(p => p.id === passer)!.name },
      receiver: { name: expect.any(String) }, metres: expect.any(Number),
    });
    expect(receivers.map(id => state.squad.find(p => p.id === id)!.name)).toContain(carry!.cardWeekPlay!.receiver!.name);
    if (!cutOut) expect(carry!.cardWeekPlay!.metres).toBe(6);
    const rec = readLiveMatch()!;
    expect(rec.tick).toBeGreaterThan(0);
    expect(rec.tick).toBeLessThan(shown.tick);
    expect(rec.calls).toEqual(shown.calls);
    expect(rec.sheets?.[side].cardWeekPairings).toBe(true);
    const skipped = runMatch(first.home, first.away, { ...asPlayed(first.live!), seed: rec.seed, calls: rec.calls });
    expect(skipped).toEqual(shown.result);

    clearHeldWeek();
    setState(JSON.parse(saved));
    advanceWeek();
    const resumed = started[1]!;
    expect(resumed.live!.resumeAt).toBe(rec.tick);
    expect(resumed.live!.calls).toEqual(shown.calls);
    expect(watch(resumed).result).toEqual(shown.result);
  }, 60_000);

  it('a mid-match save from the old halves restarts from the kick-off', () => {
    fakeStorage();
    newGame(42);
    const saved = JSON.stringify(getState());
    advanceWeek();
    const first = started[0]!;
    expect(readLiveMatch()!.halfMinutes).toBe(NINES.halfMinutes);
    expect(liveMatchSameRules(readLiveMatch()!)).toBe(true);
    // A v19 record of this match: a tick in, and no half length.
    const old = { ...readLiveMatch()! };
    delete old.halfMinutes;
    writeLiveMatch({ ...old, tick: 800, calls: [{ tick: 10, side: 'home', call: 'hit-up' }] });
    expect(liveMatchSameRules(readLiveMatch()!)).toBe(false);
    clearHeldWeek();
    setState(JSON.parse(saved));
    const notes: string[] = [];
    const offNote = bus.on('ui:notify', ({ text }) => notes.push(text));
    advanceWeek();
    offNote();
    const again = started[1]!;
    expect(again.live!.seed).toBe(first.live!.seed);
    expect(again.live!.resumeAt).toBeUndefined();
    expect(again.live!.calls).toEqual([]);
    expect(notes).toContain(MATCH_RESTARTED_TEXT);
    expect(readLiveMatch()).toMatchObject({ tick: 0, halfMinutes: NINES.halfMinutes, calls: [] });
  });

  it('the periodic save falls due every two seconds of match time and not before', () => {
    expect(LIVE_MATCH_SAVE_SECONDS).toBe(2);
    expect(LIVE_MATCH_SAVE_TICKS).toBe(40);
    expect(liveMatchSaveDue(39, 0)).toBe(false);
    expect(liveMatchSaveDue(40, 0)).toBe(true);
    expect(liveMatchSaveDue(79, 40)).toBe(false);
    expect(liveMatchSaveDue(80, 40)).toBe(true);
  });

  it('a kill between coach calls resumes from the last periodic save, at most one interval behind, and matches playing straight through', () => {
    fakeStorage();
    newGame(42);
    const saved = JSON.stringify(getState());
    advanceWeek();
    const first = started[0]!;
    const live = first.live!;
    const calls = live.calls ?? [];
    const plans = live.plans ?? [];
    const r = new Runner((seed) => new LiveSim(first.home, first.away, seed, { ...asPlayed(live), calls, plans }), live.seed);
    let last = 0;
    // Past one write, short of the next: the ticks after the write are what a kill loses.
    const stopAt = LIVE_MATCH_SAVE_TICKS + 15;
    while (!r.finished && r.tick < stopAt) {
      r.step();
      if (liveMatchSaveDue(r.tick, last)) {
        live.onProgress?.(calls, r.tick, plans);
        last = r.tick;
      }
    }
    expect(r.tick).toBe(stopAt);
    expect(last).toBe(LIVE_MATCH_SAVE_TICKS);
    const rec = readLiveMatch()!;
    expect(rec.tick).toBe(LIVE_MATCH_SAVE_TICKS);
    expect(rec.calls).toEqual([]);
    expect(stopAt - rec.tick).toBeLessThan(LIVE_MATCH_SAVE_TICKS);
    clearHeldWeek();
    setState(JSON.parse(saved));
    advanceWeek();
    const again = started[1]!;
    expect(again.live!.seed).toBe(first.live!.seed);
    expect(again.live!.resumeAt).toBe(LIVE_MATCH_SAVE_TICKS);
    expect(again.live!.calls).toEqual([]);
    const done = watch(again);
    const straight = runMatch(first.home, first.away, { seed: first.live!.seed, ...asPlayed(first.live!) });
    expect(done.result).toEqual(straight);
    bus.emit('match:finished', { fixture: again.fixture, result: done.result! });
    expect(readLiveMatch()).toBeNull();
    expect(playerMatchPending()).toBe(false);
  }, 60_000);

  it('Save & exit leaves the week held, and resuming continues the same match with the same sheets and calls', () => {
    fakeStorage();
    newGame(42);
    const week = getState().week;
    advanceWeek();
    const first = started[0]!;
    const side = first.fixture.homeId === PLAYER_ID ? 'home' : 'away';
    const cut = watch(first, { side, call: 'shift-left' }, 80);
    expect(cut.result).toBeNull();
    expect(weekHeld()).toBe(true);
    expect(playerMatchPending()).toBe(true);
    expect(getState().week).toBe(week);
    // The week tick itself still refuses a held week, so nothing can skip the match.
    advanceWeek();
    expect(started).toHaveLength(1);
    expect(getState().week).toBe(week);
    expect(resumePlayerMatch()).toBe(true);
    expect(started).toHaveLength(2);
    const again = started[1]!;
    expect(again.live!.seed).toBe(first.live!.seed);
    expect(again.live!.resumeAt).toBe(cut.tick);
    expect(again.live!.calls).toEqual(cut.calls);
    expect(again.home).toBe(first.home);
    expect(again.away).toBe(first.away);
    const done = watch(again, { side, call: 'shift-left' });
    const straight = runMatch(first.home, first.away, { seed: first.live!.seed, ...asPlayed(first.live!), calls: [...done.calls] });
    expect(done.result).toEqual(straight);
    bus.emit('match:finished', { fixture: again.fixture, result: done.result! });
    expect(readLiveMatch()).toBeNull();
    expect(playerMatchPending()).toBe(false);
    expect(weekHeld()).toBe(false);
    expect(getState().week).toBe(week + 1);
  }, 60_000);

  it('a full storage does not claim the record was written, and the previous record stays', () => {
    fakeStorage();
    newGame(42);
    advanceWeek();
    const live = started[0]!.live!;
    expect(readLiveMatch()!.tick).toBe(0);
    const storage = (globalThis as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage;
    storage.setItem = () => { throw new Error('full'); };
    expect(writeLiveMatch({ ...readLiveMatch()!, tick: 40 })).toBe(false);
    expect(live.onProgress?.(live.calls ?? [], 80, live.plans ?? [])).toBe(false);
    // The kick-off record is still what a reload would resume.
    expect(readLiveMatch()!.tick).toBe(0);
    expect(playerMatchPending()).toBe(true);
    expect(weekHeld()).toBe(true);
    // The match can still be finished; the failed write did not trap the week.
    bus.emit('match:finished', {
      fixture: started[0]!.fixture,
      result: {
        homeScore: 0, awayScore: 0, events: [], injuries: [],
        stats: { possession: [0, 0], tackles: [0, 0], errors: [0, 0], tries: [0, 0] },
        weather: live.weather, momentumTimeline: [],
      },
    });
    expect(weekHeld()).toBe(false);
    expect(playerMatchPending()).toBe(false);
  });

  it('a corrupt record is ignored, and Resume still continues the parked match', () => {
    fakeStorage();
    newGame(42);
    advanceWeek();
    const first = started[0]!;
    const side = first.fixture.homeId === PLAYER_ID ? 'home' : 'away';
    const cut = watch(first, { side, call: 'shift-left' }, 80);
    expect(readLiveMatch()!.tick).toBe(cut.tick);
    expect(isLiveMatchRecord({ season: 1, week: 1, seed: 1 })).toBe(false);
    (globalThis as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage.setItem('nrl-live-match-1', '{');
    expect(readLiveMatch()).toBeNull();
    expect(playerMatchPending()).toBe(true);
    expect(resumePlayerMatch()).toBe(true);
    const again = started[1]!;
    expect(again.live!.resumeAt).toBe(cut.tick);
    expect(again.live!.calls).toEqual(cut.calls);
    expect(again.live!.seed).toBe(first.live!.seed);
  });

  it('a record missing its calls does not throw when the week starts again', () => {
    fakeStorage();
    newGame(42);
    const saved = JSON.stringify(getState());
    advanceWeek();
    clearHeldWeek();
    setState(JSON.parse(saved));
    (globalThis as { localStorage: { setItem: (k: string, v: string) => void } }).localStorage.setItem(
      'nrl-live-match-1',
      JSON.stringify({ season: getState().season, week: getState().week, seed: started[0]!.live!.seed }),
    );
    expect(readLiveMatch()).toBeNull();
    expect(() => advanceWeek()).not.toThrow();
    expect(started).toHaveLength(2);
    expect(started[1]!.live!.resumeAt).toBeUndefined();
    expect(started[1]!.live!.calls).toEqual([]);
  });

  it('fast-forward does not skip a parked match or wait on it', async () => {
    fakeStorage();
    newGame(42);
    const week = getState().week;
    advanceWeek();
    expect(playerMatchPending()).toBe(true);
    const run = await advanceUntil({ kind: 'weeks', weeks: 4 }, async () => {});
    expect(run.weeksPlayed).toBe(0);
    expect(run.stop).toEqual({ kind: 'stopped', text: MATCH_STILL_ON_TEXT });
    expect(getState().week).toBe(week);
    expect(weekHeld()).toBe(true);
    expect(started).toHaveLength(1);
  });

  it('a change of plan at half-time (N11) changes the match, and the match with its plan is what counts', () => {
    newGame(42);
    advanceWeek();
    const s = started[0]!;
    const side = s.fixture.homeId === PLAYER_ID ? 'home' : 'away';
    const { result, plans } = watch(s, undefined, Infinity, { side: side as 'home' | 'away', tactics: { attack: 'expansive', defence: 'rush' } });
    expect(plans).toHaveLength(1);
    const opts = { seed: s.live!.seed, ...asPlayed(s.live!) };
    const plain = runMatch(s.home, s.away, opts);
    expect(result!.events).not.toEqual(plain.events);
    // The first half is the same match: the plan comes in at the second half's kick-off.
    // Contract minutes are floored; the half-time event is the authoritative boundary.
    const firstHalf = (r: MatchResult): unknown[] => r.events.slice(0, r.events.findIndex((e) => e.kind === 'half-time'));
    expect(firstHalf(plain).length).toBeGreaterThan(10);
    expect(firstHalf(result!)).toEqual(firstHalf(plain));
    expect(runMatch(s.home, s.away, { ...opts, plans: [...plans] })).toEqual(result);
  }, 30_000);

  it('a killed app resumes after half-time with the plan change already made', () => {
    fakeStorage();
    newGame(42);
    const saved = JSON.stringify(getState());
    advanceWeek();
    const first = started[0]!;
    const side = first.fixture.homeId === PLAYER_ID ? 'home' : 'away';
    const plan = { side: side as 'home' | 'away', tactics: { attack: 'grind', defence: 'compressed' } as TeamTactics };
    // Kill during second-half play, after the plan is applied, at any supported match length.
    const cut = watch(first, undefined, Infinity, plan, (sim) => sim.snapshot().clock?.half === 2 && sim.phaseKind === 'play');
    expect(cut.result).toBeNull();
    const rec = readLiveMatch()!;
    expect(rec.plans).toEqual(cut.plans);
    expect(rec.plans).toHaveLength(1);
    clearHeldWeek();
    setState(JSON.parse(saved));
    advanceWeek();
    const again = started[1]!;
    expect(again.live!.resumeAt).toBe(cut.tick);
    expect(again.live!.plans).toEqual(rec.plans);
    const done = watch(again, undefined, Infinity, plan);
    expect(done.plans).toHaveLength(1);
    const straight = runMatch(first.home, first.away, { seed: first.live!.seed, ...asPlayed(first.live!), plans: [...done.plans] });
    expect(done.result).toEqual(straight);
  }, 60_000);

  it('fast-forward plays headless, and a whole season plays end to end', () => {
    newGame(7);
    const season = getState().season;
    for (let i = 0; i < SEASON_ROUNDS + 8 && getState().season === season; i++) advanceWeeks(1);
    expect(started).toHaveLength(0);
    expect(weekHeld()).toBe(false);
    const mine = getState().league.fixtures.filter((f) => f.round <= SEASON_ROUNDS && (f.homeId === PLAYER_ID || f.awayId === PLAYER_ID));
    expect(mine.length).toBeGreaterThan(0);
    for (const f of mine) expect(f.result).toBeDefined();
  }, 180_000);
});

it('validates optional Labs controls, rejecting malformed timed intents', () => {
  const record = { season: 1, week: 2, round: 1, homeId: 'H', awayId: 'A', seed: 1, calls: [], tick: 20 };
  expect(isLiveMatchRecord(record)).toBe(true);
  expect(isLiveMatchRecord({ ...record, controls: [{ tick: 10, side: 'home', kind: 'kick', aim: { x: 45.1, y: 20 } }] })).toBe(true);
  for (const controls of [null, {}, [{ tick: -1, side: 'home', kind: 'kick' }], [{ tick: 10, side: 'away', kind: 'jump' }], [{ tick: 10, side: 'home', kind: 'kick', aim: { x: NaN, y: 20 } }]]) {
    expect(isLiveMatchRecord({ ...record, controls })).toBe(false);
  }
});
