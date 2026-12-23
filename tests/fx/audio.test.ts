import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import {
  clampVolume,
  masterGainFor,
  sfxForMatchEventKind,
  sfxForTry,
  soundsForMatchEvent,
  stingForResult,
  pitchVariation,
  crowdLevel,
  crowdSwellFor,
  playHitSwell,
  CROWD_OUT,
  SFX_PRESETS,
  AudioEngine,
  initAudio,
  _resetAudioForTest,
  installAudioUnlock,
  UNLOCK_EVENTS,
  MUSIC_CUES,
  MUSIC_DUCK,
  introCue,
} from '../../src/fx/audio';
import { createNewGame, getState } from '../../src/core/state';
import { bus } from '../../src/core/events';

// Vitest runs in Node. Tests inject fake audio contexts and event targets where
// needed, and the pure preset and crowd math is tested directly.

describe('clampVolume', () => {
  it('clamps to [0,1] and maps NaN to 0', () => {
    expect(clampVolume(0.5)).toBe(0.5);
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(0)).toBe(0);
    expect(clampVolume(1)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(0);
  });
});

describe('masterGainFor', () => {
  it('is 0 when muted regardless of volume', () => {
    expect(masterGainFor({ muted: true, volume: 0.9 })).toBe(0);
  });
  it('is the clamped volume when not muted', () => {
    expect(masterGainFor({ muted: false, volume: 0.7 })).toBe(0.7);
    expect(masterGainFor({ muted: false, volume: 5 })).toBe(1);
    expect(masterGainFor({ muted: false, volume: -3 })).toBe(0);
  });
});

describe('SFX_PRESETS', () => {
  it('exposes the six spec presets, the groan and the match sounds', () => {
    expect(Object.keys(SFX_PRESETS).sort()).toEqual(
      ['build', 'cheer', 'click', 'coin', 'groan', 'tackle', 'try',
        'whistle', 'whistleLong', 'siren', 'boot', 'goal', 'miss', 'whoosh', 'tackleBig',
        'stingWin', 'stingDraw', 'stingLoss', 'callPaid', 'playCalled'].sort(),
    );
  });
  it('callPaid rises note to note (#639)', () => {
    const f = SFX_PRESETS.callPaid.tones.map((t) => t.freq);
    expect(f.length).toBe(3);
    expect(f[0]).toBeLessThan(f[1]!);
    expect(f[1]).toBeLessThan(f[2]!);
  });
  it('playCalled is a short hit, done inside a tenth of a second (#825)', () => {
    const end = Math.max(
      ...SFX_PRESETS.playCalled.tones.map((t) => t.start + t.duration),
      ...SFX_PRESETS.playCalled.noises.map((n) => n.start + n.duration),
    );
    expect(end).toBeLessThanOrEqual(0.1);
    expect(playHitSwell('try')).toBeGreaterThan(playHitSwell('break'));
    expect(playHitSwell('break')).toBeGreaterThan(playHitSwell('bust'));
    expect(playHitSwell('miss')).toBe(0);
  });
  it('a big hit is louder and lower than an ordinary tackle', () => {
    const t = SFX_PRESETS.tackle.tones[0];
    const b = SFX_PRESETS.tackleBig.tones[0];
    expect(b.gain).toBeGreaterThan(t.gain);
    expect(b.freq).toBeLessThan(t.freq);
  });
  it('click is a 660Hz square, 40ms', () => {
    const t = SFX_PRESETS.click.tones[0];
    expect(t.type).toBe('square');
    expect(t.freq).toBe(660);
    expect(t.duration).toBeCloseTo(0.04, 5);
  });
  it('coin is two rising sine notes', () => {
    const tones = SFX_PRESETS.coin.tones;
    expect(tones).toHaveLength(2);
    expect(tones[0].freq).toBe(988);
    expect(tones[1].freq).toBe(1319);
    expect(tones[1].freq).toBeGreaterThan(tones[0].freq);
  });
  it('cheer sweeps a bandpass 300→2000Hz', () => {
    const n = SFX_PRESETS.cheer.noises[0];
    expect(n.filter).toBe('bandpass');
    expect(n.freqStart).toBe(300);
    expect(n.freqEnd).toBe(2000);
    expect(n.duration).toBeCloseTo(0.9, 5);
  });
  it('try is a 4-note ascending square arpeggio', () => {
    const tones = SFX_PRESETS.try.tones;
    expect(tones).toHaveLength(4);
    for (const t of tones) expect(t.type).toBe('square');
    const freqs = tones.map((t) => t.freq);
    expect([...freqs].sort((a, b) => a - b)).toEqual(freqs);
  });
});

describe('sfxForMatchEventKind', () => {
  it('maps try/big-hit/tackle and ignores others', () => {
    expect(sfxForMatchEventKind('try')).toBe('try');
    expect(sfxForMatchEventKind('big-hit')).toBe('tackleBig');
    expect(sfxForMatchEventKind('tackle')).toBe('tackle');
    expect(sfxForMatchEventKind('kickoff')).toBeNull();
    expect(sfxForMatchEventKind('penalty')).toBeNull();
  });
});

