// Version-one decision stories (#1353). Definitions do not put a card in the draw.
import type { Position, TraitLevel } from '../core/state';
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
type Pair = [MiniMissionPerson, MiniMissionPerson];
export interface MiniMissionVote { reserveId: string; starterId: string; slot: number }

/** People are snapshots in story order, with the event subject first where applicable.
 *  Slots on a pairing or a vote are zero-based LINEUP_SLOTS indices. */
export interface MiniMissionHeader {
  ruleVersion: 1; season: number; clubId: string; eventId: string; runKey: string;
}
export type MiniMissionTerms = MiniMissionHeader & { cost: number } & (
  | { kind: 'unhappyTalk'; people: Pair; profile: PositionGroup }
  | { kind: 'veteranMentor'; people: Pair; skill: 'offloadKing' | 'bigBoot' | 'finisher' }
  | { kind: 'rivalUnsettled'; people: Pair; rivalId: string }
  | { kind: 'missedCurfew'; people: [MiniMissionPerson]; from: 'hothead' | 'gambler' | 'razzleDazzle'; level: TraitLevel }
  | { kind: 'preseasonCamp'; people: Pair; slots: [number, number] }
  | { kind: 'specialistCoach'; people: [MiniMissionPerson] }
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
}
export type MiniMissionDraw = Pick<MiniMissionsState, 'offered' | 'lastOfferedAt' | 'eligibleDrawsPassed' | 'invitation'>;
export interface MiniMissionLogEntry { slot: number; key: string; proof: MiniMissionProof; reason: string }
interface MiniMissionProgress {
  terms: MiniMissionTerms; acceptedAt: number; won: number; used: number; log: MiniMissionLogEntry[];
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
export interface MiniMissionsState {
  season: number; offered: MiniMissionKind[]; lastOfferedAt: number | null; eligibleDrawsPassed: number;
  sheets: MiniMissionSheet[]; // oldest first, at most two
  invitation: MiniMissionInvitation | null;
  active: MiniMissionRun | null;
  results: MiniMissionResult[]; // newest first
  choices: MiniMissionChoice[];
}
