// src/systems/matchJobs.ts — matches played off the main thread (N9.2, N10.3).
// A job is two sheets and the match options; the answer is runMatch's result.
// Browsers play the jobs in a
// Web Worker for the session (matchWorker.ts), one per lane, in the order asked.
// Node, the tests and the soak play them in place. A worker that fails or stays
// silent past a timeout is dropped and its pending jobs are played here. A post
// that throws plays just that request here.
import matchWorkerUrl from './matchWorker.ts?worker&url';
import type { MatchResult, TeamSheet } from '../sim/events';
import { runMatch, type ClubMatchOptions } from '../match/club/match';

/** One match to play: the sides and the options runMatch takes (all structured-cloneable). */
export interface MatchJob {
  home: TeamSheet;
  away: TeamSheet;
  opts: ClubMatchOptions;
}

/** Play one job here, headless. */
export function playMatchJob(job: MatchJob): MatchResult {
  return runMatch(job.home, job.away, job.opts);
}

/** A worker failed and the deterministic local attempt for its request also failed. */
export class MatchFallbackError extends Error {
  readonly cause: unknown;

  constructor(cause: unknown) {
    super('Local match simulation failed during worker fallback');
    this.name = 'MatchFallbackError';
    this.cause = cause;
  }
}

/** Includes the local attempt for a missing result in a short worker reply. */
export function playMatchFallback(job: MatchJob): MatchResult {
  try {
    return playMatchJob(job);
  } catch (error) {
    throw new MatchFallbackError(error);
  }
}

/** Whether this runtime can play matches in a Web Worker (browsers; not Node or the tests). */
export function canUseWorker(): boolean {
  return typeof Worker !== 'undefined' && typeof window !== 'undefined';
}

/** A request waiting on a lane's worker to answer. */
interface Pending {
  jobs: readonly MatchJob[];
  resolve: (results: MatchResult[]) => void;
  reject: (error: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * The player's Skip and fast-forward jobs share one worker. Rival rounds use the
 * background worker so a Skip never queues behind a rival round (N10.4).
 */
export type MatchLane = 'background' | 'skip';

/** A worker for the session, answering in the order it was asked: replies match the queue's head. */
interface Lane {
  worker: Worker;
  ctor: unknown;
  queue: Pending[];
}

/**
 * One worker per lane for the session (N10.3), so its match sim is loaded once, not
 * every week.
 */
const lanes = new Map<MatchLane, Lane>();

/** Only outstanding results count. Idle workers stay alive between weeks. */
export function matchSimulationPending(): boolean {
  return !!(lanes.get('skip')?.queue.length || lanes.get('background')?.queue.length);
}

/** Drop a lane's worker and play everything it still owes here (it failed or hung). */
function abandonWorker(name: MatchLane, s: Lane): void {
  if (lanes.get(name) !== s) return;
  lanes.delete(name);
  try { s.worker.terminate(); } catch { /* The lane is already abandoned. */ }
  const pending = s.queue.splice(0);
  for (const p of pending) clearTimeout(p.timer);
  for (const p of pending) {
    try {
      p.resolve(p.jobs.map(playMatchFallback));
    } catch (error) {
      p.reject(error);
    }
  }
}

function laneWorker(name: MatchLane): Lane {
  // A different Worker constructor (the tests swap it) starts afresh.
  const had = lanes.get(name);
  if (had && had.ctor !== Worker) abandonWorker(name, had);
  const live = lanes.get(name);
  if (live) return live;
  const worker = new Worker(matchWorkerUrl, {
    type: 'module', name: `match-${name}`,
  });
  const s: Lane = { worker, ctor: Worker as unknown, queue: [] };
  worker.onmessage = (e: MessageEvent<MatchResult[]>) => {
    const p = s.queue.shift();
    if (!p) return;
    clearTimeout(p.timer);
    p.resolve(e.data);
  };
  worker.onerror = () => abandonWorker(name, s);
  lanes.set(name, s);
  return s;
}

/** Play the jobs in the lane's Web Worker; on any failure or silence past `timeoutMs`, play them here instead. */
export function playMatchesInWorker(jobs: readonly MatchJob[], timeoutMs: number, lane: MatchLane = 'background'): Promise<MatchResult[]> {
  return new Promise((resolve, reject) => {
    let s: Lane;
    try {
      s = laneWorker(lane);
    } catch {
      // A throw here or in the post failure path rejects this promise directly.
      resolve(jobs.map(playMatchFallback));
      return;
    }
    // A worker that never answers doesn't hold the week for good: give it up and play here.
    const timer = setTimeout(() => abandonWorker(lane, s), timeoutMs);
    const pending: Pending = { jobs, resolve, reject, timer };
    s.queue.push(pending);
    try {
      s.worker.postMessage(jobs);
    } catch {
      // Not cloneable (a DataCloneError): this request is played here; the worker carries on.
      s.queue.splice(s.queue.indexOf(pending), 1);
      clearTimeout(timer);
      resolve(jobs.map(playMatchFallback));
    }
  });
}
