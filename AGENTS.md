# NRL Sim

> **This is the basketball fork.** Read `.claude/rules/basketball-fork.md` first: it says what may be changed here, and it wins where it disagrees with this file.

Start with the [project hub](docs/hub/README.md) for what NRL Sim is, what's in it and what's next. The repository is the source of truth for project documentation, design, decisions and delivery evidence. GitHub issues and pull requests in this repository track live work.

Game text follows [docs/hub/tone.md](docs/hub/tone.md): cheeky footy-lifestyle humour is welcome (about 12+); gambling stays flavour text only, and paid random rewards are never allowed.

This file covers how work moves through the repo. `CLAUDE.md` covers how the game
is built, where decisions live, and the conventions. The cloud setup below is the
full version; `CLAUDE.md` only points here.

## Development process

1. **Issues.** Work comes in as GitHub issues, each with a plain "done when" line.
   Leon sometimes opens issues himself straight from a Claude planning session.
   Treat those like any other issue and pick them up from the issue list.
2. **Build.** Any of Cursor cloud agents, Claude Code or Codex, whichever has usage
   left (the split shifts with usage). One change per PR. Big refactors run alone.
3. **Check.** Always a different tool from the one that built it. The checker
   reviews against the issue's "done when" line and the diff, and lists problems
   rather than rewriting.
4. **Prove.** CI must be green: `check`, the `webkit (<group>)` shards and the
   `webkit` aggregate on the PR, plus the QA workflow (nightly, or run on demand).
   Nothing is done on an agent's say-so. Screenshots go in the PR or the CI artifact,
   never in a commit (`CLAUDE.md`, **Screenshots**).
5. **Play-test.** Leon gets the live build link (https://ch-leon.github.io/nrl-sim/)
   and one line on what to try. Bugs he finds are batched into one fix-up PR.
6. **Merge.** The PM bot merges PRs that are green and checker-approved
   ("CHECKER VERDICT: APPROVE" from an independent checker) without waiting for
   Leon, and tells Leon only if a merge breaks something. Post one short update,
   and stay quiet when nothing changed.
7. **Release.** A merge to `main` goes to the dev site (https://nrl-sim-dev.pages.dev)
   by itself. Prod (https://play.straightcooked.com, also https://nrl-sim.pages.dev) only changes when a plain `vX.Y.Z` tag
   is pushed from `main`, and only when Leon says a build is locked in: agents never
   tag on their own. The steps, checks and rollback are in
   [docs/deployment.md](docs/deployment.md).

In every PR that changes the game, update [Features](docs/hub/features.md) under
**Recently added**, the [roadmap](docs/hub/roadmap.md) when relevant, and any
affected spec or decision. Record a new product decision in the relevant spec or
the [decision log](docs/project/records/decision-log/README.md), with its date,
status and evidence. Keep open questions visible in the spec or roadmap.

Save playtest findings and delivery evidence in the PR or the relevant
`docs/status/` report. Follow the [project maintenance guide](docs/project/maintenance.md)
for scheduled reviews, release evidence and work that needs Leon's decision.

## Checks

What CI runs on every PR:

```bash
npx tsc --noEmit -p tsconfig.tools.json
npx vitest run
npm run build  # checks the game and tests before bundling
```

## Cursor Cloud specific instructions

`scripts/cloud-setup.sh` installs Node 22 if the image does not already have it,
runs `npm ci` when `node_modules` is missing or stale, and links a Chromium that
matches `playwright-core` at `/opt/pw-browsers/chromium`.

- Cursor cloud agents run it from `.cursor/environment.json` (`install`) when the
  environment is built.
- Claude Code on the web runs it from the SessionStart hook in `.claude/settings.json`,
  only when `CLAUDE_CODE_REMOTE=true`. A failure is logged and the session continues.

`npm run e2e:season` and `npm run e2e:perf` launch that Chromium (`CHROMIUM_PATH`
overrides the path). `npm run e2e:webkit` needs WebKit, which setup does not install:

```bash
npx playwright-core install --with-deps webkit
```
