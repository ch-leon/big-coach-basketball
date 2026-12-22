import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
// tests/systems/matchWorker.test.ts — the player's fast-forwarded match in the Worker
// (N10.3). The tests have no Worker, so a stub plays the jobs exactly as
// matchWorker.ts does (runMatch on each job, results back in a later task): an
// async advance that holds each match week for it must end in the same state,
// byte for byte, as one that plays in place; a failing Worker falls back in place.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { getState, setState } from '../../src/core/state';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks, registerTickHook, resumeWeek, TICK_ORDER, weekHeld, withFastForward } from '../../src/core/time';
import { advanceUntil } from '../../src/core/advance';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import { registerAllSystems } from '../../src/qa/soak';
import { runMatch } from '../../src/match/league/match';
import { teamSheetFromRival } from '../../src/match/league/sheets';
import { MatchFallbackError, matchSimulationPending, playMatchesInWorker, type MatchJob, type MatchLane } from '../../src/systems/matchJobs';

type Mode = 'play' | 'error' | 'first-silent';
const g = globalThis as { Worker?: unknown; window?: unknown };
let posted = 0;
let built = 0;

/** A Worker that plays its jobs as matchWorker.ts does, one task later (or fails, or the first one built never answers). */
function stubWorker(mode: Mode): void {
  g.window ??= {};
  g.Worker = class {
    readonly silent = mode === 'first-silent' && built === 0;
    constructor() { built++; }
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    postMessage(jobs: MatchJob[]): void {
      posted++;
      if (this.silent) return;
      const copy = structuredClone(jobs);
      setTimeout(() => {
        if (mode === 'error') this.onerror?.();
        else this.onmessage?.({ data: structuredClone(copy.map((j) => runMatch(j.home, j.away, j.opts))) });
      }, 0);
    }
    terminate(): void {}
  };
}

function newGame(seed: number): void {
  bus.clear();
  clearTickHooks();
  clearSeasonHooks();
  clearHeldWeek();
  createNewGame('Worker FC', seed);
  initLeague(getState());
  registerAllSystems();
}

afterEach(() => {
  delete g.Worker;
  delete g.window;
  posted = 0;
  built = 0;
  clearHeldWeek();
});

/** Four fast-forwarded weeks through the async advance; the state after them. */
async function fourWeeks(seed: number): Promise<string> {
  newGame(seed);
  const run = await advanceUntil({ kind: 'weeks', weeks: 4 }, async () => {});
  expect(run.weeksPlayed).toBeGreaterThan(0);
  return JSON.stringify({ ...getState(), rngSeed: getState().rngSeed, weeks: run.weeksPlayed });
}

describe('the fast-forwarded match in the Worker (N10.3)', () => {
  it('counts only outstanding skip and background results, including the failure path', async () => {
    stubWorker('play');
    expect(matchSimulationPending()).toBe(false);
    const first = playMatchesInWorker([], 1000, 'skip');
    const second = playMatchesInWorker([], 1000, 'background');
    expect(matchSimulationPending()).toBe(true);
    await first;
    expect(matchSimulationPending()).toBe(true);
    await second;
    expect(matchSimulationPending()).toBe(false);
    stubWorker('error');
    await playMatchesInWorker([], 1000, 'skip');
    expect(matchSimulationPending()).toBe(false);
  });

  it("the Worker's result equals runMatch in place, byte for byte, on 20 seeds", () => {
    createNewGame('Clone', 1);
    initLeague(getState());
    const clubs = getState().league.clubs.filter((c) => c.id !== PLAYER_ID);
    for (let seed = 1; seed <= 20; seed++) {
      const home = teamSheetFromRival(clubs[seed % clubs.length]!);
      const away = teamSheetFromRival(clubs[(seed + 3) % clubs.length]!);
      const opts = { seed: seed * 7919, weather: 'clear' as const };
      const here = runMatch(home, away, opts);
      // What crosses the Worker boundary is a structured clone of the sheets and of the result.
      const there = structuredClone(runMatch(structuredClone(home), structuredClone(away), structuredClone(opts)));
      expect(JSON.stringify(there)).toBe(JSON.stringify(here));
    }
  }, 120_000);

  it('an async advance that plays each match in the Worker ends exactly where one in place does', async () => {
    const inPlace = await fourWeeks(31);
    stubWorker('play');
    const viaWorker = await fourWeeks(31);
    expect(posted).toBeGreaterThan(0);
    expect(viaWorker).toBe(inPlace);
  }, 120_000);

  it('a failing Worker: the match is played here, the same state', async () => {
    const inPlace = await fourWeeks(47);
    stubWorker('error');
    const fallback = await fourWeeks(47);
    expect(posted).toBeGreaterThan(0);
    expect(fallback).toBe(inPlace);
  }, 120_000);

  it('playMatchesInWorker without a Worker plays in place', async () => {
    createNewGame('Here', 2);
    initLeague(getState());
    const [a, b] = getState().league.clubs.filter((c) => c.id !== PLAYER_ID);
    const job: MatchJob = { home: teamSheetFromRival(a!), away: teamSheetFromRival(b!), opts: { seed: 5 } };
    stubWorker('error');
    expect(await playMatchesInWorker([job], 60_000)).toEqual([runMatch(job.home, job.away, job.opts)]);
  }, 60_000);
});

