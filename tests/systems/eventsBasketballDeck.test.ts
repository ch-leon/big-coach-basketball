// tests/systems/eventsBasketballDeck.test.ts — the 52 basketball cards in a career (#98): what the weekly
// draw deals, that each choice does what it says, and what whole seasons of cards add up to.
import { beforeEach, describe, expect, it } from 'vitest';
import { getState, type GameState, type PendingEvent, type Player } from '../../src/core/state';
import { elapsedInterval } from '../../src/core/season';
import { setCareerNamespace } from '../../src/core/storage/local';
import { WEEKLY_CARDS, cardById, type EventCardDef, type EventEffect, type ImmediateEffect } from '../../src/data/events';
import { MINI_MISSIONS } from '../../src/data/miniMissions';
import { EVENTS } from '../../src/config';
import { chooseMiniMission } from '../../src/systems/miniMissions/offers';
import { bookDecision, eventsTick, resolveEvent } from '../../src/systems/events';
import { awardXp } from '../../src/systems/training';
import { makeRng } from '../../src/utils/rng';
import { leagueCareer } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const WEEKLY = new Set(WEEKLY_CARDS.map(c => c.id));
const WEEKS = 25;

/** A career's opening state with cash for every card, and a man for every kind of card. */
async function career(seed: number): Promise<GameState> {
  await leagueCareer(seed);
  const s = getState();
  return { ...s, money: 100_000, reputation: 50, squad: s.squad.map((p, i) => ({ ...p, morale: i === 0 ? 30 : 60,
    age: i === 1 ? 19 : i === 2 ? 33 : p.age })) };
}

/** `s` at week `week` of `season`, as the calendar has it. */
function atWeek(s: GameState, season: number, week: number): GameState {
  const competitions = s.competitions!;
  return { ...s, season, week, miniMissions: { ...s.miniMissions, season },
    competitions: { ...competitions, calendar: { ...competitions.calendar!, elapsedIntervals: (season - 1) * WEEKS + week - 1 } } };
}

const cash = (effects: readonly EventEffect[]): number => effects.reduce((t, e) =>
  t + (e.kind === 'money' ? e.amount : e.kind === 'modifier' && e.trigger !== 'loss' ? cash(e.effects) * e.weeks : 0), 0);

type Picker = (card: EventCardDef, rng: ReturnType<typeof makeRng>) => number;
const richest: Picker = card => card.choices.reduce((best, c, i) => cash(c.effects) > cash(card.choices[best]!.effects) ? i : best, 0);
const dearest: Picker = card => card.choices.reduce((best, c, i) => cash(c.effects) < cash(card.choices[best]!.effects) ? i : best, 0);

/** Tick `seasons` seasons of cards, answering each at once. Matches are not played, so a win bonus
 *  pays nothing here; `promised` counts it as if every game were won. */
function seasons(start: GameState, count: number, pick: Picker) {
  const rng = makeRng(5);
  const years: { cards: string[]; paid: number; promised: number }[] = [];
  let s: GameState = { ...start, eventDeck: { ...start.eventDeck, pending: [], modifiers: [], cooldowns: {}, lastDrawn: 0 } };
  for (let season = 1; season <= count; season++) {
    const year = { cards: [] as string[], paid: 0, promised: 0 };
    for (let week = 1; week <= WEEKS; week++) {
      const tick = eventsTick(atWeek(s, season, week));
      year.paid += tick.money.reduce((t, m) => t + m.amount, 0);
      s = bookDecision(tick).state;
      if (!tick.drawn) continue;
      const card = cardById(tick.drawn.cardId)!;
      year.cards.push(card.id);
      const choice = pick(card, rng);
      year.promised += cash(card.choices[choice]!.effects);
      const answer = resolveEvent(s, tick.drawn.id, choice, elapsedInterval(s))!;
      year.paid += answer.money.reduce((t, m) => t + m.amount, 0);
      s = bookDecision(answer).state;
    }
    years.push(year);
  }
  return years;
}

describe('the weekly draw', () => {
  it('deals the basketball deck, and an older card only with a mini mission', async () => {
    const start = await career(42);
    let dealt = 0;
    for (let rng = 0; rng < 60; rng++) for (const week of [1, 5, 9, 16, 24]) {
      const at = atWeek(start, 1, week);
      const { drawn, miniMissionDraw } = eventsTick({ ...at, eventDeck: { ...at.eventDeck, pending: [], lastDrawn: 0, rng } });
      if (!drawn) continue;
      dealt++;
      if (!WEEKLY.has(drawn.cardId)) {
        expect(Object.keys(MINI_MISSIONS)).toContain(drawn.cardId);
        expect(miniMissionDraw?.invitation?.terms.eventId).toBe(drawn.id);
      }
    }
    expect(dealt).toBeGreaterThan(60);
    expect(chooseMiniMission(start, 1, [])).toBeUndefined();
  });
});

