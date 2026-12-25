# Basketball club features for Stage 2

**24 December 2026 · Design. Built so far: the first version of §3.** Issue [#45](https://github.com/ch-leon/big-coach-basketball/issues/45) ·
[Fork plan](../plans/2026-12-basketball-fork.md) · [Match design](basketball-live-match.md) ·
Sister spec: [the Clipboard](basketball-clipboard.md)

Six features basketball brings that rugby league did not. Every number marked *(start)* is a
starting value for testing, not a measured one.

## 1. Recommendation

Build them in this order. The first two are the ones that make a squad of 12 feel like
basketball. The last two can wait until after the first public build.

| Rank | Feature | The choice | Why here | Size of the first version |
|---|---|---|---|---|
| 1 | [Promised minutes and moods](#3-promised-minutes-and-moods) | What do I promise him, and can I keep it? | Only five play, so minutes are the scarcest thing in the club. It turns the rotation into a weekly decision | Medium |
| 2 | [Import spots](#4-import-spots) | Which two outsiders, and whose minutes do they take? | A hard limit of two makes recruiting a puzzle | Small, if the flag goes in with the new player catalogue |
| 3 | [Growth spurts](#5-growth-spurts-and-height) | Wait for him to grow, or play the man who is ready? | Height is the one stat nobody can train | Small, same condition |
| 4 | [Best-of-three final](#6-best-of-three-final) | What do I change after losing Game 1? | The season's biggest moment lasts longer; the series rules exist | Small to medium |
| 5 | [Press answers](#7-press-answers) | Back him, wear it, or call it out? | Cheap flavour with a cost. The event deck already does much of this job | Small |
| 6 | [3x3 pre-season tournament](#8-3x3-pre-season-tournament) | Which four go? | Fun, but to be worth watching it needs a second kind of match | Small unwatched; large watched |

**One thing cannot wait.** The import flag and the growth data belong on the player, and the
cutover regenerates the whole fixed catalogue (fork plan, Stage 2 step 4). Add both fields
there even if the features come later. Adding them afterwards means a save migration and a
second catalogue.

## 2. Open decisions

Each needs the owner. The recommendation is what gets built if nobody objects.

| | Decision | Recommendation |
|---|---|---|
| **C1** | How many import spots? | **Two** in a squad of 12, in every division, rivals included. Two spots agreed 24 December 2026 |
| **C2** | Can an import become a local? | **Yes, after three seasons at your club.** It rewards keeping him. Invented rule |
| **C3** | What does a broken promise cost? | **Morale, then a dearer or refused renewal.** Never a surprise walkout mid-season |
| **C4** | Does a junior's growth differ between careers? | **Yes, for height only.** Fixed potential stays the same in every career, as now |
| **C5** | When is the best-of-three added? | **After v1**, as match spec O5 says. Grand final only; semi-finals stay single games. Adding it later agreed 24 December 2026 |
| **C6** | Does the year grow by two weeks for it? | **Yes, 25 to 27.** The alternative is to lose the cup or trial weeks |
| **C7** | Is the 3x3 watched? | **Not in its first version.** Show results and a short report |
| **C8** | Do press questions share the weekly event card's slot? | **Yes.** One interruption a week, not two |

### What all six share

- **No new currency.** They use money, the salary cap, morale, supporters and XP. Supporters are
  the shown face of reputation: +1 reputation is +30 supporters
  ([supporters.ts](../../src/systems/supporters.ts)).
- **No paid random rewards, no wagering.** Nothing here can be bought or re-rolled with real money.
- **Repeatable.** Any chance comes from its own saved seed, as the event deck's does
  ([events.ts](../../src/systems/events.ts)), so no feature changes a match's dice.
- **Ignoring it is safe.** Every prompt has a default that spends no money.
- **Rivals.** They follow the hard limits (imports). They do not need moods, press or promises.

## 3. Promised minutes and moods

**The decision.** When you sign or renew a player, pick his role. A bigger role costs less
salary and more of the match.

| Role | Promise: share of match time *(start)* | Salary asked *(start)* |
|---|---|---|
| Starter | 55% or more | 8% less |
| Rotation | 20% or more | As quoted now |
| Prospect | None | 5% more, or nothing extra if he is 21 or younger |

```
┌──────────────────────────────┐
│ SIGN  Dane Okafor   C · 208cm│
│ Asks $41k a season           │
│ What are you promising him?  │
│ [Starter ] 55%+ mins   $38k  │
│ [Rotation] 20%+ mins   $41k ●│
│ [Prospect] no promise  $43k  │
│ Promised now: 5 start, 4 rot.│
│ Fits your Standard rotation ✓│
│            [ Sign him ]      │
└──────────────────────────────┘
```

**Why it bites.** The rotation presets give a starter these shares, worked out from their
planned stints ([match spec §6.3](basketball-live-match.md#63-rotation)), before fouls and legs:

| Preset | Starter | Each of five bench men |
|---|---|---|
| Tight (4:00 on, 0:30 off) | 89% | 11% |
| Standard (2:10, 0:55) | 70% | 30% |
| Deep (1:20, 1:10) | 53% | 47% |

By this, Tight breaks Rotation promises, Deep is just short of Starter promises, and Standard keeps both.
That is arithmetic. Real seasons say this (`npm run qa:promises`, 25 December 2026, on the engine with [#94](https://github.com/ch-leon/big-coach-basketball/issues/94)): two one-season careers a
coach, his best five promised a start and the next five Rotation. A share is a man's average over his last five
league matches; "kept" is how often a judged promise was being kept after a round.

| Preset | Coach | Starter: middle share, kept at 55% | Bench man: middle share, kept at 20% |
|---|---|---|---|
| Standard | Newcomer | 74%, 100% | 27%, 93% |
| Standard | Casual | 75%, 83% | 25%, 93% |
| Standard | Min-maxer | 70%, 71% | 23%, 60% |
| Standard | Careless | 67%, 55% | 22%, 62% |
| Tight | Newcomer | 80%, 100% | 20%, 59% |
| Tight | Casual | 79%, 83% | 19%, 50% |
| Deep | Newcomer | 58%, 85% | 42%, 100% |
| Deep | Casual | 59%, 73% | 42%, 100% |
| Do it for me | Newcomer | 73%, 99% | 26%, 78% |
| Do it for me | Casual | 68%, 80% | 25%, 63% |

**So Rotation is 20%, not 25%.** At 25 a bench man on Standard was a coin toss: 66 to 68% kept for the two
ordinary coaches in one career each, through no fault of theirs. At 20, Standard keeps most of both promises, Tight
breaks about half the Rotation ones and Deep puts Starters at risk. The min-maxer breaks promises by signing over
the men he made them to, and the careless coach by picking the wrong side. Both are fair. "Do it for me" gives every man
in the ten his share: in the season traced match by match, the only broken promises were to a man left out because
eleven had been promised a place in ten. When a man promised nothing has a bench seat, a promised one takes it.

**Judging it.** Look at his share over the club's last five league matches he was available for.
Injuries, bans, byes and forfeits do not count against you. Fouling out does not either: count a
match he fouled out of as kept. Nothing is judged until three such matches are in.

**The cost.**

- Kept: +1 morale a week *(start)*. Broken: −3 a week *(start)* until the average recovers.
  Today's scale is +4 a win and −4 a loss, with a fifth of the gap to 50 closing weekly
  ([config.ts](../../src/config.ts), `MORALE`). On its own, −3 a week settles about 15 points down.
- Still broken in his last season: his renewal ask goes up 15%. Below 25 morale he will not
  renew. He finishes his deal; he never walks out mid-season.
- Today a League renewal ignores morale: `renewalAsk` ([cap.ts](../../src/systems/cap.ts))
  reads ability, age and headroom. The older 15% morale swing, `RENEW_MORALE_SWING`, is unused there.

**Moods.** No new meter. Show morale as a word with its reasons, worst first:

> **Filthy.** Promised a start, playing 31%. Lost three in a row.

Later, give each player one thing he cares about most (minutes, money, winning, home), which
doubles that reason. Reuse the event cards already written for unhappy players
([PR #70](https://github.com/ch-leon/big-coach-basketball/pull/70)).

**What others do.**

- [Basketball GM](https://zengm.com/blog/2020/09/player-mood/) gives players fixed mood traits
  (fame, loyalty, money, winning) and counts playing time. Its designer moved to showing the
  score and its parts because hidden moods surprised people. Copy that.
- [NBA 2K15's MyGM](https://gameinformer.com/games/nba_2k15/b/playstation4/archive/2014/09/04/29-reasons-why-nba-2k15-39-s-mygm-may-be-the-future-of-franchise-modes.aspx)
  has a player remember broken promises on minutes; morale and then chemistry suffer.
- [Football Manager](https://www.videogamer.com/guides/football-manager-2024-fm24-how-to-change-playing-time)
  sets agreed playing time in the contract. Players
  [complain](https://realsport101.com/article/football-manager-2022-promises-reworked-opinion-guide)
  that its promises are vague. So: one promise a player, one number, always visible.

**Needs from the code.** `promise` on the signed deal; minutes from the box score
(`HoopsResult.men[].played` exists in `runMatch.ts`), kept for the last five matches a player;
a reason list beside `unhappiness()` in [morale.ts](../../src/systems/morale.ts); the role
multiplier in `renewalAsk` and the signing quote. The quick score model must also give minutes,
or skipped matches cannot be judged; use the preset's shares.

**First version.** Three roles, one rolling average, one line of reasons, the dearer renewal.
Leave out refusal, what he cares about, and renegotiating mid-deal.

**As built** (#96, [data/promises.ts](../../src/data/promises.ts)):

- Sign and Renew ask "What are you promising him?" with the three prices, what is promised already, and whether the
  coach's present minutes have room for it. The signing fee is the same in every role. A man over the cap at the
  quoted price can still be signed if a Starter's price fits.
- The opening squad was promised nothing. Nor was a man bought from another club.
- A league match he was fit and home for counts, picked or not. One he was hurt in does not. A renewal starts a clean record.
- His page tells the promise and his mood. The rotation board shows each man's least share, red when the plan is short,
  names a promised man left out of the side, and holds a change that breaks a promise, or breaks it worse, until the
  coach says "Do it anyway". A plan under three points over the promise counts as short: asked for 4:30 (56%), a Starter
  missed his 55% in 38 to 54% of his five-match averages. So Deep asks first when a Starter is promised. Lineup does not ask, and nor does a signing who goes straight into the five.
- Below 15 morale the word is Filthy. The good reasons (a promise kept, a winning run) come last.

## 4. Import spots

**What is being built: [basketball recruiting](basketball-recruiting.md).** Where this page differs, that one wins.

**Real rules, for reference.**

- **NBL:** ESPN reported in April 2025 that a club may have a combined
  [four imports and marquee players](https://global.espn.com/nbl/story/_/id/44522652/nbl-salary-cap-moves-north-2-million-2025-26-season-sources).
  Whether that is unchanged for 2026–27 is **unknown**: no official 2026–27 roster rule was found.
- **NBL1 Central, 2026:** no more than
  [two Restricted Players](https://basketballsa.com.au/wp-content/uploads/2026/06/NBL1-Central-Rules-of-Operation-Approved-Version-1.pdf)
  registered at a club (rule 8b). The other NBL1 conferences were not checked.

**The game's own rule (invented).** *A club may have two imports in its squad of 12. Both can
play at once. After three full seasons at your club, an import counts as a local.*

Two is easy to remember, matches the local-club setting, and leaves three starting places for
locals. One rule for all three divisions means promotion never makes a squad illegal.

**The decision.** Which position do you buy, and who loses minutes?

**The cost.**

- He asks for more: +15% salary for the same ability *(start)*, inside the ordinary cap.
- One-season deals only, so the spot comes up every year. Renewing him is how he becomes a local.
- Changing him mid-season costs the normal release: a quarter of the salary still to run, as now.
- His minutes come from someone you promised them to. This is where features 1 and 2 meet.

**The benefit.** Imports are drawn from the top of the division's quality range, and can be the
sizes your town does not produce. Signing one adds 60 supporters *(start)*, once.

```
┌──────────────────────────────┐
│ RECRUIT        Imports  1/2  │
│ ✈ Marcus Vane   PG · 185cm   │
│   ★★★★   $62k · one season   │
│   Takes minutes from:        │
│   J. Tran (promised 55%)  !  │
│   [ Look ]  [ Sign · 2/2 ]   │
└──────────────────────────────┘
```

At 2/2 the button reads **Both import spots are taken** and links to the two men holding them.

**Tone.** An import is a player from somewhere else, with a suitcase and an opinion about the
coffee. No jokes about nationality or accents, and no named country in v1.

**What others do.** None of the sources read for this spec mentions an import limit in Hoop Land,
Basketball GM, Retro Bowl or MyGM. That is "not found", not "does not exist".

**Needs from the code.** `import: true` on the player and catalogue; a count wherever a squad
is admitted: signing, transfers, rival squads, the opening draw and special recruits; the
reason in `renewalRefusal` and its signing equivalent; `joinedSeason` (it exists) for the
three-season rule. An event subject rule `import`, which PR #70 notes is missing.

**First version.** The flag, the limit of two, the salary premium, a counter on Recruit and
Squad. Leave out becoming a local and the supporter bump.

## 5. Growth spurts and height

**What is being built: [basketball recruiting](basketball-recruiting.md).** Where this page differs, that one wins.

Height is worth real points in a contest and nobody can train it
([match spec §3.1](basketball-live-match.md#31-base-stats)). Today it is fixed when a player
is made. **This changes that rule for juniors only**: a player who arrives aged 17 to 19 may
still be growing. Everyone else stays fixed.

**How it works.** His final height is set the moment he enters the career and saved. He gets
there in up to two spurts, at the season rollover, and stops by 21.

| Growth still to come *(start)* | Share of juniors |
|---|---|
| None | 50% |
| 1 to 3 cm | 30% |
| 4 to 7 cm | 15% |
| 8 to 10 cm | 5% |

The card shows an honest range, such as **"188 cm, could reach 188–198"**. It is 10 cm wide
with no Academy, then 7, 5 and 2 cm at levels 1 to 3. The true number is always inside it,
and not always in the middle.

**The decision.** When a spurt arrives, choose once:

| Choice | Effect *(start)* |
|---|---|
| Keep him playing (default) | Nothing given up. His Speed and Handling are 3 lower for four weeks while his legs catch up |
| Let him grow into it | He sits out two league matches, loses that match XP, and skips the wobble |
| Move him a position up | Offered only if he now fits the next height band. His shown stats change with the position; ability and ceilings do not |

```
┌──────────────────────────────┐
│ THE DOORFRAME HAS LOST       │
│ Eli Marsh is 196cm. He was   │
│ 191 in March. Nan has let    │
│ his trackies down twice.     │
│ [ Keep him playing ]         │
│   −3 Speed, Handling · 4 wks │
│ [ Let him grow into it ]     │
│   Misses 2 games             │
│ [ Try him at small forward ] │
└──────────────────────────────┘
```

**The cost.** An Academy place and a squad spot of 12, for a player who may never grow.
Promise him nothing and he costs little; promise him minutes and feature 1 bites.

**What others do.** [Basketball GM](https://basketball-gm.com/manual/) shows estimated ratings
that sharpen with scouting money, and treats potential as an estimate. Hoop Land has
[scouting reports on prospects](https://www.operationsports.com/hoop-land-update-adds-custom-draft-classes-fantasy-draft-and-much-more);
none of the sources read mentions players growing taller. Here the range is always true, so a young
player is a judgement and not a trick.

**Needs from the code.** `heightCm` arrives at the cutover. Add `growth: { finalCm, nextSeason }`,
present only while growing. Seed it from the career plus his permanent id, the way
`createCeilings` hashes his id ([potential.ts](../../src/systems/potential.ts)), so opening a
screen draws nothing. Apply it beside ageing at the rollover ([aging.ts](../../src/systems/aging.ts)).
The four-week wobble must be a timed effect, not an edit to his stats.

**First version.** Growth at the rollover, the range on the card, a News line. No choice, no
wobble, no position move.

## 6. Best-of-three final

**The decision.** Between games: change the plan, the five and the matchups, knowing what they
did to you. Rest a tired star in Game 2 or go for the sweep?

**Shape.** Grand final only. Higher seed hosts Games 1 and 3. First to two. Overtime settles
each game, so no draws. Each game takes one week.

**The cost.** Fatigue, injuries and bans carry between games because each is a real week.
Game 3 is not played after a sweep. Pay the normal finals money for Games 1 and 2 and nothing
for Game 3, as the Champions Series does, so nobody gains by losing one.

```
┌──────────────────────────────┐
│ GRAND FINAL     You 1–1 Them │
│ G1  W 31–27   G2  L 24–30    │
│ They beat you: at the rim    │
│   18 of their 30 inside      │
│ Tired: Okafor 58 · Tran 61   │
│ [ Change the plan ]          │
│ [ Play Game 3, at home ]     │
└──────────────────────────────┘
```

**What exists.** A two-club `series` format with a wins target, clinching and cancelled spare
games ([competition.ts](../../src/data/competition.ts)); the Champions Series uses it in
weeks 1, 3 and 4 ([championsSeries.ts](../../src/data/championsSeries.ts)).

**What does not.** A league's finals must be a knockout of the right number of rounds: the
validator refuses a series stage inside a league (`definition format stages`,
`definition league finals`). The grand final also has one week, slot 25, and a club plays at
most one match a slot ([career competitions](career-competitions.md)). So it needs:

1. a league definition that allows a series as its last stage, and a champion read from it;
2. slots 26 and 27, in a new calendar version (C6), with all three divisions' finals moving together;
3. checks on whatever maps the 25-week year: event windows, board review, the season close.

**What others do.** Series finals are ordinary in basketball games; none of the sources read
for this spec offers a design worth copying beyond the score line and what changed.

**First version.** Grand final only, the score line between games, and one sentence on how you
lost, taken from the match's own reasons ([PR #69](https://github.com/ch-leon/big-coach-basketball/pull/69)).

## 7. Press answers

**The decision.** After some matches, one question with three answers. Each helps someone and
costs someone else.

| Answer | Effect *(start)* |
|---|---|
| Back the player | +6 his morale, −30 supporters |
| Wear it yourself | +3 squad morale, −60 supporters |
| Call it out | +60 supporters, −6 his morale |
| No comment (default) | Nothing |

These sit inside the range the event cards already use ([club decisions](club-decisions.md)).

```
┌──────────────────────────────┐
│ THE LOCAL PAPER WANTS A WORD │
│ "Vane took 14 shots and made │
│  three. Is he hurt, or is    │
│  that just how he shoots?"   │
│ [ He'll hit the next one ]   │
│ [ My plan. Blame me ]        │
│ [ He knows. So does his mum ]│
│   No comment                 │
└──────────────────────────────┘
```

**When.** Only when the match gave them something to ask: a loss by 13 or more, three losses in
a row, an upset, a star under 25% shooting, a promised starter left on the bench, a Clipboard
play that worked or fell apart. The question names the real player and the real number. At most
one in two weeks, sharing the event deck's gap and its two-card limit (C8).

**The twist worth having.** Your answer is remembered for one match. Back a cold shooter and he
scores 10 or more: +4 morale. Call him out and he does: no gain, and the paper prints it.

**What others do.** Retro Bowl's press questions
[trade credits, morale and fans](https://inreviewcritics.com/2022/08/28/even-more-retro-bowl-tips-column-from-the-editor);
quick, and always a trade. In MyGM 2K15, too many generic answers cost you the reporters' trust.
For Football Manager, no source was found that says how a press answer feeds into morale. Repeated
questions are the risk for any of them, so write few triggers with many wordings, and let "No comment" cost nothing.

**Needs from the code.** A trigger that runs after the match (the deck already draws at order
58, after the match at 40) and reads the box score; the existing choice, effect and default
handling. A one-match follow-up like the existing match modifier.

**First version.** Four triggers, three wordings each, no follow-up.

## 8. 3x3 pre-season tournament

**The decision.** Which four go (three and a sub), and how do they play: inside, outside or fast?

**The real game**, per [FIBA](https://www.fiba.basketball/en/news/simple-fast-entertaining-get-to-know-the-rules-of-fiba-3x3-basketball):
one hoop, 10 minutes or first to 21, a 12-second shot clock, ones and twos.

**Shape.** Week 2, which is free for every club, even one in the Champions Series. Eight clubs,
three quick rounds in one day on an outdoor court. Entry is free.

**The cost.** The four do not train that week and start the next match 10 legs down *(start)*.
Use the ordinary injury chance for one match, not three.

**The reward.** Each gets 30 base XP *(start)* against the 10 he gives up, plus 10 for each
win. Winning adds 60 supporters and a line in History. No cash, no cap room, no player as a prize.
Skills Camp gives 70 XP for a missed league match ([player assignments](player-assignments.md)),
so this sits well under it.

**Why play it.** Bench men get a run, a junior earns a name, and it is the cheapest look at who
can handle the ball.

```
┌──────────────────────────────┐
│ CONCRETE CLASSIC      WEEK 2 │
│ Pick four. No training.      │
│ [Tran][Marsh][Vane][+ sub ]  │
│ Play it: Inside ●Outside Fast│
│ +30 XP each, +10 a win       │
│ −10 legs next match          │
│ [ Enter ]      [ Stay home ] │
└──────────────────────────────┘
```

**Needs from the code.** The first version can reuse the player-booking rules from Skills Camp
and a small seeded score model: the three men's ratings and height, a fit bonus for the chosen
style, and a spread. It is **not** a fixture, so it touches no ladder, statistics or match dice.
A watched version needs one hoop, three a side, a check-ball restart and its own knobs. The sim assumes
five places and two hoops throughout. That is a project the size of a match slice.

**First version.** Pick four, pick a style, read three scores and a two-line report. The full rules are in
[the Concrete Classic](basketball-3x3.md).

## 9. How they fit together

- Imports take minutes; promises make that hurt; the press asks about it.
- Growth gives a reason to keep a Prospect; the 3x3 gives him a game.
- The final is where a season of kept promises shows, because morale moves a side's strength by
  up to 10% today ([sheets.ts](../../src/match/league/sheets.ts)). **Basketball has no morale
  effect yet**: the match contract ([§13](basketball-live-match.md#13-contract-with-the-club-shell))
  has no morale input. Stage 2 must decide how it reaches the sheet, or moods will only change
  contracts. *Recommendation:* a small shift in starting stats, measured with the balance harness.

## 10. Not known

- Real minutes by role over many matches, with fouls and legs counted.
- The 2026–27 NBL import limit, and NBL1's rule outside the Central conference.
- What a week costs the economy when the year grows to 27.
- Hoop Land's own handling of morale or promises: none was found, and one source refused to load.
