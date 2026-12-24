// #329. The fight runs on its own clock. The live match only reads one
// refereed decision, with the same fallback in a skip, a replay and a worker.
import type { Side } from '../core/snapshot';
import { makeRng } from '../../utils/rng';

export type ScuffleWinner = Side | 'draw';
export interface ScuffleRecord {
  /** `certain` (the launch demo's semi, #1321) skips the roll: the first real opening after `settle` goes up. */
  mode: 'occasional' | 'scripted' | 'certain';
  decision?: { tick: number; winner: ScuffleWinner };
}
export interface Fighter {
  key: string;
  name: string;
  strength: number;
  energy: number;
}
export interface Scuffle {
  tick: number;
  home: Fighter;
  away: Fighter;
  offender: Side;
  cause: 'high' | 'big-hit' | 'ruck';
  automatic: ScuffleWinner;
}

export const SCUFFLE = {
  // Only for bare simulations without a fixture log. Preserve legacy replays.
  on: 0, high: .14, bigHit: .03, ruck: .003, hothead: .55, hitman: .25, tight: .25,
  draw: .14, strength: .004, legs: .14, carry: .025,
  settle: 40,
};

export function isScuffleRecord(input: unknown): input is ScuffleRecord {
  if (!input || typeof input !== 'object') return false;
  const {mode, decision} = input as ScuffleRecord;
  if (!['occasional', 'scripted', 'certain'].includes(mode)) return false;
  return decision === undefined || !!decision && Number.isSafeInteger(decision.tick) && decision.tick >= 0
    && ['home','away','draw'].includes(decision.winner);
}

export function scuffleChance(cause: Scuffle['cause'], hothead: number, hitman: number, margin: number): number {
  const base = cause === 'high' ? SCUFFLE.high : cause === 'big-hit' ? SCUFFLE.bigHit : SCUFFLE.ruck;
  return Math.min(1, base * (1 + hothead * SCUFFLE.hothead + hitman * SCUFFLE.hitman
    + (Math.abs(margin) <= 6 ? SCUFFLE.tight : 0)));
}

export function autoScuffle(seed: number, tick: number, home: Fighter, away: Fighter): ScuffleWinner {
  const roll = makeRng((seed ^ tick ^ 0x70696c65) >>> 0).next();
  if (roll < SCUFFLE.draw) return 'draw';
  const edge = (home.strength - away.strength) * SCUFFLE.strength + (home.energy - away.energy) * SCUFFLE.legs;
  return (roll - SCUFFLE.draw) / (1 - SCUFFLE.draw) < Math.max(.1, Math.min(.9, .5 + edge)) ? 'home' : 'away';
}
