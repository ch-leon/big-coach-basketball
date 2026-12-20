# Roguelite catalogue study · December 2026

[#1304](https://github.com/ch-leon/nrl-sim/issues/1304) · [Expansion tracker](https://github.com/ch-leon/nrl-sim/issues/1289) · [Legal plays by ID](2026-12-roguelite-card-proofs.md) · [Small phones and larger text](2026-12-roguelite-card-phones.md)

## Main findings

- All 120 definitions have a legal play. Across 500 Local careers, the scripted coach used 115 distinct IDs by the fifth League pick. A legal alternative on seed 143 raises coverage to 116. Cup Night, Razzle, Pin Them Back and Short-side Session have separate setups. Every pack and match pick had the expected number of choices.
- Variety increased at a cost to upgrades. Among ordinary weekly slots, repeats fell from 33.7% to 18.6%, level II offers from 19.2% to 10.8% and level III from 4.0% to 1.4%. The final deck produced 124 level III plays including staff deliveries. All 31 additions supporting upgrades have separate level III checks. Recheck these rates before expanding the deck again.
- The final Local sample fielded a compatible pair in 135 careers, unlocked its route in 11 and recorded a matched attempt in 10. The fixed rule skips paid staff hires and construction. The separate coached runs show what those purchases can unlock with an empty library.
- The shared Academy pack occasionally offers a weaker signing. All 186 blocked specialist offers on the final deck could be kept and signed after selling a stronger incumbent to a funded rival. That trade-off belongs to the coach.
- No ordinary ID was played in every Local career on any deck. Even counting multiple uses in one career, the most played ordinary ID reached 323 plays in 500 careers on the final deck. The script favours upgrades. Human preferences and match balance remain separate questions.

## Tested builds

The game revision identifies the code being measured. The QA checkout is the local revision recorded in the JSON after installing the same measurement scripts. The three QA checkouts used byte-identical draw, control, contrast and playbook scripts. For each pair below, the only differences under `src/` are inside `src/qa/`. Each set of controls uses the main baseline for its economy. The more recent [phone checks](2026-12-roguelite-card-phones.md) and [career checks](2026-12-roguelite-career.md) used later builds.

| Sample | Game revision | QA checkout recorded in JSON |
| --- | --- | --- |
| Before rebalance, save v62 | `ccdc45ee70a7a7fd822e0a21270067eb91b3c7de` | `b2d0ff5d268631359c2f1677b46381f02949019b` |
| After rebalance, save v63 | `2e8392a9eb074e477db86429f200c9dac3a9ff32` | `0d9f686f35a7e07daf9822993511e89bb962378b` |
| Release candidate, smaller repeat | `2babfd5bd7940b1b0bcd318b34b07cba949353f2` | `e5546acda9d540c17af3673289c3824bcec16846` |

Unless labelled otherwise the figures below use the full post-rebalance sample on save v63, with excluded starts compared to main `762f242a85269bf8004cdf06c2995b01234b72b3`. It pins the four published deck sizes before the opening roll. Version 0 is an original unversioned career. The inventory takes the union of active sources, verifies that each ID resolves to the same definition in this save, then counts the ID once. New recruit faces, tiers, levels, staff copies, Finn’s reward and migration-only IDs never add definitions.

Each row in the main comparison uses the same Normal AU Local seeds 1–500 with no library. Each career advances through five League games using the ordinary simulation and AI coaching. There are four five-card weekly picks and one three-card Decree. We reload the actual slot and independently import the same bytes after games three and five. A repair or change to the state fails the run.

| Version | IDs | Pack | Bankable | Weekly | Decree | Games | Save checks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 55 | 37 | 37 | 49 | 6 | 2,500 | 1,000 |
| 3 | 70 | 48 | 48 | 60 | 10 | 2,500 | 1,000 |
| 7 | 90 | 67 | 67 | 80 | 10 | 2,500 | 1,000 |
| 12 | 120 | 67 | 67 | 106 | 14 | 2,500 | 1,000 |

Including the smaller live samples below, the four versions cover 8,000 openings, 11,500 League games and 4,600 save checks. The pre-rebalance repeat has the same denominators. The separate coaching decisions, progression probes and final release checks do not contribute to either sample.

The [legal play index](2026-12-roguelite-card-proofs.md) connects each ID to a real play. On the first measured version containing each card, 250 of the 254 card and source combinations produced a measured play. The four remaining weekly conditions have separate checks. The focused suites test both acceptance and refusal.

| Wave | Added | Legal and blocked cases |
| --- | --- | --- |
| 55 → 70 | 15 | [6 traits](../../tests/systems/rogueliteTraitCards.test.ts), [5 specialists](../../tests/systems/rogueliteSpecialists.test.ts), [4 Decrees](../../tests/systems/rogueliteDecrees.test.ts) |
| 70 → 90 | 20 | [4 traits](../../tests/systems/rogueliteTraitCards.test.ts), [13 specialists](../../tests/systems/rogueliteSpecialists.test.ts), [3 attack coaches](../../tests/systems/rogueliteAttackCoaches.test.ts) |
| 90 → 120 | 30 | [4 Decrees](../../tests/systems/rogueliteTactics.test.ts), [8 sponsors](../../tests/systems/rogueliteSponsors.test.ts), [6 partner drills](../../tests/systems/partnerDrills.test.ts), [6 preparations](../../tests/systems/roguelitePreparations.test.ts), [6 club expenses](../../tests/systems/clubExpenses.test.ts) |

### Release candidate check

On `2babfd5bd7940b1b0bcd318b34b07cba949353f2`, the release candidate check repeated all controls against main `9f8693aaf8a9c6682827790f9ac574591e5249f4`. It replayed the 120-card Local seeds 1–50, all 500 Academy openings with seeds 1–25 continuing into the League, all five coaching contrasts and the three-season promotion probe. The 375 live League games and 150 save checks reproduced the earlier reports, excluding the revision field.

### Pre-rebalance comparison

The initial game revisions were `70a4b8b25ebc867748da36ebe1d5767936b5b120`, `44063bf96ca5ef8116401875b2aba640ffe6be46`, `5e5552114bce140570fcb35b15610d34d13941e3` and `cd858c372e5310966dc7ae74289fe94f41aede4f`. The repeat on `ccdc45ee70a7a7fd822e0a21270067eb91b3c7de` pinned the same four sizes and used the original main revision for control hashes. The table below keeps this earlier economy separate from the current figures.

| IDs | Non-staff weekly | Repeats | II / III offered | II / III played | Selected / available | Mean cash | Mean cap room | Tight |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | 9,364 | 3,157 | 1,795 / 372 | 1,583 / 334 | 123 / 0 | $45,250 | $81,708 | 28 |
| 70 | 9,378 | 2,581 | 1,527 / 262 | 1,321 / 236 | 158 / 0 | $43,354 | $73,276 | 43 |
| 90 | 9,389 | 2,086 | 1,172 / 163 | 1,041 / 157 | 120 / 6 | $45,652 | $71,835 | 44 |
| 120 | 9,397 | 1,750 | 1,017 / 127 | 918 / 124 | 135 / 11 | $48,060 | $74,232 | 40 |

After removing the checkout revision field, all 16 opening and five-game reports matched across the rebalance. This comparison covers the four deck sizes and four profiles. The longer controls below still detect an economy change.

## What appeared

The first view of each pack or pick counts once. Family shares use all displayed slots including staff deliveries. Only ordinary draws establish distinct ID coverage. Decrees are always Special. The denominator for each source is its number of eligible definitions, including conditional cards.

| IDs | Source | Slots | Squad | Club | Matchday | Special | From staff |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | Founding | 4,000 | 59.0% | 31.1% | 5.5% | 4.4% | 0 |
| 55 | Match | 10,000 | 50.3% | 23.7% | 20.0% | 6.0% | 636 |
| 70 | Founding | 4,000 | 61.5% | 29.4% | 5.0% | 4.2% | 0 |
| 70 | Match | 10,000 | 51.6% | 23.2% | 19.2% | 5.9% | 622 |
| 90 | Founding | 4,000 | 62.2% | 29.1% | 5.2% | 3.6% | 0 |
| 90 | Match | 10,000 | 50.2% | 24.0% | 19.9% | 5.9% | 611 |
| 120 | Founding | 4,000 | 62.2% | 29.1% | 5.2% | 3.6% | 0 |
| 120 | Match | 10,000 | 43.2% | 26.6% | 25.0% | 5.2% | 603 |

| IDs | Pack seen | Weekly seen | Decree seen | Legal IDs | Non-staff weekly slots | Repeat IDs | II offered | III offered |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | 37/37 | 48/49 | 6/6 | 54/55 | 9,364 | 33.7% | 19.2% | 4.0% |
| 70 | 48/48 | 59/60 | 10/10 | 69/70 | 9,378 | 27.5% | 16.3% | 2.8% |
| 90 | 67/67 | 78/80 | 10/10 | 88/90 | 9,389 | 22.2% | 12.5% | 1.7% |
| 120 | 67/67 | 102/106 | 14/14 | 116/120 | 9,397 | 18.6% | 10.8% | 1.4% |

A repeat is a non-staff ID already seen in this career’s pack, selected library cards or earlier picks. Level II or III requires an upgrade on the face and a legal play or keep. All three percentages use ordinary weekly slots. A second one-shot card can repeat without offering an upgrade. A natural trait on a player does not count as a card level. The played totals include all successful plays at that level, including staff deliveries. The separate [regular-season upgrade study](2026-12-roguelite-career.md#upgrades-over-a-regular-season) follows the first 100 seeds in each wave through games five and fourteen.

| IDs | Repeat slots | II / III offered | II / III played | Most played ordinary ID | Plays including repeats |
| --- | --- | --- | --- | --- | --- |
| 55 | 3,157 | 1,795 / 372 | 1,583 / 334 | `propSigning` | 448 |
| 70 | 2,581 | 1,527 / 262 | 1,321 / 236 | `propSigning` | 339 |
| 90 | 2,086 | 1,172 / 163 | 1,041 / 157 | `assistantCoach` | 325 |
| 120 | 1,750 | 1,017 / 127 | 918 / 124 | `analyst` | 323 |

The [duplicate test](../../tests/qa/rogueliteCatalogue.test.ts) funds three copies of each available specialist and added attack coach on separate branches, starting with five specialists on the 70-card deck and all 21 on the two larger decks. The fixture sets reputation to 50 for Razzle. One Cash Injection covers the $72,000 total for a Gold recruit from $60,000 starting cash. Each reaches level III at the quoted prices and refuses a fourth copy after import. The [trait tests](../../tests/systems/rogueliteTraitCards.test.ts) exercise each of the ten new traits through level III on its original recipient.

### Legal receipts by source

A visible card can still be refused. The study runs the actual play on a copy of the offered state, with a legal target. Each preparation must reach a played fixture in the main run and earn its history entry on settlement. The first two columns cover 500 empty and 500 fully collected openings respectively. Weekly and Decree counts use the 500 empty-library Local runs. Staff supply cannot fill a gap. The final column names the weekly cases covered by targeted fixtures in the [per-ID record](2026-12-roguelite-card-proofs.md). [Draws after setup](2026-12-roguelite-career.md#draws-after-setup) repeats an ordinary first season after entering the Cup, assigning a kicker and equipping Short-side raid. The Championship probe below covers Razzle.

| IDs | Pack | Selected library | Weekly | Decree | Targeted weekly checks |
| --- | --- | --- | --- | --- | --- |
| 55 | 37/37 | 37/37 | 48/49 | 6/6 | `cupNight` |
| 70 | 48/48 | 48/48 | 59/60 | 10/10 | `cupNight` |
| 90 | 67/67 | 67/67 | 78/80 | 10/10 | `cupNight`, `razzleAttackCoach` |
| 120 | 67/67 | 67/67 | 102/106 | 14/14 | `cupNight`, `pinThemBack`, `razzleAttackCoach`, `shortSideSession` |

In the first three catalogues the scripted coach eventually used each ID that had a successful legal check in the Local sample. In the 120-card sample it passed up the only offer of Chase in Pairs. Replaying the legal alternative on seed 143, week seven, raised both players’ stamina. The [offer details](2026-12-roguelite-card-proofs.md#targeted-checks) include both players and the exact gains. The 115 chosen IDs and 116 playable IDs count distinct definitions across the 500 careers.

## Partnerships

The historical [#1291 comparison](2026-12-founding-partnerships.md) found 24 immediate hints and 91 more packs where playing one card exposed another recruit’s hint. We additionally require the second recruit to be playable in the resulting state. “Extra after one” excludes packs with an immediate recruit hint. The two-card preview independently checks both play orders after all eight reveals. It requires at least one recruit. The historical comparison only counts a route ending in a recruit. “Extra shown” excludes packs with an immediate hint. “Ready” requires a shown route needing no further preparation after both plays. Each column counts packs once per 500. The original build had no two-card preview. The later previews still leave the coach with a play to buy or a facility to build.

| IDs | Immediate | Extra after one | Preview shown | Extra shown | Ready |
| --- | --- | --- | --- | --- | --- |
| 55 | 24 | 91 | — | — | — |
| 70 | 25 | 96 | 109 | 101 | 0 |
| 90 | 35 | 58 | 70 | 59 | 0 |
| 120 | 35 | 58 | 70 | 59 | 0 |

We also check the resolved starters before each week and after the fifth pick. One route needs a Playmaker halfback and a Finisher or Jets winger. The other needs an Offload King prop and a Jets fullback. Available means an owned and equipped Cut-out or an unlocked Offload with coach calls enabled. Matched attempts come from the user side’s League match events. A carry records a successful release to the matched runner.

The six numbers in each timing column count careers first reaching that state before game one, then after games one through five. A pair first appearing after game five has no subsequent trial in this window.

| IDs | First selected, 0–5 | Never | First available, 0–5 | Never | Careers with use | Attempts / carries |
| --- | --- | --- | --- | --- | --- | --- |
| 55 | 78 / 12 / 10 / 14 / 9 / 0 | 377 | 0 / 0 / 0 / 0 / 0 / 0 | 500 | 0 | 0 / 0 |
| 70 | 93 / 11 / 17 / 22 / 15 / 0 | 342 | 0 / 0 / 0 / 0 / 0 / 0 | 500 | 0 | 0 / 0 |
| 90 | 59 / 15 / 16 / 16 / 14 / 0 | 380 | 0 / 1 / 3 / 1 / 1 / 0 | 494 | 5 | 29 / 4 |
| 120 | 59 / 24 / 17 / 12 / 21 / 2 | 365 | 0 / 3 / 0 / 5 / 3 / 0 | 489 | 10 | 58 / 14 |

### Can a coach unlock it with no library?

The fixed rule assembles compatible starters but makes no paid appointment and builds no facilities. Before the 90-card release there is no Width attack coach in the card pool. A Direct hire does not teach Cut-out. A blueprint opens construction and the coach must still build the office. That is why a selected pair can finish five games with no available call.

A separate Normal Local check pins each catalogue and searches seeds 1–2,500 in order with no library. It stops each route at the first pack to produce a matched carry under either setup, retaining earlier failures. It uses only the specified opening cards in each qualifying pack and passes later picks. For the edge, put Playmaker at halfback and Finisher or Jets on a wing by signing or trait. Hire Width from Staff & Board for $19,000, buy Cut-out for $10,000 and equip it. For the middle, acquire Offload King at prop and Jets at fullback using the trait cards or their specialists. Play the blueprint and spend $30,000 on the level-one Coach’s Office. The original catalogue has neither of those two trait cards. The first qualifying middle pack on the 70-card release was seed 1,898, outside the main 500.

The probe checks that the pair is selected before the extra spend and available after setup and reload. It requests the call when legal on the matchday sheet. Games continue until the first matched carry or five League fixtures. A repeat simulation with each game’s saved call list must give an identical result before settlement. “Calls” counts submitted inputs. “Attempts” counts named play events including missed releases. For Offload, “Grind” repeats the same career with Grind attack and automatic interchange off. These targeted runs show a route through normal play. They cannot estimate the odds of drawing it or winning.

| IDs | Route | Seed | Opening cards | Total cost | Games | Calls / attempts | No release | Matched / carries |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | Cut-out | 17 | `playmaker`, `finisher` | $29,000 | 2 | 27 / 18 | 4 | 12 / 1 |
| 70 | Cut-out | 8 | `halfbackSigning`, `rare-signing:winger` | $53,000 | 1 | 10 / 10 | 1 | 6 / 2 |
| 70 | Offload | 1898 | `offloadKing`, `jets`, `blueprint:coachsOffice` | $30,000 | 3 | 29 / 16 | 14 | 1 / 1 |
| 70 | Offload · Grind | 1898 | `offloadKing`, `jets`, `blueprint:coachsOffice` | $30,000 | 2 | 24 / 18 | 15 | 2 / 2 |
| 90 | Cut-out | 24 | `halfbackSigning`, `finisher` | $37,000 | 3 | 37 / 19 | 5 | 10 / 1 |
| 90 | Offload | 258 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 5 | 60 / 35 | 31 | 0 / 0 |
| 90 | Offload · Grind | 258 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 5 | 51 / 20 | 19 | 0 / 0 |
| 90 | Offload | 437 | `specialist:link-man`, `specialist:support-runner`, `blueprint:coachsOffice` | $54,000 | 5 | 58 / 27 | 26 | 0 / 0 |
| 90 | Offload · Grind | 437 | `specialist:link-man`, `specialist:support-runner`, `blueprint:coachsOffice` | $54,000 | 5 | 55 / 28 | 28 | 0 / 0 |
| 90 | Offload | 497 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 2 | 25 / 13 | 12 | 1 / 1 |
| 90 | Offload · Grind | 497 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 5 | 55 / 26 | 25 | 0 / 0 |
| 120 | Cut-out | 24 | `halfbackSigning`, `finisher` | $37,000 | 3 | 37 / 19 | 5 | 10 / 1 |
| 120 | Offload | 258 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 5 | 60 / 35 | 31 | 0 / 0 |
| 120 | Offload · Grind | 258 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 5 | 51 / 20 | 19 | 0 / 0 |
| 120 | Offload | 437 | `specialist:link-man`, `specialist:support-runner`, `blueprint:coachsOffice` | $54,000 | 5 | 58 / 27 | 26 | 0 / 0 |
| 120 | Offload · Grind | 437 | `specialist:link-man`, `specialist:support-runner`, `blueprint:coachsOffice` | $54,000 | 5 | 55 / 28 | 28 | 0 / 0 |
| 120 | Offload | 497 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 2 | 25 / 13 | 12 | 1 / 1 |
| 120 | Offload · Grind | 497 | `offloadKing`, `specialist:support-runner`, `blueprint:coachsOffice` | $38,000 | 5 | 55 / 26 | 25 | 0 / 0 |

On both the 90-card and 120-card builds, the first two qualifying Offload openings were seeds 258 and 437. With the usual attack and rotation, the prop had the right support on all 62 named attempts. Of those, 57 ended without a release and none connected with the preferred runner. On seed 497, Offload King, The Support Runner and the office blueprint cost $38,000 including construction. The pair connected in game two. That branch had 13 supported attempts and 12 without a release. The same pack with Grind and automatic interchange off went five games without a matched carry. The call was available throughout. The [contact rule](../../src/match/league/live/contact.ts) still requires an offload and a nearby legal receiver.

## Decisions and cost

The scripted coach plays opening cards in deal order, then selected library cards in display order. For player targets it favours a suited starter. It holds a refused card if possible, retries before the next week and discards an opening card if it cannot be kept. Each weekly choice prefers the first playable upgrade, then the first playable card, then a legal keep, then a pass. It can keep two ordinary cards or one Decree. It buys and equips Cut-out when the attack coach and cash allow it.

Opening prices use the remaining cash at each decision. Weekly prices use cash at first display and include staff deliveries. Each Local cohort has 4,000 opening decisions and 10,000 weekly slots. Money and salary room are means after the fifth choice. Tight cap counts careers with 10% or less signing room. Unused cards are those left in the hand.

| IDs | Opening too dear | Weekly too dear | Unused | Mean cash | Mean cap room | Tight cap | Hand full / discards | Passes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | 116 | 289 | 19 | $45,250 | $81,708 | 28 | 0 / 0 | 0 |
| 70 | 163 | 335 | 59 | $43,354 | $73,276 | 43 | 0 / 0 | 0 |
| 90 | 168 | 319 | 144 | $45,652 | $71,835 | 44 | 0 / 3 | 0 |
| 120 | 168 | 239 | 140 | $48,060 | $74,232 | 40 | 0 / 3 | 0 |

With 90 and 120 cards, the three Local opening discards were all competing Width appointments. Seeds 282 and 302 had already hired Kicking. Seed 414 had hired Direct. The [order test](../../tests/qa/rogueliteCatalogue.test.ts) signs either coach first from the same pristine opening. There is only one job.

## Other starts

All profiles use seeds 1–500 for openings. For Academy and the two collected profiles, seeds 1–25 continue through the first five League games. Academy starts with an empty library. Partial owns the first eight definitions eligible for banking. Mature owns every such definition in that version. Cards already in the pack cannot take a library slot. The first selected card rotates with the seed, followed by the next two available. There are no rerolls.

Library counts are total offers and selections across the opening sample. Upgrade and repeat counts use the smaller live sample. The non-staff column supplies their denominator. Each row has 500 weekly slots, a further 75 Decree slots and 50 import and reload checks.

| IDs | Profile | Packs | Library shown / chosen | Pack IDs | Immediate / extra | Preview shown | Weekly IDs | Decree IDs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | Academy | 500 | 0 / 0 | 37/37 | 0 / 95 | — | 48/49 | 6/6 |
| 55 | Partial | 500 | 2,313 / 1,479 | 37/37 | 24 / 91 | — | 48/49 | 6/6 |
| 55 | Mature | 500 | 13,640 / 1,500 | 37/37 | 24 / 91 | — | 48/49 | 6/6 |
| 70 | Academy | 500 | 0 / 0 | 48/48 | 0 / 103 | 103 | 58/60 | 10/10 |
| 70 | Partial | 500 | 2,504 / 1,488 | 48/48 | 25 / 96 | 150 | 58/60 | 10/10 |
| 70 | Mature | 500 | 18,856 / 1,500 | 48/48 | 25 / 96 | 189 | 57/60 | 10/10 |
| 90 | Academy | 500 | 0 / 0 | 67/67 | 0 / 71 | 71 | 77/80 | 10/10 |
| 90 | Partial | 500 | 2,860 / 1,498 | 67/67 | 35 / 58 | 120 | 77/80 | 10/10 |
| 90 | Mature | 500 | 27,566 / 1,500 | 67/67 | 35 / 58 | 131 | 77/80 | 10/10 |
| 120 | Academy | 500 | 0 / 0 | 67/67 | 0 / 71 | 71 | 93/106 | 14/14 |
| 120 | Partial | 500 | 2,860 / 1,498 | 67/67 | 35 / 58 | 120 | 97/106 | 14/14 |
| 120 | Mature | 500 | 27,566 / 1,500 | 67/67 | 35 / 58 | 131 | 96/106 | 14/14 |

| IDs | Profile | Non-staff weekly slots | Repeated / II / III | Played II / III |
| --- | --- | --- | --- | --- |
| 55 | Academy | 453 | 134 / 81 / 15 | 72 / 14 |
| 55 | Partial | 449 | 180 / 122 / 19 | 92 / 15 |
| 55 | Mature | 462 | 178 / 101 / 24 | 80 / 19 |
| 70 | Academy | 456 | 123 / 80 / 8 | 63 / 8 |
| 70 | Partial | 451 | 162 / 98 / 20 | 84 / 17 |
| 70 | Mature | 466 | 146 / 86 / 18 | 68 / 18 |
| 90 | Academy | 453 | 97 / 60 / 5 | 48 / 4 |
| 90 | Partial | 457 | 112 / 79 / 9 | 65 / 9 |
| 90 | Mature | 467 | 108 / 68 / 6 | 58 / 5 |
| 120 | Academy | 455 | 79 / 47 / 2 | 40 / 1 |
| 120 | Partial | 456 | 96 / 62 / 3 | 53 / 3 |
| 120 | Mature | 465 | 89 / 59 / 6 | 46 / 4 |

Opening cost checks include the 200 pack slots and any library selections in the 25 live careers. A blocked slot carries a full-hand refusal on its first display. A failed take means the script tried to keep an opening card with five in hand. Empty or short choices cover the pack, weekly pick and Decree.

| IDs | Profile | Opening checks | Opening / weekly too dear | Mean cash | Mean room | Tight | Unused | Blocked slots / takes | Empty / short |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | Academy | 200 | 9 / 18 | $43,150 | $39,848 | 11 | 7 | 0 / 0 | 0 / 0 |
| 55 | Partial | 275 | 36 / 44 | $32,856 | $57,952 | 3 | 8 | 0 / 0 | 0 / 0 |
| 55 | Mature | 275 | 24 / 28 | $31,068 | $71,076 | 1 | 5 | 0 / 0 | 0 / 0 |
| 70 | Academy | 200 | 12 / 14 | $42,461 | $34,284 | 13 | 14 | 0 / 0 | 0 / 0 |
| 70 | Partial | 275 | 42 / 22 | $33,066 | $53,656 | 4 | 10 | 0 / 1 | 0 / 0 |
| 70 | Mature | 275 | 32 / 21 | $35,208 | $60,068 | 5 | 9 | 0 / 0 | 0 / 0 |
| 90 | Academy | 200 | 11 / 17 | $32,946 | $27,024 | 15 | 18 | 0 / 0 | 0 / 0 |
| 90 | Partial | 275 | 48 / 46 | $25,606 | $51,588 | 5 | 19 | 0 / 0 | 0 / 0 |
| 90 | Mature | 275 | 36 / 35 | $31,790 | $67,184 | 3 | 19 | 0 / 0 | 0 / 0 |
| 120 | Academy | 200 | 11 / 12 | $39,727 | $31,136 | 15 | 19 | 0 / 0 | 0 / 0 |
| 120 | Partial | 275 | 48 / 28 | $30,264 | $53,156 | 7 | 15 | 0 / 0 | 0 / 0 |
| 120 | Mature | 275 | 36 / 18 | $34,542 | $65,068 | 5 | 18 | 0 / 0 | 0 / 0 |

The 70-card partial collection, seed 16, had five cards in hand when the coach tried to keep Star Halfback. The game refused that sixth card. The scripted coach discarded the opening card and completed the five games and both save checks. A coach can choose a different order or free a slot.

The opening family totals are shared by all four Normal profiles on each version. Each row below uses the same 500 weekly slots including staff and 25 live careers. “Before / by five” counts a pair selected before the first League game and at any point through the fifth pick. Available uses the same equipment check as Local.

| IDs | Profile | Squad | Club | Matchday | Special | Before / by five | Available | Matched / carries |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | Academy | 48.4% | 21.8% | 22.8% | 7.0% | 0 / 2 | 0 | 0 / 0 |
| 55 | Partial | 47.4% | 22.6% | 24.8% | 5.2% | 2 / 4 | 0 | 0 / 0 |
| 55 | Mature | 48.2% | 22.8% | 22.6% | 6.4% | 2 / 6 | 0 | 0 / 0 |
| 70 | Academy | 52.2% | 20.6% | 20.8% | 6.4% | 4 / 7 | 0 | 0 / 0 |
| 70 | Partial | 48.4% | 24.6% | 20.2% | 6.8% | 5 / 7 | 0 | 0 / 0 |
| 70 | Mature | 49.2% | 22.4% | 21.2% | 7.2% | 5 / 10 | 0 | 0 / 0 |
| 90 | Academy | 52.4% | 19.2% | 22.8% | 5.6% | 0 / 3 | 0 | 0 / 0 |
| 90 | Partial | 50.6% | 24.0% | 21.6% | 3.8% | 2 / 5 | 1 | 10 / 0 |
| 90 | Mature | 52.6% | 23.8% | 19.8% | 3.8% | 3 / 7 | 2 | 22 / 3 |
| 120 | Academy | 43.8% | 23.4% | 27.8% | 5.0% | 0 / 3 | 0 | 0 / 0 |
| 120 | Partial | 40.8% | 27.2% | 27.4% | 4.6% | 2 / 7 | 1 | 10 / 1 |
| 120 | Mature | 42.2% | 28.4% | 24.4% | 5.0% | 3 / 7 | 1 | 14 / 4 |

### Academy opening refusals

The pack IDs are shared between Local and Academy. Ordinary recruit faces can vary with the starting club. A first-view refusal counts a visible offer which cannot be played on the untouched Academy squad. The Assistant Coach role is already filled. The two young specialist centres must improve on the best natural centre. On the 120-card deck, the starting Academy centre rated 50.25–51.25 across these 500 Normal seeds. Wonderkid rates 47 and Footwork Kid 46. Local can play each immediately on the seeds in the ID table.

Keeping a common pack preserves the same discoveries in both starting clubs. It also means the Academy coach can see a future option with a current refusal. The [specialist tests](../../tests/systems/rogueliteSpecialists.test.ts) check the actual comparison when the squad changes. For every refused specialist the study holds that card, obtains a real rival’s bid for the incumbent, completes the sale on a copy, then signs the prospect for the quoted fee and wage. The squad must return to its original size. The measured career stays untouched. The [Assistant Coach regression](../../tests/systems/rogueliteAcademyStaff.test.ts) uses seed 2 on the 120-card deck. Voluntarily releasing the existing assistant and reloading lets the coach claim that card once for a waived appointment fee and $800 weekly wage.

| IDs | Assistant Coach | Wonderkid | Footwork Kid | Specialists signed after sale | Total blocked / pack slots |
| --- | --- | --- | --- | --- | --- |
| 55 | 163/163 | — | — | — | 163/4,000 |
| 70 | 157/157 | 124/124 | — | 124/124 | 281/4,000 |
| 90 | 154/154 | 90/90 | 96/96 | 186/186 | 340/4,000 |
| 120 | 154/154 | 90/90 | 96/96 | 186/186 | 340/4,000 |

## Promotion and later seasons

Seed 573 starts a new Local career on each version. The existing progression helper supplies a 24–0 sporting result for the user’s games so all four versions can pass the same promotion gates. Other clubs, lineups, money, cards and season transitions use the normal game. We enter the Open Cup, try to renew the squad before the gate, count choices in the season when resolved and check that last season’s Decree clears. We verify the eight original discoveries at every completed season and round-trip each closed season and the next two League entries.

A separate branch checks the first playable offer of each ID in the season. Preparations are counted on settlement in the chosen career. With 120 cards this found a legal Chase in Pairs in Local week 16, Local Tradies in Championship week six and Premier week 18, and a Razzle appointment in Championship week seven. The main promotion run settled three Slide Together preparations and one Heavy Rotation.

Every weekly and Decree choice here contained its full set of cards. The last choice from a season can carry across the gate. Cup records the first week a separate Cup Night probe could accept the sponsor on a copy of the live save. It is excluded from random draws. Retirements use the accumulated retired-player ledger. Cash is the club balance at the season gate.

| IDs | Season | League | Picks | Weekly IDs | II / III | Decrees | Cup | Banked | Retired | Cash |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 55 | 1 | Local | 14 | 31 | 10 / 6 | 1 | 7 | 8 | 0 | $179,049 |
| 55 | 2 | Championship | 15 | 33 | 9 / 12 | 1 | 7 | 8 | 45 | $469,307 |
| 55 | 3 | Premier | 15 | 26 | 7 / 5 | 1 | 7 | 8 | 85 | $912,703 |
| 70 | 1 | Local | 14 | 34 | 11 / 4 | 1 | 12 | 8 | 0 | $210,316 |
| 70 | 2 | Championship | 15 | 35 | 7 / 10 | 1 | 7 | 8 | 47 | $600,180 |
| 70 | 3 | Premier | 15 | 34 | 9 / 9 | 1 | 7 | 8 | 88 | $1,000,380 |
| 90 | 1 | Local | 14 | 39 | 8 / 3 | 1 | 12 | 8 | 0 | $298,067 |
| 90 | 2 | Championship | 15 | 42 | 9 / 6 | 1 | 7 | 8 | 50 | $629,828 |
| 90 | 3 | Premier | 15 | 36 | 11 / 9 | 1 | 7 | 8 | 88 | $1,147,028 |
| 120 | 1 | Local | 14 | 47 | 8 / 2 | 1 | 7 | 8 | 0 | $385,800 |
| 120 | 2 | Championship | 15 | 39 | 13 / 4 | 1 | 7 | 8 | 50 | $704,000 |
| 120 | 3 | Premier | 15 | 41 | 11 / 10 | 1 | 7 | 8 | 87 | $1,285,820 |

Across all four catalogues, the promotion reports differed only in their checkout revision and recorded cash balances. The first season closed on the same balance. Under [the main-game prize change](https://github.com/ch-leon/nrl-sim/pull/1310), the Championship title pays $50,000 instead of $80,000 and the Premier title pays $75,000 instead of $150,000. That accounts for the $30,000 lower balance after the second season and the $105,000 cumulative difference after the third. Four Premier expense quotes on the 120-card version also captured the $30,000 lower opening balance. Their recipients, charges and savings matched. Card offers, plays, discoveries and retirement counts matched.

## Five coaching decisions

These are scripted contrasts with a fully collected library and three slots. The script searches from seed 1 for a deal where the chosen and passed-over IDs are both present, outside the random eight. It applies both alternatives to copies of the same state. On the chosen branch it sets the attack, buys and equips the named play or builds the Coach’s Office where needed, reloads and checks the new signings in the first League side. The two balances compare the three cards alone, before any follow-up purchase. The table shows the 120-card version. We repeated all five choices on the 90-card version.

| Plan | Seed | Card that changed the decision | Passed over | Other picks | Cash after picks, chosen / alternative | After setup | Matched / carried |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Edge | 1 | `widthAttackCoach` | `kickingAttackCoach` | `specialist:flying-winger`, `playmaker` | $44,000 / $44,000 | $34,000 | 3 / 1 |
| Offload | 2 | `specialist:link-man` | `propSigning` | `specialist:support-runner`, `blueprint:coachsOffice` | $36,000 / $44,000 | $6,000 | 0 / 0 |
| Territory | 2 | `specialist:left-boot` | `specialist:utility` | `kickingAttackCoach`, `jets` | $36,000 / $52,000 | $25,000 | 0 / 0 |
| Youth | 1 | `specialist:wonderkid` | `centreSigning` | `specialist:apprentice`, `workhorse` | $44,000 / $44,000 | $44,000 | 0 / 0 |
| Veterans | 2 | `specialist:old-general` | `halfbackSigning` | `finisher`, `widthAttackCoach` | $36,000 / $52,000 | $26,000 | 3 / 2 |

- With the edge group, Width enables the purchase of Cut-out for the Playmaker and Flying Winger.
- In the middle, Link Man supplies Offload King for the Jets fullback. The blueprint and office build open the call.
- The territory side starts Left Boot at halfback with the normal fit penalty, assigns his goal kicks and equips Kick-pass.
- The youth side puts Workhorse on the new Wonderkid and fields the Apprentice as well.
- The veteran side starts Old General alongside a Finisher winger with Cut-out equipped.

Human feedback remains open. Ask the coach “Which card changed your decision?” and “What did you deliberately pass up?” The [winger playtest](https://github.com/ch-leon/nrl-sim/issues/1276) covers recognition in play. Match balance requires the existing match harness.

## Exclusions and persistence

The [control fixture](../../tests/fixtures/roguelite-controls.json) records SHA-256 hashes of full serialized gameplay states, including rosters, draws, opponents, balances, unlocks and RNG. Only the schema version is omitted. Each check repeats 2,095 states with every new library key present. Any changed control group or Roguelite profile write fails the command. The measured builds each match their own pre-expansion baseline. The cash rebalance changed only the digest for the six careers advanced through week 12.

| Control group | States | Pre-rebalance | Current | Release |
| --- | --- | --- | --- | --- |
| management | 500 | Same | Same | Same |
| cardWeek | 500 | Same | Same | Same |
| classic | 500 | Same | Same | Same |
| legacy | 500 | Same | Same | Same |
| thin | 2 | Same | Same | Same |
| ready | 2 | Same | Same | Same |
| pinned | 2 | Same | Same | Same |
| imports | 13 | Same | Same | Same |
| weeks | 72 | Same | Same | Same |
| derbies | 4 | Same | Same | Same |

The independent baseline script reproduced all three reference JSON files byte for byte, including the hashes and primary revisions. Management, regular Card Week, Classic and unversioned Roguelite use seeds 1–500. Management and Card Week also advance through week 12 for seeds 1, 250 and 500. Each pick is hashed before passing. Shared starts replace requested seeds 1 and 500 with their published seed. The import group loads the saved Card Week fixtures in schema versions 37–47.

All four Silver City openings dealt `hookerSigning`, `propSigning`, `blueprint:coachsOffice`, `cashInjection`, `training:stamina`, `assistantCoach`, `rare-signing:fullback` and `analyst` in that order.

| Silver City | Decision | Previewed cover | Actual derby halfback |
| --- | --- | --- | --- |
| thin | Keep | Reg Tie-Up | Finn Marlow |
| thin | Send | Reg Tie-Up | Reg Tie-Up |
| ready | Keep | Clancy Tacklebox | Finn Marlow |
| ready | Send | Clancy Tacklebox | Clancy Tacklebox |

The [save stress test](../../tests/qa/rogueliteCatalogue.test.ts) fills an Academy hand, checks refusal of a sixth card, accepts a sponsor, keeps a pending assistant gift and adopts the fifth-match Decree. It verifies the live sponsor and waiting gift before the later save. A separate fixture ages Old General into retirement while an upgrade card is in the hand. It checks import, the retirement ledger, a refused play and no further issue of that player. The [version tests](../../tests/systems/rogueliteDeck.test.ts) exercise denied writes, stale slot identity and forbidden sources.

The [phone study](2026-12-roguelite-card-phones.md) covers the later regular build `9c2f95a9e1a5576740f468de989dd19f66cd0a45` and the integration build `f4ef9539cd1dc044b0564083754724cbe19b44c0`. Both passed 920 of 920 cases across four deck sizes, including 460 accepted touch actions with reloads and 460 refusals. The layouts cover 320×568 with Normal and Larger text, 375×667 with Normal and 390×844 with Larger. The [practice club checks](2026-12-roguelite-career.md#importing-a-practice-club) also verified 17 sample imports. These later checks have their own build and sample records.

## Repeat the study

Run from the repository root with Node 22 and installed dependencies. The study used Node 22.24.0. Each process uses a scratch profile. Each JSON report in `e2e-output/roguelite` includes the checked-out revision. To resume a long cohort, repeat its exact command with `--resume` on the same revision. To check just the opening, pass `--live 0` and choose a separate output directory. A small live sample can use `--runs 5 --live 1 --out e2e-output/sample`.

To replay one entry in the ID table, replace `--runs` with `--seed` on the appropriate version. For example, `npm run qa:roguelite -- --version 12 --profile local --seed 143` checks the Chase in Pairs offer and writes the target key to `e2e-output/roguelite/v12-local-seed143.json`. This leaves the 500-career checkpoint untouched. Use `--profile mature --live 0` for the selected library column. On the release candidate, individual checks reproduced the same targets and effects for six examples spanning all four sources. They covered Playmaker on version 0, Jets on 3, The Support Runner on 7, then Kick and Chase, Slide Together and Chase in Pairs on 12.

```sh
for version in 0 3 7 12; do
  npm run qa:roguelite -- --version "$version" --profile local --runs 500
  for profile in academy partial mature; do
    npm run qa:roguelite -- --version "$version" --profile "$profile" --runs 500 --live 25
  done
  npm run qa:roguelite -- --version "$version" --profile seasons
  npm run qa:roguelite -- --version "$version" --profile informed --runs 2500
done
npm run qa:roguelite -- --profile controls --runs 500
npm run qa:roguelite -- --version 7 --profile contrasts
npm run qa:roguelite -- --version 12 --profile contrasts
```

To reproduce the current baseline independently, use main revision `9f8693aaf8a9c6682827790f9ac574591e5249f4`. Place only `scripts/roguelite-baseline.ts` and `scripts/roguelite-controls.ts` in the `scripts` folder of a clean checkout of that revision. From that checkout run `npx vite-node scripts/roguelite-baseline.ts > e2e-output/controls.json` after creating the output directory. Compare the resulting file to the [fixture](../../tests/fixtures/roguelite-controls.json). The baseline script prints the revision and hashes without reading that fixture. To check the older economies, generate a baseline file on the matching main revision from the tested builds section. The combined hash for those 72 observed weeks changes across the rebalance.

The focused command passed 185 tests in 13 files on the release candidate with the QA harness installed (`08a91e8b7638952d710866d5d0f23ea1fb886a46`). The legal and blocked cases cover upgrades, missing positions, staff dependencies, sponsor settlement, delayed expenses and late unlocks. This command uses Bash brace expansion.

```bash
npx vitest run --maxWorkers=1 --minWorkers=1 \
  tests/qa/rogueliteCatalogue.test.ts \
  tests/systems/roguelite{Deck,TraitCards,AttackCoaches,Specialists,AcademyStaff,Decrees,Tactics,Preparations,Sponsors}.test.ts \
  tests/systems/{partnerDrills,clubExpenses,sponsorDeals}.test.ts
```