describe('every choice does what it says', () => {
  const pending = (s: GameState, card: EventCardDef, who?: Player): PendingEvent => ({ id: 'x', cardId: card.id, season: s.season, week: s.week,
    expiresAt: elapsedInterval(s) + EVENTS.ANSWER_WEEKS, ...(who ? { subjectId: who.id, subjectName: who.name } : {}) });
  /** The effects that land when each chance comes up as `hit`. */
  const landed = (effects: readonly EventEffect[], hit: boolean): ImmediateEffect[] =>
    effects.flatMap(e => e.kind === 'modifier' ? [] : e.kind !== 'chance' ? [e] : hit ? e.hit : []);
  const total = (effects: readonly ImmediateEffect[], kind: 'money' | 'reputation' | 'boardPatience' | 'playerMorale'): number =>
    effects.reduce((t, e) => t + (e.kind === kind ? (e as { amount: number }).amount : 0), 0);

  it('moves the cash, supporters, morale, training, bans and patience on the button, and nothing else', async () => {
    const s = { ...atWeek(await career(42), 1, 5), boardPatience: 2 };
    const who = s.squad[3]!;
    for (const card of WEEKLY_CARDS) for (const [index, choice] of card.choices.entries()) {
      const chance = choice.effects.find(e => e.kind === 'chance');
      for (const hit of chance ? [true, false] : [false]) {
        let rng = 0;
        while (chance && (makeRng(rng).next() < chance.p) !== hit) rng++;
        const label = `${card.id}: ${choice.label}${chance ? hit ? ' (hit)' : ' (miss)' : ''}`;
        const before: GameState = { ...s, eventDeck: { ...s.eventDeck, rng, modifiers: [], pending: [pending(s, card, card.subject && who)] } };
        const after = resolveEvent(before, 'x', index, elapsedInterval(before))!;
        const effects = landed(choice.effects, hit);
        expect(after.failed, label).toBeUndefined();
        expect(after.money.reduce((t, m) => t + m.amount, 0), label).toBe(total(effects, 'money'));
        expect(after.state.reputation - s.reputation, label).toBe(total(effects, 'reputation'));
        expect(after.state.boardPatience - s.boardPatience, label).toBe(total(effects, 'boardPatience'));
        const xp = effects.flatMap(e => e.kind === 'trainingXp' ? [e] : [])[0];
        for (const [i, p] of after.state.squad.entries()) {
          const was = s.squad[i]!;
          const own = card.subject !== undefined && p.id === who.id;
          const squad = effects.reduce((t, e) => t + (e.kind === 'squadMorale' && !(own && e.exceptSubject) ? e.amount : 0), 0);
          expect(p.morale - was.morale, `${label}, ${p.name}`).toBe(squad + (own ? total(effects, 'playerMorale') : 0));
          expect(p.suspendedWeeks ?? 0, label).toBe(own && effects.some(e => e.kind === 'suspend') ? 1 : 0);
          const trained = !xp || p.junior || (xp.group === 'under21' && p.age > 21) ? was : awardXp(was, xp.amount, []);
          expect([p.xp, p.level], `${label}, ${p.name}`).toEqual([trained.xp, trained.level]);
          if (trained === was) expect(p.stats, label).toEqual(was.stats);
        }
        expect(after.state.eventDeck.modifiers.map(m => [m.label, m.trigger, m.weeksLeft, m.effects]), label)
          .toEqual(choice.effects.flatMap(e => e.kind === 'modifier' ? [[e.label, e.trigger, e.weeks, e.effects]] : []));
        expect(after.state.eventDeck.pending, label).toEqual([]);
        expect(after.news[0]!.text, label).not.toMatch(/[{}]/);
      }
    }
  });
});

describe('whole seasons of cards', () => {
  const SEEDS = [41, 42, 43, 44, 45, 46];

  const mean = (n: number[]): number => n.reduce((t, x) => t + x, 0) / n.length;

  it.each(SEEDS)('on seed %i never deals a card twice in a season, keeps the pace, and cannot run away with the money', async (seed) => {
    const start = await career(seed);
    const played = seasons(start, 8, (card, rng) => rng.int(0, card.choices.length - 1));
    for (const { cards } of played) expect(new Set(cards).size, cards.join(', ')).toBe(cards.length);
    const weeksPerCard = played.length * WEEKS / played.flatMap(y => y.cards).length;
    expect(weeksPerCard).toBeGreaterThan(3);
    expect(weeksPerCard).toBeLessThan(4.5);

    // Taking the cash every time, with every win bonus paid, and taking the bill every time.
    const earned = seasons(start, 8, richest).map(y => Math.max(y.paid, y.promised));
    const spent = seasons(start, 8, dearest).map(y => Math.min(y.paid, y.promised));
    expect(mean(earned)).toBeLessThan(8_000);
    expect(Math.max(...earned)).toBeLessThan(25_000);
    expect(mean(spent)).toBeGreaterThan(-13_000);
    expect(Math.min(...spent)).toBeGreaterThan(-35_000);
  }, 30_000);
});
