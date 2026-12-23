// Existing staged replays use seeds chosen before the extra last-tackle draw.
// Restore only the earlier odds for these clips. Current defaults have separate pins.
// Rev 41 gas defaults (bigger tank, line-break second wind) are rolled back too, as are rev 44's
// goal-line hold, rev 46's quick play-the-ball edge and rev 48's dummy-half cover.
import { applyTuning } from '../../src/match/league/tuning';

export function revision33Odds() {
  return applyTuning({
    'goalLineStand.announceSet': 3, 'touch.autoGround': 1, 'kickContest.grubber.forceDropOut': 0,
    'secondKicker.rotation': 0, 'lastTackle.ownFortyLong': 0, 'lastTackle.repeatGrubber': 1,
    'lastTackle.zones.redZone.run': 0.18, 'lastTackle.zones.redZone.pass': 0.18,
    'touch.fortyTwenty': 0.08, 'touch.fortyTwentyLandM': 26,
    'wingBomb.openM': 0, 'wingBomb.closeWeight': 0.2,
    'kickContest.bomb.won.base': 0.11, 'kickContest.bomb.spill.base': 0.16,
    'penalty.highShot': 0.002, 'bin.base': 0.05, 'bin.redZone': 0.25, 'bin.highShot': 0.3,
    'cornerCover.base': 0.53, 'cornerCover.readPerPoint': 0, 'cornerCover.tapWindow': 0,
    'live.holdGoalLine': 0, 'live.shortLineBust': 0, 'dhCover.on': 0, 'live.restartChaseOn': 0, 'gas.tankBase': 0.5, 'gas.breakRefill': 0,
  });
}
