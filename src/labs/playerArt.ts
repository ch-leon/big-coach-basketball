// The club players' portraits and full figures come in their own chunk, so the title is not held up by them.
import { setPortraitRenderer } from '../art/portrait';

export function loadPortraitArt(): Promise<void> {
  return Promise.all([import('./art/chibi/portrait'), import('../art/clubHoopers')])
    .then(([{ framedBust }, { installClubHoopers }]) => {
      setPortraitRenderer(framedBust);
      installClubHoopers();
    })
    .catch(() => { console.warn('Player art unavailable. Using the original portraits.'); });
}
