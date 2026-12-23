// The match playback samples of scripts/e2e-perf.mjs: is a window real play at the
// speed asked for, and what did its frames cost (#1708, #646).

/** The sim's fixed step, as src/match/core/engine.ts TICK_MS (tests/qa/perfPlayback.test.ts holds them equal). */
export const TICK_MS = 50;

// The game clock can stop during a prompt, or for a try and its conversion, even
// while Chromium is painting frames.
function clockSeconds(clock) {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(clock ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * Is a window real play at `requestedSpeed`? The sim's own ticks are the measure of
 * progress, so a stopped scoreboard clock (a try, a conversion) still counts. Dead
 * time runs at up to twice the selected rate, so a real ×N sample must beat the ×N/2
 * ceiling and reach ×N in the runner at least once. A constant ×N is not demanded:
 * tackles, stoppages and key moments slow it. `reasons` says why a window is invalid.
 */
export function playbackSample({ requestedSpeed = 4, startSpeed, endSpeed, startClock, endClock, startTick, endTick, elapsedMs, peakRunnerSpeed, paused }) {
  const want = String(requestedSpeed);
  const start = clockSeconds(startClock), end = clockSeconds(endClock);
  const delta = start === null || end === null ? null : end - start;
  const simTicks = Number.isSafeInteger(startTick) && startTick >= 0 && Number.isSafeInteger(endTick) && endTick >= startTick
    ? endTick - startTick : null;
  const simMs = simTicks === null ? null : simTicks * TICK_MS;
  const reasons = [];
  if (startSpeed !== want || endSpeed !== want) reasons.push(`speed control ${startSpeed} → ${endSpeed}, not ×${want}`);
  if (paused) reasons.push('paused, hidden or behind a prompt');
  if (delta === null || delta < 0) reasons.push(`match clock ${startClock} → ${endClock}`);
  if (!(Number.isFinite(elapsedMs) && elapsedMs > 0)) reasons.push('no elapsed time');
  else if (simMs === null) reasons.push(`sim ticks ${startTick} → ${endTick}`);
  else if (!(simMs > (requestedSpeed / 2) * elapsedMs)) reasons.push(`${simMs / 1000} s simulated in ${(elapsedMs / 1000).toFixed(1)} s, not over ×${requestedSpeed / 2}`);
  if (!(Number.isFinite(peakRunnerSpeed) && peakRunnerSpeed >= requestedSpeed)) reasons.push(`runner peaked at ×${peakRunnerSpeed}`);
  return {
    requestedSpeed, startSpeed: Number(startSpeed), speed: Number(endSpeed),
    startClock, endClock, clockSeconds: delta, startTick, endTick, simSeconds: simMs === null ? null : simMs / 1000,
    elapsedMs, peakRunnerSpeed, paused, valid: reasons.length === 0, reasons,
  };
}

/**
 * What a window's frames cost: the frame intervals (ms between animation frames)
 * summed up. p95 is the interval 95% of frames beat (nearest rank); a steady 60 fps
 * is about 17 ms, 30 fps 33 ms.
 */
export function frameStats(intervals) {
  const d = intervals.filter((x) => Number.isFinite(x) && x >= 0);
  if (!d.length) return { frames: 0, meanMs: null, p95Ms: null, longestMs: null, over50: 0, over100: 0, fps: null };
  const sorted = [...d].sort((a, b) => a - b);
  const total = d.reduce((s, x) => s + x, 0);
  const round1 = (x) => Math.round(x * 10) / 10;
  return {
    frames: d.length,
    meanMs: round1(total / d.length),
    p95Ms: round1(sorted[Math.ceil(0.95 * sorted.length) - 1]),
    longestMs: Math.round(sorted[sorted.length - 1]),
    over50: d.filter((x) => x > 50).length,
    over100: d.filter((x) => x > 100).length,
    fps: round1(d.length / (total / 1000)),
  };
}
