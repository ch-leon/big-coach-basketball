import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { loadState, type GameState } from '../../src/core/state';
import { LATEST_DECK_VERSION } from '../../src/data/rogueliteDeck';
import { cardOfferView, cardWeekTick, passCard, takeCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { ownLeague, ownsFixture } from '../../src/systems/sponsorFixture';
import { openCardPick } from '../../src/ui/cardWeek';
import { closeModal } from '../../src/ui/dom';
import { openWeekSummary, weekSnapshot, weekSummary } from '../../src/ui/weekSummary';
import { allowed, weeklyRoguelite } from '../helpers/weeklyRoguelite';
import { StubNode, stubDocument } from './stubDom';

beforeEach(() => { stubDocument(); });
afterEach(() => { closeModal(); bus.clear(); vi.unstubAllGlobals(); });

// Use the real queue, including its three-pick limit and fifth-match Decree.
function earn(state: GameState): GameState {
  const next = structuredClone(state);
  const match = ownLeague(next)!.fixtures.filter(f => ownsFixture(next, f) && f.status === 'scheduled' && f.slot != null)
    .sort((a, b) => a.slot! - b.slot!)[0]!;
  match.status = 'completed';
  match.result = { homeScore: 8, awayScore: 2, decider: 'score', winnerId: match.homeId };
  return { ...cardWeekTick({ ...next, week: match.slot! }), week: match.slot! + 1 };
}

function take(state: GameState, grant: number) {
  const face = cardOfferView(state, grant).cards.find(c => !c.takeRefusal && !c.targets?.length);
  if (!face) throw Error('Expected a card that needs no target');
  return allowed(takeCard(state, face.index, grant));
}

function summary(before: GameState, after: GameState) {
  return weekSummary(weekSnapshot(before), weekSnapshot(after));
}

it('keeps Later and a half-used pick actionable, then removes the summary button after both keeps or a pass', async () => {
  const start = await weeklyRoguelite(LATEST_DECK_VERSION);
  const first = earn(start);
  expect(summary(start, first).newCardPicks).toBe(1);
  const half = take(first, 1);
  loadState(half);
  openWeekSummary(summary(start, half), { onAdvance() {}, onPick: () => { openCardPick(); } });
  const body = document.body as unknown as StubNode;
  body.querySelector('.nrl-summary-pick')!.querySelector('.nrl-btn-outline')!.click();
  expect(body.querySelector('[data-card-pick]')!.getAttribute('data-card-grant')).toBe('1');
  closeModal();
  for (const done of [take(half, 1), allowed(passCard(half))]) {
    loadState(done);
    openWeekSummary(summary(start, done), { onAdvance() {}, onPick: () => { openCardPick(); } });
    expect(body.querySelector('.nrl-summary-pick')).toBeNull();
    closeModal();
  }
});

it('counts only unspent grants in the interval, even with expiry, an older pick and a settled Decree', async () => {
  const start = await weeklyRoguelite(LATEST_DECK_VERSION);
  const first = earn(start);
  const second = earn(first);
  const spent = allowed(passCard(second, 2));
  expect(spent.cardWeek!.offers.map(o => o.grant)).toEqual([1]);
  expect(summary(first, spent).newCardPicks).toBeUndefined();
  const fourth = earn(earn(second));
  expect(summary(start, fourth).newCardPicks).toBe(3);
  const fifth = earn(fourth);
  expect(fifth.cardWeek!.offers.find(offer => offer.grant === 5)?.kind).toBe('decree');
  expect(summary(fourth, fifth).newCardPicks).toBe(1);
  const adopted = take(fifth, 5);
  expect(adopted.cardWeek!.decree).toBeTruthy();
  expect(summary(fourth, adopted).newCardPicks).toBeUndefined();
  expect(summary(start, adopted).newCardPicks).toBe(2);
});

it('does not let an old summary open a matching grant after reloading or switching clubs', async () => {
  const start = await weeklyRoguelite(LATEST_DECK_VERSION);
  const first = earn(start);
  const onPick = vi.fn();
  loadState(first);
  openWeekSummary(summary(start, first), { onAdvance() {}, onPick });
  const pick = (document.body as unknown as StubNode).querySelector('.nrl-summary-pick')!.querySelector('.nrl-btn-outline')!;
  loadState(structuredClone(first));
  pick.click();
  loadState(await prepareLeagueCareer({ seed: 20, clubName: 'Ordinary', cardWeek: true }));
  pick.click();
  expect(onPick).not.toHaveBeenCalled();
});

it('leaves the ordinary Card Week grant count unchanged', async () => {
  const regular = await prepareLeagueCareer({ clubName: 'Regular', seed: 574, cardWeek: true });
  const earned = earn(regular);
  const done = allowed(passCard(earned, earned.cardWeek!.grants));
  expect(summary(regular, done).newCardPicks).toBe(1);
  expect(weekSnapshot(done)).not.toHaveProperty('rogueliteOffers');
});
