import { inFinalsTrial } from '../prologue/finalsTrial';
import { changesRow } from '../ui/whatsNew';
import { clubLoopOn } from '../systems/clubLoop';
// src/fx/audio.ts — WebAudio-synthesised SFX and the match crowd. See BAK-200 (WU-13)
// and ARCHITECTURE §4 (settings) / §5 (event bus). No binary assets: every sound
// is generated at runtime from oscillators and noise buffers.
//
// Design notes for testability & the browser autoplay policy:
//  - All WebAudio construction is guarded behind typeof-window / AudioContext
//    checks so Vitest's node environment never builds a real context. Tests inject
//    a minimal fake context into the AudioEngine constructor.
//  - The pure math (volume clamp, master gain, sfx preset tables, crowd levels) is
//    exported as free functions and unit-tested without any audio at all.
//  - There is no background music under play or on the club screens (the old
//    chiptune loops went on 7 Dec 2026). Leon's music plays only at the big
//    moments (#977): the match intros, a full-time win and a premiership (MUSIC_CUES,
//    files in public/audio/music), and the title song (titleMusic.ts).
//  - The context starts suspended; initAudio() registers a one-time, self-removing
//    pointer/key listener that resume()s it on the first user gesture.

import { openAllUnlocks } from '../systems/unlocks';
import { spendsPointsMyself, setSpendPointsMyself } from '../systems/training';
import { commentaryMode, devSettingsEntryVisible } from '../labs/flags';
import { unlockPhoneVoice } from './voiceCommentary';
import { musicAllowed, writeSoundPrefs } from './titleMusic';
import { bus, type Events } from '../core/events';
import type { MatchEvent } from '../sim/events';
import { applyMomentumEvent, decayMomentum } from '../sim/weather';
import { getState, setState, setMatchSettings, type GameState } from '../core/state';
import { el, button, openModal, closeModal, screenKey, segmented } from '../ui/dom';
import { TEXT_SIZES, textSizeOf } from '../ui/textSize';
import { haptic, hapticsAvailable } from '../ui/haptics';
import { applyNamesFile, deleteRetiredClassicSave, downloadNames, downloadRetiredClassicSave, downloadSave, getActiveSlot, importIntoSlotForPlayer, listRetiredClassicSaves, pickSaveFile, save } from '../core/save';
import { CLASSIC_RETIRED_TEXT, isClassicSave } from '../core/classicSave';
import { BRAND } from '../brand';
import { startTutorial } from '../ui/tutorial';
import { leagueSeasonView } from '../systems/leagueSeasonView';
import { canInstall, promptInstall } from './pwa';
import { privacyLink } from '../ui/privacyLink';
import { careerNamespace } from '../core/storage/local';
import { currentCareerMode } from '../labs/coordinateSwitch';
import { withSlotWriter } from '../core/storage/writerSession';

// ── Public sfx names (BAK-200) ─────────────────────────────────────────────

export type SfxName =
  | 'click' | 'coin' | 'build' | 'cheer' | 'tackle' | 'try' | 'groan'
  // The match (#635): the referee, the boot, the posts, a break, a big hit and the full-time stings.
  | 'whistle' | 'whistleLong' | 'siren' | 'boot' | 'goal' | 'miss' | 'whoosh' | 'tackleBig'
  | 'stingWin' | 'stingDraw' | 'stingLoss'
  // A coach's call paid off (#639).
  | 'callPaid'
  // The set-play tap itself (#825): a short hit, not the pay-off.
  | 'playCalled';

// ── Pure helpers (unit-tested; no WebAudio) ────────────────────────────────

