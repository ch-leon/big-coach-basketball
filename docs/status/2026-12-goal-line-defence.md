# Goal-line defence · #1629

18 December 2026 · Engine revision 44 (43 before the merge with #1625) · Awaiting Leon’s phone play-test

The line sets up on its own try line when the mark is inside 10 m. A defender
still has to reach the line to become eligible. He brakes earlier at goal and
can come up from the heel. Wingers stay in the field when dropping for kick
cover. The fullback can sweep deeper and the two markers still stand square.

## Before and after

150 full LiveSim matches per version, seeds 1–150, default 60 m field,
equal 60-rated sideSheet teams, both directions. The baseline on 7f874bd1
reproduced the issue’s play and try counts. Setting `live.holdGoalLine` to 0
also reproduced those counts on this change (measured as revision 43,
before #1625 took that number; it ships as 44).

Count a play on the transition from ruck to play. Measure from the mark to
the defending try line when the dummy-half moves the ball. Count a try for
that attacking side through the ensuing play and tackle, stopping at a
change of possession or another phase. The 10 m row includes the 5 m row.

| Measure | Before | After |
| --- | ---: | ---: |
| Try from inside 5 m | 183/363 (50.4%) | 122/341 (35.8%) |
| Try from inside 10 m | 281/823 (34.1%) | 243/916 (26.5%) |
| Line target in-goal inside 10 m | 790/823 | 0/916 |
| At least four defenders more than 1 m in-goal inside 10 m | 677/823 | 7/916 |
| Total tries per match (target 4–7) | 687/150 (4.58) | 631/150 (4.21) |

The target and the players’ positions differ. Counting every on-field
defender except the fullback, including markers, 747 of 916 close plays
still had someone across the line, down from 807 of 823. The average number
across fell from 5.83 to 2.55. Players can cross while braking or separating.
The sim moves them back into shape without snapping their positions.

On the phone, watch a ruck a few metres out in each half. Check that the line
holds at goal and comes forward as the ball is heeled.
