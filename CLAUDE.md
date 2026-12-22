# NRL Sim — notes for agents

> **This is the basketball fork.** Read `.claude/rules/basketball-fork.md` first: it says what may be changed here, and it wins where it disagrees with this file.

A Kairosoft-style rugby league club sim: Phaser 3 + TypeScript, all art generated
in code. Read `docs/ARCHITECTURE.md` for structure and conventions, `README.md` for
running it.

Follow AGENTS.md for the development process (issues, build, check, prove, play-test, merge,
release). Deploys and releases (dev site, prod tags, rollback) are in `docs/deployment.md`;
never push a `vX.Y.Z` tag unless Leon has said that build is the release.

Game text follows [docs/hub/tone.md](docs/hub/tone.md): cheeky footy-lifestyle humour is welcome (about 12+); gambling stays flavour text only, and paid random rewards are never allowed.

## Checks (what CI runs on every PR)

```bash
npx tsc --noEmit -p tsconfig.tools.json  # Node scripts, Vite and Capacitor config
npx vitest run                          # unit tests
npm run build                           # check the game and tests, then bundle
```

## Screenshots

Don't commit screenshots. Use the webkit job's per-shard `e2e-webkit-<group>` artifact
(kept 7 days), or drag images into the PR description. Only the reference sets in
`docs/screenshots/18/` and `docs/screenshots/broadcast-quiet/` live in the repo, plus the
brand assets in `docs/design/big-coach/assets/` (family icons and the game captures social
posts and videos are built from; see its README).

## Where things are decided

- Start at the [project hub](docs/hub/README.md) and use the [project library](docs/project/README.md)
  to find design research, proposals, review discussions and historical records.
- Record new design decisions and their evidence in the relevant spec or the
  [decision log](docs/project/records/decision-log/README.md). Keep the spec,
  feature summary and roadmap in step in the PR that changes them. When a
  proposal is still open or an experiment is default-off, say so explicitly.
- Use this repo's issues and PRs for live delivery status. Keep verified
  findings in `docs/status/` and follow the [maintenance guide](docs/project/maintenance.md)
  when reviewing or updating the project.
- `docs/specs/` holds one spec per ticket. The live match sim's design is
  `BAK-207-live-match-sim.md` (architecture) and `BAK-208-match-rules-and-skills.md`
  (rules, traits, tactics, fatigue). BAK-208 is a living doc: its delivery table (§9)
  says what has shipped, and each mechanic ships as its own PR with lab sign-off.
- `docs/specs/BAK-208-tuning.md` lists every match-sim knob: its name, file, current
  value and what moving it does.
- The match lab (`/#lab`) is where a person watches the sim and signs a mechanic off.

## Balance experiments — the harness exists, use it

Do not write throwaway scripts to measure the match sim. There is a harness for
that (`balance/README.md`):

- Every knob in the tuning reference can be overridden by name (`wrestle.gripBase`,
  `fatigue.runCost`, `presets.defence.rush.lineSpeed`, …) without editing code;
  `npm run balance -- --list` prints them all with their values.
- A **plan** (`balance/plans/*.json`) lists scenarios (who plays whom: ratings,
  stats, clubs, tactics, traits, starting legs) and variants (overrides, or a sweep
  of values). `npm run balance -- --plan <file> --jobs <cores>` plays every variant on
  every scenario over many seeds and writes `report.md`, with the §7 targets marked
  and changes beyond luck starred. `--resume` continues a stopped run.
- Runs are kept on the **`balance-log`** branch (`scripts/balance-log.sh publish
  <run>`); its `INDEX.md` lists every run with a link to its report.
- `.github/workflows/balance.yml` re-runs `balance/plans/standard.json` on every
  match-code change to `main` and compares it with the previous run.

To write scenarios or run an experiment, follow the `balance-experiments` skill
(`.claude/skills/balance-experiments/SKILL.md`).

## Conventions

- Match the surrounding code: comment density, naming, the footy vocabulary.
- Every match-sim number belongs in the tuning reference; when one changes, update
  its row and the spec section it came from.
- The sim is deterministic: same seed, same match. Adding a dice roll reshuffles every
  seed's match, so compare averages over many seeds, not one seed against itself.

## Cloud environment

Cursor cloud agents and Claude Code on the web both bootstrap from
`scripts/cloud-setup.sh` (idempotent; details in AGENTS.md). It uses the Node 22
line from CI. Vite and vite-node require at least Node 22.12 on that line.