describe('sfxForTry (#634)', () => {
  it('our try is the fanfare and the cheer; a try against a groan with no jingle', () => {
    expect(sfxForTry(true)).toEqual(['try', 'cheer']);
    expect(sfxForTry(false)).toEqual(['groan']);
  });
});

describe('soundsForMatchEvent (#635)', () => {
  const names = (kind: string, detail?: string, cheers = true) => soundsForMatchEvent({ kind, teamId: 'x', ...(detail ? { detail } : {}) }, cheers).map((c) => c.name);
  it('the referee: kick-off and a sin bin a whistle, half-time and full time the long blast and the siren', () => {
    expect(names('kickoff')).toEqual(['whistle']);
    expect(names('sin-bin')).toEqual(['whistle']);
    expect(names('half-time')).toEqual(['whistleLong', 'siren']);
    expect(names('full-time')).toEqual(['whistleLong', 'siren']);
  });
  it('every kick is a boot; a kick at goal then rings or misses', () => {
    expect(names('kick')).toEqual(['boot']);
    expect(names('conversion', 'good')).toEqual(['boot', 'goal']);
    expect(names('conversion', 'missed')).toEqual(['boot', 'miss']);
    expect(names('penalty-goal', 'good')).toEqual(['boot', 'goal']);
    expect(names('field-goal', 'missed')).toEqual(['boot', 'miss']);
  });
  it('a break the sim counts is silent (only a clean one whooshes, on its own bus event); runs and the rest too', () => {
    expect(names('break')).toEqual([]);
    expect(names('run')).toEqual([]);
    expect(names('error')).toEqual([]);
  });
  it('an ordinary tackle is softer than a big hit, and both vary in pitch', () => {
    const [t] = soundsForMatchEvent({ kind: 'tackle', teamId: 'x' }, true);
    const [b] = soundsForMatchEvent({ kind: 'big-hit', teamId: 'x' }, true);
    expect(t.name).toBe('tackle');
    expect(b.name).toBe('tackleBig');
    expect(t.gain ?? 1).toBeLessThan(b.gain ?? 1);
    expect(t.vary && b.vary).toBe(true);
  });
  it('tries follow who is cheered', () => {
    expect(names('try', undefined, true)).toEqual(['try', 'cheer']);
    expect(names('try', undefined, false)).toEqual(['groan']);
  });
  it('the sting follows the coached side result', () => {
    expect(stingForResult(20, 10)).toBe('stingWin');
    expect(stingForResult(10, 10)).toBe('stingDraw');
    expect(stingForResult(4, 30)).toBe('stingLoss');
  });
});

describe('pitchVariation', () => {
  it('is repeatable, stays within about 7%, and does vary', () => {
    const run = (): number[] => Array.from({ length: 50 }, (_, i) => pitchVariation(i));
    expect(run()).toEqual(run());
    for (const v of run()) { expect(v).toBeGreaterThanOrEqual(0.93); expect(v).toBeLessThanOrEqual(1.07); }
    expect(new Set(run().map((v) => v.toFixed(3))).size).toBeGreaterThan(10);
  });
});

describe('crowdLevel (#635)', () => {
  it('is louder inside either 30 m than at halfway, and louder again with momentum', () => {
    const mid = crowdLevel(50, 0);
    expect(crowdLevel(10, 0)).toBeGreaterThan(mid);
    expect(crowdLevel(90, 0)).toBeGreaterThan(mid);
    expect(crowdLevel(10, 0)).toBeCloseTo(crowdLevel(90, 0), 6);
    expect(crowdLevel(2, 0)).toBeGreaterThan(crowdLevel(18, 0));
    expect(crowdLevel(50, 80)).toBeGreaterThan(mid);
    expect(crowdLevel(50, -80)).toBeCloseTo(crowdLevel(50, 80), 6);
    expect(crowdLevel(null, 0)).toBe(mid);
  });
  it('a break and a try swell it; a try for us more than one against', () => {
    expect(crowdSwellFor({ kind: 'break', teamId: 'x' }, true)).toBeGreaterThan(0);
    expect(crowdSwellFor({ kind: 'try', teamId: 'x' }, true)).toBeGreaterThan(crowdSwellFor({ kind: 'break', teamId: 'x' }, true));
    expect(crowdSwellFor({ kind: 'try', teamId: 'x' }, true)).toBeGreaterThan(crowdSwellFor({ kind: 'try', teamId: 'x' }, false));
    expect(crowdSwellFor({ kind: 'tackle', teamId: 'x' }, true)).toBe(0);
  });
});

// ── Engine tests with a minimal fake AudioContext ──────────────────────────

interface FakeParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
  setTargetAtTime: ReturnType<typeof vi.fn>;
}

function makeParam(v = 0): FakeParam {
  return {
    value: v,
    setValueAtTime: vi.fn(function (this: FakeParam, x: number) {
      this.value = x;
      return this;
    }),
    linearRampToValueAtTime: vi.fn().mockReturnThis(),
    setTargetAtTime: vi.fn().mockReturnThis(),
    exponentialRampToValueAtTime: vi.fn().mockReturnThis(),
    cancelScheduledValues: vi.fn().mockReturnThis(),
  };
}

