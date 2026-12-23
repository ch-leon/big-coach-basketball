// src/match/hoops/sound/presets.ts — the sounds themselves, as numbers: tones and bursts
// of noise with their envelopes, in the shape of the rugby match's SFX tables
// (src/fx/audio.ts), and how the crowd's layers mix. No recordings. Phone speakers give
// little below 250 Hz, so every low thump also has a voice above that. Pure data.
import type { SoundName } from './cues';

export interface Tone {
  type: OscillatorType;
  freq: number;
  /** Glides here by its end. */
  to?: number;
  start?: number;
  duration: number;
  gain: number;
  attack?: number;
  /** Stays at its peak this long before it dies away (a horn, a whistle). */
  hold?: number;
}

export interface Burst {
  filter: 'lowpass' | 'bandpass' | 'highpass';
  freq: number;
  to?: number;
  q?: number;
  start?: number;
  duration: number;
  gain: number;
  attack?: number;
}

export interface Preset {
  tones: readonly Tone[];
  bursts: readonly Burst[];
  /** The same sound again within this many real seconds is dropped, whatever the speed: no pile-up. */
  gap: number;
  /** How far its pitch wanders from one to the next, either way, so repeats don't sound stamped out. */
  vary?: number;
  /** Dropped first when a lot is sounding at once. */
  small?: boolean;
}

