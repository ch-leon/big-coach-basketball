import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { preparePack } from '../../src/content';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { migrateState } from '../../src/core/save';
import type { CompetitionInstance } from '../../src/data/competition';
import { advanceOpenCup, drawOpenCup, isOpenCupInstance, openCupResult } from '../../src/systems/openCup';
import { chooseOpenCupEntry, createOpenCupOffer, previewOpenCupEntry } from '../../src/systems/openCupEntry';
import { eventOpportunities } from '../../src/systems/eventOpportunities';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { closeModal, dialogOpen, openScreen, closeScreen } from '../../src/ui/dom';
import { askBeforeAdvance, advanceUntilAsked } from '../../src/ui/decisions';
import { createHud } from '../../src/ui/hud';
import { openIndividualChallenge } from '../../src/ui/screens/individualChallenges';
import { openEvents } from '../../src/ui/eventOpportunities';
import { asCurrent } from '../helpers/clubLoop';
import { StubNode, stubDocument } from './stubDom';

function state(): GameState {
  return asCurrent(JSON.parse(readFileSync(new URL('../fixtures/saves/v34-challenges/v34-au-week-5.json', import.meta.url), 'utf8')));
}
const body = () => document.body as unknown as StubNode;
beforeEach(() => { stubDocument(); loadState(state()); });
afterEach(() => { closeModal(); closeScreen(); vi.unstubAllGlobals(); }); // #1377: Events is a screen now, not a dialog
it('Review opens only the current offer without entering or advancing', () => {
  const original = JSON.stringify(getState()); const proceed = vi.fn();
  askBeforeAdvance(1, proceed);
  expect(body().querySelector('[data-event-reminder]')!.words()).toContain('Closes this week');
  body().querySelector('[data-review-events]')!.click();
  expect(body().querySelector('[data-events-list]')!.words()).toContain("Big Mick's Break the Line");
  expect(body().querySelectorAll('[data-opportunity]').map(row => row.getAttribute('data-opportunity'))).toEqual(['showground']);
  expect(proceed).not.toHaveBeenCalled();
  expect(JSON.stringify(getState())).toBe(original);
});
it('intentional skip advances once and only acknowledges the rows shown for that run', () => {
  const proceed = vi.fn(); askBeforeAdvance(1, proceed);
  body().querySelector('[data-skip-events]')!.click();
  expect(proceed).toHaveBeenCalledOnce();
  expect([...proceed.mock.calls[0]![0]]).toEqual(['1:player:showground']);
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
  expect(body().querySelector('[data-opportunity="showground"]')!.words()).toContain('Closes this week');
  setState({week:6});
  expect(body().querySelector('[data-opportunity="showground"]')).toBeNull();
  expect(body().querySelector('[data-opportunity="open-cup"]')!.words()).toContain('Closes this week');
  loadState(state());
  expect(dialogOpen()).toBe(false);
});
it('carries the acknowledged keys into a multi-week run without repeating the reminder', async () => {
  const run = vi.fn(async () => ({weeksPlayed: 4, stop: {kind:'target' as const, text:'Done'}}));
  advanceUntilAsked({kind:'weeks',weeks:4}, run);
  body().querySelector('[data-skip-events]')!.click();
  expect(run).toHaveBeenCalledOnce();
  expect([...(run.mock.calls[0] as unknown as [unknown, Set<string>])[1]]).toEqual(['1:player:showground']);
  await Promise.resolve();
  expect(dialogOpen()).toBe(false);
});

it('returns focus to the actual contest opener even when a hidden home Events button exists', () => {
  const play = document.createElement('button');
  const events = document.createElement('button');
  events.setAttribute('data-open-events', ''); events.hidden = true;
  document.body.append(play, events);
  Object.defineProperty(document, 'activeElement', {value:play, configurable:true});
  const playFocus = vi.spyOn(play, 'focus'); const eventsFocus = vi.spyOn(events, 'focus');
  openIndividualChallenge('showground'); closeModal();
  expect(playFocus).toHaveBeenCalledOnce();
  expect(eventsFocus).not.toHaveBeenCalled();
});

it('shows current entry names on the club home and hides them on a nav screen', () => {
  const hud = createHud({onEvents:()=>{}});
  const events = body().querySelector('[data-home-events]')!;
  expect(events.words()).not.toContain('Invitational');
  expect(events.words()).toContain('Big Mick');
  const next = state(); next.week = 6;
  setState(next);
  expect(events.words()).toContain('Open Cup');
  expect(events.words()).not.toContain('Big Mick');
  expect(events.words()).not.toContain('Skills Camp');
  openScreen(document.createElement('div'), undefined, 'fixtures');
  expect(events.hidden).toBe(true);
  expect(body().querySelector('.nrl-hub-chips')!.hidden).toBe(true);
  closeScreen(); expect(events.hidden).toBe(false);
  const competitions = getState().competitions!;
  setState({competitions:{...competitions, leagueCareer:{...competitions.leagueCareer!, phase:'initial-choice'}}});
  expect(body().querySelector('.nrl-hub-chips')!.hidden).toBe(true);
  hud.destroy();
});

