import { describe, expect, it } from 'vitest';
import { TICK_MS as ENGINE_TICK_MS } from '../../src/match/core/engine';
import { TICK_MS, frameStats, playbackSample } from '../../scripts/e2e-perf-playback.mjs';

describe('phone performance match sample', () => {
  const window = {
    startSpeed: '4', endSpeed: '4', startClock: '00:54', endClock: '01:59', startTick: 1_080, endTick: 2_380,
    elapsedMs: 15_000, peakRunnerSpeed: 4, paused: false,
  };

  it('uses the engine tick', () => {
    expect(TICK_MS).toBe(ENGINE_TICK_MS);
  });

  it('records the actual rate, elapsed match time and simulated time', () => {
    expect(playbackSample(window)).toMatchObject({
      valid: true, requestedSpeed: 4, speed: 4, clockSeconds: 65, simSeconds: 65, reasons: [],
    });
  });

  it('counts sim ticks while the match clock is stopped for a try and conversion', () => {
    // The nightly run's opening fixture: the clock stops at 00:25 (main before #1708 marked it invalid).
    const conversion = { ...window, startClock: '00:00', endClock: '00:25', startTick: 0, endTick: 820 };
    expect(playbackSample(conversion)).toMatchObject({ valid: true, clockSeconds: 25, simSeconds: 41 });
    expect(playbackSample({ ...conversion, endTick: 580 })).toMatchObject({ valid: false, simSeconds: 29 });
  });

  it.each([
    { endClock: '01:00', endTick: 1_200 }, // mostly stalled
    { endClock: '01:11', endTick: 1_420 }, // 17 s, the real 1× control with a misleading label
    { endClock: '01:23', endTick: 1_660 }, // 29 s, the 2× control
    { endClock: '01:24', endTick: 1_680 }, // exactly 2×, also possible for 1× in dead time
    { endTick: 1_080 }, // a moving scoreboard alone is not play
    { elapsedMs: 33_000 }, // 65 s of play across a longer window
    { elapsedMs: 0 }, { elapsedMs: Number.NaN }, { peakRunnerSpeed: 2 }, { peakRunnerSpeed: Number.NaN },
  ])('rejects a false 4× sample %o', (change) => {
    expect(playbackSample({ ...window, ...change }).valid).toBe(false);
  });

  it.each([
    { startSpeed: '1' }, { endSpeed: '8' }, { paused: true },
    { startClock: '00:99' }, { endClock: '' }, { endClock: '00:53' },
    { startTick: -1 }, { endTick: 1_079 }, { endTick: 2_380.5 }, { endTick: Number.NaN },
  ])('rejects an invalid window %o and says why', (change) => {
    const sample = playbackSample({ ...window, ...change });
    expect(sample.valid).toBe(false);
    expect(sample.reasons.length).toBeGreaterThan(0);
  });

  it('checks a 1× window against its own speed', () => {
    const one = { ...window, requestedSpeed: 1, startSpeed: '1', endSpeed: '1', startClock: '01:00', endClock: '01:08', startTick: 1_200, endTick: 1_400, elapsedMs: 10_000, peakRunnerSpeed: 1.6 };
    expect(playbackSample(one)).toMatchObject({ valid: true, requestedSpeed: 1, simSeconds: 10 });
    expect(playbackSample({ ...one, endTick: 1_290 }).valid).toBe(false); // 4.5 s in 10 s: stalling
    expect(playbackSample({ ...one, endSpeed: '4' }).valid).toBe(false);
  });
});

describe('match frame statistics', () => {
  it('summarises the frame intervals', () => {
    const intervals = [...Array(90).fill(16), ...Array(5).fill(40), ...Array(4).fill(120), 250];
    expect(frameStats(intervals)).toEqual({
      frames: 100, meanMs: 23.7, p95Ms: 40, longestMs: 250, over50: 5, over100: 5, fps: 42.2,
    });
  });

  it('has nothing to say about no frames', () => {
    expect(frameStats([])).toMatchObject({ frames: 0, p95Ms: null, meanMs: null, over100: 0 });
  });
});
