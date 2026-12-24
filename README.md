# NRL Sim

A Kairosoft-style rugby league club management sim. Build your grounds, recruit
and train a squad, and watch Nines matches play out. Phaser 3 + TypeScript, with
every pixel of art generated in code.

**Play it:** https://ch-leon.github.io/nrl-sim/ (deployed from `main`; installable
as an app from the browser's share / install menu)

**Project docs:** Start at the [project hub](docs/hub/README.md) for the roadmap,
current features, decisions and project library.

## Develop

Use Node 22.12 or later in the 22.x series, matching the cloud setup and CI.

```bash
npm install
npm run dev      # http://localhost:5173 (add `-- --host` to open it on a phone on the same Wi-Fi)
npm test         # vitest
npm run build    # typecheck + production build into dist/
npm run soak         # headless 5 seasons × 20 seeds through every club system, with invariant checks
npm run e2e:season   # phone-sized (844×390) playthrough of a full season in Chromium, screenshots in e2e-output/
```

`e2e:season` uses `playwright-core` with an existing Chromium (`/opt/pw-browsers/chromium`,
or set `CHROMIUM_PATH`); it never downloads a browser.

CI runs the typecheck, tests and build on every PR. Merges to `main` deploy to
GitHub Pages and to the dev site (https://nrl-sim-dev.pages.dev) automatically; prod
(https://play.straightcooked.com) only updates for a release tag. How to cut, check and roll back
a release: [docs/deployment.md](docs/deployment.md). Architecture notes live in `docs/ARCHITECTURE.md`
and feature specs in `docs/specs/`.

### Starting a fresh Codex Cloud chat

Even when `HEAD` and `origin/main` match, both can be behind GitHub. Paste this
before your task in a new chat. See [AGENTS.md](AGENTS.md) for the full workflow.

```text
Check git status first. If there are uncommitted changes or untracked files,
leave them untouched and ask before continuing. Resume ongoing work on its
agreed branch. For a review, use the exact PR, branch or commit I named.

For a new change in a clean checkout, run git fetch origin main and verify
that origin/main matches FETCH_HEAD. If the fetch fails or the commits differ,
stop and tell me why. Create a new branch from the verified origin/main.
Read AGENTS.md and docs/hub/README.md. Use Node 22.12 or later in the 22.x
series and run npm ci if dependencies are missing or outdated.
```

## Progression report

Run `npm run qa:progression -- --seed 541 --out e2e-output/progression` to compare
three seasons of player XP across ages, potential and training facilities. See
[how the progression report works](docs/specs/541-progression-report.md).

Run `npm run qa:sponsors` to print the sponsors' season table: what three clubs earn
from named sponsors in each league, their Snags, and when each sponsor signs. See
[the sponsors spec](docs/specs/club-loop-stage-3b-sponsors.md) (Season table).

## Match lab

The live match simulation (`docs/specs/BAK-207-live-match-sim.md`) is being
built in the open at **https://ch-leon.github.io/nrl-sim/#lab**. Pick two
teams and a seed, then play, pause, step one tick, slow down or scrub back.
**⚑ Flag** copies a code like `nrl1:7:1240:crushers~larrikins:…` that pins the
exact moment on screen with your note — paste it into an issue or chat and the
same frame can be rebuilt. `#lab?flag=<code>` (or the Load button) reopens it.
**Skills** switches the special-skill sandbox (`docs/specs/BAK-208-match-rules-and-skills.md`
§3): as rolled, none, or every player a superstar (`#lab?traits=stars`). The **H / A**
pickers set each side's attack and defence preset (§5: Grind, Balanced, Expansive,
Kick-chase, All-out · Slide, Rush, Compressed), e.g. `#lab?hatk=expansive&adef=rush`;
the line under them names the style each side is playing. Changing any picker restarts
the match from the kick-off on the same seed. `#lab?knobs=live.receiverMargin:0` (any
knob names from `npm run balance -- --list`, comma-separated) plays the match with those
values, to watch a mechanic on and off on the same seed.
The **mood** picker beside each side's tactics sets how its heads are (`#lab?hmor=30&amor=70`; 50 is
neutral): cranky players drop more ball and get caught ball-watching.
**Legs** starts everyone fresh, on last-ten-minute legs or cooked (§8,
`#lab?legs=late`, `legs=spent`); a bar over a tackled carrier shows the wrestle (§8.1).
**Bench** sets how hard both coaches rotate their four interchange players (off,
standard, heavy; `#lab?bench=heavy`): after a try the most tired men jog off and fresh
ones jog on (**ON!**). Every try is followed by a drop-kick conversion (**GOAL!** or
**MISSED!**), and late in a close match the kicker drops for a **FIELD GOAL!**.
The lab plays a whole Nines match: two 9:00 halves with the clock and score in the
label, half-time and full time; **⏩** skips to the next break. Speed streaks mark
anyone sprinting, and a thin gas bar sits under the carrier and whoever is sprinting
at him (§8.2); **COOKED!** means a player's legs are spent,
**RUN DOWN!** that a carrier was caught from behind after a break.
Balance experiments (many seeds, knobs overridden by name) run headless with
`npm run balance` — see `balance/README.md`.
Every tunable number, with its file and current value, is listed in
`docs/specs/BAK-208-tuning.md`.

### Replay one tackle and restart [#1406](https://github.com/ch-leon/nrl-sim/issues/1406)

With `npm run dev`, open [Reapers v Wolves, seed 1, tick 470](http://localhost:5173/#lab?seed=1&home=rival-reapers&away=rival-wolves&tick=470&knobs=runningLines.on%3A0%2Clive.fullbackEarlyPull%3A0.6)
in a fresh private window for the default 60 m field. This uses the normal Match Lab
camera and generated teams. The links restore revision 33 running lines and early
fullback positioning to reproduce the one-on-one tackle. Leave the pickers alone,
collapse **Lab tools** and press
**▶** at 1×. For a clip, record from the paused start through Dane Addison's catch
at tick 574, about five seconds later.

| Tick on [`7b502fc`](https://github.com/ch-leon/nrl-sim/commit/7b502fc8aaa7cdc565f5a88150f7bc50fe983458) | What to watch |
| --- | --- |
| 470 → 474 | Taj Quartermaine holds at dummy half, then releases the pass. |
| 480 → 484 | Deakin Stampton catches and carries. |
| 495 → 523 | Dane Fonoti wraps Stampton, then brings him down. Only these two players share the tackle picture. Stampton keeps the ball. |
| 541 → 552 | Both individual sprites return for the play-the-ball. Stampton rolls it back at 552. |
| 556 → 562 → 574 | Quartermaine collects and passes. Addison catches. |

Reload to repeat from 470 or [open the wrap at 510](http://localhost:5173/#lab?seed=1&home=rival-reapers&away=rival-wolves&tick=510&knobs=runningLines.on%3A0%2Clive.fullbackEarlyPull%3A0.6)
in a new tab. For an exact tick, pause and focus the scrub slider. **←** and **→**
move one tick within the range already played. **⏭** can advance past that range.

Run `npm run e2e:webkit -- --lab-replay-only` to compare all 105 ticks with their
snapshots. The match shard saves `webkit/lab-replay/frames.json` under `e2e-output/`.
It pairs field positions in metres with world pixels, facing, depth, sprite visibility,
contact members, ownership and flight. The separate `views` list records who was in shot
as the camera followed play.
