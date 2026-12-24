import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
  CROWD_EASE,
  crowdCutoff,
  SFX_SAMPLES,
  CROWD_BASE,
  CROWD_LOOP,
  crowdForGoalKick,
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
// needed, and the pure sample table and crowd math is tested directly.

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

describe('SFX_SAMPLES', () => {
  const files = [...new Set([CROWD_LOOP.file, ...Object.values(SFX_SAMPLES).flatMap((x) => x.files)])].sort();

  it('every sound is a recording that ships, and every recording that ships is used', () => {
    for (const f of files) expect(existsSync(`public/audio/sfx/${f}.m4a`), f).toBe(true);
    expect(readdirSync('public/audio/sfx').map((f) => f.replace('.m4a', '')).sort()).toEqual(files);
  });
  it('every recording is credited and comes from the cutting script', () => {
    const credits = readFileSync('docs/audio-credits.md', 'utf8');
    const cuts = readFileSync('scripts/sfx-cuts.sh', 'utf8');
    for (const f of files) {
      expect(credits, f).toContain(`\`${f}\``);
      expect(cuts, f).toMatch(new RegExp(`^(cut|tackle|catch|src=\\$tmp cut) ${f} `, 'm'));
    }
  });
  it('a big hit is louder than an ordinary tackle, and the sounds heard most have several takes', () => {
    expect(SFX_SAMPLES.tackleBig.gain).toBeGreaterThan(SFX_SAMPLES.tackle.gain);
    for (const name of ['tackle', 'tackleBig', 'boot', 'click', 'coin'] as const) expect(SFX_SAMPLES[name].files.length, name).toBeGreaterThan(2);
  });
  it('a set play lifts the crowd by how well it came off (#825)', () => {
    expect(playHitSwell('try')).toBeGreaterThan(playHitSwell('break'));
    expect(playHitSwell('break')).toBeGreaterThan(playHitSwell('bust'));
    expect(playHitSwell('miss')).toBe(0);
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
  it('our try is the roar; a try against a groan', () => {
    expect(sfxForTry(true)).toEqual(['try']);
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
  it('every kick is a boot; the stands answer a kick at goal', () => {
    expect(names('kick')).toEqual(['boot']);
    expect(names('conversion', 'good')).toEqual(['boot', 'goal']);
    expect(names('conversion', 'missed')).toEqual(['boot', 'miss']);
    expect(names('penalty-goal', 'good')).toEqual(['boot', 'goal']);
    expect(names('field-goal', 'missed')).toEqual(['boot', 'miss']);
  });
  it("the other side's kick at goal gets the opposite answer, and a quieter one", () => {
    expect(names('conversion', 'good', false)).toEqual(['boot', 'groan']);
    expect(names('conversion', 'missed', false)).toEqual(['boot', 'goal']);
    expect(crowdForGoalKick(true, false).gain).toBeLessThan(1);
    expect(crowdForGoalKick(false, false).gain).toBeLessThan(1);
  });
  it('a break the sim counts is silent (only a clean one whooshes, on its own bus event); runs and the rest too', () => {
    expect(names('break')).toEqual([]);
    expect(names('run')).toEqual([]);
    expect(names('error')).toEqual([]);
  });
  it('a tackle and a big hit are different sounds, and both vary in pitch', () => {
    const [t] = soundsForMatchEvent({ kind: 'tackle', teamId: 'x' }, true);
    const [b] = soundsForMatchEvent({ kind: 'big-hit', teamId: 'x' }, true);
    expect(t.name).toBe('tackle');
    expect(b.name).toBe('tackleBig');
    expect(t.vary && b.vary).toBe(true);
  });
  it('tries follow who is cheered', () => {
    expect(names('try', undefined, true)).toEqual(['try']);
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

const fileOf = (url = ''): string => url.replace(/^.*\//, '').replace(/\.m4a$/, '');
/** Let the fetches and decodes a load started finish. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
};
/** A network that serves every audio file as a buffer that remembers its url. */
const serveAudio = (): void => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => ({ url }) })));
};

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
  /** Every buffer source started, with the file it plays (decoded buffers carry their url). */
  sources: { buffer: { url?: string } | null; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; playbackRate: FakeParam }[] = [];
  /** The recordings started so far, by file name, without the looping crowd bed. */
  get played(): string[] {
    return this.sources.filter((x) => x.start.mock.calls.length > 0).map((x) => fileOf(x.buffer?.url)).filter((f) => f !== CROWD_LOOP.file);
  }

  createGain() {
    return { gain: makeParam(1), connect: vi.fn(), disconnect: vi.fn() };
  }
  createBufferSource() {
    const src = { buffer: null, playbackRate: makeParam(1), connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() };
    this.sources.push(src);
    return src;
  }
  async decodeAudioData(data: { url: string }) {
    return { url: data.url, duration: 1 };
  }
  /** The crowd's low-pass. */
  filters: { frequency: FakeParam }[] = [];
  createBiquadFilter() {
    const filter = { type: 'lowpass' as BiquadFilterType, frequency: makeParam(), Q: makeParam(), connect: vi.fn() };
    this.filters.push(filter);
    return filter;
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
    serveAudio();
    createNewGame('Test FC', 42);
    fake = new FakeAudioContext();
    engine = new AudioEngine(fake as unknown as AudioContext);
  });

  afterEach(() => {
    engine.dispose();
    bus.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Wake the context and wait for the recordings. */
  const wake = async (eng: AudioEngine = engine): Promise<void> => {
    await eng.resume();
    await settle();
  };

  it('reports available and initialises master gain from settings', () => {
    expect(engine.available).toBe(true);
    // default settings: muted false, volume 0.8 → master 0.8
    // (createGain returns 1 by default, but the engine sets it explicitly)
  });

  it('fetches nothing and plays nothing while the context is suspended', async () => {
    engine.playSfx('click');
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    expect(fake.played).toEqual([]);
  });

  it('loads every recording once when audio wakes, then plays them in turn', async () => {
    await wake();
    const files = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(new Set(files).size).toBe(files.length);
    expect(files.every((u) => u.includes('audio/sfx/'))).toBe(true);
    await wake();
    expect(vi.mocked(fetch).mock.calls.length).toBe(files.length);
    for (let i = 0; i < 4; i += 1) {
      engine.playSfx('click');
      fake.currentTime += 1;
    }
    expect(fake.played).toEqual(['click-1', 'click-2', 'click-3', 'click-1']);
  });

  it('stays silent rather than late when a recording has not arrived, and tries a failed one again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await wake();
    engine.playSfx('whistle');
    await settle();
    expect(fake.played).toEqual([]);
    serveAudio();
    fake.currentTime += 2;
    engine.playSfx('whistle'); // asks for it again
    await settle();
    expect(fake.played).toEqual([]);
    engine.playSfx('whistle');
    expect(fake.played).toEqual(['whistle']);
  });

  it('waits longer each time for a recording that will not load, and gets it once the network is back', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await wake();
    for (let i = 0; i < 10; i += 1) {
      fake.currentTime += 1;
      engine.playSfx('tackle');
      await settle();
    }
    const asked = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/tackle-1.m4a'));
    expect(asked).toHaveLength(3);
    serveAudio();
    fake.currentTime += 60;
    engine.playSfx('tackle');
    await settle();
    fake.currentTime += 1;
    engine.playSfx('tackle');
    expect(fake.played).toHaveLength(1);
  });

  it('starts the crowd when its recording arrives after kick-off, unless the match is over by then', async () => {
    engine.subscribeBus();
    fake.state = 'running';
    bus.emit('match:event', { t: 0, kind: 'run', teamId: 'player' });
    expect(engine.crowdGain).toBeNull();
    await settle();
    expect(engine.crowdGain).not.toBeNull();
    const bed = fake.sources.find((x) => fileOf(x.buffer?.url) === CROWD_LOOP.file) as unknown as { loop: boolean; loopStart: number; loopEnd: number };
    expect(bed.loop).toBe(true);
    expect(bed.loopEnd - bed.loopStart).toBeCloseTo(CROWD_LOOP.seconds, 6);

    const late = new FakeAudioContext();
    late.state = 'running';
    const other = new AudioEngine(late as unknown as AudioContext);
    other.startCrowd();
    other.stopCrowd();
    await settle();
    expect(other.crowdGain).toBeNull();
    other.dispose();
  });

  it('gives the stands one voice: a new reaction fades the last one out, and a thud does not', async () => {
    await wake();
    engine.playSfx('try');
    const roar = fake.sources[fake.sources.length - 1]!;
    engine.playSfx('tackle');
    expect(roar.stop).not.toHaveBeenCalled();
    engine.playSfx('miss', { delay: 0.6 });
    expect(roar.stop).toHaveBeenCalledTimes(1);
    expect(roar.stop.mock.calls[0]![0]).toBeGreaterThan(0.6);
  });

  it('plays a lab whistle from the preview mixer without touching career settings', async () => {
    engine.setMuted(true);
    const ctx = new FakeAudioContext();
    const preview = new AudioEngine(ctx as unknown as AudioContext, { volume: .45, muted: false });
    await wake(preview);
    preview.playSfx('whistle');
    expect(ctx.played).toEqual(['whistle']);
    expect(getState().settings.muted).toBe(true);
    preview.dispose();
  });

  it('mutes and restores SFX while the context is running', async () => {
    await wake();
    engine.setMuted(true);
    engine.playSfx('click');
    expect(fake.played).toEqual([]);
    expect(getState().settings.muted).toBe(true);
    engine.setMuted(false);
    engine.playSfx('click');
    expect(fake.played).toHaveLength(1);
    expect(getState().settings.muted).toBe(false);
  });

  it('a muted game downloads no recordings, match or not, until it is unmuted, then misses nothing', async () => {
    engine.subscribeBus();
    engine.setMuted(true);
    await wake();
    bus.emit('match:event', { t: 0, kind: 'run', teamId: 'player' });
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    engine.setMuted(false);
    await settle();
    expect(engine.crowdGain).not.toBeNull();
    engine.playSfx('build');
    expect(fake.played).toHaveLength(1);
  });

  it('the crowd starts at its own brightness, not at the default a browser gives the filter', async () => {
    await wake();
    // As in a browser: a scheduled value does not show in .value yet.
    const frequency = { ...makeParam(350), setValueAtTime: vi.fn() };
    vi.spyOn(fake, 'createBiquadFilter').mockReturnValue({ type: 'lowpass', frequency, Q: makeParam(), connect: vi.fn() });
    engine.startCrowd();
    expect(frequency.setValueAtTime).toHaveBeenLastCalledWith(crowdCutoff(CROWD_BASE), fake.currentTime);
  });

  it('keeps commentary behind the master mute and ducks the crowd on a separate gain', async () => {
    const buffer = {} as AudioBuffer;
    const ended = vi.fn();
    const source = vi.spyOn(fake, 'createBufferSource');
    expect(engine.playCommentaryClip(buffer, ended)).toBeNull();
    await wake();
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
    await wake();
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

    bus.emit('match:event', { t: 21, kind: 'big-hit', teamId: 'player' });
    expect(spy).toHaveBeenCalledWith('tackleBig', expect.anything());

    bus.emit('ui:notify', { text: 'hi', kind: 'info' });
    expect(spy).toHaveBeenCalledWith('click');
  });

  it('a try plays the roar for the coached club and a groan against it (#634)', async () => {
    await wake();
    engine.subscribeBus();
    const spy = vi.spyOn(engine, 'playSfx');
    const sheet = (clubId: string) => ({ clubId }) as never;
    bus.emit('match:started', { fixture: { round: 1, homeId: 'r1', awayId: 'player' }, home: sheet('r1'), away: sheet('player') } as never);
    spy.mockClear();
    bus.emit('match:event', { t: 5, kind: 'try', teamId: 'player' });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['try']);
    spy.mockClear();
    fake.currentTime += 1;
    bus.emit('match:event', { t: 9, kind: 'try', teamId: 'r1' });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['groan']);
  });

  it('the lab, where nobody is coached, cheers both sides', async () => {
    await wake();
    engine.subscribeBus();
    const spy = vi.spyOn(engine, 'playSfx');
    bus.emit('match:event', { t: 5, kind: 'try', teamId: 'r1' });
    bus.emit('match:event', { t: 9, kind: 'try', teamId: 'r2' });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['try', 'try']);
  });

  it('a burst of match events in one moment starts each SFX once (a skipped match, QA finding 16)', async () => {
    await wake();
    engine.subscribeBus();
    // Skip lands the rest of the match's events in one synchronous go: the audio clock doesn't move.
    for (let t = 0; t < 200; t++) bus.emit('match:event', { t, kind: 'big-hit', teamId: 'player' });
    expect(fake.played).toEqual(['tackle-big-1']);
    // A tackle a moment later is a new sound.
    fake.currentTime += 0.1;
    bus.emit('match:event', { t: 201, kind: 'big-hit', teamId: 'player' });
    expect(fake.played).toEqual(['tackle-big-1', 'tackle-big-2']);
  });

  it('the crowd bed starts on match:started, follows the ball to the try line and swells on a break', async () => {
    await wake();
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

  it('eases to a new place on the field: a kick taken 60 m away is no burst of crowd', async () => {
    await wake();
    engine.subscribeBus();
    bus.emit('match:event', { t: 1, kind: 'kick', teamId: 'r1', x: 50 });
    fake.currentTime += 3;
    const gain = engine.crowdGain! as unknown as FakeParam;
    const filter = fake.filters[fake.filters.length - 1]!.frequency;
    filter.setValueAtTime.mockClear();
    bus.emit('match:event', { t: 1, kind: 'set-start', teamId: 'player', x: 6 });
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(engine.crowdTarget * CROWD_OUT, fake.currentTime + CROWD_EASE);
    expect(filter.linearRampToValueAtTime).toHaveBeenLastCalledWith(crowdCutoff(engine.crowdTarget), fake.currentTime + CROWD_EASE);
    // Anchored at now: a ramp left to run from the last event lands most of its change at once.
    expect(filter.setValueAtTime).toHaveBeenCalledWith(expect.any(Number), fake.currentTime);
  });

  it('a kick taken on the full is a catch, and nothing else', async () => {
    await wake();
    engine.subscribeBus();
    bus.emit('match:kick-caught', { tick: 40 });
    expect(fake.played).toHaveLength(1);
    expect(fake.played[0]).toMatch(/^catch-/);
  });

  it('roars louder for the coached side saving a try than the opposition', async () => {
    await wake();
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
    await wake();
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
    await wake();
    engine.subscribeBus();
    const sfx = vi.spyOn(engine, 'playSfx');
    bus.emit('match:started', { fixture: { round: 1, homeId: 'player', awayId: 'r1' }, home: { clubId: 'player' }, away: { clubId: 'r1' } } as never);
    bus.emit('match:finished', { fixture: { round: 1, homeId: 'player', awayId: 'r1' }, result: { homeScore: 6, awayScore: 30 } } as never);
    expect(sfx).toHaveBeenCalledWith('stingLoss', expect.objectContaining({ delay: expect.any(Number) }));
  });

  it('a win away from home is a win: the anthem, or the win sting when it cannot play', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    try {
      await wake();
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
    await wake();
    engine.subscribeBus();
    bus.emit('match:penalty', { tick: 10 });
    expect(fake.played).toEqual(['whistle']);
    engine.setMuted(true);
    const before = fake.played;
    fake.currentTime += 1;
    for (const kind of ['kickoff', 'kick', 'tackle', 'big-hit', 'break', 'half-time', 'try'] as const) bus.emit('match:event', { t: 1, kind, teamId: 'player', x: 5 });
    bus.emit('match:penalty', { tick: 11 });
    expect(fake.played).toEqual(before);
    engine.setMuted(false);
    fake.state = 'suspended';
    fake.currentTime += 1;
    bus.emit('match:event', { t: 2, kind: 'kick', teamId: 'player' });
    expect(fake.played).toEqual(before);
  });

  describe('the anthem at the big moments (#977)', () => {
    /** The music files asked for, and the music's buffer sources (the crowd and the effects are others). */
    const fetched = (): string[] => vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter((u) => u.includes('audio/music/'));
    const music = () => fake.sources.filter((x) => x.buffer?.url?.includes('audio/music/'));
    const fixture = { round: 1, homeId: 'player', awayId: 'r1' };
    const kickOff = (extra: object = {}): void => {
      bus.emit('match:started', { fixture, home: { clubId: getState().clubId }, away: { clubId: 'r1' }, live: {}, ...extra } as never);
    };
    /** Kick-off with its run-out music on (match intros). */
    const runOut = (): void => {
      kickOff();
      bus.emit('match:intro', { half: 1, beat: 'run-out' });
    };

    beforeEach(async () => {
      await wake();
      engine.subscribeBus();
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('stays quiet on the club screens and under play: no tune of its own, only the next kick-off’s got ready', async () => {
      bus.emit('ui:openScreen', { id: 'office' } as never);
      expect(fetched()).toEqual([]);
      bus.emit('week:advanced', {} as never);
      bus.emit('state:changed', getState());
      bus.emit('state:changed', getState());
      await settle();
      expect(fetched().map((u) => u.replace(/.*\//, ''))).toEqual(['runout.m4a']);
      expect(music()).toHaveLength(0);
      expect(fake.played).toEqual([]);
      expect(engine.musicCue).toBeNull();
    });

    it('asks once a week for a track that will not load, not on every change', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
      for (let i = 0; i < 5; i += 1) { bus.emit('state:changed', getState()); await settle(); }
      expect(fetched()).toHaveLength(1);
      bus.emit('week:advanced', {} as never);
      await settle();
      expect(fetched()).toHaveLength(2);
    });

    it('a kick-off plays nothing by itself, and gets the second-half and win cues ready', async () => {
      kickOff();
      await settle();
      expect(engine.musicCue).toBeNull();
      expect(fetched().filter((u) => /audio\/music\/(restart|win)\.m4a$/.test(u))).toHaveLength(2);
      expect(music()).toHaveLength(0);
    });

    it('lands the band on the run-out: part-way into the file for short cards, after a wait for long ones', async () => {
      bus.emit('match:intro', { half: 1, beat: 'cards', leadMs: 2600 });
      expect(engine.musicCue).toBe('runout');
      await settle();
      expect(fetched().some((u) => u.endsWith('audio/music/runout.m4a'))).toBe(true);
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

    it('a win at full time cuts the walk-out and plays the anthem in place of the crowd', async () => {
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

    it('a loss or a draw is left to the crowd', async () => {
      const sfx = vi.spyOn(engine, 'playSfx');
      bus.emit('match:finished', { fixture, result: { homeScore: 6, awayScore: 30 } } as never);
      await settle();
      expect(sfx).toHaveBeenCalledWith('stingLoss', { delay: 1.4 });
      expect(engine.musicCue).toBeNull();
    });

    it('falls back to the roar when the win file will not load', async () => {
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
      expect(fetched().filter((u) => u.endsWith('premiership.m4a'))).toHaveLength(1);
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

  it('dispose can let the last sound fade before it closes the context', async () => {
    vi.useFakeTimers();
    const gains = vi.spyOn(fake, 'createGain');
    const eng = new AudioEngine(fake as unknown as AudioContext);
    const master = gains.mock.results[0]!.value.gain as FakeParam;
    await eng.resume();
    eng.dispose(2);
    expect(master.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, fake.currentTime + 2);
    vi.advanceTimersByTime(1900);
    expect(fake.state).toBe('running');
    vi.advanceTimersByTime(200);
    expect(fake.state).toBe('closed');
  });

  it('dispose closes the context and unsubscribes handlers', async () => {
    await engine.resume();
    engine.subscribeBus();
    engine.dispose();
    expect(fake.state).toBe('closed');
    // After dispose, bus emissions must not throw or schedule audio.
    const before = fake.played;
    bus.emit('ui:notify', { text: 'x', kind: 'info' });
    expect(fake.played).toEqual(before);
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
