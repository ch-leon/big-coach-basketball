// src/match/hoops/snapshot.ts — the basketball sim's plain-data picture of a tick and
// its events. It satisfies the engine's EngineSnapshot (an `events` list), so the shared
// Runner, replayTo, replayRange and RunControl drive it as they drive rugby league.
import type { Vec } from '../core/vec';
import type { Contest, PassOutcome } from './contests';
import type { Side, Zone } from './court';
import type { PlayId } from './plays/book';
import type { Position } from './sheets';
import type { SideCalls } from './calls';
import type { Plan } from './tactics';

/** What a player is doing this tick (spec §4: every attacker has a job). */
export type Job = 'handle' | 'space' | 'cut' | 'run' | 'drive' | 'crash' | 'get-back' | 'guard' | 'help' | 'box-out' | 'chase' | 'inbound' | 'receive' | 'jump' | 'sub' | 'screen' | 'post';

/**
 * The ball always has a state: held (and maybe dribbled), a pass in the air, a shot
 * on its way to the rim, tossed up at the tip-off, or loose (off the rim, through the
 * net, deflected, or on its way to the sideline) with a named player going for it.
 * Flights are fixed at launch so they replay identically. A pass knows how it will end:
 * `by` is the defender who gets a hand to it, and `to` is where that happens. A shot's `at`
 * is where the shooter stood (its `from` is his hand): the spot its zone was read from.
 *
 * A pass that is a `lob` is caught in the air
 * at the rim, and the man who catches it begins his shot on that tick; that shot is an
 * `oop`. `dunk` says whether a shot is one (left out, the view decides), and `style` names
 * the dunk (the lab's reel: view/show/styles.ts). A `flop` is a dunk that comes off the ring: only
 * an All-Star contest has them (allstar/show.ts).
 */
export type HoopsBall =
  | { kind: 'held'; by: number; dribbling: boolean }
  | { kind: 'pass'; from: Vec; to: Vec; t0: number; ticks: number; passer: number; receiver: number; fate: PassOutcome; by: number | null; setup: boolean; lob?: true }
  | { kind: 'shot'; from: Vec; to: Vec; t0: number; ticks: number; shooter: number; made: boolean; zone: Zone; points: 1 | 2 | 3; assist: number | null; fast: boolean; fouled?: boolean; at?: Vec; oop?: true; dunk?: boolean; style?: string; flop?: true }
  | { kind: 'toss'; at: Vec; t0: number; ticks: number }
  | { kind: 'loose'; from: Vec; to: Vec; t0: number; ticks: number; fromLift: number; chaser: number };

export type HoopsEventKind =
  | 'tip-off'
  | 'quarter-start'
  | 'quarter-end'
  | 'possession'
  | 'inbound'
  | 'pass'
  | 'drive'
  | 'screen'
  | 'post'
  | 'play'
  | 'fast-break'
  | 'shot'
  | 'make'
  | 'miss'
  | 'block'
  | 'rebound'
  | 'loose-ball'
  | 'turnover'
  | 'steal'
  | 'foul'
  | 'free-throws'
  | 'foul-out'
  | 'substitution'
  | 'injury'
  | 'call'
  | 'timeout'
  | 'end';

/** Which contest a foul came out of (spec §5.8). Every kind but the charge is on the defence. */
export type FoulKind = 'shooting' | 'drive' | 'reach' | 'rebound' | 'charge' | 'late' | 'post';

/** Why a man came off (spec §6.3). `rotation` is the plan: a rest, or a starter back from one; `coach`, the five he picked in a timeout. */
export type SubReason = 'hurt' | 'fouled-out' | 'foul-trouble' | 'legs' | 'rotation' | 'blowout' | 'coach';

/** How the ball was lost (spec §4). A `bad-pass` and a `stripped` may also be a steal, which is its own event. */
export type TurnoverKind = 'stripped' | 'bad-pass' | 'handling' | 'shot-clock' | 'charge';

/**
 * A set play (spec §7): it starts; it makes its chance (`on`); or it breaks down, because the defence
 * stayed with it (`covered`), the clock beat it (`late`) or the ball was lost in it (`lost`).
 */
export type PlayBeat = 'start' | 'on' | 'covered' | 'late' | 'lost';

/** The set play being run, for the picture: its name, the step it is on, and where its men are going. */
export interface PlayView {
  id: PlayId;
  name: string;
  side: Side;
  step: string;
  on: boolean;
  /** Who is headed where, for the marks on the floor: the places still to come on his route, in order. */
  runs: { player: number; path: Vec[] }[];
}

