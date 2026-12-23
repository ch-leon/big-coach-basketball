// tests/match/hoops/labOnly.test.ts — the fork's GitHub Pages site opens the match lab and
// never the inherited game (scripts/fork-lab-only.mjs): that site shares browser storage with
// nrl-sim's, whose careers the game would write over.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { labOnly } from '../../../scripts/fork-lab-only.mjs';

const page = labOnly(readFileSync('index.html', 'utf8'));

/** The hash the page is left with when it is opened at `hash`. */
function openedAt(hash: string): string {
  const script = /<head><script>(.*?)<\/script>/.exec(page)![1]!;
  const location = { hash };
  const history = { replaceState: (_s: unknown, _t: string, url: string) => { location.hash = url; } };
  new Function('location', 'history', script)(location, history);
  return location.hash;
}

describe('the lab-only page', () => {
  it('goes to the lab from anywhere else, and leaves a lab address as it is', () => {
    for (const hash of ['', '#', '#lab', '#artlab', '#hooplabs', '#hooplab/x']) expect(openedAt(hash), hash).toBe('#hooplab');
    for (const hash of ['#hooplab', '#hooplab?seed=7&home=red&away=blue&tick=260']) expect(openedAt(hash)).toBe(hash);
  });

  it('does so before any other script on the page, once, and will not pass a page it cannot change', () => {
    expect(page.indexOf('history.replaceState')).toBeLessThan(page.indexOf('type="module"'));
    expect(labOnly(page)).toBe(page);
    expect(() => labOnly('<p>no head</p>')).toThrow(/no <head>/);
  });
});
