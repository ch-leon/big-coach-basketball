// src/match/hoops/sound/player.ts — makes the sounds: WebAudio from the tables in
// presets.ts, on the pattern of the rugby match's AudioEngine (src/fx/audio.ts), which is
// tied to the club game's settings and events. Nothing opens until the first tap, and what
// is asked for before then, or while muted, is dropped, never saved up. `hush` stops
// everything at once.
import type { Cue } from './cues';
import { crowdMix, MIX, PRESETS, type Burst, type Tone } from './presets';

/** What the booth needs of it: tests hand it a list instead. */
export interface Speaker {
  play(cue: Cue): void;
  /** How loud the crowd is now, 0 to 1. */
  crowd(level: number): void;
  hush(): void;
}

type Ctx = BaseAudioContext;
type Layer = 'murmur' | 'roar' | 'claps';

const LAYERS: Readonly<Record<Layer, { filter: BiquadFilterType; freq: number; q: number }>> = {
  murmur: { filter: 'lowpass', freq: 650, q: 0.4 },
  roar: { filter: 'bandpass', freq: 1150, q: 0.6 },
  claps: { filter: 'bandpass', freq: 1900, q: 0.5 },
};
/** The crowd's loop, seconds. */
const LOOP_S = 5;
/** The crowd's level is left alone until it has moved this much. */
const STEP = 0.015;

function openContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Partial<Record<'AudioContext' | 'webkitAudioContext', new () => AudioContext>>;
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  try {
    return Ctor ? new Ctor() : null;
  } catch {
    return null; // A browser can have it and still refuse to open one: the lab stays silent.
  }
}

/** White noise, one buffer for every burst. */
function noiseBuffer(ctx: Ctx, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Noise that swells and sinks like a lot of people talking; whole waves to the loop, so it has no seam to hear. */
function voicesBuffer(ctx: Ctx): AudioBuffer {
  const buf = noiseBuffer(ctx, LOOP_S);
  const d = buf.getChannelData(0);
  const w = (2 * Math.PI) / d.length;
  for (let i = 0; i < d.length; i++) d[i]! *= 0.75 + 0.12 * Math.sin(3 * w * i) + 0.08 * Math.sin(11 * w * i + 1) + 0.05 * Math.sin(29 * w * i + 2);
  return buf;
}

/** Many hands: short decaying clicks, scattered. */
function clapsBuffer(ctx: Ctx): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate * LOOP_S, ctx.sampleRate);
  const d = buf.getChannelData(0);
  const len = Math.floor(ctx.sampleRate * 0.012);
  for (let k = 0; k < 90 * LOOP_S; k++) {
    const at = Math.floor(Math.random() * d.length);
    const loud = 0.25 + 0.75 * Math.random() ** 2;
    for (let i = 0; i < len; i++) d[(at + i) % d.length]! += (Math.random() * 2 - 1) * loud * Math.exp((-5 * i) / len);
  }
  return buf;
}

/** Up over `attack`, held, then away to nothing by `duration`. */
function envelope(g: AudioParam, at: number, peak: number, duration: number, attack = 0.002, hold = 0): void {
  g.setValueAtTime(0, at);
  g.linearRampToValueAtTime(peak, at + attack);
  if (hold > attack) g.setValueAtTime(peak, at + hold);
  g.exponentialRampToValueAtTime(0.0001, at + duration);
}

