# Remember a familiar recruit from a previous Roguelite career

**Roguelite only · 6 · Player memories · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. A later experiment in recognition. Test separately from the weekly challenge.

## Who sees this

Only ordinary Local and Academy Roguelite careers with `state.roguelite`. Keep this experiment out of the Silver City comparison, authored playtests and separate weekly saves. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

When a familiar recruit returns, help the coach recall one thing that player actually did in an earlier Roguelite career.

1. Start with a single verified fact, such as starting a League final for the coach. Record only eligible Roguelite appearances, using a stable, versioned player identity from the catalogue and a durable completed fixture. Skip uncertain matches, same-name players, generated identities without a stable key and forfeits without a starting sheet.
2. Show at most one short line on a later eligible recruit detail. For a Local career, the note could read “Started a Local final for you in a previous career.” Never carry over ability, salary, contract, entitlement or an old team’s result into the current simulation.
3. Keep a bounded local Roguelite record separate from the card library. Deduplicate on retries and imports. Respect profile isolation, storage failure and clearing history. No read, write, prompt or backfill from other modes. No upload or personal names entered by a coach.

## How to check

Use two separate eligible careers, one other-mode career with the same catalogue player and one namesake. Check an unresolved ID, new profile, duplicate import, unavailable storage and history clearing. Existing recruiting and unlocks must still work.

**Done when** a correctly matched returning player can show one true earlier Roguelite event. Other careers neither contribute nor display memories, and deleting or losing the history cannot change gameplay.
