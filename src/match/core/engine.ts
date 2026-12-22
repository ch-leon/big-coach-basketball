// src/match/core/engine.ts — the fixed-step clock (BAK-207 §3.1).
//
// A MatchSim advances one TICK at a time and can be asked for a Snapshot. The
// Runner feeds it real time: it banks elapsed ms (scaled by the playback speed)
// and steps whole ticks, keeping the previous and current snapshots so the view
// can interpolate at `alpha`. Because every sim is deterministic per seed, any
// tick can be reproduced by building a fresh sim and stepping to it — that is
// how scrubbing and Flag codes work.
//
// The engine knows nothing of the sport. It is generic over the snapshot a sim
// hands out and reads only that snapshot's `events`. Each type parameter
// defaults to rugby league's Snapshot so the existing callers keep writing
// `Runner`, `MatchSim` and `SimFactory` bare; a second sim names its own (#1595).
// The import is type-only: nothing of snapshot.ts runs from here.
import type { Snapshot } from './snapshot';

/** Sim tick length. 20 Hz: decisions and physics run this often. */
export const TICK_MS = 50;
export const TICK_S = TICK_MS / 1000;
/** Guard against a match that never finishes (over 80 minutes of sim time). */
export const MAX_MATCH_TICKS = 100_000;

/** The least a snapshot must carry for the engine: the events emitted on its tick. */
export interface EngineSnapshot {
  readonly events: readonly unknown[];
}
/** The event type a snapshot carries. */
export type EventOf<S extends EngineSnapshot> = S['events'][number];

export interface MatchSim<S extends EngineSnapshot = Snapshot> {
  readonly tick: number;
  readonly finished: boolean;
  /** Advance exactly one tick. */
  step(): void;
  /** Plain-data picture of the current tick. */
  snapshot(): S;
}

export type SimFactory<S extends EngineSnapshot = Snapshot> = (seed: number) => MatchSim<S>;

/** Playback speeds the lab and match offer. */
/** ×8 is the live match screen's fastest (BAK-207 2g); the lab offers up to ×4. */
export type RunSpeed = 0.25 | 0.5 | 1 | 2 | 4 | 8;
export const RUN_SPEEDS: readonly RunSpeed[] = [0.25, 0.5, 1, 2, 4];

/** A ramped slow-motion beat is integrated in slices this long. */
const RAMP_SLICE_MS = 8;

/**
 * The time factor `left` real ms before a ramped beat of `total` ms ends: down
 * from 1 to `factor` over the first `ramp` ms, level, then back up over the last
 * `ramp` ms (the two ramps shrink to meet when the beat is shorter than both).
 */
export function slowFactorAt(total: number, left: number, factor: number, ramp: number): number {
  if (ramp <= 0) return factor;
  const r = Math.min(ramp, total / 2);
  const elapsed = total - left;
  const k = Math.max(0, Math.min(1, Math.min(elapsed, left) / r));
  return 1 - (1 - factor) * k;
}

/** Longest a single update may fast-forward (a background tab coming back). */
const MAX_TICKS_PER_UPDATE = 200;
/** Recent events kept for the lab log. */
const RECENT_EVENTS = 60;

export class Runner<S extends EngineSnapshot = Snapshot> {
  private readonly factory: SimFactory<S>;
  private sim: MatchSim<S>;
  private _seed: number;
  private _prev: S;
  private _cur: S;
  private acc = 0;
  private _speed = 1;
  private _playing = false;
  private _maxTick = 0;
  /** Slow-motion beat: real ms left and the time factor while it lasts. */
  private slowMs = 0;
  private slowFactor = 1;
  /** A ramped beat (#631): its whole length and the ease in and out, real ms. 0 ramp: a step, as ever. */
  private slowTotal = 0;
  private slowRamp = 0;
  /** A freeze (hit-stop, #631): real ms during which the sim's clock stands still. */
  private freezeMs = 0;
  /** Last few events, for a live log. */
  readonly recent: EventOf<S>[] = [];
  /** Every event since tick 0 on this seed (rebuilt by seek), for feeds and stats. */
  readonly history: EventOf<S>[] = [];
  /** Called with each tick's events as they happen (pop-ups, FX). */
  onEvents: ((events: S['events']) => void) | null = null;
  /** Called after every tick (a live match's recorder reads the clock). */
  onStep: (() => void) | null = null;

