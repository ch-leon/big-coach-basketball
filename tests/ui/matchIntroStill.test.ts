// tests/ui/matchIntroStill.test.ts — the still cards under reduced motion (docs/specs/match-intros.md): each up on
// its beat for a player, and held for as long as the phone check asks (#1801).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamSheet } from '../../src/sim/events';
import { HALF_INTRO_MS, INTRO_GUARD_MS, introMs, showHalfIntro, showMatchIntro } from '../../src/ui/matchIntro';
import type { IntroMan, IntroSide, IntroView } from '../../src/ui/matchIntroView';
import { beatsFor } from '../../src/ui/openers/beats';
import { stubDocument, type StubNode } from './stubDom';

vi.mock('../../src/match/view/specialCard', () => ({ sheetPortrait: () => null }));

const side = (name: string): IntroSide => ({ clubId: name, name, place: '1st', form: [], colors: ['#000000', '#ffffff'] });
const man = (key: string): IntroMan => ({ key, name: key, surname: key, position: 'Prop', rating: 70, trait: null }) as IntroMan;
const view = (over: Partial<IntroView> = {}): IntroView => ({ full: true, final: false, occasion: 'Round 1', home: side('Home Side'), away: side('Away Side'),
  keyMen: { home: man('h'), away: man('a') }, keys: ['One', 'Two', 'Three'], mick: 'Go well.', ...over }) as IntroView;
const sheet = { colors: ['#000000', '#ffffff'] } as unknown as TeamSheet;
const sheets = { home: sheet, away: sheet };

const page: { nrlOpenerAt?: number } = {};
const body = (): StubNode => document.body as unknown as StubNode;
const cardsUp = (): string[] => body().querySelectorAll('[data-intro-card]').filter((n) => !n.hidden).map((n) => n.attrs['data-intro-card']!);
const onDone = vi.fn();
const opts = { ground: () => true, onDone };

/** Every change of card and the end, as [ms since the cards went up, what], looking every millisecond. */
function watch(ms: number): [number, string][] {
  const seen: [number, string][] = [];
  let was = '';
  for (let t = 0; t <= ms; t++) {
    if (t) vi.advanceTimersByTime(1);
    const now = onDone.mock.calls.length ? 'over' : cardsUp().join('+');
    if (now !== was) seen.push([t, was = now]);
  }
  return seen;
}

/** `watch`'s changes, each on its beat (s). Timers count whole milliseconds, so within one. */
function onBeats(seen: [number, string][], want: [number, string][]): void {
  expect(seen.map(([, what]) => what)).toEqual(want.map(([, what]) => what));
  seen.forEach(([ms], i) => expect(Math.abs(ms - want[i]![0] * 1000), want[i]![1]).toBeLessThanOrEqual(1.001));
}

beforeEach(() => {
  vi.useFakeTimers();
  stubDocument();
  vi.stubGlobal('window', page);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  delete page.nrlOpenerAt;
  onDone.mockClear();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('still match intro cards', () => {
  it('come up on their beats, then the teams run out, when nothing holds them', () => {
    const b = beatsFor('full');
    showMatchIntro(view(), sheets, opts);
    onBeats(watch(20000), [[0, 'matchup'], [b.men, 'key-men'], [b.keys, 'keys'], [b.go, 'over']]);
    expect(onDone.mock.calls).toEqual([[false]]);
  });

  it('keep the final’s beats, the short intro’s and the second half’s too', () => {
    const f = beatsFor('full', { final: true });
    const final = showMatchIntro(view({ final: true }), sheets, opts);
    onBeats(watch(20000), [[0, 'matchup'], [f.men, 'key-men'], [f.keys, 'keys'], [f.go, 'over']]);
    final.close(); onDone.mockClear();
    const short = view({ full: false, keyMen: null });
    const s = showMatchIntro(short, sheets, opts);
    onBeats(watch(5000), [[0, 'matchup'], [introMs(short) / 1000, 'over']]);
    s.close(); onDone.mockClear();
    showHalfIntro({ home: 'Home', away: 'Away', score: { home: 4, away: 6 }, line: 'Hang on.' }, sheets, opts);
    onBeats(watch(5000), [[0, 'half'], [HALF_INTRO_MS / 1000, 'over']]);
  });

  it('stay on the card they are held at, go to the next one asked for, and run on from there when let go', () => {
    const b = beatsFor('full');
    page.nrlOpenerAt = 2.7;
    showMatchIntro(view(), sheets, opts);
    expect(watch(60000)).toEqual([[0, 'matchup']]);
    page.nrlOpenerAt = 6;
    vi.advanceTimersByTime(20);
    expect(watch(60000)).toEqual([[0, 'key-men']]);
    page.nrlOpenerAt = 11.5;
    vi.advanceTimersByTime(20);
    expect(watch(60000)).toEqual([[0, 'keys']]);
    delete page.nrlOpenerAt;
    const [, over] = watch(20000);
    expect(over![1]).toBe('over');
    expect(Math.abs(over![0] - (b.go - 11.5) * 1000)).toBeLessThanOrEqual(20);
  });

  it('a hold leaves the guard on Skip alone, and Skip and close still end them', () => {
    page.nrlOpenerAt = 6;
    const held = showMatchIntro(view(), sheets, opts);
    const skip = body().querySelector('[data-intro-skip]')!;
    vi.advanceTimersByTime(INTRO_GUARD_MS - 50);
    skip.click();
    expect(onDone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(50);
    skip.click();
    expect(onDone.mock.calls).toEqual([[true]]);
    held.close();
    showMatchIntro(view(), sheets, opts).close();
    vi.advanceTimersByTime(60000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