/** Clamp an incoming volume to the [0,1] range. NaN → 0. */
export function clampVolume(v: number): number {
  if (Number.isNaN(v)) return 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

/** Master gain from settings: muted → 0, else the clamped volume. */
export function masterGainFor(settings: { muted: boolean; volume: number }): number {
  return settings.muted ? 0 : clampVolume(settings.volume);
}

/** A single scheduled oscillator segment within an SFX preset. */
export interface SfxTone {
  type: OscillatorType;
  freq: number; // Hz (frequency at note start)
  freqEnd?: number; // Hz (linear ramp target, if a glide is wanted)
  start: number; // offset seconds from sfx trigger
  duration: number; // seconds
  gain: number; // peak gain 0..1 (before master)
  attack: number; // seconds to reach peak
}

/** A noise segment (white-noise buffer through an optional filter). */
export interface SfxNoise {
  filter?: 'lowpass' | 'bandpass';
  freqStart: number; // filter cutoff/centre at start
  freqEnd?: number; // filter sweep target
  Q?: number;
  start: number; // offset seconds
  duration: number; // seconds
  gain: number; // peak gain 0..1
  attack: number; // seconds to peak
}

export interface SfxPreset {
  tones: SfxTone[];
  noises: SfxNoise[];
}

/**
 * SFX preset tables — the exact oscillator/envelope parameters from the BAK-200
 * spec. Pure data so tests can assert them without a real AudioContext.
 */
export const SFX_PRESETS: Record<SfxName, SfxPreset> = {
  // square osc 660Hz, 40ms, fast decay envelope.
  click: {
    tones: [{ type: 'square', freq: 660, start: 0, duration: 0.04, gain: 0.3, attack: 0.002 }],
    noises: [],
  },
  // two sine notes 988Hz→1319Hz, 70ms each, rising.
  coin: {
    tones: [
      { type: 'sine', freq: 988, start: 0, duration: 0.07, gain: 0.3, attack: 0.005 },
      { type: 'sine', freq: 1319, start: 0.07, duration: 0.07, gain: 0.3, attack: 0.005 },
    ],
    noises: [],
  },
  // white-noise buffer through lowpass ~400Hz, 120ms "thud", short attack.
  build: {
    tones: [],
    noises: [
      { filter: 'lowpass', freqStart: 400, start: 0, duration: 0.12, gain: 0.5, attack: 0.005 },
    ],
  },
  // white noise through bandpass sweeping 300→2000Hz, 900ms swell envelope.
  cheer: {
    tones: [],
    noises: [
      {
        filter: 'bandpass',
        freqStart: 300,
        freqEnd: 2000,
        Q: 1.2,
        start: 0,
        duration: 0.9,
        gain: 0.35,
        attack: 0.35, // long swell in
      },
    ],
  },
  // sine 90Hz + noise burst, 150ms, sharp attack low thump.
  tackle: {
    tones: [{ type: 'sine', freq: 90, start: 0, duration: 0.15, gain: 0.5, attack: 0.002 }],
    noises: [
      { filter: 'lowpass', freqStart: 1200, start: 0, duration: 0.08, gain: 0.35, attack: 0.001 },
    ],
  },
  // 4-note square arpeggio (C-E-G-C', 90ms/note) fanfare.
  try: {
    tones: [
      { type: 'square', freq: 523.25, start: 0.0, duration: 0.09, gain: 0.3, attack: 0.003 }, // C5
      { type: 'square', freq: 659.25, start: 0.09, duration: 0.09, gain: 0.3, attack: 0.003 }, // E5
      { type: 'square', freq: 783.99, start: 0.18, duration: 0.09, gain: 0.3, attack: 0.003 }, // G5
      { type: 'square', freq: 1046.5, start: 0.27, duration: 0.12, gain: 0.3, attack: 0.003 }, // C6
    ],
    noises: [],
  },
  // A try against (#634): a low falling sawtooth sigh under a dull noise murmur, no jingle.
  groan: {
    tones: [{ type: 'sawtooth', freq: 170, freqEnd: 90, start: 0, duration: 0.7, gain: 0.16, attack: 0.08 }],
    noises: [{ filter: 'lowpass', freqStart: 500, freqEnd: 220, Q: 0.7, start: 0, duration: 0.8, gain: 0.3, attack: 0.15 }],
  },
  // The referee's whistle (#635): two sines a few Hz apart beat into a warble, with a little breath.
  whistle: {
    tones: [
      { type: 'sine', freq: 2800, start: 0, duration: 0.38, gain: 0.14, attack: 0.012 },
      { type: 'sine', freq: 2860, start: 0, duration: 0.38, gain: 0.14, attack: 0.012 },
    ],
    noises: [{ filter: 'bandpass', freqStart: 3200, Q: 2, start: 0, duration: 0.38, gain: 0.05, attack: 0.02 }],
  },
  // Half-time and full time: a short blast and a long one.
  whistleLong: {
    tones: [
      { type: 'sine', freq: 2800, start: 0, duration: 0.3, gain: 0.14, attack: 0.012 },
      { type: 'sine', freq: 2860, start: 0, duration: 0.3, gain: 0.14, attack: 0.012 },
      { type: 'sine', freq: 2800, start: 0.4, duration: 0.8, gain: 0.14, attack: 0.012 },
      { type: 'sine', freq: 2860, start: 0.4, duration: 0.8, gain: 0.14, attack: 0.012 },
    ],
    noises: [{ filter: 'bandpass', freqStart: 3200, Q: 2, start: 0, duration: 1.2, gain: 0.04, attack: 0.02 }],
  },
  // The hooter: a steady low sawtooth pair, a touch out of tune.
  siren: {
    tones: [
      { type: 'sawtooth', freq: 233, start: 0, duration: 1.4, gain: 0.07, attack: 0.06 },
      { type: 'sawtooth', freq: 237, start: 0, duration: 1.4, gain: 0.07, attack: 0.06 },
    ],
    noises: [],
  },
  // A boot on the ball: a short glide down and a snap of leather. Higher and drier than a tackle.
  boot: {
    tones: [{ type: 'sine', freq: 170, freqEnd: 70, start: 0, duration: 0.11, gain: 0.45, attack: 0.002 }],
    noises: [{ filter: 'bandpass', freqStart: 1600, Q: 1, start: 0, duration: 0.04, gain: 0.3, attack: 0.001 }],
  },
  // A goal kicked: a bright "ting" off the posts.
  goal: {
    tones: [
      { type: 'sine', freq: 1760, start: 0, duration: 0.55, gain: 0.2, attack: 0.002 },
      { type: 'sine', freq: 2637, start: 0, duration: 0.35, gain: 0.08, attack: 0.002 },
    ],
    noises: [],
  },
  // A miss: a dull, falling thunk.
  miss: {
    tones: [{ type: 'triangle', freq: 260, freqEnd: 120, start: 0, duration: 0.32, gain: 0.22, attack: 0.01 }],
    noises: [{ filter: 'lowpass', freqStart: 350, start: 0, duration: 0.2, gain: 0.2, attack: 0.005 }],
  },
  // A line break: air rushing past, swelling then gone.
  whoosh: {
    tones: [],
    noises: [{ filter: 'bandpass', freqStart: 400, freqEnd: 2800, Q: 1, start: 0, duration: 0.5, gain: 0.3, attack: 0.2 }],
  },
  // A big hit: louder and lower than the 90 Hz tackle, a longer body under the crack.
  tackleBig: {
    tones: [{ type: 'sine', freq: 62, freqEnd: 45, start: 0, duration: 0.3, gain: 0.7, attack: 0.002 }],
    noises: [{ filter: 'lowpass', freqStart: 900, start: 0, duration: 0.14, gain: 0.5, attack: 0.001 }],
  },
  // Full-time stings, played just after the whistle (the engine delays them). A win is a bright run up, a
  // draw two level notes, a loss a slow fall; none of them is a cheerful jingle.
  stingWin: {
    tones: [
      { type: 'square', freq: 523.25, start: 0.0, duration: 0.12, gain: 0.22, attack: 0.003 },
      { type: 'square', freq: 659.25, start: 0.12, duration: 0.12, gain: 0.22, attack: 0.003 },
      { type: 'square', freq: 783.99, start: 0.24, duration: 0.12, gain: 0.22, attack: 0.003 },
      { type: 'square', freq: 1046.5, start: 0.36, duration: 0.6, gain: 0.22, attack: 0.003 },
    ],
    noises: [],
  },
  stingDraw: {
    tones: [
      { type: 'triangle', freq: 392, start: 0, duration: 0.25, gain: 0.25, attack: 0.01 },
      { type: 'triangle', freq: 392, start: 0.3, duration: 0.5, gain: 0.25, attack: 0.01 },
    ],
    noises: [],
  },
  stingLoss: {
    tones: [
      { type: 'triangle', freq: 329.63, start: 0.0, duration: 0.3, gain: 0.28, attack: 0.01 },
      { type: 'triangle', freq: 293.66, start: 0.3, duration: 0.3, gain: 0.28, attack: 0.01 },
      { type: 'triangle', freq: 261.63, start: 0.6, duration: 0.3, gain: 0.28, attack: 0.01 },
      { type: 'triangle', freq: 196, start: 0.9, duration: 0.9, gain: 0.28, attack: 0.01 },
    ],
    noises: [],
  },
  // The set-play tap (#825): a crack and two short squares, done inside a tenth of a second.
  playCalled: {
    tones: [
      { type: 'square', freq: 494, start: 0, duration: 0.04, gain: 0.32, attack: 0.001 },
      { type: 'square', freq: 740, start: 0.035, duration: 0.055, gain: 0.26, attack: 0.001 },
    ],
    noises: [{ filter: 'bandpass', freqStart: 2400, freqEnd: 600, Q: 0.7, start: 0, duration: 0.05, gain: 0.4, attack: 0.001 }],
  },
  // A coach's call paid off (#639): three sine notes rising (A5, D6, F#6), light and short.
  callPaid: {
    tones: [
      { type: 'sine', freq: 880, start: 0, duration: 0.08, gain: 0.25, attack: 0.004 },
      { type: 'sine', freq: 1174.7, start: 0.07, duration: 0.08, gain: 0.25, attack: 0.004 },
      { type: 'sine', freq: 1480, start: 0.14, duration: 0.16, gain: 0.25, attack: 0.004 },
    ],
    noises: [],
  },
};

/** Map a match-event kind to an SFX (or null). Exported for testing. */
export function sfxForMatchEventKind(kind: string): SfxName | null {
  if (kind === 'try') return 'try';
  if (kind === 'big-hit') return 'tackleBig';
  if (kind === 'tackle') return 'tackle';
  return null;
}

/** One sound a match event asks for: which, how loud against its preset, how late, and whether its pitch varies. */
export interface SfxCue {
  name: SfxName;
  /** Multiplies the preset's gain (default 1). */
  gain?: number;
  /** Seconds to wait before it starts (the full-time sting waits for the whistle). */
  delay?: number;
  /** Nudge the pitch a little so repeats do not sound identical. */
  vary?: boolean;
}

/** The slice of a MatchEvent the sound mapping reads. */
export interface SoundEvent {
  kind: string;
  teamId: string;
  detail?: string;
}

/**
 * Every sound a match event makes (#635), in order. `cheers` is whether a try for this event's side is
 * one the crowd cheers (see sfxForTry). The whistle kinds are the referee's: kick-off, half-time (and golden
 * point), full time, a man to the sin bin. A kick of any kind is a boot; a kick at goal also rings or misses.
 * An ordinary tackle is softer than a big hit, which is both louder (its own preset) and lower.
 */
export function soundsForMatchEvent(ev: SoundEvent, cheers: boolean): SfxCue[] {
  switch (ev.kind) {
    case 'try':
      return sfxForTry(cheers).map((name) => ({ name }));
    case 'tackle':
      return [{ name: 'tackle', gain: 0.6, vary: true }];
    case 'big-hit':
      return [{ name: 'tackleBig', vary: true }];
    case 'kickoff':
      return [{ name: 'whistle' }];
    case 'kick':
      return [{ name: 'boot', vary: true }];
    case 'conversion':
    case 'penalty-goal':
    case 'field-goal':
      return [{ name: 'boot' }, { name: ev.detail === 'good' ? 'goal' : 'miss', delay: 0.25 }];
    case 'half-time':
    case 'full-time':
      return [{ name: 'whistleLong' }, { name: 'siren', delay: 0.5 }];
    case 'sin-bin':
      return [{ name: 'whistle' }];
    default:
      return [];
  }
}

/** The full-time sting for the coached side's result, played after the whistle. */
export function stingForResult(own: number, theirs: number): SfxName {
  return own > theirs ? 'stingWin' : own < theirs ? 'stingLoss' : 'stingDraw';
}

// ── Music cues (#977) ──────────────────────────────────────────────────────
//
// Cuts of Leon's anthem (scripts/music-cuts.sh), played only at the big moments:
// never under the play itself, where the crowd and the commentary are the sound.
// The title song is separate (titleMusic.ts): it comes before the engine exists.

export type MusicCue = 'walkout' | 'runout' | 'restart' | 'win' | 'premiership';

export interface MusicCueSpec {
  /** File under public/audio/music/. */
  file: string;
  /** Level on the music bus, under the master volume. */
  gain: number;
  /** A higher rank cuts a lower one off; a lower one never interrupts a higher. */
  rank: number;
  /** An intro's cue: seconds into the file where the band comes in, played as the teams run out. */
  hit?: number;
}

export const MUSIC_CUES: Readonly<Record<MusicCue, MusicCueSpec>> = {
  // A final's intro: the anthem with the band already in, the hook as the teams run out, fading into the crowd.
  // The openers' beats (src/ui/openers/beats.ts) sit on these three cuts: change one and change the other.
  walkout: { file: 'walkout.m4a', gain: 0.5, rank: 1, hit: 13.44 },
  // Every other match's: Scrum Call, the same way.
  runout: { file: 'runout.m4a', gain: 0.5, rank: 1, hit: 13.44 },
  // The second half: Scrum Call's slams, the hook as they run back on.
  restart: { file: 'restart.m4a', gain: 0.5, rank: 1, hit: 3.28 },
  // A win at full time: the song's last bar and final hit, in place of the synth sting.
  win: { file: 'win.m4a', gain: 0.65, rank: 2 },
  // A Grand Final won: the vocal final chorus to the end.
  premiership: { file: 'premiership.m4a', gain: 0.7, rank: 3 },
};

/** The music bus's level while a commentary clip speaks (the crowd drops to 0.25). */
export const MUSIC_DUCK = 0.4;
/** Seconds a cut music cue fades over. */
export const MUSIC_FADE = 0.6;

/** The run-out may be this far (s) off the cue's hit before the music jumps to it: a skip, or a slow load. */
export const MUSIC_HIT_SLACK = 0.25;

/** The cue an intro plays: Scrum Call, with the anthem's riff kept for the finals. */
export function introCue(intro: { half: 1 | 2; final?: boolean }): MusicCue {
  return intro.half === 2 ? 'restart' : intro.final ? 'walkout' : 'runout';
}

/**
 * A repeatable pitch multiplier in about 0.93..1.07 from a counter: the same sequence on every run, and never
 * the sim's RNG (a drawn sound must not move a match).
 */
export function pitchVariation(n: number): number {
  const h = Math.imul(n + 1, 2654435761) >>> 0;
  return 0.93 + ((h >>> 8) % 1000) / 1000 * 0.14;
}

// ── The crowd bed (#635) ───────────────────────────────────────────────────

/** Crowd gain at rest (halfway, quiet): audible, never silent. */
export const CROWD_BASE = 0.1;
/** What the ball being inside a try line's 30 m adds, at the line itself. */
export const CROWD_ZONE = 0.22;
/** What a fully one-sided momentum adds. */
export const CROWD_MOMENTUM = 0.1;
/** Noise is dense: the level above is scaled down by this on its way to the gain node, so the bed sits under the one-shots (measured offline: RMS about 0.07 near a line, a try is 0.03). */
export const CROWD_OUT = 0.35;
/** Extra swell, decaying, on a moment. */
export const CROWD_SWELL: Readonly<Record<string, number>> = { 'try': 0.4, 'try-against': 0.14, 'break': 0.06, 'clean-break': 0.22, 'big-hit': 0.08, 'goal': 0.1 };
/** A goal-line stand holds the bed up through the routine events of the next few plays. */
export const CROWD_STAND = { lift: 0.17, seconds: 5 };

/**
 * Steady crowd level (before swells) from the ball's length position `x` (0..100, either try line at an
 * end) and momentum (-100..100). Rises smoothly from nothing at 30 m out to the full zone term on the line;
 * null position (nothing seen yet) is halfway.
 */
export function crowdLevel(x: number | null, momentum: number): number {
  const at = Math.min(Math.max(x ?? 50, 0), 100);
  const toLine = Math.min(at, 100 - at);
  const zone = Math.min(Math.max((30 - toLine) / 30, 0), 1);
  return CROWD_BASE + CROWD_ZONE * zone + CROWD_MOMENTUM * Math.min(Math.abs(momentum) / 100, 1);
}

/** How hard the crowd lifts when the coach's set play comes off (#825). A miss lifts nothing. */
export function playHitSwell(how: 'bust' | 'break' | 'try' | 'miss'): number {
  if (how === 'try') return CROWD_SWELL['try']!;
  if (how === 'break') return CROWD_SWELL['clean-break']!;
  if (how === 'bust') return 0.16;
  return 0;
}

/** The swell a match event adds to the crowd (0 for most). */
export function crowdSwellFor(ev: SoundEvent, cheers: boolean): number {
  if (ev.kind === 'try') return CROWD_SWELL[cheers ? 'try' : 'try-against'];
  if (ev.kind === 'break' || ev.kind === 'big-hit') return CROWD_SWELL[ev.kind];
  if ((ev.kind === 'conversion' || ev.kind === 'penalty-goal' || ev.kind === 'field-goal') && ev.detail === 'good') return CROWD_SWELL.goal;
  return 0;
}

/**
 * What a try sounds like (#634): the coached side's keeps the fanfare and the cheer, a try against is
 * a groan with no jingle. `ours` is false only for the other side's try in a match the player coaches;
 * the lab (nobody coached) cheers both.
 */
export function sfxForTry(ours: boolean): SfxName[] {
  return ours ? ['try', 'cheer'] : ['groan'];
}

// ── Environment guard ──────────────────────────────────────────────────────

interface AudioCtor {
  new (): AudioContext;
}

/** Resolve an AudioContext constructor, or null in non-browser/old envs. */
function resolveAudioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioCtor;
    webkitAudioContext?: AudioCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

// WebKit can finish starting a new context *after* close() resolved. Listen only
// on the discarded context and close it once more if that late start arrives.
async function closeFailedContext(ctx: AudioContext, watchStartup = true): Promise<void> {
  try {
    const starting = watchStartup && ctx.state === 'suspended';
    await ctx.close();
    if (!starting) return;
    const afterStart = (): void => {
      if (ctx.state !== 'running') return;
      ctx.removeEventListener('statechange', afterStart);
      void closeFailedContext(ctx, false);
    };
    ctx.addEventListener('statechange', afterStart);
    afterStart();
  } catch {
    // A refused audio device can also refuse cleanup. The game stays silent.
  }
}

const SFX_GAP = 0.05; // the same SFX again within this many seconds is dropped (one burst, one sound)

// ── AudioEngine ────────────────────────────────────────────────────────────

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private crowdBus: GainNode | null = null;
  private commentaryDucking = false;
  private crowd: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  /** Steady crowd level from where the ball is and the momentum; swells ride on top of it. */
  private crowdBase = CROWD_BASE;
  private crowdStandUntil = 0;
  private ballX: number | null = null;
  private momentum = 0;
  private homeId: string | null = null;
  private sfxCount = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private unsubs: (() => void)[] = [];
  private disposed = false;
  /** When each SFX last started (audio time), for SFX_GAP. */
  private sfxStarted = new Map<SfxName, number>();
  /** True while a match the player coaches is on (match:started names the player's club): a try for anyone else is a try against. */
  private coaching = false;
  /** The music cues' own gain under the master, ducked under commentary like the crowd. */
  private musicBus: GainNode | null = null;
  /** The cue sounding now, or pending its file or its delay. */
  private music: { cue: MusicCue; token: number; hitAt?: number; src?: AudioBufferSourceNode; gain?: GainNode } | null = null;
  private musicToken = 0;
  private musicBuffers = new Map<MusicCue, Promise<AudioBuffer | null>>();

  /** `ctx` injectable for tests. If omitted, one is created when available. */
  constructor(ctx?: AudioContext, private readonly preview?: { volume: number; muted: boolean }) {
    try {
      const Ctor = ctx ? null : resolveAudioCtor();
      if (Ctor) ctx = new Ctor();
    } catch {
      return; // A browser may expose AudioContext even when it cannot open one.
    }
    if (!ctx) return;

    const gain = masterGainFor(this.preview ?? getState().settings);
    try {
      this.master = ctx.createGain();
      this.master.gain.value = gain;
      // A limiter after the master (#636): the crowd, a tackle and a cheer can sum past full scale, which clips.
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -10;
      this.limiter.knee.value = 8;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.25;
      this.master.connect(this.limiter);
      this.limiter.connect(ctx.destination);
      this.ctx = ctx;
    } catch {
      this.master = null;
      this.limiter = null;
      void closeFailedContext(ctx);
    }
  }

  /** True when audio is usable (a context exists). */
  get available(): boolean {
    return this.ctx !== null;
  }

  /** True when the context is actually running (not suspended, or interrupted by a call or the lock screen). */
  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /**
   * Resume the context. No-op if running/unavailable. Safari also reports 'interrupted' (a call, the
   * lock screen), which resumes the same way. Call it synchronously inside a gesture: iOS only honours that.
   */
  async resume(): Promise<void> {
    if (!this.ctx) return;
    const state = this.ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        await this.ctx.resume();
      } catch {
        /* refused outside a gesture: the unlock listeners try again on the next tap */
      }
    }
  }

  /** Call `fn` whenever the context drops to suspended or interrupted. Returns the unsubscribe. */
  onStalled(fn: () => void): () => void {
    const ctx = this.ctx;
    if (!ctx || typeof ctx.addEventListener !== 'function') return () => {};
    const h = (): void => {
      const state = ctx.state as string;
      if (state === 'suspended' || state === 'interrupted') fn();
    };
    ctx.addEventListener('statechange', h);
    return () => ctx.removeEventListener('statechange', h);
  }

  /** Set volume [0,1] (clamps) and persist through the store. */
  setVolume(v: number): void {
    const volume = clampVolume(v);
    setState({ settings: { ...getState().settings, volume } });
    this.applyMasterGain();
  }

  /** Set muted flag and persist through the store. */
  setMuted(m: boolean): void {
    setState({ settings: { ...getState().settings, muted: m } });
    this.applyMasterGain();
  }

  /** Re-read settings and push master gain (also used after external changes). */
  applyMasterGain(): void {
    if (!this.ctx || !this.master) return;
    const target = masterGainFor(this.preview ?? getState().settings);
    this.master.gain.setValueAtTime(target, this.ctx.currentTime);
    if (!this.preview) writeSoundPrefs(getState().settings);
  }

  get commentaryVolume(): number {
    return masterGainFor(this.preview ?? getState().settings);
  }

  async loadCommentaryClip(url: string, signal?: AbortSignal): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    try {
      const response = await fetch(url, signal ? { signal } : undefined);
      return response.ok ? await this.ctx.decodeAudioData(await response.arrayBuffer()) : null;
    } catch {
      return null; // Missing media and interrupted loads leave the ticker (or the music cue) out.
    }
  }

  // ── Music cues (#977) ───────────────────────────────────────────────────

  /** Fetch and decode a cue once; a failed load is forgotten so the next match tries again. */
  loadMusic(cue: MusicCue): Promise<AudioBuffer | null> {
    let p = this.musicBuffers.get(cue);
    if (!p) {
      p = this.loadCommentaryClip(`${import.meta.env.BASE_URL}audio/music/${MUSIC_CUES[cue].file}`);
      this.musicBuffers.set(cue, p);
      void p.then((b) => {
        if (!b && this.musicBuffers.get(cue) === p) this.musicBuffers.delete(cue);
      });
    }
    return p;
  }

  /**
   * Have the next match's opening music decoded before its cards open: they start on the beat, so a track
   * fetched then comes in late. Called on every state change, and does its work once a week: a load that
   * fails waits for the match, which asks again.
   */
  private introReady = false;
  readyIntroMusic(newWeek = false): void {
    if (!this.running || !musicAllowed() || (this.preview ?? getState().settings).muted) return;
    if (!newWeek && this.introReady) return;
    this.introReady = true;
    void this.loadMusic('runout');
    if (leagueSeasonView(getState())?.next?.stageKind === 'knockout') void this.loadMusic('walkout');
  }

  /** The cue sounding or pending now, or null. */
  get musicCue(): MusicCue | null {
    return this.music?.cue ?? null;
  }

  /**
   * Play a music cue after `delay` seconds. A lower-ranked cue never cuts a higher one off; an
   * equal or higher one fades it out. Resolves false when nothing played (muted, asleep, no file,
   * or cut off before it started), so the caller can fall back to a synth sting.
   *
   * `hitIn` is for an intro's cue instead of `delay`: the band comes in that many seconds from now. The
   * file starts part-way through, or after a wait, to land it, and a file slow to load still lands it.
   */
  async playMusic(cue: MusicCue, delay = 0, hitIn?: number): Promise<boolean> {
    if (!this.ctx || !this.master || !this.running || !musicAllowed()) return false;
    if ((this.preview ?? getState().settings).muted) return false;
    if (this.music && MUSIC_CUES[this.music.cue].rank > MUSIC_CUES[cue].rank) return false;
    this.stopMusic();
    const token = ++this.musicToken;
    const lead = hitIn === undefined ? undefined : hitIn - (MUSIC_CUES[cue].hit ?? 0);
    const startAt = this.ctx.currentTime + (lead ?? delay);
    const timed = hitIn === undefined ? {} : { hitAt: this.ctx.currentTime + hitIn };
    this.music = { cue, token, ...timed };
    const buffer = await this.loadMusic(cue);
    if (this.music?.token !== token) return false;
    if (!buffer || !this.ctx || !this.master || !this.running) {
      this.music = null;
      return false;
    }
    if (!this.musicBus) {
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.commentaryDucking ? MUSIC_DUCK : 1;
      this.musicBus.connect(this.master);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = MUSIC_CUES[cue].gain;
    src.connect(gain);
    gain.connect(this.musicBus);
    src.onended = () => {
      gain.disconnect();
      if (this.music?.token === token) this.music = null;
    };
    const now = this.ctx.currentTime;
    if (lead === undefined) src.start(Math.max(startAt, now));
    else src.start(Math.max(startAt, now), Math.max(0, now - startAt));
    this.music = { cue, token, ...timed, src, gain };
    return true;
  }

  /** A half's intro (docs/specs/match-intros.md): the build under the cards, then the band as the teams run out. */
  onIntro(intro: Events['match:intro']): void {
    if (!musicAllowed()) return;
    const cue = introCue(intro);
    if (intro.beat === 'cards') {
      void this.playMusic(cue, 0, (intro.leadMs ?? 0) / 1000);
      return;
    }
    // On time, the cards' own music is landing its hit now; skipped to (or early), it jumps there.
    const due = this.music?.cue === cue ? this.music.hitAt : undefined;
    if (due !== undefined && this.ctx && Math.abs(due - this.ctx.currentTime) <= MUSIC_HIT_SLACK) return;
    void this.playMusic(cue, 0, 0);
  }

  /** Fade the music cue out (or forget a pending one). */
  stopMusic(fade = MUSIC_FADE): void {
    const m = this.music;
    this.music = null;
    if (!m?.src || !m.gain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const g = m.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0, now + fade);
    try {
      m.src.stop(now + fade + 0.05);
    } catch {
      /* already stopped */
    }
  }

  playCommentaryClip(buffer: AudioBuffer, onEnd: () => void): (() => void) | null {
    if (!this.ctx || !this.master || !this.running || !this.commentaryVolume) return null;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.onended = onEnd;
    source.start();
    return () => {
      source.onended = null;
      source.stop();
      source.disconnect();
    };
  }

  /** Leave the match's crowd swells and fades running underneath the gain change. */
  duckCrowdForCommentary(on: boolean): void {
    this.commentaryDucking = on;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.musicBus) {
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(on ? MUSIC_DUCK : 1, now, on ? 0.04 : 0.16);
    }
    if (!this.crowdBus) return;
    const gain = this.crowdBus.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(on ? 0.25 : 1, now, on ? 0.04 : 0.16);
  }

  /** Play a one-shot SFX. No-op if muted, unavailable, or context suspended. */
  playSfx(name: SfxName, opts: { gain?: number; delay?: number; vary?: boolean } = {}): void {
    if (!this.ctx || !this.master) return;
    if (this.ctx.state !== 'running') return;
    if ((this.preview ?? getState().settings).muted) return;
    const now = this.ctx.currentTime;
    // A skipped match lands the rest of its events in one go (N10.4): hundreds of the same few
    // sounds at one moment, each a fresh noise buffer, cost Skip ~200 ms of main thread at ×4
    // and play as one burst (QA finding 16). The first of a kind in the moment is enough.
    const last = this.sfxStarted.get(name);
    if (last !== undefined && now - last < SFX_GAP) return;
    this.sfxStarted.set(name, now);
    const preset = SFX_PRESETS[name];
    const at = now + (opts.delay ?? 0);
    const gain = opts.gain ?? 1;
    const pitch = opts.vary ? pitchVariation(this.sfxCount++) : 1;
    for (const tone of preset.tones) this.renderTone(tone, at, gain, pitch);
    for (const noise of preset.noises) this.renderNoise(noise, at, gain, pitch);
  }

  // ── The crowd bed (#635) ────────────────────────────────────────────────

  /** The steady crowd level now (before swells): what the tests and the browser check read. */
  get crowdTarget(): number {
    return this.crowdBase;
  }

  /** The crowd's gain param while the bed is running, else null. */
  get crowdGain(): AudioParam | null {
    return this.crowd?.gain.gain ?? null;
  }

  /** Start the looping crowd (filtered noise) if the context is running. Idempotent. */
  startCrowd(): void {
    if (!this.ctx || !this.master || this.crowd || this.ctx.state !== 'running') return;
    const buffer = this.makeNoiseBuffer(3);
    if (!buffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    src.connect(filter);
    filter.connect(gain);
    if (!this.crowdBus) {
      this.crowdBus = this.ctx.createGain();
      this.crowdBus.gain.value = this.commentaryDucking ? 0.25 : 1;
      this.crowdBus.connect(this.master);
    }
    gain.connect(this.crowdBus);
    src.start(now);
    this.crowd = { src, filter, gain };
    this.setCrowdBase(this.crowdBase);
  }

  /** Fade the crowd out. */
  stopCrowd(fade = 1.5): void {
    this.crowdStandUntil = 0;
    const c = this.crowd;
    if (!this.ctx || !c) return;
    this.crowd = null;
    const now = this.ctx.currentTime;
    c.gain.gain.cancelScheduledValues(now);
    c.gain.gain.setValueAtTime(c.gain.gain.value, now);
    c.gain.gain.linearRampToValueAtTime(0, now + fade);
    try {
      c.src.stop(now + fade + 0.05);
    } catch {
      /* already stopped */
    }
    this.later(() => {
      try {
        c.gain.disconnect();
      } catch {
        /* gone */
      }
    }, (fade + 0.2) * 1000);
  }

  /** Move the steady crowd level (gently), and brighten the filter as it rises. */
  private setCrowdBase(level: number, swell = 0): void {
    this.crowdBase = level;
    const c = this.crowd;
    if (!this.ctx || !c) return;
    const now = this.ctx.currentTime;
    const g = c.gain.gain;
    const lift = Math.max(0, this.crowdStandUntil - now) / CROWD_STAND.seconds * CROWD_STAND.lift;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    if (swell > 0 || lift > 0) {
      // Up fast on the moment, then back to the steady level over a couple of seconds.
      g.linearRampToValueAtTime((level + swell + lift) * CROWD_OUT, now + 0.3);
      g.setTargetAtTime((level + lift) * CROWD_OUT, now + 0.9, 1.2);
      if (lift > 0) g.setTargetAtTime(level * CROWD_OUT, Math.max(now + 0.9, this.crowdStandUntil), 1.2);
    } else {
      g.linearRampToValueAtTime(level * CROWD_OUT, now + 0.8);
    }
    c.filter.frequency.cancelScheduledValues(now);
    c.filter.frequency.linearRampToValueAtTime(700 + 3200 * Math.min(level + swell + lift, 0.6), now + 0.8);
    if (lift > 0) c.filter.frequency.setTargetAtTime(700 + 3200 * Math.min(level, 0.6), Math.max(now + 0.8, this.crowdStandUntil), 1.2);
  }

  /** Does a try by this club get the cheer? */
  cheersFor(teamId: string): boolean {
    return !this.coaching || teamId === getState().clubId;
  }

  /** One match event: fold the ball position and momentum into the crowd, then play what it sounds like. */
  onMatchEvent(ev: MatchEvent): void {
    // Momentum, as the recorder and the overlay fold it. Only its size matters here, so a lab match with no
    // start event takes the first side it hears as "home".
    this.homeId ??= ev.teamId;
    if (ev.kind === 'try' || ev.kind === 'big-hit' || ev.kind === 'error') this.momentum = applyMomentumEvent(this.momentum, ev.kind, ev.teamId === this.homeId);
    else if (ev.kind === 'set-start') this.momentum = decayMomentum(this.momentum);
    if (typeof ev.x === 'number') this.ballX = ev.x;
    const cheers = this.cheersFor(ev.teamId);
    this.startCrowd(); // the lab has no match:started; a context woken mid-match starts it here
    this.setCrowdBase(crowdLevel(this.ballX, this.momentum), crowdSwellFor(ev, cheers));
    for (const cue of soundsForMatchEvent(ev, cheers)) this.playSfx(cue.name, cue);
  }

  /** The referee's whistle for a penalty (the contract has no event for one; the playback says so on the bus). */
  onPenalty(): void {
    this.playSfx('whistle');
  }

  /** A clean break (#638, about 3 a match): the whoosh and the big swell. Every break the sim counts (about 16) only lifts the crowd a little. */
  onCleanBreak(): void {
    this.setCrowdBase(crowdLevel(this.ballX, this.momentum), CROWD_SWELL['clean-break']!);
    this.playSfx('whoosh');
  }

  onGoalLineStand(x: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.ballX = x;
    this.crowdStandUntil = this.ctx.currentTime + CROWD_STAND.seconds;
    this.startCrowd();
    this.setCrowdBase(crowdLevel(this.ballX, this.momentum));
  }

  /** Full time: the whistle has gone (the match event); the sting for the coached side's result follows it. */
  onFinished(fixture: { homeId: string; awayId: string } | undefined, result: { homeScore: number; awayScore: number } | undefined): void {
    const mine = getState().clubId;
    const home = fixture?.homeId === mine;
    const scored = result !== undefined && (home || fixture?.awayId === mine);
    const own = !scored ? null : home ? result.homeScore : result.awayScore;
    const theirs = !scored ? 0 : home ? result.awayScore : result.homeScore;
    this.coaching = false;
    this.homeId = null;
    this.momentum = 0;
    this.ballX = null;
    this.crowdBase = CROWD_BASE;
    this.stopCrowd(2.5);
    if (this.music && MUSIC_CUES[this.music.cue].hit !== undefined) this.stopMusic(); // an intro's music, in a match skipped straight away
    if (own === null) return;
    const sting = stingForResult(own, theirs);
    if (sting !== 'stingWin' || !this.ctx) {
      this.playSfx(sting, { delay: 1.4 });
      return;
    }
    // A win gets the anthem's last bar; the synth sting stands in if the file can't play,
    // unless a premiership has the music by then.
    const due = this.ctx.currentTime + 1.4;
    void this.playMusic('win', 1.4).then((played) => {
      if (played || this.music || !this.ctx) return;
      this.playSfx(sting, { delay: Math.max(0, due - this.ctx.currentTime) });
    });
  }

  private later(fn: () => void, ms: number): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  /** Tear down: unsubscribe bus handlers, close context. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubs) off();
    this.unsubs = [];
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.crowd = null;
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
  }

  /** Wire bus subscriptions (called by initAudio). Records unsubscribers. */
  subscribeBus(): void {
    this.unsubs.push(bus.on('facility:placed', () => this.playSfx('build')));
    this.unsubs.push(
      bus.on('money:changed', (p) => {
        if (p.delta > 0) this.playSfx('coin');
      }),
    );
    this.unsubs.push(bus.on('match:event', (ev) => this.onMatchEvent(ev)));
    this.unsubs.push(bus.on('match:penalty', () => this.onPenalty()));
    this.unsubs.push(bus.on('match:clean-break', () => this.onCleanBreak()));
    this.unsubs.push(bus.on('match:try-saved', ({ teamId }) => {
      const swell = this.cheersFor(teamId) ? CROWD_SWELL['clean-break'] : CROWD_SWELL['big-hit'];
      this.setCrowdBase(crowdLevel(this.ballX, this.momentum), swell);
    }));
    this.unsubs.push(bus.on('match:goal-line-stand', ({ x }) => this.onGoalLineStand(x)));
    this.unsubs.push(bus.on('match:call-paid', () => this.playSfx('callPaid')));
    this.unsubs.push(bus.on('match:play-called', () => this.playSfx('playCalled')));
    this.unsubs.push(bus.on('match:play-hit', ({ how }) => {
      if (how === 'miss') this.playSfx('miss', { gain: 0.35 });
      else this.setCrowdBase(crowdLevel(this.ballX, this.momentum), playHitSwell(how));
    }));
    this.unsubs.push(bus.on('ui:notify', () => this.playSfx('click')));
    this.unsubs.push(
      bus.on('match:started', (start) => {
        const { home, away } = start;
        // The coached club is GameState.clubId; its sheet (and so its events' teamId) carries that id.
        const mine = getState().clubId;
        this.coaching = home?.clubId === mine || away?.clubId === mine;
        this.homeId = home?.clubId ?? null;
        this.momentum = 0;
        this.ballX = null;
        this.crowdStandUntil = 0;
        this.startCrowd();
        if (this.coaching && musicAllowed()) {
          void this.loadMusic('restart'); // ready for the second half
          void this.loadMusic('win'); // …and full time
        }
      }),
    );
    this.unsubs.push(bus.on('match:intro', (intro) => this.onIntro(intro)));
    this.unsubs.push(bus.on('state:changed', () => this.readyIntroMusic()));
    this.unsubs.push(bus.on('week:advanced', () => this.readyIntroMusic(true)));
    this.unsubs.push(bus.on('match:finished', ({ fixture, result }) => this.onFinished(fixture, result)));
    this.unsubs.push(bus.on('match:premiership', () => void this.playMusic('premiership', 1.4)));
    this.unsubs.push(
      bus.on('match:parked', () => {
        this.coaching = false;
        this.stopCrowd();
        this.stopMusic();
      }),
    );
  }

  // ── internals ──────────────────────────────────────────────────────────

  private renderTone(tone: SfxTone, now: number, gain = 1, pitch = 1): void {
    if (!this.ctx || !this.master) return;
    const at = now + tone.start;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.freq * pitch, at);
    if (tone.freqEnd !== undefined) {
      osc.frequency.linearRampToValueAtTime(tone.freqEnd * pitch, at + tone.duration);
    }
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(tone.gain * gain, at + tone.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + tone.duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(at);
    osc.stop(at + tone.duration + 0.02);
  }

  private renderNoise(noise: SfxNoise, now: number, gain = 1, pitch = 1): void {
    if (!this.ctx || !this.master) return;
    const at = now + noise.start;
    const buffer = this.makeNoiseBuffer(noise.duration);
    if (!buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    let node: AudioNode = src;
    if (noise.filter) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = noise.filter;
      filter.frequency.setValueAtTime(noise.freqStart * pitch, at);
      if (noise.freqEnd !== undefined) {
        filter.frequency.linearRampToValueAtTime(noise.freqEnd * pitch, at + noise.duration);
      }
      if (noise.Q !== undefined) filter.Q.value = noise.Q;
      src.connect(filter);
      node = filter;
    }
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(noise.gain * gain, at + noise.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + noise.duration);
    node.connect(g);
    g.connect(this.master);
    src.start(at);
    src.stop(at + noise.duration + 0.02);
  }

  private makeNoiseBuffer(duration: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const rate = this.ctx.sampleRate || 44100;
    const len = Math.max(1, Math.floor(rate * duration));
    const buffer = this.ctx.createBuffer(1, len, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }
}

// ── Singleton orchestration entry points ───────────────────────────────────

let engine: AudioEngine | null = null;
let removeUnlockListeners: (() => void) | undefined;

/** The gestures that can unlock audio. touchend and click are the ones iOS accepts; pointerdown alone is not enough there. */
export const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend', 'click'] as const;

interface ListenTarget {
  addEventListener(type: string, fn: () => void, opts?: unknown): void;
  removeEventListener(type: string, fn: () => void): void;
}

/**
 * Keep audio unlocked (#636). Listens for a gesture until the context is actually running (a gesture
 * that leaves it suspended keeps the listeners), then stands down. If the context is later suspended or
 * interrupted (a call, the lock screen, switching apps), or the page comes back to the foreground and it
 * is not running, it tries `resume()` and arms the listeners again. `onUnlocked` runs each time it gets going.
 * Returns a remover. `win` and `doc` are injectable for the unit test.
 */
export function installAudioUnlock(
  eng: AudioEngine,
  win: ListenTarget,
  doc: ListenTarget & { visibilityState?: string },
  onUnlocked: () => void = () => {},
): () => void {
  let armed = false;
  const disarm = (): void => {
    if (!armed) return;
    armed = false;
    for (const t of UNLOCK_EVENTS) win.removeEventListener(t, onGesture);
  };
  const arm = (): void => {
    if (armed) return;
    armed = true;
    for (const t of UNLOCK_EVENTS) win.addEventListener(t, onGesture);
  };
  function onGesture(): void {
    void eng.resume().then(() => {
      if (!eng.running) return; // still asleep: stay armed for the next tap
      disarm();
      onUnlocked();
    });
  }
  const retry = (): void => {
    if (eng.running) return;
    arm();
    void eng.resume().then(() => {
      if (eng.running) {
        disarm();
        onUnlocked();
      }
    });
  };
  const onVisible = (): void => {
    if (doc.visibilityState === 'visible') retry();
  };
  arm();
  doc.addEventListener('visibilitychange', onVisible);
  const offStalled = eng.onStalled(retry);
  return () => {
    disarm();
    doc.removeEventListener('visibilitychange', onVisible);
    offStalled();
  };
}

/**
 * Create (once) the AudioEngine singleton, subscribe it to the bus, and register
 * a one-time self-removing gesture listener that resumes the context. Safe in non-browser envs (engine exists but has no context).
 */
export function initAudio(): AudioEngine {
  if (engine) return engine;
  engine = new AudioEngine();
  engine.subscribeBus();
  writeSoundPrefs(getState().settings); // the next title screen follows this career's mute and volume

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const eng = engine;
    const removeAudioUnlock = eng.available ? installAudioUnlock(eng, window, document) : undefined;
    const unlockSpeech = (): void => {
      if (commentaryMode() === 'phone') unlockPhoneVoice();
    };
    const speechGestures = UNLOCK_EVENTS.filter(event => event !== 'pointerdown');
    for (const event of speechGestures) window.addEventListener(event, unlockSpeech, true);
    removeUnlockListeners = () => {
      removeAudioUnlock?.();
      for (const event of speechGestures) window.removeEventListener(event, unlockSpeech, true);
    };
  }

  return engine;
}

