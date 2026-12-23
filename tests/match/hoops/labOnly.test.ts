// tests/match/hoops/labOnly.test.ts — the fork's GitHub Pages site opens the match lab and
// never the inherited game (scripts/fork-lab-only.mjs): that site shares browser storage with
// nrl-sim's, whose careers the game would write over.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { labOnly } from '../../../scripts/fork-lab-only.mjs';

const page = labOnly(readFileSync('index.html', 'utf8'));

/** The built page opened at an address; `go` changes the hash under it, as a person can. */
function open(address: string): { at: () => string; go: (hash: string) => void } {
  const script = /<head><script>(.*?)<\/script>/.exec(page)![1]!;
  let url = new URL(address, 'https://ch-leon.github.io/big-coach-basketball/');
  let changed = (): void => { throw new Error('nothing listens for hashchange'); };
  const location = { get hash() { return url.hash; }, get search() { return url.search; }, get pathname() { return url.pathname; } };
  const history = { replaceState: (_s: unknown, _t: string, to: string) => { url = new URL(to, url); } };
  const listen = (type: string, fn: () => void): void => { if (type === 'hashchange') changed = fn; };
  new Function('location', 'history', 'addEventListener', script)(location, history, listen);
  return { at: () => url.pathname + url.search + url.hash, go: (hash) => { url = new URL(hash, url); changed(); } };
}
const LAB = '/big-coach-basketball/#hooplab';

describe('the lab-only page', () => {
  it('goes to the lab from anywhere else, and leaves a lab address as it is', () => {
    for (const at of ['', '#', '#lab', '#artlab', '#hooplabs', '#hooplab/x']) expect(open(at).at(), at).toBe(LAB);
    for (const at of ['#hooplab', '#hooplab?seed=7&home=red&away=blue&tick=260']) expect(open(at).at()).toBe(`/big-coach-basketball/${at}`);
  });

  it('drops the query, which can switch on Developer settings', () => {
    expect(open('?labs=1').at()).toBe(LAB);
    expect(open('?labs=1#hooplab?seed=7').at()).toBe(`${LAB}?seed=7`);
  });

  it('holds when the hash is changed while the game is still loading', () => {
    const tab = open('');
    tab.go('#lab');
    expect(tab.at()).toBe(LAB);
    tab.go('#hooplab?seed=8');
    expect(tab.at()).toBe(`${LAB}?seed=8`);
  });

  it('does so before any other script on the page, once, and will not pass a page it cannot change', () => {
    expect(page.indexOf('history.replaceState')).toBeLessThan(page.indexOf('type="module"'));
    expect(labOnly(page)).toBe(page);
    expect(() => labOnly('<p>no head</p>')).toThrow(/no <head>/);
  });
});