export const PRESETS: Readonly<Record<SoundName, Preset>> = {
  // Ball on boards: a hollow thump with the ball's own short ring over it.
  bounce: {
    tones: [
      { type: 'sine', freq: 150, to: 82, duration: 0.13, gain: 0.5 },
      { type: 'triangle', freq: 410, to: 290, duration: 0.06, gain: 0.2 },
    ],
    bursts: [{ filter: 'lowpass', freq: 1500, duration: 0.025, gain: 0.25 }],
    gap: 0.15,
    vary: 0.05,
    small: true,
  },
  // Dropped or knocked down to the floor: the same, with a second, smaller bounce.
  land: {
    tones: [
      { type: 'sine', freq: 140, to: 78, duration: 0.14, gain: 0.45 },
      { type: 'triangle', freq: 390, to: 280, duration: 0.06, gain: 0.18 },
      { type: 'sine', freq: 150, to: 85, start: 0.3, duration: 0.1, gain: 0.2 },
      { type: 'triangle', freq: 410, to: 300, start: 0.3, duration: 0.05, gain: 0.08 },
    ],
    bursts: [{ filter: 'lowpass', freq: 1400, duration: 0.025, gain: 0.22 }],
    gap: 0.3,
    vary: 0.04,
    small: true,
  },
  // Pushed off the fingers.
  pass: {
    tones: [],
    bursts: [{ filter: 'bandpass', freq: 500, to: 1300, q: 0.9, duration: 0.09, gain: 0.16, attack: 0.03 }],
    gap: 0.15,
    vary: 0.06,
    small: true,
  },
  // Into two hands.
  catch: {
    tones: [{ type: 'triangle', freq: 300, to: 200, duration: 0.05, gain: 0.2 }],
    bursts: [{ filter: 'bandpass', freq: 950, q: 0.8, duration: 0.045, gain: 0.32 }],
    gap: 0.12,
    vary: 0.07,
    small: true,
  },
  // A hand to the ball: sharper than a catch.
  slap: {
    tones: [{ type: 'triangle', freq: 420, to: 240, duration: 0.05, gain: 0.22 }],
    bursts: [{ filter: 'bandpass', freq: 1900, q: 0.7, duration: 0.06, gain: 0.55 }],
    gap: 0.15,
    vary: 0.05,
  },
  // The swish: cord snapping up, then settling.
  net: {
    tones: [],
    bursts: [
      { filter: 'bandpass', freq: 2300, to: 5200, q: 0.8, duration: 0.17, gain: 0.6, attack: 0.02 },
      { filter: 'bandpass', freq: 4200, to: 2400, q: 0.9, start: 0.13, duration: 0.24, gain: 0.3, attack: 0.03 },
    ],
    gap: 0.25,
    vary: 0.04,
  },
  // Iron: partials that don't line up, dying quickly.
  rim: {
    tones: [
      { type: 'triangle', freq: 392, to: 384, duration: 0.3, gain: 0.26 },
      { type: 'sine', freq: 1046, duration: 0.24, gain: 0.13 },
      { type: 'sine', freq: 1723, duration: 0.16, gain: 0.09 },
      { type: 'sine', freq: 2590, duration: 0.09, gain: 0.05 },
    ],
    bursts: [{ filter: 'bandpass', freq: 1400, q: 0.7, duration: 0.03, gain: 0.35 }],
    gap: 0.2,
    vary: 0.06,
  },
  // Glass: a flat knock.
  board: {
    tones: [
      { type: 'triangle', freq: 235, to: 180, duration: 0.13, gain: 0.32 },
      { type: 'sine', freq: 620, to: 560, duration: 0.07, gain: 0.12 },
    ],
    bursts: [{ filter: 'lowpass', freq: 1100, duration: 0.04, gain: 0.35 }],
    gap: 0.2,
    vary: 0.05,
  },
  // Slammed through: the ring takes his weight and rattles as he lets go.
  dunk: {
    tones: [
      { type: 'sine', freq: 120, to: 60, duration: 0.24, gain: 0.5 },
      { type: 'triangle', freq: 330, to: 310, duration: 0.42, gain: 0.32 },
      { type: 'sine', freq: 890, duration: 0.3, gain: 0.15 },
      { type: 'sine', freq: 1480, duration: 0.2, gain: 0.1 },
      { type: 'triangle', freq: 360, start: 0.2, duration: 0.2, gain: 0.12 },
    ],
    bursts: [{ filter: 'lowpass', freq: 1500, duration: 0.07, gain: 0.55 }],
    gap: 0.3,
    vary: 0.03,
  },
  // Rubber on polish: a chirp up.
  squeak: {
    tones: [
      { type: 'sawtooth', freq: 1250, to: 1720, duration: 0.09, gain: 0.05, attack: 0.012 },
      { type: 'sine', freq: 2500, to: 3440, duration: 0.09, gain: 0.05, attack: 0.012 },
    ],
    bursts: [{ filter: 'bandpass', freq: 2900, q: 3, duration: 0.07, gain: 0.08, attack: 0.01 }],
    gap: 0.35,
    vary: 0.14,
    small: true,
  },
  // A referee's pealess whistle: three close notes beating.
  whistle: {
    tones: [
      { type: 'sine', freq: 3080, duration: 0.42, hold: 0.3, gain: 0.09, attack: 0.012 },
      { type: 'sine', freq: 3140, duration: 0.42, hold: 0.3, gain: 0.09, attack: 0.012 },
      { type: 'sine', freq: 3560, duration: 0.42, hold: 0.3, gain: 0.05, attack: 0.012 },
    ],
    bursts: [{ filter: 'bandpass', freq: 3300, q: 2, duration: 0.42, gain: 0.05, attack: 0.02 }],
    gap: 0.6,
  },
  // The shot clock's: short and higher than the horn, so the two are told apart.
  shotBuzzer: {
    tones: [
      { type: 'square', freq: 392, duration: 0.5, hold: 0.42, gain: 0.08, attack: 0.008 },
      { type: 'sawtooth', freq: 494, duration: 0.5, hold: 0.42, gain: 0.08, attack: 0.008 },
    ],
    bursts: [],
    gap: 1,
  },
  // The end of a quarter: the arena's horn.
  buzzer: {
    tones: [
      { type: 'sawtooth', freq: 185, duration: 1.35, hold: 1.2, gain: 0.13, attack: 0.02 },
      { type: 'sawtooth', freq: 233, duration: 1.35, hold: 1.2, gain: 0.11, attack: 0.02 },
      { type: 'square', freq: 279, duration: 1.35, hold: 1.2, gain: 0.07, attack: 0.02 },
    ],
    bursts: [],
    gap: 2,
  },
};

/** Levels of the whole. */
export const MIX = {
  master: 0.8,
  /** Tones and bursts sounding at once (a bounce is three) before the small sounds are dropped, and before any is. */
  busy: 16,
  most: 40,
  /** Everything stops within this many seconds of a pause or a seek. */
  hush: 0.06,
  /** How fast the crowd comes up and settles, seconds. */
  crowdUp: 0.12,
  crowdDown: 0.6,
} as const;

/** The crowd's layers for a level of 0 to 1: a murmur, a roar over it, and clapping when they are up. */
export function crowdMix(level: number): { murmur: number; roar: number; claps: number } {
  const v = Math.max(0, Math.min(1, level));
  return { murmur: 0.3 * Math.sqrt(v), roar: 0.5 * v ** 1.8, claps: 0.4 * Math.max(0, v - 0.35) };
}