/** Test/reset helper: dispose the singleton so a fresh one can be created. */
export function _resetAudioForTest(): void {
  removeUnlockListeners?.();
  removeUnlockListeners = undefined;
  if (engine) engine.dispose();
  engine = null;
}

/**
 * Build the Settings dialog (#349 E1) and return its opener, for the ⚙ menu's
 * Settings item and the match's pause sheet: sound, the
 * match settings (coach calls, rival matches on the engine, #350 X3: they were
 * on Fixtures), the tutorial's Replay, saves and the PWA Install. Every switch is
 * read from getState().settings when the dialog opens; sound flows through the
 * engine (which persists via setState), the match settings are saved at once.
 * No-op in non-browser envs. GitHub #9 / BAK-202 S6 + BAK-204 Install button.
 */
export function initAudioUi(): () => void {
  if (typeof document === 'undefined') return () => {};
  const eng = engine ?? initAudio();
  const settings = getState().settings;

  const slider = el('input', {
    class: 'nrl-audio-slider',
    attrs: {
      type: 'range',
      min: '0',
      max: '100',
      value: String(Math.round(clampVolume(settings.volume) * 100)),
      'aria-label': 'Volume',
    },
  });
  // SuperCOOKED 62: the number beside the slider, and --vol for the white fill behind the thumb.
  const volumeNum = el('span', { class: 'nrl-audio-vol-num nrl-num', attrs: { 'aria-hidden': 'true' } });
  const showVolume = (): void => {
    volumeNum.textContent = slider.value;
    slider.style.setProperty('--vol', `${slider.value}%`);
  };
  slider.addEventListener('input', () => {
    eng.setVolume(Number(slider.value) / 100);
    showVolume();
  });
  showVolume();

  /** A 44px switch with what it does under its name. */
  const toggle = (name: string, hint: string, get: () => boolean, set: (on: boolean) => void, cls = ''): { row: HTMLElement; sync: () => void } => {
    const box = el('input', { class: 'nrl-switch', attrs: { type: 'checkbox', 'aria-label': name } });
    box.addEventListener('change', () => set(box.checked));
    const row = el('label', { class: `nrl-audio-row nrl-settings-toggle${cls ? ` ${cls}` : ''}` },
      box, el('span', { class: 'nrl-settings-text' }, el('b', { text: name }), ...(hint ? [el('small', { text: hint })] : [])));
    return { row, sync: () => { box.checked = get(); } };
  };
  const setSetting = (patch: Partial<Pick<GameState['settings'], 'keyMoments' | 'weekSummary' | 'teamLetters' | 'textSize' | 'haptics'>>): void => {
    setState({ settings: { ...getState().settings, ...patch } });
    save(getState());
  };
  const mute = toggle('Mute', '', () => getState().settings.muted, (on) => eng.setMuted(on));
  const coachCalls = toggle('Coach calls', 'Nudge your side mid-match: hit-up, shift, kick early…',
    () => getState().settings.coachCalls !== false, (on) => { setMatchSettings({ coachCalls: on }); save(getState()); }, 'nrl-live-toggle');
  const liveRivals = toggle('Play out rival matches', 'Real stats and injuries for every result. Match weeks take longer on a phone.',
    () => getState().settings.liveRivals === true, (on) => { setMatchSettings({ liveRivals: on }); save(getState()); }, 'nrl-live-toggle nrl-rivals-toggle');
  // #366: on when absent, so an old save slows down for big moments too.
  const keyMoments = toggle('Slow down for big moments', 'Line breaks, tries and the last two minutes',
    () => getState().settings.keyMoments !== false, (on) => setSetting({ keyMoments: on }), 'nrl-live-toggle nrl-moments-toggle');
  // #368: the weekly summary card after each advance; on unless switched off.
  const weekSummary = clubLoopOn(getState())
    ? toggle('Week start', 'Club income and player level-ups after each week',
      () => getState().settings.weekSummary !== false, (on) => setSetting({ weekSummary: on }), 'nrl-summary-toggle')
    : toggle('Weekly summary', 'Player development, injuries, money and the board after each week',
    () => getState().settings.weekSummary !== false, (on) => setSetting({ weekSummary: on }), 'nrl-summary-toggle');
  // #371: a letter over each side's players, so the sides read apart without their colours; off when absent.
  const teamLetters = toggle('Team letters on players', 'Each side’s letter over its players in a match.',
    () => getState().settings.teamLetters === true, (on) => setSetting({ teamLetters: on }), 'nrl-letters-toggle');
  // Only on a phone that can buzz: anywhere else the switch would do nothing. Switching it on buzzes once.
  const vibration = hapticsAvailable()
    ? toggle('Vibration', 'A short buzz when you tap.',
      () => getState().settings.haptics !== false, (on) => { setSetting({ haptics: on }); if (on) haptic('press'); }, 'nrl-haptics-toggle')
    : null;
  // Standard League banks points by default. The setting overrides the career default.
  const spendPoints = toggle('Spend points myself', 'Spend stat points on the player’s Stats tab. Off, your training focus spends them.',
    () => spendsPointsMyself(getState()), (on) => { setSpendPointsMyself(on); save(getState()); }, 'nrl-points-toggle');
  // #371: Normal, Large, Larger: main.ts puts the save's size on <html> when it changes.
  const textSize = segmented(TEXT_SIZES.map((t) => ({ id: t.id, label: t.label })), textSizeOf(settings.textSize), (id) => {
    textSize.set(id);
    setSetting({ textSize: id });
  }, { class: 'nrl-settings-seg', label: 'Text size' });
  // The segmented group is named "Text size" for a screen reader; the label above it is the visible one.
  const textSizeRow = el('div', { class: 'nrl-audio-row nrl-settings-textsize' }, textSize.el);

  const installBtn = button('Install app', () => {
    void promptInstall().then((outcome) => {
      if (outcome !== 'unavailable') syncInstallVisibility();
    });
  });
  installBtn.classList.add('nrl-audio-install', 'nrl-btn-outline');
  const installRow = el('div', { class: 'nrl-audio-row nrl-audio-btnrow nrl-audio-install-row' }, installBtn);
  const syncInstallVisibility = (): void => {
    installRow.style.display = canInstall() ? '' : 'none';
  };
  syncInstallVisibility();
  if (typeof window !== 'undefined') {
    // Let pwa.ts update the deferred prompt before reading canInstall().
    window.addEventListener('beforeinstallprompt', () => setTimeout(syncInstallVisibility, 0));
    window.addEventListener('appinstalled', () => setTimeout(syncInstallVisibility, 0));
  }

  const replayBtn = button('Replay tutorial', () => {
    closeModal();
    startTutorial(true);
  }, { class: 'nrl-btn-outline' });

  const exportBtn = button('Export save', () => downloadSave(getState()), { class: 'nrl-btn-outline' });
  // Import replaces the slot being played and reloads, so it asks first, on its own row.
  // The names file (#398) shares the row: every player's and club's name, out or in.
  const importRow = el('div', { class: 'nrl-audio-row nrl-settings-import' });
  // A toast waits under the dialog, so what the import did is said in the row as well.
  const namesAsk = (said?: { ok: boolean; text: string }): void => {
    importRow.replaceChildren(
      el('span', {
        class: `nrl-settings-ask${said && !said.ok ? ' nrl-attn' : ''}`,
        text: said?.text ?? 'Every name in this career, as a file for another save of it.',
        attrs: { 'data-names-said': said ? String(said.ok) : '' },
      }),
      button('Export names', () => { downloadNames(getState()); importIdle(); }, { class: 'nrl-settings-names-export nrl-btn-outline' }),
      button('Import names', () => {
        void pickSaveFile().then(async (text) => {
          if (text === null) return;
          const said = applyNamesFile(text);
          namesAsk(said);
          // The League sheet is drawn once: if it is open under Settings, an import draws it again
          // with the new names and puts Settings back over it (#401 review).
          const key = screenKey();
          if (said.ok && (key === 'fixtures' || key === 'ladder')) {
            const league = await import('../ui/screens/fixtures');
            (key === 'ladder' ? league.openLadderScreen : league.openFixturesScreen)();
            openModal(content, SETTINGS_MODAL);
          }
        });
      }, { class: 'nrl-settings-names-import nrl-btn-outline' }),
      button(said?.ok ? 'Done' : 'Cancel', importIdle, { class: 'nrl-settings-names-cancel nrl-btn-outline' }),
    );
  };
  const importNotice = (message: string): HTMLElement => {
    importIdle();
    const note = el('span', { class: 'nrl-settings-ask nrl-attn', text: message, attrs: { role: 'status' } });
    importRow.prepend(note);
    return note;
  };
  const importIdle = (): void => {
    importRow.replaceChildren(button('Import save…', () => {
      const s = getState();
      importRow.replaceChildren(
        el('span', { class: 'nrl-settings-ask', text: `Replace slot ${getActiveSlot()} (${s.clubName}, S${s.season} W${s.week}) with a save file? The game reloads.` }),
        button('Choose file', () => {
          void pickSaveFile().then((text) => {
            if (text === null) return;
            if (isClassicSave(text)) {
              importNotice(CLASSIC_RETIRED_TEXT);
              return;
            }
            const done = (installed: Awaited<ReturnType<typeof importIntoSlotForPlayer>>) => {
              if (installed && typeof location !== 'undefined') setTimeout(() => location.reload(), 600);
            };
            const res = importIntoSlotForPlayer(text, getActiveSlot(), message => {
              importNotice(message).scrollIntoView({ block: 'nearest' });
            });
            if (res instanceof Promise) void res.then(done);
            else done(res);
          });
        }, { class: 'nrl-settings-import-go nrl-btn-outline' }),
        button('Cancel', importIdle, { class: 'nrl-btn-outline' }),
      );
      importRow.scrollIntoView?.({ block: 'nearest' });
    }, { class: 'nrl-btn-outline' }), button('Names file…', () => namesAsk(), { class: 'nrl-settings-names nrl-btn-outline' }));
  };

  const openAllRow = el('div', { class: 'nrl-audio-row nrl-unlocks-row' });
  const syncUnlocks = (): void => {
    openAllRow.replaceChildren();
    const { cardWeek, unlocks } = getState();
    const available = !!unlocks && (!cardWeek || unlocks.screens !== undefined);
    openAllRow.hidden = !available;
    openAllRow.style.display = available ? '' : 'none';
    if (!available) return;
    openAllRow.append(button(cardWeek ? 'Open Club tiles now' : 'Open everything now', () => {
      openAllRow.replaceChildren(
        el('span', { text: cardWeek ? 'Open every Club tile now? Locked facilities still need blueprints.' : 'Open every facility and Club tile now?' }),
        button('Confirm', () => { openAllUnlocks(); syncUnlocks(); }),
        button('Cancel', syncUnlocks),
      );
    }, { class: 'nrl-unlocks-open' }));
  };

  // SuperCOOKED 62: sound and the match switches on the left; text size, the weekly summary and the
  // save tools on the right. Every switch the game has stays, in the column it belongs to.
  const label = (text: string, cls = ''): HTMLElement => el('span', { class: `nrl-settings-label nrl-num${cls ? ` ${cls}` : ''}`, text });
  const content = el(
    'div',
    { class: 'nrl-audio-settings' },
    el('div', { class: 'nrl-audio-title nrl-settings-head' },
      el('h2', { text: 'Settings' })),
    el('div', { class: 'nrl-settings-cols' },
      el('div', { class: 'nrl-settings-col' },
        el('label', { class: 'nrl-audio-row nrl-audio-volume' }, el('b', { text: 'Volume' }), slider, volumeNum),
        mute.row, coachCalls.row, liveRivals.row, keyMoments.row, spendPoints.row, teamLetters.row, ...(vibration ? [vibration.row] : [])),
      el('div', { class: 'nrl-settings-col' },
        label('Text size', 'nrl-settings-textsize-label'),
        textSizeRow,
        weekSummary.row,
        // The launch demo's club is not a career to take away or swap out (#1321).
        ...(inFinalsTrial() ? [] : [label('Your save', 'nrl-settings-save-label'),
          el('div', { class: 'nrl-audio-row nrl-audio-btnrow nrl-settings-pair' }, exportBtn, replayBtn), importRow]),
        installRow, openAllRow, changesRow(), privacyLink()),
    ),
    // #398: text only, so it costs the popup no row; under the right column, as in the mockup.
    el('p', { class: 'nrl-settings-disclaimer', text: BRAND.disclaimer }),
  );

  // Developer settings (was Labs: match controls, Leon, 30 Oct; #519). Load the sheet only when opened.
  const labs = developerSettingsButton();
  const retiredSaves = el('section', { class: 'nrl-retired-saves' });
  content.append(retiredSaves);
  ensureAudioStyles();
  return () => {
    syncUnlocks();
    labs.remove();
    if (devSettingsEntryVisible()) content.querySelector('.nrl-settings-col:last-child')?.append(labs);
    syncInstallVisibility();
    for (const t of [mute, coachCalls, keyMoments, liveRivals, weekSummary, teamLetters, spendPoints, ...(vibration ? [vibration] : [])]) t.sync();
    textSize.set(textSizeOf(getState().settings.textSize));
    slider.value = String(Math.round(clampVolume(getState().settings.volume) * 100));
    showVolume();
    importIdle();
    renderRetiredSaves(retiredSaves);
    openModal(content, SETTINGS_MODAL);
  };
}

