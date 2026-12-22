# Roguelite club expenses

Decision of 2026-12-12, implemented for [#1303](https://github.com/ch-leon/nrl-sim/issues/1303). Deck release 12 adds these common, single-use Club cards to match picks at weight 3 each, capped at 9 across all eligible club expenses. The opening pack, library, staff gifts and Decrees retain their own pools.

| Card | Club contribution | Conditions |
| --- | --- | --- |
| Working Bee | 25% of a new building | Already unlocked and unbuilt. Review names the first legal free plot, or the stadium site. |
| Local Tradies | 20% of an upgrade | One existing building, one level, up to level 3. |
| Coaching Clinic | 50% of a play | Serving attack coach teaches it, reputation permits it and the playbook lacks it. |
| Junior Scholarship | 50% of a signing fee | Listed player aged 21 or under, room on the squad and the full salary fits the cap. |
| Farewell Fund | 30% of a release payout | Age 30 or over. A positive payout, with the player's commitments and protections cleared. At least nine players remain. |
| Old Boys’ Day | 25% of the weekly wage bill | A player aged 30 or over must start the next played League fixture this season. |

## Costs and confirmation

Other discounts apply first, including the Academy and Scout Office signing rates. The card covers its share of the remaining cost, rounded down to a whole dollar and capped at one League match base. A free or unaffordable purchase stays off the list. The first five cards require a named choice and then a separate confirmation. Changing the price, target or career invalidates the old quote.

The club only pays the final amount. The construction spend used for any future demolition refund also records that amount. A Scholarship leaves the player's annual salary and the normal terms of the signing intact. The Farewell Fund’s nine-player floor applies to this grant alone. The ordinary release rules still let a club play short. The action saves the purchase, the matching ledger movement and the receipt in card history together. Closing the review, a refusal or a failed save preserves the card and cash.

## Wages and expiry

[The finance change in #557](https://github.com/ch-leon/nrl-sim/issues/557) retired recurring cash payroll. Old Boys’ Day uses the same weekly squad and staff wage calculation as Tight ship, less any Tight ship saving. Confirmation displays an estimate and the next opponent. The actual bill in the fixture week determines the grant. This adds no weekly debit.

The active grant appears in In play. One pending receipt lives in card history, independent of sponsor deals. Only the frozen starting nine count. A played League match, including a final, settles the receipt as granted or missed. A forfeit rolls it to the next played League match, and trials and cups do not count. A remaining promise expires at season close. Only a grant posts a positive wages entry.

[System tests](../../tests/systems/clubExpenses.test.ts) cover all six draws, quote checks, existing discounts, construction, squad and cap restrictions, the actual played match after reload, invalid saves and repeat settlement. [Review tests](../../tests/ui/clubExpenseReview.test.ts) check each named quote, cancellation, slot changes, save failure and the stored result. Local seed 574 supplies four direct options. One build opens Local Tradies and a direct attack coach opens Coaching Clinic.
