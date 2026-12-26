// src/match/hoops/knobs.ts — every number the basketball match uses, in one table,
// registered by name with the shared knob registry (core/knobs.ts). The names are the
// rows of docs/specs/basketball-tuning.md: `shot.three`, `drive.blowBy`,
// `rebound.offence`. Percentages are written as the spec writes them (35 means 35%).
// Distances are metres, times are seconds; the sim turns seconds into ticks.
import { knobRegistry, type Overrides } from '../core/knobs';

export const HOOPS = {
  /** The stat every contest is measured from: the spec's numbers are for two 60-rated players. */
  stat: {
    baseline: 60,
    /** How much of a man's distance from the baseline shows in a match (1 is all of it): how often the better side wins. */
    effect: 0.33,
  },
  /**
   * The match (§2): how many quarters, and the safety net. Whoever holds the ball this
   * many seconds after his side last won it must shoot, whatever the clocks and the
   * weights say, so no set of knobs can make a possession that never ends.
   */
  match: { quarters: 4, possessionCap: 30 },
  /** The clocks (§2), seconds. O1 decides `quarter`: 120 or 180. */
  clock: {
    quarter: 120,
    shot: 12,
    /** What an offensive rebound sets the shot clock to. */
    shotAgain: 7,
    /** After a defensive foul the shot clock goes up to this if it was lower. */
    shotFoul: 7,
    /** In the last quarter a made basket stops the clock with this long or less to go. */
    stopLast: 60,
    /** The break between quarters, on no clock. */
    interval: 3,
    /** A level match plays periods of this long, s, until one ends with somebody ahead. 0: it stays level. */
    overtime: 60,
  },
  /** The tip-off (§2). The jump is each centre's Rebounding and height. */
  tip: {
    /** Points of the jump, %, per stat point of edge; it never passes `maxShare`. */
    perPoint: 0.5,
    maxShare: 85,
    /** Seconds the ball is in the air before it is tapped, and how high it goes. */
    toss: 0.9,
    peak: 3.4,
    /** The centres stand this far either side of it; the rest ring the circle this far out. */
    gap: 0.6,
    ring: 3.6,
  },
  /** The court (spec §2). x runs along the length, y across; home attacks +x. */
  court: {
    length: 28,
    width: 15,
    hoopIn: 1.575,
    threeArc: 6.75,
    threeCorner: 6.6,
    keyWidth: 4.9,
    freeThrowLine: 5.8,
    rimHeight: 3.05,
    centreCircle: 1.8,
    /** How far out of bounds a body may stand (the inbounder behind the baseline). */
    outside: 1,
  },
  /** Shot zones by distance from the hoop (§5.1). */
  zones: { rim: 1.5, short: 4, heave: 9 },
  /** Bodies. Top speed is spread from slowest to fastest by the Speed stat. */
  move: {
    slowest: 5.5,
    fastest: 7.5,
    accel: 10,
    /** Fractions of top speed for each job. */
    jog: 0.55,
    dribble: 0.6,
    guard: 0.85,
    /** Getting up or down the court, when a man is more than `runFrom` metres from his spot. */
    run: 0.85,
    runFrom: 5,
    drive: 0.95,
    crash: 0.9,
    /** Two bodies closer than this are pushed apart. */
    bodyRadius: 0.8,
    /** … this many times over each tick, so a man squeezed off one is not left inside another. */
    untangle: 3,
  },
  /** The lab's generated players (spec §3, O7's recommendation for hidden stats). */
  /** `numberPool`: shirt numbers are drawn from 1 to this; two sides share no number. `benchDrop`: a lab bench is rated this far below its starters. `built`: a lab squad built for a plan has this much more of what it asks for, and as much less of something else. */
  sheet: { spread: 5, hiddenLow: 35, hiddenHigh: 50, numberPool: 55, benchDrop: 5, built: 20 },
  /** Height bands by position, cm (§3.1). */
  heights: {
    pg: { low: 178, high: 191 },
    sg: { low: 185, high: 198 },
    sf: { low: 193, high: 203 },
    pf: { low: 198, high: 208 },
    c: { low: 203, high: 216 },
  },
  /** Height in contests: each 5 cm is worth this many stat points as the match plays them, so `stat.effect` does not shrink it (§3.2). */
  height: { pointsPer5cm: 0.8, reference: 200 },
  /** The shot (§5.1). Open make %, by zone, for two 60s of equal height. */
  shot: {
    rim: 76,
    short: 53,
    mid: 48,
    three: 43,
    corner: 45,
    heave: 12,
    /** Points of make % per point of Shooting (Finish at the rim) from 60. */
    perSkill: 0.5,
    /** Nearest defender within `near` m: −nearPenalty; within `tight` m and set: −tightPenalty. */
    near: 2,
    nearPenalty: 8,
    tight: 1,
    tightPenalty: 16,
    /** A defender moving slower than this (m/s) is set. */
    setSpeed: 1.5,
    catchBonus: 3,
    dribblePenalty: 3,
    latePenalty: 5,
    /** Late: released with less than this left on the shot clock (or in the quarter), s. */
    lateUnder: 2,
    /** A shot within this long of the catch, with no drive, is catch-and-shoot. */
    catchWindow: 1.2,
    floor: 2,
    ceiling: 95,
    /** The gather before release, and the flight: base seconds plus seconds per metre. */
    gather: 0.35,
    flightBase: 0.55,
    flightPerM: 0.06,
    releaseLift: 2.4,
    /** The arc above the straight line from hand to rim: base plus per metre. */
    arcBase: 0.8,
    arcPerM: 0.18,
  },
  /**
   * Rim protection and blocks (§5.7). A contested shot is blocked this often, %, by where it is
   * taken, plus per point of the defender's Interior defence (and height) over the shooter's skill.
   */
  block: {
    rim: 12,
    short: 6,
    jumper: 1,
    perPoint: 0.25,
    max: 45,
    /** Inside short range each point of his Interior defence from 60 takes this off the make %. */
    interior: 0.4,
    /** The defence recovers this share of blocks, %. */
    recovered: 60,
    /** The ball comes down this far away, m, spread this many degrees either side of back where it came from, in this long, s. */
    outMin: 1.5,
    outMax: 4,
    spread: 70,
    time: 0.6,
  },
  /**
   * Fouls (§5.8). The drive's and the reach's are shares of their own contests
   * (`drive.foul`, `drive.charge`, `steal.reachFoul`); the rest are here.
   */
  foul: {
    /** A contested shot at the rim, or a contested jump shot, is fouled this often, % … */
    rim: 18,
    jumper: 2,
    /** … and a fouled shot still goes in this often, % ("and one"). */
    andOne: 25,
    /** A contested rebound: the side that lost it fouls the man who won it this often, %; men of both sides within this of it, m. */
    rebound: 5,
    reboundM: 3,
    /** From a side's this-many-th defensive foul in a half, each one is `bonusShots` free throws. */
    bonusAt: 4,
    bonusShots: 2,
    /** A man is out of the match on this many (O2). */
    out: 4,
    /** One foul short of out he plays it safe: this much less often does he foul a shot, a drive or on a reach, %. */
    careful: 40,
  },
  /** A full top home court (a sheet's `homeEdge` of 1; less in step): points of make % on its side's shots, and off the visitors' free throws. */
  home: { shot: 0.6, free: 5 },
  /** Free throws (§5.8): made `base` + `perShooting` × Shooting, %. */
  free: {
    base: 50,
    perShooting: 0.4,
    /** In the last `clutchTime` s of the match, within `clutchMargin` points, plus this per point of Hoops IQ from 60. */
    clutchPerIq: 0.2,
    clutchTime: 60,
    clutchMargin: 3,
    /** He shoots once everyone is on his spot, or after `lineUpBy` s; then he bounces it for `settle` s. */
    lineUpBy: 5,
    arrive: 0.5,
    settle: 1,
    /** After one that is not his last, the ball comes back off the rim to a team-mate at the lane in this long, s, this far from his spot, m. */
    returnTime: 0.7,
    returnM: 0.8,
    /** Where they stand, metres in from the baseline and across from the middle: the shooter, behind the line … */
    shooterDepth: 6,
    /** … the two low men (defence), the two beside them (offence) and the third defender, along the key … */
    laneAcross: 2.95,
    lowDepth: 2.1,
    midDepth: 3.5,
    highDepth: 4.9,
    /** … and the rest beyond the three-point line, the offence nearer the middle. */
    backDepth: 9.2,
    backOffence: 2.2,
    backDefence: 4,
  },
  /**
   * Legs (§9), 0 to 100. What they cost, a second of game clock, for a man of 60 Stamina:
   * being out there, running (× the square of his speed over his top speed), guarding
   * the ball, and crashing the glass or boxing out.
   */
  legs: {
    stand: 0.06,
    run: 0.32,
    guardBall: 0.1,
    crash: 0.18,
    /** Each point of Stamina under 60 costs this much more (0.05 is 5%), between these. */
    perStamina: 0.05,
    minRate: 0.4,
    maxRate: 1.8,
    /** Back, a second of game clock on the bench; and for everyone at a quarter break and at half-time. */
    bench: 0.5,
    quarterBreak: 4,
    halfTime: 10,
    /** Tired starts below this, and is complete at 0. */
    fresh: 85,
  },
  /** What a man with no legs left loses; one half way there loses half. */
  tired: {
    /** Top speed, %. */
    speed: 20,
    /** Points of make %, by zone. */
    rim: 7,
    two: 12,
    three: 18,
    /** Points of Perimeter defence, and how much of his contest on a shot, %. */
    defence: 20,
    contest: 40,
    /** Reaches at a look, and fouls at a reach, points of % more. */
    reachRate: 6,
    reachFoul: 15,
  },
  /** Gas (§9), 0 to 100: a sprint's worth. */
  gas: {
    /** Running faster than this fraction of his top speed empties it by `drain` a second; slower fills it by up to `refill`. */
    sprintAt: 0.75,
    drain: 11,
    refill: 10,
    /** Below this he slows, by up to `slow` % with none left. */
    lowAt: 40,
    slow: 12,
  },
  /** The rotation (§6.3). Seconds are game clock. */
  rotation: {
    /** The three presets: a starter's planned stint, and his rest. */
    tight: { stint: 240, rest: 30 },
    standard: { stint: 130, rest: 55 },
    deep: { stint: 80, rest: 70 },
    /** Each point of Stamina over `fitFrom` (as played) makes a man's stint this much longer (0.03 is 3%). Nobody's is shorter: a less fit man comes off when his legs say so. */
    perStamina: 0.03,
    fitFrom: 54,
    /** At most this many planned changes (rests and returns) a side on one whistle. */
    atOnce: 2,
    /** To a minutes plan, a change is due when a place is this far ahead of it or behind, s. */
    swing: 20,
    /** … and a man on the bench goes back this long before his minutes are up, s: the next whistle is a while off. */
    early: 22,
    /** Off with legs below `off` when a man `fresher` points fresher is there; a starter is back once his are over `back`. */
    off: 45,
    back: 75,
    fresher: 15,
    /** This many fouls in the first half sits a man until the break. */
    halfFouls: 2,
    /** This far ahead or behind with this long left, the bench finishes it. */
    blowoutMargin: 13,
    blowoutTime: 60,
    /** Otherwise the starters are on for the last of the match, from here. */
    finish: 60,
    /** Choosing a replacement, each position away from his own counts as this many points of overall. */
    perPosition: 6,
  },
  /** Hurt, he gets about at this share of his speed until he can be replaced (§13). */
  hurt: { pace: 0.5 },
  /** Making a change: at the scorer's table, `fromHalf` m from half-way and `out` m past the line, `apart` m between men. */
  subs: { fromHalf: 2.4, apart: 1.1, out: 0.7, reach: 0.8, by: 6 },
  /** The drive (§5.2). Outcome shares, %. */
  drive: {
    /** No drive with less than this on the clock, s: it takes that long to come to anything. */
    leaves: 2.2,
    blowBy: 22,
    contained: 53,
    pullUp: 10,
    stripped: 3.6,
    foul: 7,
    charge: 2,
    /** Points of blow-by share per point of Drive over Perimeter defence (taken from contained). */
    perPoint: 0.7,
    /** Points of the stripped share per point of Handling under the defender's Perimeter defence. */
    strippedPerPoint: 0.15,
    /** Seconds from the first step to the outcome showing. */
    reveal: 0.6,
    /** How far a contained drive gets, and the stall before the next look. */
    containedStep: 1.5,
    stall: 0.7,
    /** A contained drive has stalled once this close to where it was headed. */
    arrive: 0.5,
    /** A blow-by finishes this close to the hoop, or after `finishBy` seconds. */
    finishAt: 1.4,
    finishBy: 1.6,
    /** A blow-by heads for a point this far from the hoop; a helper steps up this far out. */
    layupAt: 0.9,
    helpAt: 1.3,
    /** Does a helper leave his man? Base %, plus points per Hoops IQ from 60. */
    helpBase: 60,
    helpPerIq: 0.5,
    /** With help come, the driver kicks it out to the helper's man this often, %, plus per Passing from 60. */
    kickBase: 55,
    kickPerPassing: 0.5,
  },
  /**
   * The ball-handling error (§2: travelling, a double dribble or a lost dribble, one
   * turnover). Rolled as a drive starts: base %, less per point of Handling over 60.
   */
  handle: { error: 1.5, perHandling: 0.15 },
  /** The pass (§5.3). Completion % by length; failures split deflected / intercepted / thrown away. */
  pass: {
    short: 99,
    medium: 98,
    long: 95,
    shortM: 5,
    longM: 10,
    /** A defender this close to the line of the pass is in the lane. */
    laneM: 1,
    /** The men this close to either end are guarding it, not the lane. */
    endM: 1.5,
    lanePenalty: 4,
    /** An on-ball defender this close pressures the passer. */
    pressureM: 1.2,
    pressurePenalty: 2,
    perPassing: 0.3,
    /** Nobody within `clearM` of either man and nobody in the lane (an outlet, most inbounds): this %. */
    clear: 99.5,
    clearM: 2,
    /** An inbound or an outlet: Man does not press the back court (M4's Press will), so it is nearly always caught, %. */
    backCourt: 99,
    deflected: 50,
    intercepted: 35,
    thrownAway: 15,
    /** A basket within this long of the catch, with no drive, is assisted, s. */
    assistWithin: 2,
    /** Ball speed m/s and the arc in metres. */
    speed: 12,
    arc: 0.5,
    /** A deflected pass is touched this far along its way (0 to 1) … */
    touchFrom: 0.35,
    touchTo: 0.85,
    /** … and a thrown-away one flies at most this far past its man. */
    overthrow: 6,
  },
  /**
   * The alley-oop (§5.3): a pass thrown up at the rim for a man on his way in, who finishes it in the
   * air. Thrown instead of a plain pass this often, %, when he can meet it within `within` m of the hoop,
   * at least `from` m from the passer, with nobody waiting within `room` m of there; more for a taller man and a better
   * finisher, and less for a poorer passer.
   */
  lob: {
    chance: 71,
    perCm: 0.8,
    perFinish: 1,
    perPassing: 1,
    within: 1.5,
    from: 3,
    room: 1,
    /** He can be there in time at this share of his top speed. */
    pace: 0.75,
    /** It goes over the defence, so nobody jumps it, but it is harder to throw: this much off its completion, %. */
    penalty: 8,
    /** Its speed over the floor, m/s, and its arc, m. */
    speed: 8,
    arc: 1.4,
    /** He is above everyone when he catches it: this much on the make %. */
    finish: 8,
  },
  /** Steals (§5.7): reaching on the ball and jumping a passing lane. */
  steal: {
    /** At each look the handler takes, his man reaches this often, %, plus per point of Hoops IQ under 60. */
    reachRate: 3,
    reachPerIq: 0.1,
    /** Only from this close, m. */
    reachM: 1.2,
    /** A reach wins the ball, or fouls; per point of Perimeter defence over Handling. */
    reachWin: 6,
    reachFoul: 15,
    reachPerPoint: 0.1,
    /** How often a receiver's man jumps the lane, %, and how often that wins it. */
    jumpRate: 3,
    jumpWin: 18,
    jumpPerPoint: 0.2,
    /** After a miss he is out of the play this long, s: his man is open. */
    outFor: 1.2,
  },
  /** A ball nobody has (§5.7): the first man there takes it; a near tie is one roll by Speed. */
  loose: {
    tie: 0.2,
    /** How far a deflected ball bounces, m, and how long it takes. */
    bounceMin: 1,
    bounceMax: 3,
    time: 0.6,
    reach: 0.8,
    gatherBy: 1.5,
  },
  /** The fast break (§5.9): after a steal, or a rebound that comes off long. */
  fastBreak: {
    /** A defensive rebound this far from the hoop is a long one, m. */
    longM: 2.4,
    /** With numbers, how often they run, %. */
    push: 90,
    /** Each man who lost the ball is caught flat this often, %, less per point of Speed over 60 … */
    caught: 58,
    perSpeed: 0.5,
    /** … and then stands this long, s. */
    caughtFor: 1,
    /** A runner reaches the hoop within this of the ball, s; at most this many run. */
    trail: 0.8,
    runners: 3,
    /** The pace of the ball, and of everyone else, as fractions of top speed. */
    pace: 0.95,
    chase: 1,
    /** The lanes: runners this far either side of the hoop line, and the finish as a drive's. */
    laneM: 3.5,
    /** With a defender in the way and a runner open, he gives it up this often, %. */
    dump: 65,
    /** Not finished after this long, they pull it out and set up. */
    giveUp: 5,
  },
  /** The rebound (§5.6). */
  rebound: {
    /** Offence wins this share at 60 v 60, %. */
    offence: 26,
    /** Points of offence share per point of rebounding edge (best near man each side). */
    perPoint: 0.3,
    /** A man loses this many rebounding points per metre from where the ball comes down. */
    perMetre: 4,
    /** Inside position (boxed out) is worth this many points. */
    inside: 5,
    /** Within a side, a man's weight falls by e for each this many points behind the best claim. */
    falloff: 17,
    /** The offence's share never goes below or above these, %. */
    minShare: 3,
    maxShare: 85,
    /** The carom: how far off the rim it comes, base plus per metre of shot distance; spread in degrees; time in the air. */
    caromBase: 1,
    caromPerM: 0.25,
    caromMax: 5,
    caromSpread: 50,
    caromTime: 0.7,
    /** The winner gathers within this reach. If he has not got there `gatherBy` seconds after it lands, a team-mate who has takes it. */
    reach: 1,
    gatherBy: 1.5,
    /** Nobody of his side there after this long, s: the nearest of them has it anyway. */
    giveUp: 4.5,
    /** A defender boxing out stands this far from his man, toward the hoop. */
    boxOut: 0.7,
    /** Crashers head for a point this far from the hoop, on their own side of it. */
    crashAt: 1.8,
    /** A carom never lands nearer a line than this. */
    inBounds: 0.3,
  },
  /** The ball handler's choices in the half court. Weights, not shares. */
  decide: {
    /** Seconds after a catch before the first look. */
    firstLook: 0.15,
    /** After an offensive rebound, the first look comes this soon. */
    putBackLook: 0.35,
    shoot: 1,
    pass: 1,
    drive: 0.93,
    /** The point guard looks for the others first: his own shots (not at the rim) and drives are times this. */
    lead: 0.3,
    /** Passes the offence wants before a shot; below it shooting is scaled by `early`. */
    passesWanted: 2,
    early: 0.35,
    /** A shot's appeal grows with expected points to this power … */
    evPower: 3.5,
    /** … times the offence's taste for the zone (§6.1's Balanced; M4's presets move these). */
    rim: 1.75,
    short: 0.44,
    mid: 0.42,
    three: 0.44,
    /** No drive within this far of the hoop. */
    driveFrom: 4,
    /** With this long or less on the shot clock (or in the quarter), he shoots. */
    forceAt: 1.4,
    /** Set down with nothing on, he looks again after this. */
    again: 0.3,
  },
  /** Playing the clock (§5.10), seconds and points. */
  endgame: {
    /** With no more on the game clock than the shot clock and this, the last shot is theirs, and they hold it … */
    spare: 2,
    /** … until this long is left, unless they are more than this far behind in the last quarter. */
    lastShot: 5,
    holdBehind: 2,
    /** Ahead in the last this-many seconds of the match they run the shot clock down to `leadShot`. */
    leadFrom: 45,
    leadShot: 6,
    /** Holding it, he looks up this often. */
    look: 1,
    /** Behind in the last this-many seconds they take the first good shot, and bring it up at this pace. */
    hurryFrom: 45,
    hurryPace: 0.9,
    /** Three or more behind in the last this-many seconds, the taste for a three, and for anything else, is times this. */
    threeFrom: 30,
    three: 3,
    two: 0.35,
    /** Behind by no more than `foulBehind` in the last this-many seconds, the defence fouls, if waiting would leave it less than `foulSpare` after the shot clock. */
    foulFrom: 24,
    foulBehind: 8,
    foulSpare: 4,
    /** He has to be this close, m, and the man to have had the ball this long, s. */
    foulM: 1.6,
    foulAfter: 0.5,
  },
  /**
   * The offence's plans (§6.1). `rim` to `three`: its taste for each zone, times `decide`'s. `drive`, `post`, `screen`,
   * `cut`: how often, times the usual. `caught`: points of % on a cutter's man losing him. `passes`: more wanted before a shot, and `early`: how readily he shoots before
   * that, times the usual. `push`: points of % on running a break when it is on, and `boards`: how often an ordinary rebound is run
   * too, %. `pace`: bringing it up, times the usual. `loose`: points of % on losing the dribble. `glass`: points of % on offensive rebounds.
   * `gaps`: points of make % on its shots off the catch against a defence that is all zone (a Zone's `zone` is its share of that): the ball moves until the zone does not.
   * `run`: points of make % for each point of the shooter's Speed over 60 (as played), on a break, or on a jump shot taken before the passes the offence wants: quick men get away early.
   */
  offence: {
    /** Post-ups and drives, and the ball at the rim. */
    inside: { rim: 1.35, short: 1.3, mid: 1, three: 0.6, drive: 1.25, post: 2, screen: 1, cut: 1, caught: 0, passes: 0, early: 1, push: 0, boards: 0, pace: 0.92, loose: 0, glass: 3, gaps: 0, run: 0 },
    /** The reference. */
    balanced: { rim: 1, short: 1, mid: 1, three: 1, drive: 1, post: 1, screen: 1, cut: 1, caught: 0, passes: 0, early: 1, push: 0, boards: 0, pace: 1, loose: 0, glass: 0, gaps: 0, run: 0 },
    /** Drive and pass out for threes. */
    perimeter: { rim: 0.9, short: 0.7, mid: 0.7, three: 1.5, drive: 1, post: 0.4, screen: 1, cut: 1, caught: 0, passes: 0, early: 1, push: 0, boards: 0, pace: 1, loose: 0, glass: -2, gaps: 0, run: 0 },
    /** Runs every rebound and shoots early. */
    gun: { rim: 1, short: 1, mid: 1, three: 1, drive: 1, post: 1, screen: 0.6, cut: 1, caught: 0, passes: 0, early: 1.6, push: 10, boards: 60, pace: 1.25, loose: 4, glass: 0, gaps: 0, run: 0.6 },
    /** Passes, cuts and screens until somebody is free. */
    motion: { rim: 1, short: 1, mid: 1, three: 1, drive: 0.9, post: 1, screen: 1.3, cut: 2.3, caught: 23, passes: 2, early: 1, push: 0, boards: 0, pace: 1, loose: 0, glass: 0, gaps: 6, run: 0 },
  },
  /**
   * The defence's plans (§6.2). `onBall`, `offBall`, `sag`: how far off their men they stand, and how far they
   * sag, times `defence`'s. `zone`: how far each is drawn from his man to his place in the zone, 0 to 1. `drive`: points
   * for the man on the ball against a drive, `help`: points of % on help coming, `caught`: points of % on losing a cutter, `pass`: points of % on a pass getting there, `read`: points of % off it for each pass this trip has already had over two, `shift`: points of make % on a shot off the catch for each of those, `quick`: points of make % on a jump shot, or any shot on a break, taken before the offence has had the passes it wants (`decide.passesWanted`): the defence is still strung out,
   * `inside`: points of make % off a shot at the rim or from short range, `size`: points more off one it contests for each point of the contesting man's Strength over 60 (as played), `cutter`: points of make % on one at the rim off the catch, `post`: points for the man guarding a post-up, `flat`: points of % on being caught
   * up the floor by a break,
   * `glass`: points of % on the offence's rebounds. `over` to `hedge`: shares on a screen (§5.4), and `reads`: does Hoops IQ move them. `reach`: reaching on the
   * ball, times the usual. `pickUp`: where the ball is picked up in the back court, m, and `trap`: 1 when a second man
   * comes at it there; `beaten`: how often they are run past at half-way, %. `legs`: what running costs, times the usual.
   */
  cover: {
    /** Each has a man. */
    man: { onBall: 1, offBall: 1, sag: 1, zone: 0, drive: 0, help: 0, caught: 0, pass: 0, read: 0, shift: 0, quick: 0, cutter: 0, inside: 0, size: 0, post: 0, flat: 0, glass: 0, over: 50, under: 20, switch: 20, hedge: 10, reads: 1, reach: 1, pickUp: 3, trap: 0, beaten: 0, legs: 1 },
    /** Packs the key: two up top, three across the back. */
    zone: { onBall: 1, offBall: 1, sag: 1, zone: 0.5, drive: 22, help: 35, caught: -15, pass: -0.5, read: 0, shift: 1, quick: 3, cutter: 5, inside: 9, size: 1.2, post: 25, flat: 33, glass: 1, over: 0, under: 100, switch: 0, hedge: 0, reads: 0, reach: 0.7, pickUp: 3, trap: 0, beaten: 0, legs: 0.85 },
    /** Picks up the whole floor. */
    press: { onBall: 0.9, offBall: 0.8, sag: 0.7, zone: 0, drive: 0, help: 0, caught: -45, pass: 0, read: 6, shift: -2, quick: 2.5, cutter: -2.5, inside: 0, size: 0, post: 0, flat: 0, glass: 0, over: 40, under: 10, switch: 10, hedge: 40, reads: 1, reach: 1.8, pickUp: 1, trap: 1, beaten: 12, legs: 2 },
  },
  /** The coach's calls (§8). Shares and tastes are × the plan's; `trips` is how many possessions a call lasts. */
  call: {
    timeout: { lasts: 7, legs: 3, overtime: 1, advanceFrom: 24, advanceTo: 8.5, fromHalf: 5, inFrom: 1.6, ring: 0.9 },
    inside: { trips: 1, rim: 1.8, short: 1.6, mid: 0.6, three: 0.25, drive: 1.5, post: 3 },
    three: { trips: 1, rim: 0.7, short: 0.5, mid: 0.5, three: 2, drive: 1, post: 0.3 },
    pace: { trips: 3, push: 25, boards: 80, early: 1.6, pace: 1.25 },
    press: { trips: 2 },
    double: { trips: 3, drive: 40, post: 40, reach: 3 },
    clear: { trips: 1, drive: 1.5, space: 40, edge: 30, passes: 3, pass: 0.7 },
    hold: { trips: 1, from: 40, until: 3 },
    foul: { trips: 1, from: 60 },
    /** The rival coach: what makes him call. Points, and seconds left. */
    coach: { run: 8, answer: 5, lastTimeout: 30, reach: 3, foulReach: 8, foulFrom: 20, holdFrom: 18, holdBehind: 2, chase: 8, hot: 9 },
  },
  /**
   * Who guards whom (§6.2). A coach the match plays for answers a man with `hot` points in the half when a change is this many
   * points `better`, `left` being the share of what is lost on the other man that he counts. `bite`: points of make % off a contested shot for each
   * point the man put on him defends better than his own, up to `most`; in full on a man `starAt` points above his five, and in step below that. `double`: a second man on one of theirs all match, as `call.double` does it but softer.
   */
  matchup: { bite: 1.3, starAt: 3, most: 10, hot: 5, better: 1, left: 0.5, double: { drive: 20, post: 20, reach: 1.5 } },
  /** The zone's five places, m from the baseline and across, by position; it slides across by this share of how far the ball is from the middle. */
  zoneSpots: {
    pg: { depth: 5, across: -1.8 },
    sg: { depth: 5, across: 1.8 },
    sf: { depth: 2, across: -2.8 },
    pf: { depth: 2, across: 2.8 },
    c: { depth: 2.4, across: 0 },
    slide: 0.35,
  },
  /** The press in the back court: a second man waits this far off the ball, m, until it is in play; the ball reached at this often, s; whoever is run past stands this long, s; and the handler's edge in Handling moves `beaten` by this much a point. */
  /** `cover.*.read` and `cover.*.shift` count each pass of a trip after this many. */
  coverFrom: { passes: 2 },
  press: { wait: 2.5, every: 0.8, flat: 1.4, perPoint: 0.8 },
  /**
   * The screen (§5.4): a big man sets one on the ball handler's man, who fights over it, goes under it,
   * switches with the screener's man, or has him step out at the ball (hedge). Then the screener rolls to the rim.
   */
  screen: {
    /** How often the handler calls for one, as a weight beside his other choices; once a set, from at least `from` m out. */
    weight: 0.7,
    from: 5,
    /** Places from this one up (0 is the point guard) set them: the two big men. */
    bigs: 3,
    /** He needs this much shot clock left after the longest it can take, s; and looks this long after using it, s. */
    leaves: 2,
    look: 0.45,
    /** The screener stands this far from the man he screens, and is set when he is within `near` of there, or after `by` s. */
    stand: 0.9,
    near: 0.7,
    by: 1.8,
    pace: 0.9,
    /** Going under a shooter of this Shooting (as played) or more is the mistake: each point of the defender's Hoops IQ over 60 (as played) moves this much of that share to going over, up to `iqMax`. */
    shooter: 61.5,
    perIq: 1,
    iqMax: 15,
    /** Over: he is a step behind, worth this many points to the drive. */
    overDrive: 12,
    /** Under: he comes back up from this far off, this long later, s. */
    underM: 2.8,
    underFor: 0.7,
    /** Hedge: the screener's man is out of the play this long, s, and this near the ball, m. */
    hedgeFor: 0.9,
    hedgeM: 1.6,
    /** Otherwise the roller is ahead of his man this often, %. */
    rollOpen: 25,
  },
  /**
   * The post-up (§5.5): a man with his back to the basket within `from` m of it, Post against Interior
   * defence. The outcomes are shares of 100.
   */
  post: {
    weight: 0.5,
    from: 5.5,
    /** Each point of Post (and height) over the defender's Interior defence adds this share to his appetite for it, %. */
    perPoint: 3,
    shoots: 45,
    passes: 25,
    resets: 10,
    fouled: 12,
    loses: 8,
    /** Each point of his edge moves this much from giving it back and losing it to shooting. */
    edge: 0.7,
    /** The shot is this much better, %, and he backs his man down for this long, s, and this far, m. */
    bonus: 6,
    time: 1,
    step: 1,
    pace: 0.35,
    /** He needs this much clock left after it, s. */
    leaves: 1,
  },
  /**
   * Set plays (§7), for a side with plays on its sheet. `call`: how often a trip that comes to a set runs one, %, and `dead`:
   * the same from a sideline inbound.
   */
  play: {
    call: 35,
    dead: 65,
    /** Not started with less than this on the clock, s; given up with less than `quit`. */
    needs: 5.5,
    quit: 2.2,
    /** The pace into the line-up, and of a man running his route. */
    line: 0.85,
    pace: 0.95,
    /** They are lined up when everyone who matters is within `arrive` m of his spot, or after `setBy` s. A step that has not come to anything after `stepBy` s is over. */
    arrive: 1,
    setBy: 1.4,
    stepBy: 2,
    /** An off-ball screen leaves the runner's man behind this often, %, plus per point of (Speed and Hoops IQ) over his Perimeter defence; he stands this long, s. The runner is off it this near the screener, m. */
    screened: 32,
    /** A second screen for the same man is expected: this much less, points of %. */
    again: 9,
    perPoint: 0.5,
    lag: 1.1,
    offAt: 1.5,
    /** How much of what the defence's plan does about a cutter it does about a man coming off a screen, 0 to 1. */
    cover: 0.4,
    /** The man popping out loses his own man this often, %. */
    popped: 55,
    /** The post man seals his defender this often, %, plus per point of his edge; and is worth this many points to the post-up. */
    sealed: 70,
    perEdge: 2,
    sealEdge: 14,
    /** Going at his man with the side cleared, points to the drive; and with the floor spread, points of % off help coming. */
    alone: 52,
    /** Coming off a play's screen, points to the drive on top of `screen.overDrive`: the floor was set for it. */
    drawn: 42,
    spread: 40,
    /** A shot at the rim or from short range that a play made, not off a lob, is this much better, %. */
    look: 15,
    /**
     * How well it suits the five (`suitOf`): each point of what its man is picked on, over `suitFrom` more than the five are worth on
     * average, is points of % on its screen, seal or pop, and points to its drive. No more than `suitMax` either way counts.
     */
    suit: 2.2,
    suitDrive: 3,
    suitFrom: 1,
    suitMax: 10,
    /** Each time they have seen it this match, points of % off a screen or a seal, and points off the drive; no more than `knownMax` times count. */
    known: 5,
    knownDrive: 1.5,
    knownMax: 5,
    /** Left alone by a man going under the screen, the handler shoots when it is worth at least this, points; otherwise he drives. */
    takes: 1.1,
    /** The man it is for, and the big man, are followed this much closer than others off the ball (1 is no closer). */
    follow: 0.45,
    /** Broken down, they look again after this, s. */
    reset: 0.3,
  },
  /** The basket cut: off the ball, a man runs to the rim and is hit if he is open (§4). */
  cut: {
    /** At the start of a set and at each catch, one goes this often, %. */
    chance: 45,
    /** His man is caught watching the ball this often, %, plus per point of (Speed and Hoops IQ) over Perimeter defence … */
    caught: 40,
    perPoint: 0.5,
    /** … and stands this long, s. */
    lag: 0.8,
    pace: 0.95,
    /** He cuts to this far from the hoop, waits there this long, and clears out. */
    toM: 1,
    hold: 0.5,
    /** How often the handler waits for a cut that is on its way, as a weight beside his other choices. */
    wait: 1.5,
  },
  /**
   * The offence's spots in the half court, metres in from the attacked baseline and
   * across from the middle: four out (top, both wings, a corner) and the centre on the block.
   */
  spots: {
    pg: { depth: 8.8, across: 0 },
    sg: { depth: 6.4, across: 5 },
    sf: { depth: 0.9, across: -6.9 },
    pf: { depth: 6.4, across: -5 },
    c: { depth: 2.6, across: 2.6 },
    /** On a shot, the men who do not crash drop this much further out. */
    getBack: 2.5,
  },
  /** The ball in a hand: held this far in front of the body and this high; a pass is caught this high. */
  ball: { handReach: 0.35, carry: 1, catchLift: 1.2, floor: 0.12, hop: 0.6 },
  /** Man-to-man (one defender per attacker, between his man and the hoop). */
  defence: {
    onBall: 1,
    offBall: 3,
    /** Off the ball, a defender sags toward the hoop by this per metre his man is from the ball, up to `sagMax`. */
    sagPerM: 0.05,
    sagMax: 0.45,
    /** Off the ball a defender is never more than this fraction of the way from his man to the hoop. */
    halfWay: 0.5,
  },
  /** Bringing it up. */
  bringUp: {
    /** The ball handler's pace, as a fraction of his top speed. */
    pace: 0.75,
    /** The half-court set starts when the handler is this close to his spot, or after `maxTime`. */
    arrive: 1.5,
    maxTime: 7,
    /** The outlet after a defensive rebound waits this long. */
    outletAfter: 0.6,
    /** The point guard comes this far toward half-way for the outlet. */
    outletM: 5,
  },
  /** The inbound after a made basket. */
  inbound: {
    /** Seconds for a made basket to drop through the net to the floor. */
    netDrop: 0.4,
    passAfter: 0.4,
    setBy: 2.5,
    /** Picking the ball up, and being on a spot. */
    reach: 0.6,
    arrive: 0.5,
    /** The inbounder stands behind the baseline (negative depth); the point guard comes to meet it. */
    outDepth: -0.6,
    outAcross: 1.5,
    receiveDepth: 4,
    receiveAcross: -1.5,
    /** After a whistle the ball goes to the sideline: the official has it there in this long. */
    whistle: 1,
    /** The sideline spot is never nearer a baseline than this, and this far out; the man meets it this far in. */
    sideMin: 3,
    sideOut: 0.6,
    sideIn: 3.5,
    /** Fetching the ball never takes longer than this. */
    fetchBy: 4,
  },
};

