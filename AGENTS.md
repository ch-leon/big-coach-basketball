# NRL Sim

> **This is the basketball fork.** Read `.claude/rules/basketball-fork.md` first: it says what may be changed here, and it wins where it disagrees with this file.

Start with the [project hub](docs/hub/README.md) for what NRL Sim is, what's in it and what's next. The repository is the source of truth for project documentation, design, decisions and delivery evidence. GitHub issues and pull requests in this repository track live work.

Game text follows [docs/hub/tone.md](docs/hub/tone.md): cheeky footy-lifestyle humour is welcome (about 12+); gambling stays flavour text only, and paid random rewards are never allowed.

This file covers how work moves through the repo. `CLAUDE.md` covers how the game
is built, where decisions live, and the conventions. The cloud setup below is the
full version; `CLAUDE.md` only points here.

## Development process

1. **Issues.** Work comes in as GitHub issues, each with a plain "done when" line.
   Before filing, check current main, related issues, open and merged PRs and
   affected systems for overlap, dependencies and blockers. Include **Depends on**,
   **Blocked by** and **Blocks** with links and what must happen first. Include
   unresolved decisions and external requirements. Mark unknowns explicitly.
   Say "none found" only after checking. Link blocking issues in GitHub when possible.
   Recheck before building, including issues Leon opened directly.
   An issue you file from something you noticed gets the `needs triage` label, no
   milestone and no place in the build order until Leon has triaged it. Do not build it before then
   ([rules and exceptions](.claude/rules/basketball-fork.md#issues-pull-requests-and-ci)).
2. **Build.** Use Codex, Claude Code or Cursor according to availability.
   Orca is an optional app for organising workspaces and agent chats.
   Direct local and cloud sessions follow the same process.
   Check for an existing owner or branch before starting. Fetch the latest main
   and use a separate worktree or isolated cloud checkout per change. Keep main
   clean. Continue existing work on its agreed branch. One writer at a time per
   branch, one change per PR. Big refactors run alone.
3. **Check.** Prefer a different AI provider. When unavailable, use a fresh
   independent session with the same provider. Never self-approve or resume the
   builder's conversation for review. The checker must have had no role in
   implementation. Compare the final diff and test evidence against the issue's
   “done when” criteria. Report findings without editing. Record the provider,
   model if known, confirmation of a separate session, reviewed commit SHA and
   verdict on the PR. Explain any same-provider fallback. Recheck new commits.
   If no independent session is available, leave review pending.
4. **Prove.** CI must be green: `check`, the `webkit (<group>)` shards and the
   `webkit` aggregate on the PR, plus the QA workflow (nightly, or run on demand).
   Nothing is done on an agent's say-so. Screenshots go in the PR or the CI artifact,
   never in a commit (`CLAUDE.md`, **Screenshots**).
5. **Play-test.** Leon gets the live build link (https://ch-leon.github.io/nrl-sim/)
   and one line on what to try. Bugs he finds are batched into one fix-up PR.
6. **Merge.** An authorised agent or maintainer can merge without waiting
   for Leon once the current PR head has passed all CI and QA checks in step 4
   and has an independent `CHECKER VERDICT: APPROVE` with the evidence in step 3.
   A fresh same-provider review qualifies under that fallback. No specific bot
   or provider is required. Check the head again at merge time. If it changed,
   repeat review and checks. Respect explicit holds and unresolved blockers.
   The PR body says `Closes #N` for each issue it finishes. After merging, confirm
   each one closed, and close it with a link to the PR if it did not.
   Tell Leon only if a merge breaks something. Post one short update and stay
   quiet when nothing changed.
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

## Switching tools or closing a workspace

Keep decisions in the repo and progress on the GitHub issue or PR. Before a
handover, push the intended commits to the task branch and record the branch,
commit, finished work, evidence, blockers and next action. Confirm the receiving
session can access that revision before handing over writing. Keep private files
and unrelated changes out of uploads. Check what the provider will transfer.
Orca is optional. Use GitHub to resume work from any supported environment.

Before removing a worktree, check for active sessions, uncommitted or untracked
work, local-only commits and changes missing from main, including after squash
merges. Preserve uncertain or unmerged work and confirm before discarding it.

## Checks

What CI runs on every PR:

```bash
npx tsc --noEmit -p tsconfig.tools.json
npx vitest run
npm run build  # checks the game and tests before bundling
```

## Cursor Cloud specific instructions

`scripts/cloud-setup.sh` installs current Node 22 if the image lacks Node 22.12+ on the 22.x line,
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
