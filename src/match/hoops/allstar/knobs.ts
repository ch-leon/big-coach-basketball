// src/match/hoops/allstar/knobs.ts — every number the All-Star contests are decided by
// (docs/specs/basketball-all-star.md), listed in docs/specs/basketball-tuning.md. A table of
// their own, not part of HOOPS: nothing here can move a match.
import { knobRegistry } from '../../core/knobs';

export const ALLSTAR = {
  /** Men in each contest. */
  field: { men: 4 },
  dunk: {
    rounds: 2,
    /** His dunking is Strength with Speed, this much of it Strength. */
    strength: 0.5,
    /** A man of this dunking has the chances and scores below; each point over it adds `chanceSlope` and `scoreSlope`. */
    par: 70,
    chanceSlope: 0.002,
    scoreSlope: 0.06,
    /** The chance a dunk goes down, and what the five judges give it out of 50, by how hard it is. */
    easy: { chance: 0.95, score: 41 },
    mid: { chance: 0.76, score: 44 },
    hard: { chance: 0.46, score: 47 },
    /** No dunk is surer or longer odds than this. */
    surest: 0.98,
    longest: 0.2,
    /** A second go after a miss loses this many points, and so does a dunk he has already landed tonight. */
    again: 6,
    repeat: 5,
    /** Missed twice: what the judges give him for turning up. */
    missed: 20,
    /** Each judge is up to this far either side of the rest. */
    judge: 0.9,
    /** A man needs this much dunking for a second and a third hard dunk. */
    secondHard: 64,
    thirdHard: 76,
    /** Rivals: the chance of going hard in round one, and how far behind the lead sends them hard in round two. */
    rivalHard: 0.35,
    rivalChase: 3,
  },
  threes: {
    racks: 5,
    balls: 5,
    /** Seconds on the clock: a ball still in his hands when it runs out does not count. */
    clock: 60,
    /** The chance of each ball for a man of this Shooting, and what each point over it adds. */
    par: 70,
    chance: 0.52,
    slope: 0.0045,
    surest: 0.92,
    longest: 0.15,
    /** The first rack is taken cold; every rack after it he is this much warmer. */
    cold: 0.1,
    warm: 0.035,
    /** His favourite spot. */
    favourite: 0.1,
    /** Tired arms on the last two racks, for a man of no Stamina; none at 100. */
    tired: 0.14,
    /** Seconds to take a ball off the rack and get it away, what it does to his chance, by pace. */
    quick: { ball: 0.52, chance: -0.035 },
    steady: { ball: 0.68, chance: 0 },
    slow: { ball: 0.84, chance: 0.04 },
    /** A ball takes up to this much longer than that, seconds. */
    fumble: 0.1,
    /** Seconds from a ball leaving his hands to the next being there to take: the flight, and the bounce. */
    flight: 1.15,
    bounce: 0.2,
    /** Seconds from one rack to the next for a man of no Speed, and what each point of Speed saves. */
    walk: 3.6,
    walkSlope: 0.02,
    /** What a money ball is worth, and any other. */
    money: 2,
    plain: 1,
  },
};

export type Pace = 'quick' | 'steady' | 'slow';
export type Tier = 'easy' | 'mid' | 'hard';

const registry = knobRegistry(ALLSTAR, { hint: 'docs/specs/basketball-tuning.md' });
export const listAllStar = registry.list;
export const applyAllStar = registry.apply;
