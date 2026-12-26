// src/sim/events.ts — the shape of a club fixture: the sheets it is played from and the
// result that comes back (src/match/club/). Pure types, no Phaser.
import type { LessonSkill } from '../data/miniMissions';
import type { Position, TraitInstance } from '../core/state';
import type { ShotMark } from '../match/hoops/shots';

/** Per-player stats carried on a sheet roster for outcome-tied actor picks. */
export interface RosterStats {
  speed: number;
  strength: number;
  stamina: number;
  handling: number;
  shooting: number;
  hoopsIQ: number;
}

/** One named player on a team sheet (commentary + playback + actor rolls). */
export interface RosterEntry {
  name: string;
  position: Position;
  /** When present, weights outcome-tied actor selection (BAK-206 phase 4). */
  stats?: RosterStats;
  /** Squad player id when built from a real Player (injury apply boundary). */
  id?: string;
  /** In socks, cm. */
  heightCm?: number;
  /** Permanent portrait and sprite key when it differs from the career ID. */
  appearanceKey?: string;
  /** His chance of getting hurt, 1 to 100. */
  injuryRisk?: number;
  /** Fraction of a full tank at the tip. Absent, fresh. */
  startingEnergy?: number;
  /** His morale at the tip (1–100), absent when neutral: it moves his Handling and Hoops IQ. */
  morale?: number;
  /** Levelled traits: each lifts stats on match day (data/traits.ts traitStats). */
  traits?: TraitInstance[];
}

/** A man hurt in the match; matchday applies `weeks` onto GameState.squad. */
export interface MatchInjury {
  teamId: string;
  playerName: string;
  /** Present when the roster entry carried a squad id. */
  playerId?: string;
  weeks: number;
}

/** Frozen at tip-off. No lookup by name or shirt number on a later tick. */
export interface MissionFixture {
  /** Observe the actual starter only for a youngster's bench step. */
  coverId?: string;
  walls?: {actorId:string; name:string; label:string}[];
  competitionId: string; fixtureId: string; season: number; week: number; teamId: string;
  lessons: { actorId: string; skill: LessonSkill; teacher: string; pupil: string }[];
}
/** The first play that showed what he learned. */
export interface MissionEvidence {
  actorId: string; teamId: string; skill: LessonSkill | 'brickWall';
  kind: MatchEventKind; competitionId: string; fixtureId: string; season: number; week: number;
  /** When: the quarter, and seconds since the tip. */
  quarter: number; t: number;
}

/** Aggregate team profile a match is played from (built from squad or rival, src/match/club/sheets.ts). */
export interface TeamSheet {
  mission?: MissionFixture;
  clubId: string;
  name: string;
  attack: number; // 1-100 aggregate
  defense: number; // 1-100 aggregate
  shooting: number; // 1-100 aggregate
  fitness: number; // 1-100 aggregate
  colors: [string, string];
  /** The five starters, each at the position he plays. */
  roster?: RosterEntry[];
  /** Starters the club could not find: volunteers make up the five. Absent for a full side. */
  shortHanded?: number;
  /** What the side runs; Balanced and Man when absent. */
  tactics?: import('../match/club/plans').TeamTactics;
  /** The set plays in its book, up to three; none when absent. */
  plays?: readonly import('../match/club/plans').PlayId[];
  /** Up to five on the bench. */
  bench?: RosterEntry[];
  /** How much the bench plays; Standard when absent. */
  rotation?: import('../match/club/plans').Rotation;
  /** Each starter's minutes, s, by slot, the man behind him playing the rest; the rotation when absent. */
  minutes?: number[];
  /** Who covers each position (bench ids, by slot); best fit when absent. */
  backups?: (string | null)[];
  /** What the side changes to at each break, the first after the first quarter, and at one it reaches `by` points behind or more. */
  breaks?: readonly (import('../match/club/plans').PlanChange | null)[];
  behind?: import('../match/club/plans').PlanChange & { by: number };
  /** Who guards whom, by position; every man his own when absent. */
  matchUps?: import('../match/club/plans').MatchUps;
  /** How much of a full top home court is behind it, 0 to 1 (systems/homeCourt.ts); absent at a neutral venue and for the visitors. */
  homeEdge?: number;
  /** What its coach may call during the match, and whether the match calls it for him. */
  calls?: import('../match/club/plans').CallAllowance;
  /** The captain's roster id. */
  captain?: string;
}

export type MatchEventKind =
  | 'tip-off' | 'quarter-start' | 'quarter-end' | 'full-time'
  | 'basket' | 'rebound' | 'steal' | 'block' | 'turnover' | 'foul' | 'foul-out' | 'injury';

export interface MatchEvent {
  /** Seconds since the tip, stoppages included. */
  t: number;
  quarter: number;
  kind: MatchEventKind;
  teamId: string;
  player?: string;
  /** Stable acting player ID, when present on the match sheet. */
  playerId?: string;
  /** basket: `dunk`, `free-throw` or `fast-break`. Others: the match's own word for how. */
  detail?: string;
  /** basket: what it was worth, and who set it up. */
  points?: 1 | 2 | 3;
  assist?: { player?: string; playerId?: string };
  /** Home then away, after this event. */
  score?: [number, number];
}

/** What a side or a player did, in the box score's columns. */
export interface BoxLine {
  shotsMade: number; shotsTaken: number;
  threesMade: number; threesTaken: number;
  freeMade: number; freeTaken: number;
  rebounds: number; assists: number; steals: number; blocks: number; turnovers: number; fouls: number;
}
export interface TeamBox extends BoxLine { offensiveRebounds: number }
export interface PlayerBox extends BoxLine {
  teamId: string; playerId?: string; name: string; position: Position; num: number;
  starter: boolean;
  /** Seconds of game clock on the floor. */
  seconds: number;
  points: number;
  /** What his match was worth in one number (hoops/totals.ts gameScore). */
  score: number;
  /** Player of the match. */
  best?: true;
}

export interface MatchResult {
  homeScore: number;
  awayScore: number;
  /** Points by quarter, overtimes after the fourth. */
  periods: { home: number[]; away: number[] };
  events: MatchEvent[];
  /** All twenty, home then away, starters first. */
  players: PlayerBox[];
  stats: { home: TeamBox; away: TeamBox };
  /** Applied by matchday, not the match. */
  injuries: MatchInjury[];
  /** What the Monday paper made of it. The same match always reads the same. */
  page?: { headline: string; story: string[] };
  /** Every shot from the floor, in order, for the shot chart; `man` is his place in `players`. */
  shots?: ShotMark[];
}
