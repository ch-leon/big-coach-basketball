# Specials: traits and gear the coach can use in a match

**16 December 2026. Direction agreed; numbers are starting points.** Leon asked for this
on 16 December after an audit of gear, decisions and traits: traits change a match only
as odds the coach never touches, gear does not reach the match at all, and neither has
a rare tier worth chasing. He agreed the direction, that rivals get it too, that an
uncalled special is called by the player himself, and that strong is the aim
(D1 to D4 and D8 in [Decisions](#decisions)). Each number is a starting point until its
slice is signed off in the match lab.

Builds on the signature play ([#663](https://github.com/ch-leon/nrl-sim/issues/663),
Posts charge, shipped), [coach calls](coach-calls.md), the trait rules in
[BAK-208 §3](BAK-208-match-rules-and-skills.md) and the kit bag in
[Club loop Stage 4](club-loop-stage-4.md). It replaces one Stage 4 decision; see
[What this changes](#what-this-changes).

## What the coach gets

A **special** is one player's own move, called by the coach from the COACH tray. A
player has one when he holds the right trait at level II or III, or wears gear that
lends it. Each special works once a half. When it is called his card comes up on the
match screen with a line from Mick, the move plays out, and the tray says whether it
came off.

Traits keep working as they do now when nobody calls anything. A special is the same
trait turned up for one moment the coach chooses.

Three things come with it:

- **Tiers the coach can see.** Trait levels I, II and III are shown as Common, Rare and
  Gold, the tiers the [card design](ui-cards.md) already uses.
- **Gear that reaches the match.** A gear item can lend its wearer a trait. The match
  reads the trait; it never reads gear.
- **A reason to look at the report.** Full time names what won it: the special, the
  trait or the boots.

## Where things stand

- 17 traits change the live match as probability points on a contest, step, pass, kick
  or sprint (`TRAIT_PTS`, `src/match/league/traits.ts`). Level I is ×1.0, II is ×1.6 and
  III is ×2.2 (`LEVEL_MULT`, `src/data/traits.ts`).
- A firing trait shows a one-second label and a drawn cue (`traitLayer.ts`). The match
  report has no trait line except a mini mission's first use, and the Lineup screen
  shows no traits.
- Generated players hold level I, or level II a quarter of the time. Level III comes
  only from one $8,000 decision (Workhorse), mini missions and Card Week cards. So the
  strongest tier exists in the rules and almost no player has it. Jets III is already a
  1.88× sprint tank (`GAS.jetsTank`).
- **Posts charge** is the one move a player owns. A prop with Wrecking Ball II or III
  asks for a short ball near the posts, once a half per side, by rule
  (`launchSignature`, `src/match/league/live/setPlays.ts`). The coach cannot call it or
  hold it back.
- Coach calls are sized as nudges. At their defaults none wins more than 55% when one
  side calls it every time it may ([coach calls §10](coach-calls.md)).
- Nothing under `src/match` reads gear. All nine items act between matches
  ([Stage 4, Reaching the match](club-loop-stage-4.md#reaching-the-match)).

## The rules

1. **Who has one.** A fielded player whose trait is at level II or III and has a
   special in the catalogue. A lent trait counts ([Gear](#gear-lends-a-trait)).
2. **How often.** Once a half for each player (`specials.perHalf`, 1). A substitute
   brings his own.
3. **How many.** At most three specials on a team sheet (`specials.sheetMax`, 3). When
   more players qualify, the sheet takes the highest level first, then catalogue order.
   A picker on the Lineup screen waits until a squad can actually exceed three.
4. **What it uses up.** A special takes the set's play, as Posts charge does today: one
   special a set, and no set play in the same set. It does not use the set's coach
   call, so a call and a special can be combined (40/20 with The big one).
5. **No new dice.** A special steers the ball or the contest to its player with a plan
   nudge the sim already has, and raises a number his trait already moves. Same seed
   and same calls still give the same match.
6. **It can fail.** The contest, the pass and the kick still resolve live. The line
   can hold him.
7. **Who calls it.** The coach, from the tray, on his own side in a match he is
   watching. A rule calls it (`pickAutoSpecial`, no dice) for rival sides, for the
   coach's side in a skipped stretch, and for a special still unspent in the last
   quarter of a half (D4). Posts charge already works this way for both sides.
8. **Always seen.** Whoever calls it, the card shows. A special never fires quietly.

## The first four

Sized so a special visibly comes off on roughly half its calls. Each knob is in group
`specials` with a row in the [tuning reference](BAK-208-tuning.md) when its slice ships.

| Special | Trait | When it can be called | What it does | Came off when |
| --- | --- | --- | --- | --- |
| **Posts charge** | Wrecking Ball | With the ball, tackles 1 to 4, the ruck within 10 m of the posts and 3 to 14 m out (today's `postsCharge` limits) | As shipped: a short ball to the prop, who straightens at the posts with a bust and wrestle edge on first contact. Slice 1 changes who times it, not what it does | A bust, a fend or a try |
| **Flat chat** | Jets | With the ball, tackles 1 to 4, he is on the field and not in the ruck | His tank refills at once and drains at half rate for the rest of the set (`specials.flatChat.drain`, 0.5): double sprint time. The next play prefers his edge, as Shift does, and the dummy-half's pass finds him, as for Grubber and 40/20 (`find`). His contacts in the set bust more often, by tier: Jets II on his first contact, Jets III on every one (`rare` / `gold`, `broken` 0.8 each) | A line break, 20 m on his carry, or a try |
| **The big one** | Big Boot | With the ball, from tackle 4 and from 40 m out or further; a called one that reaches the last play-the-ball inside 40 m is dropped and the coach has the call back (Leon, 18 Dec 2026) | The last-tackle kick is his. Dummy-half finds him, as for Grubber and 40/20, and his Big Boot counts double for that kick (`specials.bigOne.rare.boot` / `gold.boot`, 2). With a 40/20 call it reaches from deeper | Touch inside their 20, 45 m gained, a drop-out, or regathered |
| **Line him up** | Hitman | Defending, before their set starts | From their next set (at once if it has not had a tackle yet) to the end of the half, his Hitman big-hit bonus counts double on his own square tackles at Hitman II (`specials.lineHimUp.rare.hit`, 2) and at Hitman III (`specials.lineHimUp.gold.hit`, 2). A big hit of his that knocks the ball loose or bundles the carrier into touch counts too. Once it has come off, the lift stops. One live run a side at a time: while his call is waiting or his run is live, another Hitman can't be called (his tile says "one at a time"); once his has come off, another Hitman on the sheet may go. Nothing fires or arms at the break | A big hit of his |

**Flat chat, what changed from the first version** (#1581, 17 Dec). As first built it
did only the first two things: the tank, and a lean of the next play towards his edge.
It came off on 2% of calls. Wingers in nines rarely carry, and when they do the cover
stops them within about 6 m, so a fuller tank changed little. Two things were added:
the dummy-half's pass finds him (6% on its own), and his tackles bust more often for
the rest of the set (`broken` 0.8 on that contest's own roll). With the lift on every
contact it came off on 42% of calls, but a Jets II side then won 74.8% against a flat
side (46.2% with specials off).

**Leon's decision, 17 Dec 2026: split by tier.** Jets II (Rare) gets the pass and the
lift on his first contact in the set only (`specials.flatChat.rare`: `broken` 0.8,
`contacts` 1). Jets III (Gold) gets the lift on every contact (`specials.flatChat.gold`:
`broken` 0.8, `contacts` 9). Came off is unchanged, and rivals use the same rule by
level. This replaces the single 40 to 60% target for Flat chat with the measured
numbers per tier (`balance/plans/specials.json`, 400 matches a row, against a flat side):

| Tier | Came off (coach calls) | Win, called / rule-timed (with specials off: 46.2% for the Jets II side, 45.8% for Jets III) | Tries a match, called / rule-timed |
| --- | --- | --- | --- |
| Jets II | 27% | 63.5% / 65.0% (+17.3 / +18.8) | 5.49 / 5.40 |
| Jets III | 42% | 78.2% / 77.2% (+32.4 / +31.4) | 5.83 / 5.79 |

**Leon signed off this strength, 17 Dec 2026** ("Sign off", to signing off as measured
or toning Jets III down): Jets II +17.3 points and 27% came off, Jets III +32.4 and 42%.
The numbers are not to be tuned further without him.

A pass to him that he can no longer take when the dummy-half lets it go (he has gone
busy or down, or drifted level with the ball) becomes the dummy-half's carry, as a called
kick's does: never a second, unseen choice. Called inside the dummy-half's last beat
before the pass, the choice he had made is made again for him.

Each tier's knobs can be toned on their own. "First version" in the plan is `find` 0
with both `broken` at 0.

Level III uses the same rule with the trait's own ×2.2, so a Gold special hits harder
without a second table.

**Leon's decisions, 18 Dec 2026.**

- **The big one: refuse calls inside 40 m.** Most misses were grubbers, chips and bombs
  from inside 30 m, where neither 45 m nor touch inside their 20 is possible. The coach
  now can't call it closer than `specials.bigOne.ruleFromM` (40 m) from their line, the
  same distance the rule waits for; the tray says "from 40 m out". Later the same day
  (9:49pm AEST) Leon added: a called big one that reaches the last play-the-ball inside
  40 m, because the side gained ground after the call, is dropped, and the coach has the
  call back (it is not spent). The knobs stay as
  approved: Big Boot doubled at both tiers, touch inside 20 m, 45 m gained.
- **Pick his pocket is swapped for Hitman's "Line him up".** Pick his pocket's set brought
  its man a one-on-one in about one call in four (25 to 27% at the hooker, the position
  whose sets bring the most one-on-ones; 4 to 16% elsewhere), under the one-in-three line
  the swap rule set, and it came off on 9 to 11% of calls. Line him up lasts until the end
  of the half, doubles the Hitman bonus to the chance of a big hit on his own square
  tackles, and comes off when he makes a big hit.

**Leon's decision, 19 Dec 2026.** Hitman III lifts as much as Hitman II (`gold.hit` 2, was
1.1): it comes off on 64.7% (prop) and 71.3% (hooker), over the 60% top, and that is accepted.

Measured (18 Dec 2026, `balance/plans/specials.json`, 200 seeds both ways, against a flat
side; came off is per firing; [run](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261218-124204-specials/report.md), after the break and second-Hitman fixes). The
coach-called and rule-timed columns match because both fire at the first defensive set:
the harness's coach calls at the first legal tick, and the rule fires as their first set starts.

| Line him up | Coach-called | Rule-timed | Win, called / rule-timed (specials off) |
| --- | ---: | ---: | --- |
| Hitman II prop (×2) | 57.1% | 57.1% | 49.0% / 49.0% (48.2%) |
| Hitman II hooker (×2) | 63.2% | 63.2% | 47.8% / 47.8% (47.2%) |
| Hitman III prop (×2) | 64.7% | 64.7% | 51.0% / 51.0% (47.5%) |
| Hitman III hooker (×2) | 71.3% | 71.3% | 46.8% / 46.8% (47.5%) |

The Hitman III rows are the sweep's ×2 row of that run (measured while 1.1 was the
default, so the same men and seeds at the value now shipped); no run was made after the change.

The Hitman III multiplier (`specials.lineHimUp.gold.hit`) sweep, kept in the plan so it
can be chosen again without another run: came off per firing (prop /
hooker), and the side's win rate (prop / hooker):

| Hitman III × | Prop | Hooker | Won, prop / hooker |
| ---: | ---: | ---: | --- |
| 1 (no lift) | 49.1% | 57.7% | 47.5% / 47.5% |
| 1.1 | 51.4% | 59.7% | 47.5% / 46.8% |
| 1.25 | 54.1% | 61.0% | 49.2% / 47.0% |
| 1.5 | 57.6% | 64.7% | 50.0% / 46.5% |
| **2** | **64.7%** | **71.3%** | 51.0% / 46.8% |

1.1 was the largest tried that keeps both inside 40 to 60%; Leon chose 2 (19 Dec 2026), the
same lift as Hitman II, over the 60% top at both. Hitman II's hooker comes off on 63.2%, also
just over. One live run a side
at a time: none of these rows has two Hitmen, so the second-Hitman fix moves none of them.

The big one with calls inside 40 m refused and a called one dropped and handed back when
the last play-the-ball is inside 40 m, coach-called: 63.0% of firings at Big Boot II
halfback (16.5% of calls; 51.2% won, 50.2% with specials off), 72.3% at Big Boot III
halfback (18.8% of calls; 50.7%, 51.5% off), 41.5% for a Big Boot II five-eighth (11.8%
of calls; 48.2%, 46.0% off), and 53.6% with a 40/20 call (18.1% of calls; 52.0%, 52.2%
off). With the refusal only, before the drop: 42.7%, 47.6%, 33.1% and 41.1% of firings.
Rule-timed it is unchanged: 60.0% (II) and 59.6% (III).

The other 13 traits get specials later, one slice each, by the same rule.

## Tiers

| Tier | Trait level | Who has it today |
| --- | --- | --- |
| Common | I | Three in four rolled traits |
| Rare | II | One in four rolled traits. The level that opens a special |
| Gold | III | Nobody at generation |

The tier is the frame on the trait chip, the player card and the gear card. No rule
reads it; it is the level, shown.

Where Gold comes from:

- **Gold gear** lends a level III trait (below).
- **Rival stars** (D3, agreed). The best player at a club of strength 70 or more has one
  trait raised to III, so there is a named opponent to plan for. Rivals already roll
  traits from the club seed (`teamSheetFromRival`), and any rival with a level II or III
  trait calls its special by rule.
- **What already raises a level**: the fitness guru decision, the mini missions that
  teach or lift a trait, and Card Week trait cards.

## Gear lends a trait

A gear item may carry `lend: { trait, level }`. While it is worn and worn in, the wearer
holds that trait at the gear's level, or one level above his own if that is higher,
never above III.

- The rule runs in club code when the coach's team sheet is built
  (`teamSheetFromSquad`'s caller). The sheet carries the trait. `src/match` still reads
  no gear, and a rival sheet is untouched.
- A lent trait is a real trait for that match: its odds, its cue, its label and, at
  level II or III, its special.
- One item a player, free swaps, a week to wear in and rewards only all stay as Stage 4
  set them. The nine items in the bag keep their effects.
- The choice is now a real one: Nan's Scarf pays Snags every week, and the same winger
  cannot also wear The Go-Fasters.

**Built (slice 4, #1583).** `GearDef.lend` holds the item's trait and level. `lendTraitLevel`,
`lentTraits`, `activeLend`, `traitsWithGear` and `withLentGear` in `src/systems/gear.ts` are the
rule, pure and with no dice. `playerMatchSheet` applies it to the coach's sheet as it is built
(the one place a watched, skipped or resumed League match gets its own side), and `kickoffRoster`
applies it to the nine the rival is scouted against, so scouting and kick-off agree. Rival squads
never pass through it. The wearer has to be a signed squad player and the item worn in (a League slot
has settled since it went on). A man's own trait is raised in place; a trait he doesn't have is added,
at the gear's level. The sheet with no lending gear worn comes back as the very same object, so no
match without lending gear changes. The tests: `tests/systems/gearLend.test.ts` (the rule, the sheet
with the boots on, in the wearing-in week and off, the nine non-lending items changing nothing) and
the import boundary in `tests/systems/gearEffects.test.ts` (nothing under `src/match` or `src/sim`
imports gear, and none names the kit bag).

The card text comes from the catalogue (`lendEffectText`): it names the trait and level, and adds
"which opens {special}" only once the catalogue has a special for that trait at that level. So the
boots say "Lends the wearer Big Boot II." until The big one (#1582) is built, and add it with no edit
here once it is.

The first two:

| Gear | Tier | Lends | Comes from | On the card |
| --- | --- | --- | --- | --- |
| Kev's Last Pair (*built, #1583*) | Rare | Big Boot II | Kev's Specialist Session, a mission (`kevSession`) that turns up at random under [Stage 3a](club-loop-stage-3a.md)'s rules: 1 chance in 10 a week, not within six weeks of the last, never once the club owns the boots. One of the best nine goes for a week, 60 Snags, and it comes home with the pair | "Kev's last pair of anything. He's wearing thongs to the presentation." |
| The Go-Fasters | Gold | Jets III | Win the Open Cup (D6) | "Two white stripes down the side. Everyone knows the stripes do the work." |

Kev's Last Pair replaces the two match effects sketched for it in
[#945](https://github.com/ch-leon/nrl-sim/issues/945) (2 m on a clearing kick, 3 points
on a first step). Rivals wear no gear.

## On screen

**The tray.** Specials get one row in the COACH tray, placed after the penalty pair and
before the kick calls in `trayRows`' priority. Each tile is the player's face, his
surname and the move, in his tier's frame. A spent special shows greyed with "2nd half"
or "used". Line him up shows "called" on its man while his run is live, and "one at a
time" on another Hitman ([#1661](https://github.com/ch-leon/nrl-sim/issues/1661)). A special that cannot apply now gives its reason, as calls do ("not near the
posts", "he's in the ruck"). The 5-row, 6-button cap stays.

**The card.** When a special is called, the player's card comes in from the screen edge
away from the ball and never covers it (the rule from
[#1574](https://github.com/ch-leon/nrl-sim/issues/1574)). It shows his face, name,
trait and tier, the gear icon if the trait is lent, and one line from Mick. It holds
about 1.4 seconds while playback eases to ×1 through `keyCap`, as a key moment does,
and fades under reduced motion. An ordinary trait firing keeps today's label and cue:
the card is for specials only, so it stays an event.

The card shows for every special, not only the coach's own calls (Leon, 16 Dec: it has
to be obvious one was used). When the player calls it himself the card says so
("{player} calls it himself"), and the tray tile greys at the same moment. A rival's
special shows his card in his club's colours on the opposite edge.

**The verdict.** The COACH button's tag reports it as it does a call: "Flat chat: gone,
42 m", "Posts charge: held up".

**Before the match.** The Lineup screen lists the sheet's specials under the nine, and
the rival's when the rival squad is known. The player page's Traits tab adds the
special and "once a half" under the trait. A kit bag card shows what the item lends.
The Coach calls page gets a Specials group.

**Full time.** The match report gains **What won it**: up to three rows, each a small
card, a verdict and a line. A special that came off goes first, then the trait credited
with the most events (the sim's events already carry the trait), then lent gear. A
rival's special that came off is **What cost it**. The sim changes not at all, but the
report could not see either input: a trait's label never left the sim event, and a
special's outcome sat on the live sim, not in the result. So the recorder keeps a small
tally of both (`MatchResult.whatWon`, in memory only, `src/match/league/whatWon.ts`),
asked for by the watched match and Skip (`includeWhatWon`) so no other result changes a byte.

## Mick's lines

The card line, the came-off line and the didn't line each draw from a pool of at least
three per special, following [tone.md](../hub/tone.md): dry, short, never explained.

| Special | On the card | Came off | Didn't |
| --- | --- | --- | --- |
| Posts charge | "Give it to the big fella and get out of the road." | "He took three of them over with him. One's still holding on." | "Held up. He's blaming the pass. The pass is blaming him." |
| Flat chat | "Find {player}. Then find a seat." | "Nobody laid a hand on him. Nobody got close enough to try." | "He ran out of paddock before he ran out of puff." |
| The big one | "Put your laces through it." | "That's rolled into touch like it pays rent there." | "Out on the full. The boots are fine. Ask the bloke in them." |
| Line him up | "{player}’s picked his man. Somebody warn him." | "{player} lined him up and put him in the second row." | "Kept picking his man. Never got one." |

## Balance

Strong is the aim (D8; Leon, 16 Dec: "Strong is not bad. We can always tone it down").
Specials are sized well above a coach call, and more scoring is the expected result,
not a fault to tune out. The numbers below are where each slice starts and what its
report must show. They are not ceilings.

| Measure | Starting point | What happens if it lands elsewhere |
| --- | --- | --- |
| A special comes off | 40 to 60% of calls | Below 40% it is retuned up before sign-off: a special that mostly fails is not worth a card |
| One Rare special against the same side without it | +2 to +4 points of win rate | Reported. Leon sees it in the lab |
| One Gold special, or one Gold lent trait | +4 to +7 points | Reported |
| One special or one item alone worth more than +10 points | | Flagged to Leon before sign-off, as his call rather than an automatic cut |
| Tries a match, both sides, with specials on both | Above today's 4 to 7 (BAK-208 §7) | Reported beside the §7 band. If Leon likes the match, the band gets a "with specials" row; specials are not cut to fit the old one |
| A side with no specials, against one with none | Unchanged | Its rows of `balance/plans/standard.json` match the previous run |

Measured with the [balance harness](../../balance/README.md), never a one-off script:
a plan `balance/plans/specials.json` with the same squads with and without each trait
level and each item, the special called by the auto rule, over many seeds, published on
`balance-log`. A scenario already takes traits and a call list.

Rivals call specials in the shipped game (D3). That moves every match against a rival
with a level II or III trait, so slice 5 publishes its run before it merges, and
`specials.ai.on` stays as a knob so a plan can compare with and without.

### Slice 5: rival specials on and off (#1584)

Runs [20261219-094300-standard](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261219-094300-standard/report.md) and [20261219-094905-specials-rival-rows](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261219-094905-specials-rival-rows/report.md), generated rival squads at strength 72, so each best man carries a Gold trait. "Rival specials off" is specials.ai.on 0. Win is the tracked side's, both ways round.

| Row | Rival specials on: win / tries a match | Rival specials off: win / tries a match | Specials a match, on (came off) |
| --- | --- | --- | --- |
| rival 72 (Gold star) v rival 60 (standard, 200 matches) | 68.0% (4.0% drawn) / 5.49 | 65.0% (4.0% drawn) / 5.47 | 0.87 (0.36) |
| rival 72 v rival 72, both Gold stars (standard, 200 matches) | 48.0% (2.5% drawn) / 6.98 | 46.5% (2.5% drawn) / 6.78 | 1.34 (0.65) |
| rival 72 (Gold star) v flat 72 (specials rows, 400 matches) | 57.25% (3.5% drawn) / 5.96 | 54.0% (4.25% drawn) / 5.91 | 0.645 (0.285) |
| rival 72 v rival 72, both Gold stars (specials rows, 400 matches) | 46.75% (2.5% drawn) / 6.99 | 47.5% (2.75% drawn) / 6.94 | 1.34 (0.615) |

Rival specials move a strong rival's win rate by about +3 points against a weaker or flat side, and barely at all between two equal strong sides. Tries a match rise by at most 0.2, and two Gold-star sides sit at the top of BAK-208 section 7's 4 to 7 (about 7.0) with specials on or off, so the Gold traits' own play, not the specials, carries most of it. Nothing was tuned.

## What this changes

- **Stage 4, decision 7 is withdrawn** (Leon, 16 Dec 2026). Stage 4 kept gear out of the
  match and proposed that a full kit bag move win rate by less than one level of a
  coach call. Gear now reaches the match by lending a trait, with no cap on the kit
  bag. The rest of Stage 4 stands: one slot, rewards only, no shop, no wear and tear,
  and still one item at a time through the lab.
- **Posts charge.** On the coach's side in a watched match it waits for his call. For
  rivals and skipped play it behaves as it does today.
- **#663** is the parent issue. Its remaining moves are built as specials under this
  spec.

## Code boundaries

- `src/data/specials.ts`: the catalogue (id, name, trait, attack or defence, scope,
  line pools). Data only.
- `src/match/league/specials.ts`: the knobs (`SPECIALS`, registered by name in
  `tuning.ts`), `specialRefusal` and `pickAutoSpecial`. Pure, no dice.
- `CallInput` gains `special` and the player's slot, beside `play`. A special is a
  recorded call, so replays, Flag codes and the mid-match save carry it with no new
  save section.
- `LiveSim`: `signatureHalf[side]` becomes a per-player, per-half record, and
  `launchSignature` becomes one entry among the specials.
- `src/systems/gear.ts`: the lend rule, applied where the coach's sheet is built.
- `src/data/gear.ts`: two new ids. Gear ids are saved, so the builder confirms what
  save validation and the save version need before adding them.
- Specials read traits on the sheet, so they work in any career with live matches. The
  whole feature sits behind `specials.on`; with it off, today's Posts charge rule runs.

## Slices

Each is one PR with lab sign-off, its knobs in the tuning reference and a row in
BAK-208 §9.

| # | Issue | Slice | Done when |
| --- | --- | --- | --- |
| 1 | [#1580](https://github.com/ch-leon/nrl-sim/issues/1580) | Call Posts charge, with the card and the verdict | In a League match the coach calls Posts charge from the tray, the prop's card shows with a line, and the tag reports the result. A skipped half still launches it by rule. Harness: coach-timed against rule-timed. *Built, awaiting lab sign-off* (`balance/plans/specials.json`) |
| 2 | [#1581](https://github.com/ch-leon/nrl-sim/issues/1581) | Flat chat | A Jets II winger's special refills his tank and doubles his sprint time for the set, signed off in `/#lab`. Its row meets the budget. *Built, split by tier on Leon's decision and its strength signed off by him (both 17 Dec 2026); awaiting lab sign-off.* As first built it came off on 2% of calls. Now Jets II comes off on 27% and wins 63.5% against a flat side (+17.3 points over specials off); Jets III comes off on 42% and wins 78.2% (+32.4). Tries 5.4 to 5.8 a match ([run](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261217-030758-specials/report.md); first version's [run](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261216-230916-specials/report.md); sweeps: [pass](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261217-000913-flat-chat-find/report.md), [lift](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261217-001329-flat-chat-lift/report.md), [lift on more contacts](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261217-001920-flat-chat-lift2/report.md)) |
| 3 | [#1582](https://github.com/ch-leon/nrl-sim/issues/1582) | The big one and Line him up (Pick his pocket swapped) | Both callable, both in the lab, both rows meet the budget, or Pick his pocket is swapped as above. *Leon's decisions, 18 Dec 2026, built: The big one refuses calls inside 40 m, and Pick his pocket is replaced by Hitman's Line him up (to the end of the half, Hitman II ×2, Hitman III ×2 from Leon's decision of 19 Dec 2026).* With the refusal and the drop inside 40 m at the last play-the-ball, coach-called, The big one comes off on 63.0% of firings at Big Boot II halfback (51.2% won, 50.2% off) and 72.3% at III (50.7%, 51.5% off); a Big Boot II five-eighth 41.5%. Line him up comes off on 57.1% (Hitman II prop), 63.2% (II hooker), 64.7% (III prop) and 71.3% (III hooker), the last two from the sweep's ×2 row; win rates 46.8 to 51.0%, the most +3.5 points over specials off (Hitman III prop); it neither fires nor arms at the break, and once a run has come off another Hitman may go ([run](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261218-124204-specials/report.md)). |
| 4 | [#1583](https://github.com/ch-leon/nrl-sim/issues/1583) | Gear lends a trait, with Kev's Last Pair | Wearing the boots gives a player Big Boot II on the team sheet and its special in the tray; taking them off removes both straight away, from the next team sheet. `src/match` has no gear import. *Built: the trait on the sheet, the Kev's Specialist Session mission, the saves, the kit bag and the player page and Lineup marks. The boots put The big one in the tray now slice 3 (#1582) has landed. The harness row with and without the boots is skipped for now: the plan file belongs to slice 3, and the passive Big Boot II is already measured by the trait's own rows.* |
| 5 | [#1584](https://github.com/ch-leon/nrl-sim/issues/1584) | Tiers on screen, Gold rival stars, The Go-Fasters | Trait chips, player cards and gear cards show Common, Rare or Gold. A strength-70 rival's star carries a level III trait, rivals call their specials by rule, and each shows its card. The balance run is published before merge. Winning the Open Cup puts The Go-Fasters in the bag *Built: trait levels I, II and III show as Common, Rare and Gold (traitTier, traitTierLabel, playerTraitTier in src/data/traits.ts; the frames from src/ui/cards/tierFrames.ts) on trait chips, the Lineup, Squad and rival player cards, the rival squad table, gear cards in the Kit bag and the special's card in the match. A rival club of strength 70 or more gives its best player one trait at III (withGoldStar, saved with him when the squad is made and checked at each season rollover; teamSheetFromRival for a strength-built sheet). Existing saves get it at their next season rollover. Rivals already call their specials by rule (specials.ai.on 1). The Lineup lists the sheet's specials under the nine, and the next rival's when its squad is on record. Winning a played Open Cup final puts The Go-Fasters (Gold, lends Jets III) in the bag. Tier names and the boots' source follow the spec's defaults (D5, D6). Runs 20261219-094300-standard and 20261219-094905-specials-rival-rows on balance-log. Engine revision 44 to 45.* |
| 6 | [#1585](https://github.com/ch-leon/nrl-sim/issues/1585) | What won it | The match report names up to three specials, traits or items with a line each, and a rival's as What cost it. *Built; the lent-gear row waits for #4 (#1583), which has now landed: the row is a follow-up* |

## Not in this spec

- **Decisions that reach Saturday.** A decision that gives a player a second charge for
  the week, or locks his special after a missed curfew, is the natural next step and
  the join between decisions and the match. It is its own design.
- Specials for the other 13 traits, a charge meter filled by momentum, a Lineup picker
  for more than three specials.
- A gear shop, random drops, upgrades, sets, a second slot, rivals wearing gear.
- Direct control of a player. A special is still a call: the players decide with their
  stats and it can fail.

## Decisions

| # | Question | Status | Recommended | Other options |
| --- | --- | --- | --- | --- |
| D1 | Can the coach use traits and gear in a match, called from the COACH tray? | **Agreed, Leon, 16 Dec 2026** | Yes, built on #663 | |
| D2 | Does gear reach the match, and how strong? | **Agreed, Leon, 16 Dec 2026.** Stage 4's decision 7 and its kit-bag budget are withdrawn | By lending a trait, with no cap on the kit bag | |
| D3 | Do rival stars carry Gold traits and call specials? | **Agreed, Leon, 16 Dec 2026** | Yes | |
| D4 | What happens to a special the coach has not called? | **Agreed, Leon, 16 Dec 2026**, on condition it is obvious when one is used | The player calls it himself by rule in the last quarter of the half, and his card shows at the side | |
| D5 | Tier names | Proposed | Common, Rare and Gold for levels I, II and III, matching the card design | Add a fourth tier above III |
| D6 | Where The Go-Fasters comes from | Proposed | Win the Open Cup | A title in a higher division; a mission chain |
| D7 | The first four specials | **Decided, Leon, 18 Dec 2026** | Posts charge, Flat chat, The big one, and Hitman's Line him up, which replaced Pick his pocket | — |
| D8 | How strong | **Agreed, Leon, 16 Dec 2026** | Strong. The table in [Balance](#balance) is a starting point and a report, not a ceiling. Tone down later if a match stops being a contest | |

## Open questions

- Should the fixed player catalogue
  ([One League world](one-league-world-and-fixed-players.md)) give a few named legends a
  Gold trait at recruitment?
- Does a special count toward "Calls paid off" in the stats strip, or get its own line?
  *Proposed (#1585): a special the coach calls counts, as it already does (`CallJudge.special`
  makes and settles it as a call), one the player calls himself does not, and there is no second line. What won it already says what a special did.
  Leon to confirm.* Where What won it sits on the report (after the lessons, before the
  two sides) is also a proposal.
- Card Week trait cards raise levels, so they would open specials there. Confirm that
  is wanted before `specials.on` covers Card Week.
- Rivals get Gold traits and specials (D3). Rivals wearing gear is still out; say so if
  "rivals should have this stuff as well" was meant to include boots.
