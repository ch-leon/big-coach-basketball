// src/match/hoops/state.ts — the basketball sim's mutable state and the small helpers
// every phase module shares (spec §14: state plus phase modules, not a chain of
// classes). The phases in phases/ read and write this; sim.ts steps it and hands out
// snapshots. Nothing here rolls a dice: all randomness is the state's one seeded Rng.
import { TICK_S } from '../core/engine';
import { makeBody, type Body } from '../core/body';
import { dist, type Vec } from '../core/vec';
import type { Rng } from '../../utils/rng';
import { attackDir, hoopOf, otherSide, type Side } from './court';
import { HOOPS } from './knobs';
import { topSpeed, type HoopsPlayerSheet, type HoopsTeamSheet } from './sheets';
import type { HoopsBall, HoopsEvent, HoopsEventKind, Job } from './snapshot';

export interface HoopsPlayer {
  id: number;
  side: Side;
  /** 0..4: PG, SG, SF, PF, C. A defender guards the attacker in his own slot. */
  slot: number;
  sheet: HoopsPlayerSheet;
  body: Body;
  job: Job;
  /** Where he is heading this tick, and at what fraction of his top speed. */
  target: Vec;
  pace: number;
}

export interface DriveState {
  start: number;
  outcome: 'blow-by' | 'contained' | 'pull-up';
  revealAt: number;
  /** Where the drive is going: the rim, or where a contained drive stalls. */
  target: Vec;
  /** The help defender, once one has left his man; null when nobody came. */
  helper: number | null;
}

export type Phase =
  | { kind: 'inbound'; start: number; stage: 'fetch' | 'set'; inbounder: number; receiver: number; setAt: number }
  | { kind: 'bring-up'; start: number; outletAt: number | null }
  | { kind: 'half-court'; start: number; nextLook: number; drive: DriveState | null }
  | { kind: 'shot'; start: number; shooter: number; releaseAt: number; style: 'catch' | 'dribble' | 'set'; late: boolean }
  | { kind: 'rebound'; start: number; winner: number; offensive: boolean }
  | { kind: 'over'; start: number };

export interface HoopsState {
  tick: number;
  rng: Rng;
  teams: Record<Side, HoopsTeamSheet>;
  /** Ten players: home 0..4, away 5..9, each in position order. */
  players: HoopsPlayer[];
  ball: HoopsBall;
  offence: Side;
  score: Record<Side, number>;
  possession: number;
  possessions: number;
  phase: Phase;
  /** This tick's events (replaced every step). */
  events: HoopsEvent[];
  finished: boolean;
  /** This trip: passes completed, when the handler caught it, whether he has put it on the floor. */
  passes: number;
  caughtAt: number;
  drove: boolean;
}

/** Whole ticks in `s` seconds (at least one). */
export const ticks = (s: number): number => Math.max(1, Math.round(s / TICK_S));

export function makePlayers(teams: Record<Side, HoopsTeamSheet>): HoopsPlayer[] {
  const out: HoopsPlayer[] = [];
  for (const side of ['home', 'away'] as const) {
    teams[side].players.forEach((sheet, slot) => {
      const body = makeBody({ x: HOOPS.court.length / 2, y: HOOPS.court.width / 2 }, topSpeed(sheet.stats.speed), { x: attackDir(side), y: 0 }, HOOPS.move.accel);
      out.push({ id: out.length, side, slot, sheet, body, job: 'space', target: { ...body.pos }, pace: HOOPS.move.jog });
    });
  }
  return out;
}

export const sideOf = (st: HoopsState, side: Side): HoopsPlayer[] => st.players.filter((p) => p.side === side);
export const offenceOf = (st: HoopsState): HoopsPlayer[] => sideOf(st, st.offence);
export const defenceOf = (st: HoopsState): HoopsPlayer[] => sideOf(st, otherSide(st.offence));
/** The man in `side`'s `slot`. */
export const inSlot = (st: HoopsState, side: Side, slot: number): HoopsPlayer => st.players[(side === 'home' ? 0 : 5) + slot]!;
/** The defender guarding attacker `p` (same slot, other side). */
export const markOf = (st: HoopsState, p: HoopsPlayer): HoopsPlayer => inSlot(st, otherSide(p.side), p.slot);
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

/** `#7 Kelton`. */
export const tag = (p: HoopsPlayer): string => `#${p.sheet.num} ${p.sheet.name}`;

export function emit(st: HoopsState, kind: HoopsEventKind, side: Side, text: string, extra: Partial<HoopsEvent> = {}): void {
  st.events.push({ tick: st.tick, kind, side, text, ...extra });
}

/** Give `p` the ball (a catch, a rebound, picking it up). */
export function giveBall(st: HoopsState, p: HoopsPlayer): void {
  st.ball = { kind: 'held', by: p.id, dribbling: false };
  st.caughtAt = st.tick;
  st.drove = false;
}

/** The score line in words: `Red 12–9 Blue`. */
export function scoreLine(st: HoopsState): string {
  return `${st.teams.home.name} ${st.score.home}–${st.score.away} ${st.teams.away.name}`;
}
