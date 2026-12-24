// tests/systems/wildcards.test.ts — off-field wildcard cards and the Bali trip (#324, #325).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  absWeek, applyEffects, applySeasonEvents, describeChoice, describeEffects, drawEvent, effectiveChance,
  eventsTick, eventAvailable, eventTextVars, incidentWeight, isEligible, outcomeTail, resolveDueRollovers, resolveEvent,
} from '../../src/systems/events';
import { cardById, EVENT_CARDS } from '../../src/data/events';
import { initLeague } from '../../src/systems/fixtures';
import { createNewGame, getState, openMiniMissions, resetForNewSeason, setState, type GameState, type Player } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { makeRng, type Rng } from '../../src/utils/rng';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { reviewSuspension } from '../../src/systems/suspension';
import { autoPick, isFieldable, resolveLineup } from '../../src/systems/lineup';
import { rivalMatchSheet } from '../../src/systems/matchday';
import { rivalSheet } from '../../src/systems/rivalRound';
import { gateReceipts, homeGate } from '../../src/systems/economy';
import { applyInjuries } from '../../src/systems/training';
import { clampMorale } from '../../src/systems/morale';
import { asOldSave } from '../../src/qa/soak';
import { __setStorage, load, migrateState, save, setActiveSlot, type StorageLike } from '../../src/core/save';

beforeEach(() => {
  bus.clear();
  clearTickHooks();
  clearSeasonHooks();
});

const fresh = (seed = 7): GameState => {
  createNewGame('Test FC', seed);
  initLeague(getState());
  return getState();
};

/** Floats consumed in order by next(), and by int() / pick() which are built on it. */
function scripted(rolls: readonly number[]): Rng {
  const q = [...rolls];
  const next = (): number => {
    const n = q.shift();
    if (n === undefined) throw new Error('scripted rng ran out');
    return n;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    int,
    pick: <T>(arr: readonly T[]): T => {
      if (arr.length === 0) throw new Error('rng.pick: empty');
      return arr[int(0, arr.length - 1)] as T;
    },
    shuffle: <T>(arr: readonly T[]): T[] => [...arr],
    state: () => 0,
  };
}

const withWelfare = (s: GameState): GameState => ({
  ...s,
  staff: [...s.staff, { role: 'welfare', name: 'Pat Doyle', wage: 700, hiredSeason: 1 }],
});

const week2 = (s: GameState): GameState => ({ ...s, season: 2, week: 1, miniMissions: openMiniMissions(2) });

