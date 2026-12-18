// Reproduce trajectories recorded before revision 37. Only use for tests
// whose seed, event tick or scripted sequence depends on the old movement.
// Also restores the pre-rev-41 gas (0.5 s base tank, no line-break second wind).
import { onTestFinished } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';

export const BEFORE_RUNNING_LINES = {
  'runningLines.on': 0, 'live.fullbackEarlyPull': 0.6, 'gas.tankBase': 0.5, 'gas.breakRefill': 0,
};

export function replayBeforeRunningLines(): void {
  onTestFinished(applyTuning(BEFORE_RUNNING_LINES));
}