export interface HoopsEvent {
  tick: number;
  kind: HoopsEventKind;
  /** The side the event belongs to (the passer's, the shooter's, the rebounder's). */
  side: Side;
  /** The player who did it (an index into the snapshot's players). */
  player?: number;
  /** Which of the twenty that is (a `ManView`'s id); on a substitution, the man coming on, and `off` the one he replaces. */
  man?: number;
  off?: number;
  /** The pass's receiver; the man a foul was on; the shooter who was blocked. */
  to?: number;
  /** pass: how it failed, if it did. drive: the outcome. turnover: its TurnoverKind. foul: its FoulKind. substitution: its SubReason. play: its PlayBeat. call: which (calls.ts). quarter-end: `half-time` at half-time. */
  detail?: string;
  /** The quarter it happened in, from 1, on the tip-off, the quarters, an injury and the end. */
  quarter?: number;
  /** play: which. */
  play?: PlayId;
  /** quarter-start: a side, well behind, came out with its other plan, and what it is. */
  change?: { side: Side } & Plan;
  zone?: Zone;
  /** A shot, and the make or miss it became: where the shooter stood, metres (`court.ts`; not on a free throw). */
  at?: Vec;
  points?: 1 | 2 | 3;
  contest?: Contest;
  /** A shot's make chance, 0..1 (for the lab). */
  chance?: number;
  /** A shot taken late in the clock (it carries the late penalty). */
  late?: boolean;
  /** A shot, make or miss on a fast break. */
  fast?: boolean;
  /** A make: the player who set it up. */
  assist?: number;
  assistMan?: number;
  offensive?: boolean;
  /** As on the ball (HoopsBall): a lob; and on a shot, make or miss, the finish of one, a dunk or not, and which dunk. */
  lob?: true;
  oop?: true;
  dunk?: boolean;
  style?: string;
  flop?: true;
  /** An All-Star contest's own pop-up for it, in place of the match's; empty for none. */
  call?: string;
  /** A shot, make or miss on which the shooter was fouled: a make is an "and one", a miss is not a shot taken. */
  fouled?: boolean;
  /** A make or miss from the free-throw line (no zone): which one, of how many. */
  free?: { n: number; of: number };
  /** free-throws: how many he goes to the line for. foul: how many it gave (0: the ball from the side). */
  shots?: number;
  /** foul: how many that is for him in the match, and for his side in the half. */
  personal?: number;
  team?: number;
  /** One line in words, for the running feed. */
  text: string;
}

/** One of the twenty: what a coach needs to know of him. */
export interface ManView {
  /** Home 0..9, away 10..19: five starters, then the bench. */
  id: number;
  side: Side;
  pos: Position;
  num: number;
  name: string;
  /** Drawing inputs for the generated lab cast. Older pictures can lack them. */
  rosterKey?: string;
  heightCm?: number;
  /** Personal fouls; in foul trouble now (he would sit); fouled out. */
  fouls: number;
  trouble: boolean;
  out: boolean;
  /** Hurt: he is not coming back. */
  hurt: boolean;
  /** The two tanks, 0 to 100. */
  legs: number;
  gas: number;
  /** Seconds of game clock played. */
  played: number;
  /** His place on the floor (an index into the snapshot's players); null on the bench. */
  place: number | null;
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
  /** Personal fouls. */
  fouls: number;
  /** Which of the twenty he is. A substitution changes this, the name, the number and the position; the place stays. */
  man: number;
}

/**
 * What is going on. While a free-throw shooter lines up it is `free-throw`; from his gather
 * until the ball is down it is `shot`, like any other shot.
 */
export type PhaseKind = 'free-throw' | 'tip' | 'inbound' | 'bring-up' | 'fast-break' | 'half-court' | 'shot' | 'rebound' | 'loose' | 'interval' | 'timeout' | 'over';

/** What the scoreboard needs of the clocks. */
export interface ClockView {
  /** 1 to `quarters`. */
  quarter: number;
  quarters: number;
  /** Seconds left in the quarter. */
  game: number;
  running: boolean;
  /** Seconds on the shot clock; null when it is off (less time than that is left, or nobody has the ball). */
  shot: number | null;
}

export interface HoopsSnapshot {
  tick: number;
  events: HoopsEvent[];
  players: HoopsPlayerView[];
  /** All twenty, by id. */
  men: ManView[];
  /** Changes on their way: the place on the floor, who is coming on (a `ManView`'s id) and where at the table the two meet. */
  changes: { player: number; on: number; at: Vec }[];
  ball: HoopsBall;
  /** Distance in metres from the named chaser to the landing, starting at the loose ball's t0. */
  reboundApproach?: readonly number[];
  /** Where the ball is on the floor plan, and how high, metres. */
  ballAt: Vec;
  ballLift: number;
  score: Record<Side, number>;
  /** Points by quarter, first to last; the last entry is the quarter being played. */
  periods: Record<Side, number[]>;
  clock: ClockView;
  /** The side with the ball, and the way it attacks (+1 toward x = length). */
  offence: Side;
  dir: 1 | -1;
  /** Which possession this is, from 1, both sides together (0 before the tip). */
  possession: number;
  /** The set play being run, or null. */
  play: PlayView | null;
  phase: PhaseKind;
  finished: boolean;
  /** Defensive fouls by each side this half, and whether its next one gives the other side free throws. */
  teamFouls: Record<Side, number>;
  penalty: Record<Side, boolean>;
  teams: Record<Side, string>;
  /** An All-Star contest, not a match: nobody guards anybody, and the rest watch. `cheer` is the man who has won it, once he has. */
  exhibition?: { cheer: number | null };
  /** Each side's timeouts and calls, or null for a side that has none. */
  calls: Record<Side, SideCalls | null>;
}

/** A deep copy (replayRange holds snapshots after the sim has moved on). */
export function copyHoopsSnapshot(s: HoopsSnapshot): HoopsSnapshot {
  return structuredClone(s);
}
