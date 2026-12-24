import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { migrateState } from '../../src/core/save';
import { chooseOpenCupEntry, previewOpenCupEntry } from '../../src/systems/openCupEntry';
import { eventOpportunities } from '../../src/systems/eventOpportunities';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { closeModal, dialogOpen, closeScreen } from '../../src/ui/dom';
import { askBeforeAdvance, advanceUntilAsked } from '../../src/ui/decisions';
import { createHud } from '../../src/ui/hud';
import { openEvents } from '../../src/ui/eventOpportunities';
import { seasonDotLabel } from '../../src/ui/seasonStatus';
import { asCurrent } from '../helpers/clubLoop';
import { StubNode, stubDocument } from './stubDom';

function state(): GameState {
  return asCurrent(JSON.parse(readFileSync(new URL('../fixtures/saves/league-career/week-4.json', import.meta.url), 'utf8')));
}
const body = () => document.body as unknown as StubNode;
beforeEach(() => { stubDocument(); loadState(state()); });
afterEach(() => { closeModal(); closeScreen(); vi.unstubAllGlobals(); }); // #1377: Events is a screen now, not a dialog
it('Review opens only the current offer without entering or advancing', () => {
  const original = JSON.stringify(getState()); const proceed = vi.fn();
  askBeforeAdvance(1, proceed);
  expect(body().querySelector('[data-event-reminder]')!.words()).toContain('Closes this week');
  body().querySelector('[data-review-events]')!.click();
  expect(body().querySelector('[data-events-list]')!.words()).toContain("Skills Camp");
  expect(body().querySelectorAll('[data-opportunity]').map(row => row.getAttribute('data-opportunity'))).toEqual(['skills-camp']);
  expect(proceed).not.toHaveBeenCalled();
  expect(JSON.stringify(getState())).toBe(original);
});
it('intentional skip advances once and only acknowledges the rows shown for that run', () => {
  const proceed = vi.fn(); askBeforeAdvance(1, proceed);
  body().querySelector('[data-skip-events]')!.click();
  expect(proceed).toHaveBeenCalledOnce();
  expect([...proceed.mock.calls[0]![0]]).toEqual(['1:player:skills-camp']);
  expect(dialogOpen()).toBe(false);
  askBeforeAdvance(1, proceed);
  expect(body().querySelector('[data-event-reminder]')).not.toBeNull();
});
it('rejects callbacks after a week change or career installation', () => {
  const proceed = vi.fn(); askBeforeAdvance(1, proceed);
  const old = body().querySelector('[data-skip-events]')!;
  setState({week:6}); old.click(); expect(proceed).not.toHaveBeenCalled();
  loadState(state()); askBeforeAdvance(1, proceed);
  const review = body().querySelector('[data-review-events]')!;
  loadState(state()); review.click();
  expect(body().querySelector('[data-events-list]')).toBeNull();
});
it('refreshes the list on state changes and closes when the career is replaced', () => {
  openEvents();
  expect(body().querySelector('[data-opportunity="skills-camp"]')!.words()).toContain('Closes this week');
  setState({week:6});
  expect(body().querySelector('[data-opportunity="skills-camp"]')).toBeNull();
  expect(body().querySelector('[data-opportunity="open-cup"]')!.words()).toContain('Closes this week');
  loadState(state());
  expect(dialogOpen()).toBe(false);
});
it('carries the acknowledged keys into a multi-week run without repeating the reminder', async () => {
  const run = vi.fn(async () => ({weeksPlayed: 4, stop: {kind:'target' as const, text:'Done'}}));
  advanceUntilAsked({kind:'weeks',weeks:4}, run);
  body().querySelector('[data-skip-events]')!.click();
  expect(run).toHaveBeenCalledOnce();
  expect([...(run.mock.calls[0] as unknown as [unknown, Set<string>])[1]]).toEqual(['1:player:skills-camp']);
  await Promise.resolve();
  expect(dialogOpen()).toBe(false);
});

it('the grounds show no Events card; SEASON\'s dot names the entries open (#1378)', () => {
  const hud = createHud();
  expect(body().querySelector('[data-home-events]')).toBeNull();
  expect(body().querySelector('.nrl-hub-chips')).toBeNull();
  expect(seasonDotLabel(getState())).toContain('1 event open');
  const next = state(); next.week = 6;
  setState(next);
  expect(eventOpportunities(getState()).map(e => e.id)).toContain('open-cup');
  expect(seasonDotLabel(getState())).toContain('event');
  hud.destroy();
});

it('still opens ordinary Cup registration only in Week 6 and keeps a confirmed entry visible', () => {
  for (const week of [5, 6, 7]) {
    const source = JSON.parse(readFileSync(new URL(
      `../fixtures/saves/league-career/week-${week}.json`, import.meta.url), 'utf8'));
    const migrated = migrateState(source);
    if (!migrated.ok) throw Error(migrated.message);
    const preview = previewOpenCupEntry(migrated.state);
    if (!preview.ok) throw Error(preview.message);
    expect(preview.preview.canChoose).toBe(week === 6);
    if (week !== 6) {
      expect(eventOpportunities(migrated.state).some(event => event.id === 'open-cup')).toBe(false);
      continue;
    }
    expect(eventOpportunities(migrated.state)).toContainEqual(expect.objectContaining({ id: 'open-cup', status: 'available' }));
    const entered = chooseOpenCupEntry(migrated.state, { ...preview.preview, choice: 'enter' });
    if (!entered.ok) throw Error(entered.message);
    loadState(entered.state);
    const hud = createHud();
    try {
      expect(seasonDotLabel(getState())).toContain('event');
      openEvents();
      expect(body().querySelector('[data-opportunity="open-cup"]')!.words()).toContain('Entered');
    } finally { hud.destroy(); closeModal(); }
  }
});
