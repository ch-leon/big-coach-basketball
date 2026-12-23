// scripts/fork-lab-only.mjs — makes a built index.html open the basketball match lab and
// nothing else, for the fork's GitHub Pages site (.github/workflows/fork-pages.yml).
//
//   node scripts/fork-lab-only.mjs dist/index.html
//
// That site shares its web address, and so its browser storage, with nrl-sim's. The inherited
// game would read and write the careers saved there, so any address but the lab's becomes the
// lab's before the game's own code runs, and again if the hash is changed while that loads.
// The query goes too: `?labs=1` would switch on nrl-sim's Developer settings. Comes out when
// the fork has its own save keys (Stage 2).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LAB_ONLY = "<script>(function(){"
  + "function lab(){var h=/^#hooplab(\\?|$)/.test(location.hash)?location.hash:'#hooplab';"
  + "if(location.search||h!==location.hash)history.replaceState(null,'',location.pathname+h)}"
  + "lab();addEventListener('hashchange',lab)})()</script>";

/** The page with the redirect as the first thing in its head, ahead of every other script. */
export function labOnly(html) {
  if (html.includes(LAB_ONLY)) return html;
  const out = html.replace('<head>', (head) => head + LAB_ONLY);
  if (out === html) throw new Error('fork-lab-only: no <head> to put the redirect in');
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: node scripts/fork-lab-only.mjs <index.html>');
  writeFileSync(file, labOnly(readFileSync(file, 'utf8')));
  console.log(`${file}: opens the match lab only`);
}