describe('wildcard odds', () => {
  it('shows the incident chance, and half of it once a Welfare Manager is hired', () => {
    expect(effectiveChance(0.25, true, false)).toBe(0.25);
    expect(effectiveChance(0.25, true, true)).toBe(0.125);
    expect(effectiveChance(0.25, false, true)).toBe(0.25);
    const bali = cardById('baliTrip')!.choices[0]!.effects;
    expect(describeEffects(bali)).toContain('20%');
    expect(describeEffects(bali, { welfare: true })).toContain('10%');
    expect(describeEffects(bali, { welfare: true })).toContain('1-week ban');
  });

  it('keeps the trip\'s sure effect apart from its risk (#346)', () => {
    const bali = cardById('baliTrip')!.choices[0]!.effects;
    expect(describeChoice(bali)).toEqual({
      sure: 'squad morale +8',
      risks: ['20% risk: a 1-week ban, −$2,500, −60 supporters'],
    });
    expect(describeChoice(bali, { welfare: true }).risks).toEqual(['10% risk: a 1-week ban, −$2,500, −60 supporters']);
    // A choice with no risk is one line, as before.
    expect(describeChoice(cardById('baliTrip')!.choices[1]!.effects)).toEqual({ sure: 'squad morale +3', risks: [] });
    // describeEffects keeps the risk's costs together, never as separate certain costs.
    expect(describeEffects(bali)).toBe('squad morale +8 · 20% risk: a 1-week ban, −$2,500, −60 supporters');
  });

  it('after the roll, the outcome says only what happened (#346)', () => {
    const base = week2(fresh(3));
    const play = (seed: number) => {
      const s: GameState = { ...base, eventDeck: { ...base.eventDeck, rng: seed, pending: [], cooldowns: {}, flags: [] } };
      const offered = applySeasonEvents(s);
      const ev = offered.eventDeck.pending.find((p) => p.cardId === 'baliTrip')!;
      return resolveEvent(offered, ev.id, 0, absWeek(2, 1))!;
    };
    const runs = Array.from({ length: 40 }, (_, i) => play(i + 1));
    const calm = runs.find((r) => r.rolls?.[0] === false)!;
    const wild = runs.find((r) => r.rolls?.[0] === true && r.banned)!;
    expect(calm.news[0]!.text).toContain('No incident: squad morale +8.');
    expect(calm.news.some((n) => n.text.includes('$2,500') || n.text.includes('ban'))).toBe(false);
    expect(calm.money).toEqual([]);
    expect(wild.news[0]!.text).toContain('(squad morale +8)');
    const incident = wild.news.find((n) => n.kind === 'danger')!;
    expect(incident.text).toContain('Out 1 week. Also: −$2,500, −60 supporters.');
    expect(wild.money).toEqual([{ amount: -2_500, reason: 'event: Bali with the boys' }]);
  });

  it('outcomeTail: sure effects in brackets, a missed risk as "No incident"', () => {
    const night = cardById('nightOut')!.choices[1]!.effects;
    expect(outcomeTail(night, [false])).toBe(' No incident: squad morale +6 · +60 supporters.');
    expect(outcomeTail(night, [true])).toBe(' (squad morale +6 · +60 supporters)');
    expect(outcomeTail([{ kind: 'money', amount: -2_000 }])).toBe(' (−$2,000)');
    expect(outcomeTail([])).toBe('');
  });

  it('a roll of 0.15 hits without Welfare, and a roll of 0.08 hits either way', () => {
    const s = week2(fresh());
    const effects = cardById('baliTrip')!.choices[0]!.effects;
    const ctx = { cardId: 'baliTrip', reason: 'event: Trip to Bali', now: absWeek(2, 1), clubName: s.clubName };
    const banned = (state: GameState, rolls: number[]): number =>
      applyEffects(state, effects, ctx, scripted(rolls)).state.squad.filter((p) => (p.suspendedWeeks ?? 0) > 0).length;

    // Chance roll, then the weighted player and the story line.
    expect(banned(s, [0.15, 0, 0])).toBe(1);
    expect(banned(withWelfare(s), [0.15])).toBe(0);
    expect(banned(s, [0.08, 0, 0])).toBe(1);
    expect(banned(withWelfare(s), [0.08, 0, 0])).toBe(1);
    const hit = applyEffects(s, effects, ctx, scripted([0.08, 0, 0]));
    expect(hit.banned?.weeks).toBe(1);
  });

  it('letting them go lands on about one in five trips, and half of that with Welfare', () => {
    const base = week2(fresh(3));
    const run = (welfare: boolean, seed: number): { id?: string; weeks?: number } => {
      const s: GameState = {
        ...(welfare ? withWelfare(base) : base),
        eventDeck: { ...base.eventDeck, rng: seed, pending: [], cooldowns: {}, flags: [] },
      };
      const offered = applySeasonEvents(s);
      const ev = offered.eventDeck.pending.find((p) => p.cardId === 'baliTrip')!;
      const r = resolveEvent(offered, ev.id, 0, absWeek(2, 1))!;
      const who = r.state.squad.find((p) => (p.suspendedWeeks ?? 0) > 0);
      return who?.suspendedWeeks ? { id: who.id, weeks: who.suspendedWeeks } : {};
    };

    const seeds = 4000;
    const plain = Array.from({ length: seeds }, (_, i) => run(false, i + 1));
    const cared = Array.from({ length: seeds }, (_, i) => run(true, i + 1));
    const plainHits = plain.filter((h) => h.weeks);
    const caredHits = cared.filter((h) => h.weeks);
    expect(plainHits.length / seeds).toBeGreaterThan(0.17);
    expect(plainHits.length / seeds).toBeLessThan(0.23);
    expect(caredHits.length / seeds).toBeGreaterThan(0.07);
    expect(caredHits.length / seeds).toBeLessThan(0.13);
    expect(caredHits.length / plainHits.length).toBeGreaterThan(0.35);
    expect(caredHits.length / plainHits.length).toBeLessThan(0.65);
    for (const h of [...plainHits, ...caredHits]) expect(h.weeks).toBe(1);

    const a = run(false, 42);
    const b = run(false, 42);
    expect(a).toEqual(b);
  });

  it('weights a hothead on low morale about nine times a calm player, and not by rating', () => {
    const s = fresh();
    const hot: Player = {
      ...s.squad[0]!, id: 'hot', name: 'Hot Head', morale: 20, junior: false,
      injuredWeeks: 0, suspendedWeeks: 0, traits: [{ id: 'hothead', level: 3 }],
    };
    const calm: Player = {
      ...s.squad[1]!, id: 'calm', name: 'Calm Hand', morale: 80, junior: false,
      injuredWeeks: 0, suspendedWeeks: 0, traits: [], stats: { ...s.squad[1]!.stats, handling: 99, shooting: 99, hoopsIQ: 99 },
    };
    expect(incidentWeight(hot)).toBe(9);
    expect(incidentWeight(calm)).toBe(1);
    const state = { ...s, squad: [calm, hot] };
    const effect = [{
      kind: 'chance' as const, p: 1, risk: true, pick: 'incident' as const,
      hit: [{ kind: 'suspend' as const, weeks: 1, source: 'event' as const }],
      hitNews: ['{player}'],
    }];
    let hotHits = 0;
    const n = 2000;
    for (let seed = 0; seed < n; seed++) {
      const r = applyEffects(state, effect, { cardId: 'x', reason: 'x', now: 1, clubName: s.clubName }, makeRng(seed));
      const who = r.state.squad.find((p) => (p.suspendedWeeks ?? 0) > 0);
      if (who?.id === 'hot') hotHits++;
    }
    expect(hotHits / n).toBeGreaterThan(0.86);
    expect(hotHits / n).toBeLessThan(0.94);
  });
});

