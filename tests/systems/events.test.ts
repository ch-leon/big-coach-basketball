import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
// tests/systems/events.test.ts — random events deck (GitHub #75).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  absWeek, applyEffects, applySeasonEvents, chooseEvent, describeEffects, drawEvent, eventsTick, fillText, isEligible,
  plantPending, registerEventsSystem, resolveDueRollovers, resolveEvent, rivalStars, subjectCandidates, tickModifiers, weekResult,
} from '../../src/systems/events';
import { EVENT_CARDS, cardById, closedGatesFlag, type EventCardDef, type EventEffect } from '../../src/data/events';
import { initLeague, registerFixturesSystem, PLAYER_ID } from '../../src/systems/fixtures';
import { createNewGame as startCareer, getState, loadState, setState, type GameState, type PendingEvent, type Player } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { advanceWeek, clearSeasonHooks, clearTickHooks, clearHeldWeek, registerTickHook, weekHeld, withFastForward } from '../../src/core/time';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX } from '../../src/core/storageKeys';
import { competitions, progress, profile, clubIds, entrySnapshots } from '../data/leagueCareerFixtures';
import { leagueEntryReceiptId } from '../../src/data/leagueCareer';
import { competitionLadder } from '../../src/systems/competitionCalendar';
import { freshCapAccount } from '../../src/systems/cap';
import { isolateMiniatureLeagueProgression } from '../helpers/miniatureLeague';
import { makeRng } from '../../src/utils/rng';
import { EVENTS, WEEKS_PER_SEASON } from '../../src/config';
import { marketWage, overallRating } from '../../src/data/player';
import { signingFee } from '../../src/systems/freeagency';
import { traitLevel, withTrait } from '../../src/data/traits';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { registerFinanceSystem } from '../../src/systems/economy';
import { elapsedInterval } from '../../src/core/season';
import { CAMP_RULES, type CampRecord } from '../../src/data/playerAssignments';

beforeEach(() => {
  bus.clear();
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
});

const fresh = (seed = 7): GameState => {
  createNewGame('Test FC', seed);
  initLeague(getState());
  return getState();
};

const card = (id: string): EventCardDef => cardById(id)!;

/** A state holding one pending card. */
const withPending = (s: GameState, ev: Partial<PendingEvent> & { cardId: string }): GameState => ({
  ...s,
  eventDeck: {
    ...s.eventDeck,
    pending: [...s.eventDeck.pending, { id: `${ev.cardId}-x`, season: s.season, week: s.week, expiresAt: absWeek(s.season, s.week) + EVENTS.ANSWER_WEEKS, ...ev }],
  },
});

describe('the deck', () => {
  it('has about 15 cards with unique ids, 1–3 choices and a valid default', () => {
    expect(EVENT_CARDS.length).toBeGreaterThanOrEqual(14);
    expect(new Set(EVENT_CARDS.map((c) => c.id)).size).toBe(EVENT_CARDS.length);
    for (const c of EVENT_CARDS) {
      expect(c.choices.length).toBeGreaterThanOrEqual(1);
      expect(c.choices.length).toBeLessThanOrEqual(3);
      expect(c.choices[c.defaultChoice]).toBeDefined();
      expect(c.weight).toBeGreaterThan(0);
      expect(c.cooldown).toBeGreaterThan(0);
      // {player} only appears on cards that pick a subject.
      const usesPlayer = [c.text, ...c.choices.map((ch) => ch.outcome)].some((t) => t.includes('{player}'));
      if (usesPlayer) expect(c.subject).toBeDefined();
    }
  });

  it('every dollar figure a card quotes is money one of its choices moves (N12.7)', () => {
    const quoted = (t: string): number[] =>
      [...t.matchAll(/\$(\d[\d,]*)(k?)/g)].map((m) => Number(m[1]!.replace(/,/g, '')) * (m[2] ? 1000 : 1));
    const moved = (effects: readonly EventEffect[]): number[] => effects.flatMap((e) => {
      if (e.kind === 'money') return [Math.abs(e.amount)];
      if (e.kind === 'modifier' || e.kind === 'chance') return moved(e.kind === 'modifier' ? e.effects : e.hit);
      return [];
    });
    for (const c of EVENT_CARDS) {
      const amounts = new Set(c.choices.flatMap((ch) => moved(ch.effects)));
      const words = [c.text, ...c.choices.flatMap((ch) => [ch.label, ch.outcome])];
      for (const n of words.flatMap(quoted)) expect([c.id, amounts.has(n)]).toEqual([c.id, true]);
    }
  });
});

describe('text', () => {
  it('fills placeholders and summarises effects', () => {
    expect(fillText('{player} at {club}', { subjectName: 'Jo Bloggs', clubName: 'Crushers' })).toBe('Jo Bloggs at Crushers');
    expect(describeEffects([{ kind: 'money', amount: -5000 }, { kind: 'squadMorale', amount: 6 }])).toBe('−$5,000 · squad morale +6');
    expect(describeEffects([{ kind: 'modifier', label: 'x', trigger: 'win', weeks: 4, effects: [{ kind: 'money', amount: 3000 }] }]))
      .toBe('+$3,000 a win over 4 fixture weeks');
    expect(describeEffects([{ kind: 'modifier', label: 'x', trigger: 'win', weeks: 1, effects: [{ kind: 'reputation', amount: 4 }] }]))
      .toBe('+120 supporters if you win next match');
    expect(describeEffects([])).toBe('no effect');
  });
});

