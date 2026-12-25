// src/match/hoops/allstar/lab.ts — `/#hooplab?star=dunk` and `/#hooplab?star=threes`: an All-Star
// contest on its own, with made-up men, for watching one without playing to week 16. `seed=`
// picks the night. Loaded by the lab's boot.
import Phaser from 'phaser';
import { installAudioUnlock, type AudioEngine } from '../../../fx/audio';
import { densityScaleConfig, trackDensity } from '../../../world/density';
import { labSides } from '../sheets';
import { SoundBooth } from '../sound/booth';
import { readMuted, writeMuted } from '../sound/mute';
import { SoundPlayer } from '../sound/player';
import { dressSides } from '../view/art/look';
import { AllStarScene, ALL_STAR_KEY, type StarSceneData } from './scene';
import type { StarEvent } from './words';
import { STAR_KITS } from './kits';

export const starEvent = (v: string | null): StarEvent | null => (v === 'dunk' || v === 'threes' ? v : null);

export function bootStarLab(event: StarEvent, seed: number): void {
  dressSides(STAR_KITS);
  const sound = new SoundPlayer(readMuted());
  installAudioUnlock(sound as unknown as Pick<AudioEngine, 'resume' | 'running' | 'onStalled'> as AudioEngine, window, document);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.hush(); });
  const booth = new SoundBooth(sound);
  const { home: crew, away: field } = labSides('red72', 'blue72');
  const men = field.players.slice(0, 4);
  const night = (at: number): StarSceneData => ({
    setup: { seed: at, field: men, ours: 0 },
    sheets: { field, crew },
    names: men.map((p, i) => ({ name: p.name, club: i ? 'Somebody else\'s' : 'Yours' })),
    picks: event === 'dunk' ? { event, dunks: [] } : { event, threes: null },
    booth,
    muted: () => sound.muted,
    toggleMute: () => { sound.setMuted(!sound.muted); writeMuted(sound.muted); },
    onPick: () => true,
    onResult: () => [],
    onLeave: () => { game.scene.stop(ALL_STAR_KEY); game.scene.start(ALL_STAR_KEY, night(at + 1)); },
  });
  const game = new Phaser.Game({ type: Phaser.AUTO, parent: 'game-root', backgroundColor: '#22283a', pixelArt: true, roundPixels: true, scale: densityScaleConfig(), scene: [] });
  trackDensity(game);
  game.scene.add(ALL_STAR_KEY, AllStarScene, true, night(seed));
  (window as unknown as { __hooplab?: unknown }).__hooplab = { game };
}
