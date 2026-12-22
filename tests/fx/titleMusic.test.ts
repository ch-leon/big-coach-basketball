import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  readSoundPrefs,
  writeSoundPrefs,
  titleVolume,
  musicAllowed,
  startTitleMusic,
  stopTitleMusic,
  TITLE_MUSIC_GAIN,
  TITLE_MUSIC_FADE,
  _resetTitleMusicForTest,
} from '../../src/fx/titleMusic';
import { SOUND_PREFS_KEY } from '../../src/core/storageKeys';

function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

describe('title music prefs (#977)', () => {
  it('round-trips mute and volume, and refuses junk', () => {
    const store = memoryStore();
    expect(readSoundPrefs(store)).toBeNull();
    writeSoundPrefs({ muted: true, volume: 0.3 }, store);
    expect(readSoundPrefs(store)).toEqual({ muted: true, volume: 0.3 });
    store.setItem(SOUND_PREFS_KEY, '{"muted":"no"}');
    expect(readSoundPrefs(store)).toBeNull();
    store.setItem(SOUND_PREFS_KEY, 'not json');
    expect(readSoundPrefs(store)).toBeNull();
  });

  it('stays off in a browser driven by automation', () => {
    expect(musicAllowed({ webdriver: true })).toBe(false);
    expect(musicAllowed({ webdriver: false })).toBe(true);
    expect(musicAllowed({})).toBe(true);
  });

  it('a muted player hears nothing; before any career it plays at the default level', () => {
    expect(titleVolume({ muted: true, volume: 1 })).toBe(0);
    expect(titleVolume({ muted: false, volume: 0.5 })).toBeCloseTo(0.5 * TITLE_MUSIC_GAIN);
    expect(titleVolume(null)).toBeCloseTo(0.8 * TITLE_MUSIC_GAIN);
  });
});

describe('startTitleMusic / stopTitleMusic', () => {
  class FakeAudio {
    static made: FakeAudio[] = [];
    static allow = false;
    loop = false;
    preload = '';
    volume = 1;
    paused = true;
    constructor(public src: string) {
      FakeAudio.made.push(this);
    }
    play = vi.fn(async () => {
      if (!FakeAudio.allow) throw new Error('NotAllowedError');
      this.paused = false;
    });
    pause = vi.fn(() => {
      this.paused = true;
    });
    removeAttribute = vi.fn();
    load = vi.fn();
  }
  let listeners: Map<string, () => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeAudio.made = [];
    FakeAudio.allow = false;
    listeners = new Map();
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('localStorage', memoryStore());
    vi.stubGlobal('window', {
      addEventListener: (t: string, fn: () => void) => listeners.set(t, fn),
      removeEventListener: (t: string) => listeners.delete(t),
    });
  });

  afterEach(() => {
    _resetTitleMusicForTest();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('loops the song; a refused autoplay waits for the first gesture', async () => {
    startTitleMusic();
    const el = FakeAudio.made[0]!;
    expect(el.src).toMatch(/audio\/music\/title\.m4a$/);
    expect(el.loop).toBe(true);
    await vi.runAllTicks();
    expect(el.paused).toBe(true);
    expect(listeners.has('touchend')).toBe(true);
    FakeAudio.allow = true;
    listeners.get('touchend')!();
    await Promise.resolve();
    await Promise.resolve();
    expect(el.paused).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it('starting twice makes one player; leaving the title fades it out and lets it go', async () => {
    FakeAudio.allow = true;
    startTitleMusic();
    startTitleMusic();
    expect(FakeAudio.made).toHaveLength(1);
    const el = FakeAudio.made[0]!;
    stopTitleMusic();
    vi.advanceTimersByTime(TITLE_MUSIC_FADE * 500);
    expect(el.volume).toBeGreaterThan(0);
    expect(el.pause).not.toHaveBeenCalled();
    vi.advanceTimersByTime(TITLE_MUSIC_FADE * 600);
    expect(el.volume).toBe(0);
    expect(el.pause).toHaveBeenCalled();
    startTitleMusic(); // a later title is a fresh player
    expect(FakeAudio.made).toHaveLength(2);
  });

  it('a player who muted the game gets no title song', () => {
    writeSoundPrefs({ muted: true, volume: 0.8 });
    startTitleMusic();
    expect(FakeAudio.made).toHaveLength(0);
    expect(listeners.size).toBe(0);
  });
});
