# Flag Finn’s camp clash before the Silver City pack opens

**Roguelite only · 1 · Opening objective · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. Take forward if the paired playtest supports telling the coach early.

## Who sees this

Season one of the two Silver City Roguelite presets only. Require `state.roguelite`, `derbyBranch(state)` and the `thin` or `ready` preset. Exclude ordinary Local and Academy starts. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

Before the first card turns over, let the coach know that sending Finn to Big Mick’s camp will leave a hole in the side for the Broken Hill derby. Let them work out whom to recruit.

1. On the existing founding pack screen, show the Week 5 decision, the Round 2 clash, the personal invitation for finishing camp and the current cover by name and natural position. For example, “Send Finn to camp and he’ll miss the derby. Right now Reg Tie-Up, a prop, would cover halfback.”
2. Use the pinned fixture and current squad projection. Show uncertainty if the fixture is unconfirmed. If someone cannot play or nobody can cover, give the real reason. Never hard-code the example, name a recommended card or expose a hidden draw.
3. Keep the message visible without extra taps. Preserve Skip, Reveal all, one-at-a-time and the saved pack and picks. No early booking, extra prompt on resume, changed draw, new reward or guaranteed permanent card.

## How to check

In fresh starts expect Reg Tie-Up in thin cover and Clancy Tacklebox in ready reserve. Check small phones, larger text, reload before confirmation and an already confirmed pack. Verify the Week 5 offer still needs an explicit choice.

**Done when** both Silver City openings show the correct current stakes before any reveal and the existing Week 5 booking, saved pack and all other starts behave as before.
