// tests/match/core/engineGeneric.test.ts — the engine runs a sim that is not rugby
// league (#1595): a counter whose snapshot is only a number and its events.
import { describe, it, expect } from 'vitest';
import { Runner, TICK_MS, replayRange, replayTo, type MatchSim } from '../../../src/match/core/engine';

interface Bump { at: number; label: string }
interface CountSnap { n: number; events: Bump[] }

/** Counts ticks; every fifth tick emits one event. Finishes at `end`. */
class Counter implements MatchSim<CountSnap> {
  tick = 0;
  private events: Bump[] = [];
  constructor(readonly seed: number, private readonly end = 40) {}
  get finished(): boolean {
    return this.tick >= this.end;
  }
  step(): void {
    if (this.finished) return;
    this.tick++;
    this.events = this.tick % 5 === 0 ? [{ at: this.tick, label: `bump ${this.seed}` }] : [];
  }
  snapshot(): CountSnap {
    return { n: this.tick, events: this.events };
  }
}

const counter = (seed: number): Counter => new Counter(seed);
const copyCount = (s: CountSnap): CountSnap => ({ n: s.n, events: s.events.map((e) => ({ ...e })) });

describe('engine with a non-rugby sim', () => {
  it('plays, steps and seeks, and its events reach history and onEvents', () => {
    const r = new Runner(counter, 3);
    const heard: Bump[] = [];
    r.onEvents = (events) => heard.push(...events);
    r.play();
    r.update(TICK_MS * 12);
    expect(r.tick).toBe(12);
    expect(r.cur.n).toBe(12);
    expect(r.history).toEqual([{ at: 5, label: 'bump 3' }, { at: 10, label: 'bump 3' }]);
    expect(heard).toEqual(r.history);

    r.step();
    expect(r.playing).toBe(false);
    expect([r.prev.n, r.cur.n]).toEqual([12, 13]);

    r.seek(7);
    expect(r.cur).toEqual(replayTo(counter, 3, 7));
    expect(r.history.map((e) => e.at)).toEqual([5]);
    expect(heard).toHaveLength(2); // seeking re-simulates without calling onEvents
    expect(r.maxTick).toBe(13);

    r.play();
    r.update(60_000);
    expect(r.finished).toBe(true);
    expect(r.history.map((e) => e.at)).toEqual([5, 10, 15, 20, 25, 30, 35, 40]);
  });

  it('replayRange hands back copies matching replayTo at every tick', () => {
    const range = replayRange(counter, 2, 3, 11, copyCount);
    expect(range.map((s) => s.n)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const s of range) {
      expect(s).toEqual(replayTo(counter, 2, s.n));
      s.events.push({ at: -1, label: 'probe' });
      expect(replayTo(counter, 2, s.n).events.some((e) => e.label === 'probe')).toBe(false);
    }
    // Stops at the end of the match.
    expect(replayRange(counter, 2, 38, 50, copyCount).map((s) => s.n)).toEqual([38, 39, 40]);
  });

  it('replayRange returns what `copy` returns, one call a tick, from tick 0', () => {
    const seen: number[] = [];
    const marked = replayRange(counter, 2, 0, 4, (s) => {
      seen.push(s.n);
      return { n: s.n + 100, events: [] };
    });
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    expect(marked.map((s) => s.n)).toEqual([100, 101, 102, 103, 104]);
  });
});