describe('eligibility', () => {
  it('respects cooldowns and never offers a card that is already pending', () => {
    const s = fresh();
    const c = card('billboardSponsor');
    expect(isEligible(c, s, 1)).toBe(true);
    const cooled = { ...s, eventDeck: { ...s.eventDeck, cooldowns: { billboardSponsor: 10 } } };
    expect(isEligible(c, cooled, 9)).toBe(false);
    expect(isEligible(c, cooled, 10)).toBe(true);
    expect(isEligible(c, withPending(s, { cardId: 'billboardSponsor' }), 1)).toBe(false);
  });

  it('checks week, reputation, money and facility conditions', () => {
    const s = fresh();
    expect(isEligible(card('preseasonCamp'), { ...s, week: 2 }, 2)).toBe(true);
    expect(isEligible(card('preseasonCamp'), { ...s, week: 5 }, 5)).toBe(false);
    expect(isEligible(card('preseasonCamp'), { ...s, week: 2, money: 500 }, 2)).toBe(true);
    expect(isEligible(card('merchDeal'), { ...s, reputation: 29 }, 1)).toBe(false);
    expect(isEligible(card('merchDeal'), { ...s, reputation: 30 }, 1)).toBe(true);
    expect(isEligible(card('stormDamage'), { ...s, facilities: [] }, 1)).toBe(false);
  });

  it('nextMatch: needs a fixture next round, at home when asked', () => {
    const s = fresh();
    const next = s.league.fixtures.find((f) => f.round === s.week + 1 && (f.homeId === PLAYER_ID || f.awayId === PLAYER_ID))!;
    expect(isEligible(card('tvFeature'), s, 1)).toBe(true);
    expect(isEligible(card('foodTruck'), s, 1)).toBe(next.homeId === PLAYER_ID);
    const noFixtures = { ...s, league: { ...s.league, fixtures: [] } };
    expect(isEligible(card('tvFeature'), noFixtures, 1)).toBe(false);
  });

  it('subject rules pick the right player, and skip when nobody fits', () => {
    const s = fresh();
    const star = subjectCandidates(s, 'star')[0]!;
    expect(Math.max(...s.squad.filter((p) => p.injuredWeeks <= 0).map(overallRating))).toBe(overallRating(star));
    const happy = { ...s, squad: s.squad.map((p) => ({ ...p, morale: 80 })) };
    expect(subjectCandidates(happy, 'unhappy')).toEqual([]);
    expect(isEligible(card('unhappyTalk'), happy, 1)).toBe(false);
    const sad = { ...happy, squad: happy.squad.map((p, i) => (i === 3 ? { ...p, morale: 20 } : p)) };
    expect(subjectCandidates(sad, 'unhappy').map((p) => p.id)).toEqual([sad.squad[3]!.id]);
    const injured = { ...sad, squad: sad.squad.map((p, i) => (i === 3 ? { ...p, injuredWeeks: 2 } : p)) };
    expect(subjectCandidates(injured, 'unhappy')).toEqual([]);
  });
});

describe('drawEvent', () => {
  it('is deterministic per seed', () => {
    const s = fresh();
    const draws = (seed: number) => Array.from({ length: 40 }, (_, i) => drawEvent(s, 10, makeRng(seed + i))?.cardId ?? null);
    expect(draws(1)).toEqual(draws(1));
    expect(draws(1)).not.toEqual(draws(1000));
  });

  it('holds off within the gap and while MAX_PENDING cards wait', () => {
    const s = fresh();
    const recent = { ...s, eventDeck: { ...s.eventDeck, lastDrawn: 9 } };
    for (let i = 0; i < 30; i++) expect(drawEvent(recent, 10, makeRng(i))).toBeNull();
    let full = s;
    for (let i = 0; i < EVENTS.MAX_PENDING; i++) full = withPending(full, { cardId: EVENT_CARDS[i]!.id, id: `p${i}` });
    for (let i = 0; i < 30; i++) expect(drawEvent(full, 10, makeRng(i))).toBeNull();
  });

  it('stamps the subject and the answer deadline', () => {
    const s = fresh();
    for (let i = 0; i < 200; i++) {
      const ev = drawEvent(s, 10, makeRng(i));
      if (!ev) continue;
      expect(ev.expiresAt).toBe(10 + EVENTS.ANSWER_WEEKS);
      const rule = card(ev.cardId).subject;
      if (rule === 'rivalStar') {
        const club = s.league.clubs.find((c) => c.id === ev.rivalId)!;
        expect(club.squad!.some((p) => p.id === ev.subjectId && p.name === ev.subjectName)).toBe(true);
      } else if (rule) {
        expect(s.squad.some((p) => p.id === ev.subjectId && p.name === ev.subjectName)).toBe(true);
      }
    }
  });
});

