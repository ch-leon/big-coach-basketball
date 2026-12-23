# Roguelite card evidence by ID

[Draw study and commands](2026-12-roguelite-catalogue.md) · [#1304](https://github.com/ch-leon/nrl-sim/issues/1304)

Each row is one playable definition. Use the first measured version containing it, as listed in the section heading. The two opening columns show a Normal Local seed, with an empty profile for the eight-card pack or a fully collected profile for the three selected library cards. Weekly and Decree columns use an empty profile and show **seed / save week at choice**. A dash means the source cannot supply the definition. Named fixtures cover conditions outside the random draws.

The study runs the real play action with a valid target on the offered state and requires a play receipt. This proves legal use even when the scripted coach chose another card in the main run. Staff gifts, natural traits, upgrade levels, historical imports and Finn’s reward never add IDs. For sponsors and delayed effects the receipt marks acceptance. A preparation is counted only if it reaches the pitch and settlement records a play.

## Reading the conditions

- **Recruits** must improve their position, fit the cap and squad after any legal release and have an available identity. Signing fees are one, two or three match bases for Common, Rare or Gold, plus any release payout. An upgrade stays with the signed player.
- **Staff** need a vacant role or the exact same appointment to upgrade. The card waives the appointment fee. An attack coach opens purchases and the staff supply cycle.
- **Traits and drills** need an available target with room for each gain. Traits stop at III. Partner drills need two distinct players. Training uses individual ceilings.
- **Blueprints** open construction for a locked facility. Boosters need a playable fixture and stat headroom. Only one preparation can wait for the next eligible match.
- **Decrees** appear as three choices after League game five. Adoption lasts for the season. The lineup and tactic conditions below control the bonus.
- **Sponsors** need a free deal slot and enough remaining eligible fixtures. Their multiplier uses League match income. **Expense cards** require a qualifying payment or wage quote and are capped at one match base.

## Targeted checks

The separate [Draws after setup](2026-12-roguelite-career.md#draws-after-setup) study verifies ordinary weekly draws for the cards that require a Cup tie or a change to the starting side. On Normal Local seed 2, Cup Night appeared in week seven and Pin Them Back in week nine. On seed 4, Short-side Session appeared in week ten and reached the pitch in week eleven. The promotion study here checks Razzle on a copy of the actual Championship offer in week seven of season two on seed 573.

- **Cup** uses a scheduled Open Cup tie to verify the payout on a win and the loss of the deal after withdrawal. **Reputation** starts with reputation 50 and a vacant attack coach role.
- On Academy seed 874, **Kicker** assigns the starting halfback to kick goals. **Play** hires Direct, then buys and equips Short-side raid. The [preparation test](../../tests/qa/rogueliteCatalogue.test.ts) checks all six preparations on a played League fixture, including the receipt after reload.

Two rare weekly offers can be replayed individually with the [study command](2026-12-roguelite-catalogue.md#repeat-the-study).

- **Chase in Pairs** appeared in week seven on seed 143. A separate legal play raised Manu Ropata from 15 to 16 stamina on the wing and Tane Matangi from 70 to 71 at fullback. The [targeted test](../../tests/systems/partnerDrills.test.ts) also uses seed 574 and names two players with stamina room on the wings.
- **Local Tradies** followed Working Bee in the measured career on seed 300. In week six, the coach paid $6,000 to build a Training Paddock after a $2,000 saving. In week nine, the coach paid $12,800 to reach level two after another $3,200 saving.

## Original 55 · version 0

| Stable ID | Condition and effect | Pack | Library | Weekly pick | Decree |
| --- | --- | --- | --- | --- | --- |
| `width` | +3 attack when you bring a width set play. | — | — | — | 2 / 12 |
| `throughTheMiddle` | +2 strength for props, second-rowers, locks and hookers. | — | — | — | 1 / 12 |
| `youthFirst` | Players aged 21 and under earn 25% more training XP. | — | — | — | 1 / 12 |
| `tightShip` | Save 5% of weekly wages this season. | — | — | — | 2 / 12 |
| `fortress` | +2 rating for every starter at home. | — | — | — | 4 / 12 |
| `nextManUp` | +3 rating for interchange players when they come on. | — | — | — | 1 / 12 |
| `fullbackSigning` | Common fullback with Last Line. | 2 | 25 | 3 / 10 | — |
| `centreSigning` | Common centre with Finisher. | 2 | 1 | 1 / 9 | — |
| `hookerSigning` | Common hooker with Playmaker. | 3 | 1 | 2 / 9 | — |
| `propSigning` | Common prop with Wrecking Ball. | 1 | 28 | 1 / 10 | — |
| `halfbackSigning` | Common halfback with Playmaker. | 2 | 1 | 2 / 6 | — |
| `starHalfback` | Gold halfback with Playmaker. | 12 | 2 | 1 / 10 | — |
| `assistantCoach` | Fill the vacant assistant role for training supply. | 2 | 3 | 2 / 6 | — |
| `analyst` | Fill the vacant analyst role for booster supply. | 1 | 2 | 1 / 7 | — |
| `welfareManager` | Fill the vacant welfare role for recovery supply. | 4 | 2 | 1 / 6 | — |
| `directAttackCoach` | Hire the Direct coach to open direct plays. | 2 | 5 | 2 / 7 | — |
| `setPlay` | Learn an unowned play the coach teaches or raise its level. | — | — | 2 / 6 | — |
| `wreckingBall` | Improve tackle busts and continued drives. | 1 | 7 | 2 / 6 | — |
| `playmaker` | Open up wider passes and cut-outs. | 13 | 6 | 5 / 7 | — |
| `lastLine` | Improve cover and late one-on-one defence. | 6 | 8 | 3 / 7 | — |
| `finisher` | Improve busts, steps and finishing inside the 20. | 1 | 6 | 1 / 10 | — |
| `cashInjection` | Bank $15,000 at level I. | 1 | 6 | 2 / 7 | — |
| `marqueeGamble` | Recruit for the weakest position at the cost of one spare patience point. | — | — | 8 / 9 | — |
| `fatigueWipe` | Clear fatigue for one tired player. | — | — | 1 / 6 | — |
| `iceBaths` | Remove up to 30 fatigue from each tired squad member. | — | — | 4 / 7 | — |
| `injuryRepair` | Remove up to two injury weeks from a player with at least one week out. | — | — | 64 / 6 | — |
| `blueprint:videoRoom` | Unlock Video Room construction for training XP. | 2 | 9 | 3 / 7 | — |
| `blueprint:physioCentre` | Unlock Physio Centre construction for fatigue recovery. | 11 | 10 | 3 / 10 | — |
| `blueprint:coachsOffice` | Unlock Coach’s Office construction for more calls. | 1 | 10 | 3 / 6 | — |
| `blueprint:scoutOffice` | Unlock Scout Office construction for recruitment. | 3 | 11 | 6 / 10 | — |
| `blueprint:medicalBay` | Unlock Medical Bay construction for injury recovery. | 15 | 13 | 11 / 10 | — |
| `blueprint:teamGym` | Unlock Team Gym construction for training XP. | 10 | 13 | 8 / 10 | — |
| `blueprint:academy` | Unlock Academy construction for juniors. | 10 | 13 | 1 / 10 | — |
| `blueprint:grandstand` | Unlock Grandstand construction for gate receipts. | 21 | 15 | 1 / 6 | — |
| `rare-signing:fullback` | Rare fullback with Last Line. | 7 | 15 | 7 / 6 | — |
| `rare-signing:winger` | Rare winger with Finisher. | 7 | 15 | 1 / 9 | — |
| `rare-signing:centre` | Rare centre with Finisher. | 9 | 17 | 3 / 6 | — |
| `rare-signing:five-eighth` | Rare five-eighth with Playmaker. | 4 | 17 | 5 / 6 | — |
| `rare-signing:halfback` | Rare halfback with Playmaker. | 3 | 19 | 1 / 7 | — |
| `rare-signing:hooker` | Rare hooker with Playmaker. | 2 | 20 | 3 / 9 | — |
| `rare-signing:prop` | Rare prop with Wrecking Ball. | 4 | 21 | 1 / 7 | — |
| `rare-signing:second-row` | Rare second-rower with Wrecking Ball. | 1 | 19 | 1 / 7 | — |
| `rare-signing:lock` | Rare lock with Wrecking Ball. | 5 | 20 | 1 / 9 | — |
| `capBoost` | Increase the salary cap one step while below level III. | 3 | 20 | 3 / 6 | — |
| `training:strength` | Permanently add up to 2 strength. | 3 | 23 | 2 / 10 | — |
| `training:speed` | Permanently add up to 2 speed. | 13 | 25 | 4 / 7 | — |
| `training:stamina` | Permanently add up to 2 stamina. | 1 | 24 | 1 / 10 | — |
| `training:footyIQ` | Permanently add up to 2 Footy IQ. | 4 | 26 | 9 / 7 | — |
| `booster:strength` | Next match only, up to +10 strength at level I. | — | — | 1 / 6 | — |
| `booster:speed` | Next match only, up to +10 speed at level I. | — | — | 4 / 10 | — |
| `booster:stamina` | Next match only, up to +10 stamina at level I. | — | — | 4 / 10 | — |
| `booster:footyIQ` | Next match only, up to +10 Footy IQ at level I. | — | — | 6 / 9 | — |
| `winningRun` | Win three of the next five League games for 2.5× base. | — | — | 13 / 6 | — |
| `cupNight` | Win the next scheduled Open Cup tie for 1.5× base. | — | — | [Cup](../../tests/systems/sponsorDeals.test.ts) | — |
| `youngGuns` | Start two aged 21 or under in each of four League games for 2× base. | — | — | 1 / 6 | — |

## Wave 1, 15 additions · version 3

| Stable ID | Condition and effect | Pack | Library | Weekly pick | Decree |
| --- | --- | --- | --- | --- | --- |
| `offloadKing` | Improve offload chance in contact. | 27 | 28 | 1 / 7 | — |
| `jets` | Increase sprint endurance and speed on the kick chase. | 19 | 29 | 14 / 9 | — |
| `brickWall` | Reduce busts and offloads against two tacklers. | 2 | 30 | 1 / 6 | — |
| `workhorse` | Improve training gains. | 7 | 31 | 2 / 7 | — |
| `pickpocket` | Improve one-on-one strips. | 5 | 33 | 3 / 6 | — |
| `poacher` | Improve interceptions in the passing lane. | 1 | 32 | 1 / 9 | — |
| `specialist:flying-winger` | Rare winger with Jets and speed, weak handling. | 4 | 32 | 6 / 6 | — |
| `specialist:human-wrecking-ball` | Rare prop with strength and Wrecking Ball, low stamina. | 5 | 32 | 7 / 10 | — |
| `specialist:old-general` | Gold veteran halfback with Playmaker and kicking, declining pace. | 3 | 34 | 4 / 9 | — |
| `specialist:wonderkid` | Common junior centre with Finisher, speed and growth, modest strength and IQ. | 3 | 37 | 4 / 10 | — |
| `specialist:utility` | Common five-eighth with Playmaker and related-role cover, modest peak. | 1 | 36 | 3 / 7 | — |
| `entertainingFooty` | Expansive with a Playmaker at halfback gives starting centres and wingers +3 handling, −1 strength. | — | — | — | 3 / 12 |
| `youthRevolution` | Start at least three aged 21 or under. Each young starter gets +2 Footy IQ this game. | — | — | — | 1 / 12 |
| `superSub` | Nominate one player. He gets +5 speed and +3 strength only when named on the bench. | — | — | — | 2 / 12 |
| `oneLastDance` | Nominate a veteran aged 30+. Each start gives him +4 stamina, +2 Footy IQ and 5 extra fatigue afterwards. | — | — | — | 3 / 12 |

## Wave 2, 20 additions · version 7

| Stable ID | Condition and effect | Pack | Library | Weekly pick | Decree |
| --- | --- | --- | --- | --- | --- |
| `dancingFeet` | Improve steps against a lone defender. | 3 | 40 | 4 / 7 | — |
| `dontArgue` | Improve fends on contact. | 32 | 40 | 2 / 9 | — |
| `bigBoot` | Improve kick accuracy and distance. | 7 | 41 | 10 / 6 | — |
| `hitman` | Improve the chance of a big hit in a square one-on-one. | 20 | 42 | 1 / 7 | — |
| `widthAttackCoach` | Hire the Width coach to open Cut-out and other width plays. | 6 | 43 | 12 / 6 | — |
| `kickingAttackCoach` | Hire the Kicking coach to open Kick-pass and Chip and chase. | 48 | 43 | 3 / 7 | — |
| `razzleAttackCoach` | At 50 reputation hire Razzle for The Rambo and The Long Ball. | — | — | [Reputation](../../tests/systems/rogueliteAttackCoaches.test.ts) | — |
| `specialist:sweeper` | Rare fullback with Last Line and covering speed, limited strength. | 4 | 43 | 3 / 6 | — |
| `specialist:support-runner` | Common fullback with Jets and stamina, weak kicking. | 9 | 47 | 3 / 6 | — |
| `specialist:corner-post` | Rare winger with Finisher and handling, low stamina. | 10 | 48 | 8 / 6 | — |
| `specialist:ball-hawk` | Rare centre with Poacher and Footy IQ, modest pace. | 2 | 47 | 4 / 9 | — |
| `specialist:left-boot` | Gold five-eighth with Big Boot and kicking, limited strength. | 15 | 49 | 4 / 6 | — |
| `specialist:footwork-kid` | Common centre with Dancing Feet and speed, low strength. | 2 | 48 | 3 / 6 | — |
| `specialist:link-man` | Rare prop with Offload King and handling, modest strength. | 4 | 50 | 4 / 10 | — |
| `specialist:gatekeeper` | Rare second-rower with Brick Wall and strength, slow cover. | 15 | 50 | 9 / 7 | — |
| `specialist:impact-prop` | Common prop with Hitman and strength, low stamina. | 3 | 51 | 1 / 6 | — |
| `specialist:apprentice` | Common junior hooker with Workhorse and development room, low starting IQ. | 3 | 51 | 9 / 10 | — |
| `specialist:dummy-half-sniper` | Rare hooker with Dancing Feet and speed, low strength and stamina. | 7 | 52 | 2 / 9 | — |
| `specialist:pocket-picker` | Common hooker with Pickpocket and Footy IQ, weak carrying. | 12 | 53 | 10 / 6 | — |
| `specialist:wide-forward` | Gold second-rower with Don’t Argue and speed, limited stamina. | 37 | 53 | 29 / 10 | — |

## Wave 3, 30 additions · version 12

| Stable ID | Condition and effect | Pack | Library | Weekly pick | Decree |
| --- | --- | --- | --- | --- | --- |
| `kickAndChase` | Kick-chase with Big Boot in the halves gives that half +3 kicking and starting wingers +2 speed. Halfback first. | — | — | — | 12 / 12 |
| `lockTheGates` | Compressed gives the starting hooker, prop and second-rower +3 strength. Starting wingers lose 2 speed. | — | — | — | 1 / 12 |
| `freshLegs` | Start a sub who got on last League game. Each promoted sub gets +3 stamina in the next League game. | — | — | — | 6 / 12 |
| `holdTheLine` | Slide with Last Line at fullback gives the starting fullback and centres +3 Footy IQ, −1 strength. | — | — | — | 9 / 12 |
| `cleanSheet` | Keep a clean sheet within three League games for 2.5× base. | — | — | 8 / 6 | — |
| `travellingFans` | Win one of the next two away games for 1.5× base. | — | — | 3 / 6 | — |
| `packedHill` | Win both of the next two home games for 2× base. | — | — | 30 / 6 | — |
| `keepThemQuiet` | Concede at most 12 in each of two games for 1.5× base. | — | — | 8 / 7 | — |
| `acrossThePark` | Have three try scorers in one of three games for 2× base. | — | — | 24 / 6 | — |
| `benchSpark` | A player named on the bench scores a try in one of three games for 2× base. | — | — | 7 / 6 | — |
| `localDerby` | Win the next scheduled derby against the Brollys for 1.5× base. | — | — | 22 / 6 | — |
| `steadyHands` | Start the same halves for three games for 1.5× base. | — | — | 7 / 6 | — |
| `drawAndPass` | Add 1 IQ to a half and 1 speed to an outside back. | — | — | 4 / 6 | — |
| `chaseInPairs` | Add 1 stamina to each of two outside backs. | — | — | 143 / 7 | — |
| `hitTheBags` | Add 1 strength to a prop or lock and 1 stamina to a hooker. | — | — | 7 / 7 | — |
| `mentorSession` | A 30+ mentor takes 5 fatigue so a player aged 21 or under gains 1 IQ and 1 stamina. | — | — | 18 / 10 | — |
| `coverTraining` | Add 1 IQ to a bench player and 1 strength to a related starter. | — | — | 5 / 10 | — |
| `edgeCombination` | Add 1 speed to a second-rower and 1 strength to a centre. | — | — | 1 / 6 | — |
| `chaseSquad` | Both starting wingers gain 4 speed for 5 extra fatigue after playing. | — | — | 21 / 7 | — |
| `heavyRotation` | Two or more named bench players gain 3 stamina, the starting prop loses 2. | — | — | 6 / 6 | — |
| `safeHands` | Starting fullback gains 5 handling and loses 3 speed. | — | — | 10 / 7 | — |
| `pinThemBack` | Assigned starting kicker gains 5 kicking and loses 2 handling. | — | — | [Kicker](../../tests/qa/rogueliteCatalogue.test.ts) | — |
| `slideTogether` | With Slide, centres and wings gain 3 IQ and lose 2 strength. | — | — | 12 / 10 | — |
| `shortSideSession` | Equip Short-side raid to give the halfback and hooker +3 IQ and −2 stamina. | — | — | [Play](../../tests/systems/roguelitePreparations.test.ts) | — |
| `workingBee` | Cover 25% of initial construction on an unlocked facility. | — | — | 1 / 9 | — |
| `localTradies` | Cover 20% of a legal facility upgrade. | — | — | 300 / 9 | — |
| `coachingClinic` | Cover 50% of a play the serving coach teaches. | — | — | 9 / 10 | — |
| `juniorScholarship` | Cover 50% of a shortlisted player’s signing fee at age 21 or under. Full cap hit. | — | — | 3 / 10 | — |
| `farewellFund` | Cover 30% of a legal release payout at age 30+ and keep at least nine players. | — | — | 1 / 6 | — |
| `oldBoysDay` | Start a player aged 30+ in the next played League game to recover 25% of that week’s wage quote. | — | — | 3 / 7 | — |