  constructor(factory: SimFactory<S>, seed: number) {
    this.factory = factory;
    this._seed = seed;
    this.sim = factory(seed);
    this._prev = this._cur = this.sim.snapshot();
  }

  get seed(): number {
    return this._seed;
  }
  /** The sim being run (the lab asks it which coach calls it would take now). */
  get current(): MatchSim<S> {
    return this.sim;
  }
  get tick(): number {
    return this.sim.tick;
  }
  /** Highest tick reached on this seed (the scrub range). */
  get maxTick(): number {
    return this._maxTick;
  }
  get playing(): boolean {
    return this._playing;
  }
  get speed(): number {
    return this._speed;
  }
  get finished(): boolean {
    return this.sim.finished;
  }
  get prev(): S {
    return this._prev;
  }
  get cur(): S {
    return this._cur;
  }
  /** Interpolation fraction between prev and cur, [0, 1). */
  get alpha(): number {
    return Math.min(0.999, this.acc / TICK_MS);
  }

  play(): void {
    this._playing = true;
  }
  pause(): void {
    this._playing = false;
  }
  toggle(): void {
    this._playing = !this._playing;
  }
  /** `s` is a multiplier on real time. The buttons offer the RunSpeed steps; smart pace can sit between them. */
  setSpeed(s: number): void {
    if (s > 0) this._speed = s;
  }

  /**
   * Run at `factor` speed for the next `ms` of real time (a beat of slow-motion).
   * With `rampMs` the time eases down to `factor` over that long and back up over
   * the last `rampMs` (#631), instead of switching on and off. A ramped beat in
   * progress is not cut short by a shorter one.
   */
  slowMo(ms: number, factor: number, rampMs = 0): void {
    const f = Math.max(0.05, Math.min(1, factor));
    if (this.slowRamp > 0 && ms < this.slowMs) return;
    if (rampMs > 0) {
      this.slowMs = this.slowTotal = ms;
      this.slowRamp = rampMs;
    } else {
      this.slowMs = Math.max(this.slowMs, ms);
      this.slowRamp = 0;
    }
    this.slowFactor = f;
  }

  /** Stand still for the next `ms` of real time: no tick falls due (a hit-stop). The picture holds. */
  freeze(ms: number): void {
    this.freezeMs = Math.max(this.freezeMs, ms);
  }

  /** Drop what is left of a slow-motion beat or a freeze: its moment has been skipped past. */
  endBeat(): void {
    this.slowMs = 0;
    this.slowRamp = 0;
    this.freezeMs = 0;
  }

  /** Feed real elapsed time; steps every tick that has fallen due. */
  update(realMs: number): void {
    if (!this._playing || this.sim.finished) return;
    let ms = Math.max(0, realMs);
    if (this.freezeMs > 0) {
      const held = Math.min(ms, this.freezeMs);
      this.freezeMs -= held;
      ms -= held;
    }
    if (this.slowMs > 0 && this.slowRamp > 0) {
      // A ramped beat: integrate its factor in short slices, so the ease is smooth at any frame length.
      const spent = Math.min(ms, this.slowMs);
      let left = spent;
      let gained = 0;
      while (left > 0) {
        const dt = Math.min(left, RAMP_SLICE_MS);
        gained += dt * slowFactorAt(this.slowTotal, this.slowMs - dt / 2, this.slowFactor, this.slowRamp);
        this.slowMs -= dt;
        left -= dt;
      }
      this.acc += (gained + (ms - spent)) * this._speed;
    } else if (this.slowMs > 0) {
      // Spend the slow beat first at its factor, the remainder at full rate.
      const slow = Math.min(ms, this.slowMs);
      this.slowMs -= slow;
      this.acc += (slow * this.slowFactor + (ms - slow)) * this._speed;
    } else this.acc += ms * this._speed;
    let n = 0;
    // Stop on the tick the sim finishes. Another step in this frame would
    // snapshot the last tick's events again (a tackle, full time) and the
    // recorder would count them twice. Smart pace makes a fast frame do that.
    while (this.acc >= TICK_MS && n < MAX_TICKS_PER_UPDATE && this._playing && !this.sim.finished) {
      this.stepOnce();
      this.acc -= TICK_MS;
      n++;
    }
    // A decision can pause onStep halfway through a fast frame. Its remaining
    // time was spent waiting and must not carry over when the coach resumes.
    if (!this._playing || n >= MAX_TICKS_PER_UPDATE) this.acc = 0;
    if (this.sim.finished) this._playing = false;
  }