describe('resolveEvent', () => {
  it('applies a choice exactly once: the card leaves pending first', () => {
    const s = withPending(fresh(), { cardId: 'fanDay', id: 'fd' });
    const r = resolveEvent(s, 'fd', 0, 1)!;
    expect(r.money).toEqual([{ amount: -5_000, reason: 'event: Put the snags on' }]);
    expect(r.state.reputation).toBe(s.reputation + 4);
    expect(r.state.squad[0]!.morale).toBe(Math.min(100, s.squad[0]!.morale + 6));
    expect(r.state.eventDeck.pending).toEqual([]);
    expect(r.news[0]!.text).toContain('Fan day was a hit');
    expect(resolveEvent(r.state, 'fd', 0, 1)).toBeNull();
    expect(resolveEvent(s, 'fd', 5, 1)).toBeNull();
  });

  it('books a cash bonus for the star and applies morale and traits only to the subject', () => {
    const s0 = fresh();
    const who = s0.squad[2]!;
    const s = withPending(s0, { cardId: 'starPayRise', id: 'pr', subjectId: who.id, subjectName: who.name });
    const r = resolveEvent(s, 'pr', 0, 1)!;
    const after = r.state.squad.find((p) => p.id === who.id)!;
    expect(r.money).toEqual([{ amount: -3_000, reason: 'event: The star wants a bonus' }]);
    expect(after.wage).toBe(who.wage);
    expect(after.deal).toEqual(who.deal);
    expect(after.morale).toBe(Math.min(100, who.morale + 15));
    expect(r.state.squad.filter((p) => p.id !== who.id)).toEqual(s.squad.filter((p) => p.id !== who.id));
    expect(r.news[0]!.text).toContain(who.name);

    const t = applyEffects(s0, [{ kind: 'playerTrait', trait: 'workhorse' }, { kind: 'playerTrait', trait: 'workhorse' }], {
      cardId: 'x', reason: 'x', subjectId: who.id, now: 1,
    });
    const lvl = t.state.squad.find((p) => p.id === who.id)!.traits.find((tr) => tr.id === 'workhorse')!.level;
    const before = who.traits.find((tr) => tr.id === 'workhorse')?.level ?? 0;
    expect(lvl).toBe(Math.min(3, before + 2));
  });

  it('still grants a trait when an earlier effect in the same choice fails, and skips only a conflicting trait (#1536)', () => {
    const s = fresh();
    const who = s.squad[0]!;
    const level = (st: GameState) => traitLevel(st.squad.find((p) => p.id === who.id)!.traits, 'workhorse');
    const ctx = { cardId: 'x', reason: 'x', subjectId: who.id, now: 1 };
    const effects: EventEffect[] = [{ kind: 'signSubject' }, { kind: 'playerTrait', trait: 'workhorse' }];

    // The signing falls through (no quoted fee); the trait still lands and the failure is kept.
    const earlier = applyEffects(s, effects, ctx);
    expect(earlier.failed).toBe('the offer has no quoted transfer fee');
    expect(level(earlier.state)).toBe(Math.min(3, level(s) + 1));

    // A lesson in this trait blocks the trait step itself.
    const lesson = { ...s, miniMissions: { ...s.miniMissions, active: { terms: {
      kind: 'veteranMentor', skill: 'workhorse', people: [{ id: 'teacher' }, { id: who.id }],
    } } } } as unknown as GameState;
    const taught = applyEffects(lesson, [{ kind: 'playerTrait', trait: 'workhorse' }], ctx);
    expect(taught.failed).toMatch(/Already learning/);
    expect(level(taught.state)).toBe(level(s));

    // So does a trait exchanged in Earn the singlet back; the earlier failure is reported first.
    const swapped = { ...s, miniMissions: { ...s.miniMissions,
      exchanges: [{ player: { id: who.id }, from: 'workhorse' }] } } as unknown as GameState;
    const both = applyEffects(swapped, effects, ctx);
    expect(both.failed).toBe('the offer has no quoted transfer fee');
    expect(level(both.state)).toBe(level(s));
    expect(applyEffects(swapped, [{ kind: 'playerTrait', trait: 'workhorse' }], ctx).failed)
      .toBe('This trait was exchanged in Earn the singlet back.');
  });

  it('checks cash and subject availability when accepting a paid choice, while keeping the cheaper answer open', () => {
    const base = fresh();
    const who = base.squad[0]!;
    const held = withPending({ ...base, money: 500 }, { cardId: 'homesick', subjectId: who.id, subjectName: who.name });
    const rejected = resolveEvent(held, 'homesick-x', 0, 1)!;
    expect(rejected.state).toBe(held);
    expect(rejected.money).toEqual([]);
    expect(rejected.failed).toContain('$2,000');
    const leaving = { ...held, money: 10_000, squad: held.squad.filter(p => p.id !== who.id) };
    expect(resolveEvent(leaving, 'homesick-x', 0, 1)!.failed).toContain('unavailable');
    expect(resolveEvent(held, 'homesick-x', 1, 1)!.state.squad[0]!.morale).toBe(Math.min(100, who.morale + 6));
  });

  it('passes over maxed-out Workhorse players and refuses a stale capped offer without taking payment', () => {
    const base = fresh();
    const [young, other, ...rest] = base.squad;
    const capped = { ...young!, age: 18, traits: withTrait(young!.traits, 'workhorse', 3) };
    const available = { ...other!, age: 21, traits: [] };
    const squad = [capped, available, ...rest.map(p => ({ ...p, age: 25 }))];
    const state = { ...base, squad };
    expect(subjectCandidates(state, 'workhorseTrainee').map(p => p.id)).toEqual([available.id]);
    const offer = (subject: Player) => withPending(state, { cardId: 'specialistCoach', subjectId: subject.id, subjectName: subject.name });
    const stale = offer(capped);
    expect(resolveEvent(stale, 'specialistCoach-x', 0, 1)).toMatchObject({ state: stale, money: [], failed: expect.stringContaining('Workhorse III') });
    const training = resolveEvent(offer(available), 'specialistCoach-x', 0, 1)!;
    expect(training.money[0]!.amount).toBe(-8_000);
    expect(traitLevel(training.state.squad[1]!.traits, 'workhorse')).toBe(1);
  });

  it('gives the mentor’s fit youngsters real training XP', () => {
    const base = fresh();
    const [veteran, youngster, hurt, ...rest] = base.squad;
    const squad = [{ ...veteran!, age: 32, xp: 0 }, { ...youngster!, age: 20, traits: [], xp: 0, injuredWeeks: 0 },
      { ...hurt!, age: 20, xp: 0, injuredWeeks: 2 }, ...rest];
    const state = withPending({ ...base, squad }, { cardId: 'veteranMentor', subjectId: veteran!.id });
    const trained = resolveEvent(state, 'veteranMentor-x', 0, 1)!;
    expect(trained.money[0]!.amount).toBe(-3_000);
    expect(trained.state.squad.slice(0, 3).map(p => p.xp)).toEqual([0, 30, 0]);
  });

  it('a subject who has left the squad is skipped without error', () => {
    const s = withPending(fresh(), { cardId: 'starPayRise', id: 'pr', subjectId: 'gone', subjectName: 'Old Mate' });
    const r = resolveEvent(s, 'pr', 1, 1)!;
    expect(r.state.squad).toEqual(s.squad);
    expect(r.news[0]!.text).toContain('Old Mate');
  });

  it('a card dropped from the deck since the save just disappears', () => {
    const s = withPending(fresh(), { cardId: 'retiredCard', id: 'old' });
    const r = resolveEvent(s, 'old', 0, 1)!;
    expect(r.state.eventDeck.pending).toEqual([]);
    expect(r.money).toEqual([]);
  });

  it('every choice of every card resolves: money matches its effects and news is posted', () => {
    const s1 = fresh();
    // Somebody young enough for the cards that train the under-21s.
    const s0 = { ...s1, squad: s1.squad.map((p, i) => i === 1 ? { ...p, age: 19 } : p) };
    const who = s0.squad[0]!;
    for (const c of EVENT_CARDS) {
      if (c.when?.offer === 'followUp') continue; // tested with a real sponsor and incident
      c.choices.forEach((ch, i) => {
        const s = withPending(s0, { cardId: c.id, id: 'e', subjectId: who.id, subjectName: who.name });
        const r = resolveEvent(s, 'e', i, 1)!;
        const expected = ch.effects.filter((e) => e.kind === 'money').map((e) => (e as { amount: number }).amount);
        // A chance can add money and a second news line. Certain money is applied first.
        expect(r.money.map((m) => m.amount).slice(0, expected.length)).toEqual(expected);
        expect(r.news.length).toBeGreaterThanOrEqual(1);
        const mods = ch.effects.filter((e) => e.kind === 'modifier').length;
        expect(r.state.eventDeck.modifiers).toHaveLength(mods);
      });
    }
  });
});

