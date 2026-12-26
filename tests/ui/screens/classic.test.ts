// The Concrete Classic on screen: the row and reminder, picking four and a style, the report, and History.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getState, setState } from '../../../src/core/state';
import { setCareerNamespace } from '../../../src/core/storage/local';
import type { ClassicRun } from '../../../src/data/classic';
import { eventOpportunities } from '../../../src/systems/eventOpportunities';
import { classicStory, DAY_LINES, STYLE_LINES } from '../../../src/ui/classicStory';
import { askBeforeAdvance } from '../../../src/ui/decisions';
import { closeModal, closeScreen, dialogOpen } from '../../../src/ui/dom';
import { openEvents } from '../../../src/ui/eventOpportunities';
import { fitWord } from '../../../src/ui/screens/classic';
import { openHistoryScreen } from '../../../src/ui/screens/history';
import { playWeek, weekTwo } from '../../helpers/classic';
import { installCupTestHooks } from '../../helpers/openCupCareer';
import { StubNode, stubDocument } from '../stubDom';

installCupTestHooks();
beforeEach(async () => { setCareerNamespace(null); stubDocument(); vi.stubGlobal('HTMLElement', StubNode); await weekTwo(); });
afterEach(() => { closeModal(); closeScreen(); });
const body = () => document.body as unknown as StubNode;
const at = (q: string): StubNode => { const n = body().querySelector(q); if (!n) throw Error(`no ${q}`); return n; };
const openCard = (): void => { openEvents(); at('[data-open-opportunity="classic"]').click(); };
const choices = (): StubNode[] => body().querySelectorAll('[data-player-choice]');

it('is offered in Week 2 and named by the closing reminder, which can be skipped', () => {
  expect(eventOpportunities(getState()).map(e => [e.id, e.status])).toEqual([['classic', 'available']]);
  const proceed = vi.fn();
  askBeforeAdvance(1, proceed);
  expect(at('[data-event-reminder]').words()).toContain('Concrete Classic');
  at('[data-skip-events]').click();
  expect(proceed).toHaveBeenCalledOnce();
  expect(getState().classics).toBeUndefined();
});

it('takes four and a style, then shows three scores that can be read again until the season ends', () => {
  openCard();
  expect(at('[data-classic-enter]').disabled).toBe(true);
  const ids = choices().slice(0, 5).map(c => c.getAttribute('data-player-choice')!);
  for (const id of ids.slice(0, 4)) at(`[data-player-choice="${id}"]`).click();
  expect(at('[data-classic-enter]').disabled).toBe(true);
  expect(at('[data-seg="fast"]').textContent).toMatch(/^Fast · (Good|Fair|Poor)$/);
  at('[data-seg="fast"]').click();
  expect(at('[data-classic-enter]').disabled).toBe(false);
  // A fifth man is refused, and the sub can be swapped.
  const focus = vi.spyOn(StubNode.prototype, 'focus');
  at(`[data-player-choice="${ids[4]}"]`).click();
  expect(at('[data-classic-status]').textContent).toContain('four already');
  expect(focus.mock.contexts).toEqual([at(`[data-player-choice="${ids[4]}"]`)]);
  focus.mockRestore();
  at(`[data-player-choice="${ids[3]}"]`).click();
  at(`[data-player-choice="${ids[4]}"]`).click();
  expect(at('[data-classic-place="3"]').words()).toContain(getState().squad.find(p => p.id === ids[4])!.name);
  at('[data-classic-enter]').click();
  const run = getState().classics![0] as ClassicRun;
  expect(run.men.map(m => m.id)).toEqual([ids[0], ids[1], ids[2], ids[4]]);
  expect(run.style).toBe('fast');
  const shown = at('[data-classic-report]').words();
  for (const g of run.games) expect(shown).toContain(`${g.us}–${g.them}`);
  for (const line of classicStory(run)) expect(shown).toContain(line);
  expect(eventOpportunities(getState())).toEqual([]);
  closeModal();
  playWeek();
  openEvents();
  expect(at('[data-classic-played]').words()).toContain('Concrete Classic');
  at('[data-open-opportunity="classic"]').click();
  expect(at('[data-classic-report]').words()).toBe(shown);
});

it('staying home closes the card and the offer', () => {
  openCard();
  at('[data-classic-home]').click();
  expect(getState().classics).toEqual([{ season: 1, choice: 'home' }]);
  expect(dialogOpen()).toBe(false);
  expect(eventOpportunities(getState())).toEqual([]);
});

const run = (won: number, over: Partial<ClassicRun> = {}): ClassicRun => ({
  season: 1, choice: 'entered', style: 'inside', place: [8, 7, 5, 1][won]!,
  men: ['Tran', 'Marsh', 'Vane', 'Okoro'].map((name, i) => ({ id: `m${i}`, name, xp: 40, hurt: 0 })),
  games: [0, 1, 2].map(i => ({ rivalId: `r${i}`, rivalName: `Club ${i}`, us: i < won ? 21 : 15, them: i < won ? 12 + i : 21 })), ...over,
});

it('a title goes in History, and only a title', () => {
  setState({ classics: [run(2)] });
  openHistoryScreen();
  body().querySelector('[data-seg="trophies"]')!.click();
  expect(body().querySelector('[data-classic-title]')).toBeNull();
  closeScreen();
  setState({ classics: [run(3)] });
  openHistoryScreen();
  body().querySelector('[data-seg="trophies"]')?.click();
  expect(at('[data-classic-title="1"]').words()).toContain('Tran, Marsh, Vane, Okoro');
});

it('the story fits the day, fills every blank and uses every line', () => {
  for (const won of [0, 1, 2, 3] as const) {
    const seen = new Set<string>();
    for (let season = 1; season < 200; season++) {
      const story = classicStory(run(won, { season }));
      expect(story.join(' ')).not.toMatch(/[{}]|undefined/);
      story.forEach(line => seen.add(line));
    }
    expect(seen.size).toBe(DAY_LINES[won].length + STYLE_LINES.inside.length * 3);
  }
  expect([3, 0, -3].map(fitWord)).toEqual(['Good', 'Fair', 'Poor']);
});
