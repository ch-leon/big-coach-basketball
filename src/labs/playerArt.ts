// The game renders at 88 px. Developer comparisons never enter a save, replay or seed.
import { setPortraitRenderer } from '../art/portrait';
import { devSettingsBuildOn } from './flags';
import type { MatchArt } from '../scenes/MatchScene';

export interface PlayerArt extends MatchArt {
  controls?: HTMLElement;
}

export function requestedPlayerArt(search: string, lab: boolean): 44 | 88 | 'game' | undefined {
  if (!devSettingsBuildOn()) return lab ? undefined : 88;
  const value = new URLSearchParams(search).get('artTrial');
  if (value === '44' || value === '88') return Number(value) as 44 | 88;
  // The developer match lab keeps its original reference view for comparison suites.
  if (lab) return value === '' || value === 'game' ? 'game' : undefined;
  return value === 'game' ? undefined : 88;
}

export function loadPlayerArt(search: string, lab: boolean): Promise<PlayerArt | undefined> | undefined {
  const choice = requestedPlayerArt(search, lab);
  if (choice === undefined) return;
  return import('./art/trial/playerArtTrial')
    .then(({ artTrial, clubArt }) => lab ? artTrial(choice) : choice !== 'game' ? clubArt(choice) : undefined)
    .catch(() => {
      console.warn('Player art unavailable. Using the game figures.');
      return undefined;
    });
}

/** Only a developer comparison can request the earlier portraits. */
export function loadPortraitArt(search: string): Promise<void> | undefined {
  if (devSettingsBuildOn() && new URLSearchParams(search).get('portraitTrial') === 'game') return;
  return import('./art/chibi/portrait')
    .then(({ framedBust }) => setPortraitRenderer(framedBust))
    .catch(() => { console.warn('Player portraits unavailable. Using the original portraits.'); });
}
