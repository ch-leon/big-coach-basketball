# BAK-208 — Match design: contests, traits, tactics, kicks, readability
**GitHub:** https://github.com/ch-leon/nrl-sim/issues/94 (Phase 1.5 under #83) | **Priority:** Highest | **Status:** LIVING — A, B, C, D, F, F2 and the first slice of E shipped (2026-10-17); numbers in each section are the shipped ones. Every knob with its file and value: `BAK-208-tuning.md`.

> **Purpose.** The live sim (BAK-207) now plays a real set: tackles, play-the-ball,
> passes, kicks. It works and it is still a bit boring. This document is the single
> source of truth for *why a match is exciting to watch*: how every contest is decided,
> what traits are and how they fire, how tactics change behaviour by field zone, what
> kicks exist, and how all of it is **shown** to the player. One mechanic per PR, each
> adding its section's numbers and tests here. Nothing here is final until it has been
> watched in the lab and signed off.

## 0. Principles

1. **Show, don't imply.** Every notable outcome is announced on screen (pop-up, name,
   sound, a beat of slow-motion for the big ones). A break nobody notices did not happen.
2. **Earned, not random.** Outcomes come from the *situation* and the *players*, then a
   roll. Two defenders square on should feel different from one tired one arriving late.
3. **Identity.** Stats make players good; **traits** make them memorable. Most players
   have none; a superstar has several. Teams have a style you can see.
4. **Deterministic.** One seeded roll per decision; a Flag code replays everything.
5. **Nines.** Nine a side, five-tackle sets, fast ball movement. Space is the point.

## 1. The contest recipe

Every contest (tackle, step, pass, offload, kick, catch, strip) resolves the same way:

```
baseline(situation) → ± attributes → ± traits (announced when they fire) → one roll
```

- **Situation** is the geometry and context the sim already knows: how many defenders
  are committed, closing angle (square / from the side / from behind), speed difference,
  field zone, tackle number, fatigue, weather.
- **Attributes** are the five base stats every player has (§2).
- **Traits** add their bonus only in their situation (§3) and always show their name.
- **Roll** is `rng.next()` against the final probabilities. Same seed, same match.

A worked example (tackle, §4.1): one-on-one, carrier running square at a defender of
equal stats → baseline 10% step, 12% bust, 7% fend, 12% offload (if a support is within 7 m; Phase 3, was 9% within 5 m),
10% big hit, rest held. Carrier has *Dancing Feet II* → step becomes 10% + 24% = 34%. Roll
0.22 → **STEP!** with *DANCING FEET II* under it — the defender grasps air, the carrier is
through, the crowd lifts.

A successful open-play step shows the carrier plant and push in the direction of
the jink with the ball tucked. The defender he beats reaches toward the vacated
lane and regathers on his feet through his recovery lock. A manual jink that fails
the contest still moves the carrier sideways and leaves out the successful-step
poses.

## 2. Base stats (every player)

