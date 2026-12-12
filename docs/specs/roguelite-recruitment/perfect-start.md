# Track a 5–0 start without ending the career

**Roguelite only · 5 · Perfect start · Proposed 12 December 2026**

[Scope and test matrix](README.md) · [Tracker #1271](https://github.com/ch-leon/nrl-sim/issues/1271)

Backlog. Test independently after the recruitment pilot. Keep existing sponsor, Decree and progression rules.

## Who sees this

Only ordinary Local and Academy Roguelite careers with `state.roguelite`. Keep this experiment out of the Silver City comparison, authored playtests and separate weekly saves. Regular Card Week (`state.cardWeek` alone), management, Classic and older saves without Roguelite state are out of scope. Check fresh, resumed and switched saves. Preserve their UI, rules, draws and stored data.

## What the coach experiences

Give a new club a short record to chase while keeping the rest of the season worth playing after a loss.

1. Show a compact first-season record from the first five settled regular League fixtures involving this club. Use stable fixture IDs and the official outcomes in competition order. Count a draw as a draw and a forfeit by its recorded result. Exclude byes, trials, Cup ties, camps, contests and finals. Never count a fixture twice.
2. At five wins in those five fixtures show “Perfect start”. Otherwise show the actual record, including draws. Keep tracking after an early defeat. Freeze the five-game result and continue to the ordinary next fixture. No forced restart, extra card, money, unlock or leaderboard.
3. Keep the Winning run sponsor’s three-in-five deal, start date, eligibility and payout independent. Never auto-issue it or move the existing Decree. Use completed results on reload, including after fast-forward. If the opening history is missing, omit the claim.

## How to check

Cover 5–0, a first-up loss, 4–1, a draw, a bye, a forfeit, interleaved Cup match, repeated completion, saved mid-window and after game six. Verify a separately signed sponsor can pay even when the perfect start fails.

**Done when** the same five official fixtures yield the same record on watch, skip and reload, a loss preserves the career, and existing sponsor payments, Decrees and rewards are unchanged.
