// Stage 2's News deck (#988, docs/specs/club-loop-stage-2.md, News cards): the fan day
// and the junior clinics are booked as outreach days in a club loop career, so they are
// never drawn there. The other cards draw as before, a card already waiting is answered
// as written, and Card Week careers draw both.
import { beforeEach, describe, expect, it } from 'vitest';
import { installImportedSave } from '../../src/core/save';
import { getState, newCardWeek, setState, type GameState, type PendingEvent } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { EVENT_CARDS, cardById } from '../../src/data/events';
import { EVENTS } from '../../src/config';
import { absWeek, drawEvent, isEligible, resolveEvent } from '../../src/systems/events';
import { clubLoopOn } from '../../src/systems/clubLoop';
import { makeRng } from '../../src/utils/rng';
import { leagueCareer, sampleLeagueDraw } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const BOOKED = ['fanDay', 'councilClinics'];
/** A club loop career with cash for every card, ready to draw at week `now`. */
async function career(seed: number): Promise<{ s: GameState; now: number }> {
  await leagueCareer(seed);
  const s: GameState = { ...getState(), money: 200_000, eventDeck: { ...getState().eventDeck, lastDrawn: 0, pending: [], cooldowns: {} } };
  return { s, now: absWeek(s.season, s.week) };
}
const withPending = (s: GameState, cardId: string): GameState => ({ ...s, eventDeck: { ...s.eventDeck,
  pending: [{ id: `${cardId}-x`, cardId, season: s.season, week: s.week, expiresAt: absWeek(s.season, s.week) + EVENTS.ANSWER_WEEKS } as PendingEvent] } });

describe('the club loop deck', () => {
  it('marks only the fan day and the junior clinics, as Sausage Sizzle Open Day and Under-9s Chaos Hour', () => {
    expect(EVENT_CARDS.filter(c => c.bookedAsOutreach).map(c => [c.id, c.bookedAsOutreach])).toEqual([['fanDay', 'sausageSizzle'], ['councilClinics', 'chaosHour']]);
    expect(cardById('charityGala')!.bookedAsOutreach).toBeUndefined();
    expect(cardById('tvFeature')!.bookedAsOutreach).toBeUndefined();
    expect(EVENT_CARDS.length).toBe(27);
  });

  it.each([41, 42, 43])('on seed %i never draws them, and every other card is as eligible as outside the loop', async (seed) => {
    {
      const { s, now } = await career(seed);
      expect(clubLoopOn(s)).toBe(true);
      const card = { ...s, cardWeek: newCardWeek(seed) };
      for (const c of EVENT_CARDS) {
        // Stage 3b's three sponsor offers left the same way (#1024, eventsSponsors.test.ts).
        if (BOOKED.includes(c.id) || c.signedAsSponsor) expect(isEligible(c, s, now)).toBe(false);
        else expect(isEligible(c, s, now)).toBe(isEligible(c, card, now));
      }
      const drawn = new Set<string>();
      for (let i = 0; i < 1500; i++) { const ev = sampleLeagueDraw(s, now, seed * 10_000 + i); if (ev) drawn.add(ev.cardId); }
      for (const id of BOOKED) expect(drawn.has(id)).toBe(false);
      expect(drawn.size).toBeGreaterThan(5);
    }
  }, 30_000);

  it('a Card Week career still draws both, exactly as before', async () => {
    const { s, now } = await career(42);
    const card = { ...s, cardWeek: newCardWeek(42) };
    expect(clubLoopOn(card)).toBe(false);
    // Unmarked, the same cards are drawn on the same dice.
    const unmarked = (c: typeof EVENT_CARDS[number]) => { const { bookedAsOutreach: _b, ...rest } = c; return rest; };
    for (const c of EVENT_CARDS) expect(isEligible(c, card, now)).toBe(isEligible(unmarked(c), card, now));
    expect(isEligible(cardById('fanDay')!, card, now)).toBe(true);
    expect(isEligible(cardById('councilClinics')!, card, now)).toBe(true);
    const drawn = new Set<string>();
    for (let i = 0; i < 3000; i++) { const ev = drawEvent(card, now, makeRng(i)); if (ev) drawn.add(ev.cardId); }
    for (const id of BOOKED) expect(drawn.has(id)).toBe(true);
  }, 30_000);
});

describe('a card already waiting', () => {
  it('a save with a waiting fan day loads in a club loop career, and both answers do what the card says', async () => {
    const { s, now } = await career(42);
    const waiting = withPending(s, 'fanDay');
    const installed = installImportedSave(JSON.stringify(waiting), 2);
    if (!installed.ok) throw Error(installed.message);
    expect(installed.state.eventDeck.pending.map(p => p.cardId)).toEqual(['fanDay']);
    const fired = resolveEvent(installed.state, 'fanDay-x', 0, now)!;
    expect(fired.money).toEqual([{ amount: -5_000, reason: 'event: Put the snags on' }]);
    expect(fired.state.reputation).toBe(waiting.reputation + 4);
    expect(fired.state.eventDeck.pending).toEqual([]);
    const skipped = resolveEvent(installed.state, 'fanDay-x', 1, now)!;
    expect(skipped.money).toEqual([]);
    expect(skipped.state.reputation).toBe(waiting.reputation + 1);
    expect(skipped.state.eventDeck.pending).toEqual([]);
    setState(waiting);
  });

  it('a waiting junior clinics card is answered as written too', async () => {
    const { s, now } = await career(43);
    const waiting = withPending(s, 'councilClinics');
    const fired = resolveEvent(waiting, 'councilClinics-x', 0, now)!;
    expect(fired.money).toEqual([{ amount: 3_000, reason: 'event: Juniors on the paddock' }]);
    expect(fired.state.reputation).toBe(waiting.reputation + 1);
    expect(fired.state.eventDeck.pending).toEqual([]);
  });
});