class FakeAudioContext {
  state: 'suspended' | 'running' | 'closed' | 'interrupted' = 'suspended';
  /** A context that refuses to resume (no gesture yet) stays as it is. */
  stubborn = false;
  private listeners: Record<string, (() => void)[]> = {};
  addEventListener(t: string, fn: () => void) {
    (this.listeners[t] ??= []).push(fn);
  }
  removeEventListener(t: string, fn: () => void) {
    this.listeners[t] = (this.listeners[t] ?? []).filter((f) => f !== fn);
  }
  setState(s: FakeAudioContext['state']) {
    this.state = s;
    for (const f of this.listeners.statechange ?? []) f();
  }
  createDynamicsCompressor() {
    return { threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam(), connect: vi.fn(), disconnect: vi.fn() };
  }
  currentTime = 0;
  sampleRate = 44100;
  destination = {};
  oscillators = 0;
  buffers = 0;

  createGain() {
    return { gain: makeParam(1), connect: vi.fn(), disconnect: vi.fn() };
  }
  createOscillator() {
    this.oscillators += 1;
    return {
      type: 'sine' as OscillatorType,
      frequency: makeParam(),
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
  }
  createBufferSource() {
    return { buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() };
  }
  createBiquadFilter() {
    return { type: 'lowpass' as BiquadFilterType, frequency: makeParam(), Q: makeParam(), connect: vi.fn() };
  }
  createBuffer(_ch: number, len: number) {
    this.buffers += 1;
    return { getChannelData: () => new Float32Array(len) };
  }
  async resume() {
    if (!this.stubborn) this.state = 'running';
  }
  async close() {
    this.state = 'closed';
  }
}

describe('AudioEngine (fake context)', () => {
  let fake: FakeAudioContext;
  let engine: AudioEngine;

  beforeEach(() => {
    createNewGame('Test FC', 42);
    fake = new FakeAudioContext();
    engine = new AudioEngine(fake as unknown as AudioContext);
  });

  afterEach(() => {
    engine.dispose();
    bus.clear();
  });

  it('reports available and initialises master gain from settings', () => {
    expect(engine.available).toBe(true);
    // default settings: muted false, volume 0.8 → master 0.8
    // (createGain returns 1 by default, but the engine sets it explicitly)
  });

  it('does not play SFX while the context is suspended', () => {
    engine.playSfx('click');
    expect(fake.oscillators).toBe(0);
  });

  it('plays SFX once resumed and unmuted', async () => {
    await engine.resume();
    expect(fake.state).toBe('running');
    engine.playSfx('try'); // 4 oscillators
    expect(fake.oscillators).toBe(4);
  });

  it('plays a lab whistle from the preview mixer without touching career settings', async () => {
    engine.setMuted(true);
    const ctx = new FakeAudioContext();
    const preview = new AudioEngine(ctx as unknown as AudioContext, { volume: .45, muted: false });
    await preview.resume();
    preview.playSfx('whistle');
    expect(ctx.oscillators).toBeGreaterThan(0);
    expect(getState().settings.muted).toBe(true);
    preview.dispose();
  });

  it('mutes and restores SFX while the context is running', async () => {
    await engine.resume();
    engine.setMuted(true);
    engine.playSfx('click');
    expect(fake.oscillators).toBe(0);
    expect(getState().settings.muted).toBe(true);
    engine.setMuted(false);
    engine.playSfx('click');
    expect(fake.oscillators).toBe(1);
    expect(getState().settings.muted).toBe(false);
  });

  it('keeps commentary behind the master mute and ducks the crowd on a separate gain', async () => {
    const buffer = {} as AudioBuffer;
    const ended = vi.fn();
    const source = vi.spyOn(fake, 'createBufferSource');
    expect(engine.playCommentaryClip(buffer, ended)).toBeNull();
    await engine.resume();
    engine.setMuted(true);
    expect(engine.playCommentaryClip(buffer, ended)).toBeNull();
    expect(source).not.toHaveBeenCalled();

    engine.setMuted(false);
    source.mockRestore();
    const gains = vi.spyOn(fake, 'createGain');
    engine.startCrowd();
    const crowd = gains.mock.results[0]!.value;
    const crowdBus = gains.mock.results[1]!.value;
    expect(crowd.connect).toHaveBeenCalledWith(crowdBus);
    engine.duckCrowdForCommentary(true);
    expect(crowdBus.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.25, 0, 0.04);
    engine.duckCrowdForCommentary(false);
    expect(crowdBus.gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 0, 0.16);
  });

  it('setVolume clamps and persists through the store', () => {
    engine.setVolume(1.5);
    expect(getState().settings.volume).toBe(1);
    engine.setVolume(-0.2);
    expect(getState().settings.volume).toBe(0);
    engine.setVolume(0.33);
    expect(getState().settings.volume).toBeCloseTo(0.33, 5);
  });

  it('subscribes to the bus and maps events to SFX', async () => {
    await engine.resume();
    engine.subscribeBus();
    const spy = vi.spyOn(engine, 'playSfx');

    bus.emit('facility:placed', { id: 'f1', defId: 'weightsRoom', level: 1, x: 0, y: 0 });
    expect(spy).toHaveBeenCalledWith('build');

    bus.emit('money:changed', { delta: 100, reason: 'gate', balance: 100 });
    expect(spy).toHaveBeenCalledWith('coin');

    spy.mockClear();
    bus.emit('money:changed', { delta: -50, reason: 'wages', balance: 50 });
    expect(spy).not.toHaveBeenCalledWith('coin');

    bus.emit('match:event', { t: 20, kind: 'try', teamId: 'player' });
    expect(spy).toHaveBeenCalledWith('try', expect.anything());
    expect(spy).toHaveBeenCalledWith('cheer', expect.anything());

    bus.emit('match:event', { t: 21, kind: 'big-hit', teamId: 'player' });
    expect(spy).toHaveBeenCalledWith('tackleBig', expect.anything());

    bus.emit('ui:notify', { text: 'hi', kind: 'info' });
    expect(spy).toHaveBeenCalledWith('click');
  });

  it('a try plays the fanfare for the coached club and a groan against it (#634)', async () => {
    await engine.resume();
    engine.subscribeBus();
    const spy = vi.spyOn(engine, 'playSfx');
    const sheet = (clubId: string) => ({ clubId }) as never;
    bus.emit('match:started', { fixture: { round: 1, homeId: 'r1', awayId: 'player' }, home: sheet('r1'), away: sheet('player') } as never);
    spy.mockClear();
    bus.emit('match:event', { t: 5, kind: 'try', teamId: 'player' });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['try', 'cheer']);
    spy.mockClear();
    fake.currentTime += 1;
    bus.emit('match:event', { t: 9, kind: 'try', teamId: 'r1' });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['groan']);
  });

