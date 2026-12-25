// tests/ui/watchBar.test.ts — the row for how to watch a club match (#100): Result only takes two
// taps, since the match counts; the others take one; the reel's stops are named on it.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WatchBar } from '../../src/match/hoops/highlights/bar';
import type { WatchMode } from '../../src/match/hoops/highlights/watch';
import { StubNode, stubDocument } from './stubDom';

beforeEach(() => { vi.useFakeTimers(); stubDocument(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function bar(sure: boolean) {
  const watch = { mode: 'highlights' as WatchMode, progress: '', off: false, waiting: null as 'break' | 'run' | null, choose: vi.fn() };
  const row = new WatchBar(watch, { cls: 'nrl-mp-btn', sure });
  const at = (mode: WatchMode) => (row.root as unknown as StubNode).querySelector(`[data-watch="${mode}"]`)!;
  return { watch, row, at };
}

it('asks once before the result of a match that counts, and forgets a tap left alone', () => {
  const { watch, at } = bar(true);
  at('result').click();
  expect(watch.choose).not.toHaveBeenCalled();
  expect(at('result').textContent).toBe('Tap again');
  vi.advanceTimersByTime(3000);
  expect(at('result').textContent).toBe('Result only');
  at('result').click();
  at('full').click();
  expect(watch.choose.mock.calls).toEqual([['full']]);
  at('result').click();
  expect(watch.choose).toHaveBeenCalledTimes(1);
  at('result').click();
  expect(watch.choose.mock.calls).toEqual([['full'], ['result']]);
});

it('takes one tap in the lab', () => {
  const { watch, at } = bar(false);
  at('result').click();
  expect(watch.choose.mock.calls).toEqual([['result']]);
});

it('marks the choice, and says why the reel has stopped', () => {
  const { watch, row, at } = bar(true);
  expect(at('highlights').getAttribute('aria-pressed')).toBe('true');
  expect(at('full').getAttribute('aria-pressed')).toBe('false');
  watch.waiting = 'run';
  row.sync();
  expect(at('highlights').textContent).toBe('Stop the run?');
});
