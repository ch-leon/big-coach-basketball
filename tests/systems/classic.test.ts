// The Concrete Classic (docs/specs/basketball-3x3.md): the day itself, what it costs, what it is
// worth, what it never touches, and the save.
import { beforeEach, describe, expect, it } from 'vitest';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { saveIfChanged, loadSlot } from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { CLASSIC, CLASSIC_STYLES, classicMen, classicPlace, validClassics, wonGame, type ClassicRun } from '../../src/data/classic';
import { classicBlock, classicOpen, playClassic, quickThree, rivalStrength, sideStrength, styleFit, type ClassicChoice } from '../../src/systems/classic';
import { classicOwner, confirmClassic } from '../../src/systems/classicCommit';
import { leagueCareerStateProblem } from '../../src/systems/leagueEntryValidation';
import { afterMatchLegs, startingLegs } from '../../src/systems/legs';
import { closeClubSpell } from '../../src/systems/playerCareer';
import { trainedSquad } from '../../src/systems/training';
import { overallRating } from '../../src/data/player';
import { makeRng } from '../../src/utils/rng';
import { playWeek as week, weekTwo } from '../helpers/classic';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const four = (s: GameState): string[] => s.squad.filter(p => !classicBlock(s, p)).slice(0, 4).map(p => p.id);
const enter = (s: GameState, men = four(s)): ClassicChoice => ({ kind: 'enter', men, style: 'fast' });
function played(s: GameState, choice = enter(s)): { state: GameState; run: ClassicRun } {
  const r = playClassic(s, choice);
  if (!r.ok || r.record.choice !== 'entered') throw Error(r.ok ? 'stayed home' : r.message);
  return { state: r.state, run: r.record };
}