export type HoopsKnobs = typeof HOOPS;

const registry = knobRegistry(HOOPS, { hint: 'docs/specs/basketball-tuning.md' });

/** The least a knob may be, where a smaller number would break the match rather than bend it. */
export const KNOB_MIN: Readonly<Record<string, number>> = {
  // Two sides of ten who share no number.
  'sheet.numberPool': 20,
  'foul.out': 1,
  'legs.fresh': 1,
  'move.untangle': 1,
  'match.quarters': 1,
  'match.possessionCap': 1,
  'clock.quarter': 1,
  'clock.shot': 1,
  'clock.shotAgain': 1,
};

/** Problems with a set of overrides, one line each: unknown names, and values under a knob's least. */
export const checkHoops = (over: Overrides): string[] => [
  ...registry.check(over),
  ...Object.entries(KNOB_MIN).flatMap(([path, min]) => (over[path] !== undefined && over[path]! < min ? [`${path}: at least ${min}`] : [])),
];
/** Apply overrides; returns the way back. Throws, changing nothing, when `checkHoops` finds a problem. */
export const applyHoops = (over: Overrides): (() => void) => {
  const errors = checkHoops(over);
  if (errors.length) throw new Error(`Bad tuning:\n  ${errors.join('\n  ')}`);
  return registry.apply(over);
};
/** Every knob and its current value. */
export const listHoops = (): { path: string; value: number }[] => registry.list();
