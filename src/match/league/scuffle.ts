// #329. The fight runs on its own clock. The live match only reads one
// refereed decision, with the same fallback in a skip, a replay and a worker.
import type { Side } from '../core/snapshot';
import { makeRng } from '../../utils/rng';

export type ScuffleWinner = Side | 'draw';
export interface ScuffleRecord {
  mode: 'occasional' | 'scripted';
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
  // Off for normal matches until the lab playtest. The balance harness can opt in.
  on: 0, high: .14, bigHit: .03, ruck: .003, hothead: .55, hitman: .25, tight: .25,
  draw: .14, strength: .004, legs: .14, carry: .025,
};

export function isScuffleRecord(input: unknown): input is ScuffleRecord {
  if (!input || typeof input !== 'object') return false;
  const {mode, decision} = input as ScuffleRecord;
  if (mode !== 'occasional' && mode !== 'scripted') return false;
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

export const WHISTLE_MS = 6000;
const STEP_MS = 10;
const approach = (x: number, target: number, speed: number) => x + Math.max(-speed, Math.min(speed, target-x));

/** Positions are along the line between the two jumpers. The coach is always
 * on the left. The rival commits to a wind-up and can be dodged or braced. */
export class Handbags {
  elapsed = 0;
  mine = 0;
  theirs = 0;
  me = 0;
  them = 1;
  target = 0;
  braced = false;
  private remainder = 0;
  private strikeAt = -1;
  private rivalAt = 1200;
  private nextSwing = 0;
  private meHit = -1;
  private themHit = -1;
  impact = '';
  impactAt = -1000;

  get windingUp() { return this.rivalAt - this.elapsed <= 520 && !this.rivalSwing; }
  get rivalSwing() { return this.elapsed < this.rivalAt - 1000 && this.elapsed >= 1200; }
  get swinging() { return this.elapsed < this.strikeAt + 170 && this.strikeAt >= 0; }
  get ready() { return !this.over && !this.braced && this.elapsed >= this.nextSwing; }
  get over() { return this.elapsed >= WHISTLE_MS || this.mine >= 2 || this.theirs >= 2; }
  get result(): 'me' | 'them' | 'draw' {
    return this.mine === this.theirs ? 'draw' : this.mine > this.theirs ? 'me' : 'them';
  }

  move(fraction: number) { this.target = Math.max(-1,Math.min(1,fraction)) * .48; }
  brace(active: boolean) { this.braced = active && !this.swinging; }

  swing() {
    if (!this.ready) return;
    this.strikeAt = this.elapsed + 130;
    this.nextSwing = this.elapsed + 670;
  }

  advance(ms: number) {
    this.remainder += ms;
    while (!this.over && this.remainder >= STEP_MS) {
      this.remainder -= STEP_MS;
      this.step();
    }
  }

  private say(text: string) { this.impact = text; this.impactAt = this.elapsed; }

  private step() {
    this.elapsed += STEP_MS;
    if (this.elapsed >= this.meHit) this.me = approach(this.me, this.target, .035);
    if (this.elapsed >= this.themHit && !this.windingUp) {
      this.them = approach(this.them, Math.max(.64, this.me + .94), .014);
    }
    const gap = this.them - this.me;
    if (this.elapsed === this.strikeAt) {
      // A rival with both hands on the jersey can turn a rushed swing aside.
      if (gap > 1.09) this.say('AIR!');
      else if (!this.windingUp && this.elapsed % 1200 < 480 && this.me < .2) this.say('BLOCKED');
      else {
        this.mine++;
        this.them = 1.48;
        this.themHit = this.elapsed + 300;
        this.say('CLEAN!');
      }
    }
    if (!this.over && this.elapsed === this.rivalAt) {
      if (this.themHit >= this.elapsed || gap > 1.15) this.say('MISSED!');
      else if (this.braced) this.say('BRACED!');
      else {
        this.theirs++;
        this.me = -.52;
        this.meHit = this.elapsed + 250;
        this.say('OOF!');
      }
      this.rivalAt += 1200;
    }
  }
}