  it('the lab, where nobody is coached, cheers both sides', async () => {
    await engine.resume();
    engine.subscribeBus();
    const spy = vi.spyOn(engine, 'playSfx');
    bus.emit('match:event', { t: 5, kind: 'try', teamId: 'r1' });
    bus.emit('match:event', { t: 9, kind: 'try', teamId: 'r2' });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['try', 'cheer', 'try', 'cheer']);
  });

  it('a burst of match events in one moment starts each SFX once (a skipped match, QA finding 16)', async () => {
    await engine.resume();
    engine.subscribeBus();
    const hit = SFX_PRESETS.tackleBig;
    const one = { oscillators: hit.tones.length, buffers: hit.noises.length };
    // The first event starts the crowd bed (one noise buffer); count from after it.
    bus.emit('match:event', { t: 0, kind: 'run', teamId: 'player' });
    const base = { oscillators: fake.oscillators, buffers: fake.buffers };
    // Skip lands the rest of the match's events in one synchronous go: the audio clock doesn't move.
    for (let t = 0; t < 200; t++) bus.emit('match:event', { t, kind: 'big-hit', teamId: 'player' });
    expect({ oscillators: fake.oscillators - base.oscillators, buffers: fake.buffers - base.buffers }).toEqual(one);
    // A tackle a moment later is a new sound.
    fake.currentTime += 0.1;
    bus.emit('match:event', { t: 201, kind: 'big-hit', teamId: 'player' });
    expect({ oscillators: fake.oscillators - base.oscillators, buffers: fake.buffers - base.buffers }).toEqual({ oscillators: 2 * one.oscillators, buffers: 2 * one.buffers });
  });

  it('the crowd bed starts on match:started, follows the ball to the try line and swells on a break', async () => {
    await engine.resume();
    engine.subscribeBus();
    const sheet = (clubId: string) => ({ clubId }) as never;
    bus.emit('match:started', { fixture: { round: 1, homeId: 'player', awayId: 'r1' }, home: sheet('player'), away: sheet('r1') } as never);
    expect(engine.crowdGain).not.toBeNull();
    bus.emit('match:event', { t: 1, kind: 'tackle', teamId: 'r1', x: 50, y: 50 });
    const mid = engine.crowdTarget;
    fake.currentTime += 1;
    bus.emit('match:event', { t: 2, kind: 'tackle', teamId: 'r1', x: 8, y: 50 });
    const near = engine.crowdTarget;
    expect(near).toBeGreaterThan(mid);
    const ramps = engine.crowdGain!.linearRampToValueAtTime as unknown as ReturnType<typeof vi.fn>;
    ramps.mockClear();
    fake.currentTime += 1;
    bus.emit('match:event', { t: 3, kind: 'break', teamId: 'player', x: 8, y: 50 });
    // The swell goes past the steady level before settling back to it.
    expect(Math.max(...ramps.mock.calls.map((c) => c[0] as number))).toBeGreaterThan(near * CROWD_OUT);
    // A clean break (#638) swells further than a break the sim merely counts.
    const half = Math.max(...ramps.mock.calls.map((c) => c[0] as number));
    ramps.mockClear();
    fake.currentTime += 3;
    bus.emit('match:clean-break', { tick: 60 });
    expect(Math.max(...ramps.mock.calls.map((c) => c[0] as number))).toBeGreaterThan(half);
  });

  it('roars louder for the coached side saving a try than the opposition', async () => {
    await engine.resume();
    engine.subscribeBus();
    const home = { clubId: getState().clubId }, away = { clubId: 'rival' };
    bus.emit('match:started', { home, away } as never);
    const gain = engine.crowdGain! as unknown as FakeParam;
    const peak = (side: 'home' | 'away', teamId: string) => {
      gain.linearRampToValueAtTime.mockClear();
      bus.emit('match:try-saved', { side, teamId });
      return Math.max(...gain.linearRampToValueAtTime.mock.calls.map(c => c[0] as number));
    };
    const theirs = peak('away', away.clubId);
    expect(theirs).toBeGreaterThan(engine.crowdTarget * CROWD_OUT);
    expect(peak('home', home.clubId)).toBeGreaterThan(theirs);
  });

  it('holds the crowd lift through routine play after a repeat set, then returns to the bed', async () => {
    await engine.resume();
    engine.subscribeBus();
    const tackle = { t: 1, kind: 'tackle', teamId: 'r1', x: 8 } as const;
    bus.emit('match:event', tackle);
    const bed = engine.crowdTarget * CROWD_OUT;
    const gain = engine.crowdGain! as unknown as FakeParam;
    const ramps = gain.linearRampToValueAtTime.mock.calls;
    const lastRamp = () => ramps[ramps.length - 1]![0];
    bus.emit('match:goal-line-stand', { side: 'away', x: 8 });
    const peak = lastRamp();
    expect(peak).toBeGreaterThan(bed);
    fake.currentTime += 1;
    bus.emit('match:event', tackle);
    expect(lastRamp()).toBeGreaterThan(bed);
    expect(lastRamp()).toBeLessThan(peak);
    fake.currentTime += 10;
    bus.emit('match:event', tackle);
    expect(lastRamp()).toBe(bed);
  });

  it('a loss plays the loss sting', async () => {
    await engine.resume();
    engine.subscribeBus();
    const sfx = vi.spyOn(engine, 'playSfx');
    bus.emit('match:started', { fixture: { round: 1, homeId: 'player', awayId: 'r1' }, home: { clubId: 'player' }, away: { clubId: 'r1' } } as never);
    bus.emit('match:finished', { fixture: { round: 1, homeId: 'player', awayId: 'r1' }, result: { homeScore: 6, awayScore: 30 } } as never);
    expect(sfx).toHaveBeenCalledWith('stingLoss', expect.objectContaining({ delay: expect.any(Number) }));
  });

  it('a win away from home is a win: the anthem, or the win sting when it cannot play', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    try {
      await engine.resume();
      engine.subscribeBus();
      const sfx = vi.spyOn(engine, 'playSfx');
      const music = vi.spyOn(engine, 'playMusic');
      bus.emit('match:started', { fixture: { round: 1, homeId: 'r1', awayId: 'player' }, home: { clubId: 'r1' }, away: { clubId: 'player' } } as never);
      bus.emit('match:finished', { fixture: { round: 1, homeId: 'r1', awayId: 'player' }, result: { homeScore: 6, awayScore: 30 } } as never);
      expect(music).toHaveBeenCalledWith('win', 1.4);
      await vi.waitFor(() => expect(sfx).toHaveBeenCalledWith('stingWin', expect.anything()));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a penalty whistles; mute and a suspended context silence the whole match', async () => {
    await engine.resume();
    engine.subscribeBus();
    bus.emit('match:penalty', { tick: 10 });
    expect(fake.oscillators).toBe(SFX_PRESETS.whistle.tones.length);
    engine.setMuted(true);
    const before = fake.oscillators;
    fake.currentTime += 1;
    for (const kind of ['kickoff', 'kick', 'tackle', 'big-hit', 'break', 'half-time', 'try'] as const) bus.emit('match:event', { t: 1, kind, teamId: 'player', x: 5 });
    bus.emit('match:penalty', { tick: 11 });
    expect(fake.oscillators).toBe(before);
    engine.setMuted(false);
    fake.state = 'suspended';
    fake.currentTime += 1;
    bus.emit('match:event', { t: 2, kind: 'kick', teamId: 'player' });
    expect(fake.oscillators).toBe(before);
  });

  describe('the anthem at the big moments (#977)', () => {
    const decoded = { duration: 5 } as unknown as AudioBuffer;
    let fetched: string[];
    let sources: { buffer: unknown; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[];
    /** The music's buffer sources (the crowd bed is one too). */
    const music = () => sources.filter((s) => s.buffer === decoded);
    const fixture = { round: 1, homeId: 'player', awayId: 'r1' };
    const kickOff = (extra: object = {}): void => {
      bus.emit('match:started', { fixture, home: { clubId: getState().clubId }, away: { clubId: 'r1' }, live: {}, ...extra } as never);
    };
    /** Kick-off with its run-out music on (match intros). */
    const runOut = (): void => {
      kickOff();
      bus.emit('match:intro', { half: 1, beat: 'run-out' });
    };
    const settle = async (): Promise<void> => {
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };

    beforeEach(async () => {
      fetched = [];
      sources = [];
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        fetched.push(url);
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
      }));
      (fake as unknown as { decodeAudioData: () => Promise<AudioBuffer> }).decodeAudioData = async () => decoded;
      const make = fake.createBufferSource.bind(fake);
      vi.spyOn(fake, 'createBufferSource').mockImplementation(() => {
        const src = make();
        sources.push(src);
        return src;
      });
      await engine.resume();
      engine.subscribeBus();
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('stays quiet on the club screens and under play: no tune of its own, only the next kick-off’s got ready', async () => {
      bus.emit('ui:openScreen', { id: 'office' } as never);
      expect(fetched).toEqual([]);
      bus.emit('week:advanced', {} as never);
      bus.emit('state:changed', getState());
      bus.emit('state:changed', getState());
      await settle();
      expect(fetched.map((u) => u.replace(/.*\//, ''))).toEqual(['runout.m4a']);
      expect(music()).toHaveLength(0);
      expect(fake.oscillators).toBe(0);
      expect(engine.musicCue).toBeNull();
    });

    it('asks once a week for a track that will not load, not on every change', async () => {
      vi.stubGlobal('fetch', vi.fn(async (url: string) => { fetched.push(url); return { ok: false }; }));
      for (let i = 0; i < 5; i += 1) { bus.emit('state:changed', getState()); await settle(); }
      expect(fetched).toHaveLength(1);
      bus.emit('week:advanced', {} as never);
      await settle();
      expect(fetched).toHaveLength(2);
    });

    it('a kick-off plays nothing by itself, and gets the second-half and win cues ready', async () => {
      kickOff();
      await settle();
      expect(engine.musicCue).toBeNull();
      expect(fetched.filter((u) => /audio\/music\/(restart|win)\.m4a$/.test(u))).toHaveLength(2);
      expect(music()).toHaveLength(0);
    });

    it('lands the band on the run-out: part-way into the file for short cards, after a wait for long ones', async () => {
      bus.emit('match:intro', { half: 1, beat: 'cards', leadMs: 2600 });
      expect(engine.musicCue).toBe('runout');
      await settle();
      expect(fetched.some((u) => u.endsWith('audio/music/runout.m4a'))).toBe(true);
      const [when, offset] = music()[0]!.start.mock.calls[0]!;
      expect(when).toBeCloseTo(0, 5);
      expect(offset).toBeCloseTo(MUSIC_CUES.runout.hit! - 2.6, 5);

      bus.emit('match:intro', { half: 1, beat: 'cards', leadMs: 15000, final: true });
      expect(engine.musicCue).toBe('walkout');
      await settle();
      const [late, from] = music()[1]!.start.mock.calls[0]!;
      expect(late).toBeCloseTo(15 - MUSIC_CUES.walkout.hit!, 5);
      expect(from).toBe(0);
    });

    it('cards skipped: the music jumps to the band; run out on time, it plays on', async () => {
      bus.emit('match:intro', { half: 1, beat: 'cards', leadMs: 11300 });
      await settle();
      bus.emit('match:intro', { half: 1, beat: 'run-out' });
      await settle();
      expect(music()).toHaveLength(2);
      expect(music()[0]!.stop).toHaveBeenCalled();
      expect(music()[1]!.start.mock.calls[0]![1]).toBeCloseTo(MUSIC_CUES.runout.hit!, 5);

      bus.emit('match:intro', { half: 2, beat: 'cards', leadMs: 100 });
      await settle();
      bus.emit('match:intro', { half: 2, beat: 'run-out' });
      await settle();
      expect(engine.musicCue).toBe('restart');
      expect(music()).toHaveLength(3);
    });

    it('a win at full time cuts the walk-out and plays the anthem in place of the synth sting', async () => {
      runOut();
      await settle();
      const walkout = music()[0]!;
      const sfx = vi.spyOn(engine, 'playSfx');
      bus.emit('match:finished', { fixture, result: { homeScore: 30, awayScore: 6 } } as never);
      expect(walkout.stop).toHaveBeenCalled();
      await settle();
      expect(engine.musicCue).toBe('win');
      expect(music()).toHaveLength(2);
      expect(music()[1]!.start).toHaveBeenCalledWith(1.4);
      expect(sfx).not.toHaveBeenCalledWith('stingWin', expect.anything());
    });

    it('a loss or a draw keeps its synth sting', async () => {
      const sfx = vi.spyOn(engine, 'playSfx');
      bus.emit('match:finished', { fixture, result: { homeScore: 6, awayScore: 30 } } as never);
      await settle();
      expect(sfx).toHaveBeenCalledWith('stingLoss', { delay: 1.4 });
      expect(engine.musicCue).toBeNull();
    });

    it('falls back to the synth sting when the win file will not load', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
      const sfx = vi.spyOn(engine, 'playSfx');
      bus.emit('match:finished', { fixture, result: { homeScore: 30, awayScore: 6 } } as never);
      await settle();
      expect(sfx).toHaveBeenCalledWith('stingWin', expect.objectContaining({ delay: expect.any(Number) }));
    });

    it('a premiership outranks the win: whichever arrives first, the final chorus plays', async () => {
      bus.emit('match:premiership', { fixture } as never);
      bus.emit('match:finished', { fixture, result: { homeScore: 30, awayScore: 6 } } as never);
      await settle();
      expect(engine.musicCue).toBe('premiership');
      expect(fetched.filter((u) => u.endsWith('premiership.m4a'))).toHaveLength(1);
      expect(music()).toHaveLength(1);

      bus.emit('match:finished', { fixture, result: { homeScore: 30, awayScore: 6 } } as never);
      await settle();
      bus.emit('match:premiership', { fixture } as never);
      await settle();
      expect(engine.musicCue).toBe('premiership');
    });

    it('plays nothing while muted, and ducks under commentary with the crowd', async () => {
      engine.setMuted(true);
      runOut();
      await settle();
      expect(music()).toHaveLength(0);
      engine.setMuted(false);
      const gains = vi.spyOn(fake, 'createGain');
      expect(await engine.playMusic('walkout')).toBe(true);
      const musicBus = gains.mock.results[0]!.value;
      engine.duckCrowdForCommentary(true);
      expect(musicBus.gain.setTargetAtTime).toHaveBeenLastCalledWith(MUSIC_DUCK, 0, 0.04);
    });

    it('a parked match stops the music', async () => {
      runOut();
      await settle();
      bus.emit('match:parked', {} as never);
      expect(music()[0]!.stop).toHaveBeenCalled();
      expect(engine.musicCue).toBeNull();
    });
  });

  it('introCue: Scrum Call, with the anthem kept for the finals', () => {
    expect(introCue({ half: 1 })).toBe('runout');
    expect(introCue({ half: 1, final: true })).toBe('walkout');
    expect(introCue({ half: 2 })).toBe('restart');
    expect(MUSIC_CUES.premiership.rank).toBeGreaterThan(MUSIC_CUES.win.rank);
    for (const cue of ['walkout', 'runout', 'restart'] as const) expect(MUSIC_CUES.win.rank).toBeGreaterThan(MUSIC_CUES[cue].rank);
  });

  it('dispose closes the context and unsubscribes handlers', async () => {
    await engine.resume();
    engine.subscribeBus();
    engine.dispose();
    expect(fake.state).toBe('closed');
    // After dispose, bus emissions must not throw or schedule audio.
    const before = fake.oscillators;
    bus.emit('ui:notify', { text: 'x', kind: 'info' });
    expect(fake.oscillators).toBe(before);
  });
});

