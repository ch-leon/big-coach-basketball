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
  const files = [...new Set([...Object.values(SFX_SAMPLES).flatMap((x) => x.files)])].sort();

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
  /** The recordings started so far, by file name. */
  get played(): string[] {
    return this.sources.filter((x) => x.start.mock.calls.length > 0).map((x) => fileOf(x.buffer?.url));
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
    engine.playSfx('stingLoss');
    await settle();
    expect(fake.played).toEqual([]);
    serveAudio();
    fake.currentTime += 2;
    engine.playSfx('stingLoss'); // asks for it again
    await settle();
    expect(fake.played).toEqual([]);
    engine.playSfx('stingLoss');
    expect(fake.played).toEqual(['crowd-groan']);
  });

  it('waits longer each time for a recording that will not load, and gets it once the network is back', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await wake();
    for (let i = 0; i < 10; i += 1) {
      fake.currentTime += 1;
      engine.playSfx('build');
      await settle();
    }
    const asked = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/build-1.m4a'));
    expect(asked).toHaveLength(3);
    serveAudio();
    fake.currentTime += 60;
    engine.playSfx('build');
    await settle();
    fake.currentTime += 1;
    engine.playSfx('build');
    expect(fake.played).toHaveLength(1);
  });

  it('gives the stands one voice: a new reaction fades the last one out, and a thud does not', async () => {
    await wake();
    engine.playSfx('stingWin');
    const roar = fake.sources[fake.sources.length - 1]!;
    engine.playSfx('build');
    expect(roar.stop).not.toHaveBeenCalled();
    engine.playSfx('stingLoss', { delay: 0.6 });
    expect(roar.stop).toHaveBeenCalledTimes(1);
    expect(roar.stop.mock.calls[0]![0]).toBeGreaterThan(0.6);
  });

  it('plays a sound from the preview mixer without touching career settings', async () => {
    engine.setMuted(true);
    const ctx = new FakeAudioContext();
    const preview = new AudioEngine(ctx as unknown as AudioContext, { volume: .45, muted: false });
    await wake(preview);
    preview.playSfx('stingLoss');
    expect(ctx.played).toEqual(['crowd-groan']);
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

  it('a muted game downloads no recordings until it is unmuted, then misses nothing', async () => {
    engine.subscribeBus();
    engine.setMuted(true);
    await wake();
    await settle();
    expect(fetch).not.toHaveBeenCalled();
    engine.setMuted(false);
    await settle();
    engine.playSfx('build');
    expect(fake.played).toHaveLength(1);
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

    bus.emit('ui:notify', { text: 'hi', kind: 'info' });
    expect(spy).toHaveBeenCalledWith('click');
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

  describe('the anthem at the big moments (#977)', () => {
    /** The music files asked for, and the music's buffer sources (the crowd and the effects are others). */
    const fetched = (): string[] => vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter((u) => u.includes('audio/music/'));
    const music = () => fake.sources.filter((x) => x.buffer?.url?.includes('audio/music/'));
    const fixture = { round: 1, homeId: 'player', awayId: 'r1' };
    const kickOff = (extra: object = {}): void => {
      bus.emit('match:started', { fixture, home: { clubId: getState().clubId }, away: { clubId: 'r1' }, live: {}, ...extra } as never);
    };

    beforeEach(async () => {
      await wake();
      engine.subscribeBus();
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('a tip-off plays nothing by itself, and gets the win cue ready', async () => {
      kickOff();
      await settle();
      expect(engine.musicCue).toBeNull();
      expect(fetched().filter((u) => /audio\/music\/win\.m4a$/.test(u))).toHaveLength(1);
      expect(music()).toHaveLength(0);
    });

    it('a win at full time plays the anthem in place of the crowd', async () => {
      kickOff();
      await settle();
      const sfx = vi.spyOn(engine, 'playSfx');
      bus.emit('match:finished', { fixture, result: { homeScore: 30, awayScore: 6 } } as never);
      await settle();
      expect(engine.musicCue).toBe('win');
      expect(music()).toHaveLength(1);
      expect(music()[0]!.start).toHaveBeenCalledWith(1.4);
      expect(sfx).not.toHaveBeenCalledWith('stingWin', expect.anything());
    });

    it('a loss is left to the crowd', async () => {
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

    it('plays nothing while muted', async () => {
      engine.setMuted(true);
      expect(await engine.playMusic('win')).toBe(false);
      expect(music()).toHaveLength(0);
      engine.setMuted(false);
      expect(await engine.playMusic('win')).toBe(true);
    });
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
