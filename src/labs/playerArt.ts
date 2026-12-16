// A per-URL drawing choice, never part of a save, replay Flag or match seed.
import { setPortraitRenderer } from '../art/portrait';
import { devSettingsBuildOn } from './flags';
import type { MatchArt } from '../scenes/MatchScene';

export interface PlayerArt extends MatchArt {
  controls?: HTMLElement;
}

export function requestedPlayerArt(search: string, lab: boolean): 44 | 88 | 'game' | undefined {
  if (!devSettingsBuildOn()) return;
  const value = new URLSearchParams(search).get('artTrial');
  if (value === '44' || value === '88') return Number(value) as 44 | 88;
  return lab && (value === '' || value === 'game') ? 'game' : undefined;
}

/** Nothing in the normal boot waits on the optional renderer. */
export function loadPlayerArt(search: string, lab: boolean): Promise<PlayerArt | undefined> | undefined {
  const choice = requestedPlayerArt(search, lab);
  if (choice === undefined || import.meta.env.VITE_RELEASE === '1') return;
  return import('./art/trial/playerArtTrial')
    .then(({ artTrial, clubArt }) => lab ? artTrial(choice) : choice !== 'game' ? clubArt(choice) : undefined)
    .catch(() => {
      console.warn('Player art unavailable. Using the game figures.');
      return undefined;
    });
}

/** Independent of the match trial so the same squad can be compared on reload. */
export function loadPortraitArt(search: string): Promise<void> | undefined {
  if (import.meta.env.VITE_RELEASE === '1' || !devSettingsBuildOn()) return;
  if (new URLSearchParams(search).get('portraitTrial') !== 'chibi') return;
  return import('./art/chibi/portrait')
    .then(({ framedBust }) => setPortraitRenderer(framedBust))
    .catch(() => { console.warn('Portrait study unavailable. Using the game portraits.'); });
}
