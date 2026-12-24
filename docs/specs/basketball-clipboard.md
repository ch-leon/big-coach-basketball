# The Clipboard: drawing up the last shot

**24 December 2026 · Design, not built.** Issue [#44](https://github.com/ch-leon/big-coach-basketball/issues/44) ·
[Match design](basketball-live-match.md) §5, §7, §8 · [Knobs](basketball-tuning.md) ·
Sister spec: [club features](basketball-club-features.md)

Building the first version waits for timeouts and matchups. It does not need set plays, which now come
later ([engine order](../plans/2026-12-basketball-whole-game.md#milestones)).

## 1. Recommendation

In a timeout with the match on the line, the coach makes **three taps: who shoots, who
screens, where**. Then he watches it run. The five try to carry it out; the rival coach answers;
the ordinary contests decide it. The Clipboard never adds a bonus for being used. It
sets up a situation, and the situation is good or bad.

Build it in two steps:

1. **First version:** the shooter catches the inbound, his screener comes to the ball, and he
   attacks one of three spots. This needs the on-ball screen, which is built on a branch, plus a timeout.
2. **Full version:** five spots, and a shooter who runs off a screen *away* from the ball to
   catch and shoot. This needs M5's off-the-ball family.

**A warning from the numbers.** Getting a shooter open is worth 16 points of make chance. On
the engine branch now in review, 30 points of Shooting is worth about 4.5. If that stands, "who
shoots" will feel weaker than "how he gets open". That is good basketball but it must be shown,
so the screen puts tired legs and the match-up beside each name, not just a rating. See P4.

## 2. Open decisions

| | Decision | Recommendation |
|---|---|---|
| **P1** | When is it offered? | Last period or overtime, our ball after a timeout, level or behind by 1 to 3, with 3 to 24 seconds left |
| **P2** | How often? | **Once a match**, and once more in each overtime. It must stay an event |
| **P3** | Does a late timeout move the ball up the floor? | **Yes**, to the sideline in the front court, in the last 24 seconds, for both sides. Without it there is often no time to run anything |
| **P4** | Should the shooter's skill count for more here? | **No special rule.** Let Big Moment (M6) do that job. Revisit once it has been watched |
| **P5** | Does the screener's Strength matter? | **Yes, for every screen in the match**, as one new knob. Spec §3.1 says it should and no version does it yet |
| **P6** | Do we show a percentage? | **No.** Words and reasons before; what happened after |
| **P7** | Does the rival use a Clipboard? | **Not in the first version.** He answers ours. His own last shot stays the engine's normal play |

## 3. The screen

Portrait, 390 wide, drawn here with the full version's corners. The court is the top two thirds; the match behind it is paused. There is **no
countdown**: the timeout lasts until the coach is ready.

```
┌────────────────────────────────┐
│ TIMEOUT   You 28–29 Them   0:11│
│ ┌────────────────────────────┐ │
│ │            (hoop)          │ │
│ │ (L corner)        (R corner)│ │
│ │         ( rim )            │ │
│ │     o4          o5         │ │
│ │  o3      ( top )      o2   │ │
│ │            o1 ●            │ │
│ └────────────────────────────┘ │
│ 1 WHO SHOOTS                   │
│ [Tran ][Vane●][Marsh][Bell][Oka]│
│  Vane · shoots well · legs low │
│  Guarded by their best defender│
│ 2 WHO SCREENS      [Oka ●]     │
│ 3 WHERE            [Top ●]     │
│ They expect Vane.              │
│ [Let them play]     [ RUN IT ] │
└────────────────────────────────┘
```

- **Flow.** Tap a player, tap a team-mate, tap a spot. Lines draw themselves as chalk: solid for
  the shooter, a bar for the screen, dotted for the ball. Any choice can be changed until **Run it**.
- **It opens filled in** with a sensible play (best open-shot value on the floor), so one tap is
  enough. The suggestion uses only what the coach can see.
- **Landscape, 844×390.** Court on the left, the three choices stacked on the right.
- **While it runs.** The chalk stays on the floor, fading as each step happens. The camera uses
  the ordinary buzzer close-up.
- **After.** One line says what happened and why: **"They switched. Vane shot over their centre.
  Short."** The match report keeps it.
- Player numbers and shape carry the meaning, not colour alone. Targets are at least 44 px.

## 4. What each choice does

Every row uses a contest that exists or is planned. "Main" is `main` today; "branch" is the
engine work in review (`claude/hoops-screens`, with
[PR #56](https://github.com/ch-leon/big-coach-basketball/pull/56) below it), whose values may still change.

### 4.1 Who shoots

| What about him | Where it lands | Knob | Size |
|---|---|---|---|
| Shooting (Finish at the rim) | `shotChance` | `shot.perSkill` | Main: 0.4 points of make for each point from 60. Branch: 0.5, after `stat.effect` 0.33 draws ratings toward 60 |
| Height against his man | `shotChance`, contested only | `height.pointsPer5cm` | Main: 1.6 points for each 5 cm. Branch: 0.4 |
| Tired legs | `shotPenalty` | `tired.three`, `tired.two`, `tired.rim` | None above 85 legs. At 45 legs, 8.5 points off a three; at 0, 18 |
| Drive against his man | `driveContest` | `drive.perPoint` | Moves share between blow-by and contained |
| Handling | `handleContest` | `handle.perHandling` | A poor handler may lose it on the way |
| Free throws, if fouled | `freeThrowChance` | `free.perShooting`, `free.clutchPerIq` | Hoops IQ counts in the last minute within one score |
| Big Moment | The shot (M6) | the trait's points | 10 at level I, planned |

Worked example: a three from the top off a catch, equal height, fresh legs, shooter rated 75.

| | Open | Man within 2 m | Tight (within 1 m, set) |
|---|---|---|---|
| Main | 52% | 44% | 36% |
| Branch | 48% | 40% | 32% |

Taking 45 legs instead of fresh turns that 48 into about 40. A rested 60 shooter (46) beats a tired 75.

### 4.2 Who screens

One roll, `screenContest`, picks what the shooter's defender does. The screener decides what
each result is worth:

| They | Share (branch) | What it gives us | Why the screener matters |
|---|---|---|---|
| Fight over | 50% | A step on the drive: `screen.overDrive`, 12 points | His Strength, if P5 is agreed |
| Go under | 20% | An open jump shot for 0.7 s | A shooter they respect makes a smart defender do this less (`screen.shooter`, `perIq`) |
| Switch | 20% | The screener's man now guards our shooter | Pick the screener whose man is slow, or short |
| Step out (hedge) | 10% | The screener rolls free | He now needs to catch and finish: Handling, Finish, height, and the lob |

So the screener is a real choice even without P5: **you are choosing which defender gets dragged into
the play**, and who is standing there if they step out. *P5 knob:* `screen.perStrength`
*(start 0.2)*, points added to `overDrive` for each point of the screener's Strength over the
screened defender's, capped at 8. It applies to all screens, so it needs its own balance run.

### 4.3 Where

| Spot | Zone | Base make (main, open) | Worth | The catch |
|---|---|---|---|---|
| At the rim | `rim` | 74 | 2 | Must win the drive. Help comes (`drive.helpBase`), fouls and blocks live here |
| Elbow | `mid` | 48 | 2 | Easiest to reach. The poorest value unless a two wins it |
| Top | `three` | 43 | 3 | Both ways open: shoot or drive |
| Left or right corner *(full version)* | `corner` | 45 | 3 | The best three. No room to drive, nowhere to go if covered |

First version: **rim, elbow, top**. The first version's three is mostly off the dribble, so it takes
`shot.dribblePenalty` (−3) unless he shoots within `shot.catchWindow` (1.2 s) of the catch.

**The score limits the board.** Behind by three, two-point spots are marked "2 won't do it" and
need a second tap. They are allowed: quick two, then foul, is a real plan.

### 4.4 When

Not a choice in the first version. Level or behind by one or two, they hold it and start with
five seconds left (`endgame.lastShot`, `endgame.holdBehind`, branch). Behind by three, they go at
once. With under four seconds there is no time for a screen: `wantsScreen` needs 3.8 s
(`screen.by` 1.8 + `screen.leaves` 2). The screener row then reads **"No time. Catch and shoot."**

A shot with under 2 s left on either clock takes `shot.latePenalty` (−5). From
five seconds a jump shot off the screen should just beat that; a drive to the rim often will not.
Measure it, and start earlier for the rim if needed.

## 5. How the rival answers

When **Run it** is pressed the rival picks one answer. He does not see the drawing. He knows what
a real coach would: who has hurt him tonight, the score and the clock.

| Answer | Change to the contests | What beats it |
|---|---|---|
| **Stay home** | Screen shares as normal | A good screen |
| **Switch everything** | Switch 70, over 20, under 5, hedge 5 | A screener guarded by a slow or short man |
| **Send two** | The defender whose man shoots worst joins the ball. The shooter is under a tight contest and `pass.pressurePenalty` (2, so most of the risk to the shooter is the tight contest) | The man left open. A smart shooter finds him |
| **Take the three away** (only when ahead by exactly three) | Over 75, under 0; helpers stay on shooters, so `drive.helpBase` drops to 20 *(start)* | A quick two at the rim |

**How he picks** *(start)*: weights of 50 for Stay home, 25 for Switch and 25 for Send two. If
the shooter is our top scorer tonight, Send two becomes 50. If he has not scored, it becomes 10.
Ahead by exactly three, Take the three away gets 60. One roll picks from the total.

That is what makes the drawing interesting. The obvious man draws the double; the quiet one
gets a cleaner look at a worse shot. The screen gives an honest hint, **"They expect Vane"**,
when the weights lean that way. It never says what they picked.

## 6. How it can fail

Each failure is an existing outcome, shown and named:

- The inbound is knocked away or stolen (`passContest`).
- The shooter loses the handle, is stripped, or charges (`handleContest`, `driveContest`).
- The screen gets him nothing and he shoots over a set man.
- Two come, and he misses the open man or the open man misses.
- He is contained, the clock runs down, and he throws one up late.
- It goes in with four seconds left and they score at the other end.

**When it breaks,** the drawn play ends and the normal half-court logic takes over from where
everyone is standing. That covers a pass to the open man, a rebound or a foul. Nobody freezes and
nobody teleports.

**Worth using, but not a cheat.** Target band *(start)*, over many seeds of the same situations:

- A sensible drawing scores 3 to 6 points of percentage more often than ignoring it.
- A careless one (tired poor shooter, worst screener) scores less often than ignoring it.
- No single shooter, screener and spot is best in more than half of situations.

## 7. When it appears

All of these must hold:

1. The fourth quarter or overtime, with 3 to 24 seconds left (24 is two shot clocks).
2. Our ball when play restarts, level or behind by 1 to 3.
3. A timeout is being taken, by either side.
4. It has not been used this match, or this overtime period.

If 1, 2 and 4 hold in open play and the coach has a timeout, the timeout button becomes
**DRAW IT UP**. He must press it; the match does not stop itself. Saving a timeout
([two a half](basketball-live-match.md#2-format-and-rules)) becomes a decision with a payoff.

**How often.** Conditions 1 and 2 were met for a given side in 194 of 800 matches (24%), between the
lab's red and blue sides on the branch at `1337e880`. That is about three or four chances in a 14-round
league season. It is a ceiling: it does not check that a timeout is left, and timeouts will change how
matches end. In 78 matches that side met them more than once, which is why P2 sets a limit.

At the end of the first three quarters the ordinary **Hold for the last shot** call does the job.

## 8. If the player ignores it

| He | Then |
|---|---|
| Never presses the button | The match plays on as it would have, tick for tick |
| Opens the timeout, taps **Let them play** | An ordinary timeout. The five run the engine's normal last shot |
| Taps **Run it** without changes | The suggested play runs |
| Leaves the app with the board open | He comes back to the board, in the same timeout |
| Watches Highlights | Highlights stop once and offer the timeout, because he cannot see the moment coming; the rest of the reel is then made from the new match |
| Skips, or watches Result only | No Clipboard. The engine plays its normal last shot |

There is no penalty and no nagging. After the first time it was available and missed, one line in
the report says so. Never again.

## 9. Staying deterministic

A match is its seed, sheets, calls and plans ([spec §13](basketball-live-match.md#13-contract-with-the-club-shell)).
The Clipboard is one more call:

```ts
// recorded with the coach's calls, applied at the tick it names
{ tick: number; side: Side; call: 'clipboard'; play: { shooter: number; screener: number | null; spot: ClipboardSpot } }
```

- **No drawing, no dice.** Opening the board, the suggestion, the hint and the preview read the
  state and never call `rng`. If nothing is recorded, the match is the same match.
- **With one,** the rival's answer and every contest after it roll from the match's own seeded
  stream. Same seed, same inputs, same finish, on every device. Any new arithmetic uses
  `hoops/exact.ts`, as `exact.test.ts` requires.
- **Player numbers are match ids** (`man.id`), not places, so a substitution cannot change who was meant.
- **Seek, replay and Flag** must carry the calls. Today `hoopsFactory` rebuilds a match from
  its seed and sheets alone; M5 has to add the call list for every call, not just this one.
- **No second go.** Save the input the moment **Run it** is pressed. Rugby league's
  [live match record](../../src/systems/liveMatchRecord.ts) already restores a match with its
  calls. Closing the app then replays the same finish.

## 10. What the engine needs

| Piece | State |
|---|---|
| Timeouts, two a half, stopping both clocks | M5, not built |
| A call list in the sim, the replay and the match record | M5, not built. Rugby league has one ([calls.ts](../../src/match/league/calls.ts)) |
| On-ball screen with four answers | Built on the branch, for Man |
| Holding for the last shot | Built on the branch (`endgame.ts`) |
| Any player as screener | New: `screenerFor` only looks at the two big men |
| Inbound to a chosen man | New: the receiver is always the point guard (`inbound.ts`) |
| Sideline inbound from a chosen place (P3) | `sidelineInbound` already takes one; the rule is new |
| A script: catch, screen, attack the spot, shoot, bail out | New. Build it as M5's set-play runner, so set plays and the Clipboard share it |
| Screen shares passed in, not read from one table | New: this is how the rival's answer reaches `screenContest` |
| Sending two at the ball | Shared with M5's **Double him** call |
| Off-the-ball screen, catch and shoot | M5's off-the-ball family; full version only |

**Slices.** (1) The rules and rival's answer as pure functions with tests. (2) The script,
running headless from a lab hash. (3) The balance plan for §6's bands. (4) The board on
screen. (5) Off-the-ball and the corners.

**Done when,** for the first version: from the lab, a coach at 390×844 can draw a play in under
15 seconds, watch it, and say why it worked or did not; the same seed and drawing give the same
finish twice; a match where it was never used matches the one before it was built; and §6's bands hold.

## 11. What other games do

- **NBA 2K26** lets you [set favourite plays before the match and call one on the ball](https://www.magicgameworld.com/?p=128660);
  its guide lists stopping a run, resting players and advancing the ball as reasons for a
  timeout. That is picking from a list, fast, with a controller in hand.
- **Hoop Land** has a [timeout button](https://www.operationsports.com/hoop-land-adds-new-features-improvements-for-season-and-career-modes/).
  No source was found for drawing or calling plays in one.
- **Backyard Football** says you can [draw your own plays](https://apps.apple.com/us/app/id1559453389),
  so drawing is an idea people already understand. It is American football.
- **Coaching boards** such as [Sport Boards](https://apps.apple.com/us/app/sport-boards/id1534599327) are used
  in real timeouts. They show the look to borrow: chalk, circles, dotted passes.
- **Basketball GM, Retro Bowl, Football Manager and MyGM:** nothing found on drawing a last shot.

No basketball game was found where the coach draws the last shot and it plays out from the
players' ratings. The search was short, so treat that as "none found", not "first ever".

**Why not free drawing?** A finger-drawn line has to be guessed at, and a wrong guess feels like
the game cheating. Three taps cannot be misread and map one to one onto contests.