describe('ban carry-over', () => {
  it('offers the trip once at the new season, and again the season after', () => {
    const s = fresh();
    expect(s.eventDeck.pending.some((p) => p.cardId === 'baliTrip')).toBe(false);
    expect(isEligible(cardById('baliTrip')!, s, 1)).toBe(false);
    const offered = applySeasonEvents(week2(s));
    const trips = offered.eventDeck.pending.filter((p) => p.cardId === 'baliTrip');
    expect(trips).toHaveLength(1);
    expect(trips[0]!.expiresAt).toBe(absWeek(2, 1));
    expect(applySeasonEvents(offered)).toBe(offered);
    const nextYear = applySeasonEvents({
      ...offered, season: 3, week: 1,
      eventDeck: { ...offered.eventDeck, pending: [] },
    });
    expect(nextYear.eventDeck.pending.filter((p) => p.cardId === 'baliTrip')).toHaveLength(1);
  });

  it('an allowed trip that goes wrong bans someone for the opening weeks, then he plays', () => {
    const s = week2(fresh());
    const offered = applySeasonEvents(s);
    const ev = offered.eventDeck.pending.find((p) => p.cardId === 'baliTrip')!;
    // Hunt a seed whose trip actually goes wrong, then replay that deck.
    let hit: GameState | null = null;
    for (let seed = 1; seed < 80 && !hit; seed++) {
      const trial = resolveEvent(
        { ...offered, eventDeck: { ...offered.eventDeck, rng: seed } },
        ev.id, 0, absWeek(2, 1),
      )!;
      if (trial.state.squad.some((p) => (p.suspendedWeeks ?? 0) > 0)) hit = trial.state;
    }
    expect(hit).not.toBeNull();
    const who = hit!.squad.find((p) => (p.suspendedWeeks ?? 0) > 0)!;
    const weeks = who.suspendedWeeks!;
    const lineup = {
      ...hit!.lineup,
      starters: hit!.lineup.starters.map((id, i) => (i === 0 ? who.id : id === who.id ? hit!.lineup.starters[0]! : id)),
    };
    const before = resolveLineup(lineup, hit!.squad);
    expect(before.starters.some((p) => p?.id === who.id)).toBe(false);
    expect(before.fills.some((f) => f.why === 'suspended' && f.out === who.name)).toBe(true);
    expect(isFieldable(who)).toBe(false);

    const quiet: GameState = {
      ...hit!,
      lineup,
      eventDeck: {
        ...hit!.eventDeck,
        pending: [],
        lastDrawn: absWeek(2, 1),
        cooldowns: Object.fromEntries(EVENT_CARDS.map((c) => [c.id, 9_999])),
      },
    };
    let cur = quiet;
    for (let i = 0; i < weeks; i++) {
      expect(isFieldable(cur.squad.find((p) => p.id === who.id)!)).toBe(false);
      cur = eventsTick(cur).state;
    }
    const back = cur.squad.find((p) => p.id === who.id)!;
    expect(back.suspendedWeeks).toBe(0);
    expect(isFieldable(back)).toBe(true);
  });

  it('a ban already on the books survives the season reset', () => {
    const s = fresh();
    setState({ squad: s.squad.map((p, i) => (i === 0 ? { ...p, suspendedWeeks: 3 } : p)) });
    resetForNewSeason();
    const next = getState();
    expect(next.season).toBe(2);
    expect(next.week).toBe(1);
    expect(next.squad[0]!.suspendedWeeks).toBe(3);
    expect(isFieldable(next.squad[0]!)).toBe(false);
  });

  it('leaving the trip unanswered puts on the local send-off', () => {
    const s = week2(fresh());
    const offered = applySeasonEvents(s);
    const due = resolveDueRollovers(offered, absWeek(2, 1));
    expect(due.state.eventDeck.pending.some((p) => p.cardId === 'baliTrip')).toBe(false);
    expect(due.state.squad.every((p) => (p.suspendedWeeks ?? 0) === 0)).toBe(true);
    expect(due.state.squad[0]!.morale).toBe(clampMorale(s.squad[0]!.morale + 3));
    expect(due.news[0]!.text).toContain('No answer');
  });

  it('the medics do not shorten a ban', () => {
    const s = fresh();
    setState({
      squad: s.squad.map((p, i) => (i === 0 ? { ...p, injuredWeeks: 4, suspendedWeeks: 3 } : p)),
    });
    applyInjuries(getState());
    const p = getState().squad[0]!;
    expect(p.injuredWeeks).toBe(3);
    expect(p.suspendedWeeks).toBe(3);
  });
});

