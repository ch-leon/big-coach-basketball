// Version-one decision stories (#1353). Definitions do not put a card in the draw.
import type { Player, Position, TraitLevel } from '../core/state';
import type { PositionGroup } from './player';

export const MINI_MISSIONS = {
  unhappyTalk:     { title: 'Give me three games', mode: 'league', unit: 'league', goals: ['start', 'start', 'start'], budget: 4 },
  veteranMentor:   { title: 'Pass it on', mode: 'league', unit: 'training', goals: ['lesson', 'lesson'], budget: 2 },
  rivalUnsettled:  { title: 'Make me a prop', mode: 'league', unit: 'league', goals: ['beside', 'prop', 'prop'], budget: 4 },
  missedCurfew:    { title: 'Earn the jumper back', mode: 'league', unit: 'league', goals: ['out', 'bench', 'start'], budget: 3 },
  preseasonCamp:   { title: 'Find each other', mode: 'league', unit: 'league', goals: ['pair', 'pair'], budget: 3 },
  specialistCoach: { title: 'Two weeks on the stairs', mode: 'league', unit: 'league', goals: ['bench', 'bench'], budget: 3 },
  tvFeature:       { title: 'The fans pick', mode: 'league', unit: 'league', goals: ['vote', 'vote'], budget: 3 },
  homesick:        { title: 'A reason to stay', mode: 'league', unit: 'league', goals: ['leave', 'leave', 'homeStart'], budget: 3 },
  stormDamage:     { title: 'Build the fourth rack', mode: 'league', unit: 'league', goals: ['crew', 'crew'], budget: 2 },
  captainFuming:   { title: 'Give him the whistle', mode: 'league', unit: 'league', goals: ['filmAndCaptain', 'filmAndCaptain'], budget: 3 },
  councilClinics:  { title: 'Who spotted him?', mode: 'cardWeek', unit: 'recovery', goals: ['clinic', 'clinic'], budget: 3 },
} as const;

export type MiniMissionKind = keyof typeof MINI_MISSIONS;
type Definition = typeof MINI_MISSIONS[MiniMissionKind];
export type MiniMissionUnit = Definition['unit'];
export type MiniMissionProof = Definition['goals'][number] | 'miss' | 'pause';
export const MINI_MISSION_OFFER_LIMIT = 4;
export const MINI_MISSION_HISTORY_LIMIT = 12;

export const miniMissionRunKey = (season: number, clubId: string, eventId: string) => JSON.stringify([season, clubId, eventId]);
export const miniMissionFixtureKey = (runKey: string, competitionId: string, fixtureId: string) => JSON.stringify([runKey, competitionId, fixtureId]);
export const miniMissionTickKey = (runKey: string, season: number, slot: number) => JSON.stringify([runKey, season, slot]);

export interface MiniMissionPerson { id: string; name: string }
export const LESSON_MIN_TEACHER_AGE = 30;
export const LESSON_MAX_PUPIL_AGE = 21;
export const TEACHABLE_TRAITS = ['offloadKing', 'bigBoot', 'finisher'] as const;
export type LessonSkill = typeof TEACHABLE_TRAITS[number];
export const CURFEW_EXCHANGES = { hothead:'brickWall', gambler:'lastLine', razzleDazzle:'offloadKing' } as const;
export type CurfewSource = keyof typeof CURFEW_EXCHANGES;
export type CurfewTarget = typeof CURFEW_EXCHANGES[CurfewSource];
type Pair = [MiniMissionPerson, MiniMissionPerson];
export interface MiniMissionVote { reserveId: string; starterId: string; slot: number }

/** People are snapshots in story order, with the event subject first where applicable.
 *  Comparison, pairing and vote slots are zero-based LINEUP_SLOTS indices. */
export interface MiniMissionHeader {
  ruleVersion: 1; season: number; clubId: string; eventId: string; runKey: string;
}
export type MiniMissionTerms = MiniMissionHeader & { cost: number } & (
  | { kind: 'unhappyTalk'; people: Pair; profile: PositionGroup; slot: number }
  | { kind: 'veteranMentor'; people: Pair; skill: LessonSkill; teacherLevel: TraitLevel }
  | { kind: 'rivalUnsettled'; people: Pair; rivalId: string; position: 'lock' | 'second-row'; deal: NonNullable<Player['deal']> }
  | { kind: 'missedCurfew'; people: [MiniMissionPerson]; from: CurfewSource; to: CurfewTarget; level: TraitLevel }
  | { kind: 'preseasonCamp'; people: Pair; slots: [number, number] }
  | { kind: 'specialistCoach'; people: [MiniMissionPerson]; stamina: number; ceiling: number }
  | { kind: 'tvFeature'; people: MiniMissionPerson[]; votes: [MiniMissionVote, MiniMissionVote, MiniMissionVote] }
  | { kind: 'homesick'; people: Pair }
  | { kind: 'stormDamage'; people: [MiniMissionPerson] | Pair }
  | { kind: 'captainFuming'; people: [MiniMissionPerson] }
  | { kind: 'councilClinics'; people: [] | [MiniMissionPerson] | Pair; position: Position; prospects: Pair }
);

