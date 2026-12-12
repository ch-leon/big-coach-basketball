# Show who actually started at halfback in the Silver City derby

**Roguelite only · 2 · Match feedback · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. Follow the paired test if coaches cannot tell whether their plan reached the pitch.

## Who sees this

Season one of the two Silver City Roguelite presets only. Require `state.roguelite`, `derbyBranch(state)` and the `thin` or `ready` preset. Exclude ordinary Local and Academy starts. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

At full time, answer the coach’s question about who ran the side while Finn was at camp.

1. Attach one line to the existing report for the authored Round 2 fixture only. Read the selected halfback from the actual starting sheet, using the fixture ID, side and starting slot. Never infer him from the current squad, match winner or the player finishing at halfback.
2. Use confirmed participation to distinguish camp attendance, Keep, cancellation or an unavailable player. For example, “Finn went to camp. Hayden Paewai started at halfback against Broken Hill.” A coach who keeps Finn may still pick another starter. Say only what the saved facts support.
3. Use an existing match record where possible. If a small additional snapshot is needed, keep it on the relevant Roguelite career only. Suppress unsupported claims for a forfeit or a save missing kick-off evidence. Never simulate the fixture again.

## How to check

Verify both presets, both decisions, a changed lineup after booking, injury, absent cover, a forfeit, reload and watched versus skipped matches. A missing stored fact cannot turn a Week 5 projection into a reported starter.

**Done when** the report names the actual starting halfback whenever evidence exists and cannot invent a starter, an attendance reason or a claim that a signing won the match.
