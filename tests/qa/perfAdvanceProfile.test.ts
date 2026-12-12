import { afterEach, describe, expect, it, vi } from 'vitest';
import { advanceProfileMarkdown, installAdvanceProfile, type AdvanceProbe } from '../../scripts/e2e-perf-advance.mjs';

class FakeWorker {
  #handler: (() => void) | null = null;
  get onmessage() { return this.#handler; }
  set onmessage(handler) { this.#handler = handler; }

  constructor(_url: string, _options?: { name: string }) {}
  postMessage(_message: unknown) {}
  reply() { this.onmessage?.(); }
}

function setup(throttle: number) {
  let now = 0;
  const notices: { textContent: string }[] = [];
  class FakeStorage {
    getItem(_key: string) { now += 3; return 'private save data'; }
    setItem(_key: string, _value: string) { now += 5; }
    removeItem(_key: string) {}
  }
  const browser = {
    Worker: FakeWorker, Storage: FakeStorage,
    __nrlAdvanceProfile: undefined as AdvanceProbe | undefined,
  };
  vi.useFakeTimers();
  vi.stubGlobal('window', browser);
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('document', { querySelectorAll: () => notices });
  installAdvanceProfile(throttle);
  return { browser, probe: browser.__nrlAdvanceProfile!, notices, at: (time: number) => { now = time; } };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('week advance performance diagnostics', () => {
  it('reads only new advance notices and counts only the part of each long task within the advance', () => {
    const { at, notices, probe } = setup(4);
    notices.push({ textContent: 'Stopped after 1 week: Decision needed: Previous decision.' });
    at(100);
    probe.start();
    notices.push({ textContent: 'A routine notice' });
    notices.push({ textContent: "Stopped after 1 week: Big Mick's Break the Line: entries close this week." });
    at(240);
    probe.end();
    expect(probe.read([[0, 60], [70, 60], [140, 55], [220, 60], [300, 60]])).toEqual({
      stop: { kind: 'event-deadline', title: "Big Mick's Break the Line" },
      workers: [], storage: { calls: 0, elapsedMs: 0 },
      longTasks: { count: 3, totalMs: 105, longestMs: 55 },
    });
    expect(probe.read([])).toBeNull();
  });

  it('prefers the final stop, accepts same-text new notices and keeps player names out of the report', () => {
    const { notices, probe } = setup(4);
    const textContent = 'Stopped after 2 weeks: Decision needed: The old head offers a hand.';
    notices.push({ textContent });
    probe.start();
    notices.push({ textContent });
    probe.end();
    expect(probe.read()?.stop).toEqual({ kind: 'decision', title: 'The old head offers a hand' });

    probe.start();
    notices.push({ textContent: 'Stopped after 1 week: Regular starter injured: a private player name.' });
    notices.push({ textContent: 'Advanced to finals.' });
    probe.end();
    expect(probe.read()?.stop).toEqual({ kind: 'target' });

    probe.start();
    notices.push({ textContent: 'Stopped after 1 week: Regular starter injured: another private name.' });
    probe.end();
    expect(probe.read()?.stop).toEqual({ kind: 'injury' });
  });

  it.each([
    ['Decision needed: Bring your gumboots.', { kind: 'decision', title: 'Bring your gumboots' }],
    ['Club has gone into debt.', { kind: 'bankruptcy' }],
    ['A private player name left the club (contract expired).', { kind: 'contract' }],
    ['Choose a league for next season before advancing.', { kind: 'choice-required' }],
  ])('reports the stop category from %s', (text, stop) => {
    const { notices, probe } = setup(4);
    probe.start();
    notices.push({ textContent: `Stopped after 1 week: ${text}` });
    probe.end();
    expect(probe.read()?.stop).toEqual(stop);
  });

  it('samples the actual FIFO reply times separately from the legacy delay calculation', () => {
    const { at, browser, probe } = setup(4);
    const worker = new browser.Worker('worker', { name: 'match-background--field-80' });
    const listener = vi.fn();
    worker.onmessage = listener;
    probe.start();
    at(10);
    worker.postMessage([]);
    at(30);
    worker.postMessage([]);
    at(90);
    worker.reply();
    at(110);
    worker.reply();
    vi.advanceTimersByTime(179);
    expect(listener).not.toHaveBeenCalled();
    at(272);
    vi.advanceTimersByTime(1);
    expect(listener).toHaveBeenCalledTimes(1);
    at(355);
    vi.advanceTimersByTime(60);
    expect(listener).toHaveBeenCalledTimes(2);
    probe.end();
    expect(probe.read()?.workers).toEqual([
      { role: 'match-background', firstRequest: true, postToResponseMs: 80, scheduledThrottleMs: 180, observedThrottleMs: 182 },
      { role: 'match-background', firstRequest: false, postToResponseMs: 80, scheduledThrottleMs: 240, observedThrottleMs: 245 },
    ]);
  });

  it('keeps throttle 1 immediate and excludes workers posted before the measured call and non-match workers', () => {
    const { at, browser, probe } = setup(1);
    const warm = new browser.Worker('worker', { name: 'match-skip' });
    const art = new browser.Worker('worker', { name: 'match-art' });
    const listener = vi.fn();
    warm.onmessage = art.onmessage = listener;
    warm.postMessage([]);
    at(2);
    probe.start();
    warm.reply();
    art.postMessage([]);
    art.reply();
    warm.postMessage([]);
    at(7);
    warm.reply();
    expect(listener).toHaveBeenCalledTimes(3);
    probe.end();
    expect(probe.read()?.workers).toEqual([
      { role: 'match-skip', firstRequest: false, postToResponseMs: 5, scheduledThrottleMs: 0, observedThrottleMs: 0 },
    ]);
  });

  it('continues to throttle other workers without reporting them', () => {
    const { at, browser, probe } = setup(4);
    const art = new browser.Worker('worker', { name: 'match-art' });
    const listener = vi.fn();
    art.onmessage = listener;
    probe.start();
    art.postMessage([]);
    at(20);
    art.reply();
    vi.advanceTimersByTime(59);
    expect(listener).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(listener.mock.contexts).toEqual([art]);
    probe.end();
    expect(probe.read()?.workers).toEqual([]);
  });

  it('keeps late replies incomplete and reports only the synchronous storage aggregate', () => {
    const { at, browser, probe } = setup(4);
    const store = new browser.Storage();
    const worker = new browser.Worker('worker', { name: 'match-background' });
    worker.onmessage = vi.fn();
    probe.start();
    expect(store.getItem('private save key')).toBe('private save data');
    store.setItem('private save key', 'private save data');
    worker.postMessage([]);
    probe.end();
    at(30);
    worker.reply();
    store.removeItem('private save key');
    expect(probe.read()).toMatchObject({
      stop: { kind: 'unknown' },
      storage: { calls: 2, elapsedMs: 8 },
      workers: [{ firstRequest: true, postToResponseMs: null, scheduledThrottleMs: null, observedThrottleMs: null }],
      longTasks: null,
    });
  });

  it('displays the same counts and durations in Markdown, including overlapping and missing measurements', () => {
    const lines = advanceProfileMarkdown([
      {
        moment: '×4 advance #1', elapsedMs: 400, weeks: 2, promptMs: 71,
        profile: {
          stop: { kind: 'decision', title: 'A | B' },
          longTasks: { count: 2, totalMs: 74.1, longestMs: 42.7 },
          storage: { calls: 3, elapsedMs: 1.1 },
          workers: [{ role: 'match-background', firstRequest: true, postToResponseMs: 42.2, scheduledThrottleMs: 126.6, observedThrottleMs: null }],
        },
      },
      { moment: '×4 advance #2', elapsedMs: 300, weeks: 1, promptMs: 64, profile: null },
    ]).join('\n');
    expect(lines).toContain('| ×4 advance #1 | 400 ms | 2 | decision (A \\| B) | 71 ms | match-background (first request) 42.2 / 126.6 / unavailable | 2 / 74.1 / 42.7 | 3 / 1.1 |');
    expect(lines).toContain('| ×4 advance #2 | 300 ms | 1 | unavailable | 64 ms | unavailable | unavailable | unavailable |');
    expect(lines).toContain('can overlap');
  });
});