  /** Pause and advance exactly one tick (the lab's Step button). */
  step(): void {
    this._playing = false;
    this.acc = 0;
    if (!this.sim.finished) this.stepOnce();
  }

  /** Jump to `tick` by re-simulating from the seed; pauses. */
  seek(tick: number): void {
    const target = Math.max(0, Math.floor(tick));
    this._playing = false;
    this.acc = 0;
    const cb = this.onEvents;
    this.onEvents = null; // re-simulating: don't replay pop-ups and FX
    this.sim = this.factory(this._seed);
    this.recent.length = 0;
    this.history.length = 0;
    this.slowMs = 0;
    this.slowRamp = 0;
    this.freezeMs = 0;
    this._prev = this._cur = this.sim.snapshot();
    for (let i = 0; i < target && !this.sim.finished; i++) this.stepOnce();
    this.onEvents = cb;
  }

  /** Run ahead, paused and without pop-ups, until a tick's snapshot satisfies `until` or the match ends (at least one tick). */
  skipUntil(until: (s: S) => boolean, maxTicks = MAX_MATCH_TICKS): void {
    this._playing = false;
    this.acc = 0;
    const cb = this.onEvents;
    this.onEvents = null;
    for (let i = 0; i < maxTicks && !this.sim.finished; i++) {
      this.stepOnce();
      if (until(this._cur)) break;
    }
    this.onEvents = cb;
  }

  /** Start over on a new seed (tick 0, paused). */
  reseed(seed: number): void {
    this._seed = seed;
    this._maxTick = 0;
    this.seek(0);
  }

  private stepOnce(): void {
    // A finished sim's step is a no-op that leaves the last tick's events in
    // place. Stepping it again would hand those events to onEvents a second time.
    if (this.sim.finished) return;
    this._prev = this._cur;
    this.sim.step();
    this._cur = this.sim.snapshot();
    this._maxTick = Math.max(this._maxTick, this.sim.tick);
    if (this._cur.events.length) {
      this.recent.push(...this._cur.events);
      if (this.recent.length > RECENT_EVENTS) this.recent.splice(0, this.recent.length - RECENT_EVENTS);
      this.history.push(...this._cur.events);
      this.onEvents?.(this._cur.events);
    }
    this.onStep?.();
  }
}

/** The snapshot a fresh sim on `seed` shows at `tick` (what a Flag code points at). */
export function replayTo<S extends EngineSnapshot = Snapshot>(factory: SimFactory<S>, seed: number, tick: number): S {
  const sim = factory(seed);
  for (let i = 0; i < tick && !sim.finished; i++) sim.step();
  return sim.snapshot();
}

/**
 * Snapshots from tick `from` through `to` inclusive, off a fresh sim (N15.5).
 * Tick t is the picture after t steps, the same picture `replayTo` returns.
 * Each snapshot goes through `copy`: the sim hands out the events array it is
 * about to replace, and a replay holds the range while that sim is gone. The
 * sport knows its snapshot's shape, so it supplies the copy (rugby league's is
 * `copySnapshot` in snapshot.ts).
 */
export function replayRange<S extends EngineSnapshot = Snapshot>(
  factory: SimFactory<S>,
  seed: number,
  from: number,
  to: number,
  copy: (s: S) => S,
): S[] {
  const sim = factory(seed);
  const start = Math.max(0, Math.floor(from));
  const end = Math.max(start, Math.floor(to));
  const out: S[] = [];
  if (sim.tick >= start) out.push(copy(sim.snapshot()));
  while (sim.tick < end && !sim.finished) {
    sim.step();
    if (sim.tick >= start) out.push(copy(sim.snapshot()));
  }
  return out;
}
