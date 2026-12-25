// tests/match/hoops/screenText.test.ts — what a phone shows round the match: both sides' names
// whole on the scoreboard, one call at a time on a dunk, the lab's panel on the screen in one
// piece beside the court, the reel playing when it opens, and Result only meaning it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AU_PACK } from '../../../src/content/au';
import { Watch } from '../../../src/match/hoops/highlights/watch';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { HoopLabPanel, sidePanelHeight } from '../../../src/match/hoops/lab/panel';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { hoopsLayout } from '../../../src/match/hoops/view/layout';
import { dunkLine, popupFor } from '../../../src/match/hoops/view/popups';
import { nameRoom } from '../../../src/match/hoops/view/scoreboard';
import { boardNames } from '../../../src/match/hoops/words/teamNames';
import { FullTimeCard } from '../../../src/match/hoops/view/summary';
import { CLUBS } from '../../../src/match/hoops/words/clubs';
import { StubNode, stubDocument } from '../../ui/stubDom';

const PHONES = [{ w: 390, h: 844 }, { w: 844, h: 390 }] as const;
const lab = (query: string): HoopLabController => new HoopLabController(parseHoopLabHash(`#hooplab?${query}`));

/** Arial Bold's widths, thousandths of the size: what a phone's sans-serif is, or near it. */
const BOLD: Readonly<Record<string, number>> = {
  ' ': 278, A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 556, K: 722, L: 611, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  a: 556, b: 611, c: 556, d: 611, e: 556, f: 333, g: 611, h: 611, i: 278, j: 278, k: 556, l: 278, m: 889, n: 611, o: 611, p: 611, q: 611, r: 389, s: 556, t: 333, u: 611, v: 556, w: 778, x: 556, y: 556, z: 500,
};
const widthOf = (s: string, px: number): number => [...s].reduce((a, c) => a + (BOLD[c] ?? 1000), 0) * (px / 1000);

describe('the names on the scoreboard', () => {
  it('shows every club\'s whole on a phone either way up, its second string\'s too', () => {
    for (const vp of PHONES) {
      const { w, px } = nameRoom(hoopsLayout(vp));
      for (const c of CLUBS) for (const name of [c.nickname, `${c.nickname} B`]) {
        expect(boardNames({ home: name, away: 'Reds' }).home).toBe(name);
        expect(widthOf(name, px), `${name} at ${vp.w}`).toBeLessThan(w);
      }
    }
    expect(new Set(CLUBS.map((c) => c.nickname)).size).toBe(CLUBS.length);
  });

  it('cuts a career club to its nickname, no two in the league the same', () => {
    const short = AU_PACK.clubs.map((c) => boardNames({ home: c.name, away: 'Reds' }).home);
    expect(short).toContain('Road Trains');
    expect(new Set(short).size).toBe(short.length);
    for (const vp of PHONES) {
      const { w, px } = nameRoom(hoopsLayout(vp));
      for (const name of short) expect(widthOf(name, px), `${name} at ${vp.w}`).toBeLessThan(w);
    }
  });

  it('tells two of the same nickname apart, and keeps a name that is short already', () => {
    expect(boardNames({ home: 'Redcliffe Reapers', away: 'Bendigo Reapers' })).toEqual({ home: 'Redcliffe', away: 'Bendigo' });
    expect(boardNames({ home: 'Hoop Dreams', away: 'Woolloomooloo Echidnas FC' })).toEqual({ home: 'Hoop Dreams', away: 'Echidnas FC' });
    expect(boardNames({ home: 'The Mighty Echidnas', away: 'The Other Echidnas' })).toEqual({ home: 'The Mighty Echidnas', away: 'The Other Echidnas' });
  });
});

describe('a dunk he was fouled on', () => {
  const { players } = lab('seed=3').runner.cur;
  const make: HoopsEvent = { tick: 9, kind: 'make', side: 'home', player: 4, man: 4, zone: 'rim', points: 2, fouled: true, dunk: true, text: '' };

  it('says AND ONE! under the dunk\'s word and not in a pop-up over it', () => {
    expect(popupFor(make, players, true)).toBeNull();
    expect(dunkLine(31, 'Stoden', true)).toBe('AND ONE! #31 Stoden');
    expect(dunkLine(31, 'Stoden', false)).toBe('#31 Stoden');
    // Any other basket still has its own.
    expect(popupFor({ ...make, dunk: false }, players)?.text).toMatch(/^AND ONE! #/);
  });
});

describe('the dunk reel', () => {
  it('plays when it opens, and stops on a tick that was asked for', () => {
    expect(lab('seed=3&reel=all').runner.playing).toBe(true);
    expect(lab('seed=3&reel=oop').runner.playing).toBe(true);
    const at = lab('seed=3&reel=all&tick=60');
    expect([at.runner.playing, at.tick]).toEqual([false, 60]);
    expect(lab('seed=3').runner.playing).toBe(false);
  });
});

describe('Result only', () => {
  it('is still the choice after play is pressed at full time', () => {
    const w = new Watch();
    const c = lab('seed=7');
    w.open(c);
    w.choose('result');
    c.toggle();
    w.frame();
    expect([w.mode, c.runner.playing]).toEqual(['result', false]);
    const next = lab('seed=8');
    w.open(next);
    expect([w.mode, next.runner.finished]).toEqual(['result', true]);
  });
});

describe('on the page', () => {
  beforeEach(() => stubDocument());
  afterEach(() => vi.unstubAllGlobals());
  const page = (): StubNode => document.body as unknown as StubNode;

  it('Result only brings back a full-time card that was closed', () => {
    const card = new FullTimeCard(() => {});
    const w = new Watch(undefined, () => card.reopen());
    const c = lab('seed=7');
    const frame = (): boolean => {
      card.sync(c.runner.cur, c.runner.history);
      return page().querySelector('.hs-card')!.hidden;
    };
    w.open(c);
    w.choose('result');
    expect(frame()).toBe(false);
    page().querySelectorAll('button').find((b) => b.textContent === 'Close')!.click();
    expect(frame()).toBe(true);
    w.choose('result');
    expect(frame()).toBe(false);
  });

  it('beside the court on a phone, everything that plays the match is over the home bar without a scroll', () => {
    new HoopLabPanel(lab('seed=3'), { restart: () => {}, notify: () => {}, sound: { muted: false, toggle: () => {}, hush: () => {} }, watch: new Watch() });
    const rows = page().querySelectorAll('.hl-row').length;
    expect(rows).toBe(6);
    // The feed, how to watch, the play buttons, speeds and calls, and the scrub. The sides, the seed and the codes are a scroll below.
    expect(sidePanelHeight(rows - 3)).toBeLessThanOrEqual(390 - 21);
    // Pictures alone there, so each says what it is.
    for (const word of ['New', 'Flag']) expect(page().querySelector(`[aria-label="${word}"]`)).not.toBeNull();
  });
});
