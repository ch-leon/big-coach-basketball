# Season stats, awards night and the shot chart

Issues [#111](https://github.com/ch-leon/big-coach-basketball/issues/111) (in three parts, #180, #181 and #182) and
[#32](https://github.com/ch-leon/big-coach-basketball/issues/32). It builds §6 of [basketball-players.md](basketball-players.md).

Numbers that build up over a season are a big part of what basketball fans enjoy, and a coach who can read them
makes better choices. None of this changes a match: the same seed plays the same match before and after.

## 1. A season on record (#181)

- Every match a man plays in the season counts, trials and cups included, for his own club or a rival's
  (`src/systems/seasonStats.ts`).
- A player's page shows it on the Record tab: games, minutes, points, rebounds, assists, steals and blocks a game, and the
  percentages of his shots, threes and free throws. Rivals' pages have it too.
- A save from before this keeps its totals, and shows no minutes or percentages until he plays again.
- It adds about 13 KB to a 580 KB save after one season (up to 50 KB of 890 KB after three with rival matches not played out), and the awards about 2 KB a season.

## 2. Matches nobody watches (#180)

A rival fixture nobody watches gets its box score from its final score (`src/match/club/quickBox.ts`). The points are
dealt basket by basket, so a side's lines add up to its score, and the other numbers go by position, starting place and
stats. It rolls its own dice, so no score, upset or live match moves.

The weights (`quickBoxFit.json`) were fitted to 1,200 played matches. After any change to the match that moves players' averages, run
`npm run quick-box -- --matches 1200 --jobs 4 --write`. Without `--write` it only prints the comparison.

Over 360 other matches, played / quick, a man a game:

| Min | Pts | Reb | Ast | Stl | Blk | FG% | 3PT% | FT% |
|---|---|---|---|---|---|---|---|---|
| 4.0 / 4.0 | 3.1 / 3.1 | 1.3 / 1.3 | 0.8 / 0.8 | 0.3 / 0.3 | 0.1 / 0.1 | 46.3 / 47.0 | 34.6 / 34.4 | 71.6 / 73.3 |

`tests/systems/quickBox.test.ts` holds starters and bench each within 0.4 minutes, 0.8 points, 0.6 rebounds, 0.5 assists,
0.3 steals, 0.25 blocks, and 3, 4 and 6 points of the three percentages. The loosest fit is a starting centre's threes, which
he rarely takes: 14% in the match and 26% here.

## 3. League leaders (#181)

SEASON ▸ Leaders shows points, rebounds, assists, steals and blocks a game in the club's own league: the top five of each, and
the club's best man if he is lower. A man needs half the games of whoever has played most *(start)*. A name opens his page.

## 4. Awards night (#182)

After the grand final and before the season review, six awards are read out one at a time, the smallest first, each with the
winner's face, club and numbers. The night can be skipped, by its button or Back, and the season review opens it again. Winners stay on the season's
record. Nobody votes: the numbers decide (`src/systems/awards.ts`), among the men who qualify as leaders do.

| Award | Goes to the highest |
|---|---|
| Most improved | rise in points a game on last season, or on his first 6 games if he has no last season |
| Best junior | season's worth, under 21 |
| Best off the bench | season's worth, among those on the bench at tip-off more often than not |
| Best defender | steals × 2 + blocks × 2 + rebounds ÷ 2, a game |
| Best player | season's worth |
| The best five | season's worth at each position |

Season's worth is points + rebounds + assists + 2 × steals + 2 × blocks, a game: the match's own game score, less its
turnovers. "Best off the bench" was added to the five in the players spec to make six. These numbers *(start)* are choices,
not measurements.

## 5. The shot chart (#32)

- **What is on it:** every field goal attempted, where it was taken from (`src/match/hoops/shots.ts`), counted as the box score
  counts them: a shot he was fouled on is there only if it went in, and free throws are not. A dot went in and a cross
  missed, so colour is never the only sign.
- **Whose:** a side or one player, from a list. Beside the court are the shots made and taken and the percentage for each
  zone: at the rim, close in, mid-range, corner threes, other threes and long heaves.
- **Crowded spots:** a mark that would hide another moves to the nearest clear spot in the same zone. A heave from beyond
  11.5 m sits on the edge.
- **Where:** a Shots tab on the match lab's full-time card, and the club's match report under the box score, opening on your
  side. It is drawn from the match just played and is not saved.

## 6. Left out

- Turnovers and fouls a game: no season keeps them.
- A shot chart for a whole season, which would mean saving every shot.
- Career and club records, and jerseys in the rafters: [#121](https://github.com/ch-leon/big-coach-basketball/issues/121).
