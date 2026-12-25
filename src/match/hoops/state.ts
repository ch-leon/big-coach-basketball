// src/match/hoops/state.ts — the basketball sim's mutable state and the small helpers
// every phase module shares (spec §14: state plus phase modules, not a chain of
// classes). The phases in phases/ read and write this; sim.ts steps it and hands out
// snapshots. Nothing here rolls a dice: all randomness is the state's one seeded Rng.
import type { SideCalls } from './calls';
import { TICK_S } from '../core/engine';
import { makeBody, type Body } from '../core/body';
import { dist, type Vec } from '../core/vec';
import type { Rng } from '../../utils/rng';
import { attackDir, hoopOf, otherSide, type Side } from './court';
import type { DriveOutcome, PostOutcome, ScreenChoice, ShotStyle } from './contests';
import { speedNow } from './fatigue';
import { HOOPS } from './knobs';
import { type HoopsPlayerSheet, type HoopsStats, type HoopsTeamSheet, type Rotation } from './sheets';
import type { PlayId, Role } from './plays/book';
import type { MatchUps } from './matchups';
import type { Plan } from './tactics';
import type { HoopsBall, HoopsEvent, HoopsEventKind, Job, SubReason } from './snapshot';

export interface HoopsPlayer {
  id: number;
  side: Side;
  /** 0..4: PG, SG, SF, PF, C. A defender guards the attacker in his own slot, unless told otherwise. */
  slot: number;
  /** Who is wearing the shirt: a substitution puts another man in this place on the floor. */
  man: Man;
  /** His sheet (the man's). */
  readonly sheet: HoopsPlayerSheet;
  body: Body;
  job: Job;
  /** Where he is heading this tick, and at what fraction of his top speed. */
  target: Vec;
  pace: number;
  /** Caught flat (ball-watching, a missed lunge, heads down after a turnover): he stands until this tick. */
  flatUntil: number;
}

/** One of the twenty: ten on the floor, ten on the benches. What is his stays with him wherever he is. */
export interface Man {
  /** Home 0..9, away 10..19: five starters, then five on the bench, each in position order. */
  id: number;
  side: Side;
  /** 0..4 a starter, 5..9 the bench. */
  place: number;
  sheet: HoopsPlayerSheet;
  /** Personal fouls. */
  fouls: number;
  /** The two tanks (§9), 0 to 100. */
  legs: number;
  gas: number;
  /** Ticks of game clock on the floor in the match, and since he last came on (or went off). */
  played: number;
  since: number;
  /** Hurt after this many ticks on the floor (null: not today), and whether he has been. */
  hurtAt: number | null;
  hurt: boolean;
}

/** A change on its way: the man in place `player` runs to the table at `at`, where man `on` takes over. */
export interface Sub {
  player: number;
  on: number;
  reason: SubReason;
  start: number;
  at: Vec;
}

export interface DriveState {
  start: number;
  outcome: DriveOutcome | 'handling';
  revealAt: number;
  /** Where the drive is going: the rim, or where a stopped drive stalls. */
  target: Vec;
  /** The help defender, once one has left his man; null when nobody came. */
  helper: number | null;
}

/** This set's screen: who sets it, and, once it is used, what the defence did. A set has one at most. */
export interface ScreenState {
  by: number;
  /** The man it is for. */
  user: number;
  start: number;
  choice: ScreenChoice | null;
  /** The screened man is going under it, or the screener's man is out at the ball, until this tick. */
  until: number;
}

/** A man backing his defender down: how it ends, and when. */
export interface PostState {
  outcome: PostOutcome;
  /** The second defender, coming to double him. */
  helper: number | null;
  /** Where he is backing his man down to. */
  spot: Vec;
  revealAt: number;
}

/** A cut on its way: who, and when he got there (null while he runs). */
export interface CutState {
  id: number;
  there: number | null;
}

/** A set play being run (§7). It is called as the ball comes up, and starts when the half-court set does. */
export interface PlayRun {
  id: PlayId;
  /** The trip it is for. */
  possession: number;
  /** The players in it, by what they do. */
  cast: Record<Role, number>;
  /** Which way round it is run: 1 as it is drawn, -1 turned over. */
  turn: 1 | -1;
  /** How well it suits the five on the floor (`suitOf`). */
  suit: number;
  started: boolean;
  /** Which of its steps is on, and since when. */
  step: number;
  since: number;
  /** The last step his man had a go at the ball on (§5.7): one a step. */
  tried: number;
  /** Has the man it is for lost his defender, on a screen or behind a seal? */
  free: boolean;
  /** Has it made its chance: his man left behind, the lane open, the pass on? */
  on: boolean;
}

/**
 * A trip to the line: shot `n` of `of`. He lines up, settles, gathers and lets go; after one
 * that is not the last a team-mate at the lane sends the ball back to him.
 */
export interface FreeThrows {
  kind: 'free-throws';
  start: number;
  shooter: number;
  n: number;
  of: number;
  stage: 'line-up' | 'settle' | 'gather' | 'flight' | 'return';
  /** When this stage began. */
  at: number;
}

