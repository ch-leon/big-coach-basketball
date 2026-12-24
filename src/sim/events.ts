// src/sim/events.ts — canonical import site for the match-sim contract types
// (ARCHITECTURE §6) plus a small event-builder helper. See BAK-191 (WU-6) and
// BAK-206 (Nines + richer contest/kicks). Pure TypeScript, no Phaser.
// WeatherKind's single source is ../core/state; re-exported here so all sim/UI
// code imports match types from one place.

export type { WeatherKind } from '../core/state';
import type { LessonSkill } from '../data/miniMissions';
import type { Position, TraitInstance } from '../core/state';

/** Per-player stats carried on a sheet roster for outcome-tied actor picks. */
export interface RosterStats {
  speed: number;
  strength: number;
  stamina: number;
  handling: number;
  kicking: number;
  footyIQ: number;
}

/** One named player on a team sheet (commentary + playback + actor rolls). */
export interface RosterEntry {
  name: string;
  position: Position;
  /** When present, weights outcome-tied actor selection (BAK-206 phase 4). */
  stats?: RosterStats;
  /** Squad player id when built from a real Player (injury apply boundary). */
  id?: string;
  /** Permanent portrait and sprite key when it differs from the career ID. */
  appearanceKey?: string;
  /** Used for big-hit injury rolls. Weekly fatigue can scale it above the squad's range. */
  injuryRisk?: number;
  /** Card week (#854): fraction of a full tank at kick-off. */
  startingEnergy?: number;
  /** His morale at kick-off (1–100), absent when neutral: the live sim moves his Handling and Footy IQ by it (match/league/morale.ts). */
  morale?: number;
  /** Levelled traits (BAK-208 §3): the live sim fires them; the event-log engine nudges on a few. */
  traits?: TraitInstance[];
}

/** Injury rolled in-sim; matchday applies `weeks` onto GameState.squad. */
export interface MatchInjury {
  teamId: string;
  playerName: string;
  /** Present when the roster entry carried a squad id. */
  playerId?: string;
  weeks: number;
}

/** Frozen at kick-off. No lookup by name or shirt number on a later tick. */
export interface MissionFixture {
  /** Observe the actual starter only for a youngster's bench step. */
  coverId?: string;
  walls?: {actorId:string; name:string; label:string}[];
  competitionId: string; fixtureId: string; season: number; week: number; teamId: string;
  lessons: { actorId: string; skill: LessonSkill; teacher: string; pupil: string }[];
}
export type MissionPlay = { actorId: string } & (
  | { skill: 'offloadKing'; kind: 'offload'; receiverId: string }
  | { skill: 'bigBoot'; kind: 'kick' }
  | { skill: 'finisher'; kind: 'step' | 'break-tackle' | 'fend'; defenderId: string }
  | { skill: 'brickWall'; kind: 'team-tackle'; teammateId: string; teammate: string }
);
export type MissionEvidence = MissionPlay & Omit<MissionFixture,'lessons'|'coverId'|'walls'> & { tick: number; minute: number; second: number };

/** Aggregate team profile a match is played from (built from squad or rival, src/match/league/sheets.ts). */
export interface TeamSheet {
  mission?: MissionFixture;
  clubId: string;
  name: string;
  attack: number; // 1-100 aggregate
  defense: number; // 1-100 aggregate
  kicking: number; // 1-100 aggregate
  fitness: number; // 1-100 aggregate
  colors: [string, string];
  /** Enables the coach’s Card Week partner plays for this side, including on replay. */
  cardWeekPairings?: true;
  /** Only applied expansion cards. Saved with the kick-off sheet for replay and settlement. */
  rogueliteCards?: { version: number; decreeId?: string; nomineeId?: string;
    preparation?: import('../data/roguelitePreparations').Preparation };
  /** The ON_FIELD players, if known (rivals get a generated roster). */
  roster?: RosterEntry[];
  /**
   * Men short of the ON_FIELD nine (a club with fewer than nine fit players, which has no
   * minimum squad). The live sim plays them a man down for the whole match, as if sin-binned
   * for good, rather than inventing anonymous fill-ins. Absent for a full side.
   */
  shortHanded?: number;
  /** How the side plays (BAK-208 §5); the live sim defaults to Balanced / Slide when absent. */
  tactics?: import('../match/league/presets').TeamTactics;
  /** Interchange players (up to 4). The live sim rotates them on (BAK-207 2b); the event-log engine ignores them. */
  bench?: RosterEntry[];
  /** How hard the coach rotates the bench; the live sim defaults to Standard. */
  rotation?: import('../match/league/bench').Rotation;
  /** The goal-kicker and the captain (N11): roster ids. The live sim falls back to the slot-5 kicker and a neutral captain when absent. */
  kicker?: string;
  captain?: string;
  /**
   * The set plays taken into the match (#326), in order, at most three. The
   * live sim's half calls them at the right moments and the coach may call
   * one live; absent or empty, the match plays exactly as before.
   */
  plays?: import('../data/plays').PlayId[];
  /** Career opponents' rehearsed scrum moves. These are available only after a retained feed. */
  scrumPlays?: import('../data/plays').PlayId[];
}

