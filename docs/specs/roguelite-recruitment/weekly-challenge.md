# Compare the same weekly Roguelite opening with friends

**Roguelite only · 6 · Shared starts · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. Explore only after the five-game record is accurate. This is a separate optional Roguelite start.

## Who sees this

Offer only inside the explicit Roguelite → Local setup. After creation require `state.roguelite` and the saved challenge identity. Never convert a standard save. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

Let two coaches compare decisions from the same opening on their own devices, even when their personal collections differ.

1. Offer the challenge only after the coach explicitly selects Roguelite and Local in setup. Create a separate save with an explicit weekly challenge identity. Pin a week key, rules and catalogue versions, starting squad, schedule, cash, cap, difficulty, eight cards and a common loan library. Never replace a personal save or grant borrowed unlocks.
2. Use the same initial offers and deterministic offer sequence for identical actions. Use the existing separate card stream. Apply eligibility changes caused by different choices normally. Preserve a saved challenge through a week rollover. If a version is incompatible, explain and refuse comparison.
3. At five recorded regular League fixtures, show the record, a short opening identifier and the actual signings. Offer a deliberate copy or share action with a preview and cancel. Omit personal names, account IDs, save contents and hidden cards. Keep it local and optional. No automatic publishing, online ranking, reward or shared profile writes.
4. Proposed pilot settings — use Monday 00:00 UTC for the global week boundary and a fixed empty loan library for the first test. Keep personal memories, progression and earned library cards out of the challenge.

## How to check

Compare two fresh profiles with different libraries on the same version. Repeat identical actions, then vary one pick. Test rollover, incompatible version, cancel, offline use, absent share API and exit to a normal save. A replay of the challenge may never overwrite an existing career.

**Done when** two eligible profiles start with equivalent teams, opponents and offers, and can choose to share comparable five-game results without changing a personal save or exposing the challenge in other modes.
