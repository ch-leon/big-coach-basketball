# This repository is the basketball fork

`ch-leon/big-coach-basketball` was cloned from `ch-leon/nrl-sim` on 17 December 2026
at `9eb7a132`. It is now the basketball game: the club plays basketball matches, and the
rugby league match and its modes are gone. The plan for the whole game is
`docs/plans/2026-12-basketball-whole-game.md`; the build order is issue #129; the match
design is `docs/specs/basketball-live-match.md`. Read them before building.

These rules add to `CLAUDE.md` and `AGENTS.md`, which still describe the rugby league
game this started from. Where they disagree, this file wins.

## Where things are

- `src/match/hoops/` is the match engine, its view and its lab. It knows nothing of the club.
- `src/match/club/` joins the two: a club's lineup, plan and players become the match's
  sheets, and the match's result and box score come back. `src/scenes/clubMatch.ts` is the
  match you watch from the club.
- `src/match/core/`, `src/match/lab/runControl.ts` and `src/match/balance/{sweep,stats,run}.ts`
  are the parts a match of any sport uses. `tests/qa/sportNeutral.test.ts` keeps them apart
  from the club and from basketball.
- One thread at a time changes match results: they all move the same knobs and bands.
- Saves restarted at version 1 with their own storage keys (`src/core/storageKeys.ts`).
  A rugby league career does not open here.

## nrl-sim

Updates from `ch-leon/nrl-sim` stopped on 24 December 2026 (Leon's decision). Do not merge it.
To bring one fix across, copy it by hand in its own pull request and name the source commit.
The inherited workflows that are left still drive the rugby league game; nothing runs them.

## Building the match

- Take work in the build order, issue #129, each piece with an issue in this repository and a
  "done when" line. It replaces the order of the spec's delivery table (§15), which still says
  what each match slice contains. Only one match engine issue is worked on at a time.
- The sim is state plus phase modules, not a chain of classes (spec §14). Each
  contest is a function that can be tested with a seed and a situation.
- It is deterministic: same seed, same match. All randomness comes from the seed.
- Every number is a knob, registered by name with `src/match/core/knobs.ts` from the
  first slice, and listed in `docs/specs/basketball-tuning.md` with its value and
  what moving it does.
- The lab at `/#hooplab` is where a person watches the sim and signs a slice off. It
  drives its `Runner` with `RunControl` from `src/match/lab/runControl.ts`.
- The numbers in the spec are starting points. When a measured number disagrees with
  the spec, change the knob, update the tuning reference and the spec section, and
  say so in the PR.
- No real league, team or player names, and nothing that recreates a specific
  existing game.

## Issues, pull requests and CI

- Issues and pull requests for basketball live in this repository. A number in a
  document written before the fork (`#1586`, `#1595`) is in `ch-leon/nrl-sim`.
- The process in `AGENTS.md` holds: an issue with a "done when" line, build, an
  independent checker's verdict posted on the PR, checks green, squash-merge.
- **A merge closes its issue.** Put `Closes #N` in the PR body for every issue it finishes, one
  line each. A number in the title does not close anything. If the PR finishes only part, write
  `Part of #N` and say on the issue what is left.
- **Then check.** Right after merging, run `gh issue view N --json state` for each one. If it is
  still open, close it with a comment that links the PR. Do this too when an issue was finished
  by a PR that did not name it. The work is not done until its issue is closed.
- **New issues go to the backlog.** Filing what you find is welcome. Give it the `triage`
  label and no milestone, and leave it out of the build order. Only the owner's say-so takes the
  label off and gives it a place. Do not build an issue that still has it, unless it stops `main`
  from working or blocks the issue you are on; say so on the issue. An issue the owner asked for
  is already triaged and does not get the label.
- The quick check is `.github/workflows/fork-ci.yml` (one job, `fork check`): both typechecks,
  the production build, and the match and shared-code tests. The
  inherited `CI` workflow is switched off with the deploy, Pages and Android
  workflows, in the repository's settings, not by editing their files. Do
  not switch them on: the inherited unit shards were too slow for their 15-minute cap,
  `deploy-dev.yml` and `deploy-prod.yml` name the rugby league game's sites, and
  `pages.yml` would publish over this repository's own site.
- The repository is public, so nothing private goes in code, issues or pull requests.
- Every merge to `main` deploys https://ch-leon.github.io/big-coach-basketball/, by
  `.github/workflows/fork-pages.yml`, then opens it to check that the club game and the match
  lab came up (`docs/basketball-deployment.md`).
- The whole test suite runs on GitHub too: `.github/workflows/fork-full-suite.yml`, on
  every pull request and every push to `main`. Its verdict is the job `full suite`, green
  only when every test file passed and ran exactly once. Both `fork check` and `full
  suite` must be green on the PR's head commit before it merges.
- **The club is played in a browser on every merge**, before the site is published:
  `scripts/e2e-club.mjs`, by `.github/workflows/fork-club-play.yml`. PRs do not run it. If yours
  changes how a week, a match or a season's end is played, run `npm run e2e:club` first (about two
  minutes). A new dialog that stops the week needs its button in the script's `ON_SCREEN` table.
- So a full local run (`npx vitest run`) is not needed before merging a PR. While building, run the tests for what you changed. To run the whole
  suite on a branch without a PR: `gh workflow run "Fork full suite" --ref <branch>`.
- A slow new test file goes in a named part of that workflow, and in its `NAMED` list.
- Push when the work is ready, not to test.
