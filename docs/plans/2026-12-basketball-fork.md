# Basketball: the fork plan

**16 December 2026 · Plan.** Issue [#1591](https://github.com/ch-leon/nrl-sim/issues/1591) ·
[Match design spec](../specs/basketball-live-match.md) ·
[Other sports are forks, #1586](https://github.com/ch-leon/nrl-sim/issues/1586)

Basketball is the first game forked from this one. The fork starts now but, for its
first stage, only adds the basketball match beside the rugby league one. Nothing in the
club shell changes until that match has been watched and signed off, so until then the
fork keeps merging this repository's `main` without conflicts.

Sizes below are estimates from line counts on `main` at
[11137587](https://github.com/ch-leon/nrl-sim/commit/11137587) (139.7k lines in `src/`).
They are not measured effort.

| | Lines | What it is |
|---|---|---|
| Carries over | about 90k | Saves, the week loop, economy, salary cap, contracts, recruitment, competitions, the club loop, sponsors, facilities, the UI kit, the art pipeline, CI |
| Rebuilt | about 37k | The match sim, its view and art, the match scene, the scoreboard, the match report, the lineup screen |
| Left out of v1 | about 9k | Card Week, Roguelite, the Grand Final Week demo, the one-on-one challenges |

## Starting choices

Leon chose these on 16 December 2026. The spec's
[Decisions](../specs/basketball-live-match.md#16-decisions) section holds the reasons and
the six questions still open.

1. Five a side, with a squad of about 12.
2. An Australian setting.
3. v1 is League career plus the club loop.
4. The "Big Coach" family name with a basketball subtitle.
5. Cut over only after the match is signed off, and after this repository's player art
   and club loop have stopped changing.

## What changes from rugby league to basketball

| Rugby league today | Basketball |
|---|---|
| 9 on the field, bench of 4, squad cap 30 | 5 on court, bench of 5, squad of about 12 |
| 9 positions in 4 groups | 5 positions in 3 groups |
| Speed, Strength, Stamina, Handling, Kicking, Footy IQ | The same six with Kicking renamed Shooting and Footy IQ renamed; a fixed height added |
| Sets of five tackles | Shot-clock possessions |
| The tackle contest and the wrestle | The shot contest, the post-up and the rebound |
| Attack and defence presets | Pace and shot mix; man, zone or press |
| Set plays from the attack coach | Pick and roll, isolation, post-up, off-ball screens |
| Coach calls, one a set | Timeouts and live calls, limited per half |
| The sin bin | Foul trouble and fouling out |
| Draws and golden point | Overtime; no draws |
| Tries, tackles, line breaks | Points, rebounds, assists, steals, blocks |
| Weather | None; the game is indoors |

## Stage 0: design

Done by the [match design spec](../specs/basketball-live-match.md). It leaves one
number to be settled by watching: quarter length (its O1).

## Stage 1: fork, and build the match

**Set-up**

- A new repository cloned from this one with its history, keeping this one as a git
  remote. GitHub will not fork a repository into the account that owns it.
- The inherited deploy workflows are switched off in the fork. It has its own
  [dev site](../basketball-deployment.md) (added 23 December 2026).
- All new code goes in `src/match/hoops/`. Nothing that exists is renamed or deleted.
  The one existing file the fork edits is `src/main.ts`, to add the lab's route.
- `main` here is merged into the fork regularly. With one line of one existing file
  touched, that merge has almost nothing to conflict with.

**Reused as it is:** the 20 Hz engine's fixed step and `Runner`, replay from a seed,
Flag codes, 2D bodies and steering.

**Made sport-neutral here, then shared:** the engine's snapshot type, the part of the
lab's controller that drives a match, the knob registry, and the balance harness's
sweep, statistics and run loop. Four PRs in this repository separated them from the
rugby league code with no change in behaviour, all merged on 17 December 2026; the
spec's [Code](../specs/basketball-live-match.md#14-code) section lists them.

**Built new:** slices M1 to M9 in the spec's
[delivery table](../specs/basketball-live-match.md#15-delivery), each with lab sign-off.
M1 is one possession with placeholder art, and it answers the biggest risk first: can
ten bodies in half a court be followed on a phone.

**Stage 1 ends** when a full match meets its balance bands and Leon has watched it in
the lab and signed it off. If the match is not worth watching, nothing in the club shell
has been spent.

## Stage 2: cut the club shell over

One last merge from this repository, then in this order. From here the fork diverges and
fixes cross by cherry-pick.

1. **Identity.** The name, the Android and iOS app ids, the save keys in
   `src/core/storageKeys.ts` (prefixed `nrl-sim-`, `nrl-live-match-` or `nrlsim.`
   today), the analytics project, the
   hosting projects, the app icon, and the `nrl1` prefix on Flag codes
   (`src/match/core/flag.ts`), so a code from one game is not read by the other. Two games on one web origin share browser storage,
   so the save keys must change before the first public build.
2. **Saves.** Reset to version 1. That removes about 60 migration steps and a 20 MB corpus of
   old saves.
3. **Remove** the modes left out of v1, and the UK pack, before rewriting anything.
4. **The player model.** Positions, groups, the two stat renames, height, career
   tallies, lineup slots, squad sizes, and a regenerated fixed catalogue (about 800 players
   today, built by `scripts/build-opening-player-stock.ts`). Five rugby league traits
   have no basketball meaning and are removed with it: Don't Argue, Offload King,
   Finisher, Big Boot and Hitman.
5. **The match contract.** Team sheets, the result, events, experience, awards, the
   quick score model for unwatched fixtures, and match recovery.
6. **Delete** `src/match/league/`, the rugby league view layers, and the tests that
   import them (about 200 files for `league/` today; about 240 with the view and lab).
7. **Screens.** The scoreboard, a box score for the match report, a five-slot lineup
   with rotation, tactics, the playbook, coach calls, and the squad, player and recruit
   screens.
8. **Content.** About 660 commentary lines, the rules page of the Guide, tutorial hints,
   drills, mini missions and club mascots.
9. **Grounds art.** An outdoor court in place of the club pitch; the training paddock,
   video room and sponsor board lose their rugby league props.
10. **Season rules.** No draws, overtime, a ladder by wins.
11. **Economy.** Wages, cap and gate re-tuned for a squad of 12, checked with the soak.
12. **Sound.** Bounce, net, rim, buzzer and shoe squeak in place of tackle and whistle.
13. **Tests and documents.** New match tests, the season playthrough, the phone layout
    checks, the balance workflow, and the agent instructions.

## Stage 3: play-test and ship

The soak, the persona play-testers, the phone performance budget, a dev site and tester
builds.

## Risks

- **Readability.** Ten bodies in half a court on a phone. M1 tests it before anything
  else is built.
- **Cherry-picks after the cutover.** The two stat renames touch about 90 source
  files, so later fixes from this repository will conflict there. Keep the rename as a
  script that can be run over an incoming patch.
- **Player art is moving here.** The chibi work is still in progress. Forking does not
  wait for it, because Stage 1 keeps merging; the cutover does.
- **Attention.** Two games share one set of agents and one person for decisions.

## Not yet known

- Whether the legacy 16-club fixtures path in `src/systems/fixtures.ts` is still live
  beside the competition calendar. It decides how much of that file the fork keeps.
- How many of the 12 facilities carry rugby league props in their art. Three were found
  by reading (training paddock, video room, sponsor board); the rest were not checked
  one by one.
- The exact count of tuning knobs. The fork starts its own tuning reference at M1.