const SETTINGS_MODAL = { class: 'nrl-settings-modal', region: true, closeButton: true };

function renderRetiredSaves(section: HTMLElement, onDelete?: () => void): void {
  section.replaceChildren();
  const heading = el('h3', { text: 'Retired Classic saves' });
  let saves;
  try {
    saves = listRetiredClassicSaves();
  } catch {
    section.append(heading, el('p', { text: 'Could not read retired saves. Check storage and try again.' }));
    return;
  }
  if (!saves.length) return;
  section.append(heading);
  for (const archive of saves) {
    const row = el('div', { class: 'nrl-retired-save' },
      el('div', { class: 'nrl-settings-text' }, el('b', { text: archive.clubName }),
        el('span', { text: `Slot ${archive.slot} · Season ${archive.season} · Week ${archive.week}` })));
    const actions = el('div', { class: 'nrl-retired-actions' });
    const outline = { class: 'nrl-btn-outline' };
    const status = el('span', { attrs: { role: 'status' } });
    const showActions = (): void => {
      status.textContent = '';
      actions.replaceChildren(button('Export', () => downloadRetiredClassicSave(archive), outline),
        button('Delete', () => {
          const confirm = button('Delete permanently', async () => {
            confirm.disabled = true;
            const result = await withSlotWriter(archive.slot, careerNamespace(), () =>
              confirm.isConnected && currentCareerMode() && deleteRetiredClassicSave(archive));
            if (!confirm.isConnected) return;
            if ('value' in result && result.value) {
              renderRetiredSaves(section, onDelete);
              onDelete?.();
              return;
            }
            showActions();
            status.textContent = result.status === 'busy'
              ? 'This slot is open in another tab. Close the other tab, then retry.'
              : 'Could not delete this save. Try again.';
          }, outline);
          actions.replaceChildren(confirm, button('Cancel', showActions, outline));
        }, outline));
    };
    showActions();
    row.append(actions, status);
    section.append(row);
  }
}

