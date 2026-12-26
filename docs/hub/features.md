# Features

Last updated: 2026-12-25

What is in the basketball game today. The rugby league game's list, up to the point the
two games parted, is in [nrl-sim](https://github.com/ch-leon/nrl-sim/blob/main/docs/hub/features.md).
What comes next is on the [roadmap](roadmap.md).

## The club

- **A League career, start to finish.** Three leagues of eight clubs: Local, Championship and
  Premier. New clubs start in Local. A finals title opens the next league. Seasons, finals, the
  off-season and the next season all run, with saves that carry over.
- **An opening that starts with a match.** Name the club, see the Tin Shed, tap Play Week and coach a short
  first match at home. Mick says what a call is at the first stop, once. Then two more guided taps: build an
  Outdoor Court and sign a player ([#101](https://github.com/ch-leon/big-coach-basketball/issues/101)).
- **Squads of 10 to 12.** Point guard, shooting guard, small forward, power forward and centre. Every
  player has a height and six stats: Speed, Strength, Stamina, Handling, Shooting and Hoops IQ.
- **Facilities** on the club grounds, with an Outdoor Court, Weights Room, Film Room and more, three
  levels each.
- **A home court that grows with the club**, from the Tin Shed to the School Gym, the Leisure Centre and
  The Arena. Home games are played in it, in front of the crowd you drew. Away games are in the
  other club's court.
- **Drills, kit bag, missions, mini missions, sponsors, outreach days and supporters** from the club
  loop, in basketball words.
- **Weekly event cards**: 52 basketball stories about the building, the squad and the town, each with two or
  three answers, and a word from Mick. None comes round twice in a season.
- **Recruiting, contracts, the salary cap, staff, the board and club finances.** Salaries are set so a squad
  of 12 presses against the cap. Signing a free agent costs half a year's wage up front. A new career on
  Normal opens with $90,000.
- **The Open Cup**, open to all 24 clubs. The club from the lower league hosts, so Arena sides have to visit the Tin
  Shed. Beat a club from a higher league and it is a giant-killing: 60 more supporters and the front page. Cups you
  win stand in the corner of your home court.
- **The Concrete Classic**, a free 3x3 in Week 2. Send four men and pick Inside, Outside or Fast, or stay home. They come
  back with XP and heavy legs, and a title brings 60 supporters.
- **The All-Star weekend**, week 16: send a man in the league's top eight to the dunk contest or the three-point
  shootout and coach him through it.
- **Pre-season trial games** before the league. No draws anywhere: tied games go to overtime.
- **Season averages, league leaders and awards night.** Every player in your league has a season on record, rivals included.

## Match day

- **Pick a starting five and a bench of five**, an offence (inside, balanced, perimeter, run and gun or
  motion) and a defence (man, zone or press).
- **Share out the minutes.** Matchday ▸ Minutes has a starter, a backup and one bar for each position.
  Slide the bar, tap two men to swap them, take a preset, or tap "Do it for me". Each man shows the legs he
  is likely to finish on. The match plays to it, give or take tired legs, foul trouble
  and a blowout ([#94](https://github.com/ch-leon/big-coach-basketball/issues/94)).
- **Plans that beat plans.** Shooting, running and ball movement beat a zone, a zone smothers a side that
  goes inside, running beats a press and a press upsets ball movement. Each is worth about 4 to 6 wins in
  100. A press costs tired legs.
- **Watch the match from the club**, in both clubs' colours, or skip to the end. Skipped, simulated
  and watched matches use the same engine and give the same result.
- **Box score** after every match, with points, rebounds, assists, steals, blocks, threes, turnovers
  and fouls for each player.

## The match itself

Its features are in the [match spec](../specs/basketball-live-match.md) and can be watched on their
own in the [match lab](https://ch-leon.github.io/big-coach-basketball/#hooplab).

## Not in the game

Card Week, Roguelite, one-on-one challenges, Grand Final Week and the BIFF fights came out with the
rugby league match. So did weather, draws and match specials, and rugby league's set plays.
A career from the rugby league game does not open here.

## Recently added

- **A 3x3 before the season.** Week 2 has the Concrete Classic: eight clubs, three quick games and a short report. It is a run for
  the men who don't get one ([#109](https://github.com/ch-leon/big-coach-basketball/issues/109)).
- **Recruit by need.** Recruit says the two things your side is shortest of against the clubs in your league:
  shooting, size, ball handling, defence at the rim or depth, each with its number and its place. Every free
  agent shows what he adds there, whose minutes he takes, any promise signing him would break, and
  whether he suits the plan you play
  ([#107](https://github.com/ch-leon/big-coach-basketball/issues/107)).
- **Set plays for every club.** Take up to three of the six into a match on Matchday ▸ Game plan, where each says whether it suits
  your five. Call a timeout and you can pick the one to run next. Every rival has plays of its own
  ([#123](https://github.com/ch-leon/big-coach-basketball/issues/123)).
- **The Cup has some bite.** The club from the lower league hosts, a win over a club from a higher league makes the front
  page and brings 60 more supporters, and the cups you win stand in your home court
  ([#108](https://github.com/ch-leon/big-coach-basketball/issues/108)).
- **A home crowd that helps.** Your side shoots a touch better at home, and visitors miss a few more free throws. The bigger and fuller the
  court, the more it helps: a full Arena is worth about 2 more wins in every 100 matches. The same goes for rivals at their place
  ([#87](https://github.com/ch-leon/big-coach-basketball/issues/87)).
- **Two import spots.** Your scouts now list imports: better and taller than the usual free agents, 15% dearer, and
  signed one season at a time. No squad can hold more than two, rivals included. Recruit, Squad and a rival's
  page show the count and who has the spots, and a better Scout Office lists more of them. A career already
  going gets them when its next season starts
  ([#105](https://github.com/ch-leon/big-coach-basketball/issues/105)).
- **Juniors who might grow.** About half of the men who arrive aged 17 to 19 have height still to come, up to 10 cm.
  The card shows a range that is always true, and a better Academy narrows it. They grow between
  seasons and are done by 21. Men already in a career keep their height; new juniors can grow
  ([#106](https://github.com/ch-leon/big-coach-basketball/issues/106)).
- **Matches are easier to play on a phone.** Every button in a match is big enough for a finger, and none hides under the
  home bar. With the phone set to reduce motion, sparks, trails and the jumping crowd stop too. There are fewer
  short hitches when everyone moves at once ([#43](https://github.com/ch-leon/big-coach-basketball/issues/43)).
- **Matches open in Highlights.** About a minute and a half, stopping for you at the breaks and once a half when they are
  on a run. Full match and Result only sit beside it, and your choice is kept. Play Week no longer stops for a decision that can
  wait or a mission offer running out; both are still marked on the dock ([#100](https://github.com/ch-leon/big-coach-basketball/issues/100)).
- **Timeouts and coach's calls, in the match.** A timeout stops the clock, rests legs a little, ends a run and lets the
  coach change his plan and five. Eight calls, from *Go inside* to *Foul to stop the clock*, lean on the next few possessions. One button
  beside the court holds them all. The Coach's Office sets how many both coaches get, and the rival's coach uses his. Highlights stop
  for you at each break and once a half when they are on a run, then show what your call did ([#97](https://github.com/ch-leon/big-coach-basketball/issues/97)).
- **Who guards whom.** Put your best defender on their star, on the Game plan or in a timeout, and he scores less: the bigger
  the star, the more it matters. The man your stopper leaves gets an easier night. You can keep two men on one of theirs, and the rival's coach may move his stopper on to
  your hot man ([#112](https://github.com/ch-leon/big-coach-basketball/issues/112)).
- **Promised minutes and moods.** You sign or renew a man as a Starter, a Rotation man or a Prospect. A bigger role
  costs less and wants more of the match. Keep the promise or his mood drops, and he asks more next time.
  Minutes warns you before you break one
  ([#96](https://github.com/ch-leon/big-coach-basketball/issues/96)).
- **The rotation board.** Matchday ▸ Minutes: who backs up whom, and how long each man plays. The match plays to it:
  over many matches a man averages within half a minute of what you set. Tired legs, foul trouble, injuries and
  blowouts still come first ([#95](https://github.com/ch-leon/big-coach-basketball/issues/95),
  [#94](https://github.com/ch-leon/big-coach-basketball/issues/94)).
- **Rivals change their plan when they are losing.** A club that is 8 or more points down at a break comes out
  with its other plan, and the commentary says so. A level 3 Film Room tells you what it will be before the tip
  ([#90](https://github.com/ch-leon/big-coach-basketball/issues/90)).
- **Men get hurt in the match.** A hurt man limps until play stops, goes off and is replaced, and the
  result says who it was and when. The other clubs' matches, which nobody watches, now end with the
  scores and upsets a real match would give. Your own side can also
  change plan at a break; the club has no screen for that yet
  ([#93](https://github.com/ch-leon/big-coach-basketball/issues/93)).
- **The All-Star weekend.** In week 16 a man in the league's top eight may go to the dunk contest or the
  three-point shootout. You pick every dunk from three, or where the money rack goes and how fast he shoots, with
  the odds in words. Win for supporters, morale and a line on his record. He misses a Cup game that week
  ([#110](https://github.com/ch-leon/big-coach-basketball/issues/110)).
- **Shot chart.** The match report, and the match lab's full-time card, show every shot of the match on a half court: a dot went
  in, a cross missed. Pick a side or one player, and read how they shot from each part of the floor
  ([#32](https://github.com/ch-leon/big-coach-basketball/issues/32)).
- **Season stats and awards night.** A player's page shows his season averages and shooting percentages. SEASON has a
  Leaders tab: the league's best in points, rebounds, assists, steals and blocks, the rival clubs' men beside yours.
  After the grand final, awards night names six winners, one at a time, with the numbers that won it
  ([#111](https://github.com/ch-leon/big-coach-basketball/issues/111)).
- **Tired men, a real bench and slow motion.** Tired players stand with their hands on their knees and trudge
  back. The bench is the five who are really off the court, and they walk on and off when you change them.
  A shot for the lead in the last minute, or on the buzzer, plays in slow motion with the camera close; the 🎬
  button turns that off ([#28](https://github.com/ch-leon/big-coach-basketball/issues/28),
  [#27](https://github.com/ch-leon/big-coach-basketball/issues/27),
  [#30](https://github.com/ch-leon/big-coach-basketball/issues/30)).
- **One good signing shows.** A starter 20 points better than the man he replaces is worth 4 to 7 more wins in 100,
  whatever his position. The ball finds the better shooter more often, a fitter man stays on longer, and
  a better stat shows in a man's own box score
  ([#92](https://github.com/ch-leon/big-coach-basketball/issues/92)).
- **The Monday back page.** Every career match report opens with a headline and a few sentences on the
  match, every one of them true. The match lab has it too, on the full-time card's Paper tab
  ([#39](https://github.com/ch-leon/big-coach-basketball/issues/39),
  [#149](https://github.com/ch-leon/big-coach-basketball/issues/149)).
- **Light singlets keep their colour.** They take dark numbers, so a yellow side reads as yellow
  ([#134](https://github.com/ch-leon/big-coach-basketball/issues/134)).
- **Small fixes.** The season review's Season button always closes it, and See all changes is about this game
  ([#145](https://github.com/ch-leon/big-coach-basketball/issues/145),
  [#136](https://github.com/ch-leon/big-coach-basketball/issues/136)).
- **Two sides anyone can tell apart.** When two kits are too close, for colour-blind players too,
  the visitors change, in the lab and in your club's matches. The lab's clubs now wear their own colours
  ([#41](https://github.com/ch-leon/big-coach-basketball/issues/41)).
- **Matches read better on a phone.** Both sides' names show whole on the scoreboard, a dunk
  and its AND ONE! are one call, the dunk reel plays when it opens, and the highlights always have
  the basket that won an overtime
  ([#64](https://github.com/ch-leon/big-coach-basketball/issues/64),
  [#82](https://github.com/ch-leon/big-coach-basketball/issues/82),
  [#66](https://github.com/ch-leon/big-coach-basketball/issues/66)).
- **The club game is on the web.** The [public site](https://ch-leon.github.io/big-coach-basketball/) opens the
  club game, and the match lab and dunk reel keep their own links
  ([#103](https://github.com/ch-leon/big-coach-basketball/issues/103)).
- **Club life speaks basketball.** Every sponsor, mission, mini mission, outreach day and piece of gear
  now reads as basketball: Buzzer FM is the local radio, the club that finishes first wins the Top of the
  Ladder Shield, and Dunks & Duds and Kev's Last Pair have basketball shoes in their pictures
  ([#99](https://github.com/ch-leon/big-coach-basketball/issues/99)).
- **Rival clubs with a way of playing.** The 23 clubs in the three leagues are the Bin Chickens, the
  Road Trains and the rest, each with a named coach, an offence, a defence and a rotation it keeps all
  season, and a squad picked to suit. You learn how a club plays by meeting it, or from a level 2
  Film Room. Lose a finals match or a close one and that club can become your main rival, and the game keeps
  the score between you. Careers already going get the new clubs' names
  ([#90](https://github.com/ch-leon/big-coach-basketball/issues/90)).
- **Your club plays basketball.** A new career starts with basketball players, plays a whole season of
  basketball matches you can watch, and rolls into the next one
  ([#85](https://github.com/ch-leon/big-coach-basketball/issues/85)).
- **The home court has four levels.** Each has its own building on the grounds and its own arena on
  match day, with folding chairs in the Tin Shed and spotlights in The Arena
  ([#86](https://github.com/ch-leon/big-coach-basketball/issues/86)).
- **Every building level does something you notice.** Bigger drills, a sharper scout report, fresher
  legs after a big game and your sponsors' signs beside the court, and each Build card says what the next
  level changes ([#88](https://github.com/ch-leon/big-coach-basketball/issues/88)).
- **Drills look like basketball.** The Shooting Cage has a hoop, the Stairwell is the home court's stand, the
  film is of a basketball play, and up to five of your players are in the picture
  ([#89](https://github.com/ch-leon/big-coach-basketball/issues/89)).
