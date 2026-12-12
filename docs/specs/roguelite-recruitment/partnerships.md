# Test whether a winger changes the halfback a coach signs

**Roguelite only · 3 · Playing styles · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. Second playtest after the Silver City result. Use the existing partnerships from #944 and PR #957.

## Who sees this

Use standard Local Roguelite test saves only. Require `state.roguelite` with the Local start. Exclude Silver City, Academy and other authored starts. No changes to the existing partnership rules. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

Check whether a coach spots a useful Common player because of the rest of the side, then recognises the partnership during a real match.

1. Prepare two matched standard Local Roguelite saves with the same opponent, affordable ordinary offer, keeps left, prices and legal Cut-out. Put a Finisher or Jets winger on the open edge in one. In the other use a comparable winger without that pairing. Keep the Playmaker halfback and the higher-rated alternative available in both. Record any unavoidable differences.
2. Ask for the coach’s pick and expected play before revealing the result. Record the actual lineup and call, who received the ball, metres and breakdown or turnover. A poor read, missed runner or different receiver is useful evidence. Never award a scripted try.
3. If the decision is clear, try the same comparison for an Offload King prop and a Jets fullback. Keep the existing rules for support, fallback and spills. Propose a further combination only if the coach can describe the expected benefit and cost.

## How to check

Check the recap against actual match participants on a phone. Separate differences in player recognition from match outcomes. Make no balance claim from a few runs. This test leaves existing Card Week pairing logic and shared match simulation untouched.

**Done when** the issue records the comparable saves, choices with and without the eligible partner, a real match example and a decision on whether another Roguelite combination or a clearer cue is worthwhile.
