// Stage 3b's News deck (#1024, docs/specs/club-loop-stage-3b-sponsors.md, News cards):
// the car yard, the food truck and the pizza shorts are signed as named sponsors in a
// club loop career, so they are never drawn there. Other eligible cards still draw, a
// card already waiting is answered as written, a payment already running finishes its
// weeks, and Card Week careers draw all three.
import { beforeEach, describe, expect, it } from 'vitest';
import { installImportedSave } from '../../src/core/save';
import { getState, setState, type ActiveModifier, type GameState, type PendingEvent } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { EVENT_CARDS, cardById } from '../../src/data/events';
import { SPONSORS } from '../../src/data/sponsors';
import { EVENTS } from '../../src/config';
import { absWeek, isEligible, resolveEvent, tickModifiers } from '../../src/systems/events';
import { clubLoopOn } from '../../src/systems/clubLoop';
import { leagueCareer, sampleLeagueDraw } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const SIGNED = ['billboardSponsor', 'shortsSponsor', 'foodTruck'];
const BOOKED = ['fanDay', 'councilClinics'];
/** The cards still offered in a club loop career. */
const OTHERS = EVENT_CARDS.filter(c => !SIGNED.includes(c.id) && !BOOKED.includes(c.id));

/**
 * A club loop career set up so every weekly card can turn up at week `now`: cash for
 * every card, a building for the storm to hit, and one player
 * unhappy enough to complain.
 */
async function career(seed: number): Promise<{ s: GameState; now: number }> {
  await leagueCareer(seed);
  const base = getState();
  const s: GameState = { ...base, money: 200_000, reputation: Math.max(base.reputation, 30),
    facilities: base.facilities.length ? base.facilities : [{ id: 'paddock', defId: 'trainingPaddock', level: 1, x: 5, y: 5 }],
    squad: base.squad.map((p, i) => i === 0 ? { ...p, morale: 20 } : p),
    eventDeck: { ...base.eventDeck, lastDrawn: 0, pending: [], cooldowns: {}, modifiers: [], flags: ['nightOut', 'baliIncident'] } };
  return { s, now: absWeek(s.season, s.week) };
}
const withPending = (s: GameState, cardId: string): GameState => ({ ...s, eventDeck: { ...s.eventDeck,
  pending: [{ id: `${cardId}-x`, cardId, season: s.season, week: s.week, expiresAt: absWeek(s.season, s.week) + EVENTS.ANSWER_WEEKS } as PendingEvent] } });
/** How often each card comes up over `n` draws on fixed dice. */
function tally(s: GameState, now: number, n: number, seed = 0): Map<string, number> {
  const counts = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const die = seed * 100_000 + i;
    const ev = sampleLeagueDraw(s, now, die);
    if (ev) counts.set(ev.cardId, (counts.get(ev.cardId) ?? 0) + 1);
  }
  return counts;
}

describe('the club loop deck after sponsors', () => {
  it('marks only the car yard, the pizza shorts and the food truck, each with the sponsor it became', () => {
    expect(EVENT_CARDS.filter(c => c.signedAsSponsor).map(c => [c.id, c.signedAsSponsor])).toEqual([
      ['billboardSponsor', 'dazzasUtes'], ['shortsSponsor', 'noLookPizza'], ['foodTruck', 'wanderingDimSim']]);
    for (const c of EVENT_CARDS) if (c.signedAsSponsor) expect(SPONSORS[c.signedAsSponsor]).toBeDefined();
    for (const id of ['merchDeal', 'sponsorJitters', 'baliHangover']) {
      expect(cardById(id)!.signedAsSponsor).toBeUndefined();
      expect(cardById(id)!.bookedAsOutreach).toBeUndefined();
    }
    // The definitions and ids stay.
    expect(SIGNED.map(id => cardById(id)!.title)).toEqual(['Car yard on the hill', 'Pizza on the shorts', 'A feed by the gate']);
    expect(EVENT_CARDS.length).toBe(27);
    expect(OTHERS.length).toBe(22);
  });

  it.each([41, 42, 43, 44, 45])('on seed %i still draws every ordinary eligible card except named sponsors and outreach', async (seed) => {
    const { s, now } = await career(seed);
    expect(clubLoopOn(s)).toBe(true);
    for (const c of EVENT_CARDS) {
      if (SIGNED.includes(c.id) || BOOKED.includes(c.id)) expect(isEligible(c, s, now)).toBe(false);
    }
    const drawn = tally(s, now, 4000, seed);
    for (const id of [...SIGNED, ...BOOKED]) expect(drawn.has(id)).toBe(false);
    const weekly = OTHERS.filter(c => !c.when?.offer);
    // A squad of ten doesn't always hold a man for every card (a veteran, say).
    const inReach = weekly.filter(c => isEligible(c, s, now));
    expect(inReach.length).toBeGreaterThanOrEqual(weekly.length - 1);
    expect(inReach.filter(c => !drawn.has(c.id)).map(c => c.id)).toEqual([]);
    expect(OTHERS.filter(c => c.when?.offer === 'followUp').every(c => !drawn.has(c.id))).toBe(true);
    for (const c of OTHERS.filter(o => o.when?.offer === 'rollover')) {
      expect(isEligible(c, s, now, { rollover: true })).toBe(true);
    }
    expect(weekly).toHaveLength(19);
  }, 120_000);
});

