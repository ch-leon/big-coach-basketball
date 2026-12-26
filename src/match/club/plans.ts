// src/match/club/plans.ts — how the club game says what a side plays: the bench's size,
// how much it is used, and the offence and defence it runs. The match owns the lists
// (hoops/tactics.ts, hoops/sheets.ts); saves and screens read them through here.
import type { CallAllowance, CallInput } from '../hoops/calls';
import { DEFENCES, DEFENCE_NAMES, OFFENCES, OFFENCE_NAMES, type Defence, type Offence } from '../hoops/tactics';
import { MOST_PLAYS, PLAY_IDS, PLAYS, STARTER_PLAYS, type PlayId } from '../hoops/plays/book';
import { chosen, guarding, OWN_MEN, putOn, validMatchUps, type MatchUps } from '../hoops/matchups';
import { ROTATIONS, type PlanChange, type Rotation } from '../hoops/sheets';

/** What the coach may do each half by his Coach's Office (none is level 0); the rival's coach gets the same. */
export const OFFICE_CALLS: readonly CallAllowance[] = [
  { timeouts: 1, live: 2, each: 2 }, { timeouts: 2, live: 4, each: 2 }, { timeouts: 2, live: 6, each: 2 }, { timeouts: 2, live: 8, each: 2 },
];
/** "4 calls and 2 timeouts a half". */
export const officeCallsLine = (level: number): string => {
  const { live, timeouts } = OFFICE_CALLS[level]!;
  return `${live} calls and ${timeouts} timeout${timeouts === 1 ? '' : 's'} a half`;
};

export { chosen, guarding, OWN_MEN, putOn, validMatchUps };
export { DEFENCES, DEFENCE_NAMES, MOST_PLAYS, OFFENCES, OFFENCE_NAMES, PLAY_IDS, PLAYS, ROTATIONS, STARTER_PLAYS };
export type { CallAllowance, CallInput, Defence, MatchUps, Offence, PlanChange, PlayId, Rotation };

/** Five on the floor, five on the bench: one to cover each position. */
export const BENCH = { size: 5 } as const;

export const DEFAULT_ROTATION: Rotation = 'standard';
export const isRotation = (s: unknown): s is Rotation => ROTATIONS.includes(s as Rotation);
export const ROTATION_NAMES: Readonly<Record<Rotation, string>> = { tight: 'Tight', standard: 'Standard', deep: 'Deep' };

/** What a side runs at each end. */
export interface TeamTactics {
  offence: Offence;
  defence: Defence;
}
export const DEFAULT_TACTICS: TeamTactics = { offence: 'balanced', defence: 'man' };
export const isOffence = (s: unknown): s is Offence => OFFENCES.includes(s as Offence);
export const isDefence = (s: unknown): s is Defence => DEFENCES.includes(s as Defence);

/** A set-play book: real plays, each once, no more than a match allows. */
export const isPlayBook = (x: unknown): x is PlayId[] =>
  Array.isArray(x) && x.length <= MOST_PLAYS && new Set(x).size === x.length && x.every((id) => PLAY_IDS.includes(id as PlayId));

/** "Perimeter · Zone": how a side plays, in two words. */
export const tacticsLabel = (t: TeamTactics): string => `${OFFENCE_NAMES[t.offence]} · ${DEFENCE_NAMES[t.defence]}`;

/** One line on what each choice does, for the pickers. */
export const OFFENCE_BLURB: Readonly<Record<Offence, string>> = {
  inside: 'Feed the big men. More posts and shots at the rim, fewer threes.',
  balanced: 'A bit of everything. Take what the defence gives you.',
  perimeter: 'Drive, kick and shoot. Lots of threes.',
  gun: 'Run every chance you get. Early shots, tired legs.',
  motion: 'Screens and cuts. More passes before the shot.',
};
export const DEFENCE_BLURB: Readonly<Record<Defence, string>> = {
  man: 'Everyone picks up his own man.',
  zone: 'Guard the paint and dare them to shoot from outside.',
  press: 'Hound them the length of the court. More steals, very tired legs.',
};
export const ROTATION_BLURB: Readonly<Record<Rotation, string>> = {
  tight: 'Starters play as long as their legs hold.',
  standard: 'Starters rest a little each half.',
  deep: 'All ten get a proper run.',
};

/** A change of plan during a match: the tick it takes effect and the side. */
export interface PlanInput {
  tick: number;
  side: 'home' | 'away';
  tactics: TeamTactics;
}