| Stat | What it drives |
|---|---|
| **Speed** | Top (sprint) speed, acceleration, chase, the burst after a break |
| **Strength** | Winning contact both ways: busting, driving back, holding |
| **Skill** | Execution: passing, catching, offloading, kicking accuracy, footwork |
| **Footy IQ** | Decisions: when to pass or kick, running the right line, defensive positioning and intercept angles, cover defence; a low footy IQ (or tired) line defender can be caught ball-watching when the ball goes to his man (#1203, §5.2) |
| **Stamina** | How fast fatigue sets in (§8); tired players lose speed and contest odds. With F2, also how long a player can sprint and how fast he gets his gas back (§8.2) |

Derived (not stored): **Footwork** = (Speed + Skill) / 2 for steps; **Defence** =
(Strength + Footy IQ) / 2 for tackles; **Boot** = (Skill + Footy IQ) / 2 for kicks.

**Morale moves two of them.** Each man's own morale at kick-off raises or lowers his Handling
and Footy IQ for that match, by up to 15% either way and by nothing at 50. His Speed, Strength,
Stamina and Kicking are his own. Card Week leaves it out. The numbers and evidence are in
[Morale in the match](BAK-208-tuning.md#morale-in-the-match).

## 3. Traits (special skills) — rare, levelled — *implemented in C (#97)*

A trait is a special skill with a level **I, II or III**. Traits are rare: of generated
*average* players 55% have none, 30% one, 12% two, 3% three or four; rookies fewer
(70 / 25 / 5), stars more (30 / 35 / 23 / 12 — the superstars). Which trait is rolled is
weighted ×3 to the position (a prop is a Wrecking Ball, a winger has Dancing Feet).
Generation gives level I (75%) or II; **III is only ever trained** (facilities and
coaches, later ticket). Rival clubs roll theirs the same way from the club seed.

Level scales the trait's upside: **I ×1.0 · II ×1.6 · III ×2.2** of the base bonus.
Names are footy slang (decision 2026-10-17). Every firing is announced: the pop-up word
gets the trait under it in its own colour (*STEP!* / *KAVANAGH* / *DANCING FEET II*),
the commentary line names it, and the lab stats strip counts them (`Skill n`).

Keep the word, name and optional trait together. In live play and Match Lab, use the
current camera and the measured text to find space clear of players, the ball and
other calls. Keep that space as the action moves. If the full group cannot fit,
try a smaller group, then wait for space during its remaining lifetime. A seek
clears the old labels. Interception sparks sit behind the players on either side
of the catcher, leaving the hands and ball visible ([#1574](https://github.com/ch-leon/nrl-sim/issues/1574)).

### 3.1 Attacking traits
| Trait | Fires when | Effect (level I) | Shown as |
|---|---|---|---|
| **Dancing Feet** | One-on-one, before contact | +15% step | STEP! |
| **Wrecking Ball** | In contact | +12% bust; held → 30% to keep driving: +30% fight in the wrestle (§8.1) | BUST! / DRIVE! |
| **Don't Argue** | Tackler not arriving from behind | +12% fend | FEND! |
| **Offload King** | Held with a support runner inside 7 m | +12% offload | OFFLOAD! |
| **Finisher** | Inside the opposition 20 m | +10% bust, +5% fend, +10% step | BUST! / STEP! |
| **Jets** | After a break; on the kick chase | A bigger gas tank: ×1.4 at I (§8.2); +8% speed chasing a kick | longer sprint |
| **Playmaker** | Engaged with the ball | +10% to pass rather than carry; reach 12 + 3 m/level → the cut-out ball | CUT-OUT! |
| **Big Boot** | Last-tackle kick | +10% distance, scatter ×0.85 (40/20s arrive with E) | KICK! |

### 3.2 Defensive traits
| Trait | Fires when | Effect (level I) | Shown as |
|---|---|---|---|
| **Hitman** | Square tackle | +12% big hit | BIG HIT! |
| **Last Line** | Lone tackler; the line is broken | Carrier −10% bust / −10% fend; +10% speed covering a break | — |
| **Pickpocket** | One-on-one tackle | +8% strip | STRIP! |
| **Brick Wall** | Two or three in the tackle | Carrier −10% bust, −10% offload | — |
| **Poacher** | In the lane of a pass | +10% intercept | INTERCEPT! |

### 3.3 Double-edged traits (decision: no straight negatives on generated players)
The upside scales with level; the cost is fixed, so training one is always a net gain.

| Trait | Upside (level I) | Cost |
|---|---|---|
| **Hothead** | +12% big hit from any angle | flies out of the line: busted +8%, stepped +8% |
| **Razzle Dazzle** | +20% offload | his offloads are spilled 10% more often ("wild offload") |
| **Gambler** | +15% intercept | a missed read leaves him beaten and out of the play (GAMBLED!) |

### 3.4 Meta traits (existing, kept)
Workhorse (training ×1.2 at I, ×1.32 II, ×1.44 III; legs drain ×0.9 at I, ×0.84 II, ×0.78 III — §8), Young Gun
(training ×1.3; age ≤ 20 and rated 60+), Veteran (age 31+), Club Legend (tenure),
Injury Prone (legacy saves only; ×1.4 injury rolls — no longer generated). *Clutch*
(the last sixth of the match, now 2:20 — `goals.fieldGoalLastS`) waits for the match clock in Phase 2.

### 3.5 Data model
`Player.traits: TraitInstance[] = { id: TraitId; level: 1 | 2 | 3 }` (`src/data/traits.ts`
is the catalogue). Save v6 migrates old names to level I (`hardMan` → `hitman`). Team
sheets carry them to both engines; `src/match/league/traits.ts` turns them into the
probability points the contest adds (§4.1). Lab: **Skills** = as rolled / none / all
superstars (two level-III position traits each), `#lab?traits=stars`.

## 4. Contests

### 4.1 Tackle (the big one)
Resolved when a committed defender reaches the carrier. Order of checks:

1. **Step** (pre-contact, one-on-one only): baseline 10% at even footwork vs defence;
   ±1% per 2 stat points of edge; angle from the side +5%; fatigue of the defender +;
   two defenders committed → 0%. Success: defender misses, carrier continues (shown).
2. **Contact outcome** (everyone still here):

| Outcome | Even baseline | Main modifiers |
|---|---|---|
| Held | remainder | — |
| Big hit (driven back 2.5 m) | 10% | tackler Strength, square angle, Hitman / Hothead; carrier speed ↓ |
| Bust (broken, carrier continues with burst) | 12% | carrier Strength, speed differential, Wrecking Ball, Finisher; Brick Wall −, Last Line − |
| Fend (palm-off, defender stumbles) | 7% | carrier Strength/Skill, side angle, Don't Argue |
| Offload (to a support inside 5 m) | 9% | carrier Skill, Offload King, Razzle Dazzle; Brick Wall − |
| Strip (turnover) | 2% one-on-one | Pickpocket, carrier Skill − |

Two defenders: bust −6%, fend −4%, offload −3%, big hit +4%; three: −9 / −6 / −5 / +6.
Angle (from the tackler's closing direction vs the carrier's heading): **side** fend +5%,
big hit −4%; **behind** bust +4%, fend +3%, big hit −6%. Momentum: ±1% bust per m/s of
speed difference, capped ±4%. Last tackle: big hit +3%. Fatigue (§8): a tired carrier
−5% bust/fend/offload, a spent one −10%; a tired tackler −5% big hit and +3% bust, spent
−10% / +6%. This table is the **opening roll**: a *held* result becomes the wrestle
(§8.1); the big hit, bust, fend, offload and strip resolve at contact as before. Stats shift the baseline
by up to ±8% bust, ±4.5% fend, ±5% offload, ∓7% big hit, ∓1% strip (edge 0…1).

Step modifiers: side +5%, behind −5%, carrier fatigue −8%, tackler fatigue +4%; capped
at 60%. A step is tried at most once per defender per possession, when he is inside
2.6 m and no second defender is within 3.5 m. *Implemented in B (#96).* The step's slope
(1% per 2 points) is the named knob `contest.stepSlope`; the edge race (an outside back's
Speed over his tackler's, `race.*`, #322) is built and measured but ships off (tuning §4).

### 4.2 Pass
Completion by passer Skill and pressure (defender inside 2 m when thrown): base 96%,
−4% under pressure; in rain the knock-on chance is ×1.6 (BAK-207 2f, tuning §18). Failure = knock-on (turnover). **Intercept**: a defender
within 1.5 m of the pass line has 6% (+trait) to pick it off — shown and often a try.
Cut-out passes (Playmaker) skip a receiver: higher reward, 2× intercept exposure.

**On the move** (lab feedback round 2). A pass is thrown to where the receiver will be,
allowing for his run-up (current forward speed, then acceleration to top speed, over
the flight), never ahead of the passer; he runs *through* the catch point rather than
stopping under it, and checks back only when the ball is at or behind him. As the ball
is heeled at a ruck the backline comes up onto it (3 m ahead of their standing spots,
less for the forwards close to the ruck) so the first receiver takes it at ~2.5 m/s,
not standing. Carrying the ball costs 5% of top speed.

**Who is dummy-half** (#1762, `dhCover.on` 1, engine revision 48 — *awaiting lab
sign-off*). The hooker, and he heads for the man being tackled as soon as he is held.
A teammate jumps in when the hooker is the man tackled, or when he won't be within
`dhCover.reachM` (3 m) of the ruck as the ball is played. It is the nearest free man,
forwards first: a half has to be 3 m closer than a forward, a centre or winger 6 m,
the fullback 12 m, and on the last the halves are left for the kick. It is settled at
the tackle, as the ruck forms and once more as the ball is heeled, for the side
getting the ball at a handover too. The cover passes, darts and kicks as a hooker
does, on his own stats, and the hooker has the job back at the next tackle. No dice.
A man who was part of the attacking shape being set takes that shape off for the ruck.
Before it, 15% of play-the-balls were heeled back to the hooker who had just played
the ball and 11% to a hooker 3 m or more away. Measured on against off (runs
`20261223-015527-dummy-half-cover`, 100 seeds a row, and
`20261223-015838-dummy-half-cover-presets`, 600 seeds both ways, on `balance-log`):
even-match tries hold (4.4 → 4.5), errors fall (4.5 → 3.9), and the six preset rows
win 44.6–51.3% (44.2–51.0% before), inside 42–58%. Tuning §3.

**Who gets it** (#649 step 1, the weighted receiver — *awaiting lab sign-off*). The
pass options are scored as before (flat and about 6 m wide beats deep, plus the role
preference: halves off the ruck, forwards on the early hit-ups, the side with the
overlap). The passer no longer always finds the single best: any option within
`live.receiverMargin` (2) of the best may get it, weighted exp(−gap / `live.receiverSpread`
(2)), so the best man is still the likeliest. That covers the dummy-half's pass to the
first receiver and the engaged carrier's pass in open play, one roll each; the
last-tackle pass to the kicker, the coach's pass input, offloads and set plays keep
their man. Margin 0 is off: no roll, every seed as before. Tuning §5.

**The intended recipient calls early** (#672, ordinary dummy-half pass only). After
the first two ticks of the existing six-tick hold, the dummy half commits his
ordinary weighted receiver/dart choice. The selected runner raises one arm over
his continuing gait/fatigue for four ticks (200 ms); a committed dart has no caller.
Release remains on the same tick. Exact source/target identity is projected in
`Snapshot.passCall`; reads are pure and replay needs no animation history.
Manual inputs, admitted attacking coach calls (including a queued set play),
possession/identity loss or recipient ineligibility cancel the call. A cancelled
ordinary choice becomes a carry without another receiver draw; an overriding
manual/scripted action retains priority, as does the existing deterministic
last-tackle DH-to-kicker handoff for a later Grubber/40–20 call. Sheets with set plays keep their existing
release-time selection and show no speculative ordinary call. Open-play passes
and scripted selection are unchanged.

The caller is the **intended** recipient, not a guarantee of a catch: the existing
lane interception and handling/spill decisions remain at release/reception. Once
the ball is in flight, readiness follows the recorded attacking receiver.
A defender reacts only when the interception is confirmed. This deliberately scopes #672's broader "no ball elsewhere" wording;
the issue is referenced rather than closed as fully satisfied. Early commitment
moves RNG timing, so it can change match results; `live.dhDecisionLeadTicks:0`
keeps legacy decisions and recovery engine revision is 5. Harness comparison with
main is required; this is not a presentation-only change.

**Chibi receiver signal** ([#1419](https://github.com/ch-leon/nrl-sim/issues/1419)).
The intended receiver turns his upper body towards the dummy half, keeping
his feet on the recorded stride. A bent elbow leads into an open palm beside
the head. The existing receiving window brings the hand down to meet the oval.
Both trial sizes use the same two call poses. A seek rebuilds the pose from
the current commitment and player positions. Pass selection, timing and ball
ownership stay with the game.

**Dummy-and-go** (first slice of #653). On an ordinary open-play carry before
the last-tackle sequence, a carrier can shape to a legal receiver outside the
closest defender. The carrier reaches out in two hands and tucks the ball again
while his feet keep moving. A defender who reads pass checks his advance and
slides toward the support runner. A defender who stays square keeps closing on
the carrier. Every defender remains available for the usual contact contest.
Carrier Handling and Footy IQ against the defender's Footy IQ determine the
read. The dummy takes a share of the existing carry roll after the pass decision.
Coach calls, manual controls and scripted plays use their usual paths.
`live.dummyChance:0` restores the previous carry. See tuning §5.

**Projected running lines** (revision 37, `runningLines.on:1`). On an ordinary
carry, the runner weighs going straight or aiming for a nearby seam. He estimates
his route with his current pace and turn rate and projects defenders along their
current motion. He switches if the route gives him enough room to avoid contact
and more clearance than his usual running line. Pass decisions and contact use
the existing rules. See tuning §2.

**Early fullback positioning** (revision 37). While the ball is in open play
(not during a tackle or ruck) on every tackle except the last two, the
uncommitted fullback holds closer to the middle; he returns to the old 0.6 pull
inside tackles and rucks, so the balance figures below measure exactly this. At the new
`live.fullbackEarlyPull` default of 0.25, a ball 20 m off centre draws him
5 m across instead of 12 m. Depth, committed pursuit, kick cover and the
16 m clean-break threshold stay the same.

**Decision, 12 December 2026, accepted.** Enable both changes to give the
viewer more breaks and tries. The [paired comparison](https://github.com/ch-leon/nrl-sim/pull/1262)
on revision 33 used 100 Normal seeds both ways. Clean breaks rose from 0.28
to 1.05 and points from 12.78 to 18.16 per match. The trade-off is fewer
games finishing within six (63.5% to 43%) and fewer offloads (4.00 to 3.21).
Keep tackle odds and ball-watching unchanged. To reproduce the previous
movement in the Lab set `runningLines.on:0,live.fullbackEarlyPull:0.6`.

### 4.3 Catch (kicks) — *first slice implemented (lab feedback round 2)*
A kick hangs for its flight time (2√(2·peak/g): a 12 m kick ≈ 3.1 s, a bomb ≈ 4 s), so
chasers and catchers can get under it. **Whoever is nearest the landing point within
2.5 m takes it** (the nominated man on a near tie): the kicking side's kicker and two
nearest chase it flat out, the receiving side has a second man under it beside the
catcher, and the defending fullback drops to 24 m behind his line on the last tackle
and goes to the landing spot the moment the kicker shapes to kick. Drop: 6% alone,
18% with a chaser inside 2 m (−/+ by Skill); a drop is a scramble for anyone. The kicking
side getting there first is a **regather** (fresh set, or a try next tick if he is over
the line). Rain and the Skill-vs-pressure table above wait for E.

*E (#99, 28 Oct):* **a bomb is a contest.** With a chaser and a catcher both within 3 m as it
comes down, whoever is a step nearer, one draw decides it: **won back** (the chaser taps it
back, TAPS IT BACK!), **spilled**, or caught. The chaser's Speed against the catcher's Handling
sets the odds (16% won back and 19% of the rest spilled at even ratings, ±0.2% a point), the
same contest as the Short kick-off's regather (#397). A higher kick (Big Boot, +2 m a level)
and a Kick-chase side win more back; rain makes the catcher spill more. A spill that goes
forward is a **knock-on**, the kicking side's ball; back or sideways it is loose. A loose
ball both sides are near is a **scramble**. The Lab names the winner and the match report
counts the scramble. Tuning §31.

### 4.4 Kicks — *first slice implemented: long, bomb, grubber, chip, cross-field*

On the ordinary last-tackle play-the-ball (#650), the halfback sets up flatter on the open
side and the five-eighth drops deeper on the other side. The halfback is the usual option.
Once the heel is played, the defenders who have completed their retreat can move up at
their side's usual line speed. The dummy-half can go to the five-eighth when an eligible
defender is close to the halfback or closing on him and the five-eighth offers more room
within passing range. The halves' Kicking and Big Boot adjust how much extra room he needs.
If the pressure read leaves the ball with the halfback, the dummy-half can also use
a free five-eighth or fullback within legal passing range. Kicking and Big Boot favour
the better boot, with space breaking ties. The receiver makes the kick, run or pass
decision with his own stats and traits. On the last, a kicker behind his marked 40
can play for a 40/20 even on the 60 m field. A team ahead within 16 m favours a
grubber. When no corner chase is available and the sweeper is wide, an ordinary
bomb goes to the opposite edge.
Specific coach calls, set plays and manual passes keep their precedence. Named goal-kickers
and restart kickers retain their duties. `secondKicker.on:0` restores the single kicker,
the previous ruck and the previous line, with no extra roll. The first version came
from draft PR #760 at engine revision 12. [PR #1284](https://github.com/ch-leon/nrl-sim/pull/1284)
uses revision 34 for live-match recovery.

The kicker makes **one call** for the last tackle. **More options on the last (#650 part 1,
`lastTackle.on`, awaiting lab sign-off):** one roll among **kick**, **run it** and **shift it
wide** (to the widest man behind him in reach, who plays on), weighted by zone (own 20 kick
1 / run 0.025 / pass 0.025, rising to red zone 1 / 0.22 / 0.22; no kick inside 6 m), × the side's
style (Kick-chase kick ×1.8, Tight ×1.15, Expansive ×0.8, All-out ×0.6; Expansive and All-out
pass ×1.6, Tight ×0.8, Kick-chase ×0.6), × who is on the field (the kicker's Skill over 60
and his Big Boot lift the kick; the centre and wingers' Speed over the other side's lifts run
and pass), and × the score and the clock in the match's last minute only (behind: run and
pass ×2; in front: kick ×2). A kick then takes `chooseKick`'s roll as before. The coach's
last-tackle calls (Run it, Bomb, Grubber, 40/20, Field goal) and a set play's script still
come first. The early kick on the second-last stays his call when the ball finds him then,
with its chance leaning on his boot and, for a territory kick, the late score; from the own 20
any side may go early (+5%). Numbers and
what they measured: tuning reference §6. Off (`lastTackle.on` 0), as before: inside 6 m he
runs it; inside 40 m he runs it one time in five; otherwise a kick by zone, each announced by
type. On the second-last tackle inside 25 m he goes early 35% of the time (grubber 60 / chip
40), if the ball finds him.

**Score and clock on the last (#651, first slice).** In the same last-minute window,
a side 1–6 points behind inside the opposition 40 multiplies its existing run and pass
weights by another three. A side one or two points ahead from at least 30 m out
multiplies its existing kick weight by another 1.5 and adds three to the long kick's
weight before its preset bias. Both use the usual rolls. The territory punt keeps its
normal target, kick chase and return. The adjustment applies to ordinary decisions
for both sides, with preset weights, manual inputs, coach calls and set plays still in
their usual order. `lastTackle.scoreClock.on:0` keeps the previous final-tackle leans.
Live-match recovery uses engine revision 18.

**Chasing late (#651, the chasing half) — on (`chase.on` 1, engine revision 30).** A side behind in the second half with 90 s or
less left is *chasing* (golden point is level, so nobody chases there). How hard is one
level from 0 to 1 (`chaseLevel`, `chase.ts`): the scores it needs (the deficit over a
converted try's 6, rounded up) × 30 s each, over the seconds left, at most 1, and up to half
as much again from deep in its own half (nothing from halfway, all of it at its own line,
measured against the real field's length). Two behind with 70 s to go is about 0.4; ten
behind with 40 s is everything. While a side chases, scaled by the level:

- **Chip and chase from anywhere.** Its halfback or five-eighth, with the ball before the
  last tackle, chips over the line on one roll a catch (30% × level), deep in his own half
  too. With a defender under it, he or the other half still comes up with it 40% of
  the time (the set-play chip's regather).
- **Throw it about.** More passes when engaged (+0.1), more offloads (+0.8 on the plan's
  offload multiplier, so a Tight side offloads too) and more width (+0.25).
- **No long kick on the last.** The run and pass weights × (1 + level); a kick is a bomb,
  cross-field kick, grubber or chip (chip weight +0.6 × level), never the territory punt,
  so no touch-finder or 40/20. No early territory kick on the second-last.
- **Short kick-offs** after conceding (level × 100%), with the Short kick-off's own
  regather odds.
- **A tap, not a goal that can't win it.** A penalty goal that would still leave it
  behind is a tap and go; one that levels or wins it is still taken. Its captain reads a
  quick tap on a defence 2 m less far back × level.

The first time a side goes into the chase the commentary says so and CHASING! pops over
its halfback; again only if it stops chasing and starts again. The same read applies to
both sides, the player's included, exactly as the first slice's last-tackle lean does: the
player's coach calls, lab control inputs and set plays come first (an attack call in force
means no chase chip and no plan lean; a kick-off call is taken as called; Take the two
overrules the tap). New rolls (the chip, its regather, the short kick-off) are drawn only
while a side chases, so a match in which nobody chases is the match as before;
`chase.on:0` turns it all off. Protecting a lead late and level-late play are unchanged
beyond the first slice and the field-goal rule: a later PR. Numbers: tuning reference §6.
It is on: over 1000 seeds a row, lead changes, close finishes, last-minute deciders and the
winner's biggest deficit held within luck, with more kicks, offloads and completed sets
(run `20261210-045805-651-chasing-late-final`); the standard run lost no §7 mark
(`20261210-050228-standard`). Tuning reference §6 has the numbers.

These are the base weights once the team has chosen to kick. On the last,
a long kick gets an extra 3 behind the kicker’s marked 40 or when protecting
a narrow lead with room to punt. A side chasing late has no long option.
Inside 16 m a side in front multiplies its grubber weight by 1.8. The side’s
style also affects the draw.

| Kick | When the AI chooses it | Resolution |
|---|---|---|
| **Territory** (long) | Beyond 50 m (85%), or 40–50 m (20%) | Distance from Boot and wind. The kicker looks for space across from a fullback who has shaded to one side. The chase sets the line |
| **Bomb** | Beyond 50 m (15%), 40–50 m (50%), 22–40 m (30%). Inside 22 m the kicker considers it when a winger can chase | Peak 20 m. A chaseable attacking bomb goes to a winger's corner. Otherwise the kicker can aim away from a wide fullback. Both use the catch contest (§4.3) |
| **Cross-field** | 40–50 m (30%), 22–40 m (35%), inside 22 m (30%) | Peak 13 m, to the far winger, 2 m short of the line; winger vs winger under it |
| **Grubber** | 22–40 m (20%), inside 22 m (50%) | From inside 16 m, skids about 3 m into the in-goal; from further out, about 8 m short of the line, aimed at a winger's lane pulled back toward the kicker. The wingers start their run on the second-last. A try or a repeat set sometimes; usually the defence gets it |
| **Chip** | 22–40 m (15%), inside 22 m (20%) | 10–13 m over the rushing line, the kicker chases his own |
| **40/20** | An eligible long kick on the last from behind the marked 40 has a 90% chance of an attempt, boosted by Big Boot and Playmaker | Aim for the marked 23, 3 m in from touch. On the 60 m field this means kicking from at least 36 m out, aiming 13.8 m out and finding touch after a bounce within 12 m of their line. Success earns a tap 10 m in from touch. |
| **Touch-finder** | Territory kick from deep: own 20 60%, own half 50%, midfield 35%, attacking half 15% | *Implemented in BAK-207 2d:* aims to land 4 m in from the nearer touchline (± 5 m × Boot), rolls 9–13 m for the line; out on the full → the other side's play-the-ball level with the kick |
| **Field goal** | Last 3 minutes, his side level or a point behind, inside 30 m, tackle 3 or later | *Implemented in BAK-207 2c:* a drop kick, odds by angle, distance, Skill and Boot; charge-down 8%; a miss is a 20 m restart |
| **Conversion** | After every try | *Implemented in BAK-207 2c:* a Nines drop kick in line with the try, from where the posts look widest; GOAL! / MISSED! |

On an ordinary long punt, the kicker reads the fullback's position as he shapes to kick
(#650). If the fullback has shifted more than 6 m from the centre, the kicker can aim
into the opposite half using the usual accuracy scatter. The landing stays in range
and at least 12 m inside touch. A centred fullback or another defender already covering
the proposed landing brings back the usual target in front of the fullback. The read
applies to the kicker's own early and last-tackle punts. Explicit Lab aim, the coach's
kick calls, 40/20 attempts and touch-finders use their existing targets. `longKick.on:0`
keeps the previous landing and adds no draw. The long punt landed at engine revision 10.
Ported from [draft PR #756](https://github.com/ch-leon/nrl-sim/pull/756).

On an ordinary attacking bomb (#650), the kicker looks for an onside winger already
wide who can reach a landing 8–12 m short of the try line and 8–12 m inside touch.
If both wingers can get there, the kicker picks the one with more time to spare.
Inside 22 m, an eligible corner adds the bomb to the options once the kicker has
already chosen to kick. It starts at 0.55 against 1.00 for the other kicks
combined. Goal-line pressure can add up to 0.50 before the usual preset lean.
The fullback reads the aim during the wind-up. He and the nearest defensive cover
can still get under it, and the usual bomb contest decides who takes it. With no
viable chase, a fullback at least 10 m off centre leaves the opposite side open.
The kicker aims 14 m across centre into that space. Otherwise the usual fullback
aim applies. Explicit Lab aims and scripted kicks keep their existing targets.
`wingBomb.on:0` keeps the fullback aim and adds no draw. The corner bomb came
from [draft PR #757](https://github.com/ch-leon/nrl-sim/pull/757) at engine revision 11.

After a clean in-field catch from an open-play long punt or bomb, the catcher
looks for a way through the chase (#660). A free chaser inside 5 m or covered
lanes shut down the return. With room, the catcher commits to the clearest of
three short lines and saves his burst for the first second after the catch hold.
The actual ball winner uses his usual legs and gas. The two nearest available
teammates peel in behind as backward pass options, staying on their side when
both are already there and staying infield near touch. Existing decisions and
odds govern passes, steps and tackles. Loss of possession, contact, a manual
input or a coach's attack call ends the return lines. Contested takes, loose
recoveries, aimed touch kicks, in-goal catches and restarts follow their existing
resolution. `kickReturn.on:0` preserves the preceding match and RNG sequence.
The standalone kick-return engine uses recovery revision 14.

Every kick pop-ups its type (BOMB!, GRUBBER!, CHIP!, CROSS-FIELD!, plain KICK! for
territory); REGATHER! and DROPPED! follow. **The camera goes wide** (N15.3, #297): from the kick's
third tick in the air the view reads where it will land (the sim flies it on a fixed curve)
and frames the landing, the kicker and the top of the flight at the widest whole-number
zoom that holds them; a trail follows the ball from the boot and fades after the catch or
the bounce, and the framing is back on the ball within a second. A bomb or a cross-field
kick rings the two under it as it comes down and lights the one who takes it; a grubber
leaves a skid mark at each hop (`src/match/view/kickLayer.ts`, tuning reference §9).
The grubber's ball tumbles end over end through its four diminishing skips. Its
pose follows the flight tick, touching down on alternating tips before settling
on its side for the chase.

On a contested open-play bomb, the chaser and receiver plant and reach while the ball
is still falling. The catch or regather brings the actual holder's hands around the
ball, then both players land. On a spill, the loose ball falls to its bounce and both
come down empty-handed.

When a player recovers a loose ball from the turf in open play, he drops his hips and
reaches to its ground position. The ball moves into his hands on the awarded pickup,
then he tucks it as he rises into his standing or running carry. A tackle, pass,
try or whistle takes over at its usual tick.

**Touch and dead ball** (BAK-207 2d): the side that touched the ball last loses it. Into
ordinary touch → TOUCH, a play-the-ball 10 m in from touch for the other side; a carrier
held on the touchline can be bundled out (INTO TOUCH!). Dead in-goal or over the dead-ball
line off the attack (a grubber can run on up to 6 m) → DEAD BALL, a 20 m tap restart for
the defence. Outside a grubber race, a defender who gathers a kick in his own in-goal grounds it for the same when
pressed or deep, else runs it out; held in his own in-goal, or the ball dead off him →
DROP-OUT from the middle of his try line (tuning reference §16).

**Error scrums in Nines** (#327). A knock-on or a pass thrown forward at release gives the other side advantage. A hurried throw or a nearly level receiver can produce a forward pass. A backwards release can drift upfield legally. Clean possession and an immediate tackle gives tackle zero and all five tackles. A useful gain or a completed pass lets play continue. Failed advantage, including on the fifth play or when the ball goes straight into touch, returns to the error. Move the mark just far enough to leave 10 m to either try line and touch.

The non-offending halfback feeds. Each team binds its prop, hooker and second-rower, leaving six players outside at full strength. A binned forward is covered by the best shove among the active centre, wingers and fullback. A binned hooker moves the prop to hooker and the selected back to prop. The five-eighth replaces a binned halfback and uses their own Footy IQ. Strength and remaining energy determine each pack's shove. The acting hooker's Footy IQ contributes to the strike. Even, fresh packs steal about one feed in eight.

Formation and coach selection stop the match clock. The feed starts it, and play continues through the siren until the ball goes dead. At 2×, binding to ball out takes two seconds, plus the walk and any time spent choosing. The feeding coach can call an eligible equipped move or delegate. Turning Coach calls off delegates immediately. On a retained feed the half can run The Rambo, throw The long ball, run or pass as the position allows. A bound open-side winger switches duties with the opposite winger before the feed. A steal cancels the call and sends the winning half straight into a run or pass. Every difficulty supplies career rivals with eligible scrum moves.

Both sides set a first receiver on the open side, usually the five-eighth (engine revision 27). The non-feeding receiver stays on the defensive line until the ball comes out. When the half chooses a set move from the scrum, they look for a passing move before a solo run. A clean Long Ball leaves on the first tick of open play, and The Rambo is a deliberate carry. On an ordinary exit the winning half passes as soon as the ball comes out if there is a legal receiver, or carries if none is available (engine revision 28).

**Quick taps** (#658): at a direct penalty tap or a 20 m restart, the captain can send the
taker once he reaches the mark while at least two nearby defenders are visibly short.
Footy IQ and Hothead lower the amount of ground he needs to see them still retreating.
The named captain reads it when he is on the field. The highest-IQ man there fills in
when needed. The read uses positions and draws no random number. Short defenders must
reach the fixed 10 m line before rejoining play, while defenders already back can make
a tackle. An interchange, a coach's attack call, manual control or a playable set move
takes priority. Kicks for touch and 40/20s use their ordinary tap. The boot touch, gather,
pop-up and commentary mark the quick restart.

**Chibi restart pictures** ([#1422](https://github.com/ch-leon/nrl-sim/issues/1422)).
Both trial sizes use the recorded bind and hook. The loose ball rolls to
the winning half, who may pass on the collection tick. Only a recorded quick
tap gets the drop, toe touch, gather and drive before the normal carry.
Kick-offs and goal-line drop-outs use the kicking side's direction through
the follow-through, even when the player walked back to the mark. The oval
touches the turf before contact. An open-play punt drops directly to the boot.
In both cases the leg extends after the ball clears and lowers before the next stride.
The strike, coach windows and return to play keep their simulation ticks.

**The grubber race** (E #99, 28 Oct): a grubber that comes to rest in the in-goal is raced
for by each side's quickest man to it. His time to the ball decides it and the bounce adds up
to 0.45 s of luck either way; only the winner's side can take it. The attacker first is a
regather and the try. If the defender wins and grounds it, the chase has forced a
goal-line drop-out. The siren ends the half instead. A kick that runs dead untouched
still gives the defence a 20 m restart.

### 4.5 Penalty advantage

After an ordinary offside at the play-the-ball, if the attacking side still has
possession, the referee holds the penalty at its original mark and signals advantage
with an extended arm. The same side has up to 3.5 seconds to gain 8 m downfield,
break the line or score. Those outcomes count as advantage taken. A completed
tackle without the gain, a lost ball, an attempted kick, a dead ball or expiry
brings play back for the penalty. The usual captain's choice and the normal
minimum distance from the try line apply to the original mark.

High shots, bin-worthy fouls, offsides as possession changes on a handover, and
dead-on-the-full kick-offs get the immediate whistle. A later high shot takes
precedence over pending advantage. When a tackle ends without enough gain, the
recall takes precedence over a six-again check. Once advantage is taken the
usual tackle-count and six-again rules apply. The referee uses the existing
offside and discipline rolls. The harness counts penalty whistles (including recalls)
and waived offside separately. [Tuning §17](BAK-208-tuning.md#17-penalties-and-six-again-bak-207-51-2e)

## 5. Tactics by zone — *implemented in D (#98)*

The field is five zones from the attacking side's view, by metres to the line it is
attacking: **own 20** (>80) · **own half** (60–80) · **midfield** (40–60) · **attacking
half** (20–40) · **red zone** (≤20). A side carries **two presets** (decision
2026-10-17): an **attack** preset read per zone every time the carrier decides, and a
**defence** preset for how the line is set. Numbers are deltas and multipliers on the
sim's defaults (`src/match/league/presets.ts`).

### 5.1 Attack presets
| Preset | Pass | Offloads | Step | Width / cut-out | Prefers | Early kicks | Kick bias |
|---|---|---|---|---|---|---|---|
| **Tight** (stored `grind`) | −15% (−25% own 20) | pack: ×(1 + 9.5 × max(0, Tight fit − 1)); backs/halves: legacy zone values | tries 60% | — | hit-ups +1.0 | territory 25% from deep (40% own 20); red zone 20% | long ×1.6, bomb ×0.7, chip/cross ×0.5 |
| **Balanced** (default) | 0 | normal (0.6 own 20) | always | — | halves first, forwards early | red zone 35% | — |
| **Expansive** | −10% (was 0) | ×1.3 (0.8 own 20) | always | width 0.28, cut-out 2% (1% own 20), reach +3 m (N13: was 0.35 / 8%) | edges +0.8 | red zone 18% (N13: was 30%) | cross-field ×1.5, long ×0.8 |
| **Kick-chase** | +4% | ×0.6 | always | — | — | territory 35% from deep (bomb 40% of those); red zone 55% | bomb ×1.8, grubber ×1.3, long ×1.2 |
| **All-out** | 0 (N13: was +15%; Phase 3 had cut +20% to +15%) | ×1.5 (1.2 own 20; N13: was ×1.6) | always | width 0.35, cut-out 3% (N13: was 0.45 / 12%) | edges +0.5 | red zone 15% (N13: was 30%) | chip ×1.6, cross ×1.3, grubber ×1.2, long ×0.6 |

Offload rating weights Strength two-thirds and Handling one-third (#543); the existing Tight/All-out fit uses it to scale contact offload chances, with no new roll.

The Tight offload rebuild (#460, enabled by #465 with `counters.tight.on = 1`) supplies the pack offloads above; backs and halves keep the legacy zone values (0 deep, ×½ attacking half, ×0.7 red zone). With the switch on, pack carriers use the starting sheet’s Tight fit for second-phase offloads; hit-ups and territory kicks stay unchanged. See tuning §30.

Slide counters (#462) are on by default from #465 (`counters.slide.on = 1`). Both sides’ style fits scale drift and cut-out reads against Expansive, deep kick cover against Kick-chase, inside pack offloads against Tight and busts in the line’s recovery window after an All-out offload. Unequal starting fits strengthen all nonzero cells, with extra local responses for Expansive and Kick-chase. All-out extends the existing receiver recovery window by both style fits, with a further extension for an attack-fit advantage: neutral fits give 120 ticks and fit 1.5 v 0.5 gives 188. A pass, kick, turnover or stoppage still clears it. Balanced is neutral; the existing contest rolls decide outcomes. See tuning §32.

Rush counters (#463) are on by default from #465 (`counters.rush.on = 1`). Carry and starting-sheet Rush fit replace the flat bust concession; rushed back-three positioning and kick contests leave space for Kick-chase, while All-out offloads spill more. Tight and Expansive have no base counter cell. All outcomes use existing match rolls. See tuning §33.

Compressed counters (#464) are on by default from #465 (`counters.compressed.on = 1`). Tight draws an extra committed middle tackler and Contact D-scaled reductions to busts and offloads; Expansive finds edge overlaps through inward lane pull and speed-scaled outside-back bust odds. The unequal-fit response strengthens the Tight contact squeeze; better-fitted Compressed defences also read nearby help earlier. Neutral help reach is unchanged. Kick-chase, All-out and Balanced have no cell. All outcomes use existing rolls. See tuning §34.

Own-style fit (#461) is independently switched on by #465 (`counters.fit.on = 1`). Starting-sheet attack fit helps carrying contests and defence fit helps tackling contests; fit 1 is neutral. A plan applied at a break selects the new styles’ fits. The same contest roll resolves contact; see tuning §31.

Rival habit counters (#469): Easy retains its existing squad/club-identity style selection.
Normal counters the most common of the player's last three played league kick-off
plans (ties go to the newest); Hard weighs the three by the player's squad fit.
An empty history means Balanced / Slide. Upcoming lineup tactics are never an
input. Normal may abandon a failing counter when behind by the existing margin
and its key count is down; Hard may counter the plan observed in first-half open
play at half-time. Rival-v-rival picks and live RNG stay unchanged. See tuning §36.


*Pass* adds to the engaged carrier's chance of passing (base 30% + Skill/300). *Offloads*
multiplies the offload odds (§4.1); 0 means support is ignored. *Step* is the chance he
tries the step one-on-one rather than tucking it. *Width* softens the preference for the
6 m pass; *cut-out* is the chance per engagement of throwing to the widest man in reach.
*Prefers* adds to the receiver choice (forwards' hit-ups on tackles 1–3; centres and
wingers). **Overlap** (all presets): when a side has more players than the defence within
20 m on one side of the passer, receivers that way get +0.8 (×1 + width).

### Ordinary attack structures (#649, first shape slice)

With `shapes.on:1`, established tackle contact chooses **spread**, **forward pod** or
**edge shift** once for the upcoming PTB, giving free attackers time to prepare.
Standalone restart PTBs choose on entering their ruck. Spread keeps the existing fan. Pod brings the two forwards
and a half into a short packet; edge uses the same-side half/link/wing (left
4/3/1, right 5/8/2), preserving their order rather than crossing the far backs.
Style weights the choice; early tackles/deep field favour pod and later/red-zone
play favours edge. Edge requires room to the nearer touchline. All three packet
members must be free to move: holder, dummy half, locked, binned or interchanging
players are excluded. `busyUntil` still blocks passing eligibility, not steering. Packets beyond 12 m during contact, or 7 m
at a standalone PTB, are excluded. Pod selects the nearest feasible half (slot 4/5) alongside the two forwards
without a second roll; no actor is asked for a long cross-field shuttle during the PTB.

One seeded draw uses the upcoming tackle count and current contact position;
there is no predicted receiver or tackle outcome. The same choice is transferred
to the actual ordinary ruck, retained through the heel, DH
preparation, pass and subsequent carry. Carrier/actual receiver/DH, chasers,
retreat and ordinary open-play supports retain priority. Shaped DH run-on uses
its actual depth, keeping the existing minimum 3 m. A new contact, kick, loose
ball, turnover or dead phase ends the structure. Breaks/offloads/strips abandon
contact preparation. No old-side choice is made for a last-tackle handover.
Admitted manual/attacking coach
inputs cancel it without a fresh draw; scripted sheets retain their existing
path. Handover waits for the actual attacking side. Bins/substitutions invalidate
an affected packet. `Snapshot.attackShape` reports the engine's choice only;
renderers continue drawing the real positions.

`shapes.on:0` draws nothing and retains the prior simulation exactly. Enabled
choices change movement and RNG timing, so recovery engine revision is 6. All
weights/distances are in tuning's **Ordinary attacking structures** section.
The initial slice added no decoy or carrier-line contest. The bounded lead read
for the back-door packet is described below; carrier-line contests remain separate
work. The initial structures remain subject to browser and standard-harness comparison.

### Open-side shifts through hands

An ordinary ruck clearly to one side of midfield can start a shift to the far
winger before the final two tackles. Affected players must be able to run to
their lanes during the tackle and play-the-ball. The chance varies with the
attack preset, and the existing shape draw is used unless a learned playbook
was equipped. A set play that launches, coach instruction or manual input
takes priority. A side with an idle learned playbook can still shift.

Dummy-half has to find the first receiver in the normal passing window. Each
following receiver must be free, behind the passer and in reach. The ball moves
early when there is room to pass. Immediate cover, a missing link, a wait too long
or an interruption sends the carrier back to ordinary play. Normal catching,
interception and tackling decide how far the shift gets. On the last tackle,
the existing wide-pass decision looks to the open side if an eligible target
there has comparable room. The kick, run and pass weights stay the same.
`shapes.openSide.on:0` restores the preceding shapes and last-tackle receiver,
and consumes no extra roll. With the knob on, recovery engine revision is 24.

### Ordinary back-door support (#649)

`shapes.backDoor.on:1` adds one ordinary structure without changing the existing
spread/pod/edge weights. A reachable free half, forward lead and fullback prepare
during contact/PTB under the same 12/7 m reach limits. Their exact identities and
lateral origin are chosen once; no player is moved into place. The fullback stays
inside and behind the half during setup. The forward sets up outside the half.
The fullback starts sweeping behind both players as the tackled carrier gets up
and continues if the dummy-half passes to the chosen half. The forward starts
his lead run on the heel. Both runners use ordinary acceleration, pace and
fatigue. A pass to another recipient, manual or coach input, or a scripted play
ends the option without a redraw.

The half keeps his ordinary carrier line and engagement decision. His support
must really be behind him, available and in the usual passing window to be
selected by the existing weighted receiver choice. Pass probability, intercept
reads, catch/spill checks and contact odds are unchanged. A lead can still receive
an ordinary pass when eligible. On a back-door packet, the separate lead read below
can move one free line defender toward that real runner; it adds no pass, catch or
carrier-line contest bonus.
The option carries on only when the half's actual pass goes behind the exact lead
runner to the fullback beyond him on the packet's edge; any other pass ends it.
The pass leads the fullback from his real position and velocity. He runs through the reception
along his existing heading, with the usual catch reach and handling checks.
An intercepted flight retains its real defender recipient.

The lead finishes his bounded run through the actual second catch, then the
structure ends. Invalid identities, a locked/binned/interchanging participant,
another pass choice, contact, kick, loose ball, turnover or dead phase also ends
it. The fullback returns to ordinary carrier steering on receipt and carries
his momentum into the next step.

The shape's participants are copied on snapshot reads, so reading cannot change
play. With `shapes.backDoor.on:0`, the prior three-structure simulation and RNG
stream remain exact. The back-door packet landed at engine revision 7, so a match
saved under revision 6 is not replayed with the back door.

### Back-door lead read (#649)

During the back-door play, one available line defender can read the actual lead
runner while other defenders are committed to the carrier. The lead must be ahead
and moving toward the goal, with his actual position outside the half on the packet
edge, and remain within the carrier's engagement range. The nearest eligible defender
within 8 m of the lead is selected. The opposing fullback, committed defenders,
markers, retreating, locked, substituting or cooling-down players are ineligible.
That defender holds his depth while his lateral target shifts toward the lead by
at most 2 m per update, for up to 8 ticks while eligibility holds. If the read
expires or becomes invalid, normal line targeting resumes; that packet does not
select a replacement reader.

This is a bounded movement response to the real run. It does not force a pass,
change receiver selection, or add a pass, catch, interception or carrier-line
contest bonus. Ordinary pass and catch checks continue. The read is engine state,
not snapshot presentation. `shapes.leadDecoy.on:0` leaves the revision 7 line
targets and RNG stream. The lead read landed at engine revision 8. The centre
shoulder read below moves live-match recovery to engine revision 9.

### Centre carries out wide (#649)

On an ordinary completed pass in open play, a centre near touch reads the
nearest eligible defender ahead. Tacklers still recovering, held ruck
markers and defenders still retreating are out of the read. If the defender
is sliding toward touch and will be outside the centre's line, the centre
angles back infield off his inside shoulder. If the defender is caught
infield and is projected to stay there, the centre straightens past his
outside shoulder, drifting wider only as needed for clearance. The read
checks the projected run against other eligible defenders and leaves room
inside touch. A square defender or a covered lane sends the centre back to
the usual gap-seeking carry.

The read uses the catch position and defender movement once. It applies
briefly to a free carry. Manual and scripted play, kicks, and tackle or
step responses take priority. The normal pass choice, sprint rules and
contact contests still apply. `live.centreShoulderTicks:0` leaves the
previous carry target and adds no draw. See tuning's **Centre carries out
wide** section. Ported from [draft PR #755](https://github.com/ch-leon/nrl-sim/pull/755).

### 5.2 Defence presets

The two ruck markers stand square with the play-the-ball, one behind the other
toward their own goal line. First marker is 1.8 m from the mark, second another
1.8 m behind him; both share the mark's lateral coordinate. One body diameter per
gap keeps settled bodies from overlapping. Targets mirror when play reverses.
Selection and the preset-scaled hold/release window are unchanged; markers can
still react early to a dummy-half dart. Nines retains ordinary play-the-ball
positioning; see [#618's rules sources and regression plan](618-marker-alignment.md).

| Preset | Line speed | Commits | Lanes | Markers hold | Every tackle | Stepped |
|---|---|---|---|---|---|---|
| **Slide** (default) | 5 m/s | 2 (3–4 when the line is broken) | normal | ×1.0 | — | — |
| **Rush** | 6.2 m/s (N13: was 6.5) | +1 | normal | ×0.6 | big hit +4%, bust +11% (Phase 3: was +5%) | +4% |
| **Compressed** | 4.5 m/s | — | pull ×1.1 toward the ball (N13: was ×1.4) | ×1.05 (N13: was ×1.2) | bust −2% (N13: was −4%), offload −3% | +3% (N13: was −2%; the open edges can be stepped) |

Two #322 options are built and measured but ship off: a Slide response to Expansive that
grows only when the Slide line out-fits the backs, and a Compressed edge bust that reads the
carrier's Speed over his tackler's (tuning §32, §34).

### Ball-watching (#1203)

When the ball goes to his man (an attacker catches an ordinary pass in open play;
not a kick, an offload, a set play or a carry the coach is steering), the line
defender marking him can be caught **ball-watching** (spec
`docs/specs/1203-ball-watching.md`). His marker is the free line defender ahead of
him nearest across the field, within 6 m: on his feet, not on his way back onside,
not just beaten, not the fullback and not a marker still held at the ruck. Nobody
in reach, nothing drawn; one man at a time. His **shortfall** is
`clamp((iqSafe − footyIQ) / iqSpan + tired × tiredness, 0, 1)`: 0 at footy IQ 70 on
fresh legs, 1 at footy IQ 30, and tired legs read like a duller head. His chance is
`chance × shortfall²`, so a footy IQ 60 man has a sixteenth of a footy IQ 30 man's.
One draw, from its own stream seeded from the match seed.

While he is caught (up to 2 s from the catch, scaled by the shortfall) he comes up
with the line but has drifted up to 4 m toward where the pass came from, off his
man; the hole is where he stood at the catch. The line still counts him as on his
man, so nobody is sent across in his place, and he makes no tackle (nor reads a lead
runner) until the lapse ends. The carrier runs straight at the hole, at full pace, and backs
himself (no pass or dummy at the line, no link pass in an open-side shift, no shift
on the last) until he is level with the man. When he gets
level within 4 m of the hole the man is caught out: BALL WATCHING!. The break itself
goes through the ordinary carry, step and tackle contest; a lapse adds no bust
chance of its own. It ends early if the carrier passes or loses the ball, or at a
tackle or stoppage. On by default; `lapse.on: 0` turns it off, and with it off
nothing is drawn and every match is as it was before it. Tuning: Ball-watching.

### 5.3 Who plays what
Rivals' styles follow from the nine they field (N11, tuning reference §28): a half with Big
Boot or Playmaker kicks and chases, quick backs go Expansive, a heavy pack grinds, a
contender with none of those goes All-out, the rest are Balanced; a strong pack rushes, a fit
line compresses, the rest slide. Re-read from the squad as it stands, not stored. A rival with too
few fit men for a nine (a strength-built sheet) keeps the old fixed style from club identity:
contenders (65+) Expansive / All-out / Balanced, mid-table Balanced / Kick-chase / Expansive,
strugglers Grind / Kick-chase / Balanced, with the defence from a second roll. The player's club plays Balanced / Slide
until the coach picks otherwise: since N11 the Lineup screen has a chip per attack and
defence preset, saved in the lineup (save v14) and carried on the team sheet. Mid-match coach calls
(#73) will override the preset for a set. Lab: **H / A** pickers per side for attack and
defence ("club" keeps the club's own), `#lab?hatk=grind&hdef=rush&aatk=…&adef=…`, and the
hint line names what each side is playing.

The original 12-seed × 2½-minute preset sample predates #465's Tight rebuild.
Tight now offloads heavily with a fitted strong pack; Expansive throws more cut-outs,
and Tight kicks long more often and steps less; Kick-chase kicks more and bombs more; All-out offloads 1.5× Balanced; Rush makes
15%+ more big hits but concedes more busts and steps than Slide.

### Signature play (#663)

**Posts charge** is the on-field prop's own call with Wrecking Ball II or III.
He asks dummy-half for a short ball on tackles 1–4 when the ruck is near the
posts and he is available and behind the ball. The call is available to both
sides once a half and takes the set's play. An eligible sheet play or an attack
instruction has priority. A prop using this signature does not need a playbook
entry.

The usual play roll sets whether he gets his line or has to tuck it up.
The short pass can be picked off or spilled. After a clean catch on the scripted
line the prop straightens toward the uprights, with a small bust and wrestle edge
for his first contact. Contact and grounding still use the live contest rules.

**As a special (#1580, [specials.md](specials.md)).** With `specials.on` 1,
Posts charge is the first of the specials. Each prop with Wrecking Ball II or III
(at most three specials on a sheet) has one a half. On the coach's own side in a
watched match it waits for his call: the COACH tray's Specials row shows the
prop's face, surname and the move, or greyed with why not ("tackles 1–4", "not
near the posts", "used"). A tapped special runs from the next play-the-ball where
it is legal and lapses unspent at a new set. If the coach never calls it, the prop
calls it himself by rule in the last quarter of each half. Rivals, skipped play
and matches with calls off use the rule whenever it is on, as before. The
player's card shows every time one fires, whoever called it, and a coach's call
gets a verdict on the COACH tag ("Posts charge: held up"). Who times it is recorded
in the match's call list (a `specials-held` or `specials-auto` marker), so replays,
Skip, saves and flag codes replay the same match. With `specials.on` 0 the rule
above runs untouched. Knobs: Tuning, Specials.

**Flat chat (#1581).** The Jets special, on Jets II or III, works through the same
path: the tray row, the card, the verdict and the rule. With the ball on tackles 1 to
4 and him out of the ruck, it fires at the next play-the-ball before the dummy-half
moves it: his tank fills at once, a blown tank clears, and his sprint drains it at
half rate for the rest of the set. The next play prefers his edge as Shift does, and
the dummy-half's pass on it goes to him (as a called Grubber finds the kicker). His
contacts for the rest of the set add 0.8 to the bust odds on their own roll: the first
one for Jets II, every one for Jets III (Leon, 17 Dec 2026: split by tier). It
came off on his line break, his try or 20 m on one carry ("Flat chat: gone, 42 m";
else "no room"). The rule calls it with the overlap on his edge or nobody within
12 m goal-side of him. Knobs: Tuning, Specials, Flat chat; the drain is also in §10a.

**The big one (#1582).** The Big Boot special, on Big Boot II or III. Called with the
ball from tackle 4 (as 40/20 is) until the kick is struck: the last-tackle kick is his,
the dummy-half's pass finding him as a called Grubber or 40/20 finds the kicker, and his
Big Boot counts double for that kick, the 40/20 reach included. It does not use the
set's coach call, so with a 40/20 call the kick reaches from deeper. It came off on
touch inside their 20, 45 m gained, a 40/20, a drop-out won or the ball regathered
("The big one: +50m"; else "their ball" or "no kick"). The rule calls it on the last
tackle from 40 m out or further. Knobs: Tuning, Specials, The big one.

**Line him up (#1582).** The Hitman special, on Hitman II or III, and the first called
in defence: the tray shows its row while the other side has the ball. It replaced Pick
his pocket (Pickpocket) on Leon's decision, 18 Dec 2026. Called before their set, it runs
from their next set to the end of the half; on his own square tackles his Hitman big-hit
bonus counts double at Hitman II and at Hitman III (Leon, 19 Dec 2026), on the contest's own roll. It
came off on a big hit of his ("Line him up: big hit!"; else "no big hit" at the break).
The rule calls it at the start of their set, never at the break. One live run a side:
once his has come off, another Hitman on the sheet may go. Knobs: Tuning, Specials, Line him up.

**The big one, calls inside 40 m (Leon, 18 Dec 2026).** The coach can't call The big one
closer than 40 m from their line, the distance the rule waits for; the tray says
"from 40 m out".

## 6. Readability (how it is shown)

**Play-the-ball (#1630, 2026-12-18, pending phone sign-off).** At ×1 the ruck
plays in real time. That gives a normal play-the-ball about 1.52 seconds from
tackle to release, up from 0.76 seconds. The other speeds are unchanged.
Sim timing stays the same. The quick play-the-ball's attacking edge (caught
short, revision 46) is in §8.1; its call is "up quickly — the line is short".

| Event | Pop-up | Extra |
|---|---|---|
| Step / fend / bust / offload | word + player surname over his head, 1.2 s | a bust is impact tier 2 (freeze, shake, dust); a clean line break shows LINE BREAK! (tier 1: 0.9 s eased slow-mo and the close-up, as do tries and 40/20s) |
| Big hit | BIG HIT! | 90 ms freeze, camera shake (same size on screen at any zoom), dust at the contact, crowd roar (impact tier 2, #631) |
| Intercept / strip | word + name | camera snaps to the ball |
| Signature play (#663) | POSTS CHARGE! + the prop's full name | The commentary credits a real bust, fend or try once per launch. |
| Repeat duel (#662) | Existing action pop-up and a short line linking the two players at their feet | A first win keeps the commentator's own line. A repeat names both players. The pair's second win holds the strip; a later repeat is an ordinary line. A repeat that lands on a tactic counter or any line already held is said after it. |
| Trait firing | "SIDESTEP II!" in the trait colour under the word | commentary names the trait; every on-field trait draws a cue on the pitch when it fires (N15.4, #654; `traitLayer.ts`, `sprintLayer.ts`; the player page's "You will see it as …" is each trait's `seen`): the fend's arm, the step's cut, Big Boot's wider trail, the Playmaker's line, the Wrecking Ball's drive, the Hitman's shock, **Offload King** an arc out the back of the tackle to the actual support receiver, **Razzle Dazzle** sparkles and a wobbling arc on the flick (offload event, whether or not it is later spilled), **Pickpocket** a spark on the carrier and a line to the thief (strip), **Poacher** the pass lane back to the passer and a spark at the thief (intercept; a read that misses emits nothing, so only the success shows), **Gambler** a lunge and a tumbling die, gold on the intercept and red on the `gamble` miss, **Hothead** a red temper mark and flare after a penalty against him, **Jets** a longer streak in the trait colour and dust laid by his stride while he sprints, **Brick Wall** a brick wall and a shock where a two-man tackle stops the carrier, **Last Line** a marker and ring on the last line's tackle of a runner who has beaten four of his defence, with a held frame (impact tier 2, only when the moment has no beat of its own), **Workhorse** a horseshoe on his third tackle of a set (counted in the view from tackle events, reset on any change of possession). Brick Wall, Last Line, Workhorse and Jets are never named by a sim event (the sim only moves odds, speed or drain), so their cues read the tackle or sprint plus the sheets' traits; nothing was added to the sim |
| Kick | type (BOMB!, 40/20!) | wide camera, trail |
| Try | existing banner (#82) | scorer's traits listed |
| Try-saving dive or ankle tap | TRY-SAVER! or ANKLE TAP! and the defender’s name | Tier 1 slow motion through the fall. The defending end celebrates. |
| Forced drop-out | DROP-OUT! at the grounding | The chase paid off. A routine 20 m restart keeps its dead-ball call. |
| Goal-line stand | GOAL-LINE STAND with the defending team | LINE HELD and a set count when the defence wins the ball back. The Lab calls the repeat set over the player. |
| Wrestle (§8.1) | bar over the carrier: fight left, green → yellow → red, a pip per man on him | BROKE FREE! on a late bust |
| Quick play-the-ball / legs gone | QUICK PTB! · COOKED! | slow rucks are commentary only |
| Ball-watching (#1203) | BALL WATCHING! + the defender's surname, over him, when a carrier gets level with him at the hole he left | commentary names him; the start of the lapse is in the lab's event feed only |

The Lab shows the play-by-play and a **per-5-minute stats strip** with tackles, breaks,
offloads, errors, kicks and tries. In a watched match the replay button can recall
a double, a change of lead, a repeat save or a defender scoring after saving a try.
At most one aside from the hill plays per half. The final minute and golden point
stay clear of banter. A late field goal can level the scores, put a side one up
or win it at the siren. In golden point, the small “Next score wins” reminder
takes over when the opening banner clears. Rebuilding a match on resume restores this memory without
offering old clips or announcing old scores. All of this uses completed plays and
a deterministic text choice independent of the match draws. See [PR #1284](https://github.com/ch-leon/nrl-sim/pull/1284).

Duels read the actual participants from events and follow player identity through
interchanges and both halves. The Lab rebuilds the tally from its history on a
seek, and a reconstructed career match hears the same prior events before live
play resumes. A new match starts the tally at zero. There is no contest modifier.

## 7. Balance targets (to verify in Phase 3)

Per full Nines match (two 7:00 halves), both sides combined, 60-rated teams:
tackles 117–163 · line breaks 10–19 · offloads 6–11 · errors 8–12 · kicks 16–25 ·
tries 4–7 · completion 70–80%. Stronger team wins ~70% at a 20-point rating gap.

The October tuning guardrails on neutral 60 v 60 matches are about 5–6 tries
and 0.20–0.30 grubber tries a match. Grubber repeat sets 0.05–0.30 and
drop-outs 0–0.15 are provisional bands, displayed by the harness (tuning §12).
The count bands are the 9:00-half bands ×7/9, rounded (2026-10-25). Completion is a
rate and stayed.
*Phase 3 (2026-10-19, assumed — needs Leon):* tackles, line breaks and kicks were first
set at 90–120, 8–14 and 12–18, a tackle every 9–12 s of game clock, slower than real
league (about 7.5 s). The sim plays a tackle every 5–7 s, and per tackle its line breaks
and kicks were already in the old bands; those three bands are scaled to its tempo
(×1.67 low, ×1.75 high) rather than slowing the game and re-tuning the legs.
Measured by the balance harness (`balance/README.md`): every report marks these bands,
and the standard plan re-runs on each match-code change to `main`.

For strategy counters (#465; Leon, 5 Nov 2026), neutral cell acceptance is a
paired **4–6 point win-share swing versus dormant**, with the matrix’s sign.
Flat preset controls versus Balanced/Slide use **42–58%**. A full-fit counter
(1.5 v 0.5) must swing **9 points or stronger** (9–12 nominal), holding Tight’s
independent rebuild on in both comparisons. Own-style fit remains capped at
four points, strong-pack Tight must offload six times a match, and every plan’s
15-plan round-robin average stays at or below 53%.

## 8. Fatigue — *implemented in F*

Every player has **legs**, an energy tank from 1 (fresh) to 0 (spent)
(`src/match/league/fatigue.ts`). It drains **0.0193% per metre run** (0.015% × 9/7:
the same share of a 7:00 half as 0.015% was of a 9:00 half), **0.77% / 0.51%** per
contact for carrier / tackler (0.6% / 0.4% × 9/7) and the wrestle's cost (§8.1); it
comes back **0.0257% a second** standing or walking (under 1.5 m/s) and **0.257% a
second** in a stoppage (after a try, before the restart). The sprint tank is not
scaled: a sprint is still a few seconds. Everything he spends is × his **drain rate**: 1.5 − Stamina/100, clamped 0.6…1.4
(Stamina 50 ×1, 80 ×0.7, 20 ×1.3), × 0.9 / 0.84 / 0.78 for Workhorse I / II / III.

| Legs | Top speed | Contest (§4.1) | Step |
|---|---|---|---|
| ≥ 40% | — | — | — |
| **Tired** < 40% | −10% | carrier −5% bust / fend / offload · tackler −5% big hit, +3% bust conceded | carrier −4%, tackler +2% |
| **Spent** < 20% | −20% | −10% / −10% · +6% | −8% / +4% |

A player going under 20% is announced once (**COOKED!**, "… is cooked"; renamed from GASSED! with F2, where gas is the sprint tank) until he
is back over 30%. Half-time and interchanges (BAK-207 2a, 2b) give legs back (§8.2).

**Tired markers and line speed (#656).** On an ordinary ruck, the dummy-half's
8% dart chance gains up to 18 percentage points based on the mean tiredness of
the available markers at the mark. A tired marker counts half as much as a
spent one. The read uses the existing dart roll and receiver commitment timing.
When that bonus turns a prospective pass into a dart, the popup and ticker
identify a tired marker. Manual play, called attack and the no-receiver carry
keep their usual decision paths.

The onside line's advance slows up to 8% with the mean tiredness of the men
eligible to advance in it. Markers, the fullback, committed tacklers and men who
still owe their retreat are outside the read. The existing defence presets,
10 m retreat and individual fatigue speeds still apply. Recovery revision 13.

Measured (8 seeds × 18 min, 60-rated sheets, on the old 9:00 halves): at Stamina 50 a side's average legs are
88 / 78 / 67 / 55 / 44 / 32% at 3 / 6 / 9 / 12 / 15 / 18 min — tired for the last two or
three minutes. Stamina 30 is tired from ~12 min and down to 20% at full time; Stamina 80
finishes on 61%. The drain and the recovery above are that curve ×9/7, so the same
share of a 7:00 half is about as tired.

### 8.1 The wrestle (Leon, 2026-10-17) — *implemented in F*
Contact is a **struggle**, Kairosoft-soccer style (`src/match/league/wrestle.ts`). The
contest (§4.1) is the opening roll; a *held* result starts the wrestle. A bar over the
carrier is the **fight** left in him, in seconds against one average man:
1.1 s × (1 + (Str − 50)/120 + (Sta − 50)/240) × (1 − 0.5 × legs lost), × 0.75…1.25 from
one roll (a Wrecking Ball who keeps driving: × 1 + 0.3/level). Each man in the tackle
drains it by his **hold** (1 + (Str − 50)/120, −40% when spent), summed and × **1 / 1.5 / 2**
for one / two / three men. The defenders have **grip**: the first man 1.3 s, each joiner
0.35 s more (× 1 + (Str − 50)/150 + (IQ − 50)/300, −40% when spent). Free defenders within
6 m come in to help; one reaching the carrier joins (three at most).

- **Fight gone → held.** The tackle is counted then ("… wraps up …", "(2 men)").
- **Grip gone first → BROKE FREE!** A late bust: the tacklers go down and sit out, the
  carrier bursts away. Rare between fresh, even sides; it is where strength mismatches
  and tired tacklers show.
- **Driven over the line** in the tackle → try, unless he is held up (below).
- **Metres after contact**: he drives forward at 1.5 m/s × fight left ÷ men on him.
- **Ruck speed** from how long it lasted: 5 ticks down at ≤ 0.35 s to 18 at ≥ 1.2 s (the
  old fixed 10 sits at ~0.65 s, the average). **QUICK PTB!** at ≤ 0.35 s, a "slow
  play-the-ball" line at ≥ 1.2 s. The big hit still resolves at contact (no wrestle, the
  old 10 ticks down).
- **Caught short** (#1630, Leon 18 Dec 2026: "give the attack a real edge after a quick
  play-the-ball while defenders are still retreating"; revision 46, *awaiting Leon's
  sign-off on the numbers*). After a quick play-the-ball, each defender still short of
  the 10 m line as the ball is played is noted with how far short he was (0–1 of the
  10 m). Until the next tackle, kick or restart, a tackle he makes adds
  `live.shortLineBust` (0.6) × that share to the break chance: he is still on his heels.
  No new dice. Normal and slow rucks are untouched (their men are a step short, if at all).
  400 seeds, even 60 v 60, 60 m field, the play straight after the ruck:

  | Ruck | Share | Middle defender back | Not yet 10 m back | Metres (off → on) | Line break (off → on) | Try (off → on) |
  |---|---|---|---|---|---|---|
  | Quick | 4% | 5.8 m | 74% | 6.19 → 7.93 m | 7.7% → 15.2% | 6.4% → 11.9% |
  | Normal | 91% | 7.6 m | 68% | 5.16 → 5.17 m | 9.0% → 9.0% | 6.8% → 6.7% |
  | Slow | 5% | 9.3 m | 42% | 5.18 → 5.05 m | 11.0% → 10.4% | 9.8% → 9.6% |

  A match: 4.15 → 4.21 tries, 21.4 → 21.8 points, 7.3 → 7.4 line breaks. Slow rucks
  already out-break normal ones by a little (a later, deeper ruck), before and after.
- **Legs**: carrier 1.03% per second per man on him, each tackler 0.77% a second (the 9:00-half rates × 9/7).
- Never longer than 3 s.

Measured (8 seeds × 18 min, Stamina 50): ~160 wrestles a match averaging 0.63 s; 20 held
by one man, 123 by two, 14 by three; 6.5 late busts, 10 quick and 4 slow play-the-balls.
Stamina 30 v 80: ~10 late busts a match.

Lab: **Legs** = fresh / last 10 min (38%, tired) / cooked (18%, spent),
`#lab?legs=late`; the label reads `legs 74/71%` (home / away average).

**Held up over the line** (#652 part 1 — *awaiting lab sign-off*). A carrier in contact
as he reaches the try line can be held up: no try. In contact means driven over in the
wrestle (the men in it), or carried over in open play with free defenders within
`heldUp.reachM` (2.5 m) of him (three at most). **Any defender on him at the line can hold
him up**: one roll, and only then. The chance starts at 75% for two average fresh men on a
carrier with no **drive** left (the share of his fight left in the wrestle, or of his top
speed in open play); +15% a third man, −15% a lone one; −30% × his drive; −2% per m/s he
is quicker than the first man (±6% at most, his momentum); +0.4 × (the men's average hold
− his own), which is Strength /120 less the legs each has lost (§8.1's `holdOf`); −10% a
level multiplier for a Wrecking Ball carrier, +10% for a Brick Wall among two or three men
(named on the pop-up); never above 80%. Two average men on a carrier at full pace, as quick
as the first man: 45% (47% if he is 1 m/s slower); one man on a carrier at 90% of his top
speed: about 33%.

*A lone tackler* (Leon's decision, 13 Nov 2026). The first rule let a lone tackler hold
him up only when the carrier had little drive left (at most 0.35), with the chance
starting at 60%. Two men seldom reach a carrier at the line in this sim (most tries are
scored with no defender or one within 2.5 m), so that rule gave a held-up in 3–8% of
five-minute matches. Leon chose to let any lone tackler contest, at the higher odds, so a
held-up is seen in a good share of five-minute matches. The first rule is still there by
override: `heldUp.oneManFight` 0.35 and `heldUp.base` 0.6.

*The restart.* The rules (NRL International Rules, held up in-goal): a play-the-ball 10 m
from the goal line, level with where he was held up, by the player held up, and the
tackle count goes on; held up on the last, a handover 10 m out there. The sim plays it
that way, through the touch restart's set piece (§4.4): the held-up counts as a tackle,
the other side retreats and he plays it 10 m out (at least 10 m in from touch); on the
last tackle it is a HANDOVER and the defending side plays it there with a fresh set. The
nearest existing cases were not used: a goal-line drop-out is the sim's restart for the
*defending* carrier held in his own in-goal and for a ball dead off the defence, and a
knock-on in the tackle is a turnover, the ball loose for the other side; neither is the rule for an
attacker held up, and a drop-out would hand the attack a fresh set for being stopped.
A held-up on the siren ends the half. Shown as **HELD UP!** over the first man (impact
tier 2: the freeze, the shake and the dust), a commentary line naming him, and the sim's
line naming every man in it. The defending fans rise and the attackers groan.
The same presentation cue drives crowd sound in the Lab and the match.
The defenders turn the carrier onto his back with the ball pinned above the grass.
That wrap stays in view for the normal half-second down time. Even on the last
or at the siren, the replay finishes the tackle without advancing the live clock
or changing who gets the restart.
Setting `heldUp.on` to 0 skips the roll. See Tuning §11.

Measured (`balance/plans/held-up.json`, 60 matches a row, 200 for the preset rows, two
2.5-minute halves; its variant "on, any lone tackler, base 0.75" is the default): 18–40%
of matches have a held-up (0.2–0.5 a match), for 0.1–0.3 fewer tries a match; the first
rule ("on" there) gave 3–8%. Those figures, and the first `standard.json` run (tries 2.0 → 1.8),
were taken before the last-tackle call (#650).

Re-measured on top of #687 (16 Nov 2026; `standard.json` off against on at the default, same
seeds, held up off playing exactly as main at 5b7d08c3): 20–30% of whole matches have a
held-up (0.2–0.4 a match; 30% of the late-legs stretch), every row's rise starred; tries
1.95 → 1.72 a match averaged over its 13 rows (0.0 to −0.5 a row; only Grind v Balanced's
−0.3 starred); completion inside its band in every row but stamina 30 v 80 on (71.2 → 69.1%,
not starred). The last-tackle shares do not move beyond luck in any row (even sides: kick /
run / pass 63 / 23 / 14% off, 63 / 22 / 15% on). The six preset rows, as points shares at
100 seeds both ways: Tight 56.5 → 57.0%, Expansive 41.8 → 42.0%, Kick-chase 46.2 → 45.0%,
All-out 53.0 → 54.2%, Rush 49.8 → 51.5%, Compressed 50.5 → 52.8%. Tight and Expansive are
outside 45–55% with held up off too (main as it is); at 400 seeds both ways the four attack
rows are all inside, off → on: Tight 52.8 → 53.7%, Expansive 46.9 → 48.2%, Kick-chase
47.0 → 48.8%, All-out 54.2 → 53.2% (no change starred).

**Cover tackle at the corner** (#652 — *awaiting lab sign-off*). Inside 28 m of the
line and 15 m of touch, the onside fullback can come across for a carrier running
forward with a clear lane. Inside the last 10 m, if the fullback comes within 2.7 m
from the side or behind, one roll decides the low dive. His chance rises with his
pace relative to the runner and falls at the end of his reach. A square-on hit uses
ordinary contact. A clean dive brings the runner down at the mark. A miss
puts the fullback on the turf and the carrier stays in open play, where he can
ground it himself. The tackle uses the ankle contact animation. Defence (Strength and Footy IQ) against
footwork (Speed and Handling) also affects the dive. A glancing ankle tap lets the
runner stumble forward 2 m before going down. If that would take him across the
line, only the clean dive can save it. Both saves count as one tackle. Tuning §11.

**Goal-line stands (#657, #806).** A side can start a run of consecutive fresh sets on the
opposition line when it plays the ball within 20 m of the try line, inclusive. Count a
six-again when the heel is played, a penalty tap or restart once it is taken, and a new
set after a regather, drop-out catch or turnover when the ball is secured. The same side
can extend its run by getting the kick back. A kick gathered over the try line can finish
the passage with a try. An ordinary tackle or the recovery of a loose pass by the same
side carries on the existing set.

Near the line the defence pinches in toward the ruck and spends more legs running and
in contact as the set count rises. The first set plays at ordinary width and effort, the
second applies half the change and the third and later sets use the full amount. Free
defenders tighten their line while markers, kick cover and the legal retreat keep their
jobs. The attacking side favours feasible forward pods and wide shifts, is more likely to
kick on the second-last tackle and gives a viable corner bomb more weight on the last.
Manual inputs, coach calls and set plays take precedence. If play backs out beyond the
20, the effects pause until the ball comes back.

The second fresh set gets one banner naming the defenders, a line of commentary and a
lift from the crowd. A turnover, strip, attacking error or hold on the last earns
**LINE HELD** with the number of sets defended. In 500 even games on the 60 m field,
171 had a stand under this rule, up from eight under the old three-set rule
([PR #1284](https://github.com/ch-leon/nrl-sim/pull/1284), 12 December 2026).
A try, strip, error, held-up ball, change of possession, goal attempt, fresh set outside
the 20 or the whistle ends the passage. A held-up ball still uses its ordinary tackle
count and restart. The harness reports stands that reach two sets and classifies one
ending per passage. `goalLineStand.on` 0 disables the mechanic and its telemetry.

### 8.2 Sprint, gas and getting legs back (Leon, 2026-10-18) — *implemented in F2*

F gave every player one bar, **legs**: full at kick-off, spent by running, contact and
wrestling, coming back only a little. Everyone also ran flat out all the time. F2 splits
effort into two bars so that pace is something a player *spends* (`src/match/league/gas.ts`):

- **Gas** (short-term): a small sprint tank. Sprinting empties it in seconds; jogging
  or standing refills it in seconds.
- **Legs** (long-term, F's bar): drains over the match and is the **ceiling** on gas.
  At 60% legs the gas tank only fills to 60%, and refills more slowly.

**Pace.** Speed maps to 6–9 m/s with a steeper middle: Speed 50 / 60 / 70
gives 7.2 / 7.8 / 8.4 m/s (was 7.5 / 7.8 / 8.1). Pace at 60 and the
6–9 m/s limits stay fixed; tuning §2 names `pace.extraPerStat`.
A player runs at **cruise**, 94% of his top speed, unless he is sprinting.
**Sprinting** is top speed (the Speed stat, 6–9 m/s) and burns gas. With the gas gone he
is **blown**: 75% of top speed until gas is back to a quarter, then cruise again. The
old break burst (×1.15 for 0.8 s) is retired: after beating a man the carrier simply
sprints (`gas.breakBurst` keeps the old burst for experiments; it made no difference).

**Second wind** (Leon, 18 Dec 2026): the moment he breaks the line his tank fills to his
legs and a blown tank clears (`gas.breakRefill`), and the base tank is 1.5 s, not 0.5 s.
Over 60 matches, breaks that ran dry fell from 25% to 8% and tries rose 4.22 → 4.50 a match.

**Who sprints.** Only when it matters, so the burst reads on screen:
- the carrier with space (nobody in his lane for 15 m), after a break, step or fend, or
  through the line;
- a committed defender closing the last 8 m, and every defender covering a broken line
  (the fullback included);
- kick and loose-ball chasers, and the catcher getting under a kick;
- support runners within 10 m of the carrier when he goes.

Everyone else cruises or holds position. A receiver runs onto an ordinary pass at
cruise and keeps his gas for the line.

| | Shipped | At Stamina 30 / 50 / 80 |
|---|---|---|
| Cruise | 94% of top speed | — |
| Gas tank | 1.5 + Stamina/18 seconds of sprint | 3.2 / 4.3 / 5.9 s |
| Second wind | a line break fills the carrier's tank to his legs and clears a blown one | — |
| Gas refill (cruising; ×1.5 standing) | full in 12 − Stamina/25 seconds | 10.8 / 10 / 8.8 s |
| Blown | 75% of top speed until gas is back to 25% | — |
| Legs as ceiling | gas max = legs; refill × (0.5 + 0.5 × legs) | — |
| Legs cost of running | per metre ×1.5 sprinting, ×0.9 cruising | — |
| Jets (replaces its burst) | gas tank × (1 + 0.4 × level multiplier) | I ×1.4, II ×1.64, III ×1.88 |

**Changed from the design, by measurement** (balance harness, 20–30 matches a row):
- Cruise **94%, not 88%.** Tries track cruise pace: the whole attack slows while the
  defensive line still rushes up at its preset speed. 88% gave 3.9 tries a match between
  even sides, 94% gives 5.0–5.5, 100% restores the pre-F2 7.2.
- The carrier needs **15 m of clear lane, not 6 m**, and receivers no longer sprint onto
  ordinary passes. At 6 m he sprinted off every play-the-ball (the line is 10 m away) and
  a third of all carries ran dry before contact.
- Support runners sprint **whenever the carrier does**, not only on a break, so they stay
  in reach for the offload.
- Cruising costs legs ×0.9 (not ×0.8) so a match drains as F did.

**What it produces** (tests and lab check):
- A **Speed 90 / Stamina 30** winger who breaks with a defender 2 m behind is run down
  inside 35 m by a **Speed 70 / Stamina 80** fullback; with **Stamina 70** he gets away
  (`tests/match/league/gas.test.ts`, the sim's own movement and gas).
- Measured over 30 full matches (standard plan): legs at full time 39% between even sides
  (F: 40%); about 16 carriers run dry a match, 36 when Speed 85 / Stamina 30 fliers play
  Speed 65 / Stamina 80 stayers; 1–2.6 run-downs a match.
- **The cost:** about two fewer tries a match than before F2 in every matchup (even sides
  7.2 → 5.0, still inside §7; Rush and Expansive matchups 4.5–4.7, just under it). Cruise
  pace is the lever (`gas.cruise`); left at 94% pending the Phase 3 balance pass.
- **N9.3 follow-ups:** attacking kicks (bomb, grubber, chip, cross-field) are chased at a
  sprint with the nearest winger joining, territory kicks at cruise; the defensive line
  moves up at its preset speed × cruise / 94%, so cruise can come down without the line
  outrunning the attack (0.88 now costs 0.3–1.1 tries a match, was 1.1+). Nothing beyond luck
  in the match counts (tuning reference §25).
- Fliers v stayers: the fliers break more (63 a match against 50 between even sides) but
  win 7% of matches, on 23% legs at full time to the stayers' 62%. Stamina stays decisive
  until half-time and interchanges give legs back.

**Shown as:** a speed streak behind anyone sprinting; a thin gas bar under the carrier
when he is sprinting or blown and under anyone sprinting at him (blue, yellow when low,
red when blown); **RUN DOWN!** when a carrier is caught from behind by a sprinting man
within 6 s of breaking; "has nothing left in the tank" in the commentary when a carrier
runs dry.

**Getting legs back** (rides with the features it belongs to):
- **Half-time** — *implemented in BAK-207 2a*: every player gets back **half of what
  he has lost** (40% → 70%), gas full (to his legs). Over whole matches even sides now
  end on about 52% legs instead of 35%, and stamina 30 v 80 on 36% / 69% instead of
  23% / 63% (tuning reference §13).
- **Interchange** — *implemented in BAK-207 2b* (#70): a benched player recovers **about
  6.4% a minute** (0.05 × 9/7), **up to 90%**, never back to fresh within a match. The
  old 5% a minute reached that cap across an 18-minute match; the higher rate reaches
  it across 14. Taken off at 40%, four minutes later he is back at about 66% (it was
  60% at 5% a minute). The coach's rotation (off / standard / heavy) swaps
  the most tired men after a try; with a standard bench even sides end on about 71% legs
  instead of 52%, and the Stamina 30 side against Stamina 80 on 60% / 71% instead of
  36% / 69%; on heavy rotation it wins one match in five instead of none (tuning
  reference §14).
- **Impact interchanges (#664).** A player coming off during a stoppage heads for his side’s bench. Once his replacement takes over, the outgoing player finishes the jog to his seat. Half-time changes happen in the sheds. A substitute gets two involvements per stint, shared across attack and defence. A carry counts after 2 m with the ball or on first contact. A legal tackle or assist counts once against that carry. A simple catch and pass preserves the allowance. A fresh runner gets a short pace burst and an edge on his first contact. A fresh tackler gets extra grip. The ordinary contact contest decides whether the carrier breaks through. **FRESH LEGS** and commentary identify the player when he uses an involvement. See tuning reference §14.
- **Stoppages** keep F's slow recovery.

**Stats, after F2:** Speed is how fast a player can go; Stamina is how long he can go
that fast and how soon he can do it again. That makes real archetypes: the flier who
makes the break but can't finish it, the workhorse who is never quick and never stops.

## 9. Delivery (each a PR with lab sign-off; order fixed, numbers negotiable)

| # | Mechanic | Doc section |
|---|---|---|
| A | Pop-ups + commentary for what already happens; lab event feed + stats strip | §6 |
| B | Contest v2: situation modifiers, Step, Strip, Intercept | §4.1–4.2 |
| C | Traits with levels in the data model and the sim, shown when they fire | §3 |
| D | Zone tactics and presets | §5 |
| E | Kick types, catches, scrambles — *shipped* (the bomb contest, the grubber race and scrambles, #99). Tuning §31 | §4.3–4.4 |
| F | Fatigue and the wrestle — *shipped* | §8 |
| F2 | Sprint and gas; legs as their ceiling — *shipped* (half-time shipped with BAK-207 2a, the bench with 2b) | §8.2 |
| F2+ | Sprint follow-ups (kick chase, line speed on cruise, lab legs bar, stamina knobs) — *shipped* (N9.3) | §8.2, §11 |
| N9.4 | Golden point: level at full time, 4 more minutes and the next score wins, in finals and knockouts and (since December 2026, #1202) every league round — *shipped*. A league round still level is a draw, a point each on the ladder; a final still level goes to the higher seed (or the saved tie draw) as before. Trials and exhibitions play none and can end level. On the cheap sim a level league round goes by a field goal to the side ahead before rounding (exactly equal stays a draw). Tuning §26, §24 | — |
| #656 | Dummy-half darts against tired markers and a slower advance for a tired line. Tuning §10 | §8 |
| N13.5 | A side's plan can change at half-time and after a try, by a rule the match opts into — *shipped* (off unless a side is named; N14 wires the rivals). Tuning §30 | §5 |
| #649.1 | The weighted receiver: the pass goes to one of the near-best options by weight, not always the best — *awaiting lab sign-off*. Tuning §5 | §4.2 |
| #650.1 | More options on the last: kick, run it or shift it wide by zone, style, the late score and who is on the field; the second-last's early kick leans the same way — *awaiting lab sign-off*. Tuning §6 | §4.4 |
| #650 | Attacking bombs can go to either winger's corner when the chase can reach it — *awaiting lab sign-off*. Tuning §6 | §4.4 |
| #650 | Dummy-half can give the last play to a free five-eighth or fullback. A chaser can force a drop-out off a grubber — *awaiting lab sign-off*. Tuning §6 | §4.4 |
| #660 | A clean long kick or bomb catch can be returned into a gap with two support runners. Tuning §6 | §4.4 |
| #659 | Offside advantage, with the referee signal and return to the original mark — *awaiting lab sign-off*. Tuning §17 | §4.5 |
| #652.1 | Held up over the line: any defender on a carrier in contact at the line can hold him up (a lone tackler too, Leon 13 Nov 2026); play-the-ball 10 m out, the tackle counted — *awaiting lab sign-off*. Tuning §11 | §8.1 |
| #652.2 | Inside the last 10 m the fullback can make a low cover tackle, clip the runner’s heels or miss — *awaiting lab sign-off*. Tuning §11 | §8.1 |
| #806 | A second straight set inside the 20 puts the defence under pressure. Holding out earns a call with the set count — *awaiting lab sign-off*. Tuning §11 | §8.1 |
| #653 | [The seeded audit](https://github.com/ch-leon/nrl-sim/pull/1284) covers sin bins, 40/20s, drop-outs, dummies and kicks for goal. Field goals and penalty goals keep their match conditions. | §4.4, §4.5 |
| #653 | An open-play carry can shape a pass and go itself. The nearest defender may bite or stay square. The ordinary tackle contest still applies — *awaiting lab sign-off*. Tuning §5 | §4.2 |
| #651 | Chasing late: a side behind in the last 90 s chips and chases from anywhere, passes, offloads and goes wide more, never kicks long on the last, kicks off short and taps instead of a goal that can't win it — *on (`chase.on` 1, engine revision 30); runs `20261210-045805-651-chasing-late-final`, `20261210-050228-standard`*. Tuning §6 | §4.4 |
| #1203 | A low footy IQ or tired line defender can be caught ball-watching when the ball goes to his man and leave a gap — *awaiting lab sign-off* (lapse.on). Tuning: Ball-watching | §5.2 |
| #329 | BIFF after a high shot, big hit or multi-defender wrestle. Both players serve the usual bin and the original penalty stands. An outright winner earns a momentum lift and one set of stronger carries. On for new career fixtures. The match clock pauses for up to ten seconds of play. Tuning §22 | §8.1 |
| #1326 | Grand Final Week reserves two opening returns for the prologue only. Live Nines scoring, golden point and seeded finals decider. Awaiting phone sign-off. Tuning §22 | §8.1 |
| #1580 | Specials 1/6: the coach calls Posts charge from the COACH tray's Specials row; uncalled, the prop calls it himself in the last quarter of a half, and rivals call theirs by rule. The player's card shows whenever one fires and a coach's call gets a verdict on the COACH tag. Match lab chips for both sides. Awaiting lab sign-off. Tuning: Specials | §5 Signature play |
| #1581 | Specials 2/6: Flat chat. A Jets II or III man's special fills his tank, clears a blown one and halves its drain for the rest of the set, and the next play prefers his edge. Came off: his line break, his try or 20 m on a carry. The rule calls it with room on his edge. Lab trait modes `jets2` / `jets3`. The dummy-half's pass finds him on that play, and his contacts add 0.8 to the bust odds: the first for Jets II, every one for Jets III (Leon, 17 Dec 2026: split by tier). Against a flat side Jets II comes off on 27% of coach calls and wins 63.5% (46.2% with specials off); Jets III comes off on 42% and wins 78.2%. 2% as first built. Strength signed off by Leon, 17 Dec 2026; awaiting lab sign-off. Tuning: Specials, Flat chat; §10a | §5 Signature play, §8.2 |
| #1582 | Specials 3/6: The big one (Big Boot II or III: the last-tackle kick is his with his Big Boot doubled; a 40/20 call goes with it) and Line him up (Hitman II or III, the first defending special: from their next set to the end of the half his Hitman big-hit bonus on his own square tackles counts ×2 at II and at III (Hitman III ×2 on Leon's decision, 19 Dec 2026; it was 1.1), and it comes off on a big hit of his; it replaced Pick his pocket on Leon's decision, 18 Dec 2026, and The big one refuses calls inside 40 m). Tray's defending row, cards, verdicts, What won it, lab trait modes `boot2` / `boot3` / `hitman2` / `hitman3`. Engine revision 42 → 43. With calls inside 40 m refused and a called one dropped and handed back if the last play-the-ball is inside 40 m, the big one comes off on 63.0% of firings at II and 72.3% at III when coach-called; rule-timed from 40 m, 60%. Line him up comes off on 57.1% (Hitman II prop), 63.2% (II hooker), 64.7% (III prop) and 71.3% (III hooker; the Hitman III figures are the ×2 row of the published sweep), over the 60% top and accepted; it neither fires nor arms at the break, and one live run a side at a time. Tuning: Specials, The big one, Line him up | §5 Signature play |
| #1583 | Specials 4/6: gear lends a trait. A gear item may carry `lend: { trait, level }`; while it is worn and worn in the wearer holds that trait at the gear's level, or one level above his own if higher, never above III. Applied in club code when the coach's sheet is built (`playerMatchSheet`, `kickoffRoster`), so the sheet carries the trait and no file under `src/match` imports gear. Kev's Last Pair (Rare) lends Big Boot II and comes from Kev's Specialist Session, a Stage 3a mission. A match with no lending gear worn is byte-for-byte the same sheet. No new dice, no new knob. Engine revision 41 → 42, because the coach's sheet now derives differently when lending gear is worn (#1582 may also bump from 41; whichever merges second takes the next number). No balance row yet (the passive Big Boot II is measured by the trait's own rows; the harness plan waits on #1582). The boots open The big one once #1582 merges | §3 Traits, §5 Signature play |
| #1584 | Specials 5/6: tiers on screen, Gold rival stars, The Go-Fasters. Trait levels I, II and III show as Common, Rare and Gold (the card design's frames) on trait chips, player cards, gear cards, the rival squad table and the special's card; no rule reads the tier. A rival club of strength 70 or more gives its best player one trait at III, from the club seed, saved with him. Rivals call their specials by rule (specials.ai.on 1). The Lineup lists both sheets' specials. The Go-Fasters (Gold, lends Jets III) is won with a played Open Cup final. Engine revision 44 to 45. Runs 20261219-094300-standard, 20261219-094905-specials-rival-rows: rival specials add about +3 points of win rate to a strong rival against a weaker side. Tuning: Specials | §3 Traits, §5 Signature play |
| #1585 | Specials 6/6: the match report's "What won it" (a special that came off, the trait credited most often) and "What cost it" (a rival's special that came off). A tally off the sim's own events (`MatchResult.whatWon`, in memory only): no dice, no new knob, the recorded events unchanged | §5 Signature play |
| #1630 | Caught short: after a quick play-the-ball, a defender still short of the 10 m line as the ball is played is easier to bust (`live.shortLineBust` 0.6 × how far short) until the next tackle. The play after a quick ruck: 6.2 → 7.9 m, 7.7% → 15.2% line breaks; 4.15 → 4.21 tries a match. Engine revision 44 → 45. Awaiting Leon's sign-off on the numbers. Tuning §3 | §8.1 |
| #1762 | Dummy-half cover: the nearest free teammate, forwards first, jumps in when the hooker has been tackled or won't be at the ruck in time — *awaiting lab sign-off* (`dhCover.on`). Tuning §3 | §4.2 |
| Morale | Each player's own morale moves his Handling and Footy IQ by up to 15% either way, after the rating spread. Nothing at 50. Card Week leaves it out. Engine revision 49 → 50. 15% signed off by Leon, 23 December 2026 (`#lab?hmor=30`). Tuning: Morale in the match | §2 |

Then BAK-207 Phase 2 (full match, scoring, halves) and Phase 3 (balance).

## 10. Decisions (Leon, 2026-10-17 / 18)
- Trait **names**: footy slang (§3).
- **Negative traits**: not straight negatives on generated players — **double-edged** ones
  that make a player brilliant some days and costly on others (§3.3). Injury Prone stays
  only on migrated saves.
- Presets: **separate attack and defence** presets (D, §5 — to be reshaped accordingly).
- Slow-motion on big moments: **keep it**.
- Fatigue (2026-10-18): F's single legs bar stays as the prototype; stamina being decisive
  is fine for now because **half-time and interchanges** will give legs back (§8.2).
- **Sprint and gas** (2026-10-18): two bars, gas for short bursts and legs as its
  ceiling; fast players with little stamina make breaks they can't finish (§8.2, F2).

## 11. Brainstorm backlog (not scheduled)
- **Coach calls during play** (Leon, 2026-10-17; extends #73). Presets are set at the
  breaks (kick-off, half-time, after a try); *during* play a small bar of chips lets the
  player influence the **next play only**: e.g. *Hit-up* · *Shift left* / *Shift right* ·
  *Kick early* · *Chip & chase* · *Rush* / *Hold* on defence. One call per set (or a
  cooldown) keeps it a nudge, not a joystick; the call shows as a pop-up when it happens
  and the stats strip could count calls that paid off. Needs the Phase 2 match screen.
- **Refinement pass** on everything shipped in A–D once Phase 2 gives full matches to
  measure against §7 (Leon: "we may need to refine it still, come back to it later").
- ~~**Sprint follow-ups**~~ and ~~**stamina knobs by name**~~: shipped in N9.3 (§8.2; the
  tuning reference §10 and §25, with a kick-chase run and a stamina sweep).
- ~~**A side changes plan at the breaks**~~: shipped in N13.5 (tuning §30). The rule
  is off unless the match names the sides, so the golden even match is unchanged.
  N14 decides which rivals use it.
- **§7 outliers for the Phase 3 pass**, measured with the standard plan: line breaks
  ~50 a match (target 8–14), offloads ~2 (8–14), tackles ~175 (90–120), and 70 v 50
  winning every match (target ~70%). Structural, not one knob; good harness work.
