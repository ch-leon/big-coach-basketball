# Roguelite card releases

**12 December 2026 · Implemented foundation · [#1290](https://github.com/ch-leon/nrl-sim/issues/1290)**

Only a new, ordinary Australian Local or Academy Roguelite career pins a deck. The
starting club, version and opening are recorded together before any player is
reserved. A career keeps that version across seasons. Existing saves with no
pin use the original draws forever. Silver City, the fixed Playtest and shared
starts stay on their published pools. Management and ordinary Card Week never
select these releases.

## Which cards enter play

The 55 original cards include six Decrees. The 37 founding candidates are a
subset. The separate [release list](../../src/data/rogueliteSets.ts) gives each
addition a stable ID, a release and its allowed sources. Release zero has the
original 55. An absent pin also uses these 55, with the original behaviour.
The [tracker](https://github.com/ch-leon/nrl-sim/issues/1289) maps the proposed
release sequence to batches. An existing release must stay available. Use a
later version for a new pool and keep the original definition resolvable.

The opening still contains eight cards, with at least one recruit and one
staff appointment or blueprint. The coach can bring up to three additional
library picks. Only approved founding definitions from the first completed
season's pack enter the permanent library. A career reads eligible IDs in
catalogue order. Older clients can ignore later discoveries without deleting
them. Finn's separate reward stays on its existing path.

Ordinary match offers show five and keep two, the hand holds five and the
fifth played League game offers three Decrees. The opening and match draws cap
the weight of all eligible traits together at 25 and attack coaches at four.
Recruit and sponsor groups use the same rule with their original combined
weights. The cap preserves each card's relative weight. Upgrades compete in
the same pool. Staff delivery still uses its own candidates and retained
slots. The base draw uses the unchanged literal weights and card stream.

## Verification

The source and save tests use a temporary two-release fixture. They check
source restrictions, round trips, upgrades, library entitlement, original
random streams, failed writes and a modal retained across a slot change.
Run `npx vitest run tests/data/rogueliteSets.test.ts tests/systems/rogueliteDeck.test.ts`.
The [draw study](../status/2026-12-roguelite-catalogue.md) follows the same
Normal Local seeds through five League games with 55, 70, 90 and 120 cards.
The [card register](../status/2026-12-roguelite-card-proofs.md) gives the
source and evidence of a legal play for each ID. See the
[career checks](../status/2026-12-roguelite-career.md) for upgrades over
14 games, promotion and dismissal, and the
[phone checks](../status/2026-12-roguelite-card-phones.md) for actions
that must work or explain why the coach needs to wait.

To check the other modes against the pre-expansion baseline, run
`npm run qa:roguelite -- --profile controls`. Track any changes to
eligibility, pacing or the comparison in
[#1304](https://github.com/ch-leon/nrl-sim/issues/1304).

## Release 1 · Six traits

[Six trait cards](https://github.com/ch-leon/nrl-sim/issues/1292) can appear
in the founding pack, earned library and weekly match offers. Offload King
and Jets are Rare. Brick Wall, Workhorse, Pickpocket and Poacher are Common.
All six use the existing player traits and level I–III effects. A named
upgrade stays with that player. The target list skips players away or at
level III. Workhorse lists the actual training XP multipliers. Partnership
advice explains when the Coach’s Office still gates the Offload call.

## Release 2 · First five specialist recruits

[Five fixed profiles](https://github.com/ch-leon/nrl-sim/issues/1293) enter
founding packs, library picks and match offers. The Flying Winger and Human
Wrecking Ball are Rare. The Old General is Gold. The Wonderkid and The Utility
are Common. The Utility is a natural five-eighth who covers halfback and
fullback under the normal position penalties.

These people have their own versioned catalogue IDs. An offer reserves a
specific person. A signing records his admission and charges the displayed
fee plus any quoted release. A duplicate upgrades that person while he is
still at the club. A second copy cannot replace him after he leaves.

## Release 3 · Team selection

[Four season strategies](https://github.com/ch-leon/nrl-sim/issues/1294) bring
the first wave to 70 definitions across all sources. The fifth League game
still offers three Decrees. Entertaining Footy and Youth Revolution reward a
particular starting nine. Super Sub and One Last Dance need a named player.
Check the actual match sheet, cap temporary bonuses and clear them at season
close. One Last Dance also costs fatigue for a played start. See the
[tuning reference](BAK-208-tuning.md) for the values.

## Release 4 · Four more traits

[Dancing Feet, Don’t Argue, Big Boot and Hitman](https://github.com/ch-leon/nrl-sim/issues/1295)
share the original trait weight and reuse the match engine's existing
triggers. Big Boot is Rare and suggests an eligible half for the kicking
game. The other three are Common. All four can be banked from a completed
season's opening pack. The controls and earlier cards remain available.

## Release 5 · Attack coaching

[Three new appointments](https://github.com/ch-leon/nrl-sim/issues/1296)
share the existing Direct coach's weight. Width and Kicking enter all three
ordinary sources. Razzle only enters weekly match offers once the normal
appointment requirement is met. Only an exact duplicate can reduce the
current hire's wages. The upfront fee is waived.

The club still needs to learn and equip each play. The three-match staff
cycle can supply an unowned play from the serving coach's family. A play
already waiting in the hand or another offer cannot be promised again.

## Release 6 · Edges and kicking

[Six backs](https://github.com/ch-leon/nrl-sim/issues/1297) join the
founding, library and match pools. The Sweeper covers a break. The Support
Runner can trail an Offload King prop. The Corner Post trades repeat
efforts for finishing, while the Ball Hawk and Footwork Kid offer different
ways to play centre. The Left Boot can kick for territory, but Kick-pass
still requires the equipped play and the right spot on the sheet.

Specialist previews show two distinct ratings, their actual signature,
weak point, role and costs. The comparison uses the incumbent, and the
normal signing floor and cap can still rule a player out.

Local and Academy share the same seeded opening card IDs. On Normal, the
Wonderkid and Footwork Kid can clear Local's centre rating but start below
Academy's best centre. The card shows both ratings and names the player to beat.
Keep the card for a later squad change or leave it unused. A separate sale
to a willing rival can open the position. Moving the incumbent to the bench
leaves the squad comparison unchanged.

## Release 7 · Middle, dummy-half and bench

[Seven specialists](https://github.com/ch-leon/nrl-sim/issues/1298) bring
the catalogue to 90. The Link Man needs a support runner and the Offload
call. The Gatekeeper and Impact Prop cover different defensive jobs.
The Apprentice, Dummy-Half Sniper and Pocket Picker give a choice between
development, running and the one-on-one strip. The Wide Forward carries
wide at the cost of repeat efforts.

The Apprentice starts with low Footy IQ and the preview shows his ceiling.
Only training and games develop him. No one skips salary, signing or
position checks. All seven use the same player draw budget as before.

## Release 8 · Tactical Decrees

[Four more Decrees](https://github.com/ch-leon/nrl-sim/issues/1299)
use the same three-way season choice. Kick and Chase, Lock the Gates and
Hold the Line use the accepted starting side and tactics. A match resumed
from a save keeps its original sheet. Fresh Legs uses the last completed
League fixture with a played result, including the IDs of substitutes who
came on. A bye, Cup fixture or forfeit cannot replace that record.

The previous League game and adopted Decree expire with the season.
The eight-point limit still applies. Values and exact Nines positions are
in the [tuning reference](BAK-208-tuning.md).

## Release 9 · Sponsor challenges

[Eight more deals](1300-roguelite-sponsors.md) share the existing weekly
sponsor weight. The acceptance screen fixes a real fixture window and
payout. The same terms are checked before saving and on import. Recorded
match facts determine player challenges. Byes, neutral venues and forfeits
follow the rules of each contract. One deal may run at a time.

## Release 10 · Partner drills

[Six partner drills](1301-roguelite-partner-drills.md) require two players
who can take every promised gain. Choose either one first. Confirmation
checks the pair and values again. Playing a drill consumes a single copy.
Chase in Pairs can use cover named in the outside backs with room to train.

A new weekly family can take at most nine weight points, matching the
original sponsor deals together. With one or two legal options the weight of
each stays at three. The cap limits how much these additions displace the
recruit and duplicate draws. The wave study checks the resulting offers.

## Release 11 · A plan for the next match

[Preparation cards](https://github.com/ch-leon/nrl-sim/issues/1302) share a
nine-point weekly draw budget. Inspect the actual lineup, costs and fixture
before staging one. A forfeit or invalid final team sheet leaves it waiting.
Cancel into a free hand slot, or keep the plan until an eligible match this
season. A played match consumes the staged card once, even after a reload.

The [tuning reference](BAK-208-tuning.md) lists all six exchanges. The
projected and accepted sheets use the same capped calculation, with the
adopted Decree and equipped plays taken into account.

## Release 12 · Club expenses

[Six club expense cards](1303-roguelite-club-expenses.md) share up to nine
weekly draw points. The review shows what the club buys and pays. Old Boys’
Day waits for a veteran to start a played League match and uses the current
weekly wage calculation. It introduces no new wage debit.

| Release | Total IDs | Founding and library pool | Weekly pool | Season Decrees |
| --- | ---: | ---: | ---: | ---: |
| Original | 55 | 37 | 49 | 6 |
| 3 | 70 | 48 | 60 | 10 |
| 7 | 90 | 67 | 80 | 10 |
| 12 | 120 | 67 | 106 | 14 |

The opening draws a subset of weekly definitions. Each ID counts once.
Eligibility reduces the pool in an individual save. Delivery copies, levels,
the special Finn reward and different player faces do not increase the count.

## Phone verification · Nomination after a squad change

The 12 December 2026 phone checks found two stale offers which could ask for
a nomination with nobody available. A previously offered One Last Dance or
Super Sub now explains its age or bench requirement if the squad changes.
The coach can still pass or choose another Decree. Both cases are covered in
[the Decree tests](../../tests/systems/rogueliteDecrees.test.ts).

## Weekly trial files

**13 December 2026 · Implemented · [#1452](https://github.com/ch-leon/nrl-sim/issues/1452)**

The weekly trial shares the unversioned Local deck. With its rules absent,
a weekly identity must stop both import and direct saves before a slot or
profile changes. Explain where to open the file on the title screen and
beside the import control in Settings. On an 844 × 390 screen, the Settings
sheet covered the usual notification after a refused import. Keep this
message in the sheet until the player makes another choice.
A compatible challenge build
validates that identity and can import the club into an empty slot. The name
of the club, date and draw alone never make an ordinary career a challenge.

A real 7 December trial export (draw `54DC278B`) replaced a personal club on
the earlier public candidate. The [transfer tests](../../tests/systems/rogueliteChallengeImport.test.ts)
cover the saved bytes and profile, a mismatched draw and a regular Local save
on the same seed.
