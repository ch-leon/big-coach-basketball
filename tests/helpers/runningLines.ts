// Reproduce trajectories recorded before revision 37. Only use for tests
// whose seed, event tick or scripted sequence depends on the old movement.
import { onTestFinished } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';

export const BEFORE_RUNNING_LINES = { 'runningLines.on': 0, 'live.fullbackEarlyPull': 0.6 };

export function replayBeforeRunningLines(): void {
  onTestFinished(applyTuning(BEFORE_RUNNING_LINES));
}
