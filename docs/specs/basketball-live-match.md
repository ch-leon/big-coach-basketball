# Basketball: live match design

**16 December 2026. Direction agreed; numbers are starting points.** Leon asked for a
basketball game built from this one and, on 16 December, chose the starting choices in
[Decisions](#16-decisions) (D1 to D5). Every number here is a starting point until its
slice is signed off in the match lab. Issue
[#1591](https://github.com/ch-leon/nrl-sim/issues/1591).

This is the basketball counterpart of [BAK-207](BAK-207-live-match-sim.md) (how the live
sim is built) and [BAK-208](BAK-208-match-rules-and-skills.md) (why a match is worth
watching). It follows the [fork plan](../plans/2026-12-basketball-fork.md): the match is
built first, beside the rugby league one, and the club shell is only changed once this
match has been watched and signed off.

## 0. Where this sits

- **Stage 1 of the plan is additive.** All of this is built in a fork, in a new folder
  `src/match/hoops/`, with its own lab page. Nothing that exists is renamed or deleted,
  so the fork keeps merging this repository's `main`. The one existing file the fork
  edits is `src/main.ts`, to add the lab's route.
- **It reuses `src/match/core/`**: the 20 Hz fixed step and `Runner`, replay from a
  seed, Flag codes, 2D bodies and steering, and planned ball flights. The engine is
  generic over its snapshot type, so the basketball sim brings its own.
- **It reuses three more things**, each separated from the rugby league code in this
  repository ([§14](#14-code)): the part of the lab's controller that drives a match,
  the knob registry, and the balance harness's sweep, statistics and run loop. Both
  games share one copy and the fork receives it by merge.
- **It does not reuse `src/match/league/`.** That sim is one class built as a chain of
  thirteen layers around the tackle and the play-the-ball. Basketball is written new.
- **It ends at the same door.** `runMatch(home, away, opts)` plays a whole match
  headless and returns a result ([§13](#13-contract-with-the-club-shell)). The cutover
  in Stage 2 swaps that contract into matchday, the ladder, stats and the screens.

## 1. Principles

BAK-208's first four hold unchanged: show, don't imply; earned, not random; identity
through traits; deterministic, one seeded roll per decision. The fifth changes:

5. **Five on a court.** Space is small and the shot clock is short. The interest is in
   who gets an open look and how: a screen, a drive that pulls help, a pass to the
   corner. Every possession should end in something the coach can name.

## 2. Format and rules

| Rule | Starting value | Note |
|---|---|---|
| Players | 5 a side on court, bench of 5 | Match-day ten; squad of about 12 (D1) |
| Court | 28 m × 15 m | Hoop 1.575 m in from each baseline |
| Three-point line | 6.75 m from the hoop, 6.6 m in the corners | |
| Key and free-throw line | Key 4.9 m wide; line 5.8 m from the baseline | |
| Periods | Four quarters of 2:00 | Open decision O1 |
| Game clock | Stops on every whistle and timeout. Runs through made baskets, except in the last minute of the fourth quarter and of overtime | |
| Shot clock | 12 s. Set to 7 s after an offensive rebound. After a defensive foul it goes up to 7 s if it was lower | |
| Scoring | 2, 3 from beyond the line, 1 for a free throw | |
| Personal fouls | A player fouls out on his 4th | Open decision O2 |
| Team fouls | From a side's 4th in a half, each further defensive foul is two free throws | |
| Timeouts | 2 a half, 1 more in each overtime | [§8](#8-coach-calls) |
| Overtime | Periods of 1:00 until someone leads | No draws |
| Substitutions | On any whistle, by the rotation or by the coach at a break | [§6.3](#63-rotation) |
| Start | Tip-off, then alternating possession at each quarter | |

**Length.** The rugby league match is 5:00 of clock. At that length a basketball game
has about 18 possessions a side and ends about 19–18, which does not read as basketball. Four quarters of 2:00 with a
12-second shot clock gives about 29 possessions a side and about 30 points a side. That
is arithmetic, not a measurement: slice M2 measures it, and O1 decides between 2:00 and
3:00 quarters once it has been watched.

**Measured in M2 (22 December 2026, 200 seeds a cell).** At 2:00 quarters each side has
about 30 possessions and scores about 29 points, both inside the [§12](#12-balance-targets)
bands. At 3:00 quarters each side has about 44 possessions and scores about 42 points,
past both bands, and a match takes about 12.6 minutes to watch against about 8.6. The
default stays 2:00; O1 stays open until Leon has watched M2.

**Changed on purpose from the international game.** Its shot clock is 24 s and 14 s;
this one is half of each. Its team-foul count is by quarter, from the 5th; here it is by
half, from the 4th, because a 2:00 quarter has about two fouls in it. Its clock stops on
a made basket in the last two minutes; here, the last minute.

**Left out of v1.** Three-second, five-second and eight-second counts, the backcourt
violation, goaltending, held-ball jump balls, technical fouls and ejections. Travelling
and double dribble are not separate calls; they are one "ball-handling error" turnover.

## 3. Stats, height and positions

### 3.1 Base stats

Six stats, 1 to 100, the same number the club game already trains, shows and caps.

| Stat | What it drives |
|---|---|
| **Speed** | Top speed, the first step on a drive, getting back in transition, closing out |
| **Strength** | Finishing through contact, holding position in the post, boxing out, screens |
| **Stamina** | How fast legs go ([§9](#9-fatigue)); tired players lose their three first |
| **Handling** | Dribbling under pressure, passing, catching, protecting the ball |
| **Shooting** | Jump shots from every range, and free throws |
| **Hoops IQ** | Shot selection, the right pass, help defence, reading a screen, late-game choices |

Shooting takes the place of Kicking and Hoops IQ the place of Footy IQ. Training, drills,
potential, star ratings and the fixed player catalogue keep working on six stats.

**Height** is new: a fixed number in centimetres, set when a player is made and never
trained. It adds to rebounds, blocks, post play and finishing at the rim.

| Position | Height band (cm) |
|---|---|
| Point guard | 178–191 |
| Shooting guard | 185–198 |
| Small forward | 193–203 |
| Power forward | 198–208 |
| Centre | 203–216 |

In Stage 1 the match's own sheet builder gives each generated player a height. It
becomes a field on the player at the cutover.

### 3.2 Derived ratings (not stored)

| Rating | Made from | Used for |
|---|---|---|
| Drive | (Speed + Handling) / 2 | Beating the on-ball defender |
| Finish | (Strength + Speed) / 2, plus height | Shots at the rim |
| Post | Strength, plus height | Backing a defender down |
| Passing | (Handling + Hoops IQ) / 2 | Completing and choosing passes |
| Perimeter defence | (Speed + Hoops IQ) / 2 | Staying in front, closing out, steals |
| Interior defence | (Strength + Hoops IQ) / 2, plus height | Contesting at the rim, blocks |
| Rebounding | (Strength + Hoops IQ) / 2, plus height | Winning a miss |

Height counts as a difference between the two players in a contest: each 5 cm is worth
about as much as 3 stat points.

**How much a rating shows (as built).** Played at face value, a 20-point gap was a certainty: a 70
side beat a 50 in 94% of the games not level. So a player's stats are drawn toward 60 as a match
starts, by `stat.effect` (0.33: an 80 plays as a 66.6). The order of players and every contest's rule
stay as they are; the size of a gap is one number.

### 3.3 Positions and groups

Five positions in three groups. As now, a player shows four of the six stats and his
overall is their mean. The other two are hidden and do not grow. In rugby league they
start at 10 to 25; open decision O7 asks whether that is too low here.

| Group | Positions | Shown stats |
|---|---|---|
| Guards | Point guard, shooting guard | Handling, Shooting, Speed, Hoops IQ |
| Forwards | Small forward, power forward | Shooting, Strength, Speed, Hoops IQ |
| Centre | Centre | Strength, Stamina, Speed, Hoops IQ |

The hidden stats do real work. A centre's Shooting is low, so he does not take threes.
A guard's Strength is low, so he loses in the post and on the glass. Two of them cut
the wrong way at 10 to 25: guards and forwards hide Stamina, so the shooters would tire
first, and forwards hide Handling, which feeds Drive and Passing (O7).

## 4. The possession

Everything that changes the score or the ball is a thing that happens on the court.

```
tip-off / inbound
  → bring it up (walk it up, or push in transition)
  → half-court set (the offence's shape, or a called set play)
  → action loop: dribble · pass · drive · post up · screen · cut · shoot
  → shot: release → flight → make | miss | blocked | fouled
       miss → rebound contest → defence (outlet, go the other way)
                              → offence (shot clock to 7 s, go again)
  → or turnover: steal · bad pass · ball-handling error · shot-clock violation · charge
  → or foul: free throws, or the ball from the side
made basket → the other side inbounds from the baseline
```

- **The ball always has a state**: held, dribbled (held, with a bounce), passed, shot,
  or loose. A shot is a planned flight to the rim; whether it goes in is rolled at the
  release and shown at the rim.
- **Bodies stay 2D.** A jump is a pose and a lift on the sprite, not a third axis in the
  physics. Blocks, rebounds and dunks are decided by contests, then drawn.
- **Each attacker has a job every tick**: handle the ball, space to a spot, cut, set a
  screen, or post up. Each defender has a man or a zone, and a help rule.

## 5. Contests

Every contest uses BAK-208's recipe unchanged:

```
baseline(situation) → ± attributes → ± traits (announced when they fire) → one roll
```

Baselines below are for two 60-rated players of equal height with fresh legs.

### 5.1 The shot

| Where | Open make |
|---|---|
| At the rim (inside 1.5 m) | 62% |
| Short (1.5 to 4 m) | 44% |
| Mid-range (4 m to the line) | 40% |
| Three | 35% |
| Corner three | 37% |
| Heave (beyond 9 m, or at the buzzer) | 12% |

**As built (M3).** Most shots are contested, so the open rates had to sit above the table for
the makes to reach the [§12](#12-balance-targets) bands: 76, 53, 48, 43, 45 and 12%. The
[tuning reference](basketball-tuning.md) has each step.

- **Shooter.** ±0.5 points for each point of Shooting (Finish at the rim) from 60.
- **Contest.** Nearest defender within 2 m: −8. Within 1 m and set: −16. Height
  difference applies on top.
- **How it was taken.** Catch and shoot off a pass: +3. Off the dribble: −3. Late in the
  shot clock (under 2 s): −5.
- **Legs.** Tired legs take points off, threes first ([§9](#9-fatigue)).
- **At the rim** the roll also has: blocked (Interior defence and height), fouled, and
  made while fouled ("and one").

### 5.2 The drive

Ball-handler against his defender, Drive against Perimeter defence.

| Outcome | Baseline | What follows |
|---|---|---|
| Blow-by | 22% | Lane open; a helper must leave his man |
| Contained | 53% | Dribble stalls, clock runs |
| Pull-up | 10% | Mid-range shot off the dribble |
| Stripped | 6% | Steal, likely fast break |
| Foul on the defender | 7% | Blocking foul |
| Charge | 2% | Offensive foul, turnover |

A defender who is closing out late, or has just been screened, gives up far more
blow-bys. The helper's choice (leave the corner shooter or not) is a Hoops IQ roll.

### 5.3 The pass

| Pass | Completed |
|---|---|
| Short (under 5 m) | 97% |
| Medium (5 to 10 m) | 93% |
| Long (over 10 m) | 85% |

A defender in the lane takes 8 points off, pressure on the passer 5, and each point of
Passing from 60 adds or takes 0.2. A pass that fails is deflected to a loose ball (50%),
intercepted (35%) or thrown away (15%). A basket within two seconds of the catch and no
more than one dribble credits an assist.

**The alley-oop (added).** With a man cutting to the rim, or a runner on a break, and nobody waiting
there, the passer may throw it up at the hoop instead. Tall men and good finishers are thrown it most.
It goes over the defence but is harder to complete (−8), and the man who catches it is already on his
way up: he shoots on that tick, +8, and it can still be fouled or blocked. Target: 1 to 2 made a match.

### 5.4 The screen

A screener sets; the ball-handler's defender does one of four things, chosen by the
defence's plan and his Hoops IQ:

| Choice | Man, baseline | Gives up |
|---|---|---|
| Fights over | 50% | A step to the driver |
| Goes under | 20% | The open jump shot |
| Switches | 20% | A mismatch: a big on a guard, a guard on a big |
| Help comes early (hedge) | 10% | The pass to the screener rolling to the rim |

Going under a good shooter (Shooting 65 or more) is the mistake. A defender's Hoops IQ
moves up to 15 points from that choice to fighting over. A Zone does not chase over
screens: it holds its shape and gives up the shot from the top, so it makes no choice
here. A Press fights over 40%, hedges 40%, switches 10% and goes under 10%.

**Built, for Man.** A big man comes up to screen for the handler, once a set at most, and then rolls to
the rim. A switch lasts until the ball changes hands. The Zone and Press answers above are built with
the presets (§6.2): the `cover.zone` and `cover.press` columns of the tuning reference.

### 5.5 The post-up

Post against Interior defence.

| Outcome | Baseline |
|---|---|
| Shoots from short range, 6 points better than [§5.1](#51-the-shot) | 45% |
| Draws a second defender and passes out to the open man | 25% |
| Gives it back out; the possession resets | 10% |
| Is fouled | 12% |
| Loses the ball | 8% |

**Built.** Anyone with the ball between the rim and 5.5 m may post up, keener the better he matches up:
a guard left on a big man by a switch is posted. A better post man shoots more, and loses it less.

### 5.6 The rebound

A miss lands where the shot says it should: long shots miss long. Every player near the
landing gets a weight from Rebounding, distance, and whether he has inside position (a
defender between his man and the hoop has boxed out). One roll picks the winner. At
60 v 60 the offence wins 26%. Every position gets its share (the bands are in
[§12](#12-balance-targets)): the winner is a lean toward the best claim, not the best claim itself.

### 5.7 Steals, blocks and loose balls

- **Reach on the ball.** Wins it 6%, misses 79%, fouls 15%. Defenders reach rarely;
  Hoops IQ picks the moment.
- **Jump a passing lane.** Wins it 18%; otherwise his man is open.
- **Rim protection.** At the rim the man within 2 m who leaves the shooter the least chance contests the
  shot: the best rim protector, unless somebody else is all over him. Inside short range each point of his Interior defence from 60 takes 0.4 off the make.
- **Block.** A contested shot that is not fouled is blocked 12% of the time at the rim, 6% from short
  range and 1% beyond, moved by his Interior defence and height against the shooter's skill. The ball
  goes loose where it is knocked; the defence recovers 60%. It never reached the rim, so the shot
  clock runs on. The recovery counts as a rebound.
- **Loose ball.** Whoever can reach it first takes it. Within 0.2 s of each other it is
  one roll, weighted by Speed.

### 5.8 Fouls and free throws

Fouls come out of the contests above. They are not a separate dice roll over the top.

| Where | Foul |
|---|---|
| A contested shot at the rim | 18%; the shot still goes in a quarter of the time ("and one") |
| A contested jump shot | 2% |
| A drive | 7% on the defender, 2% a charge ([§5.2](#52-the-drive)) |
| A reach | 15% ([§5.7](#57-steals-blocks-and-loose-balls)) |
| A post-up | 12% ([§5.5](#55-the-post-up)) |
| A contested rebound | 5% |

**As built (M3).** The shot's foul is part of the shot's one roll, called at the release:
the clocks stop, the ball flies on, and the shot counts if it drops. A rebound's foul is
by the side that lost it, on the man who won it, and is called as he takes it. The penalty
starts with the 4th defensive foul itself. A charge goes on the man but not on his side's
count. A player shoots his own free throws; the defence has three men along the key, the
offence two, and the rest stand beyond the arc.

An offensive foul is a turnover and never free throws. These rates are sized to reach
the foul band in [§12](#12-balance-targets) at about thirty drives, twelve reaches and
eight post-ups a match, both sides together. That count was an estimate. Measured in M3 there are about fifty drives and three
reaches, and no post-ups yet, and the rates as written give 10.4 fouls and 9.1 free throws a match.

A free throw goes in at `50% + 0.4 × Shooting` (74% at 60). In the last minute of a game
within one score, Hoops IQ adjusts it (0.2 points for each point from 60).

### 5.9 The fast break

A steal or a long rebound with numbers (two on one, three on two) gives a rim attempt
with the contest reduced or gone. Who gets back is decided by the defence's plan and the
legs of the nearest two.

### 5.10 Playing the clock

Both sides know the time and the score. This is the default play until a coach's call
([§8](#8-coach-calls)) says otherwise.

- **Last shot.** With one possession left in a quarter the offence holds the ball and plays with five
  seconds to go. At the end of the match a side three or more behind does not wait.
- **A lead.** Ahead in the last 45 seconds, it runs the shot clock down before it plays. Once the shot
  clock outlasts the match it does not shoot.
- **Behind.** It brings the ball up faster and takes the first good shot; three or more behind in the
  last 30 seconds, it hunts a three.
- **Foul to stop the clock.** Up to eight behind, with too little time to get the ball back by
  waiting, the man on the ball fouls. He does not if it would be his last.

**Overtime (built).** Level after four quarters, they play 1:00 periods until one ends with a side ahead.
The side that opened Q1 opens the first. Team fouls carry over from the second half.

## 6. Tactics

### 6.1 Offence

| Preset | What changes | Costs |
|---|---|---|
| **Inside** | Post-ups and drives; more shots at the rim; more fouls drawn | Slow; needs size and strength |
| **Balanced** | The reference | |
| **Perimeter** | Drive and pass out; more threes | Lives and dies by shooting |
| **Run and gun** | Pushes after every rebound; shoots early in the clock | Legs; more turnovers |
| **Motion** | More passes, cuts and screens before a shot; better looks | Uses the clock; needs Handling and Hoops IQ |

Each preset is a set of named knobs: seconds before the first look, the weight on rim,
mid-range and three, passes wanted before a shot, how many crash the offensive glass,
and how hard to push in transition.

### 6.2 Defence

| Preset | What changes | Costs |
|---|---|---|
| **Man** | Each defender has a man; no weak spot on the floor | Beaten by movement: screens and cuts |
| **Zone** | Packs the key; fewer shots at the rim; saves legs | Gives up threes and offensive rebounds |
| **Press** | Picks up full court; more steals; faster game | Legs; easy baskets when it is beaten |

**Counters (starting matrix).** A plus means the offence gains.

| | Man | Zone | Press |
|---|---|---|---|
| Inside | 0 | − | 0 |
| Perimeter | 0 | + | 0 |
| Run and gun | 0 | + | + |
| Motion | + | + | − |

The acceptance test is the one already used for rugby league's counters: a counter is
worth a 4 to 6 point swing in win share against the same match without it, and no plan
averages above 53% across a round-robin of all fifteen.

**Fit.** A squad built for a plan gets more from it, as now: shooters for Perimeter,
size for Inside, handlers and legs for Run and gun and Press.

**As built (M4).** A plan is a column of knobs (`offence.*` and `cover.*` in the
[tuning reference](basketball-tuning.md)), read by the contests that already exist; Balanced and Man
are the neutral columns, so a match without plans plays exactly as before. In a Zone the four men off
the ball drift from their own man towards five places round the key (`zoneSpots`). A Press picks up
the ball the length of the floor and sends a second man at it. A side's plan is set on its team sheet
and in a lab address: `home=red.inside.zone`.

**What makes the counters (24 December 2026, [#91](https://github.com/ch-leon/big-coach-basketball/issues/91)).**

- **Zone** keeps sides off the rim (34% of their shots against 37% for Man) and smothers what they get
  there. It gives up the early shot, before it has set, and loses the odd cutter. Motion finds the gaps in it.
- **Press** wears its own men out: running on defence costs them twice the legs. It gives up the early shot and jumps
  the cutter. It is run past less often than it was (12% of trips, not 27%), so fast breaks make 15 to
  18% of the points against it, inside the [§12](#12-balance-targets) band. They were 19 to 21%.

Share of games won by the side with the attack, 60 v 60, 2,500 matches a cell with the luck of the shots
taken out ([how](basketball-tuning.md#shot-luck-out)), ±0.8. The away side defends with the column's
plan, and the other end of the floor is Balanced against Man. Measured again with the changes of
[#92](https://github.com/ch-leon/big-coach-basketball/issues/92), which let a good shooter have the ball more
(Run and gun against Man and Press are from 7,500 matches, ±0.45):

| | Man | Zone | Press | Average |
|---|---|---|---|---|
| Inside | 50.5% | 45.1% | 49.4% | 48.3% |
| Balanced | 50.4% | 51.7% | 47.2% | 49.8% |
| Perimeter | 49.3% | 55.2% | 48.0% | 50.8% |
| Run and gun | 49.7% | 54.3% | 52.7% | 52.2% |
| Motion | 51.9% | 57.2% | 47.3% | 52.1% |
| Average | 50.4% | 52.7% | 48.9% | |

| Counter | Wanted | Swing against the same plan v Man, ±1.1 |
|---|---|---|
| Inside v Zone | − | -5.4 |
| Perimeter v Zone | + | +5.9 |
| Run and gun v Zone | + | +4.6 |
| Run and gun v Press | + | +3.0 (±0.6) |
| Motion v Zone | + | +5.3 |
| Motion v Press | − | -4.6 |
| Motion v Man, against Balanced v Man | + | +1.5 |

**The acceptance test is met but for two counters.** Five of the seven are worth 4 to 6 points and no plan
averages above 53%. Run and gun against a Press is worth about 3 since #92, a point short; it has room under the cap to be
put back. Motion against Man is worth about 2. It cannot reach 4
under the cap: 54% there, at least 4 more against a Zone and at most 6 fewer against a Press average
53.3%. The cap wins.

**Fit, measured.** A lab squad built for a plan (`red.forgun`) trades 20 points of what the plan does not need
for 20 of what it does, so it is no better a squad. Two rules carry the fit that the contests did not
already give: quick men get away early when a side runs (`run`), and strong men make a packed key harder
to score in (`size`). Against Balanced and Man, 2,000 matches a row, shot luck out, ±1.3 on each gain (`fit.json`; played
just before the last small change to the Zone, 1 point of make % on `inside` and 2 on `flat`):

| Built for | Trades | Gain from its plan over Balanced and Man | An ordinary squad's gain |
|---|---|---|---|
| Inside | Shooting for Strength | +1.5 | -0.8 |
| Perimeter | Strength for Shooting | +2.8 | +0.5 |
| Run and gun | Strength and Hoops IQ for Speed and Handling | +3.0 | +0.3 |
| Motion | Strength and Shooting for Handling and Hoops IQ | +4.6 | +1.1 |
| Zone | Speed for Strength | +1.2 | -2.1 |
| Press | Strength and Shooting for Speed and Stamina | +4.4 | +1.2 |

So the right plan is worth about 2 to 3.5 points more to a squad built for it than to an ordinary one. Each row
alone is only one to two standard errors from nothing (±1.8); that all six agree is the evidence. (Measured for #91, before #92.)

### 6.3 Rotation

Three presets, as now, renamed from off, standard and heavy: **Tight** (starters play
most of the match), **Standard**, **Deep**. The rotation also subs on its own for:

- **Legs.** Off below 45%, back on above 75%.
- **Foul trouble.** Two fouls in the first half sits a player until the break. One
  short of fouling out sits him until the last quarter.
- **A blowout.** The bench finishes it.

The coach can change the plan and the five at each quarter break, at half-time and in a
timeout.

**As built (M3).** A preset is how long a starter plays before a planned rest and the least he
rests: 4:00 and 0:30 for Tight, 2:10 and 0:55 for Standard, 1:20 and 1:10 for Deep. That is for up to about 42 Stamina. A fitter man stays on longer: 2:33 at 60 on Standard, 2:59 at 80 ([#92](https://github.com/ch-leon/big-coach-basketball/issues/92)). A side makes at
most two planned changes on one whistle. A blowout is 13 or more with a minute left, and both benches
finish it; in any closer last minute the starters come back. One foul short of out, a player plays it
safe: he fouls a shot, a drive or on a reach 40% less often. The man coming off runs to the scorer's table, the new man takes his
place there, and play waits for him. No change uses a dice roll. If a side ever has fewer than
five men who have not fouled out, a man who has plays on.

**A minutes plan, as built** ([#94](https://github.com/ch-leon/big-coach-basketball/issues/94)). A sheet may carry `minutes`,
seconds for each of its ten men: a starter and the man behind him share the match between them. It takes the place of
the preset. At a whistle a place changes hands when the bench man is far enough behind his share so far, or ahead; the
starter begins the match and is due to finish it, but a bench man still owed minutes gets them, even in a close last minute. Tired legs, foul trouble, fouling out, an injury and a blowout still come first. A rotation the
coach names at a break ends the plan. With no minutes set every seed plays as it did. The plan covers the
four quarters: overtime belongs to the starters, and nobody goes in for the plan then.

Measured over 400 even matches (`balance/minutes.json`), a man who does not foul out or get hurt averages within 29 seconds of
his minutes when the starter is asked for 2:00 to 7:00. Past that the rules above decide: a man asked for all 8:00
plays about 6:50, because his legs, his fouls and settled games take him off, and a starter asked for 0:30 plays about 1:55,
because he starts, he is due to finish, and the man behind him tires.

## 7. Set plays

Bought and taken as now: up to three into a match, from the attack coach.

| Family | Examples |
|---|---|
| Pick and roll | High screen and roll; screen and pop for the shooting big |
| Isolation | Clear a side for one player |
| Post-up | Entry pass to the block; pass out against a double |
| Off the ball | A shooter runs off two screens to the corner |

A play starts from one of four places: a half-court set, out of a timeout, a sideline
inbound, a baseline inbound. Each is a short script of named steps with roles. It is
shown on court, and it visibly works or breaks down.

**Built** ([#123](https://github.com/ch-leon/big-coach-basketball/issues/123)): six plays, run from a half-court set, and from a
sideline inbound once the ball has come up. They were tried in the lab first, and from 25 December 2026 clubs run them.

- **Your club** takes up to three into a match, picked on Matchday ▸ Game plan. It knows all six. A club that has not picked
  takes Up High, Feed the Big Fella and Special Delivery.
- **Each rival** has two or three of its own, the same all season, to go with how it plays (`words/styles.ts`).
- **From a timeout** the coach may pick one for his side's next trip that comes to a set. A coach the match plays for picks
  the one in his book that suits the five he has out there best.
- **Still to come:** plays bought from the attack coach
  ([#116](https://github.com/ch-leon/big-coach-basketball/issues/116)), and a baseline inbound under the hoop you attack, which the match does not have.

| Play | Family | What happens | It breaks down when |
|---|---|---|---|
| **Up High** | Pick and roll | A big man screens up top and rolls. The handler drives, shoots if his man goes under, or finds the roller if two come at him | The drive is cut off |
| **Pop Shop** | Pick and roll | The big man who can shoot screens, then steps out for a three | His man stays with him |
| **Elbow Room** | Isolation | Four men clear out and the best driver goes at his man | He is cut off |
| **Feed the Big Fella** | Post-up | Into the wing, then to the big man with his defender sealed behind him. Doubled, he passes out | He cannot seal, or gives it back |
| **Traffic Jam** | Off the ball | The best shooter runs off two screens to the far corner | His man gets through both |
| **Special Delivery** | Off the ball | A back screen, and a lob thrown up at the rim | His man is not caught on the screen |

- **Who.** The play picks its own man: the best at what it asks for among the places it may go to.
- **Does it suit you.** A play works more often for a side that has the man for it, and less for one built for something else: the best
  at what it asks for, against how good the five are on average (`play.suit`). Up High goes by the point guard's drive. The Game plan
  says so on each play: *Suits your five*, *Will do* or *Not your five*.
- **How often.** A side with three plays calls one on 35% of the trips that come to a set (65% off a sideline inbound), a third
  as often for each play. None is started late in the clock, or by a side holding the ball or chasing the game.
- **The defence learns.** Each time it has seen a play that match, the play works a little less.
- **On court.** The play's name goes up over the man it is for, and the men's routes are chalked on the floor, gold once it has
  made its chance. The commentary says when it worked and when it did not.
- **When it breaks down** the five play on with what is left on the shot clock.

**Balance.** Share of games won by the side with the play in its book, 60 v 60, 1,200 matches a row, shot luck
out, ±1.1 a row, so ±1.6 on a difference (`src/match/hoops/balance/plays.json`, 25 December 2026, no home crowd on either side).

| Squad | Play | Wins | Against the same squad with none |
|---|---|---|---|
| Ordinary (51.4% with none) | Up High | 51.2% | -0.2 |
| | Pop Shop | 51.4% | 0.0 |
| | Elbow Room | 51.5% | 0.0 |
| | Feed the Big Fella | 52.0% | +0.6 |
| | Traffic Jam | 52.2% | +0.8 |
| | Special Delivery | 51.2% | -0.2 |
| | Up High, Feed the Big Fella and Special Delivery | 56.2% | +4.7 |
| | The same three, on both sides | 50.4% | -1.1 |
| Quick handlers (47.6% with none) | Elbow Room | 50.2% | +2.6 |
| | Feed the Big Fella | 46.6% | -1.0 |
| Shooters (51.8% with none) | Traffic Jam | 53.9% | +2.1 |
| | Feed the Big Fella | 52.0% | +0.2 |
| Strong men (50.0% with none) | Feed the Big Fella | 55.0% | +5.0 |
| | Traffic Jam | 48.7% | -1.3 |

- **One play is a small thing** for an ordinary squad: none of the six rows is clear of luck. A side with only one runs it about 3 times a match.
- **It pays to pick for your squad.** The play that suits a squad beat the one that does not by 2 to 6 points in all three pairs. Only the
  strong men's pair and the quick handlers' are clear of luck on their own; that a wrong play costs you anything is not.
- **Each play makes a good shot.** Points a trip, 500 matches a play: 1.12 to 1.24 when it is run, about 1.05 on that side's other trips.
- **Three plays** together are worth 4.7 points against a side with none. An earlier run, before the last change to the numbers, gave 2.4. Every club has a book, so this is not an edge over the league.
- **Alley-oops** are 2.25 a match when both sides run Special Delivery, over the band of 1 to 2 in [§12](#12-balance-targets).
  Over the whole league, where only some clubs run it, they are 1.84.

## 8. Coach calls

The **timeout** is the main call. It stops the clock, lets the coach change the plan
and the five, and lets him call a set play for the next possession. This spec assumes it
also gives every player on court a little of his legs back; that is open decision O6. It also ends the other side's run ([§10](#10-how-it-is-shown)).

Live calls. Each can be made twice a half, and one is active at a time:

| Call | Effect |
|---|---|
| Go inside | Next possession looks for a rim or post shot |
| Let it fly | Next possession hunts a three |
| Push the pace | Next three possessions run |
| Press now | Next two defensive possessions press |
| Double him | Two defenders on a chosen opponent for three possessions |
| Clear out | Isolation for a chosen player |
| Hold for the last shot | End of a quarter: shoot with the clock nearly gone |
| Foul to stop the clock | Trailing late: foul their worst free-throw shooter |

The rival coach uses the same calls with the same limits.

**As built, in the match** ([#97](https://github.com/ch-leon/big-coach-basketball/issues/97), `calls.ts`, `phases/timeout.ts`):

- A sheet's `calls` says what its coach may do each half: timeouts, live calls altogether, and of any one kind. A sheet
  without it makes none, and a match in which nobody calls is the match it always was.
- A call is an input on a tick, kept in a list. The same seed, sheets and calls play the same match.
- **A timeout** is asked for and comes as soon as play allows: for the side with the ball while it is in hand and nothing is
  on, for either side on a dead ball. Both clocks stop for 7 seconds of watching. The ten on the floor get 3 legs back,
  the other side's run is over, and a new plan and five take effect. The ball goes in from the side; in the last 24
  seconds it comes up the floor. Two a half, and one more in each overtime. The five play in the
  places they were picked for, so men already out there can change places. They stay for the rest of the quarter: tired legs, a man hurt, foul trouble and a blowout still come first.
- **A live call** is for the trip going on if there is still something to change in it, else for the next one. *Go inside*, *Let it fly*, *Clear out*
  and *Hold* last one trip, *Push the pace* and *Double him* three, *Press now* two, and *Foul* one of theirs. The next waits until it is done.
  A call ends early when the man it is about goes off. *Hold* and *Foul* cannot be made at a quarter break, and do not carry into the next quarter.
- *Double him* sends the nearest other defender at the man while he holds the ball, so somebody is open.
- *Clear out* gets the ball to the man, stands the others wide and leaves the help at home. While *Go inside*, *Let it fly* or *Clear out* is on, his side starts no set play; one he has asked for waits for the next trip.
- *Foul* goes for whoever has the ball, or for their worst shooter from the line once a foul sends him there.
- **The rival coach** (`calls.auto`) goes by rules, with no dice, each time the ball changes hands: a timeout after 8 points without reply,
  or behind by 3 or less with his ball late on; a foul, a hold or a chase when the clock says so; a second man on whoever has 9 in the half.

What a call is worth to an even side that makes it at every chance, far more than the limits allow
(`balance/calls.json`, 1,200 matches each, ± 1.1): *Push the pace* 53.8% of matches won, *Let it fly* 52.6, *Double him* 51.5,
*Go inside* 51.1, *Press now* 50.9, *Foul* 50.7, *Clear out* 49.5, *Hold* 48.8. So none wins matches by itself; the right moment is what counts.

With both coaches calling, 4,000 even matches keep every band of [§12](#12-balance-targets): 47.3% end within 5 points, 6.9% go to overtime. The rival's
coach fouls only in the last 20 seconds; from a minute out it stretched the scores, and 42.5% ended close.

**As built, for the coach** (`view/callSheet.ts`):

- One button is always beside the court, and says how many calls are left, or which is on. It opens a card with
  the timeout and the eight calls, what each does and, when it cannot be made, why. The match waits while the card is open.
- *Double him* and *Clear out* then ask which man. *Timeout* shows the plan and a list for each position, with every man's legs and fouls.
- The scoreboard has a mark by a side's name for each timeout it has left.
- **Highlights** stop at each quarter break, and once a half when the other side has scored 8 without reply. The button is there between stops
  too. After a call the rest of the match is a new one, so the reel is cut again from there, the call's own trips first.
- In the lab you coach the home side. A Flag code and the address carry its calls, so they open on the same match.
- **In the club** the Coach's Office sets what both coaches get each half (`OFFICE_CALLS`): 2 calls and 1 timeout without one, then 4, 6 and 8 calls
  and 2 timeouts at levels 1 to 3. The rival's coach always calls for himself. Yours never does, so a match skipped or never watched has only the calls you made.
- The resume record keeps the calls. A club match opens in Highlights ([#100](https://github.com/ch-leon/big-coach-basketball/issues/100)), and Result only takes two taps there, since the match counts.

## 9. Fatigue

The two tanks carry over: **legs** for the match and **gas** for sprints.

- **Drains:** running, guarding the ball, pressing, posting up, crashing the glass.
- **Comes back:** on the bench, a little at each quarter break and (O6) each timeout,
  more at half-time.
- **Tired means:** slower, fewer points on every shot with threes hit hardest, weaker
  defence, more reaching fouls.

The week's fatigue from the club game feeds the starting legs exactly as it does now.

**As built (M3).** Nothing is lost above 85 legs. Below that every effect grows in a straight line to
its full size at none: 20% of top speed, 7 points at the rim, 12 on any other two, 18 on a three, 20
points of Perimeter defence, two fifths of what a contest takes off a shot, and more reaches with more
of them fouls. Low gas slows a man for the moment only. Each point of Stamina under 60 costs 1% more
legs. A quarter break gives back 4, half-time 10. Running costs a Press twice the legs on defence and a
Zone 0.85 (M4). Posting up and timeouts are still to join. The scoreboard has a bar for each man on the floor: green, yellow once the rotation
would keep him resting, orange once it wants him off.

## 10. How it is shown

- **View.** Isometric, on the rugby match's own 2:1 grid: home attacks down-right, away
  up-left. Everything on court goes through one projection.
- **Camera** on the half of the court in play; it travels with the ball in transition.
- **Ball-handler ring**, as now. It turns in the last three seconds of the shot clock.
- **The shot** draws its arc. The result is called at the rim: through the net, off the
  rim, off the backboard.
- **Pop-ups** for the notable outcomes: THREE!, AND ONE!, BLOCK!, STEAL!, DUNK!, with
  the trait's name under it when a trait fired.
- **Big moments** use the three impact tiers the match already has. Slow motion and
  the close-up: a shot at the buzzer, a go-ahead basket in the last minute. A short
  freeze and shake: a dunk, a block, a steal. The pop-up alone: everything else.
- **Runs.** An 8–0 run gets a banner. Offering the trailing coach a timeout comes with
  timeouts (M5).
- **Banners.** A run, a man one foul from fouling out, a man's tenth, twentieth or
  thirtieth point, and a one-score game in the last 30 seconds. One at a time, in a
  corner of the court ([basketball-art.md](basketball-art.md#banners-bannersts)).
- **Scoreboard:** score, quarter, game clock, shot clock, team fouls, timeouts left.
- **Foul trouble and legs** show on the bench strip, where substitutions are made.

- **How much of it.** Full match, Highlights (about 90 seconds of its best moments) or
  Result only: the same match whichever is chosen. How the moments are picked is in
  [basketball-art.md](basketball-art.md#highlights).

The lab's art (players, ball, court, hoops, crowd and their animations), brought forward
from M9, is described in [basketball-art.md](basketball-art.md), and so is its sound.

### The scout report

Before the tip the lab shows a card about the other side, from the two team sheets alone
(`insight/scout.ts`, `view/scoutCard.ts`; [#40](https://github.com/ch-leon/big-coach-basketball/issues/40)).
The home side is the coach's. *Tip off* or *Skip* puts it away. It says only what played
matches bear out. `insight/scoutCheck.ts` measures that; run it again when the match's
numbers change.

Measured on 8,400 matches on each of two engines, both newer than `main`: three runs of 2,800,
seeds 80001, 200001 and 300001 on, between even sides whose men's stats lie within 15 of the
rating. *Believable* is `claude/hoops-believable` at `f8c0c104`. *Combined* is a local trial
merge that is not a branch here: that work with the choices and reasons work, plus alley-oops,
overtime and screens. ± is one standard error. A claim stays only if it is at least four of them
from nothing on both.

| It says | Compared with | Believable | Combined |
| --- | --- | --- | --- |
| Who scores most: the point guard | Points over his other four's average | 3.98 ± 0.03 | 2.06 ± 0.03 |
| Who else to stay close to: best Shooting of the other guards and forwards | Points over the other two | 0.55 ± 0.03 | 0.49 ± 0.03 |
| The biggest height gap between opposite numbers, from 6 cm | Points over his man | 0.22 ± 0.05 | 0.25 ± 0.05 |
| … | Rebounds over his man | 0.11 ± 0.02 | 0.11 ± 0.02 |
| Ahead in Speed by 6 or more | Drives past their man, % | 1.36 ± 0.24 | 1.29 ± 0.28 |
| Ahead in Strength inside by 6 or more | Rebounds by the front three | 0.30 ± 0.06 | 0.25 ± 0.06 |

- **All but the first are small**, and the card's words say so. The point guard is top of his
  five, or level, in 58% of matches on Believable and 41% on Combined.
- **The lab's own sides** differ by only 5 a stat. There (2,800 matches, seeds 200001 on) the
  second man scored 0.14 ± 0.05 and 0.18 ± 0.05 more than the others, and the taller man 0.20 and
  0.35 ± 0.09 more than his. A side is hardly ever 6 ahead in an area, so the card mostly says
  there is little in it.
- **Dropped.** Ahead in Shooting: 0.55 ± 0.31 and 0.71 ± 0.33 more jump shots made, %. Ahead in
  Handling: 0.14 ± 0.05 and 0.13 ± 0.04 turnovers saved, one in seven matches, and less than
  nothing in one run on each. A man who shoots 30 better than the point guard as top scorer: at
  stats within 25 (1,400 matches) he scored 1.71 ± 0.19 and 0.17 ± 0.18 fewer. Different words
  for tall guards and tall big men: forwards did not show it. Hoops IQ, and the deeper bench.
- **Uneven sides** (70 against 50) show every area plainly, Shooting and Handling too, but there
  one side is better at everything.
- Run the check again when the match's numbers change, and drop what they no longer bear out.

**The readability risk.** Ten bodies share half a court on a phone. Slice M1 exists to
answer this before anything else is built. If it does not read, the fallbacks are a
court drawn larger than scale, and wider spacing in the offence's shapes.

## 11. Traits

Levels I, II and III keep their ×1.0, ×1.6 and ×2.2. A trait adds its points only in its
situation and always shows its name.

| Trait | Fires when |
|---|---|
| **Marksman** | An open catch-and-shoot three |
| **Dancing Feet** | One on one off the dribble: more blow-bys (kept) |
| **Wrecking Ball** | Finishing at the rim through a contest (kept) |
| **Playmaker** | The pass that finds the open man; fewer bad passes (kept) |
| **Low Block Bully** | Post-ups |
| **Board Hog** | Any rebound |
| **Big Moment** | Shots in the last minute of a game within two scores |
| **Spark Plug** | The first minutes after coming off the bench |
| **Jets** | Transition, both ways; a bigger sprint tank (kept) |
| **Brick Wall** | Contests at the rim; more blocks (kept) |
| **Shadow** | On the ball: fewer blow-bys |
| **Last Line** | Getting back on a fast break (kept) |
| **Pickpocket** | Reaching on the ball (kept) |
| **Poacher** | Jumping passing lanes (kept) |
| **Hothead** | Fouls more; plays harder when behind (kept) |
| **Razzle Dazzle** | After two makes in a row, takes harder shots: hits more, or misses badly (kept) |
| **Gambler** | Goes for steals and blocks; gets beaten when he misses (kept) |

Eleven keep the name and id they have in rugby league, with a basketball meaning. Six
are new. Each starts at 10 points on its own contest at level I; M6 sets each one and
records it in the tuning reference.

Five more do not act in a match and carry over unchanged: Workhorse, Young Gun, Veteran,
Club Legend, Injury Prone.

## 12. Balance targets

For 60 v 60, Balanced against Man, a full match of four 2:00 quarters. Starting bands.
The rates come from the real game. The counts, and the two bands about how close a match
is, are scaled to 29 possessions a side: fewer possessions mean smaller margins and more
ties. They move with O1.

| Measure | Band |
|---|---|
| Possessions, each side | 26–32 |
| Points, each side | 26–36 |
| Shots at the rim / short and mid-range / three, share of attempts | 30–40% / 20–30% / 30–40% |
| Field goals made | 43–49% |
| Threes made | 32–38% |
| Free throws made | 68–78% |
| Free throws attempted, both sides | 7–12 |
| Turnovers, share of possessions | 12–16% |
| Offensive rebounds, share of misses | 22–30% |
| Made shots that were assisted | 50–65% |
| Steals / blocks, both sides | 4–7 / 2–4 |
| Alley-oops made, both sides | 1–2 |
| Share of a side's rebounds, PG / SG / SF / PF / C | 5–12 / 6–14 / 13–22 / 20–30 / 30–45% |
| Fouls, both sides | 9–14 |
| A player fouls out | Fewer than 0.15 a match |
| Points from fast breaks | 10–18% |
| Final margin of 5 or fewer, even sides | 45–55% of matches |
| Overtime, even sides | 4–7% of matches |
| Stronger side wins at a 20-point rating gap, of games not level | 70–75% |
| Starters' share of the minutes, Tight / Standard / Deep | 76–82% / 70–76% / 55–62% |
| Starters' legs at full time, Tight / Standard / Deep | 63–73% / 70–80% / 82–92% |
| A side that starts on 30 legs, against its equal on 100 | Field goals 3–6 points lower; loses by 2–5 on average |

M3 added the last three rows: there was no fatigue band before it. They were drawn around what it
measured, so they guard against a later change; whether the size is right is for Leon to say in the lab.

The balance harness measures these. Its sweep, statistics and run loop are reused; the
scenarios, measures, report and bands are new, in their own module.

## 13. Contract with the club shell

What the headless runner takes and returns. Stage 1 must produce it; Stage 2 wires it in.

- **Team sheet:** club id, name, two colours; five starters and up to five on the
  bench, each with name, position, the six stats, height, traits, injury risk and
  starting legs; rotation; offence and defence presets; up to three set plays; captain.
- **Options:** seed, injury rate, length (periods and minutes), the coach's calls and
  plan changes, the rival coach, the difficulty edge. No weather: the game is indoors.
- **Result:**
  - both scores, and the score by period;
  - the event log;
  - team totals: possessions; field goals, threes and free throws made and attempted;
    attempts and makes by zone (rim, short, mid-range, three); points from fast breaks;
    offensive and defensive rebounds, assists, steals, blocks, turnovers, fouls;
  - a **box score**, one line a player: minutes, points, shots, rebounds, assists,
    steals, blocks, turnovers, fouls;
  - the momentum timeline, injuries, who played off the bench, calls made.
- **Events:** tip-off, period start and end, half-time, full time, overtime; made two,
  made three, dunk, miss, free throw made or missed, and one; block, steal, turnover;
  foul, foul-out; timeout, substitution; scoring run; set play; coach call; injury.
  Every shot carries its zone, where it was taken from (`at`) and whether it came on a fast break.
  The shot chart is drawn from them ([basketball-season-stats.md](basketball-season-stats.md) §5).
- **Player of the match:** the highest game score on the winning side, where game score
  is points + rebounds + assists + 2 × steals + 2 × blocks − turnovers. In a drawn match it
  is the highest on either side. Level on game score: more points, then fewer missed shots
  from the floor, then the order of the team sheets, home first. The lab's full-time card
  shows it; blocks count once the match has them.
- **Career tallies:** games, points, rebounds, assists, steals, blocks.
- **Experience:** from points, assists, rebounds and player of the match.
- **Deterministic:** a match is its seed, sheets, calls and plans.
- **Injuries, as built** ([#93](https://github.com/ch-leon/big-coach-basketball/issues/93)). A man's sheet may carry
  `injury`, his chance of being hurt if he plays the whole match; what he really runs is that times his share of it.
  It is settled before the tip from its own stream of rolls, so with no chance set every seed plays as it did, and one
  man's luck never moves another's. Hurt, he limps (`hurt.pace`) until his side or the other has the ball under control
  with nothing on. Then play stops, he is replaced, and he does not come back.
  The side with the ball puts it in from the side as after a foul, with at least the after-foul time on the shot clock. With nobody left to send on, he stays.
  The result names each man and the quarter. The club sets the chance from his injury risk (2.2% for a risk of 20,
  more if he is injury prone, times the difficulty's rate) and rolls the weeks he misses.
- **Changes of plan, as built.** A sheet may carry `breaks`, what it changes to at each break in turn, and `behind`, what
  it changes to instead at a break it reaches `by` points down or more. A change names an offence, a defence, a
  rotation or any of them; what it leaves out stays. A side that turns to a new `behind` plan is named on the
  `quarter-start` event, and the commentary says so. The changes are part of the sheet, so a replay is the same match.
- **The quick score model**, for rival fixtures nobody watches (`CHEAP` in `src/systems/fixtures.ts`): each side scores
  `21.5 + 0.19 × (its strength − the other's)` plus a whole number from 0 to 20. The side ahead before rounding wins a level
  score by 3. Fitted to the match with `npm run quick-fit`, 1,000 matches a gap, the two sides around strength 60:

  | Stronger by | Match: wins, margin | Quick score: wins, margin |
  |---|---|---|
  | 0 | 47%, -0.4 | 50%, 0.0 |
  | 10 | 67%, 3.2 | 65%, 3.1 |
  | 20 | 80%, 7.2 | 79%, 7.1 |
  | 30 | 91%, 10.9 | 90%, 11.0 |

  Both sides together score 63 in each, and a margin strays about 9 from its average in each. The match's own figures are good to
  ±1.5 wins in 100 and ±0.3 points.
  Each man's line comes from the score afterwards ([basketball-season-stats.md](basketball-season-stats.md) §2).

## 14. Code

```
src/match/
  core/     reused: the engine, bodies, ball flights, Flag codes, the knob registry
  hoops/    rules, court, roles, the possession, contests, tactics, plays, calls,
            fatigue, traits, sheets, the headless runner and recorder, knobs by name
  hoops/view/   the court, bodies, ball and shot arc, pop-ups, scoreboard feed
  hoops/lab/    /#hooplab: teams, seed, play, pause, step, scrub, Flag
```

**Made sport-neutral in this repository first.** Four PRs here, each changing no
behaviour, each needed before the slice named. All four merged on 17 December 2026;
the fork receives them by merge. `tests/qa/sportNeutral.test.ts` keeps the ten shared
files free of sport-specific imports; ARCHITECTURE §1.3 lists them.

| What | Today | Change | Before |
|---|---|---|---|
| The engine | Done ([#1595](https://github.com/ch-leon/nrl-sim/issues/1595)): `MatchSim`, `SimFactory`, `Runner`, `replayTo` and `replayRange` in `core/engine.ts` take the snapshot type as a parameter and read only its `events`. It defaults to the rugby league `Snapshot`, as a type only, so existing callers are unchanged. `replayRange` takes the snapshot copy as an argument; rugby league's is `copySnapshot` in `core/snapshot.ts` | Generic over its snapshot type | M1 |
| The lab's controller | Done ([#1596](https://github.com/ch-leon/nrl-sim/issues/1596)): `lab/runControl.ts` holds `RunControl` (play, pause, step, speed, seek, reseed, the Flag code) and the seed, teams and tick part of the hash, and imports only `core/`. It takes the snapshot type as a parameter, like the engine ([#1609](https://github.com/ch-leon/nrl-sim/issues/1609)). `LabController` in `lab/controller.ts` extends it with the league's options | Split the `Runner`, scrub and Flag handling from the league options | M1 |
| The knob registry | Done ([#1597](https://github.com/ch-leon/nrl-sim/issues/1597)): the registry (walk a path, override, restore, list) is `core/knobs.ts`; `league/tuning.ts` keeps the league's tables and builds `checkTuning`, `applyTuning` and `listKnobs` from it | Move the registry out; the league registers its tables with it | M1 |
| The balance harness | Done ([#1598](https://github.com/ch-leon/nrl-sim/issues/1598)): plan expansion and cell keys are in `balance/sweep.ts`, the mean, standard error and starred comparison in `stats.ts`, and the run loop (`--jobs`, `--resume`, shards) in `run.ts`, which takes the sport's plan check, measure, report and knob list; `scripts/balance.ts` passes rugby league's. The league's scenarios, measures and bands stay in `plan.ts`, `measure.ts` and `report.ts` | Separate plan expansion, the seed loop, the statistics and the report from the league's measures, sides and bands | M2 |

Three engineering notes for whoever builds M1:

1. `core/field.ts` is a rugby field with in-goals and reads a Labs setting, and
   `core/snapshot.ts` holds the rugby league snapshot's types. The court and the
   basketball snapshot get their own modules in `hoops/`; those two are left alone.
2. Build the sim as state plus phase modules, not as a chain of classes. Each contest in
   [§5](#5-contests) should be a function that can be tested with a seed and a situation.
3. Flag codes from `core/flag.ts` start `hoops1`. `core/ball.ts` has kick and grubber flights beside
   `passFlight`, which a pass or a shot can use; the extra ones are unused, not in the way.

**The same match on every device (23 December 2026).** Browsers may round `Math.sin`, `exp`, `pow`, `hypot`
and the like in their own way, and one bit is enough to turn a roll. The sim uses `hoops/exact.ts`
(and `Math.sqrt`, which is exact) instead, and `exact.test.ts` fails if a sim file calls one of the others.

Every knob is registered by name from the first slice, as the tuning reference requires,
and the fork starts its own tuning reference with M1.

## 15. Delivery

**Changed 24 December 2026.** M5 to M7 are now built in the order in the
[whole game plan](../plans/2026-12-basketball-whole-game.md#milestones), which puts what the club needs
first. The table still says what each slice contains.

Each slice is one or more PRs with lab sign-off. Apart from that change the order is fixed; the numbers are
negotiable. The four PRs in [§14](#14-code) come before the slices that need them.

| Slice | Builds | Done when |
|---|---|---|
| **M1** One possession | Court, ten bodies, placeholder art; pass, drive, shot, make or miss, rebound | In the lab on a phone, a coach can follow who has the ball, who shot and who got the rebound for ten possessions in a row |
| **M2** A whole game | Transition, shot clock, quarters, steals and turnovers, the scoreboard | A headless match finishes and is deterministic; possessions and points are measured against [§12](#12-balance-targets), and O1 is decided |
| **M3** Fouls and the bench | Fouls, free throws, team fouls, fouling out, substitutions, rotation, legs and gas | Foul, free-throw and fatigue bands hold; a tired five visibly plays worse |
| **M4** Tactics | Five offence and three defence presets, fit, the counter matrix | The counter acceptance test in [§6.2](#62-defence) passes |
| **M5** Plays and calls | Four play families, timeouts, the live calls, the rival coach using them | Each play can be seen to work or break down; a timeout ends a run |
| **M6** Traits | The seventeen match traits at three levels | Each trait is seen firing by name in the lab, and the harness shows it moving its own contest by its listed points at each level |
| **M7** The full contract | Overtime, injuries, plan changes at breaks, the recorder, the box score, the quick score model | `runMatch` returns everything in [§13](#13-contract-with-the-club-shell) |
| **M8** Balance | The standard plan and the report bands | The standard plan runs in CI and every band in [§12](#12-balance-targets) holds |
| **M9** Art and sound | Player poses (dribble, pass, jump shot, layup, dunk, block, rebound, screen, stance), the arena, hoop and ball; bounce, net, rim, buzzer | Leon watches a full match in the lab and signs it off |

M9's sign-off is the gate for Stage 2 of the [fork plan](../plans/2026-12-basketball-fork.md).

## 16. Decisions

Chosen by Leon on 16 December 2026 as the starting choices:

- **D1. Five a side**, with a squad of about 12. Not 3x3, which leaves recruitment,
  lineup and contracts with a squad of four.
- **D2. An Australian setting.** Local basketball, so the towns, name pools, event
  cards, tone and club-loop currencies carry over.
- **D3. v1 is League career plus the club loop.** Card Week, Roguelite, the Grand Final
  Week demo and the one-on-one challenges are left out and can come back.
- **D4. The "Big Coach" family name** with a basketball subtitle. The exact name is
  needed before the cutover, because the app ids hang off it.
- **D5. Cut over after the match is signed off**, and after this repository's player art
  and club loop have stopped changing.

Still open. Each needs Leon, O9 before Stage 2 and the rest at the slice named:

- **O1. Quarter length.** 2:00 keeps a match near eight minutes of clock and about 30
  points a side. 3:00 gives about 45 points a side and a longer sit. *Recommendation:*
  start at 2:00 and decide after watching M2.
- **O2. Fouling out.** On the 4th foul or the 5th. Four makes foul trouble matter in a
  short game; five is the real rule. *Recommendation:* four, checked against the
  foul-out band in [§12](#12-balance-targets). *M3:* on four, 0.11 men foul out
  a match on even sides, inside the band (`foul.out`).
- **O3. Is height shown?** A visible number on the player card, or hidden and felt
  through results. *Recommendation:* shown. It is the first thing anyone asks about a
  basketball player, and it makes recruiting a centre a real choice.
- **O4. The sixth stat's name.** "Hoops IQ" or "Court IQ". *Recommendation:* Hoops IQ,
  the same kind of word as Footy IQ.
- **O5. Finals.** Single games, as now, or best of three. The competition code already
  supports a series. *Recommendation:* single games in v1; a best-of-three grand final
  later.
- **O6. Do timeouts rest legs?** If they do, they are worth saving. If not, they only
  change the plan. *Recommendation:* a small amount, so a timeout is never wasted.
  [§8](#8-coach-calls) and [§9](#9-fatigue) are written that way.
- **O7. How low are the two hidden stats?** At 10 to 25, as in rugby league, guards and
  forwards have almost no Stamina and forwards almost no Handling. Options: keep 10 to
  25; start hidden stats at 35 to 50 in this game; or show five stats a player.
  *Recommendation:* 35 to 50. A hidden stat stays a weakness without being a hole, and
  the four-stat player card does not change. *M3 checked
  it* on 400 even matches each: 35 to 50 holds every band. At 10 to 25 the starters end on 71 legs, not 76,
  and turnovers (16.4%), close games (41.5%) and level games (3.3%) leave theirs. The lab uses 35 to 50.
- **O8. Specials.** [Specials](specials.md) lets the coach call a player's trait in a
  rugby league match. Does basketball have them? *Recommendation:* not in v1. Traits at
  level II and III keep their ids, so specials can be added later without a new model.
- **O9. The exact name.** D4 fixes the family, not the name. The Android and iOS ids,
  the save keys and the hosting names all take it. *Recommendation:* work under "Big
  Coach Basketball" and settle the name before Stage 2 begins.

### Signature jump shots (#223, first study, 26 December 2026)

The ordinary jumper is joined by two finishes. A compact shooter loads low, drops the guide hand early and folds the wrist forward through the landing. A high shooter rises upright and spreads the guide arm while keeping the shooting hand up. Both meet the original ball at frame 4 and release on frame 5. The same finish appears after the release in Shoot Past the Bins. No change to flight, timing, odds or the match engine.

Use one permanent drawing choice per player. The appearance key takes precedence over the career ID. A generated rival without either uses the same name as the face. The lab uses its original team and roster index. The drawing key with the suffix `/shot-v1` picks one of high, snap and standard, with standard for a missing key. This resolves competing styles once, even for a player with several traits. There is no automatic change with age, height, ability, trait level, lineup slot or club. The drawing affects no save fields. The existing frame store includes the full look in its key.

In the art viewer compare all three rows for the same shooter in six directions. In Red v Blue seed 7, watch #53 Wesrett at tick 1524, #42 Ashley at 1801 and #48 Pelster at 2907.


### Player movement (#223, 26 December 2026)

Leon approved individual running styles, dribble rhythms, shooting forms and signature moves.
The match reads a permanent drawing key at cast time. Use the appearance key, then the career ID.
A named generated rival with neither uses the same name as the face. The lab uses its roster key.
Missing keys use the standard motion. No age, ratings or gameplay traits change the drawing.

The four choices in `motionFor` have separate versioned suffixes. A player's run, ordinary dribble,
signature action and preferred dunk can coexist with any shot form. Each action has one owner. For example,
Red #53 has the standard stride, a hesitation, the snap release and alternating fist pumps.
A crossover or protected dribble keeps its own hand path, even for a player with a hesitation.
The tired run and established finishes also keep their existing timing.

| Choice | What to watch | Red v Blue example in the combined preview |
| --- | --- | --- |
| Glide | Reduced rise and lower heel recovery | Seed 7, #45 near tick 5469 |
| Drive | Forward lean and a higher heel after push-off | Seed 7, #3 near tick 364 |
| Low | Early push and a deeper shoulder drop | Seed 7, #42 near tick 3693 |
| Hang | High hesitation and a late downward push | Seed 3, #53 near tick 1124 |
| Power | Braced rebound load and landing, including the opening toss | Seed 3, #13 near tick 1402 |
| Spring | Coil low before a contest | Seed 3, #3 near tick 8769 |
| Spark | Alternate left and right fist pumps | Seed 7, #35 near tick 5440 |

The existing running drill uses the same stride choice and the shooting drill keeps its shot form.
The court uses a twelve-frame cycle and the small practice figure uses six beats. Neither changes
world speed, shot odds or the match clock. The ordinary bounce still hits the floor at frame index
6. Rebounds keep both wrists fixed and contests return to the base pose at contact. The frame
cache already keys on the entire look. No save data or random draw is added.

For comparison, open `/src/match/hoops/view/review.html?player=2&frame=3`. The player selector
lists stride, handle, shot, action and preferred dunk. Compare the rows with the same player in each direction.
Still open in #223 are the screen variation after #212, the review of two-handed rebounding after
#220, practice coverage beyond existing drills and physical device checks.

### Signature dunks (#213, #223 and #232, 26 December 2026)

The permanent drawing key with `/dunk-v1` picks one of eight finishes. A missing key gives a
tomahawk. Use the scorer's roster identity even if they came off the bench. In normal play,
use the favourite if it fits the play and neither of the last two made dunks used it. A miss,
block or layup leaves that history alone. The reel and All-Star contest still name their moves.

The first restrained mix is a **trial**. Only a specialist on a break, in the open or catching a
lob can spin, flip or go through the legs. A lob rules out through the legs and the reverse.
Leave at least two ordinary dunks between tricks. A hash of the shot tick allows a flip on
one in six eligible attempts or a spin or through-the-legs finish on one in three. Otherwise
pick a fresh ordinary move from the same tick. The animation, camera and call use that one
selection. Contact and landing keep their existing timing. No new match draws, save fields,
pauses or Highlights clips.

In Red v Blue seed 7, compare #19's reverse at 2659–2671, #31's hammer at 3157–3169
and reserve #36's tomahawk at 6472–6485. Seed 3 shows #42 through the legs at 1727–1739.
Across Red v Blue seeds 1–100, the same 823 made dunks gave 39 tricks (previously 191),
including 7 flips (previously 67). The longest run of tricks fell from four to one. The style
matched the player's favourite 363 times (previously 122 by chance). No style repeated within
the last two in either pass. Still open in #232 are device review and the final mix.