/** Dates count settled calendar intervals across seasons. The log doubles as the
 *  set of processed fact keys, including pauses which spend no opportunity. */
export interface MiniMissionInvitation {
  terms: MiniMissionTerms; offeredAt: number;
  /** Other choices on this same decision, in the order offered. */
  alternatives?: MiniMissionTerms[];
  /** Frozen choices belonging to other teachers, never selectable until the card changes subject. */
  otherMentors?: LessonTerms[];
}
export type MiniMissionDraw = Pick<MiniMissionsState, 'offered' | 'lastOfferedAt' | 'eligibleDrawsPassed' | 'invitation'>;
export interface MiniMissionLogEntry { slot: number; key: string; proof: MiniMissionProof; reason: string; opponent?: string; xp?: number }
export interface CurfewRecord {
  incidentId: string; ruling: 'ban' | 'mouthguard'; slot: number;
  /** The first club fixture can be a trial or Cup tie. */
  servedAt?: number | 'replaced';
  /** One voluntary omission on a particular League date. */
  omitAt?: number;
  /** The actual starter in his spot in the game he spent on the bench. */
  replacement?: MiniMissionPerson & {tries:number; tackles:number; lineBreaks:number};
  decision?: 'pending' | 'keep' | 'swap' | 'default' | 'left';
}
interface MiniMissionProgress {
  terms: MiniMissionTerms; acceptedAt: number; won: number; used: number; log: MiniMissionLogEntry[];
  curfew?: CurfewRecord;
  /** The new forward's first regular start against his former club. */
  firstAgainst?: { season: number; week: number; fixtureId: string; competitionId: string };
}
export interface MiniMissionRun extends MiniMissionProgress { phase: 'active' }
export interface MiniMissionResult extends MiniMissionProgress {
  phase: 'complete' | 'ended'; closedAt: number; reason: string; reviewed: boolean;
}
export type MiniMissionChoice =
  | { kind: 'curfew'; runKey: string; playerId: string; expiresAt: number }
  | { kind: 'junior'; runKey: string; picksLeft: 1 | 2 };

/** IDs in LINEUP_SLOTS order, frozen before substitutions. */
export interface MiniMissionSheet {
  slot: number; competitionId: string; fixtureId: string; starters: (string | null)[]; bench: string[]; captain: string;
}
/** Permanent receipt, keyed to the person even after a transfer or history pruning.
 * The immutable opening bars let rule v1 reproduce the exact gain after later XP. */
export interface MiniMissionDiscovery {
  playerId: string; runKey: string; season: number; week: number; slot: number;
  before: Pick<Player, 'position' | 'stats' | 'ceilings'>;
}
export type ConversionTerms = Extract<MiniMissionTerms, {kind: 'rivalUnsettled'}>;
/** The earned role goes with the player. Keep the original bars so the coach
 * can still see the gain after training, annual entry and a change of clubs. */
export interface LearnedProp {
  runKey: string; season: number; week: number; teacher: MiniMissionPerson; rivalId: string;
  before: Pick<Player, 'position' | 'stats' | 'ceilings'>;
}
export type LessonTerms = Extract<MiniMissionTerms, {kind: 'veteranMentor'}>;
export type CurfewTerms = Extract<MiniMissionTerms, {kind: 'missedCurfew'}>;
/** Permanent evidence for a trait exchange even after the story rolls off. */
export interface CurfewExchange extends Pick<CurfewTerms,'runKey'|'season'|'from'|'to'|'level'> {
  week: number; player: MiniMissionPerson;
  firstUse?: Extract<import('../sim/events').MissionEvidence,{skill:'brickWall'}> & {opponent:string};
}
/** Independent of the twelve most recent stories. Both names are signed snapshots. */
export interface MiniMissionLesson {
  runKey: string; season: number; week: number; teacher: MiniMissionPerson; pupil: MiniMissionPerson;
  skill: LessonSkill; xp: number;
  firstUse?: import('../sim/events').MissionEvidence & { opponent: string };
}
export type ConditioningTerms = Extract<MiniMissionTerms, {kind:'specialistCoach'}>;
/** Freeze the bars immediately before payout. Training is the first subsequent
 * ordinary club award, separate from XP for appearing or making plays. */
export interface ConditioningRecord {
  runKey: string; season: number; week: number; player: MiniMissionPerson;
  stamina: number; ceiling: number; level: TraitLevel; youngGun: boolean;
  training?: {week:number; level:TraitLevel; youngGun:boolean; injured:boolean; xp:number};
}
export interface MiniMissionsState {
  conditioning?: ConditioningRecord[];
  exchanges?: CurfewExchange[];
  discoveries?: MiniMissionDiscovery[];
  lessons?: MiniMissionLesson[];
  season: number; offered: MiniMissionKind[]; lastOfferedAt: number | null; eligibleDrawsPassed: number;
  sheets: MiniMissionSheet[]; // oldest first, at most two
  invitation: MiniMissionInvitation | null;
  active: MiniMissionRun | null;
  results: MiniMissionResult[]; // newest first
  choices: MiniMissionChoice[];
}
