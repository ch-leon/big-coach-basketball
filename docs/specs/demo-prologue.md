# Grand Final Week

[Launch demo #1321](https://github.com/ch-leon/nrl-sim/issues/1321) · Decision of 12 December 2026

A coach gets a week at the Redcliffe Reapers and a shot at a premiership. Decisions
and incidents are guaranteed. The match result is earned. After the final Mick
offers a Local licence. The player gets to see their own ground, build a facility
and sign a player before the first paid week. The guided route aims for 8–12 minutes.

## Entry and recovery (#1323)

The commercial switch stays off by default. Use `?commercial=1` on the dev server
or build with `VITE_COMMERCIAL=1` for this path. Fresh demo players go straight
to the poster. Careers stays available for loading and importing, and owners can
start a career normally. Developer Playtest uses its own namespace.

- The title owns a versioned checkpoint under `PROLOGUE_KEY`, mirrored on iOS.
  No career or live-match slot is needed. Read it with `readPrologue()`. A failed
  read or unknown version leaves the original bytes in place.
- Each screen holds the last **confirmed** run. Call `chooseDay(run, 0 | 1)` for
  Monday through Friday in order. Rebuild the Reapers from these answers. Do
  not award rewards or mutate a career when painting a screen.
- Persist live inputs with `parkFinal` and the engine's decision with `finishFinal`.
  A level score can still have a winner. A confirmed result removes the live record.
  A failed transition leaves the choice on screen. On a stale write, return to
  Careers to read the newer checkpoint.
- `acceptLicence` makes the run eligible for ordinary Local setup. The existing
  slot picker still confirms replacement. After checking the original bytes, the
  career writer reserves a destination and verifies the new club. A separate
  browser lock serialises claims across different slots when Web Locks is available.
- The club's `prologue` field is the receipt. Only the run ID, former club ID and
  ending cross with the coach. On reload, look for that receipt before offering
  setup again. A reservation without a receipt can be retried. Unreadable reserved
  slots need recovery first. Replays write a fresh checkpoint and cannot claim a club.

## Preparing the Reapers (#1325)

The opening uses the pinned AU Reapers and Southport Stingrays squads. The
selection is rebuilt from the run ID and five ordered choices on every return.
The club, radio roll and medical test never consume the career or match RNG.

| Day | How it carries forward |
| --- | --- |
| Monday | The real `pressSpray` card supplies the answer, effects and board risk. Patience starts at two and cannot fall below one this week. The radio answer also supplies a match line. |
| Tuesday | Resting Ken Kettledrum starts Deakin Penhallow with Nash Wingfield kicking. A recovery attempt clears Ken two times in three. If cleared he kicks and starts at 74% energy with the existing fatigue injury penalty. |
| Wednesday | Academy centre Angus Rewiti or experienced Hunter Quartermaine wears the jersey. The other misses the bench. |
| Thursday | Attack Bodhi Binnington’s edge with Levi Steplock or tighten up around Tama Gallagan. The chosen preset goes on the sheet. |
| Friday | Rehearse the second-man play or cut-out for width, inside ball or block play for a tight plan. The left-edge rehearsal uses the actual nine and the catalogue’s role assignments. |

The normal lineup positions, bench, kicker, play filters and Level 3 Office calls
apply. The Saturday snapshot includes both sheets, the named matchup, the radio
response and the chosen play. Southport's preparation uses existing single-match
boosts for handling and strength (+5 each). Check the difficulty on a phone before
sign-off. The optional club views are read-only and never advance a week.

## Delivery

[Phase 1](https://github.com/ch-leon/nrl-sim/issues/1323) includes the first radio
choice to exercise the checkpoint. [Phase 2](https://github.com/ch-leon/nrl-sim/issues/1325)
supplies the rest of the week and team sheet. [Phase 3](https://github.com/ch-leon/nrl-sim/issues/1326)
uses the live engine and [scuffle](https://github.com/ch-leon/nrl-sim/issues/329).
[Phase 4](https://github.com/ch-leon/nrl-sim/issues/1327) owns the free first day,
one-off unlock and reunion. Keep the parent open for [phone acceptance](https://github.com/ch-leon/nrl-sim/issues/1328).