/** Attacking / territorial kick flavour (stored on MatchEvent.detail). */
export type KickKind = 'find-touch' | 'bomb' | 'grubber' | 'chip' | '40-20';

export type MatchEventKind =
  | 'kickoff'
  | 'set-start'
  | 'run'
  | 'break'
  | 'tackle'
  | 'big-hit'
  | 'scuffle' | 'scuffle-win' | 'scuffle-draw'
  | 'fend'
  | 'break-tackle'
  | 'error'
  | 'penalty'
  | 'kick'
  | 'try'
  | 'conversion'
  | 'penalty-goal'
  | 'field-goal'
  | 'half-time'
  | 'full-time'
  // A man sent to the sin bin and his return (#71, the live sim).
  | 'sin-bin'
  | 'sin-bin-return'
  | 'card-week-play';

export interface MatchEvent {
  /** Stable acting player ID, when present on the match sheet. */
  playerId?: string;
  cardWeekPlay?: import('../match/league/cardWeekPlay').CardWeekPlay;
  t: number; // match minute 0-80
  kind: MatchEventKind;
  teamId: string; // acting team
  player?: string; // display name
  x?: number; // field position 0-100 (length)
  y?: number; // field position 0-100 (width)
  detail?: string;
}

export interface MatchResult {
  /** Independent of stat folds. One first play per eligible actor and skill. */
  missionEvidence?: MissionEvidence[];
  homeScore: number;
  awayScore: number;
  events: MatchEvent[];
  stats: {
    possession: [number, number];
    tackles: [number, number];
    errors: [number, number];
    tries: [number, number];
  };
  weather: import('../core/state').WeatherKind;
  momentumTimeline: { t: number; value: number }[]; // -100 (away)..+100 (home)
  /** Big-hit injuries; empty when none. Applied by matchday, not the engine. */
  injuries: MatchInjury[];
  /** Squad IDs who took the field from a Card week bench. */
  benchPlayed?: string[];
  /** Coach calls made and paid off, home then away (#73), when any were made: the match report's line (N9.5). */
  calls?: { made: [number, number]; paid: [number, number] };
  /**
   * Plan changes that came into force (N13.5), when any did. `attack` and
   * `defence` are the preset ids. Absent when the plan never changed, so a
   * match with no rule still compares equal.
   */
  planChanges?: { minute: number; side: 'home' | 'away'; attack: string; defence: string; at: 'half-time' | 'try' | 'kickoff' }[];
  /**
   * What the match's traits and specials did, for the report's "What won it" (#1585): a tally off the sim's
   * own events. Never on a result the sim hands out (the pinned fingerprints hash all of it): it travels
   * beside the result (`MatchRecorder.whatWon()`, `MatchRunReply`, 'match:finished') and the report puts it
   * here to build its rows. In memory only; nothing saves it.
   */
  whatWon?: WhatWon;
}

/** A trait credited on a sim event: whose, the label the sim announced ("Dancing Feet II"), and how many times. */
export interface TraitCredit {
  side: 'home' | 'away';
  /** The player's name as the sheet has it. */
  player: string;
  playerId?: string;
  trait: string;
  count: number;
}

/** A special that fired (docs/specs/specials.md): who, which, who called it, and whether it came off. */
export interface SpecialRecord {
  side: 'home' | 'away';
  player: string;
  playerId?: string;
  special: import('../data/specials').SpecialId;
  /** The coach called it; else the player called it himself, or a rival's rule did. */
  byCoach: boolean;
  cameOff: boolean;
}

export interface WhatWon {
  traits: TraitCredit[];
  specials: SpecialRecord[];
}

/**
 * Build a MatchEvent. `t` is rounded to a whole minute for a clean, ordered log.
 * Optional display/position fields are spread from `extra` when provided.
 */
export function mkEvent(
  t: number,
  kind: MatchEventKind,
  teamId: string,
  extra?: Partial<Pick<MatchEvent, 'player' | 'playerId' | 'x' | 'y' | 'detail'>>,
): MatchEvent {
  const ev: MatchEvent = { t: Math.round(t), kind, teamId };
  if (extra) {
    if (extra.player !== undefined) ev.player = extra.player;
    if (extra.playerId !== undefined) ev.playerId = extra.playerId;
    if (extra.x !== undefined) ev.x = extra.x;
    if (extra.y !== undefined) ev.y = extra.y;
    if (extra.detail !== undefined) ev.detail = extra.detail;
  }
  return ev;
}
