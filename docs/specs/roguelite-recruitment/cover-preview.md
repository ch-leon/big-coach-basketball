# Preview how a signing changes Silver City’s derby cover

**Roguelite only · 2 · Recruitment preview · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. Try this if coaches want cover but miss how changing another position can free up a replacement. It can be tested separately from the opening warning.

## Who sees this

Season one of the two Silver City Roguelite presets only. Require `state.roguelite`, `derbyBranch(state)` and the `thin` or `ready` preset. Exclude ordinary Local and Academy starts. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

Make the knock-on effect visible before money changes hands. A new hooker can let the old hooker fill in at halfback.

1. While the camp decision is pending, compare the current cover with the projected cover after playing one legal recruit from the founding pack. Use the same signing, release, cap and automatic placement rules as Play. Respect Finn’s protection. Never commit, draw, reserve a new player or alter the selected side during a preview.
2. Add one short conditional line in the revealed recruit detail when cover changes. Example — “Sign Bodhi at hooker and Hayden Paewai could cover Finn.” Describe lost cover or an uncovered slot honestly. Retain the fee, salary, payout and refusal. Omit a redundant tip if cover stays the same.
3. Recompute on opening the detail and after roster, lineup, availability or finance changes. Hide the projection after the decision closes. Signing never sends Finn automatically.

## How to check

With thin cover, Bodhi Stampton costs $8,000 and frees Hayden Paewai. With ready cover the same signing leaves Clancy Tacklebox. Test a blocked signing, an injury, an edited lineup, exhausted cash, a required release, reopening and reload. Compare the preview with applying the same legal action to a copy.

**Done when** the displayed change agrees with the real signing and subsequent cover projection in both presets, and previewing or cancelling leaves money, roster, cards, saves and random streams untouched.