describe('modifiers', () => {
  const winState = (s: GameState, won: boolean): GameState => {
    const fx = s.league.fixtures.find((f) => f.round === s.week && (f.homeId === PLAYER_ID || f.awayId === PLAYER_ID))!;
    const us = won ? 20 : 6;
    const them = won ? 6 : 20;
    const result = fx.homeId === PLAYER_ID ? { homeScore: us, awayScore: them } : { homeScore: them, awayScore: us };
    return { ...s, league: { ...s.league, fixtures: s.league.fixtures.map((f) => (f === fx ? { ...f, result } : f)) } };
  };
  const withMod = (s: GameState, trigger: 'win' | 'loss' | 'weekly', weeks: number): GameState => ({
    ...s,
    eventDeck: { ...s.eventDeck, modifiers: [{ id: 'm', cardId: 'c', label: 'Test bonus', trigger, weeksLeft: weeks, effects: [{ kind: 'money', amount: 3000 }] }] },
  });

  it('win modifiers pay only on a win, and count down either way', () => {
    const s = withMod(fresh(), 'win', 2);
    expect(weekResult(winState(s, true))).toBe('win');
    const won = tickModifiers(winState(s, true), 1);
    expect(won.money).toEqual([{ amount: 3000, reason: 'Test bonus' }]);
    expect(won.state.eventDeck.modifiers[0]!.weeksLeft).toBe(1);
    const lost = tickModifiers(winState(s, false), 1);
    expect(lost.money).toEqual([]);
    expect(lost.state.eventDeck.modifiers[0]!.weeksLeft).toBe(1);
  });

  it('weekly modifiers pay every week for their span, then expire', () => {
    let s = withMod(fresh(), 'weekly', 3);
    let paid = 0;
    for (let i = 0; i < 5; i++) {
      const r = tickModifiers(s, i);
      paid += r.money.reduce((t, m) => t + m.amount, 0);
      expect(r.news).toEqual([]); // steady money shows in the ledger only
      s = r.state;
    }
    expect(paid).toBe(9000);
    expect(s.eventDeck.modifiers).toEqual([]);
  });
});

describe('eventsTick', () => {
  it('takes the default once the answer window has passed', () => {
    const s0 = fresh();
    const now = absWeek(s0.season, s0.week);
    const s = withPending(s0, { cardId: 'fanDay', id: 'fd', expiresAt: now });
    const r = eventsTick(s);
    expect(r.state.eventDeck.pending.some((p) => p.id === 'fd')).toBe(false);
    expect(r.money).toEqual([]);
    expect(r.news.some((n) => n.text.startsWith('No answer, so: The boys signed every singlet'))).toBe(true);
    const early = eventsTick(withPending(s0, { cardId: 'fanDay', id: 'fd', expiresAt: now + 1 }));
    expect(early.state.eventDeck.pending.some((p) => p.id === 'fd')).toBe(true);
  });

  it('advances only the deck stream, never rngSeed', () => {
    const s = fresh();
    const r = eventsTick(s);
    expect(r.state.rngSeed).toBe(s.rngSeed);
    expect(r.state.eventDeck.rng).not.toBe(s.eventDeck.rng);
  });
});

describe('chooseEvent (store glue)', () => {
  it('settles cash, books and the answer together and posts the outcome', () => {
    const s = withPending(fresh(), { cardId: 'billboardSponsor', id: 'bb' });
    setState({ eventDeck: s.eventDeck });
    const money: { delta: number; reason: string }[] = [];
    const news: string[] = [];
    const observed: { money: number; recorded: number; pending: number }[] = [];
    registerFinanceSystem();
    bus.on('state:changed', state => observed.push({ money: state.money, recorded: state.finance[0]?.events ?? 0, pending: state.eventDeck.pending.length }));
    bus.on('money:changed', ({ delta, reason }) => money.push({ delta, reason }));
    bus.on('ui:notify', ({ text }) => news.push(text));
    const before = getState().money;
    expect(chooseEvent('bb', 0)).toBe(true);
    expect(getState().money).toBe(before + 5_000);
    expect(money).toEqual([{ delta: 5_000, reason: 'event: Car yard on the hill' }]);
    expect(observed).toEqual([{ money: before + 5_000, recorded: 5_000, pending: 0 }]);
    expect(news[0]).toContain('every used ute');
    expect(chooseEvent('bb', 0)).toBe(false);
    expect(getState().money).toBe(before + 5_000);
  });
});

describe('two-season headless run', () => {
  /** Play two seasons with nobody answering; record every card drawn. */
  const run = (seed: number) => {
    fresh(seed);
    registerFixturesSystem();
    registerEventsSystem();
    const draws: { cardId: string; at: number; season: number }[] = [];
    withFastForward(() => {
      for (let i = 0; i < 2 * WEEKS_PER_SEASON; i++) {
        const before = new Set(getState().eventDeck.pending.map((p) => p.id));
        const at = absWeek(getState().season, getState().week);
        advanceWeek();
        for (const p of getState().eventDeck.pending) if (!before.has(p.id)) draws.push({ cardId: p.cardId, at, season: p.season });
      }
    });
    return draws;
  };

  it('deals a card every 3–4 weeks on average and never repeats one inside its cooldown', () => {
    let total = 0;
    const seeds = [1, 2, 3, 4, 5];
    for (const seed of seeds) {
      const draws = run(seed);
      const weekly = draws.filter((d) => card(d.cardId).when?.offer !== 'rollover');
      total += weekly.length;
      const lastAt = new Map<string, number>();
      for (const d of draws) {
        const prev = lastAt.get(d.cardId);
        if (prev !== undefined) expect(d.at - prev, d.cardId).toBeGreaterThanOrEqual(card(d.cardId).cooldown);
        lastAt.set(d.cardId, d.at);
      }
      // At most one weekly card a week. The season-end trip is offered as well, on the rollover.
      expect(new Set(weekly.map((d) => d.at)).size).toBe(weekly.length);
      expect(draws.filter((d) => d.cardId === 'baliTrip')).toHaveLength(2);
    }
    const weeksPerCard = (seeds.length * 2 * WEEKS_PER_SEASON) / total;
    expect(weeksPerCard).toBeGreaterThanOrEqual(3);
    expect(weeksPerCard).toBeLessThanOrEqual(4);
  });

  it('is deterministic: same seed, same cards', () => {
    expect(run(11)).toEqual(run(11));
  });

  it('never deals a weekly card in season 2 that season 1 already dealt (#1646)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const weekly = run(seed).filter((d) => card(d.cardId).when?.offer !== 'rollover');
      const first = new Set(weekly.filter((d) => d.season === 1).map((d) => d.cardId));
      expect(weekly.filter((d) => d.season === 2 && first.has(d.cardId)).map((d) => d.cardId), `seed ${seed}`).toEqual([]);
    }
  });
});

