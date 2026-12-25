// tests/match/club/watching.test.ts — how a club match is watched (#100): from the tip, picked up
// where it was left, and never wound back once it is over.
import { expect, it } from 'vitest';
import { Runner } from '../../../src/match/core/engine';
import { ClubWatch } from '../../../src/match/club/watching';
import { LIVE_CALLS, type CallInput } from '../../../src/match/hoops/calls';
import { recordMatch } from '../../../src/match/hoops/highlights/record';
import { Watch, type WatchMode } from '../../../src/match/hoops/highlights/watch';
import { hoopsFactory } from '../../../src/match/hoops/sim';
import { clubSides } from '../../../src/match/hoops/words/clubs';

const SEED = 7;
function match(want: WatchMode, at = 0) {
  const { home, away } = clubSides('red', 'blue');
  const calls: CallInput[] = [];
  const factory = hoopsFactory(home, away, calls);
  const runner = new Runner(factory, SEED);
  const results: number[] = [];
  const kept: WatchMode[] = [];
  const record = () => recordMatch(factory, SEED);
  const watch = new Watch(undefined, () => results.push(runner.tick));
  const club = new ClubWatch(watch, { runner, record, side: 'home' }, want, (m) => kept.push(m));
  if (at) runner.seek(at);
  const frame = (): void => { runner.update(50); watch.frame(); };
  const toStop = (): number => {
    for (let i = 0; !club.waiting && i < 50_000; i++) frame();
    expect(club.waiting).not.toBeNull();
    return runner.tick;
  };
  return { runner, watch, club, results, kept, calls, record, frame, toStop };
}

it('a choice before the tip is kept, and starts nothing', () => {
  const m = match('highlights');
  m.club.choose('full');
  expect([m.club.mode, m.club.atTip, m.kept]).toEqual(['full', true, ['full']]);
  m.club.start();
  expect([m.watch.mode, m.runner.playing]).toEqual(['full', true]);
});

it('goes from the tip the way he wants, whether by play or after a call', () => {
  for (const off of ['toggle', 'playOn', 'start'] as const) {
    const m = match('highlights');
    m.club[off]();
    expect([off, m.watch.mode, m.runner.playing]).toEqual([off, 'highlights', true]);
    expect(m.club.progress).not.toBe('');
  }
});

it('with only the result wanted, a call at the tip does not play it, and play says what it does', () => {
  const m = match('result');
  m.club.playOn();
  expect([m.runner.tick, m.runner.playing, m.results, m.club.go]).toEqual([0, false, [], 'Result']);
  m.club.toggle();
  expect([m.runner.finished, m.results.length]).toEqual([true, 1]);
});

it('picked up at a stop, it is at that stop; past it, it is not', () => {
  const at = match('highlights');
  at.club.start();
  const tick = at.toStop();
  const back = match('highlights', tick);
  back.club.resume();
  expect([back.runner.tick, back.club.waiting, back.runner.playing]).toEqual([tick, at.club.waiting, false]);
  back.club.toggle();
  back.frame();
  expect(back.club.waiting).toBeNull();
  const later = match('highlights', tick + 100);
  later.club.resume();
  expect([later.club.waiting, later.runner.playing]).toEqual([null, true]);
});

it('every call can be made in the middle of a clip, and the match picked up after it', () => {
  for (const call of [{ call: 'timeout' }, ...LIVE_CALLS.map((c) => ({ call: c, ...(c === 'double' ? { man: 10 } : c === 'clear' ? { man: 0 } : {}) }))] as const) {
    const m = match('highlights');
    m.club.start();
    for (let i = 0; i < 60; i++) m.frame();
    m.calls.push({ ...call, tick: m.runner.tick, side: 'home' } as CallInput);
    m.watch.called();
    const { tick } = m.runner;
    m.frame();
    m.frame();
    expect([call.call, m.runner.tick > tick]).toEqual([call.call, true]);
    m.toStop();
    // The record names every tick its events do.
    const { events, marks } = m.record();
    const named = new Set(marks.map((k) => k.tick));
    expect(events.filter((e) => !named.has(e.tick))).toEqual([]);
    expect(marks.map((k) => k.tick)).toEqual([...named].sort((a, b) => a - b));
    m.runner.seek(tick + 20);
    m.club.resume();
    expect(m.watch.mode).toBe('highlights');
  }
});

it('over is over: picked up at full time or chosen again, it never goes back to the tip', () => {
  for (const want of ['full', 'highlights', 'result'] as const) {
    const m = match(want, Infinity);
    const { tick } = m.runner;
    m.club.resume();
    m.club.choose('highlights');
    m.club.choose('full');
    m.club.start();
    m.club.playOn();
    m.frame();
    expect([want, m.runner.finished, m.runner.tick]).toEqual([want, true, tick]);
  }
});

it('a part-played match picked up is not finished unseen', () => {
  const m = match('result', 200);
  m.club.resume();
  expect([m.runner.finished, m.results, m.club.mode]).toEqual([false, [], 'highlights']);
});