describe('the score of a game', () => {
  it('is never level, ends at 21 or on the clock, and the better side wins more', () => {
    const rng = makeRng(5);
    let even = 0, strong = 0, full = 0;
    for (let i = 0; i < 4000; i++) {
      const a = quickThree(rng, 0), b = quickThree(rng, 12);
      for (const g of [a, b]) {
        expect(g.high).toBeGreaterThan(g.low);
        expect(g.high).toBeLessThanOrEqual(CLASSIC.target);
        expect(g.high).toBeGreaterThanOrEqual(13);
        expect(g.low).toBeGreaterThanOrEqual(0);
      }
      even += Number(a.won); strong += Number(b.won); full += Number(a.high === 21);
    }
    expect(even / 4000).toBeGreaterThan(0.47);
    expect(even / 4000).toBeLessThan(0.53);
    expect(strong / 4000).toBeGreaterThan(0.75);
    expect(full / 4000).toBeCloseTo(0.7, 1);
  });
  it('places run 1 to 8, one for each way the three can go', () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7].map(n => classicPlace([!(n & 4), !(n & 2), !(n & 1)]));
    expect(all).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('the style', () => {
  const man = (over: Partial<GameState['squad'][number]['stats']>, heightCm = 195) => ({ position: 'C' as const, heightCm, stats: { speed: 50, strength: 50, stamina: 50, handling: 50, shooting: 50, hoopsIQ: 50, ...over } });
  it('suits the men picked', () => {
    const big = Array.from({ length: 4 }, () => man({ strength: 80 }, 211));
    const quick = Array.from({ length: 4 }, () => man({ speed: 80, stamina: 70 }, 188));
    const best = (men: typeof big): string => [...CLASSIC_STYLES].sort((a, b) => styleFit(men, b) - styleFit(men, a))[0]!;
    expect(best(big)).toBe('inside');
    expect(best(quick)).toBe('fast');
    expect(sideStrength(big, 'inside')).toBeGreaterThan(sideStrength(big, 'fast'));
    expect(CLASSIC_STYLES.reduce((s, x) => s + styleFit(big, x), 0)).toBeCloseTo(0);
  });
  it('a starter counts for three times the sub', () => {
    const plain = man({}), star = man({ strength: 90, stamina: 90, speed: 90, hoopsIQ: 90 });
    const base = sideStrength([plain, plain, plain, plain], 'fast');
    const lead = sideStrength([star, plain, plain, plain], 'fast') - base, last = sideStrength([plain, plain, plain, star], 'fast') - base;
    expect(lead / last).toBeCloseTo(3);
  });
});

describe('the day', () => {
  let s: GameState;
  beforeEach(async () => { s = await weekTwo(); });

  it('gives three games against three clubs of the league, and pays what it says', () => {
    const { state, run } = played(s);
    const wins = run.games.filter(wonGame).length;
    expect(run.games).toHaveLength(3);
    expect(new Set(run.games.map(g => g.rivalId)).size).toBe(3);
    for (const m of run.men) {
      const before = s.squad.find(p => p.id === m.id)!, after = state.squad.find(p => p.id === m.id)!;
      const age = before.age <= 21 ? 1.5 : before.age <= 27 ? 1 : before.age <= 30 ? 0.6 : 0.25;
      expect(m.xp).toBeGreaterThanOrEqual((30 + 10 * wins) * age - 1e-6);
      expect(after.injuredWeeks).toBe(m.hurt);
      expect(startingLegs(state, after)).toBe(90);
    }
    for (const p of s.squad.filter(q => !run.men.some(m => m.id === q.id))) expect(state.squad.find(q => q.id === p.id)).toBe(p);
    expect(state.reputation - s.reputation).toBe(run.place === 1 ? 2 : 0);
    expect(playClassic(s, enter(s))).toEqual({ ok: true, state, record: run });
  });

  it('touches nothing else: no ladder, statistic, cash, or roll of the career', () => {
    const { state } = played(s);
    const { classics, squad, reputation, ...rest } = state;
    const { squad: _squad, reputation: _reputation, ...was } = s;
    expect(classics).toHaveLength(1);
    expect(reputation).toBeGreaterThanOrEqual(s.reputation);
    expect(rest).toEqual(was);
    for (const p of squad) {
      const before = s.squad.find(q => q.id === p.id)!;
      expect([p.seasonStats, p.career, p.bigGame, p.wage, p.morale]).toEqual([before.seasonStats, before.career, before.bigGame, before.wage, before.morale]);
    }
    const home = playClassic(s, { kind: 'home' });
    if (!home.ok) throw Error(home.message);
    expect(home.state).toEqual({ ...s, classics: [{ season: 1, choice: 'home' }] });
  });

  it('wins the title sometimes, and pays 60 supporters for it once', () => {
    const c = s.competitions!;
    const seen = new Set<number>();
    for (let seed = 0; seed < 60; seed++) {
      const other = { ...s, competitions: { ...c, leagueCareer: { ...c.leagueCareer!, scheduleSeed: seed } } } as GameState;
      const { state, run } = played(other);
      expect(state.reputation - s.reputation).toBe(run.place === 1 ? CLASSIC.titleReputation : 0);
      expect(run.place).toBe(classicPlace(run.games.map(wonGame)));
      seen.add(run.place);
    }
    expect(seen.has(1)).toBe(true);
    expect(seen.size).toBeGreaterThan(5);
  });

  it('is a fair field: a rival sends its bench', () => {
    for (const club of s.league.clubs.filter(c => (c.squad?.length ?? 0) >= 9)) {
      const best = [...club.squad!].map(overallRating).sort((a, b) => b - a);
      expect(rivalStrength(club)).toBeLessThan(best[0]!);
    }
  });

  it('the four miss training that week and only that week, and their legs come back after a match', () => {
    const { state, run } = played(s);
    const ids = run.men.map(m => m.id);
    expect([...classicMen(state)].sort()).toEqual([...ids].sort());
    const xp = (p: { xp?: number; level?: number }): number => (p.level ?? 1) * 100 + (p.xp ?? 0);
    for (const p of trainedSquad(state, new Set())) {
      const gained = xp(p) - xp(state.squad.find(q => q.id === p.id)!);
      if (ids.includes(p.id)) expect(gained).toBe(0); else expect(gained).toBeGreaterThan(0);
    }
    expect(classicMen({ ...state, week: 3 }).size).toBe(0);
    const after = afterMatchLegs(state.squad, { players: [] }, state.clubId, { season: 1, week: 4 });
    expect(after.some(p => 'classicLegs' in p)).toBe(false);
    const sold = closeClubSpell(state.squad.find(p => p.id === ids[0])!, { season: 1, week: 2 }, 'transfer');
    expect(startingLegs({ ...state, week: 4 }, sold)).toBe(100);
  });

  it('refuses the wrong men, the wrong week and a second answer', () => {
    const ids = four(s), hurt = { ...s, squad: s.squad.map(p => (p.id === ids[0] ? { ...p, injuredWeeks: 2 } : p)) };
    for (const [state, men] of [[s, ids.slice(1)], [s, [ids[0]!, ids[0]!, ids[1]!, ids[2]!]], [s, [...ids.slice(1), 'nobody']], [hurt, ids]] as const)
      expect(playClassic(state, enter(state, [...men])).ok).toBe(false);
    for (const week of [1, 3]) expect(classicOpen({ ...s, week })).toBe(false);
    expect(playClassic(played(s).state, { kind: 'home' }).ok).toBe(false);
  });

  it('saves with everything it did, plays on, and refuses a doctored record', () => {
    const owner = classicOwner();
    const result = confirmClassic(owner, enter(s));
    if (!result.ok || result.record.choice !== 'entered') throw Error('not played');
    expect(confirmClassic(owner, enter(s))).toMatchObject({ ok: false });
    const back = loadSlot(1);
    if (back.status !== 'ok') throw Error('not loaded');
    expect(back.state).toEqual(getState());
    expect(back.state.classics).toEqual([result.record]);
    week(); week();
    expect(getState().squad.some(p => p.classicLegs)).toBe(true);
    week();
    expect(getState().week).toBe(5);
    expect(getState().squad.some(p => p.classicLegs)).toBe(false);
    expect(leagueCareerStateProblem(getState())).toBeNull();
    expect(saveIfChanged(getState())).toBe(true);

    const clubs = new Set(s.league.clubs.map(c => c.id)), run = result.record;
    const ok = (v: unknown, season = 1, week = 2): boolean => validClassics(v, clubs, season, week);
    expect(ok([run])).toBe(true);
    expect(ok([{ season: 1, choice: 'home' }, { ...run, season: 2 }], 2)).toBe(true);
    for (const bad of [
      {}, [run, run], [{ ...run, season: 2 }], [{ ...run, place: run.place % 8 + 1 }], [{ ...run, style: 'zone' }], [{ ...run, extra: 1 }],
      [{ ...run, men: run.men.slice(1) }], [{ ...run, men: run.men.map(m => ({ ...m, xp: 900 })) }], [{ ...run, men: run.men.map(m => ({ ...m, id: 'a' })) }],
      [{ ...run, games: run.games.map(g => ({ ...g, them: g.us })) }], [{ ...run, games: run.games.map(g => ({ ...g, rivalId: 'player' })) }],
      [{ season: 1, choice: 'home', place: 1 }],
    ]) expect(ok(bad)).toBe(false);
    expect(ok([run], 1, 1)).toBe(false);
    const doctored = { ...getState(), classics: [{ ...run, place: run.place % 8 + 1 }] } as GameState;
    expect(leagueCareerStateProblem(doctored)).not.toBeNull();
  });

  it('a stale card changes nothing', () => {
    const owner = classicOwner();
    setState({ money: getState().money - 1 });
    const now = getState();
    expect(confirmClassic(owner, enter(now)).ok).toBe(false);
    loadState(now);
    expect(getState().classics).toBeUndefined();
  });
});