describe('rival player cards (#74)', () => {
  const setup = () => {
    const s = fresh(21);
    // Make one rival's best player clearly better than anyone at the club.
    const rival = s.league.clubs.find((c) => c.id === 'rival-reapers')!;
    const star = { ...rival.squad![0]!, stats: { speed: 95, strength: 95, stamina: 95, handling: 95, shooting: 95, hoopsIQ: 95 }, injuredWeeks: 0 };
    const clubs = s.league.clubs.map((c) => (c.id === rival.id ? { ...c, squad: [star, ...c.squad!.slice(1)] } : c));
    return { s: { ...s, money: 500_000, league: { ...s.league, clubs } }, star, rivalId: rival.id };
  };

  it('rivalStars offers only players who would start for you, that you can afford and fit', async () => {
    const { rivalStars } = await import('../../src/systems/events');
    const { s, star } = setup();
    expect(rivalStars(s).some((r) => r.player.id === star.id)).toBe(true);
    expect(rivalStars({ ...s, money: 0 })).toEqual([]);
    const full = { ...s, squad: Array.from({ length: 30 }, (_, i) => ({ ...s.squad[i % s.squad.length]!, id: `x${i}` })) };
    expect(rivalStars(full)).toEqual([]);
  });

  it('a drawn card quotes the rival, rating and fee, and signing moves the player across', () => {
    const { s, star, rivalId } = setup();
    let ev: PendingEvent | null = null;
    for (let seed = 0; !ev || ev.cardId !== 'rivalUnsettled'; seed++) {
      const only = { ...s, eventDeck: { ...s.eventDeck, cooldowns: Object.fromEntries(EVENT_CARDS.filter((c) => c.id !== 'rivalUnsettled').map((c) => [c.id, 999])) } };
      ev = drawEvent(only, 10, makeRng(seed));
    }
    expect(ev.rivalId).toBeDefined();
    expect(ev.vars?.rival).toBeDefined();
    const picked = s.league.clubs.find((c) => c.id === ev!.rivalId)!.squad!.find((p) => p.id === ev!.subjectId)!;
    const st = { ...s, eventDeck: { ...s.eventDeck, pending: [ev] } };
    const r = resolveEvent(st, ev.id, 0, 10)!;
    expect(r.state.squad.find((p) => p.id === picked.id)?.deal).toEqual(picked.deal);
    expect(r.state.squad.find((p) => p.id === picked.id)?.contractWeeks).toBe(picked.contractWeeks);
    expect(r.state.money).toBe(st.money - ev.fee!);
    expect(r.state.league.clubs.find(c => c.id === ev!.rivalId)!.cash).toBe(st.league.clubs.find(c => c.id === ev!.rivalId)!.cash! + ev.fee!);
    expect(r.state.league.clubs.find((c) => c.id === ev!.rivalId)!.squad!.some((p) => p.id === picked.id)).toBe(false);
    expect(r.money).toEqual([{ amount: -ev.fee!, reason: `sign:${ev.subjectId}`, booked: true }]);
    expect(r.news[0]!.text).toContain(ev.vars!.rival!);
    void star; void rivalId;
  });

  it('quotes the Recruit screen\'s signingFee for the star, not four weeks\' wages (N12)', async () => {
    const { rivalStars } = await import('../../src/systems/events');
    const { s: base, star: old, rivalId } = setup();
    const star = { ...old, age: 26 }; // a 95 in his prime
    const s = { ...base, league: { ...base.league, clubs: base.league.clubs.map((c) => (c.id === rivalId ? { ...c, squad: [star, ...c.squad!.slice(1)] } : c)) } };
    const offer = rivalStars(s).find((r) => r.player.id === star.id)!;
    expect(offer.fee).toBe(signingFee(s, star));
    expect(offer.fee).toBeGreaterThan(marketWage(star)); // one year's wage, not four weeks
    // The Scout Office's discount applies on the card as on the Recruit screen.
    const scouted = { ...s, facilities: [{ id: 'sc', defId: 'scoutOffice' as const, level: 2 as const, x: 0, y: 0 }] };
    const discounted = rivalStars(scouted).find((r) => r.player.id === star.id)!;
    expect(discounted.fee).toBe(signingFee(scouted, star));
    expect(discounted.fee).toBeLessThan(offer.fee);
    // Four weeks' wages in the bank is no longer enough to be offered him.
    expect(rivalStars({ ...s, money: offer.fee - 1 }).some((r) => r.player.id === star.id)).toBe(false);
  });

  it('the drawn card\'s text and the money taken are that fee (N12)', () => {
    const { s } = setup();
    let ev: PendingEvent | null = null;
    for (let seed = 0; !ev || ev.cardId !== 'rivalUnsettled'; seed++) {
      const only = { ...s, eventDeck: { ...s.eventDeck, cooldowns: Object.fromEntries(EVENT_CARDS.filter((c) => c.id !== 'rivalUnsettled').map((c) => [c.id, 999])) } };
      ev = drawEvent(only, 10, makeRng(seed));
    }
    const picked = s.league.clubs.find((c) => c.id === ev!.rivalId)!.squad!.find((p) => p.id === ev!.subjectId)!;
    expect(ev.fee).toBe(signingFee(s, picked));
    expect(ev.vars!.fee).toBe(`$${signingFee(s, picked).toLocaleString('en-US')}`);
    const r = resolveEvent({ ...s, eventDeck: { ...s.eventDeck, pending: [ev] } }, ev.id, 0, 10)!;
    expect(r.money).toEqual([{ amount: -signingFee(s, picked), reason: `sign:${picked.id}`, booked: true }]);
  });

  it('keeps a funded offer pending with no writes while a match holds the week', () => {
    const { s, star, rivalId } = setup();
    const ev: PendingEvent = { id: 'held-sale', cardId: 'rivalUnsettled', season: 1, week: 1, expiresAt: 3, subjectId: star.id, rivalId, fee: 1234 };
    setState(withPending(s, ev));
    registerTickHook('test-hold', 40, ctx => ctx.hold?.());
    advanceWeek();
    expect(weekHeld()).toBe(true);
    const before = structuredClone(getState());
    expect(chooseEvent(ev.id, 0)).toBe(false);
    expect(getState()).toEqual(before);
    clearHeldWeek();
  });

  it('refuses a pending recruitment with no quoted fee rather than giving the player away', () => {
    const { s, star, rivalId } = setup();
    const ev: PendingEvent = { id: 'missing-fee', cardId: 'rivalUnsettled', season: 1, week: 1, expiresAt: 3, subjectId: star.id, rivalId };
    const r = resolveEvent(withPending(s, ev), ev.id, 0, 1)!;
    expect(r.failed).toMatch(/fee/i);
    expect(r.state.squad).toEqual(s.squad);
    expect(r.state.league).toEqual(s.league);
    expect(r.state.money).toBe(s.money);
    expect(r.money).toEqual([]);
  });

  it('falls through cleanly when the player has gone or the money has run out', () => {
    const { s, star, rivalId } = setup();
    const ev: PendingEvent = { id: 'ru', cardId: 'rivalUnsettled', season: 1, week: 1, expiresAt: 3, subjectId: star.id, subjectName: star.name, rivalId, fee: 50_000, vars: { rival: 'Reapers' } };
    const broke = resolveEvent({ ...s, money: 10, eventDeck: { ...s.eventDeck, pending: [ev] } }, 'ru', 0, 1)!;
    expect(broke.money).toEqual([]);
    expect(broke.state.squad).toEqual(s.squad);
    expect(broke.news[0]!.text).toContain("couldn't afford");
    const gone = resolveEvent({ ...s, eventDeck: { ...s.eventDeck, pending: [{ ...ev, subjectId: 'nobody' }] } }, 'ru', 0, 1)!;
    expect(gone.news[0]!.text).toContain('no longer available');
  });
});

