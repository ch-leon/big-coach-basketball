// Player portraits come in their own chunk, so the title is not held up by them.
import { setPortraitRenderer } from '../art/portrait';

export function loadPortraitArt(): Promise<void> {
  return import('./art/chibi/portrait')
    .then(({ framedBust }) => setPortraitRenderer(framedBust))
    .catch(() => { console.warn('Player portraits unavailable. Using the original portraits.'); });
}