describe('one worker for the session (N10.3)', () => {
  const jobsFor = (seed: number): MatchJob[] => {
    const [a, b] = getState().league.clubs.filter((c) => c.id !== PLAYER_ID);
    return [{ home: teamSheetFromRival(a!), away: teamSheetFromRival(b!), opts: { seed } }];
  };

  it('requests share one worker and each gets its own answer, in order', async () => {
    createNewGame('Shared', 6);
    initLeague(getState());
    stubWorker('play');
    const [x, y] = await Promise.all([playMatchesInWorker(jobsFor(11), 60_000), playMatchesInWorker(jobsFor(12), 60_000)]);
    expect(built).toBe(1);
    expect(x).toEqual(jobsFor(11).map((j) => runMatch(j.home, j.away, j.opts)));
    expect(y).toEqual(jobsFor(12).map((j) => runMatch(j.home, j.away, j.opts)));
    await playMatchesInWorker(jobsFor(13), 60_000);
    expect(built).toBe(1);
  }, 60_000);

  it('fast-forward reuses the player worker after a completed Skip', async () => {
    newGame(31);
    stubWorker('play');
    await playMatchesInWorker(jobsFor(11), 60_000, 'skip');
    const run = await advanceUntil({ kind: 'weeks', weeks: 4 }, async () => {});
    expect(run.weeksPlayed).toBeGreaterThan(0);
    expect(posted).toBeGreaterThan(1);
    expect(built).toBe(1);
  }, 60_000);

  it('a worker that fails is dropped: its request is played here and the next one gets a new worker', async () => {
    createNewGame('Shared', 7);
    initLeague(getState());
    stubWorker('error');
    expect(await playMatchesInWorker(jobsFor(21), 60_000)).toEqual(jobsFor(21).map((j) => runMatch(j.home, j.away, j.opts)));
    stubWorker('play');
    await playMatchesInWorker(jobsFor(22), 60_000);
    expect(built).toBe(2);
  }, 60_000);

  it("a Skip has its own lane (N10.4): it doesn't wait behind a rival round still being played", async () => {
    createNewGame('Shared', 8);
    initLeague(getState());
    stubWorker('first-silent');
    const rivals = playMatchesInWorker(jobsFor(31), 60_000);
    const late = new Promise<'waited'>((r) => setTimeout(() => r('waited'), 5_000));
    const skip = await Promise.race([playMatchesInWorker(jobsFor(32), 60_000, 'skip'), late]);
    expect(skip).toEqual(jobsFor(32).map((j) => runMatch(j.home, j.away, j.opts)));
    expect(built).toBe(2);
    void rivals;
  }, 60_000);
});