describe('plantPending (the e2e card hook, #424)', () => {
  const planted = (id: string): PendingEvent | undefined => getState().eventDeck.pending.find((p) => p.cardId === id);
  const outcome = (id: string, i: number): string => {
    const ev = planted(id)!;
    return fillText(card(id).choices[i]!.outcome, { subjectName: ev.subjectName, clubName: getState().clubName, vars: ev.vars });
  };

  it('a rival-star card names a real rival club and player, as the draw does (first one, no dice)', () => {
    const s = fresh(21);
    setState({ money: 500_000 });
    const first = rivalStars(getState())[0]!;
    expect(first).toBeDefined();
    const rng = s.eventDeck.rng;
    expect(plantPending('rivalUnsettled')).toBe(true);
    const ev = planted('rivalUnsettled')!;
    expect(ev).toMatchObject({ subjectId: first.player.id, subjectName: first.player.name, rivalId: first.club.id, fee: first.fee });
    expect(ev.vars).toEqual({ rival: first.club.name, ovr: String(Math.round(overallRating(first.player))), position: first.player.position, fee: `$${first.fee.toLocaleString('en-US')}` });
    expect(outcome('rivalUnsettled', 1)).toBe(`${first.player.name} is still in ${first.club.name} colours. For now.`);
    expect(outcome('rivalUnsettled', 1)).not.toMatch(/[{}]|A player/);
    expect(getState().eventDeck.rng).toBe(rng); // nothing rolled
  });

  it('a rival-star card with no star on offer is not planted', () => {
    fresh(21);
    setState({ money: 0 });
    expect(rivalStars(getState())).toEqual([]);
    expect(plantPending('rivalUnsettled')).toBe(false);
    expect(planted('rivalUnsettled')).toBeUndefined();
  });

  it('a squad card with nobody to fill it is not planted; with somebody, he is named', () => {
    fresh(7);
    setState({ squad: getState().squad.map((p) => ({ ...p, morale: 80 })) });
    expect(subjectCandidates(getState(), 'unhappy')).toEqual([]);
    expect(plantPending('unhappyTalk')).toBe(false);
    expect(planted('unhappyTalk')).toBeUndefined();
    const sad = getState().squad[2]!;
    setState({ squad: getState().squad.map((p) => (p.id === sad.id ? { ...p, morale: 20 } : p)) });
    expect(plantPending('unhappyTalk')).toBe(true);
    expect(planted('unhappyTalk')).toMatchObject({ subjectId: sad.id, subjectName: sad.name });
    expect(outcome('unhappyTalk', 0)).toContain(`${sad.name} finally got it off his chest.`);
  });

  it('a card with no subject still plants', () => {
    fresh(7);
    expect(plantPending('baliTrip')).toBe(true);
    expect(planted('baliTrip')!.subjectId).toBeUndefined();
  });
});

