# Money for a squad of 12 (25 December 2026)

Issue [#102](https://github.com/ch-leon/big-coach-basketball/issues/102). **Salaries went up 60%, signing fees fell
by a fifth, and new careers open with more cash.** Five spending styles then played 30 five-season careers each: no club got
stuck, nobody's cash ran away and wages press on the cap. A building-first coach won 1.7 fewer games over five seasons than
the balanced one. That is within luck, but only just.

## What was wrong

- **The cap never mattered.** It was set for a 30-man rugby squad. An opening Local squad of 10 cost about $170,000 of a
  $350,000 cap, and a full squad of 12 finished its first season at $214,000.
- **The check could not see what buildings do.** In a career a building gives no XP; it makes the Protein and Electrolytes
  that pay for drills. The simulated coaches never ran a drill, so a building-first coach paid for nothing. That is at least
  part of why [the rugby check](2026-12-spending-strategies.md) had it 2.4 wins behind.

## What changed

| | Was | Now |
| --- | --- | --- |
| A season's salary at age 25, by rating | $21,000 at 60, $40,500 at 75, $63,500 at 85 | $33,600, $64,800, $101,600 |
| Signing fee | one season's salary | half a season's salary, so 80% of the old price |
| A buyer's offer | 60% of a season's salary | 60% of the fee, so 48% of the old offer |
| Cash in a new career (Easy, Normal, Hard) | $90,000, $60,000, $45,000 | $120,000, $90,000, $70,000 |
| Release payout | a quarter of the salary still to run | the same rule, on the higher salary |

The caps, match pay, gate takings, building, staff and cap-upgrade prices did not move. A saved career checks its caps and
match pay against today's table, so changing those would stop careers from opening. Salaries already signed stay as
they are until the deal ends. Opening squads are the same players in the same
clubs in all 300 new careers checked (100 seeds on each difficulty).

The five spending coaches now run drills each week for their eight best men, and may build a Sponsor Board.

## Why the starting cash moved

With only the salaries and fees changed, building first was level with balanced on seeds 1 to 30: -0.6 wins [-2.6, 1.2]. Then
[#152](https://github.com/ch-leon/big-coach-basketball/pull/152) made one good signing count for more, and the same check put
it behind beyond luck: **-2.7 [-4.9, -0.4]**. More than half of that was season one. An opening squad is two men short of 12, and the
building-first coach bought one man between two clubs in his first season.

Three fixes were tried on seeds 1 to 30, with quick scores in rival games:

| | Building first against balanced, wins | Highest closing cash |
| --- | ---: | ---: |
| As it was | -1.9 [-4.6, 0.5] | $384,500 |
| Signing fee at 30% of a salary, not 50% | -0.5 [-2.0, 1.0] | $499,000 |
| Buildings a quarter cheaper | -0.2 [-2.8, 2.1] | $767,000 |
| **$90,000 to start, not $60,000** | 0.0 [-2.1, 2.4] | $375,000 |

Cheaper buildings let cash run away. More starting cash was picked because it goes at the cause and leaves the later seasons alone.

## The check

Five coaches who differ only in how they spend ([rules](../specs/ai-persona-playtesters.md#spending-strategies-1783)),
the same 30 seeds each, five seasons, Normal, every rival match on the full engine: 150 careers, 750 seasons (295 Local,
251 Championship, 204 Premier). The seeds, 31 to 60, were not used to choose any price.

| Mean per career | Wins | Titles | Closing best five | Closing cash | Highest closing cash | On players | On buildings | On the cap | Reached Premier | Sacked |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Balanced (control) | 49.8 | 2.4 | 83.6 | $174,600 | $373,700 | $266,100 | $1,212,100 | $130,000 | 25 of 30 | 0 |
| Cap upgrade first | 49.4 | 2.5 | 83.3 | $113,500 | $231,000 | $300,500 | $832,200 | $470,000 | 25 | 0 |
| Recruitment first | 49.2 | 2.4 | 83.4 | $177,700 | $396,000 | $270,100 | $1,043,600 | $164,000 | 19 | 0 |
| Conservative | 48.2 | 2.2 | 83.8 | $211,700 | $331,600 | $259,100 | $1,004,300 | $120,000 | 19 | 0 |
| Building first | 48.1 | 2.2 | 82.9 | $172,400 | $407,400 | $239,700 | $1,198,400 | $120,000 | 23 | 0 |

| Mean gap to balanced, same seeds [95% range] | Wins | Titles | Closing best five |
| --- | --- | --- | --- |
| **Building first** | **-1.7 [-3.5, 0.1]** | -0.23 [-0.60, 0.13] | -0.8 [-2.0, 0.4] |
| Conservative | -1.6 [-3.8, 0.7] | -0.20 [-0.50, 0.10] | 0.2 [-1.1, 1.4] |
| Recruitment first | -0.6 [-2.7, 1.8] | -0.03 [-0.47, 0.30] | -0.3 [-1.4, 0.7] |
| Cap upgrade first | -0.4 [-1.9, 1.2] | 0.10 [-0.17, 0.37] | -0.3 [-1.4, 0.6] |

- **Building first passes narrowly.** The range only just takes in zero, so it may well still be a little behind. About half
  of the gap is season one: 8.8 wins against 9.7. A lower signing fee is the next thing to try.
- **No club stuck.** Stuck means the run reported a problem (a week that could not be played, a side that could not be
  named, a save that broke) or a club went a whole season unable to buy anything. Neither happened, and nobody was sacked.
  The lowest cash after a week's spending was $140.
- **No runaway cash.** Runaway means closing a season with more cash than a season's payroll. The nearest was 64% of one
  ($407,400 against $637,000, building first, seed 37). The issue gave no figure; this line was drawn after an earlier run.
  Cash does build: the mean close goes from $69,400 in season one to $170,000 in season five, and nothing here plays a sixth.
- **Wages fit the cap and press on it.** The median closing payroll is 97% of the standard cap in Local, 96% in Championship
  and 101% in Premier; bought cap upgrades take the highest to 115%. In season five the cap turned down a signing in 2,587
  weekly checks and a lack of cash in 96.
- **A strong side often costs a bench spot.** Twelve men fit early on: 130 of 150 clubs were full in the last week of season
  one. By the last week of season five at least 31 were, and 104 were short of 12 with no cap room for the next man. That is the choice
  the cap is meant to force, but a coach who pays for stars usually cannot keep 12.

## What it does not say

- One pack, Normal only, five seasons, and coaches who follow simple rules. The Easy and Hard starting cash was not played.
- It does not include promised minutes (#96), which are not in the game yet. Rival clubs' own squads
  (#90) and injuries in the match (#93) were merged after the 150 careers were played, and #94 and #97 are still to come.
  Any of them can move the gap again, as #92 did.

## Every career

Wins over five seasons and closing cash. The seed is 7919 times 31 to 60.

| Seed | Conservative | Recruitment first | Balanced | Cap first | Building first |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 245489 | 47, $160k | 55, $90k | 46, $77k | 53, $122k | 42, $255k |
| 253408 | 46, $312k | 42, $196k | 50, $140k | 53, $152k | 50, $134k |
| 261327 | 48, $302k | 49, $180k | 47, $171k | 42, $118k | 54, $126k |
| 269246 | 43, $318k | 48, $245k | 58, $374k | 53, $118k | 49, $52k |
| 277165 | 50, $218k | 49, $263k | 52, $125k | 49, $164k | 50, $227k |
| 285084 | 48, $252k | 51, $89k | 55, $123k | 45, $144k | 46, $123k |
| 293003 | 44, $171k | 48, $221k | 50, $230k | 52, $165k | 52, $407k |
| 300922 | 49, $164k | 43, $305k | 47, $185k | 49, $86k | 48, $340k |
| 308841 | 46, $248k | 50, $125k | 58, $114k | 58, $114k | 45, $154k |
| 316760 | 53, $258k | 37, $158k | 50, $146k | 47, $101k | 47, $120k |
| 324679 | 52, $201k | 48, $331k | 52, $84k | 49, $60k | 53, $145k |
| 332598 | 53, $206k | 47, $144k | 49, $154k | 53, $124k | 47, $245k |
| 340517 | 55, $251k | 49, $110k | 44, $311k | 51, $231k | 45, $14k |
| 348436 | 48, $182k | 50, $396k | 54, $159k | 50, $139k | 47, $238k |
| 356355 | 48, $145k | 54, $215k | 48, $157k | 52, $118k | 52, $168k |
| 364274 | 48, $248k | 53, $116k | 47, $251k | 56, $98k | 51, $172k |
| 372193 | 45, $237k | 51, $159k | 45, $117k | 42, $59k | 54, $128k |
| 380112 | 43, $174k | 51, $210k | 51, $121k | 53, $95k | 49, $74k |
| 388031 | 47, $137k | 46, $108k | 49, $101k | 47, $72k | 50, $130k |
| 395950 | 47, $332k | 54, $81k | 51, $292k | 48, $19k | 49, $103k |
| 403869 | 51, $171k | 44, $288k | 53, $105k | 54, $193k | 50, $306k |
| 411788 | 49, $218k | 46, $90k | 54, $282k | 56, $42k | 49, $123k |
| 419707 | 50, $182k | 57, $175k | 54, $200k | 49, $97k | 53, $176k |
| 427626 | 46, $246k | 49, $164k | 49, $136k | 46, $49k | 47, $153k |
| 435545 | 49, $166k | 54, $154k | 53, $124k | 53, $100k | 45, $225k |
| 443464 | 49, $214k | 51, $138k | 49, $133k | 49, $69k | 41, $89k |
| 451383 | 38, $235k | 43, $63k | 48, $264k | 40, $133k | 50, $75k |
| 459302 | 51, $137k | 54, $133k | 39, $48k | 38, $102k | 43, $162k |
| 467221 | 50, $130k | 49, $200k | 44, $160k | 44, $118k | 45, $366k |
| 475140 | 53, $134k | 55, $185k | 49, $354k | 51, $203k | 41, $146k |

## Run it again

Played on commit `6fa1b736`. For each `i` from 1 to 10 (about 12 minutes each on four cores):

```bash
npx vite-node scripts/soak.ts -- --personas strategies --career-mode league --climb --difficulties normal \
  --seasons 5 --first-seed 31 --seeds 30 --jobs 4 --shard $i/10 --json money-$i.json --report money-$i.md
```

Pool all ten before comparing styles: one part holds a coach on only some of the seeds. The ranges resample the 30 paired
gaps 4,000 times.