/** Schedule one sound into `out` at `at`. The sources it started, so they can be cut short. */
export function render(ctx: Ctx, out: AudioNode, noise: AudioBuffer, preset: { tones: readonly Tone[]; bursts: readonly Burst[] }, at: number, gain: number, pitch: number): AudioScheduledSourceNode[] {
  const started: AudioScheduledSourceNode[] = [];
  for (const t of preset.tones) {
    const from = at + (t.start ?? 0);
    const osc = ctx.createOscillator();
    osc.type = t.type;
    osc.frequency.setValueAtTime(t.freq * pitch, from);
    if (t.to !== undefined) osc.frequency.linearRampToValueAtTime(t.to * pitch, from + t.duration);
    const g = ctx.createGain();
    envelope(g.gain, from, t.gain * gain, t.duration, t.attack, t.hold);
    osc.connect(g).connect(out);
    osc.start(from);
    osc.stop(from + t.duration + 0.02);
    started.push(osc);
  }
  for (const b of preset.bursts) {
    const from = at + (b.start ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = b.filter;
    f.Q.value = b.q ?? 0.7;
    f.frequency.setValueAtTime(b.freq * pitch, from);
    if (b.to !== undefined) f.frequency.linearRampToValueAtTime(b.to * pitch, from + b.duration);
    const g = ctx.createGain();
    envelope(g.gain, from, b.gain * gain, b.duration, b.attack);
    src.connect(f).connect(g).connect(out);
    src.start(from, Math.random() * Math.max(0, noise.duration - b.duration - 0.1));
    src.stop(from + b.duration + 0.02);
    started.push(src);
  }
  return started;
}

export class SoundPlayer implements Speaker {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private loops: Record<Layer, AudioBuffer> | null = null;
  /** What everything sounding now goes through: faded and thrown away by a hush. */
  private air: GainNode | null = null;
  private stands: Record<Layer, GainNode> | null = null;
  private level = 0;
  /** The tones and bursts sounding, and the crowd's loops. */
  private readonly sounding = new Set<AudioScheduledSourceNode>();
  private looping: AudioScheduledSourceNode[] = [];
  private readonly last = new Map<string, number>();
  private readonly stalled: (() => void)[] = [];

  constructor(private _muted = false, private readonly open: () => AudioContext | null = openContext) {}

  get muted(): boolean {
    return this._muted;
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (muted) this.hush();
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Open it, or wake it. Call it inside a tap: browsers allow it only there. */
  async resume(): Promise<void> {
    if (!this.ctx) this.build();
    const state = this.ctx?.state as string | undefined;
    if (state !== 'suspended' && state !== 'interrupted') return;
    try {
      await this.ctx!.resume();
    } catch {
      /* Refused: the next tap tries again. */
    }
  }

  /** Call `fn` when the browser puts it to sleep (a phone call, the lock screen). */
  onStalled(fn: () => void): () => void {
    this.stalled.push(fn);
    return () => void this.stalled.splice(this.stalled.indexOf(fn), 1);
  }

  private build(): void {
    const ctx = this.open();
    if (!ctx) return;
    this.ctx = ctx;
    this.noise = noiseBuffer(ctx, 2);
    this.loops = { murmur: voicesBuffer(ctx), roar: voicesBuffer(ctx), claps: clapsBuffer(ctx) };
    this.master = ctx.createGain();
    this.master.gain.value = MIX.master;
    // The rugby match's limiter (src/fx/audio.ts): a dunk, the horn and a roar together would clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    this.master.connect(limiter).connect(ctx.destination);
    ctx.addEventListener('statechange', () => {
      const state = ctx.state as string;
      if (state === 'suspended' || state === 'interrupted') for (const fn of [...this.stalled]) fn();
    });
  }

  private get ready(): boolean {
    return !this._muted && this.running;
  }

  private bus(ctx: AudioContext): GainNode {
    if (!this.air) {
      this.air = ctx.createGain();
      this.air.connect(this.master!);
    }
    return this.air;
  }

  play(cue: Cue): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const p = PRESETS[cue.name];
    const at = ctx.currentTime + cue.delay;
    if (at - (this.last.get(cue.name) ?? -Infinity) < p.gap) return;
    if (this.sounding.size >= (p.small ? MIX.busy : MIX.most)) return;
    this.last.set(cue.name, at);
    const pitch = 1 + (Math.random() * 2 - 1) * (p.vary ?? 0);
    for (const s of render(ctx, this.bus(ctx), this.noise!, p, at, cue.gain, pitch)) {
      this.sounding.add(s);
      s.onended = () => void this.sounding.delete(s);
    }
  }

  crowd(level: number): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    if (!this.stands) {
      this.level = 0;
      this.stands = {} as Record<Layer, GainNode>;
      for (const name of Object.keys(LAYERS) as Layer[]) {
        const src = ctx.createBufferSource();
        src.buffer = this.loops![name];
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = LAYERS[name].filter;
        f.frequency.value = LAYERS[name].freq;
        f.Q.value = LAYERS[name].q;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, now);
        src.connect(f).connect(g).connect(this.bus(ctx));
        // The two noises start apart, so the roar isn't the murmur turned up.
        src.start(now, Math.random() * LOOP_S);
        this.looping.push(src);
        this.stands[name] = g;
      }
    }
    if (Math.abs(level - this.level) < STEP && !(level === 0 && this.level > 0)) return;
    const mix = crowdMix(level);
    const tau = level > this.level ? MIX.crowdUp : MIX.crowdDown;
    for (const name of Object.keys(LAYERS) as Layer[]) this.stands[name].gain.setTargetAtTime(mix[name], now, tau);
    this.level = level;
  }

  hush(): void {
    const ctx = this.ctx;
    const air = this.air;
    if (!ctx || !air) return;
    const now = ctx.currentTime;
    air.gain.setValueAtTime(1, now);
    air.gain.linearRampToValueAtTime(0, now + MIX.hush);
    for (const s of [...this.sounding, ...this.looping]) s.stop(now + MIX.hush + 0.01);
    this.sounding.clear();
    this.looping = [];
    this.stands = null;
    this.air = null;
    this.last.clear();
  }
}