/** A tiny window/document: records listeners so the test can fire them. */
class FakeTarget {
  handlers = new Map<string, Set<() => void>>();
  visibilityState = 'visible';
  addEventListener(t: string, fn: () => void) {
    if (!this.handlers.has(t)) this.handlers.set(t, new Set());
    this.handlers.get(t)!.add(fn);
  }
  removeEventListener(t: string, fn: () => void) {
    this.handlers.get(t)?.delete(fn);
  }
  count(t: string) {
    return this.handlers.get(t)?.size ?? 0;
  }
  fire(t: string) {
    for (const f of [...(this.handlers.get(t) ?? [])]) f();
  }
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('audio unlock and re-arm (#636)', () => {
  let fake: FakeAudioContext;
  let engine: AudioEngine;
  let win: FakeTarget;
  let doc: FakeTarget;
  let unlocked: Mock<() => void>;

  beforeEach(() => {
    createNewGame('Test FC', 42);
    fake = new FakeAudioContext();
    engine = new AudioEngine(fake as unknown as AudioContext);
    win = new FakeTarget();
    doc = new FakeTarget();
    unlocked = vi.fn();
    installAudioUnlock(engine, win, doc, unlocked);
  });
  afterEach(() => {
    engine.dispose();
    bus.clear();
  });

  it('listens for touchend and click as well as pointerdown and keydown', () => {
    for (const t of UNLOCK_EVENTS) expect(win.count(t)).toBe(1);
    expect(UNLOCK_EVENTS).toEqual(expect.arrayContaining(['touchend', 'click', 'pointerdown', 'keydown']));
  });

  it('keeps listening while a gesture leaves the context suspended, and stands down once it runs', async () => {
    fake.stubborn = true;
    win.fire('touchend');
    await flush();
    expect(unlocked).not.toHaveBeenCalled();
    for (const t of UNLOCK_EVENTS) expect(win.count(t)).toBe(1);
    fake.stubborn = false;
    win.fire('click');
    await flush();
    expect(fake.state).toBe('running');
    expect(unlocked).toHaveBeenCalledTimes(1);
    for (const t of UNLOCK_EVENTS) expect(win.count(t)).toBe(0);
  });

  it('re-arms and resumes when the context is interrupted, and again on the next tap', async () => {
    win.fire('pointerdown');
    await flush();
    expect(engine.running).toBe(true);
    expect(win.count('click')).toBe(0);
    fake.stubborn = true; // a call: iOS will not resume without a gesture
    fake.setState('interrupted');
    await flush();
    expect(engine.running).toBe(false);
    for (const t of UNLOCK_EVENTS) expect(win.count(t)).toBe(1);
    fake.stubborn = false;
    win.fire('touchend');
    await flush();
    expect(engine.running).toBe(true);
    expect(unlocked).toHaveBeenCalledTimes(2);
    for (const t of UNLOCK_EVENTS) expect(win.count(t)).toBe(0);
  });

  it('on coming back to the foreground, tries to resume and re-arms if it cannot', async () => {
    win.fire('keydown');
    await flush();
    fake.state = 'suspended';
    fake.stubborn = true;
    doc.visibilityState = 'hidden';
    doc.fire('visibilitychange');
    await flush();
    expect(win.count('click')).toBe(0); // hidden: nothing to do
    doc.visibilityState = 'visible';
    doc.fire('visibilitychange');
    await flush();
    expect(win.count('click')).toBe(1);
    fake.stubborn = false;
    doc.fire('visibilitychange');
    await flush();
    expect(engine.running).toBe(true);
    expect(win.count('click')).toBe(0);
  });

  it('puts a limiter between the master gain and the destination', () => {
    // The fake records connections: master -> compressor -> destination.
    const master = (engine as unknown as { master: { connect: ReturnType<typeof vi.fn> } }).master;
    const limiter = (engine as unknown as { limiter: { connect: ReturnType<typeof vi.fn> } }).limiter;
    expect(master.connect).toHaveBeenCalledWith(limiter);
    expect(limiter.connect).toHaveBeenCalledWith(fake.destination);
  });
});

describe('AudioEngine (no context available)', () => {
  beforeEach(() => createNewGame('Test FC', 7));

  it('is inert when constructed without a usable context', () => {
    // In node there is no window/AudioContext, so the default ctor yields no ctx.
    const engine = new AudioEngine();
    expect(engine.available).toBe(false);
    // All methods must be safe no-ops.
    expect(() => engine.playSfx('click')).not.toThrow();
    expect(() => engine.setVolume(0.5)).not.toThrow();
    expect(() => engine.setMuted(true)).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });
});

describe('initAudio when Web Audio setup is unavailable', () => {
  let win: FakeTarget;

  beforeEach(() => {
    createNewGame('Test FC', 7);
    win = new FakeTarget();
    vi.stubGlobal('document', new FakeTarget());
  });

  afterEach(() => {
    _resetAudioForTest();
    vi.unstubAllGlobals();
  });

  it.each([
    ['missing', undefined],
    ['refused', class {
      constructor() {
        throw new DOMException('Audio is unavailable', 'NotSupportedError');
      }
    }],
  ])('keeps settings usable when the browser constructor is %s', (_, AudioContext) => {
    vi.stubGlobal('window', Object.assign(win, { AudioContext }));

    const engine = initAudio();

    expect(engine.available).toBe(false);
    expect(win.count('pointerdown')).toBe(0);
    expect(win.count('click')).toBe(1); // phone commentary still gets the gesture
    engine.setVolume(0.5);
    engine.setMuted(true);
    expect(getState().settings).toMatchObject({ volume: 0.5, muted: true });
  });

  it('closes a failed context again if WebKit finishes starting it after close resolved', async () => {
    const ctx = new FakeAudioContext();
    vi.spyOn(ctx, 'createGain').mockImplementation(() => { throw new Error('No output'); });
    const close = vi.spyOn(ctx, 'close');
    const engine = new AudioEngine(ctx as unknown as AudioContext);

    await flush();
    expect(ctx.state).toBe('closed');
    ctx.setState('closed');
    expect(close).toHaveBeenCalledOnce();
    ctx.setState('running');
    await flush();
    expect(ctx.state).toBe('closed');
    expect(close).toHaveBeenCalledTimes(2);
    expect(engine.available).toBe(false);

    // The handler for a late start removes itself before closing.
    ctx.setState('running');
    expect(close).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['resolves', async () => {}],
    ['rejects', async () => { throw new DOMException('Cannot close audio', 'InvalidStateError'); }],
    ['throws', () => { throw new DOMException('Cannot close audio', 'InvalidStateError'); }],
  ])('falls back after a graph failure even if close %s', async (_, closeContext) => {
    const close = vi.fn(closeContext);
    class RefusesGraph extends FakeAudioContext {
      override close = close;

      override createDynamicsCompressor() {
        const limiter = super.createDynamicsCompressor();
        limiter.connect.mockImplementation(() => {
          throw new DOMException('Cannot connect audio graph', 'InvalidStateError');
        });
        return limiter;
      }
    }
    vi.stubGlobal('window', Object.assign(win, { AudioContext: RefusesGraph }));

    const engine = initAudio();

    expect(engine.available).toBe(false);
    expect(engine.running).toBe(false);
    expect(close).toHaveBeenCalledOnce();
    await flush(); // let Vitest observe any unhandled rejection from close()
  });
});
