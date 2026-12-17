// src/match/hoops/snapshot.ts — the basketball sim's plain-data picture of a tick and
// its events. It satisfies the engine's EngineSnapshot (an `events` list), so the shared
// Runner, replayTo, replayRange and RunControl drive it as they drive rugby league.
import type { Vec } from '../core/vec';
import type { Contest } from './contests';
import type { Side, Zone } from './court';
import type { Position } from './sheets';

/** What a player is doing this tick (spec §4: every attacker has a job). */
export type Job = 'handle' | 'space' | 'drive' | 'crash' | 'get-back' | 'guard' | 'help' | 'box-out' | 'chase' | 'inbound' | 'receive';

/**
 * The ball always has a state: held (and maybe dribbled), a pass in the air, a shot
 * on its way to the rim, or loose (off the rim, or through the net) with a named
 * player going for it. Flights are fixed at launch so they replay identically.
 */
export type HoopsBall =
  | { kind: 'held'; by: number; dribbling: boolean }
  | { kind: 'pass'; from: Vec; to: Vec; t0: number; ticks: number; passer: number; receiver: number; tipped: boolean }
  | { kind: 'shot'; from: Vec; to: Vec; t0: number; ticks: number; shooter: number; made: boolean; zone: Zone; points: 2 | 3 }
  | { kind: 'loose'; from: Vec; to: Vec; t0: number; ticks: number; fromLift: number; chaser: number };

export type HoopsEventKind = 'possession' | 'inbound' | 'pass' | 'drive' | 'shot' | 'make' | 'miss' | 'rebound' | 'end';

export interface HoopsEvent {
  tick: number;
  kind: HoopsEventKind;
  /** The side the event belongs to (the passer's, the shooter's, the rebounder's). */
  side: Side;
  /** The player who did it (an index into the snapshot's players). */
  player?: number;
  /** The pass's receiver. */
  to?: number;
  /** pass: tipped on its way (M1's stand-in for a failed pass). drive: the outcome. */
  detail?: string;
  zone?: Zone;
  points?: 2 | 3;
  contest?: Contest;
  /** A shot's make chance, 0..1 (for the lab). */
  chance?: number;
  offensive?: boolean;
  /** One line in words, for the running feed. */
  text: string;
}

export interface HoopsPlayerView {
  id: number;
  side: Side;
  /** 0..4, in position order. */
  slot: number;
  pos: Position;
  num: number;
  name: string;
  at: Vec;
  heading: Vec;
  job: Job;
}

export type PhaseKind = 'inbound' | 'bring-up' | 'half-court' | 'shot' | 'rebound' | 'over';

export interface HoopsSnapshot {
  tick: number;
  events: HoopsEvent[];
  players: HoopsPlayerView[];
  ball: HoopsBall;
  /** Where the ball is on the floor plan, and how high, metres. */
  ballAt: Vec;
  ballLift: number;
  score: Record<Side, number>;
  /** The side with the ball, and the way it attacks (+1 toward x = length). */
  offence: Side;
  dir: 1 | -1;
  /** Which possession this is, from 1, and how many the match runs. */
  possession: number;
  possessions: number;
  phase: PhaseKind;
  finished: boolean;
  teams: Record<Side, string>;
}

/** A deep copy (replayRange holds snapshots after the sim has moved on). */
export function copyHoopsSnapshot(s: HoopsSnapshot): HoopsSnapshot {
  return structuredClone(s);
}
