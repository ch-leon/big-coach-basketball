# This repository is the basketball fork

`ch-leon/big-coach-basketball` was cloned from `ch-leon/nrl-sim` on 17 December 2026
at `9eb7a132`. It will become the basketball game. The plan is
`docs/plans/2026-12-basketball-fork.md` and the match design is
`docs/specs/basketball-live-match.md`; read both before building.

These rules add to `CLAUDE.md` and `AGENTS.md`, which still describe the rugby league
game this started from. Where they disagree, this file wins.

## Stage 1: add the basketball match, change nothing else

The repository is in Stage 1 until Leon signs the match off in the lab (slice M9).

- New code goes under `src/match/hoops/`, its tests under `tests/match/hoops/`, and
  its documents under `docs/`. Nothing that exists is renamed, moved or deleted.
- The one existing source file that may be edited is `src/main.ts`, to add the
  `/#hooplab` route. Keep that edit to a few lines beside the existing `/#lab` route.
- Do not edit the rugby league code, the club shell, `CLAUDE.md`, `AGENTS.md`,
  `docs/ARCHITECTURE.md` or the workflows. If the basketball match needs a change in
  shared code (`src/match/core/`, `src/match/lab/runControl.ts`,
  `src/match/balance/{sweep,stats,run}.ts`), make it in `ch-leon/nrl-sim` and merge it
  in. `tests/qa/sportNeutral.test.ts` lists the shared files.
- Reason: `nrl-sim` keeps moving, and this repository merges it. A merge only stays
  free of conflicts while nothing here touches a file that exists there.

## Merging nrl-sim

```bash
git fetch nrl-sim main
git merge nrl-sim/main
```

Merge, never rebase. The remote is set not to fetch tags; do not push release tags
here. Do the merge on a branch, and let `fork check` and `full suite` check it on its PR.
Land that PR with a merge commit, not a squash, which would drop the shared history.

## Building the match

- Follow the spec's delivery table (§15), one slice at a time, each with an issue in
  this repository and a "done when" line. The order is fixed.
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
- The quick check is `.github/workflows/fork-ci.yml` (one job, `fork check`): both typechecks,
  the production build, and the basketball, shared match code and boundary tests. The
  inherited `CI` workflow is switched off with the deploy, Pages, Android, balance and
  nightly QA workflows, in the repository's settings, not by editing their files. Do
  not switch them on: the inherited unit shards were too slow for their 15-minute cap,
  `deploy-dev.yml` and `deploy-prod.yml` name the rugby league game's sites, and
  `pages.yml` would publish the whole game over the lab's.
- The repository is public, so nothing private goes in code, issues or pull requests.
- Every merge to `main` deploys https://ch-leon.github.io/big-coach-basketball/, by
  `.github/workflows/fork-pages.yml`. It opens the match lab only, on purpose
  (`docs/basketball-deployment.md`).
- The whole test suite runs on GitHub too: `.github/workflows/fork-full-suite.yml`, on
  every pull request and every push to `main`. Its verdict is the job `full suite`, green
  only when every test file passed and ran exactly once. Both `fork check` and `full
  suite` must be green on the PR's head commit before it merges.
- So a full local run (`npx vitest run`) is not needed before merging a PR or after
  merging nrl-sim. While building, run the tests for what you changed. To run the whole
  suite on a branch without a PR: `gh workflow run "Fork full suite" --ref <branch>`.
- A slow new test file goes in a named part of that workflow, and in its `NAMED` list.
- Push when the work is ready, not to test.