// Legacy cup snapshots have no entry receipt; migration deliberately leaves instanceId null.
function migratedCup(status: 'scheduled' | 'active' | 'completed'): GameState {
  const fixture = (name: string): GameState => JSON.parse(readFileSync(new URL(
    `../fixtures/saves/league-career/v32-${name}.json`, import.meta.url), 'utf8'));
  const source = fixture(status === 'scheduled' ? 'au-week-7' : 'au-week-19');
  const definition = fixture('dev-open-cup').competitions!.instances.find(isOpenCupInstance)!.definition;
  let cup = drawOpenCup({ definition, season: source.season, seed: 2, currentSlot: 1,
    clubIds: source.league.clubs.slice(0, 4).map(club => club.id) }).instance;
  const finishRound = (instance: CompetitionInstance): CompetitionInstance => advanceOpenCup({ ...instance,
    fixtures: instance.fixtures.map(fixture => fixture.status === 'scheduled'
      ? { ...fixture, status: 'completed' as const,
        result: openCupResult(instance, fixture.id, { homeScore: 18, awayScore: 6 }) }
      : fixture),
  }).instance;
  if (status !== 'scheduled') cup = finishRound(cup);
  if (status === 'completed') cup = finishRound(cup);
  expect(cup.status).toBe(status);
  source.competitions!.instances.push(cup);
  const migrated = migrateState(source);
  if (!migrated.ok) throw Error(migrated.message);
  expect(migrated.state.competitions!.openCupEntry!.current).toMatchObject({
    resolution: 'legacy-cup', choice: 'unanswered', instanceId: null,
  });
  return migrated.state;
}

it.each(['scheduled', 'active', 'completed'] as const)(
  'keeps a migrated %s Cup in Home/Events only while it is ongoing', status => {
    loadState(migratedCup(status));
    const before = JSON.stringify(getState());
    const hud = createHud({ onEvents: () => openEvents() });
    try {
      const home = body().querySelector('[data-home-events]')!;
      const homeVisible = !home.hidden && home.words().includes('Open Cup');
      openEvents();
      const row = body().querySelector('[data-opportunity="open-cup"]');
      expect({ home: homeVisible, events: !!row }).toEqual({
        home: status !== 'completed', events: status !== 'completed',
      });
      if (status === 'completed') expect(row).toBeNull();
      else {
        expect(row!.words()).toContain('Entered');
        row!.querySelector('[data-open-opportunity="open-cup"]')!.click();
        expect(body().querySelector('[data-open-cup-bracket]')).not.toBeNull();
        expect(body().querySelector('[data-open-cup-action="enter"]')).toBeNull();
      }
      expect(JSON.stringify(getState())).toBe(before);
    } finally { hud.destroy(); }
  });

it('ignores a prior-season active Cup when this season’s migrated Cup is declined', async () => {
  await preparePack('au');
  const source = JSON.parse(readFileSync(new URL(
    '../fixtures/saves/league-career/v32-au-next-season-choice.json', import.meta.url), 'utf8'));
  const migrated = migrateState(source);
  if (!migrated.ok) throw Error(migrated.message);
  const preview = previewLeagueEntry(migrated.state, migrated.state.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw Error(preview.message);
  const accepted = acceptLeagueEntry(migrated.state, preview.preview);
  if (!accepted.ok) throw Error(accepted.message);
  const next = accepted.state;
  const prior = migratedCup('active').competitions!.instances.find(isOpenCupInstance)!;
  expect(prior.season).toBe(next.season - 1);
  const declined = drawOpenCup({ definition: prior.definition, season: next.season,
    clubIds: [], seed: 2, currentSlot: 1 }).instance;
  // Put the older active cup first: a lookup without a season guard would use it.
  next.competitions!.instances.unshift(prior, declined);
  delete next.competitions!.openCupEntry;
  const saved = migrateState(createOpenCupOffer(next));
  if (!saved.ok) throw Error(saved.message);
  expect(saved.state.competitions!.openCupEntry!.current).toMatchObject({
    resolution: 'legacy-cup', choice: 'unanswered', instanceId: null,
  });
  loadState(saved.state);
  const hud = createHud({ onEvents: () => openEvents() });
  try {
    expect(body().querySelector('[data-home-events]')!.hidden).toBe(true);
    openEvents();
    expect(body().querySelector('[data-opportunity="open-cup"]')).toBeNull();
  } finally { hud.destroy(); }
});

it('still opens ordinary Cup registration only in Week 6 and keeps a confirmed entry visible', () => {
  for (const week of [5, 6, 7]) {
    const source = JSON.parse(readFileSync(new URL(
      `../fixtures/saves/${week === 5 ? 'v34-challenges/v34-au-week-5' : `league-career/v32-au-week-${week}`}.json`, import.meta.url), 'utf8'));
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
    const hud = createHud({ onEvents: () => openEvents() });
    try {
      expect(body().querySelector('[data-home-events]')!.words()).toContain('Open Cup');
      openEvents();
      expect(body().querySelector('[data-opportunity="open-cup"]')!.words()).toContain('Entered');
    } finally { hud.destroy(); closeModal(); }
  }
});
