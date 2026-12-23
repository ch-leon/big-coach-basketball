// src/match/hoops/sound/mute.ts — whether the lab's sound is off, kept on this device. Its
// own key, not the club game's sound settings: a career writes those over, and muting the
// lab should not mute the game. (src/core/storageKeys.ts takes it in Stage 2.)
export const MUTE_KEY = 'hoops-lab-muted';

const storage = (): Storage | undefined => {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined; // Storage blocked: the sound starts on each time.
  }
};

export function readMuted(store: Pick<Storage, 'getItem'> | undefined = storage()): boolean {
  try {
    return store?.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeMuted(muted: boolean, store: Pick<Storage, 'setItem'> | undefined = storage()): void {
  try {
    store?.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Not remembered, but it still works.
  }
}
