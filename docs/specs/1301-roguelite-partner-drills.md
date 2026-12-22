# Roguelite partner drills

Decision of 2026-12-12, implemented for [#1301](https://github.com/ch-leon/nrl-sim/issues/1301).
Deck release 10 adds six common, single-use training options at weight 3 each in ordinary match picks, capped at 9 across all eligible partner drills. They use the Matchday family. They never enter an opening pack, library, staff gift or Decree pick.

| Card | First role | Partner |
| --- | --- | --- |
| Draw and Pass | Half +1 Footy IQ | Outside back +1 speed |
| Chase in Pairs | Outside back +1 stamina | Different outside back +1 stamina |
| Hit the Bags | Prop or lock +1 strength | Hooker +1 stamina |
| Mentor Session | Age 30+ takes 5 fatigue | Age 21 or under gains 1 Footy IQ and 1 stamina |
| Cover Training | Bench player +1 Footy IQ | Starter in a related slot +1 strength |
| Edge Combination | Second-rower +1 speed | Centre +1 strength |

Both players must be at the club, on the squad and able to train. A match suspension alone permits training. Each stat needs a full point of headroom below its stored ceiling and the stat maximum. A mentor needs room for all five fatigue points. Counters, ceilings and positions remain unchanged.

Natural positions determine the roles, with two team-sheet rules. Cover Training compares the bench player's natural position with the starter's assigned slot using the existing related-position table. Chase in Pairs also accepts cover named at fullback, wing or centre. Ordinary outside backs often have no stamina headroom. A cover player uses their own stored stamina ceiling.

The review lets the coach pick either person first, shows only valid partners and lists both names, roles, before and after values and ceilings. Removing either pick or cancelling costs nothing. A changed quote requires a fresh choice. The two outcomes, any fatigue and the consumed card are one save.

[System tests](../../tests/systems/partnerDrills.test.ts) cover each real draw and save, changed roles, availability, fatigue and ceiling boundaries, retry and excluded careers. [Review tests](../../tests/ui/partnerDrillReview.test.ts) exercise both orders, cancellation, slot changes and the saved result. Local seed 574 supplies four pairs directly and Chase in Pairs with a hooker and second-rower covering the wings. Local seed 575 supplies Mentor Session.
