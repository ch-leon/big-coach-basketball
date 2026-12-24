---
name: balance-experiments
description: Write scenarios and run balance experiments on the basketball match with the repo's harness (npm run balance). Use when asked to test, measure, tune or compare match balance, try knob values, or report results. Do not write ad-hoc measurement scripts; this harness does it.
---

# Balance experiments

The harness plays the basketball match headless over many seeds and counts what happened,
with any knob overridden by name. Commands: `balance/README.md`. Knob meanings:
`docs/specs/basketball-tuning.md`. Design targets: `docs/specs/basketball-live-match.md`.

Do only what was asked: write a plan, run it, or report it. An experiment never changes game
code or a knob's default; overrides exist so that nothing in `src/` has to change.

## 1. One plan, one question

Write the question in the plan's `description`, such as "Does a zone give up more threes
between even sides?" It names what to measure (a column in the report), which knobs or plans
move it, and the scenarios where it matters. List the knobs with:

```bash
npm run balance -- --list
```

## 2. Write the plan

Plans are JSON files in `src/match/hoops/balance/`. Copy the nearest one there and change it.
Keep the scenarios few, and always include an even one, so that an effect can be told from a
mismatch. A misspelt knob fails the check, so check before running.

## 3. Check, run, keep

```bash
npm run balance -- --check --plan src/match/hoops/balance/<plan>.json
```

```bash
npm run balance -- --plan src/match/hoops/balance/<plan>.json --jobs 4
```

`--resume balance/runs/<run>` carries on a stopped run. Keep `--jobs` at 4 or fewer on a
machine that other sessions share. Runs are ignored by git.

## 4. Report back

- Lead with the answer to the question, then the numbers, the seeds and the command.
- One seed is luck. Compare averages, and say when a difference is inside the noise.
- Read the baseline row first: it says what is already outside its target.
- When a knob's default should change, that is its own pull request, with its row in the
  tuning reference and the spec section updated. Only one thread changes match results at a time.