describe('chains and the weekly draw', () => {
  it('never draws the trip or sponsor follow-ups from weekly flags, including older saves', () => {
    const base = fresh();
    const s = { ...base, eventDeck: { ...base.eventDeck, flags: ['nightOut', 'baliIncident'] } };
    for (let i = 0; i < 400; i++) {
      const ev = drawEvent(s, 10 + i, makeRng(i));
      expect(['baliTrip', 'nightClip', 'baliHangover', 'sponsorJitters']).not.toContain(ev?.cardId);
    }
    expect(cardById('nightClip')).toBeUndefined();
  });

  it('the weekly cap ignores a trip that is still waiting', () => {
    const offered = applySeasonEvents(week2(fresh()));
    expect(offered.eventDeck.pending).toHaveLength(1);
    let drawn: ReturnType<typeof drawEvent> = null;
    for (let i = 0; i < 100 && !drawn; i++) {
      drawn = drawEvent(
        { ...offered, eventDeck: { ...offered.eventDeck, lastDrawn: 0 } },
        absWeek(2, 1),
        makeRng(i),
      );
    }
    expect(drawn).not.toBeNull();
    expect(drawn!.cardId).not.toBe('baliTrip');
  });
});

describe('the lawyer hook', () => {
  it('reviewSuspension returns the weeks unchanged and does not roll', () => {
    const s = fresh();
    const rng = makeRng(5);
    const before = rng.state();
    expect(reviewSuspension(s, { weeks: 3, source: 'event', cause: 'event: Night out' }, rng)).toEqual({ weeks: 3 });
    expect(reviewSuspension(s, { weeks: 2, source: 'trip', cause: 'event: Trip to Bali' }, rng)).toEqual({ weeks: 2 });
    expect(reviewSuspension(s, { weeks: 4, source: 'judiciary', cause: 'judiciary' }, rng)).toEqual({ weeks: 4 });
    expect(reviewSuspension(s, { weeks: -2, source: 'event', cause: 'event: Night out' }, rng)).toEqual({ weeks: 0 });
    expect(rng.state()).toBe(before);
  });
});