describe('a sponsor card already waiting', () => {
  it('a save with a waiting pizza shorts card loads in a club loop career, and both answers do what the card says', async () => {
    const { s, now } = await career(42);
    const waiting = withPending(s, 'shortsSponsor');
    const installed = installImportedSave(JSON.stringify(waiting), 2);
    if (!installed.ok) throw Error(installed.message);
    expect(clubLoopOn(installed.state)).toBe(true);
    expect(installed.state.eventDeck.pending.map(p => p.cardId)).toEqual(['shortsSponsor']);
    const worn = resolveEvent(installed.state, 'shortsSponsor-x', 0, now)!;
    expect(worn.money).toEqual([]);
    expect(worn.state.eventDeck.modifiers).toEqual([expect.objectContaining({
      cardId: 'shortsSponsor', label: 'Pizza win bonus', trigger: 'win', weeksLeft: 4, effects: [{ kind: 'money', amount: 2_000 }] })]);
    expect(worn.state.eventDeck.pending).toEqual([]);
    const plain = resolveEvent(installed.state, 'shortsSponsor-x', 1, now)!;
    expect(plain.money).toEqual([]);
    expect(plain.state.eventDeck.modifiers).toEqual([]);
    expect(plain.state.eventDeck.pending).toEqual([]);
    expect(plain.state.money).toBe(waiting.money);
    expect(plain.state.reputation).toBe(waiting.reputation + 2);
    setState(waiting);
  });

  it('a waiting car yard or food truck card is answered as written too', async () => {
    const { s, now } = await career(43);
    const yard = resolveEvent(withPending(s, 'billboardSponsor'), 'billboardSponsor-x', 0, now)!;
    expect(yard.money).toEqual([{ amount: 5_000, reason: 'event: Car yard on the hill' }]);
    const view = resolveEvent(withPending(s, 'billboardSponsor'), 'billboardSponsor-x', 1, now)!;
    expect(view.money).toEqual([]);
    expect(view.state.reputation).toBe(s.reputation + 3);
    const truck = resolveEvent(withPending(s, 'foodTruck'), 'foodTruck-x', 0, now)!;
    expect(truck.state.eventDeck.modifiers).toEqual([expect.objectContaining({
      cardId: 'foodTruck', label: 'Food truck rent', trigger: 'weekly', weeksLeft: 8, effects: [{ kind: 'money', amount: 250 }] })]);
  });

  it('a food truck payment already running in a club loop career finishes its weeks', async () => {
    const { s, now } = await career(44);
    const rent: ActiveModifier = { ...resolveEvent(withPending(s, 'foodTruck'), 'foodTruck-x', 0, now)!.state.eventDeck.modifiers[0]!, weeksLeft: 3 };
    let at: GameState = { ...s, eventDeck: { ...s.eventDeck, modifiers: [rent] } };
    const installed = installImportedSave(JSON.stringify(at), 2);
    if (!installed.ok) throw Error(installed.message);
    at = installed.state;
    expect(clubLoopOn(at)).toBe(true);
    let paid = 0;
    for (let week = 0; week < 5; week++) {
      const tick = tickModifiers(at, now + week);
      paid += tick.money.reduce((t, m) => t + m.amount, 0);
      at = tick.state;
    }
    expect(paid).toBe(750);
    expect(at.eventDeck.modifiers).toEqual([]);
    setState(s);
  });
});
