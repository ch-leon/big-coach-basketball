export const TICK_MS: number;
export function playbackSample(sample: {
  requestedSpeed?: number; startSpeed: string; endSpeed: string; startClock: string; endClock: string;
  startTick: number; endTick: number; elapsedMs: number; peakRunnerSpeed: number; paused: boolean;
}): {
  requestedSpeed: number; startSpeed: number; speed: number; startClock: string; endClock: string;
  clockSeconds: number | null; startTick: number; endTick: number; simSeconds: number | null;
  elapsedMs: number; peakRunnerSpeed: number; paused: boolean; valid: boolean; reasons: string[];
};
export function frameStats(intervals: number[]): {
  frames: number; meanMs: number | null; p95Ms: number | null; longestMs: number | null;
  over50: number; over100: number; fps: number | null;
};