describe('saves', () => {
  const mem = (): StorageLike & { map: Map<string, string> } => {
    const map = new Map<string, string>();
    return {
      map,
      getItem: (k) => (map.has(k) ? map.get(k)! : null),
      setItem: (k, v) => { map.set(k, v); },
      removeItem: (k) => { map.delete(k); },
    };
  };

  beforeEach(() => {
    __setStorage(mem());
    setActiveSlot(1);
  });

  afterEach(() => {
    __setStorage(null);
  });

  it('a v20 save requires a new career without filling bans or flags', () => {
    const raw = asOldSave(fresh(), 20); const before = JSON.stringify(raw);
    expect(migrateState(raw)).toMatchObject({ ok: false, message: expect.stringMatching(/start a new career/i) });
    expect(JSON.stringify(raw)).toBe(before);
  });

  it('keeps a pending trip and a banned player through a save round-trip', () => {
    const s = applySeasonEvents(week2(fresh(11)));
    const banned = s.squad[3]!;
    const state: GameState = {
      ...s,
      squad: s.squad.map((p) => (p.id === banned.id ? { ...p, suspendedWeeks: 3 } : p)),
      eventDeck: { ...s.eventDeck, flags: ['nightOut'] },
    };
    save(state);
    const loaded = load();
    expect(loaded?.eventDeck.pending.some((p) => p.cardId === 'baliTrip')).toBe(true);
    expect(loaded?.eventDeck.flags).toEqual(['nightOut']);
    expect(loaded?.squad.find((p) => p.id === banned.id)?.suspendedWeeks).toBe(3);
  });
});

describe('the deck the soak actually takes', () => {
  it('keeps the costly ban off choice 0, except the trip the manager is allowed to permit', () => {
    for (const c of EVENT_CARDS) {
      if (c.id === 'baliTrip') {
        expect(c.defaultChoice).toBe(1);
        expect(c.choices[0]!.label).toBe('Give them the trip');
        continue;
      }
      expect(c.choices[0]!.effects.some((e) => e.kind === 'suspend' || e.kind === 'chance')).toBe(false);
    }
  });
});


