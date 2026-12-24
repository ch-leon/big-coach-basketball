# Basketball clubs (a proposal)

Built for [#37](https://github.com/ch-leon/big-coach-basketball/issues/37):
`src/match/hoops/words/clubs.ts` and `words/nicknames.ts`. Tests:
`tests/match/hoops/clubs.test.ts`. The names are a proposal and easy to change until a
saved career carries their ids (Stage 2).

| Club | Home | Away | Stadium | Character |
| --- | --- | --- | --- | --- |
| Wyong Bin Chickens | `#2b2b30` `#ff9eb5` | `#f3efe6` `#2b2b30` | The Food Court | Ugly, loud and first to every scrap. Never leave your chips. |
| Ballina Big Prawns | `#e8552d` `#ffe3cf` | `#ffdccb` `#b8391a` | The Esky | All legs, no neck. Best served cold in the last quarter. |
| Alice Springs Road Trains | `#8c2f1b` `#ffc23d` | `#ffe9b8` `#8c2f1b` | The Truck Stop | Slow to start, slower to stop. Do not stand in the way. |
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

- **Towns are real, clubs are not.** No town or nickname is shared with the rugby league
  game's clubs.
- **Checked by web search, 24 December 2026.** Each nickname was searched for with its town and
  "basketball". None of the eighteen turned up as a basketball club there. Two first choices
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
