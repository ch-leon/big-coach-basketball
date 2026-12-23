// Reproduce trajectories recorded before revision 37. Only use for tests
// whose seed, event tick or scripted sequence depends on the old movement.
// Also restores the pre-rev-41 gas (0.5 s base tank, no line-break second wind).
// Replay the old uncapped defensive line too (before revision 44), and no quick play-the-ball
// edge on a short line (before revision 46), and the hooker always at dummy-half (dhCover).
import { onTestFinished } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';

export const BEFORE_RUNNING_LINES = {
  'touch.autoGround': 1,
  'live.holdGoalLine': 0, 'live.shortLineBust': 0, 'dhCover.on': 0, 'live.restartChaseOn': 0,
  'runningLines.on': 0, 'live.fullbackEarlyPull': 0.6, 'gas.tankBase': 0.5, 'gas.breakRefill': 0,
};

export function replayBeforeRunningLines(): void {
  onTestFinished(applyTuning(BEFORE_RUNNING_LINES));
}
