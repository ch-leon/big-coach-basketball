// src/match/club/minutes.ts — a coach's minutes plan (docs/specs/basketball-players.md §1): how long
// each starter plays, his backup taking the rest, so five positions always add up to a full match.
// What the presets come to in minutes, what a plan is likely to leave in a man's legs, and the plan
// "Do it for me" makes. Pure, no dice. The match itself decides on the day (hoops/rotation.ts).
import { HOOPS } from '../hoops/knobs';
import { drainRate } from '../hoops/fatigue';
import type { Rotation, TeamTactics } from './plans';

/** The match clock without overtime, s: what a starter and his backup share. */
export const matchSeconds = (): number => HOOPS.match.quarters * HOOPS.clock.quarter;

export const MINUTES = {
  /** A bar moves in steps of this, s. A starter plays at least one. */
  step: 30,
  /** A starter's minutes on each preset: the measured shares (basketball-tuning.md, 73, 79 and 58%) to the nearest step. */
  preset: { tight: 390, standard: 360, deep: 270 } as Readonly<Record<Rotation, number>>,
  /**
   * Legs a man of 60 Stamina burns a second on the floor, and the power his Stamina's drain counts
   * at: a tired man runs less, so it bites less than one for one. `preset` is × on Tight, Standard and
   * Deep, which rest a man when his legs ask rather than when his minutes do. Measured from the match, and
   * tests/match/club/minutes.test.ts holds the forecast to it.
   */
  burn: { usual: 0.2, gun: 0.23, press: 0.28, stamina: 0.5, preset: 0.85 },
  /**
   * Do it for me: an even pair's starter plays `even`, s, and `perPoint` more for each point he is
   * better. He is not asked to finish on less than `legs`, or a little less for each point, down to `floor`.
   */
  auto: { even: 330, perPoint: 6, least: 240, most: 420, legs: 60, legsPerPoint: 0.4, floor: 46 },
};

const PLACES = 5;

/** Five starters' minutes the match can play: whole steps, one at least, none past the match. */
export function validMinutes(m: unknown): m is number[] {
  return Array.isArray(m) && m.length === PLACES && m.every((s) => Number.isInteger(s) && s % MINUTES.step === 0 && s >= MINUTES.step && s <= matchSeconds());
}

/** The nearest minutes a bar can stand at. */
export function snapMinutes(seconds: number): number {
  return Math.max(MINUTES.step, Math.min(matchSeconds(), Math.round(seconds / MINUTES.step) * MINUTES.step));
}

/** What the starters play: the coach's own minutes, or what his preset comes to. */
export function starterMinutes(plan: { minutes?: number[]; rotation: Rotation }): number[] {
  return validMinutes(plan.minutes) ? [...plan.minutes] : Array.from({ length: PLACES }, () => MINUTES.preset[plan.rotation]);
}

/** The coach's own minutes on the day: a starter with nobody from the club behind him keeps the whole match, not a volunteer. */
export const coveredMinutes = (minutes: readonly number[], backups: readonly unknown[]): number[] =>
  minutes.map((s, slot) => (backups[slot] ? s : matchSeconds()));

/** What the starters play today: `starterMinutes`, with the coach's own given to the men who are there. */
export function minutesToday(plan: { minutes?: number[]; rotation: Rotation }, backups: readonly unknown[]): number[] {
  return validMinutes(plan.minutes) ? coveredMinutes(plan.minutes, backups) : starterMinutes(plan);
}

/** 6:30 from 390. */
export const clockText = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export interface LegsCase {
  /** The legs he starts on, of 100. */
  start: number;
  stamina: number;
  /** His minutes, s. */
  seconds: number;
  /** Starters finish each quarter on the floor; backups finish it on the bench. */
  starter: boolean;
  tactics: TeamTactics;
  /** The side plays a preset, not the coach's own minutes. */
  preset?: boolean;
}

/** The legs he is likely to have at full time, of 100. An average: whistles and fouls move a match either way. */
export function likelyLegs({ start, stamina, seconds, starter, tactics, preset }: LegsCase): number {
  const { quarters } = HOOPS.match, l = HOOPS.legs, b = MINUTES.burn;
  const on = seconds / quarters, off = HOOPS.clock.quarter - on;
  const burn = (tactics.defence === 'press' ? b.press : tactics.offence === 'gun' ? b.gun : b.usual) * (preset ? b.preset : 1);
  const run = (legs: number): number => Math.max(0, legs - burn * drainRate(stamina) ** b.stamina * on);
  const sit = (legs: number): number => Math.min(100, legs + l.bench * off);
  let legs = start;
  for (let q = 1; q <= quarters; q++) {
    legs = starter ? run(sit(legs)) : sit(run(legs));
    if (q < quarters) legs = Math.min(100, legs + (q === quarters / 2 ? l.halfTime : l.quarterBreak));
  }
  return Math.round(legs);
}

/** Below this the match takes a man off for tired legs, whatever the plan says. */
export const legsGone = (): number => HOOPS.rotation.off;

export interface AutoMan {
  /** His rating in the position. */
  rating: number;
  stamina: number;
  /** The legs he starts on. */
  legs: number;
}

/** "Do it for me" for one position: more for a better man, no more than his legs will take. */
export function autoMinutes(starter: AutoMan | null, backup: AutoMan | null, tactics: TeamTactics): number {
  const a = MINUTES.auto;
  if (!starter || !backup) return MINUTES.preset.standard; // on the day he plays it all (`coveredMinutes`); the plan outlasts the injury
  const better = starter.rating - backup.rating;
  const keep = Math.max(a.floor, a.legs - a.legsPerPoint * Math.max(0, better));
  let seconds = snapMinutes(Math.max(a.least, Math.min(a.most, a.even + a.perPoint * better)));
  while (seconds > a.least && likelyLegs({ start: starter.legs, stamina: starter.stamina, seconds, starter: true, tactics }) < keep) seconds -= MINUTES.step;
  return seconds;
}
