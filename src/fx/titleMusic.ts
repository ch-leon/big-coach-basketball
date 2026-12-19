// src/fx/titleMusic.ts — the anthem on the title screen (#977).
//
// The title comes up before any career is loaded, and before initAudio() builds the
// AudioEngine, so it has its own small player. The song is the whole 2:48 vocal
// "Big Coach", looped. It is streamed through an <audio> element rather than decoded
// into the engine: decoded, it would hold about 60 MB of samples on a phone.
//
// Browsers only start sound after a gesture. If the first play() is refused, the
// next tap, click or key on the page starts it (iOS needs play() inside that handler).
// Mute and volume belong to a career, so the title uses the last ones the engine saw
// on this device (soundPrefs): a player who muted the game is not greeted by a band.

import { SOUND_PREFS_KEY } from '../core/storageKeys';

/** The title song's level under the master volume: below the full-time stings, as a bed. */
export const TITLE_MUSIC_GAIN = 0.55;
/** Seconds the song fades over when the title is left. */
export const TITLE_MUSIC_FADE = 1.2;
const GESTURES = ['pointerdown', 'touchend', 'click', 'keydown'] as const;

export interface SoundPrefs {
  muted: boolean;
  volume: number;
}

/** The last mute and volume the game used on this device, or null before any career. */
export function readSoundPrefs(store: Pick<Storage, 'getItem'> | undefined = safeStorage()): SoundPrefs | null {
  try {
    const raw = store?.getItem(SOUND_PREFS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SoundPrefs>;
    if (typeof p.muted !== 'boolean' || typeof p.volume !== 'number' || !Number.isFinite(p.volume)) return null;
    return { muted: p.muted, volume: Math.min(1, Math.max(0, p.volume)) };
  } catch {
    return null;
  }
}

/** Remember the engine's mute and volume for the next title screen. */
export function writeSoundPrefs(prefs: SoundPrefs, store: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try {
    store?.setItem(SOUND_PREFS_KEY, JSON.stringify({ muted: prefs.muted, volume: prefs.volume }));
  } catch {
    // Storage blocked (private mode): the title plays at the default level.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Music stays off in a browser driven by automation (navigator.webdriver): Linux WebKit on CI plays
 * media through GStreamer with no audio device, and an <audio> playing there froze the page for the
 * e2e runs (#977). The game's own checks cover the music logic with fakes.
 */
export function musicAllowed(nav: { webdriver?: boolean } | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  return nav?.webdriver !== true;
}

/** The element's volume for these prefs: nothing when muted, the default level before any career. */
export function titleVolume(prefs: SoundPrefs | null): number {
  if (!prefs) return 0.8 * TITLE_MUSIC_GAIN;
  return prefs.muted ? 0 : prefs.volume * TITLE_MUSIC_GAIN;
}

let player: { el: HTMLAudioElement; disarm: () => void; fade?: ReturnType<typeof setInterval> | undefined } | null = null;

/** Start the title song (idempotent). Safe where there is no DOM or no audio. */
export function startTitleMusic(): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined' || !musicAllowed()) return;
  const volume = titleVolume(readSoundPrefs());
  if (volume === 0) return;
  if (player) {
    // Back on the title before the fade finished (a failed load): bring it back up.
    if (player.fade) clearInterval(player.fade);
    player.fade = undefined;
    player.el.volume = volume;
    void player.el.play().catch(() => {});
    return;
  }
  let el: HTMLAudioElement;
  try {
    el = new Audio(`${import.meta.env.BASE_URL}audio/music/title.m4a`);
  } catch {
    return;
  }
  el.loop = true;
  el.preload = 'auto';
  el.volume = volume;
  const onGesture = (): void => {
    if (!player || player.el !== el || player.fade) return;
    void el.play().then(disarm, () => {});
  };
  const disarm = (): void => {
    for (const g of GESTURES) window.removeEventListener(g, onGesture, true);
  };
  for (const g of GESTURES) window.addEventListener(g, onGesture, true);
  player = { el, disarm };
  // Allowed straight away where the browser lets this site autoplay; otherwise the first gesture.
  void el.play().then(disarm, () => {});
}

/** Fade the title song out and let it go. */
export function stopTitleMusic(): void {
  const p = player;
  if (!p || p.fade) return;
  p.disarm();
  const steps = 12;
  const from = p.el.volume;
  let n = 0;
  p.fade = setInterval(() => {
    n += 1;
    p.el.volume = Math.max(0, from * (1 - n / steps));
    if (n < steps) return;
    clearInterval(p.fade);
    // iOS ignores element volume, so the song stops here rather than fading.
    p.el.pause();
    p.el.removeAttribute('src');
    p.el.load();
    if (player === p) player = null;
  }, (TITLE_MUSIC_FADE * 1000) / steps);
}

/** Test helper: drop the player without fading. */
export function _resetTitleMusicForTest(): void {
  player?.disarm();
  if (player?.fade) clearInterval(player.fade);
  player = null;
}