function developerSettingsButton(onRemove?: () => void): HTMLButtonElement {
  const labs = button('Developer settings', () => {
    void import('../labs/panel').then((m) => {
      if (labs.isConnected) m.openLabsPanel(onRemove);
    });
  }, { class: 'nrl-audio-row nrl-labs-open' });
  labs.style.minHeight = '44px';
  return labs;
}

/** Settings available before a slot has been picked. */
export function openTitleSettings(onRemove?: () => void, onArchiveDelete?: () => void): void {
  ensureAudioStyles();
  const content = el('div', { class: 'nrl-audio-settings' },
    el('div', { class: 'nrl-audio-title nrl-settings-head' }, el('h2', { text: 'Settings' })),
    el('p', { class: 'nrl-settings-text', text: 'Career options are in ⚙ ▸ Settings once a career is open.' }));
  if (devSettingsEntryVisible()) content.append(developerSettingsButton(onRemove));
  if (canInstall()) {
    const install = button('Install app', () => {
      void promptInstall();
      installRow.remove();
    }, { class: 'nrl-audio-install nrl-btn-outline' });
    const installRow = el('div', { class: 'nrl-audio-row nrl-audio-btnrow nrl-audio-install-row' }, install);
    content.append(installRow);
  }
  const retiredSaves = el('section', { class: 'nrl-retired-saves' });
  renderRetiredSaves(retiredSaves, onArchiveDelete);
  content.append(changesRow(), retiredSaves, privacyLink());
  openModal(content, { ...SETTINGS_MODAL, ...(onRemove ? { onRemove } : {}) });
}

