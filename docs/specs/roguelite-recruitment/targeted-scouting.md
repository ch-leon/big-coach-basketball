# Try one targeted scout redraw in the first five League matches

**Roguelite only · 4 · Scouting · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. Prototype if the partnership test shows coaches know what they want but cannot pursue it. The price and limit below are proposed trial settings.

## Who sees this

Only ordinary Local and Academy Roguelite careers with `state.roguelite`. Keep this experiment out of the Silver City comparison, authored playtests and separate weekly saves. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

Give the coach one informed risk. When a Rare prop appears, they can ask for another prop or another Rare recruit.

1. Once in season one, offer this action on an ordinary recruit still on offer in a post-match pick earned from one of the first five regular League fixtures. Require a keep remaining. Honour normal pick expiry. Exclude founding, library, Decree, staff-supplied, upgrade, forced and legacy offers.
2. Show “Keep position” and “Keep rarity”. Change only the selected player slot. The other attribute is free to vary. Respect the normal eligible pool, recruit floor, reservations, cap, release and duplicate checks. Disable an option with no legal alternative. Keep all other offers, keeps and pinned cards intact.
3. Show the surrender, current club-cash reroll fee and resulting weekly price before confirmation. Use the normal escalating fee, starting at $1,500 in a fresh week. Never charge real money. Consume one use and advance the Roguelite card stream only on a saved success. Show the replacement and let the coach spend a keep normally.
4. Persist usage on the Roguelite career. Revalidate a stale tap. Cancellation, shortage, failed save or empty pool preserves cash, RNG, original card, reservation and allowance. A reload cannot redraw again. Leave the existing full reroll intact.

## How to check

Exercise both filters, the final keep, no candidate, insufficient cash, failed write, double tap, reload, expired offer, a sixth-match offer and a new career. Compare unaffected offers and random streams with the unchanged path.

**Done when** exactly one eligible player can be replaced under the chosen constraint for the displayed club fee, once per eligible run, with no extra keep, free retry or change in another mode.