describe('worker fallback failures (W1)', () => {
  const jobsFor = (seed: number): MatchJob[] => {
    const [a, b] = getState().league.clubs.filter((c) => c.id !== PLAYER_ID);
    return [{ home: teamSheetFromRival(a!), away: teamSheetFromRival(b!), opts: { seed } }];
  };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([
    ['background', 'error'],
    ['skip', 'error'],
    ['background', 'timeout'],
    ['skip', 'timeout'],
  ] as const)('%s lane settles neighbours after local fallback throws on %s', async (lane: MatchLane, failure: 'error' | 'timeout') => {
    vi.useFakeTimers();
    createNewGame('Fallback', 10);
    initLeague(getState());
    const resultBySeed = new Map([41, 42, 43].map((seed) => {
      const job = jobsFor(seed)[0]!;
      return [seed, runMatch(job.home, job.away, job.opts)] as const;
    }));
    const warmupJob = jobsFor(40)[0]!;
    const warmupResult = runMatch(warmupJob.home, warmupJob.away, warmupJob.opts);
    g.window = {};
    g.Worker = class {
      onerror: (() => void) | null = null;
      onmessage: ((e: { data: unknown }) => void) | null = null;
      postMessage(): void { setTimeout(() => this.onmessage?.({ data: [warmupResult] }), 0); }
      terminate(): void {}
    };
    const warmup = playMatchesInWorker([warmupJob], 1_000, lane);
    await vi.advanceTimersByTimeAsync(0);
    await warmup;

    let posts = 0;
    let worker!: { onerror: (() => void) | null; onmessage: ((e: { data: unknown }) => void) | null };
    g.Worker = class {
      onerror: (() => void) | null = null;
      onmessage: ((e: { data: unknown }) => void) | null = null;
      constructor() { worker = this; }
      postMessage(jobs: MatchJob[]): void {
        const result = structuredClone(jobs.map((job) => resultBySeed.get(job.opts.seed!)!));
        posts++;
        setTimeout(() => this.onmessage?.({ data: result }), failure === 'timeout' && posts <= 2 ? 2_000 : 100);
      }
      terminate(): void {}
    };
    const original = new Error(`local ${lane} failure`);
    const realRunMatch = runMatch;
    const play = vi.spyOn(await import('../../src/match/league/match'), 'runMatch')
      .mockImplementationOnce(() => { throw original; })
      .mockImplementation((home, away, opts) => realRunMatch(home, away, opts));
    const first = playMatchesInWorker(jobsFor(41), 1_000, lane);
    const second = playMatchesInWorker(jobsFor(42), 1_000, lane);
    const outcomes = ['pending', 'pending'];
    let firstError: unknown;
    let secondResult: unknown;
    void first.then(() => { outcomes[0] = 'ok'; }, (error: unknown) => { firstError = error; outcomes[0] = 'error'; });
    void second.then((result) => { secondResult = result; outcomes[1] = 'ok'; }, () => { outcomes[1] = 'error'; });

    if (failure === 'error') {
      try { worker.onerror?.(); } catch { /* The original bug escaped the worker callback. */ }
    } else {
      try { await vi.advanceTimersByTimeAsync(1_000); } catch { /* The original bug escaped the timeout callback. */ }
    }
    await Promise.resolve();

    expect(outcomes).toEqual(['error', 'ok']);
    expect(firstError).toBeInstanceOf(MatchFallbackError);
    expect((firstError as MatchFallbackError).cause).toBe(original);
    expect(secondResult).toEqual(jobsFor(42).map((job) => runMatch(job.home, job.away, job.opts)));
    expect(vi.getTimerCount()).toBe(2); // Only the deliberately delayed, abandoned worker replies remain.

    // A reply from the abandoned worker must not consume a later request.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(secondResult).toEqual(jobsFor(42).map((job) => runMatch(job.home, job.away, job.opts)));
    const next = playMatchesInWorker(jobsFor(43), 1_000, lane);
    await vi.advanceTimersByTimeAsync(100);
    await expect(next).resolves.toEqual(jobsFor(43).map((job) => runMatch(job.home, job.away, job.opts)));
    expect(play).toHaveBeenCalled();
  }, 30_000);

  it.each(['constructor', 'postMessage'] as const)('rejects a failed %s fallback and allows a later request on a new worker', async (failure) => {
    vi.useFakeTimers();
    createNewGame('Fallback setup', 11);
    initLeague(getState());
    const job52 = jobsFor(52)[0]!;
    const result52 = runMatch(job52.home, job52.away, job52.opts);
    const realRunMatch = runMatch;
    const original = new Error(`local ${failure} failure`);
    vi.spyOn(await import('../../src/match/league/match'), 'runMatch')
      .mockImplementationOnce(() => { throw original; })
      .mockImplementation((home, away, opts) => realRunMatch(home, away, opts));
    g.window = {};
    g.Worker = class {
      onerror: (() => void) | null = null;
      onmessage: ((e: { data: unknown }) => void) | null = null;
      constructor() { if (failure === 'constructor') throw new Error('worker unavailable'); }
      postMessage(): void { if (failure === 'postMessage') throw new Error('clone failed'); }
      terminate(): void {}
    };

    const failed = playMatchesInWorker(jobsFor(51), 1_000);
    await expect(failed).rejects.toMatchObject({ name: 'MatchFallbackError', cause: original });
    expect(vi.getTimerCount()).toBe(0);

    g.Worker = class {
      onerror: (() => void) | null = null;
      onmessage: ((e: { data: unknown }) => void) | null = null;
      postMessage(jobs: MatchJob[]): void {
        const result = structuredClone(jobs.map(() => result52));
        setTimeout(() => this.onmessage?.({ data: result }), 0);
      }
      terminate(): void {}
    };
    const nextJobs = jobsFor(52);
    const next = playMatchesInWorker(nextJobs, 1_000);
    await vi.advanceTimersByTimeAsync(0);
    await expect(next).resolves.toEqual(nextJobs.map((job) => realRunMatch(job.home, job.away, job.opts)));
  });
});

describe('holds under fast-forward (N10.3)', () => {
  it('a fast-forwarded week can hold only when the caller allows it', () => {
    bus.clear();
    clearTickHooks();
    clearSeasonHooks();
    createNewGame('Hold', 3);
    const seen: boolean[] = [];
    registerTickHook('probe', TICK_ORDER.match, (ctx) => void seen.push(ctx.hold !== undefined));
    withFastForward(() => advanceWeek());
    withFastForward(() => advanceWeek(), { holds: true });
    expect(seen).toEqual([false, true]);
    setState({});
  });

  it('a held fast-forwarded week stays held until resumed, and keeps fastForward for the rest of it', () => {
    bus.clear();
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
    createNewGame('Hold', 4);
    const later: boolean[] = [];
    registerTickHook('holder', TICK_ORDER.match, (ctx) => ctx.hold?.());
    registerTickHook('after', TICK_ORDER.ladder, (ctx) => void later.push(ctx.fastForward));
    const week = getState().week;
    withFastForward(() => advanceWeek(), { holds: true });
    expect(weekHeld()).toBe(true);
    expect(getState().week).toBe(week);
    expect(later).toEqual([]);
    resumeWeek(); // outside withFastForward, as the Worker's answer is
    expect(weekHeld()).toBe(false);
    expect(later).toEqual([true]);
    expect(getState().week).toBe(week + 1);
  });
});
