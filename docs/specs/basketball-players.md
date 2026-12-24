# Basketball player management

**24 December 2026 · Design. Built so far: the rotation board's screen (§1) and the first version of promises and moods (§2).** [Whole game plan](../plans/2026-12-basketball-whole-game.md).
Promises, imports, growth and press answers are specified in
[club features](basketball-club-features.md) §3 to §5 and §7; this adds what joins them up.
Numbers marked *(start)* are for testing.

## 1. The rotation board

One screen: five positions, each with a starter and a backup, and a minutes bar for every man.

- Drag a bar in half-minute steps. The five bars at any time add up to 40 player-minutes for an
  8:00 match; the board keeps the total right by taking from the man who shares the position.
- Tight, Standard and Deep stay as one-tap presets.
- Each man shows his promise, his likely legs at full time and any foul worry.
- It warns before it hurts: "Marsh was promised 20% of the match. This gives him 12%."
- **Do it for me** fills the board from ratings, legs and promises, and is the default for a new coach.

**The engine** takes an optional minutes target for each man in place of the preset's stint and rest.
Legs, foul trouble, fouling out and the blowout rule still win over the plan. With no targets, a
match is unchanged. Accept: over 400 even matches, each man's average is within 30 seconds of his target when he does not
foul out or get hurt *(start)*.

**As built (#95).** The board is Matchday ▸ Minutes ([minutes.ts](../../src/ui/screens/minutes.ts)). Each position has one bar
between its two men, so the total is right by construction. The minutes belong to the place, not the
man: swap two men and the bars stay. Tap a man then another to swap them; players outside the ten
come in through Lineup. The rules are in [match/club/minutes.ts](../../src/match/club/minutes.ts):

- A preset shows as the minutes it measures out at: 6:30, 6:00 and 4:30 for a starter. Choosing one clears the coach's own minutes.
- Likely legs is a forecast from Stamina, starting legs, minutes and plan, held to within 6 points of the match's average by a test.
- "Do it for me" picks the best side, then gives a starter 5:30 plus 6 seconds for each point he is better, up to 7:00, less if his legs would not last.
- **The match does not play to the coach's own minutes yet.** That waits for the engine (#94); until then it plays the preset last chosen. The coach's backups are already used.
- Each man's promise shows as his least share, and a change that breaks one is held until the coach confirms it (#96). Foul worry is not shown: the club keeps no foul history to base it on. A new club starts on Standard, not on "Do it for me".

## 2. Promises and moods

As [club features §3](basketball-club-features.md#3-promised-minutes-and-moods). The first version
ships with the rotation board, because the promise only bites when the coach sets the minutes.

## 3. Recruiting by need

The Recruit screen opens on what the side lacks, worked out from the five and bench:

- **What you lack:** the weakest two of shooting, size, ball handling, defence at the rim and depth.
- **Each player:** what he fixes, whose minutes he takes, and whether that breaks a promise.
- **Fit with your plan:** a shooter for Perimeter, size for Inside, legs for Run and gun and Press.
  Shown only once the engine work has measured fit.

No hidden score. Every line names the number it came from.

## 4. How much one player matters

A 20-point gap across the squad should win 70 to 75% of matches, and measures inside that today.
Improving one stat on one man barely shows. By simple shares, one starter 20 points better than the
man he replaces is worth about 3 points of win share (a fifth of the minutes at 70% of the match).

**Proposed targets:** at least 3 points for that signing, and up to 5 when he fills the side's
weakest position; the 20-point gap stays at 70 to 75%. If both cannot hold, the gap wins, and the
size of one signing is reported to the owner. The main knob is `stat.effect` (0.3 today).

## 5. Morale in the match

Moods must reach the court or they only change contracts. A side's average morale moves its
starting stats by up to 2% each way *(start)*, the men's own mood counting most for themselves. Accept: the
whole range is worth no more than 4 points of win share.

## 6. Records

- **This season:** games, minutes, points, rebounds, assists, steals and blocks a game; shooting
  percentages; league leaders in five categories.
- **Awards night** after the grand final: best player, best five, best defender, most improved, best
  junior. Winners come from the numbers, and the card says which.
- **For ever:** club records, career totals, and a jersey hung in the rafters for a man with 100 games *(start)* or
  two titles. It hangs in the home court during matches.

Rival fixtures that nobody watches need box-score lines too, or the leaders are only our own men.
The quick score model shares its points among the men by rating, position and minutes, and is
checked against the live sim's averages.
