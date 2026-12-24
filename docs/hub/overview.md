# Overview

Last updated 24 December 2026

## The pitch

Coach one small-town basketball club. Build the place up, look after a squad of 12, watch the
matches and climb three leagues of eight. A club game in the Kairosoft manner, in Phaser 3 and
TypeScript, with every pixel of art generated in code. "Big Coach Basketball" is a working name.

## Play it

The club game is at [ch-leon.github.io/big-coach-basketball](https://ch-leon.github.io/big-coach-basketball/), in
a browser, with the phone held sideways. Every merge to `main` updates it. The
[match lab](https://ch-leon.github.io/big-coach-basketball/#hooplab) and the
[dunk reel](https://ch-leon.github.io/big-coach-basketball/#hooplab?reel=all) are on the same site. From a
checkout: `npm install`, then `npm run dev`.

## Development checks

- On a dev build, select **Back** from the first **New club** step to reach the
  slots. Tap the BIG COACH logo five times quickly or visit the site with
  `?labs=1`. Then choose **Settings → Developer settings**. The
  [build flags](../../src/labs/flags.ts) disable these entry points for release.
  The [setup screen](../../src/ui/title.ts) controls which test options appear.
- The [match lab](https://ch-leon.github.io/big-coach-basketball/#hooplab) lets you select the
  teams and seed, then watch, pause, step and scrub the match.
- Follow the [local commands](../../AGENTS.md#checks). `fork check` and `full suite` must both be green on
  a pull request.

## How work moves

The [development process](../../AGENTS.md) covers issues, building, independent
review, CI, QA, playtesting and merging. For implementation conventions, see
[CLAUDE.md](../../CLAUDE.md) and [the architecture guide](../ARCHITECTURE.md).
