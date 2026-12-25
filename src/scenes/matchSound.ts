// src/scenes/matchSound.ts — the one sound player for everything watched on the court.
import { getState } from '../core/state';
import { installAudioUnlock, type AudioEngine } from '../fx/audio';
import { SoundPlayer } from '../match/hoops/sound/player';

/** One player for every club match: browsers allow only so many audio contexts. */
let sound: SoundPlayer | null = null;
export function matchSound(): SoundPlayer {
  if (!sound) {
    const made = (sound = new SoundPlayer(getState().settings.muted));
    installAudioUnlock(made as unknown as Pick<AudioEngine, 'resume' | 'running' | 'onStalled'> as AudioEngine, window, document);
    document.addEventListener('visibilitychange', () => { if (document.hidden) made.hush(); });
  }
  sound.setMuted(getState().settings.muted);
  void sound.resume();
  return sound;
}

/** Stop whatever is sounding, if anything ever has. */
export const hushMatch = (): void => void sound?.hush();
