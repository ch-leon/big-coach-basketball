// An offer in its last week joins the closing-events reminder before a run of weeks
// (#996, docs/specs/club-loop-stage-3a.md: A warning before it lapses), and asks once. PLAY WEEK
// does not stop for it (#100).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getState, loadState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { closeModal, dialogOpen } from '../../src/ui/dom';
import { askBeforeAdvance } from '../../src/ui/decisions';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));
afterEach(() => { closeModal(); });

const body = () => document.body as unknown as StubNode;

/** Week 9 of a League career with the Roundabout in its last week, and nothing else closing. */
async function lastWeek(): Promise<GameState> {
  await leagueCareer(42);
  while (getState().week < 9) playSlot();
  const s = JSON.parse(JSON.stringify(getState())) as GameState;
  const now = s.competitions!.calendar!.elapsedIntervals;
  s.clubLoop.missions = { ...s.clubLoop.missions, out: null,
    offers: [{ missionId: 'roundabout', offeredAt: now - 2, lapsesAfter: now, why: 'random' }] };
  return s;
}

it('a run that would let the offer lapse shows the reminder once, and PLAY WEEK goes straight on', async () => {
  const s = await lastWeek();
  stubDocument();
  loadState(s);
  const week = vi.fn();
  askBeforeAdvance(1, week);
  expect(week).toHaveBeenCalledOnce();
  expect(dialogOpen()).toBe(false);
  const proceed = vi.fn();
  askBeforeAdvance(1, proceed, new Set(), true);
  const reminder = body().querySelector('[data-event-reminder]')!;
  expect(reminder.words()).toContain('Open the New Roundabout');
  expect(reminder.words()).toContain('Offer lapses this week');
  expect(proceed).not.toHaveBeenCalled();
  body().querySelector('[data-skip-events]')!.click();
  expect(proceed).toHaveBeenCalledOnce();
  const acknowledged = proceed.mock.calls[0]![0] as ReadonlySet<string>;
  expect([...acknowledged]).toContain(`${s.season}:${s.clubId}:mission:roundabout:${s.competitions!.calendar!.elapsedIntervals - 2}`);
  expect(dialogOpen()).toBe(false);
  // The same advance asked again with that answer goes straight ahead.
  askBeforeAdvance(1, proceed, acknowledged, true);
  expect(body().querySelector('[data-event-reminder]')).toBeNull();
  expect(proceed).toHaveBeenCalledTimes(2);
});

it('an offer with weeks left is not named for a one-week advance', async () => {
  const s = await lastWeek();
  s.clubLoop.missions.offers = [{ ...s.clubLoop.missions.offers[0]!, lapsesAfter: s.competitions!.calendar!.elapsedIntervals + 1 }];
  stubDocument();
  loadState(s);
  const proceed = vi.fn();
  askBeforeAdvance(1, proceed, new Set(), true);
  expect(body().querySelector('[data-event-reminder]')?.words() ?? '').not.toContain('Open the New Roundabout');
});