describe('League career (#820)', () => {
  /** A prepared League year. Week windows are read on the 25-week calendar. */
  const leagueYear = async (seed = 7): Promise<GameState> => {
    return prepareLeagueCareer({ clubName: 'League FC', seed });
  };

  const atWeek = (s: GameState, week: number): GameState => ({
    ...s,
    week,
    competitions: {
      ...s.competitions!,
      calendar: { ...s.competitions!.calendar!, elapsedIntervals: week - 1 },
    },
  });

  const quiet = (s: GameState): GameState => ({
    ...s,
    eventDeck: {
      ...s.eventDeck,
      pending: [],
      lastDrawn: 10_000,
      cooldowns: Object.fromEntries(EVENT_CARDS.map((c) => [c.id, 10_000])),
    },
  });

  const camp = (s: GameState, playerId: string, playerName: string, status: 'booked' | 'away'): GameState => {
    const record: CampRecord = {
      id: `skills-camp:s${s.season}:${s.clubId}`,
      season: s.season, clubId: s.clubId, pack: 'au', instanceId: 'league', fixtureId: 'fx', opponentId: 'rival',
      rules: CAMP_RULES, revision: 0, status,
      booking: { participantId: playerId, participantName: playerName, bookedWeek: 1, focus: null },
      reason: null, award: null, awardBasis: null,
    };
    return { ...s, competitions: { ...s.competitions!, assignments: [record] } };
  };

  const played = (s: GameState, week: number, win: boolean): GameState => {
    const club = s.clubId;
    const instances = s.competitions!.instances.map((instance) => ({
      ...instance,
      fixtures: instance.fixtures.map((fixture) => {
        if (fixture.slot !== week || (fixture.homeId !== club && fixture.awayId !== club)) return fixture;
        const home = fixture.homeId === club;
        const winnerId = win ? club : home ? fixture.awayId : fixture.homeId;
        return {
          ...fixture, status: 'completed' as const,
          result: { homeScore: winnerId === fixture.homeId ? 10 : 0, awayScore: winnerId === fixture.awayId ? 10 : 0, winnerId, decider: 'score' as const },
        };
      }),
    }));
    return { ...s, competitions: { ...s.competitions!, instances } };
  };

  it('maps Classic week windows onto the 25-week year and skips match cards on a rest week', async () => {
    const s = await leagueYear();
    const rich = { ...s, money: 50_000 };
    expect(isEligible(card('preseasonCamp'), atWeek(rich, 2), 2)).toBe(true);
    expect(isEligible(card('preseasonCamp'), atWeek(rich, 4), 4)).toBe(true);
    expect(isEligible(card('preseasonCamp'), atWeek(rich, 5), 5)).toBe(false);
    // The pizza shorts keep the only 1–20 window, but a club loop career no longer draws them
    // (#1024), so read the window off the card without its mark.
    const { signedAsSponsor: _signed, ...shorts } = card('shortsSponsor');
    expect(isEligible(shorts, atWeek(s, 19), 19)).toBe(true);
    expect(isEligible(shorts, atWeek(s, 20), 20)).toBe(false);
    expect(isEligible(card('shortsSponsor'), atWeek(s, 19), 19)).toBe(false);
    expect(isEligible(card('tvFeature'), atWeek(s, 2), 2)).toBe(false);
    expect(isEligible(card('tvFeature'), atWeek(s, 3), 3)).toBe(false);
    expect(isEligible(card('tvFeature'), atWeek(s, 5), 5)).toBe(true);
    expect(isEligible(card('tvFeature'), atWeek(s, 24), 24)).toBe(false);
    const flagged = { ...atWeek(s, 8), eventDeck: { ...s.eventDeck, flags: ['baliIncident'] } };
    expect(isEligible(card('baliHangover'), flagged, 8)).toBe(false);
    expect(isEligible(card('baliHangover'), { ...flagged, week: 9 }, 9)).toBe(false);
  });

  it('answers a sponsor follow-up and keeps away or assigned players out of card effects', async () => {
    const s = await leagueYear();
    loadState(s);
    setState({ eventDeck: withPending(getState(), { cardId: 'billboardSponsor', id: 'bb' }).eventDeck });
    const before = getState().money;
    expect(chooseEvent('bb', 0)).toBe(true);
    expect(getState().money).toBe(before + 5_000);
    expect(chooseEvent('bb', 0)).toBe(false);

    loadState(s);
    setState({
      facilities: [...s.facilities, { id: 'board', defId: 'sponsorBoard', level: 1, x: 1, y: 1 }],
      clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed: ['dazzasUtes'], renewed: { dazzasUtes: s.season } } },
      eventDeck: withPending(getState(), { cardId: 'baliHangover', id: 'hang', vars: { sponsorId: 'dazzasUtes', incident: 'the missed flight home' } }).eventDeck,
    });
    expect(chooseEvent('hang', 1)).toBe(true);
    expect(getState().reputation).toBe(s.reputation + 1);

    const star = subjectCandidates(s, 'star')[0]!;
    const youngster = subjectCandidates(s, 'youngster')[0]!;
    const away = camp(s, star.id, star.name, 'away');
    expect(subjectCandidates(away, 'any').some((p) => p.id === star.id)).toBe(false);
    expect(subjectCandidates(away, 'star')[0]?.id).not.toBe(star.id);

    const booked = camp(s, star.id, star.name, 'booked');
    expect(subjectCandidates(booked, 'any').some((p) => p.id === star.id)).toBe(false);
    expect(subjectCandidates(booked, 'star')[0]?.id).not.toBe(star.id);
    const bookedYoung = camp(s, youngster.id, youngster.name, 'booked');
    expect(subjectCandidates(bookedYoung, 'youngster')[0]?.id).not.toBe(youngster.id);
    expect(subjectCandidates(bookedYoung, 'any').some((p) => p.id === youngster.id)).toBe(false);
    const banned = applyEffects(booked, [{ kind: 'suspend', weeks: 2, source: 'event' }], {
      cardId: 'missedCurfew', reason: 'event: Missed curfew', subjectId: star.id, subjectName: star.name, now: 1,
    });
    expect(banned.state.squad.find((p) => p.id === star.id)?.suspendedWeeks ?? 0).toBe(0);
    const free = applyEffects(s, [{ kind: 'suspend', weeks: [2, 3], source: 'event' }], {
      cardId: 'nightOut', reason: 'event: A night out', subjectId: star.id, subjectName: star.name, now: 1,
    }, makeRng(1));
    expect(free.state.squad.find((p) => p.id === star.id)?.suspendedWeeks).toBeGreaterThanOrEqual(2);
    expect(free.state.squad.find((p) => p.id === star.id)?.suspendedWeeks).toBeLessThanOrEqual(3);
  });

  it('counts a ban down on real fixtures and holds a next-match modifier across a rest week', async () => {
    const s = await leagueYear();
    const id = s.squad[0]!.id;
    let banned = quiet({ ...s, squad: s.squad.map((p) => (p.id === id ? { ...p, suspendedWeeks: 2 } : p)) });
    banned = eventsTick(atWeek(banned, 2)).state;
    expect(banned.squad.find((p) => p.id === id)?.suspendedWeeks).toBe(2);
    banned = eventsTick(atWeek(banned, 3)).state;
    expect(banned.squad.find((p) => p.id === id)?.suspendedWeeks).toBe(2);
    banned = eventsTick(atWeek(banned, 4)).state;
    expect(banned.squad.find((p) => p.id === id)?.suspendedWeeks).toBe(1);
    banned = eventsTick(atWeek(banned, 5)).state;
    expect(banned.squad.find((p) => p.id === id)?.suspendedWeeks).toBe(0);

    const modifier = quiet(s);
    modifier.eventDeck.modifiers = [{
      id: 'tv', cardId: 'tvFeature', label: 'TV feature: win next week', trigger: 'win', weeksLeft: 1,
      effects: [{ kind: 'reputation', amount: 4 }],
    }];
    const rested = eventsTick(atWeek(modifier, 2));
    expect(rested.state.eventDeck.modifiers).toHaveLength(1);
    expect(rested.state.reputation).toBe(s.reputation);
    const won = eventsTick(played(atWeek(modifier, 5), 5, true));
    expect(won.state.reputation).toBe(s.reputation + 4);
    expect(won.state.eventDeck.modifiers).toHaveLength(0);
  });

  it('offers the Bali trip once per League rollover, and the hangover can follow', async () => {
    const opened = await leagueYear();
    const closed = atWeek(opened, 25);
    closed.competitions!.calendar!.elapsedIntervals = 25;
    closed.competitions!.calendar!.status = 'awaiting-next-season';
    closed.competitions!.leagueCareer = { ...closed.competitions!.leagueCareer!, phase: 'next-season-choice' };
    const first = applySeasonEvents(closed);
    expect(first.eventDeck.pending.map((p) => p.cardId)).toContain('baliTrip');
    expect(applySeasonEvents(first)).toBe(first);
    const trip = first.eventDeck.pending.find((p) => p.cardId === 'baliTrip')!;
    expect(trip.expiresAt).toBe(elapsedInterval(closed));

    const nextYear = {
      ...first, season: 2, week: 25,
      competitions: {
        ...first.competitions!,
        calendar: { ...first.competitions!.calendar!, season: 2, elapsedIntervals: 50, status: 'awaiting-next-season' as const },
      },
      eventDeck: { ...first.eventDeck, pending: [] },
    };
    const second = applySeasonEvents(nextYear);
    expect(second.eventDeck.pending.map((p) => p.cardId)).toContain('baliTrip');

    const letThem = resolveEvent(first, trip.id, 0, trip.expiresAt, false)!;
    const flagged = letThem.state.eventDeck.flags.includes('baliIncident')
      ? letThem.state
      : { ...letThem.state, eventDeck: { ...letThem.state.eventDeck, flags: [...letThem.state.eventDeck.flags, 'baliIncident'] } };
    const early = { ...flagged, season: 2, week: 2, competitions: { ...flagged.competitions!, calendar: { ...flagged.competitions!.calendar!, season: 2, status: 'active' as const, elapsedIntervals: 26 } } };
    expect(isEligible(card('baliHangover'), early, elapsedInterval(early))).toBe(false);
  });

  it('draws about one card every 3.5 weeks, closes the gates on the real next fixture, and reloads the same', async () => {
    const seeds = [1, 2, 3, 4, 5];
    let total = 0;
    const run = async (seed: number): Promise<string[]> => {
      let s = await leagueYear(seed);
      const draws: string[] = [];
      for (let week = 1; week <= 25; week++) {
        const t = eventsTick(atWeek(s, week));
        if (t.drawn) draws.push(t.drawn.cardId);
        s = t.state;
      }
      return draws;
    };
    for (const seed of seeds) {
      const draws = await run(seed);
      total += draws.length;
      expect(draws.filter((id) => id === 'baliTrip')).toHaveLength(0);
    }
    const weeksPerCard = (seeds.length * 25) / total;
    expect(weeksPerCard).toBeGreaterThanOrEqual(3);
    expect(weeksPerCard).toBeLessThanOrEqual(4);
    expect(await run(11)).toEqual(await run(11));

    let storm: ReturnType<typeof drawEvent> = null;
    const base = atWeek(await leagueYear(4), 5);
    const only = {
      ...base.eventDeck,
      lastDrawn: 0,
      cooldowns: Object.fromEntries(EVENT_CARDS.filter((c) => c.id !== 'matchDayStorm').map((c) => [c.id, 9_999])),
    };
    for (let seed = 0; !storm && seed < 40; seed++) storm = drawEvent({ ...base, eventDeck: { ...only, rng: seed } }, elapsedInterval(base), makeRng(seed));
    expect(storm?.cardId).toBe('matchDayStorm');
    const slot = Number(storm!.vars?.matchSlot);
    expect(slot).toBeGreaterThan(base.week);
    const pending = { ...base, eventDeck: { ...base.eventDeck, pending: [storm!] } };
    const resolved = resolveEvent(pending, storm!.id, 1, elapsedInterval(base))!;
    expect(resolved.state.eventDeck.flags).toContain(closedGatesFlag(base.season, slot, storm!.vars?.fixtureId));
    const kickoff = atWeek(pending, slot);
    const due = resolveDueRollovers(kickoff, elapsedInterval(kickoff));
    expect(due.state.eventDeck.pending).toEqual([]);
    expect(due.money).toEqual([]);
    expect(due.news[0]!.text).toContain('No answer');
    const after = atWeek(pending, slot + 1);
    const late = resolveEvent(after, storm!.id, 1, elapsedInterval(after))!;
    expect(late.money).toEqual([]);
    expect(late.state.eventDeck.flags).toEqual(base.eventDeck.flags);

    const saved = JSON.parse(JSON.stringify(base)) as GameState;
    expect(eventsTick(saved).state.eventDeck).toEqual(eventsTick(JSON.parse(JSON.stringify(saved)) as GameState).state.eventDeck);
  });

  it('offers the Bali trip when the League season closes, before the close is saved', () => {
    isolateMiniatureLeagueProgression();
    setCareerNamespace(DEV_TEST_PREFIX);
    try {
      startCareer('League close', 573);
      const c = competitions();
      c.calendar!.status = 'active';
      c.calendar!.elapsedIntervals = 4;
      c.leagueCareer = {
        ...progress(), phase: 'active', accepted: {
          season: 1, startInterval: 0, leagueId: profile.startingDivisionId,
          ...entrySnapshots(c, 1, profile.startingDivisionId),
          receiptId: leagueEntryReceiptId(profile.id, 1, 'player', profile.startingDivisionId),
          allocationPolicy: 'adjacent-vacancy-v1', movements: [],
        },
      };
      setState({
        week: 5, preseason: 0, competitions: c,
        league: {
          fixtures: [], ladder: competitionLadder(c.instances[0]!),
          clubs: clubIds.map((id) => ({
            id, name: id, colors: ['#000000', '#ffffff'] as [string, string], strength: 44,
            ...(id === 'player' ? {} : { squad: [], cash: 60_000, capAccount: freshCapAccount('local') }),
          })),
        },
        objectives: [{ id: 's1-finals', kind: 'finals', text: 'Finish first', target: 1, status: 'pending' }],
      });
      registerEventsSystem();
      advanceWeek();
      const closed = getState();
      expect(closed.competitions!.leagueCareer!.phase).toBe('next-season-choice');
      expect(closed.eventDeck.pending.some((p) => p.cardId === 'baliTrip')).toBe(true);
    } finally {
      vi.restoreAllMocks();
      setCareerNamespace(null);
    }
  });
});