describe('wildcard polish', () => {
  const pending = (s: GameState, cardId: string): GameState => ({
    ...s,
    eventDeck: {
      ...s.eventDeck, lastDrawn: absWeek(s.season, s.week),
      pending: [{ id: 'polish', cardId, season: s.season, week: s.week, expiresAt: absWeek(s.season, s.week + 1),
        subjectId: s.squad[0]!.id, subjectName: s.squad[0]!.name }],
    },
  });

  it('keeps the offside replay private by default, and always pays the public upside', () => {
    const base = fresh();
    const player = base.squad[0]!;
    const s = pending(base, 'captainFuming');
    const ev = s.eventDeck.pending[0]!;
    const due = eventsTick({ ...s, week: 2 });
    expect(due.state.reputation).toBe(s.reputation);
    expect(due.state.squad[0]!.morale).toBe(clampMorale(player.morale + 10));
    expect(due.state.squad.slice(1)).toEqual(s.squad.slice(1));
    expect(due.state.squad[0]!.suspendedWeeks).toBe(player.suspendedWeeks);
    expect(due.news[0]!.text).toContain('No answer');

    // The same pending card can produce a clean clip (seed 0) or a league charge (seed 7).
    const film = (rng: number) => resolveEvent({ ...s, eventDeck: { ...s.eventDeck, rng } }, ev.id, 1, 1)!;
    const clean = film(0);
    const charge = film(7);
    for (const result of [clean, charge]) {
      expect(result.state.reputation).toBe(s.reputation + 3);
      expect(result.state.squad.map(p => p.morale)).toEqual(s.squad.map(p => clampMorale(p.morale + 7)));
    }
    expect(clean.banned).toBeUndefined();
    expect(clean.news.some(n => n.text.includes('asked to borrow the bin'))).toBe(true);
    expect(charge.banned).toEqual({ name: player.name, weeks: 1, playerId: player.id });
    expect(charge.state.squad.filter(p => p.suspendedWeeks).map(p => p.id)).toEqual([player.id]);
    expect(charge.news.find(n => n.kind === 'danger')?.text).toContain('Out 1 week.');
  });

  it('trades the jet-ski subject’s morale for supporters when the club reposts the photo', () => {
    const s = pending(fresh(), 'jetSki');
    const player = s.squad[0]!;
    const keep = resolveEvent(s, 'polish', 0, 1)!;
    expect(keep.state.squad[0]!.morale).toBe(clampMorale(player.morale + 6));
    expect(keep.state.reputation).toBe(s.reputation + 1);
    const share = resolveEvent(s, 'polish', 1, 1)!;
    expect(share.state.squad[0]!.morale).toBe(clampMorale(player.morale - 4));
    expect(share.state.squad.slice(1)).toEqual(s.squad.slice(1));
    expect(share.state.reputation).toBe(s.reputation + 3);
    expect(share.banned).toBeUndefined();
    expect(share.state.eventDeck.rng).toBe(s.eventDeck.rng);
  });

  it('the karaoke news names the same player throughout and the clip can only play once', () => {
    const s = pending(fresh(), 'nightOut');
    const player = s.squad[0]!;
    const home = resolveEvent(s, 'polish', 0, 1)!;
    expect(home.news[0]!.text).toContain('strapping-tape roll');
    const film = (rng: number) => resolveEvent({ ...s, eventDeck: { ...s.eventDeck, rng } }, 'polish', 1, 1)!;
    const clean = film(0);
    expect(clean.news.some(n => n.text.includes('borrowed hat'))).toBe(true);
    expect(clean.banned).toBeUndefined();
    const risk = film(7);
    expect(risk.banned).toEqual({ name: player.name, weeks: 1, playerId: player.id });
    expect(risk.state.squad.filter(p => p.suspendedWeeks).map(p => p.id)).toEqual([player.id]);
    expect(risk.news.find(n => n.kind === 'danger')?.text).toContain(player.name);
    expect(risk.state.eventDeck.pending).toEqual([]);
    expect(risk.state.eventDeck.flags).not.toContain('nightOut');
    expect(resolveEvent(risk.state, 'polish', 1, 1)).toBeNull();
  });

  it('queues one short sponsor decision for a real incident and checks the named partner at acceptance', async () => {
    const base = await prepareLeagueCareer({ clubName: 'Test FC', seed: 7 });
    const unsponsored = pending(base, 'radioGaffe');
    expect(resolveEvent(unsponsored, 'polish', 1, 1)!.state.eventDeck.pending).toEqual([]);

    const sponsored: GameState = {
      ...base,
      facilities: [...base.facilities, { id: 'board', defId: 'sponsorBoard', x: 1, y: 1, level: 1 }],
      clubLoop: { ...base.clubLoop, sponsors: { ...base.clubLoop.sponsors, signed: ['dazzasUtes'], renewed: { dazzasUtes: base.season } } },
    };
    const source = pending(sponsored, 'radioGaffe');
    const answered = resolveEvent(source, 'polish', 1, 1)!.state;
    const [call] = answered.eventDeck.pending;
    expect(call).toMatchObject({ cardId: 'sponsorJitters', expiresAt: 2, vars: { sponsorId: 'dazzasUtes', incident: 'the breakfast-radio apology' } });
    expect(eventTextVars(answered, call!)?.sponsor).toBe("Dazza's Discount Utes");
    expect(resolveEvent(answered, 'polish', 1, 1)).toBeNull();
    expect(isEligible(cardById('sponsorJitters')!, answered, 2)).toBe(false);
    const expired = { ...answered, week: 3, competitions: { ...answered.competitions!,
      calendar: { ...answered.competitions!.calendar!, elapsedIntervals: 2 } } };
    expect(eventAvailable(expired, call!)).toBe(false);
    expect(resolveEvent(expired, call!.id, 1, 3)).toMatchObject({ state: { eventDeck: { pending: [] } }, money: [] });
    const missing = { ...answered, clubLoop: { ...answered.clubLoop, sponsors: base.clubLoop.sponsors } };
    expect(eventAvailable(missing, call!)).toBe(false);
    expect(resolveEvent(missing, call!.id, 1, 1)!.money).toEqual([]);

    const rolled = pending({ ...sponsored, eventDeck: { ...sponsored.eventDeck, rng: 7 } }, 'baliTrip');
    const incident = resolveEvent(rolled, 'polish', 0, 1)!;
    const [follow] = incident.state.eventDeck.pending;
    expect(follow).toMatchObject({ cardId: 'baliHangover', expiresAt: 2, vars: { sponsorId: 'dazzasUtes' } });
    expect(follow!.vars!.incident).toContain(incident.banned!.name);
    // The toasts are about the man the incident picked, not the card's own subject (#1645).
    const banned = incident.state.squad.find((p) => p.name === incident.banned!.name)!;
    expect(incident.banned!.playerId).toBe(banned.id);
    expect(incident.news.filter((n) => n.about).map((n) => n.about)).toEqual(incident.news.filter((n) => n.about).map(() => ({ ban: banned.id })));
    expect(incident.news.some((n) => n.about)).toBe(true);
    expect(eventAvailable({ ...incident.state, season: 2 }, follow!)).toBe(false);
    const reply = resolveEvent(incident.state, follow!.id, 1, 2, true)!;
    expect(reply.money).toEqual([]);
    expect(reply.state.eventDeck.pending).toEqual([]);
    expect(reply.news[0]!.text).toContain("Dazza's Discount Utes");
  });

  it('refunds close only the storm fixture, including after saving and loading', () => {
    const s = pending(fresh(), 'matchDayStorm');
    const fx = { round: 2, homeId: s.clubId, awayId: s.league.clubs.find((c) => c.id !== s.clubId)!.id };
    const base = { ...s, league: { ...s.league, fixtures: [fx, { ...fx, round: 3 }] } };
    const open = resolveEvent(base, 'polish', 0, 1)!.state;
    expect(homeGate(open, fx).receipts).toBeGreaterThan(0);
    expect(open.reputation).toBe(base.reputation + 1);
    const refund = resolveEvent(base, 'polish', 1, 1)!;
    expect(refund.money.map((m) => m.amount)).toEqual([-4_000]);
    expect(refund.state.reputation).toBe(base.reputation + 3);
    // The crowd closes for this match; FIN v1 fixed venue income is not another ticket-sale calculation.
    const late = resolveEvent({ ...base, week: 2 }, 'polish', 1, 2)!.state;
    const saved = new Map<string, string>();
    __setStorage({ getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => { saved.set(k, v); }, removeItem: (k) => { saved.delete(k); } });
    try {
      save(refund.state);
      const loaded = load()!;
      for (const closed of [refund.state, late, loaded]) {
        expect(homeGate(closed, fx)).toMatchObject({ attendance: 0, receipts: homeGate(open, fx).receipts, soldOut: false });
        expect(gateReceipts({ ...closed, week: 2 })).toBe(homeGate(open, fx).receipts);
        expect(gateReceipts({ ...closed, week: 3 })).toBeGreaterThan(0);
        expect(homeGate({ ...closed, season: 2 }, fx).receipts).toBeGreaterThan(0);
      }
    } finally { __setStorage(null); }
  });

  it('AI and rival sheets omit suspended starters and reserves, then restore them when eligible', () => {
    const s = fresh();
    const club = s.league.clubs.find((c) => c.squad?.length)!;
    const first = autoPick(club.squad!).starters.find((id) => id)!;
    const banned = { ...club, squad: club.squad!.map((p) => ({ ...p, suspendedWeeks: p.id === first ? 3 : 0 })) };
    for (const build of [rivalMatchSheet, rivalSheet]) {
      expect(build(club).roster!.some((p) => p.id === first)).toBe(true);
      expect(build(banned).roster!.some((p) => p.id === first)).toBe(false);
      expect(build(banned).bench?.some((p) => p.id === first) ?? false).toBe(false);
      const cleared = { ...banned, squad: banned.squad.map((p) => ({ ...p, suspendedWeeks: 0 })) };
      expect(build(cleared).roster!.some((p) => p.id === first)).toBe(true);
      const sparse = { ...club, squad: club.squad!.map((p, i) => ({ ...p, suspendedWeeks: i < 8 ? 0 : 2 })) };
      const sheet = build(sparse);
      expect(sheet.roster).toHaveLength(9);
      expect(sheet.roster!.some((p) => sparse.squad.some((q) => q.id === p.id && q.suspendedWeeks > 0))).toBe(false);
    }
  });
});