/** `blocked` on a rebound: it is off a block of this man's shot, not off the rim. */
export type Phase =
  | { kind: 'tip'; start: number; winner: number }
  | { kind: 'inbound'; start: number; stage: 'fetch' | 'set'; inbounder: number; receiver: number; setAt: number; out: Vec; receive: Vec }
  | { kind: 'bring-up'; start: number; outletAt: number | null }
  | { kind: 'fast-break'; start: number; runners: number[]; back: number[]; dumped: boolean }
  | { kind: 'half-court'; start: number; nextLook: number; drive: DriveState | null; cut: CutState | null; screen: ScreenState | null; post: PostState | null }
  | { kind: 'shot'; start: number; shooter: number; releaseAt: number; style: ShotStyle; forced: boolean; oop?: true }
  | { kind: 'rebound'; start: number; winner: number; offensive: boolean; long: boolean; fouled: boolean; blocked?: number }
  | { kind: 'loose'; start: number; winner: number; passer: number }
  | FreeThrows
  /** `change`: the side that turned to its plan for being behind. */
  | { kind: 'interval'; start: number; change?: Side }
  | { kind: 'timeout'; start: number; side: Side; at: Vec }
  | { kind: 'over'; start: number };

/** The clocks, in ticks. */
export interface Clocks {
  /** 1 to `match.quarters`. */
  quarter: number;
  quarters: number;
  game: number;
  running: boolean;
  shot: number;
  shotRunning: boolean;
}

export interface HoopsState {
  tick: number;
  rng: Rng;
  teams: Record<Side, HoopsTeamSheet>;
  /** Ten players: home 0..4, away 5..9, each in position order. */
  players: HoopsPlayer[];
  /** All twenty, by id. */
  men: Man[];
  /** Changes on their way: only at a whistle, and play waits for them. */
  subs: Sub[];
  ball: HoopsBall;
  offence: Side;
  score: Record<Side, number>;
  /** Points by quarter, first to last. */
  periods: Record<Side, number[]>;
  clock: Clocks;
  /** Two defenders who have swapped men on a screen (their places), until the ball changes hands. */
  swap: [number, number] | null;
  /** What each side is running (§6). */
  plan: Record<Side, Plan>;
  /** Who each side's coach has put on whom, or null when every man has his own (matchups.ts). */
  matchUps: Record<Side, MatchUps | null>;
  /** How much each side's bench plays. */
  rotation: Record<Side, Rotation>;
  /** The set play called for this trip, the one each side's coach has asked for next, and how often each has been run. */
  play: PlayRun | null;
  asked: Record<Side, PlayId | null>;
  shownPlays: Record<Side, Partial<Record<PlayId, number>>>;
  /** Each side's minutes for its ten men, seconds by place, or null when the rotation decides. */
  minutes: Record<Side, readonly number[] | null>;
  /** What each coach has left to call, and what is on; null for a side that makes none (calls.ts). */
  calls: Record<Side, SideCalls | null>;
  /** Points in a row, and each man's this half, by id: kept only while a side has calls. */
  run: { side: Side | null; points: number };
  points: number[];
  /** The quarter in which each side's coach last picked his five in a timeout. */
  picked: Record<Side, number | null>;
  /** The next time the press reaches at the ball in the back court, and whether this trip has got past it. */
  pressAt: number;
  pressed: boolean;
  /** Whether this trip has had the ball in the back court: only then is there a press to beat. */
  cameUp: boolean;
  /** Who won the tip: the other side opens the second quarter, and they alternate from there (§2). */
  tipWinner: Side;
  /** Possessions so far, both sides together. */
  possession: number;
  /** When this side last got the ball in play; null until an inbound is caught. `match.possessionCap` counts from it. */
  tripAt: number | null;
  phase: Phase;
  /** Defensive fouls by each side this half. */
  teamFouls: Record<Side, number>;
  /** This tick's events (replaced every step). */
  events: HoopsEvent[];
  finished: boolean;
  /** This trip: passes completed, whether the handler has put it on the floor, whether it is a fast break. */
  passes: number;
  drove: boolean;
  fast: boolean;
  /** The pass the holder caught, and when; null when he got it any other way. */
  caught: { from: number; at: number } | null;
}

/** Whole ticks in `s` seconds (at least one). */
export const ticks = (s: number): number => Math.max(1, Math.round(s / TICK_S));

/** A man's stats as the match plays them: drawn toward the baseline by `stat.effect`, so one good season does not decide every game. */
export function playedStats(s: HoopsStats): HoopsStats {
  const { baseline, effect } = HOOPS.stat;
  const f = (v: number): number => baseline + (v - baseline) * effect;
  return { speed: f(s.speed), strength: f(s.strength), stamina: f(s.stamina), handling: f(s.handling), shooting: f(s.shooting), iq: f(s.iq) };
}

