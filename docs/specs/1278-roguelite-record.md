# The first five League games

**12 December 2026 · Implemented for review · [#1278](https://github.com/ch-leon/nrl-sim/issues/1278)**

An ordinary versioned Roguelite career shows the first season's opening
record in "The board wants", at the top of SEASON ▸ Ladder
(behind the Board chip) and in CLUB ▸ Staff & Board. The first five regular League fixtures decide it. A draw
counts as a draw and a forfeit follows its official result. Byes, trials,
cups, camps, contests and finals have no place in the count. Incomplete
history hides the record until the schedule supports it.

A win in all five shows **Perfect start**. A different outcome keeps the
actual wins, losses and draws. Play continues. This display reads existing
results and pays nothing. It cannot accept a sponsor, change the Winning
run window or move the Decree choice. It is separate from any shared
weekly result.

[Tests](../../tests/systems/perfectStart.test.ts) compare watch and skip
through a sixth game, reload during and after the first five, and check
the excluded modes. The [phone sequence](../../scripts/e2e-webkit/screens/roguelite.mjs)
checks the fresh and successful records with a staged season.
