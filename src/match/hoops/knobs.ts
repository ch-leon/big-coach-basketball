// src/match/hoops/knobs.ts — every number the basketball match uses, in one table,
// registered by name with the shared knob registry (core/knobs.ts). The names are the
// rows of docs/specs/basketball-tuning.md: `shot.three`, `drive.blowBy`,
// `rebound.offence`. Percentages are written as the spec writes them (35 means 35%).
// Distances are metres, times are seconds; the sim turns seconds into ticks.
import { knobRegistry, type Overrides } from '../core/knobs';

export const HOOPS = {
  /** The stat every contest is measured from: the spec's numbers are for two 60-rated players. */
  stat: { baseline: 60 },
  /** How long a lab match runs (M1 has no clock: a number of possessions). */
  match: { possessions: 20 },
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
    drive: 0.95,
    crash: 0.9,
    /** Two bodies closer than this are pushed apart. */
    bodyRadius: 0.8,
  },
  /** The lab's generated players (spec §3, O7's recommendation for hidden stats). */
  /** `numberPool`: shirt numbers are drawn from 1 to this; two sides share no number. */
  sheet: { spread: 8, hiddenLow: 35, hiddenHigh: 50, numberPool: 55 },
  /** Height bands by position, cm (§3.1). */
  heights: {
    pg: { low: 178, high: 191 },
    sg: { low: 185, high: 198 },
    sf: { low: 193, high: 203 },
    pf: { low: 198, high: 208 },
    c: { low: 203, high: 216 },
  },
  /** Height in contests: each 5 cm is worth this many stat points (§3.2). */
  height: { pointsPer5cm: 4, reference: 200 },
  /** The shot (§5.1). Open make %, by zone, for two 60s of equal height. */
  shot: {
    rim: 62,
    short: 44,
    mid: 40,
    three: 35,
    corner: 37,
    heave: 12,
    /** Points of make % per point of Shooting (Finish at the rim) from 60. */
    perSkill: 0.4,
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
  /** The drive (§5.2). Outcome shares, %; M1 folds stripped, foul and charge into contained. */
  drive: {
    blowBy: 22,
    contained: 53,
    pullUp: 10,
    stripped: 6,
    foul: 7,
    charge: 2,
    /** Points of blow-by share per point of Drive over Perimeter defence (taken from contained). */
    perPoint: 0.5,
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
  /** The pass (§5.3). Completion % by length; failures split deflected / intercepted / thrown away. */
  pass: {
    short: 97,
    medium: 93,
    long: 85,
    shortM: 5,
    longM: 10,
    /** A defender this close to the line of the pass is in the lane. */
    laneM: 1,
    lanePenalty: 8,
    /** An on-ball defender this close pressures the passer. */
    pressureM: 1.2,
    pressurePenalty: 5,
    perPassing: 0.2,
    deflected: 50,
    intercepted: 35,
    thrownAway: 15,
    /** Ball speed m/s and the arc in metres. */
    speed: 12,
    arc: 0.5,
    /** A tipped pass (M1's stand-in for every failed pass) reaches its man this much later, s. */
    tipDelay: 0.5,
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
    falloff: 6,
    /** The offence's share never goes below or above these, %. */
    minShare: 3,
    maxShare: 85,
    /** The carom: how far off the rim it comes, base plus per metre of shot distance; spread in degrees; time in the air. */
    caromBase: 1,
    caromPerM: 0.25,
    caromMax: 5,
    caromSpread: 50,
    caromTime: 0.7,
    /** The winner gathers within this reach, or after `gatherBy` seconds at most. */
    reach: 1,
    gatherBy: 1.5,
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
    drive: 1,
    /** Passes the offence wants before a shot; below it shooting is scaled by `early`. */
    passesWanted: 2,
    early: 0.35,
    /** A shot's appeal grows with expected points to this power. */
    evPower: 3,
    /** No drive within this far of the hoop. */
    driveFrom: 4,
    /** M1 has no shot clock: the handler shoots, late in the clock, after this long in the half court. */
    forceShot: 10,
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
    /** In the back court the ball handler's man picks him up this far off. */
    pickUp: 3,
    /** Off the ball a defender is never more than this fraction of the way from his man to the hoop. */
    halfWay: 0.5,
  },
  /** Bringing it up. */
  bringUp: {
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
  },
  /** Where the first possession starts: the offence spread up its back court, each defender a step goal-side. */
  start: { depth: 6, step: 2, across: 3, markGap: 2 },
};

export type HoopsKnobs = typeof HOOPS;

const registry = knobRegistry(HOOPS, { hint: 'docs/specs/basketball-tuning.md' });

/** Problems with a set of overrides, one line each. */
export const checkHoops = (over: Overrides): string[] => registry.check(over);
/** Apply overrides; returns the way back. */
export const applyHoops = (over: Overrides): (() => void) => registry.apply(over);
/** Every knob and its current value. */
export const listHoops = (): { path: string; value: number }[] => registry.list();
