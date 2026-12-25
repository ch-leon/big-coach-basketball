# Basketball clubs

Built for [#37](https://github.com/ch-leon/big-coach-basketball/issues/37):
`src/match/hoops/words/clubs.ts` and `words/nicknames.ts`. Tests:
`tests/match/hoops/clubs.test.ts`. They are the career's rivals since #90.

| Club | Home | Away | Stadium | Character |
| --- | --- | --- | --- | --- |
| Wyong Bin Chickens | `#2b2b30` `#ff9eb5` | `#f3efe6` `#2b2b30` | The Food Court | Ugly, loud and first to every scrap. Never leave your chips. |
| Ballina Big Prawns | `#e8552d` `#ffe3cf` | `#ffdccb` `#b8391a` | The Esky | All legs, no neck. Best served cold in the last quarter. |
| Alice Road Trains | `#8c2f1b` `#ffc23d` | `#ffe9b8` `#8c2f1b` | The Truck Stop | Slow to start, slower to stop. Do not stand in the way. |
| Coober Pedy Burrowers | `#a8752e` `#4ff0dc` | `#d9fff8` `#7a5218` | The Dugout | Play underground, defend like it. Hate a sunny day. |
| Tamworth Twangers | `#b8860b` `#2a1a08` | `#fff3c4` `#5c3d10` | The Big Shed | Every loss becomes a song. They have a lot of songs. |
| Kiama Blowholes | `#0f6f8c` `#e6fbff` | `#dff6ff` `#0f6f8c` | The Spout | Quiet, quiet, quiet, then a mess all over the visitors. |
| Byron Bay Bluebottles | `#2f4fd0` `#c9f2ff` | `#d6e0ff` `#2f4fd0` | The Barefoot Centre | Look relaxed. Sting like anything. Train after a surf. |
| Kalgoorlie Pickaxes | `#4a4e57` `#ffd447` | `#e6e8ec` `#8a6a00` | The Crib Room | Will dig all day for one basket, and call it a good shift. |
| Longreach Longnecks | `#5b3415` `#f2b45a` | `#f7dfb8` `#5b3415` | The Woolshed | Tallest side in the league. Bump their heads on the bus. |
| Orange Pips | `#ff8a1f` `#1f5c2e` | `#e6f7d4` `#d96a00` | The Fruit Bowl | Small, bitter and very hard to get rid of. |
| Warrnambool Wharfies | `#1c2f5c` `#ff7a3d` | `#ffe6d9` `#1c2f5c` | The Loading Dock | Hard workers. Smoko at every quarter, on the dot. |
| Burnie Blowflies | `#0d6b52` `#d6a8ff` | `#ecdcff` `#0d6b52` | The Barbecue | In your face, in your ear, in your potato salad. |
| Mildura Mozzies | `#7a1f4f` `#c9e265` | `#f0f8c8` `#7a1f4f` | The Bug Zapper | You only hear them once it is too late. Worse at night. |
| Ceduna Oysters | `#6d6a8a` `#f5eefc` | `#f5eefc` `#4c4a68` | The Half Shell | Shut tight on defence. An acquired taste in attack. |
| Innisfail Cassowaries | `#1494c4` `#c81d25` | `#cdf1ff` `#c81d25` | The Rainforest Dome | Lovely to look at. Will absolutely kick you. |
| Yeppoon Yabbies | `#5d7a1f` `#ffe9c7` | `#e9f2c9` `#4a6218` | The Bucket | Come at you sideways, and always out of the mud. |
| Echuca Paddlers | `#c2185b` `#fff0f5` | `#ffdbe8` `#a01049` | The Boiler Room | Old boat, big wheel, plenty of steam. Rarely on time. |
| Bundaberg Barrels | `#6a2bb0` `#ffcf4a` | `#e6d4ff` `#6a2bb0` | The Cooperage | Round, heavy and better with age. Tricky to stop on a slope. |
| Kingaroy Peanuts | `#a4642c` `#ffe9c2` | `#fbeed6` `#8a4b1c` | The Silo | Come in pairs. Hard to crack, and all over the floor by half-time. |
| Tully Gumboots | `#1f7a3a` `#ffe14d` | `#fff7bf` `#1f7a3a` | The Rain Gauge | Wettest town going. They have never once called off training. |
| Mount Gambier Sinkholes | `#123c7a` `#7fe0ff` | `#d5f3ff` `#123c7a` | The Limestone | You think you have a clear lane. Then you do not. |
| Deniliquin Doughnuts | `#e0479e` `#fff1d6` | `#ffe6f4` `#b01f73` | The Burnout Pad | Round and round until you are dizzy, then a layup. |
| Birdsville Mirages | `#b3401f` `#ffe08a` | `#fde3d3` `#9a3114` | The Last Tap | Looked open, did he? Look again. Nearest away game is a day off. |

- **Towns are real, clubs are not.** The Road Trains are plain Alice, as the locals say it: the
  whole town and nickname is a letter longer than the 24 a club's name may be.
- **Checked by web search, 24 December 2026.** Each nickname was searched for with its town and
  "basketball". None of the first eighteen, or of the five added for #90, turned up as a basketball club there. Two first choices
  did turn up and were dropped: Goannas (a former Gold Coast side and the national deaf men's
  team) and Pearlers (a Broome sporting club). A search is not a trade mark check, and a small
  social side could still share a name. The stadium names were not searched. The Pickaxes' was
  The Pit, a well-known arena's name, until 24 December 2026.
- **Kept that way by a test** that holds a list of real league, national and football names.
- **Kits.** The lab's clubs play in their own colours, and so do the scoreboard, benches,
  feed and charts. Home always wears its home kit. The visitors change (`view/colours.ts`,
  [#41](https://github.com/ch-leon/big-coach-basketball/issues/41)) when the two singlets are
  under 40 apart in CIELAB (`KIT_GAP`), or under 30 (`BLIND_GAP`) as red-blind, green-blind or
  blue-blind eyes see them, by the simulation of Machado, Oliveira and Fernandes (2009) at full
  strength. Every pairing passes, a club against its own second string included. The visitors
  change in about half of them. A career match picks its kits as it did, then holds them to the
  same measure (`match/club/kits.ts`), with plain clash strips to fall back on.
- **In the lab** the panel's two lists pick any two sides; `home=` and `away=` in the address
  take a club's id, with a rating and options as before (`mozzies72.deep`). The club's id
  makes its ten men; its nickname is only the name on the sheet.
- **Player nicknames** are a pool of 70, sorted by who they suit. Nothing uses them yet.

## How they play

`src/match/hoops/words/styles.ts` ([#90](https://github.com/ch-leon/big-coach-basketball/issues/90)). A club keeps its
style all season, whoever is fit. At a break it reaches 8 or more points
down (`BEHIND_BY`) it turns to the plan in the last column and keeps it for the rest of the match. Each coach has a line before the match,
on the next-match card, and one for beating us or losing to us, in the match report.

| Club | Coach | Offence | Defence | Rotation | When behind | Set plays |
| --- | --- | --- | --- | --- | --- | --- |
| Bin Chickens | Trish Skipworth | Run and gun | Press | Tight | Perimeter, Press | Elbow Room, Special Delivery, Up High |
| Big Prawns | Darryl Cutlet | Perimeter | Man | Standard | Perimeter, Press | Traffic Jam, Pop Shop, Special Delivery |
| Road Trains | Big Noel Hitchens | Inside | Man | Deep | Inside, Press | Feed the Big Fella, Up High |
| Burrowers | Vera Opalski | Balanced | Zone | Standard | Perimeter, Zone | Feed the Big Fella, Up High, Traffic Jam |
| Twangers | Slim Dusterman | Motion | Man | Standard | Perimeter, Man | Up High, Elbow Room, Special Delivery |
| Blowholes | Marg Spurling | Perimeter | Zone | Standard | Run and gun, Press | Pop Shop, Traffic Jam, Up High |
| Bluebottles | Sunny Driftwell | Motion | Zone | Standard | Perimeter, Press | Elbow Room, Up High, Traffic Jam |
| Pickaxes | Reg Quartermain | Inside | Man | Deep | Inside, Press | Feed the Big Fella, Up High |
| Longnecks | Beryl Ceiling | Inside | Zone | Deep | Inside, Man | Feed the Big Fella, Special Delivery |
| Pips | Nola Seedsman | Run and gun | Press | Tight | Perimeter, Press | Elbow Room, Pop Shop, Up High |
| Wharfies | Kev Bollard | Balanced | Man | Deep | Inside, Man | Feed the Big Fella, Traffic Jam, Special Delivery |
| Blowflies | Shazza Buzzwell | Perimeter | Press | Standard | Run and gun, Press | Traffic Jam, Pop Shop, Elbow Room |
| Mozzies | Dot Repellent | Balanced | Man | Standard | Run and gun, Press | Traffic Jam, Elbow Room, Special Delivery |
| Oysters | Merv Shucksmith | Perimeter | Zone | Standard | Balanced, Zone | Pop Shop, Traffic Jam |
| Cassowaries | Fern Helmsley | Run and gun | Man | Standard | Run and gun, Press | Special Delivery, Elbow Room |
| Yabbies | Clawdia Dampier | Motion | Press | Tight | Run and gun, Press | Up High, Elbow Room |
| Paddlers | Cap Steerforth | Inside | Press | Standard | Perimeter, Press | Feed the Big Fella, Special Delivery, Elbow Room |
| Barrels | Barney Coopersmith | Inside | Press | Standard | Balanced, Press | Feed the Big Fella, Elbow Room |
| Peanuts | Joyce Shellgrove | Motion | Man | Tight | Perimeter, Press | Special Delivery, Up High, Elbow Room |
| Gumboots | Wal Puddleford | Perimeter | Man | Standard | Perimeter, Press | Traffic Jam, Pop Shop |
| Sinkholes | Glenys Hollowood | Balanced | Zone | Standard | Motion, Press | Pop Shop, Feed the Big Fella, Elbow Room |
| Doughnuts | Gaz Burnley | Motion | Zone | Standard | Run and gun, Man | Traffic Jam, Elbow Room, Pop Shop |
| Mirages | Dusty Farrow | Perimeter | Press | Tight | Run and gun, Press | Traffic Jam, Special Delivery |

**No style runs away with it.** The aim is that no style wins more than 53% of its league's matches at
equal ratings. `src/match/hoops/balance/club-leagues.json` plays every league match between two rivals, 240
times each (`npm run balance -- --plan src/match/hoops/balance/club-leagues.json`). Measured on
25 December 2026 with the set plays (#123) and the home crowd (#87) in, second plans on. The two highest in that run were
played more, 1,140 a pairing for the Blowflies (54.1% in the first run) and 540 for the Gumboots (52.9%). They come out at 52.9% ±0.5
and 51.5% ±0.7 over everything, so the Blowflies sit right at the limit: look at them first after an engine change. Nobody else
was over 52.6% ±1.0. The lowest are the Longnecks, 46.7%, the Barrels and the Mirages, 46.9%. By offence: Motion 51.6%, Perimeter 51.1%,
Run and gun 49.6%, Balanced 48.6%, Inside 48.4%. Shares are with the luck of the shot taken out, and squads as good as each other. One
run alone moves a club by a point or two, so play a club more before changing it.
An engine change moves these too: run the plan again after one.

**The second plan is a change to read, not a rescue.** Each club against itself without one, 5,520 matches: turning at 8 or more
down is worth 0.3 wins in 100, at 12 nothing, at 4 about 1.2. Eight was kept because a side four down has not lost its way yet.

What the runs showed about plans, for whoever changes one: a deep bench is worth most to the fast plans.
Before #92, Run and gun with a Press and a deep bench won 57%, Motion with a Press and a deep bench 58%, so those clubs
now play a tight one. Inside with a Zone is the weakest pair. A test keeps the balance plan in step with
`styles.ts`.

## In the career

`src/data/rivalClubs.ts` says which club each career rival is. Saves, seeds and the opening players key on
the rivals' older ids (`rival-reapers`), so the ids stay and only the names and colours changed.
A career saved before that takes the new names when it opens (`currentClubNamesPatch` in
`systems/rename.ts`), except for a club the coach had renamed; a kit the coach had repainted keeps its paint.

| League | Clubs, weakest first |
| --- | --- |
| Local | Pips, Twangers, Gumboots, Barrels, Blowflies, Longnecks, Burrowers, and the coach's own club |
| Championship | Mozzies, Bluebottles, Blowholes, Wharfies, Yabbies, Paddlers, Cassowaries, Road Trains |
| Premier | Bin Chickens, Oysters, Sinkholes, Pickaxes, Doughnuts, then the Big Three: Mirages, Peanuts, Big Prawns |

- **Squads.** The opening deal is as it was, then the rivals trade men of one position and nearly the
  same rating (`SWAP_RATING`) until each has the ones who suit its plans (`tradeForStyle` in
  `openingAllocation.ts`; what each plan wants is `BUILT` in `hoops/sheets.ts`). The coach's own
  squad is not touched, and a club's trades together may move its best five, or its whole squad, by no
  more than that rating in all (its fixed regular is not counted). Later signings lean the same way (`SUIT_WEIGHT` in
  `systems/rivals.ts`), choosing between men of one position.
- **Scouting.** How a rival plays shows once the Film Room is level 2, or once you have met this season.
  Level 3 also shows the plan they turn to when well behind, and what sets it off. Before level 2 the next-match card, the Plan screen and its squad page say it is not known.
- **The main rival** (`systems/rivalry.ts`). Lose a finals match and that club is your main rival. A loss by
  3 or fewer does it too, but only when you have no rival in your league. The score between you and
  every club is kept over all seasons, league and finals matches only. The next-match card and
  the match report say both.
