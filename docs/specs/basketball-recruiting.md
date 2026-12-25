# Basketball recruiting: imports, juniors and needs

**Status: built. Imports (§2), growing juniors (§3) and recruit by need (§4).** Issues [#105](https://github.com/ch-leon/big-coach-basketball/issues/105),
[#106](https://github.com/ch-leon/big-coach-basketball/issues/106) and
[#107](https://github.com/ch-leon/big-coach-basketball/issues/107), milestone 2 of the
[build order](https://github.com/ch-leon/big-coach-basketball/issues/129). The ideas come from
[club features](basketball-club-features.md) §4 and §5 and [players](basketball-players.md) §3. This page says
exactly what gets built; where they differ, this page wins.

## 1. What it is for

Signing a player should be a choice, not a sort by rating. Three things make it one:

- **Two import spots.** The best men on the list compete for two places.
- **Juniors who might grow.** Height cannot be trained, so a teenager is a gamble worth taking.
- **Recruit by need.** The screen says what your side lacks and who pays for each signing in minutes.

**Left alone:** match results, salary caps, match pay, signing fee rates and starting cash. An import's dearer
salary is the only new price.

## 2. Two import spots (#105)

**The rule.** A squad may hold two imports, in every division, rivals included. Both can play at once.

| | |
|---|---|
| His ask | 15% over a local of the same ability, when he signs and each time he renews |
| His deal | One season |
| Where he comes from | An import list of his own beside the 12 other free agents, in League careers |
| On your list | 1, 2, 3 or 4 imports with a Scout Office at level 0, 1, 2 or 3. One who has played for you stays listed on top of that, as any former player does |
| In the pool | 6 unsigned ones worth listing, topped up as each season starts |
| How good | Aimed 8 points over the free agents, or 4 over the rating your division is built around, whichever is higher |
| Age and height | 22 to 30, in the top half of his position's heights |
| Rivals | Open with none, one or two of their own men who fit the age and height. They sign more between seasons. With both spots full, a rival that buys your import or signs a free one lets its weaker one go, and only for a better man |
| Your opening squad | None |

**Every route in respects the limit**, each with a test: your signing, a transfer to you, the unsettled rival star
(event card and mini mission), a sale to a rival, a rival's signing, the season rollover, the opening draw, and Undo.

**What the coach sees**

- Recruit: an **Imports 1/2** gauge beside Squad. Its label names the men holding the spots.
- An **Import** mark on his card, list row and player page, with "one season" on his deal.
- Recruit's button at 2/2: **IMPORTS FULL · Vane and Okafor**. His page says both import spots are taken, and by whom.
- Squad's summary line shows the count and the names. A rival's squad page shows theirs.
- Recruit's sale bar and the card for a rival's unsettled star say which spot he takes and who has the other.
- The Scout Office's level line says how many imports it finds.

**Tone.** A man with a suitcase and an opinion about the coffee. No country named; no jokes about nationality or accents.

**Careers already going** get imports when their next season starts. Nothing is taken off anyone.

## 3. Juniors who might grow (#106)

**The rule.** Anyone who enters a career aged 17 to 19 has his final height set there and then, from the career's
seed and his permanent id, and saved. No career or match dice are used, and opening a screen never changes it.

| Still to come | Share of juniors |
|---|---|
| Nothing | 50% |
| 1 to 3 cm | 30% |
| 4 to 7 cm | 15% |
| 8 to 10 cm | 5% |

- He grows as a season turns over: one spurt up to 3 cm, two from 4 cm. It is all over by 21.
- His card shows a range, "188 cm, could reach 188–198". It is 10 cm wide with no Academy, then 7, 5 and 2 cm at
  levels 1 to 3. The truth is always inside. Each level's range sits inside the one before, and a junior who will not
  grow shows a range too, so the card never gives it away.
- News says when one of yours grows: "The doorframe has lost. Eli Marsh is 196 cm now, up 5 over the break."
- A taller man plays taller: the match already reads his height.

**Careers already going:** men already in them keep the height they have. New juniors can grow.

## 4. Recruit by need (#107)

Built on the minutes board and promises
([PR 151](https://github.com/ch-leon/big-coach-basketball/pull/151)). Nothing here changes a match, a price or a save.

### 4.1 What your side lacks ([part 1](https://github.com/ch-leon/big-coach-basketball/issues/165))

Five areas, each one number you can check on the player pages:

| Area | The number |
|---|---|
| Shooting | The starters' average Shooting, the centre left out: his page does not show it |
| Size | The five starters' average height, cm |
| Ball handling | The two guards' average Handling |
| Defence at the rim | The power forward's and centre's average inside defence, as the match works it out |
| Depth | The five bench men's average rating, an empty seat counting as 0 |

The same five numbers are worked out for every club in your division, from the side each would field. The strip at
the top of Recruit names the two you rank lowest in: **"You lack size: 191 cm, 8th of 8 (average 196)"**. One you are not
below the average in reads "Next, depth: ..." instead. Equal ranks go to the one further below the average, counted in the division's usual spread. A side that is below average in neither
is told so, and shown the two it ranks lowest in. A man playing out of position counts with the stats he
has, even one his own page leaves out.

### 4.2 What each player changes ([part 2](https://github.com/ch-leon/big-coach-basketball/issues/166))

Put him in the side where signing would put him, then read the difference:

- **What he fixes:** "Size 191 → 194 cm". Only for the two areas you lack, and only when the number goes up. A man who would not
  start can fix depth and nothing else.
- **Whose minutes:** "Takes 6:00 from J. Tran", from your own minutes plan.
- **Promises:** "Breaks your promise to J. Tran: 55%, he would get 25%". Only promises this signing
  makes worse: not one already broken. It is judged with everyone fit, so a hurt man whose place is taken counts. One left within the 3 points' margin says "gets tight" instead. It warns; it never blocks.

Shown on his card's sale bar, in the list and on his page. Coach's pick keeps its rule, the biggest lift today.

### 4.3 Fit with your plan ([part 3](https://github.com/ch-leon/big-coach-basketball/issues/167))

Only the plans measured in the [match spec](basketball-live-match.md) §6.2, by the stats that were measured:

| Plan | Looks for |
|---|---|
| Inside | Strength |
| Perimeter | Shooting |
| Run and gun | Speed and Handling |
| Motion | Handling and Hoops IQ |
| Zone | Strength |
| Press | Speed and Stamina |

"Suits Run and gun: Speed 71, Handling 66", when he is better in all of them than the man whose place he takes, and
his page shows all of them. So only a guard can suit Run and gun or Motion, and only a centre Press.
Balanced and Man ask for nothing special, so they show nothing. No win percentages: the measurement was of whole squads
built for a plan, not of one man.

## 5. Build order

1. Imports and growth together, #105 and #106. One pull request, because both touch how a player enters a career.
2. Recruit by need, #107, in its three parts, once PR 151 is in.

**How we know it worked:** each route has a test; 10,000 made juniors match the table within 1.25 points of share; the range
holds the truth for every one of them; a phone-size look at each screen; and a short season run before and after,
which shows that rivals with imports have not moved the coach's results beyond luck. Money gets its planned check in
[#161](https://github.com/ch-leon/big-coach-basketball/issues/161).

## 6. Later, not in this build

- An import counts as a local after three seasons, and signing one brings 60 supporters ([#168](https://github.com/ch-leon/big-coach-basketball/issues/168)).
- A choice when a junior grows: play on with clumsy legs, sit out, or move up a position ([#169](https://github.com/ch-leon/big-coach-basketball/issues/169)).