/** Inject the small popup-specific stylesheet once. */
function ensureAudioStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('nrl-audio-styles')) return;
  const style = document.createElement('style');
  style.id = 'nrl-audio-styles';
  style.textContent = `
.nrl-audio-settings { min-width: 220px; }
/* SuperCOOKED 62: a navy card, 18 radius, two columns of hairline rows. */
.nrl-dialog-region .nrl-settings-modal { width: min(100%, 720px); border-radius: 18px; }
.nrl-audio-title { margin: 0 0 6px; min-height: 40px; display: flex; align-items: center; padding-right: 44px; }
.nrl-settings-head h2 { font-size: 1.375rem; }
.nrl-settings-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 4px 24px; }
.nrl-settings-col { display: flex; flex-direction: column; gap: 0; }
.nrl-audio-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 46px;
  padding: 4px 0;
  border-bottom: 1px solid var(--nrl-raised);
  pointer-events: auto;
}
.nrl-audio-row > b { font-family: var(--nrl-f-body); font-size: 0.875rem; font-weight: 600; }
.nrl-audio-row > .nrl-btn { flex: 1 1 auto; }
.nrl-audio-volume > b { flex: 0 0 auto; min-width: 3.75rem; }
.nrl-audio-vol-num { flex: 0 0 auto; min-width: 2ch; text-align: right; font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-audio-btnrow { padding: 6px 0 0; border-bottom: 0; }
.nrl-audio-btnrow > .nrl-btn { min-height: 44px; }
.nrl-settings-pair { gap: 6px; }
.nrl-settings-pair > .nrl-btn { flex: 1 1 0; padding: 0 8px; }
.nrl-settings-toggle { cursor: pointer; }
.nrl-settings-col > .nrl-settings-toggle:last-child { border-bottom: 0; }
/* Small mono caps over a group: TEXT SIZE, YOUR SAVE. */
.nrl-settings-label { margin: 6px 0 4px; font-size: 0.625rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-settings-textsize-label { margin-top: 0; }
/* Text size (#371): Normal / Large / Larger sharing the row, under their label. */
.nrl-settings-textsize { padding: 0 0 6px; border-bottom: 0; }
.nrl-settings-textsize > .nrl-seg { flex: 1 1 auto; background: var(--nrl-panel); }
.nrl-settings-seg > .nrl-btn { flex: 1 1 0; min-height: 44px; padding: 0 4px; font-size: 0.875rem; letter-spacing: 0.06em; }
.nrl-settings-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; line-height: 1.25; font-size: 0.8125rem; }
.nrl-settings-text b { font-family: var(--nrl-f-body); font-size: 0.875rem; font-weight: 600; }
.nrl-settings-text small { font-size: 0.6875rem; color: var(--nrl-muted); }
.nrl-settings-ask { flex: 1 1 100%; font-size: 0.8125rem; line-height: 1.35; color: var(--nrl-text-2); padding-top: 6px; }
.nrl-settings-import { flex-wrap: wrap; padding: 6px 0 0; gap: 6px; border-bottom: 0; }
.nrl-settings-import > .nrl-btn { flex: 1 1 auto; min-height: 44px; }
.nrl-settings-head { gap: 12px; min-width: 0; }
.nrl-settings-head h2 { flex: 0 0 auto; margin: 0; }
/* The not-affiliated line (#398) sits under the right column. */
.nrl-settings-privacy { margin: 8px 0 0; font-size: 0.75rem; }
.nrl-settings-privacy a + a { margin-left: 12px; }
.nrl-settings-privacy a { color: var(--nrl-muted); text-decoration: underline; display: inline-block; padding: 8px 0; }
.nrl-settings-disclaimer { margin: 6px 0 0 calc(50% + 12px); font-size: 0.6875rem; line-height: 1.25; color: var(--nrl-muted); }
/* Import save and the names file side by side; asking, Export / Import names / Cancel share a row. */
.nrl-settings-import > .nrl-btn { flex-basis: 0; padding: 0 6px; white-space: normal; line-height: 1.05; }
.nrl-settings-ask.nrl-attn { color: var(--nrl-accent); }
.nrl-labs-open { align-self: stretch; margin-top: 6px; }
.nrl-retired-saves:not(:empty) { margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--nrl-line); }
.nrl-retired-saves h3 { margin: 0 0 4px; font-size: 1rem; }
.nrl-retired-save { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 4px 0; border-bottom: 1px solid var(--nrl-line); }
.nrl-retired-save > .nrl-settings-text { flex: 1 1 14ch; overflow-wrap: anywhere; }
.nrl-retired-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.nrl-retired-actions > .nrl-btn { min-height: 44px; white-space: normal; }
.nrl-retired-save > [role="status"]:empty { display: none; }
@media (max-width: 560px) { .nrl-settings-disclaimer { margin-left: 0; } }
/* 956x330, 844x390, 667x375: columns of three rows, so every switch and the Import question sit on screen unscrolled.
   The hints go, which no longer fit. Each column one group, read down: sound and text size, the
   match switches, the in-match looks and the weekly summary, the save tools. */
@media (max-height: 400px) {
  .nrl-dialog-region .nrl-settings-modal { width: min(100%, 940px); }
  .nrl-audio-title { min-height: 32px; margin-bottom: 2px; }
  .nrl-audio-row { min-height: 44px; padding: 0; }
  .nrl-settings-ask { padding-top: 0; font-size: 0.6875rem; }
  .nrl-settings-text small { display: none; }
  .nrl-audio-row { gap: 6px; }
  .nrl-audio-row > b, .nrl-settings-text b { font-size: 0.8125rem; line-height: 1.15; }
  .nrl-audio-volume > b { min-width: 0; }
  .nrl-audio-row { min-width: 0; }
  .nrl-settings-seg > .nrl-btn { font-size: 0.75rem; letter-spacing: 0.02em; }
  .nrl-settings-cols { grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(3, auto); grid-auto-flow: column; align-items: start; gap: 0 12px; }
  .nrl-settings-col { display: contents; }
  .nrl-settings-import { grid-row: span 2; align-self: start; }
  .nrl-settings-col:first-child > :nth-child(-n+2), .nrl-settings-col:last-child > :nth-child(2) { grid-column: 1; }
  .nrl-settings-col:first-child > :nth-child(n+3):nth-child(-n+5) { grid-column: 2; }
  .nrl-settings-col:first-child > :nth-child(n+6), .nrl-settings-col:last-child > :nth-child(3) { grid-column: 3; }
  .nrl-settings-col:last-child > :nth-child(n+4) { grid-column: 4; }
  /* The label words go; the segmented group keeps its spoken name. */
  .nrl-settings-label { display: none; }
  .nrl-settings-textsize { padding: 0; }
  .nrl-settings-pair > .nrl-btn { padding: 0 4px; letter-spacing: 0.02em; white-space: normal; line-height: 1.05; }
  .nrl-settings-col > .nrl-labs-open, .nrl-unlocks-row > .nrl-btn { white-space: normal; }
  .nrl-unlocks-row { flex-wrap: wrap; }
  /* Back beside the heading, as it was, so it costs no row. */
  .nrl-audio-settings { position: relative; }
  .nrl-settings-disclaimer { position: absolute; top: 0; left: 9.5rem; right: 3rem; height: 32px; margin: 0; display: flex; align-items: center; }
}
@media (max-height: 400px) and (max-width: 760px) {
  .nrl-audio-row > b, .nrl-settings-text b { font-size: 0.75rem; }
  .nrl-settings-pair > .nrl-btn, .nrl-settings-import > .nrl-btn { font-size: 0.75rem; }
}
/* A switch a finger can hit (N14, #263; X3): 52×44, a 38×22 track and its 16px knob drawn in its own
   background (padding 11px 7px with the fill clipped to the content box, so the track is the capsule):
   the accent on, a faded line colour off. */
.nrl-switch {
  -webkit-appearance: none;
  appearance: none;
  flex: 0 0 auto;
  order: 2;
  margin: 0 0 0 auto;
  box-sizing: border-box;
  width: 52px;
  height: 44px;
  padding: 11px 7px;
  border-radius: 18px / 22px;
  cursor: pointer;
  pointer-events: auto;
  background:
    radial-gradient(circle, var(--nrl-muted) 7.5px, transparent 8px) no-repeat 3px 50% / 16px 16px,
    linear-gradient(var(--nrl-sw-off), var(--nrl-sw-off)) no-repeat 0 0 / 100% 100%;
  background-clip: content-box;
  background-origin: content-box;
  --nrl-sw-off: color-mix(in srgb, var(--nrl-muted) 28%, var(--nrl-panel));
}
.nrl-switch:checked {
  background:
    radial-gradient(circle, var(--nrl-on-accent) 7.5px, transparent 8px) no-repeat right 3px center / 16px 16px,
    linear-gradient(var(--nrl-accent), var(--nrl-accent)) no-repeat 0 0 / 100% 100%;
  background-clip: content-box;
  background-origin: content-box;
}
.nrl-switch:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: -2px; }
/* The volume slider (#349 E1), 44px tall to take a thumb: a white fill up to --vol, a white thumb. */
.nrl-audio-slider { -webkit-appearance: none; appearance: none; flex: 1 1 0; width: 0; min-width: 40px; height: 44px; margin: 0; background: transparent; pointer-events: auto; --vol: 70%; }
.nrl-audio-slider::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--nrl-text) var(--vol), var(--nrl-raised) var(--vol)); }
.nrl-audio-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; margin-top: -6px; border-radius: 9px; background: var(--nrl-text); }
.nrl-audio-slider::-moz-range-track { height: 6px; border-radius: 3px; background: var(--nrl-raised); }
.nrl-audio-slider::-moz-range-progress { height: 6px; border-radius: 3px; background: var(--nrl-text); }
.nrl-audio-slider::-moz-range-thumb { width: 18px; height: 18px; border: 0; border-radius: 9px; background: var(--nrl-text); }
`;
  document.head.appendChild(style);
}