/** The twenty from the two sheets. */
export function makeMen(teams: Record<Side, HoopsTeamSheet>): Man[] {
  return (['home', 'away'] as const)
    .flatMap((side) => [...teams[side].players, ...teams[side].bench].map((sheet, place) => ({ side, place, sheet })))
    .map((m, id) => ({ ...m, sheet: { ...m.sheet, stats: playedStats(m.sheet.stats) }, id, fouls: 0, legs: m.sheet.legs ?? 100, gas: 100, played: 0, since: 0, hurtAt: null, hurt: false }));
}

/** The ten places on the floor, with the starters in them. */
export function makePlayers(men: readonly Man[]): HoopsPlayer[] {
  return men
    .filter((m) => m.place < 5)
    .map((man, id) => {
      const body = makeBody({ x: HOOPS.court.length / 2, y: HOOPS.court.width / 2 }, speedNow(man), { x: attackDir(man.side), y: 0 }, HOOPS.move.accel);
      return {
        id,
        side: man.side,
        slot: man.place,
        man,
        get sheet() {
          return this.man.sheet;
        },
        body,
        job: 'space',
        target: { ...body.pos },
        pace: HOOPS.move.jog,
        flatUntil: 0,
      };
    });
}

export const sideOf = (st: HoopsState, side: Side): HoopsPlayer[] => st.players.filter((p) => p.side === side);
export const offenceOf = (st: HoopsState): HoopsPlayer[] => sideOf(st, st.offence);
export const defenceOf = (st: HoopsState): HoopsPlayer[] => sideOf(st, otherSide(st.offence));
/** The man in `side`'s `slot`. */
export const inSlot = (st: HoopsState, side: Side, slot: number): HoopsPlayer => st.players[(side === 'home' ? 0 : 5) + slot]!;
/** `slot`, or the other one of two that have switched on a screen. */
const swapped = (st: HoopsState, slot: number): number => (!st.swap ? slot : slot === st.swap[0] ? st.swap[1] : slot === st.swap[1] ? st.swap[0] : slot);
/** Whom `p` would be matched with had no coach said anything. */
export const ownMark = (st: HoopsState, p: HoopsPlayer): HoopsPlayer => inSlot(st, otherSide(p.side), swapped(st, p.slot));
/** The man `p` is matched with: whoever guards him, or whom he guards. The man in his own place, unless his coach has said otherwise (matchups.ts) or two defenders have switched. */
export function markOf(st: HoopsState, p: HoopsPlayer): HoopsPlayer {
  const switched = (slot: number): number => swapped(st, slot);
  const guards = st.matchUps[otherSide(st.offence)]?.guards;
  if (!guards) return ownMark(st, p);
  return inSlot(st, otherSide(p.side), p.side === st.offence ? switched(guards[p.slot]!) : guards.indexOf(switched(p.slot)));
}
/** The offence's attacked hoop. */
export const attackHoop = (st: HoopsState): Vec => hoopOf(st.offence);

/** The player holding the ball, or null. */
export function holder(st: HoopsState): HoopsPlayer | null {
  return st.ball.kind === 'held' ? st.players[st.ball.by]! : null;
}

/** The nearest of `among` to `at`, and how far. */
export function nearest(among: readonly HoopsPlayer[], at: Vec): { p: HoopsPlayer; d: number } | null {
  let best: { p: HoopsPlayer; d: number } | null = null;
  for (const p of among) {
    const d = dist(p.body.pos, at);
    if (!best || d < best.d) best = { p, d };
  }
  return best;
}

/** He stands where he is for `s` seconds. */
export function catchFlat(st: HoopsState, p: HoopsPlayer, s: number): void {
  p.flatUntil = Math.max(p.flatUntil, st.tick + ticks(s));
}

/** Is he one foul short of out? */
export const onLast = (p: HoopsPlayer): boolean => p.man.fouls === HOOPS.foul.out - 1;

/** `#7 Kelton`. */
export const tag = (p: HoopsPlayer): string => `#${p.sheet.num} ${p.sheet.name}`;

export function emit(st: HoopsState, kind: HoopsEventKind, side: Side, text: string, extra: Partial<HoopsEvent> = {}): void {
  // The man as well as his place: after a substitution the place is somebody else's.
  const man = extra.player === undefined ? {} : { man: st.players[extra.player]!.man.id };
  const assistMan = extra.assist === undefined ? {} : { assistMan: st.players[extra.assist]!.man.id };
  st.events.push({ tick: st.tick, kind, side, text, ...man, ...assistMan, ...extra });
}

/** Give `p` the ball; `passer` when it came to him by a pass. */
export function giveBall(st: HoopsState, p: HoopsPlayer, passer: number | null = null): void {
  st.ball = { kind: 'held', by: p.id, dribbling: false };
  st.caught = passer === null ? null : { from: passer, at: st.tick };
  st.drove = false;
}

/** The score line in words: `Red 12–9 Blue`. */
export function scoreLine(st: HoopsState): string {
  return `${st.teams.home.name} ${st.score.home}–${st.score.away} ${st.teams.away.name}`;
}
