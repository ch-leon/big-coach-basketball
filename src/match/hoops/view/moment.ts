// src/match/hoops/view/moment.ts — the biggest moments, played slowly and seen close: a dunk
// or a lob (show/choreo.ts says how), a shot for the lead in the last minute, and one in the
// air as the clock runs out. It says how fast the picture plays and how far the camera leans
// in, from what is on screen alone, so both are back to normal the moment it has passed, and
// after a seek. A shot is slowed whether it will go in or not: the pace never gives it away.
//
// The scene feeds the pace to the Runner as less real time: the match plays the same ticks.
import { SLOW_MOTION_KEY as SLOW_KEY } from '../../../core/storageKeys';
import { TICK_S } from '../../core/engine';
import { distToHoop } from '../court';
import type { HoopsSnapshot } from '../snapshot';
import type { Moments } from './anim';
import { focusOf, paceOf, type Show } from './show/choreo';

export const MOMENT = {
  /** The last of the match, seconds on the clock of the last quarter or an overtime. */
  last: 60,
  /** The pace in the air, the share of the flight it takes to get down to it, and seconds of match time to be back at full pace once it lands. */
  pace: 0.4,
  into: 0.2,
  back: 0.45,
  /** How far the camera leans in, and the longest shot it does it for, metres: a longer one leaves the window. */
  focus: 1,
  far: 9,
} as const;

/** A big shot: in the air, `a` of the way (0..1), or landed `s` seconds ago. */
export interface BigShot {
  by: 'home' | 'away';
  why: 'lead' | 'buzzer';
  a: number;
  /** Seconds since it went in; negative in the air. */
  s: number;
  /** Close enough to lean in on. */
  near: boolean;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number): number => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};

/** `left` is what the clock shows as the shot comes down. */
const why = (s: HoopsSnapshot, left: number, behind: number, points: number, atBuzzer: boolean): BigShot['why'] | null => {
  const last = s.clock.quarter >= s.clock.quarters && left <= MOMENT.last + 1e-6;
  if (last && behind >= 0 && points > behind) return 'lead';
  return atBuzzer ? 'buzzer' : null;
};

/** The big shot on screen at `time`, if there is one: a basket from the floor that would put his side in front in the last minute, or that comes down after the clock has run out. */
export function bigShot(s: HoopsSnapshot, m: Moments, time: number): BigShot | null {
  // (Every ball in a shootout is thrown up in the last minute.)
  if (s.exhibition) return null;
  const b = s.ball;
  if (b.kind === 'shot') {
    if (b.points === 1) return null;
    const by = s.players[b.shooter]!.side;
    const flight = (b.t0 + b.ticks - s.tick) * TICK_S;
    const left = s.clock.game - (s.clock.running ? flight : 0);
    const w = why(s, left, s.score[by === 'home' ? 'away' : 'home'] - s.score[by], b.points, left <= 1e-6);
    return w && { by, why: w, a: clamp01((time - b.t0) / b.ticks), s: (time - b.t0 - b.ticks) * TICK_S, near: distToHoop(b.at ?? b.from, s.dir) <= MOMENT.far };
  }
  // Down and in: the same shot, for as long as it takes to come back to full pace.
  const since = (time - m.makeTick) * TICK_S;
  if (!(since >= 0 && since < MOMENT.back) || m.makePoints < 2 || s.phase === 'over') return null;
  const left = s.clock.game + (s.clock.running ? (s.tick - m.makeTick) * TICK_S : 0);
  const w = why(s, left, s.score[m.makeSide === 'home' ? 'away' : 'home'] - (s.score[m.makeSide] - m.makePoints), m.makePoints, m.makeHorn);
  return w && { by: m.makeSide, why: w, a: 1, s: since, near: true };
}

export interface Playback {
  /** Share of real time the match plays at. */
  pace: number;
  /** How far the camera leans in, 0..1. */
  focus: number;
}
const NORMAL: Playback = { pace: 1, focus: 0 };

/** How to play what is on screen. A dunk's own show has the say while there is one. `on` false: everything at one pace, from where the camera stands. */
export function playback(show: Show | null, shot: BigShot | null, on: boolean): Playback {
  if (!on) return NORMAL;
  if (show) return { pace: paceOf(show), focus: focusOf(show) };
  if (!shot) return NORMAL;
  const slow = shot.s >= 0 ? 1 - smooth(shot.s / MOMENT.back) : smooth(shot.a / MOMENT.into);
  return { pace: 1 - (1 - MOMENT.pace) * slow, focus: shot.near ? MOMENT.focus : 0 };
}

// ── The switch ───────────────────────────────────────────────────────────────

const storage = (): Storage | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined; // Storage blocked: on each time.
  }
};
export const calmDevice = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Whether big moments are slowed, kept on this device: the match lab and the club's matches share it. */
export class SlowMotion {
  private wanted: boolean;
  /** The device asks for less motion: it stays off whatever was chosen. */
  readonly barred: boolean;

  constructor(private readonly store: Pick<Storage, 'getItem' | 'setItem'> | undefined = storage(), barred = calmDevice()) {
    this.barred = barred;
    let kept: string | null = null;
    try {
      kept = store?.getItem(SLOW_KEY) ?? null;
    } catch {
      // Not remembered, but it still works.
    }
    this.wanted = kept !== '0';
  }

  get on(): boolean {
    return this.wanted && !this.barred;
  }

  toggle(): void {
    if (this.barred) return;
    this.wanted = !this.wanted;
    try {
      this.store?.setItem(SLOW_KEY, this.wanted ? '1' : '0');
    } catch {
      // As above.
    }
  }
}

/** Every match on this page asks this one. */
export const slowMotion = new SlowMotion();
