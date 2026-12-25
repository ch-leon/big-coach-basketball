// Promised minutes (docs/specs/basketball-club-features.md §3): the price, the judging and what it costs.
import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { createNewGame, getState, setState, type Player } from '../../src/core/state';
import { isPlayer } from '../../src/core/saveValidation';
import { IMPORT_SALARY } from '../../src/data/imports';
import { PROMISES, promiseMorale, promiseState, roleSalary, type Role } from '../../src/data/promises';
import { HOOPS } from '../../src/match/hoops/knobs';
import type { PlayerBox } from '../../src/sim/events';
import { expireEndedDeals, renewalAsk, salaryDemand } from '../../src/systems/cap';
import { renewEarly } from '../../src/systems/contracts';
import { signingFee, signPlayer } from '../../src/systems/freeagency';
import { autoPick, setRotation } from '../../src/systems/lineup';
import { nextMorale } from '../../src/systems/morale';
import { discoveredFreeAgents } from '../../src/systems/playerCareer';
import { afterMatchMinutes, benchWithPromised, keepingPromises, plannedBreaks, plannedShares, promisedNow, roleFits } from '../../src/systems/promises';

beforeEach(() => { bus.clear(); createNewGame('Promise Test', 600); });

const promised = (p: Player, promise: Role, recentMinutes?: number[]): Player =>
  ({ ...p, deal: { ...p.deal!, promise }, ...(recentMinutes ? { recentMinutes } : {}) });

describe('the price of a role', () => {
  it('a start is 8% cheaper, no promise 5% dearer, and nothing extra from a man of 21', () => {
    expect(roleSalary(40_000, 27, 'starter')).toBe(36_800);
    expect(roleSalary(40_000, 27, 'rotation')).toBe(40_000);
    expect(roleSalary(40_000, 27, 'prospect')).toBe(42_000);
    expect(roleSalary(40_000, 21, 'prospect')).toBe(40_000);
    expect(roleSalary(41_100, 27)).toBe(41_100);
  });

  it('signing in a role writes it on the deal at its price; the fee does not move', () => {
    const s = getState();
    const agent = discoveredFreeAgents(s).find((p) => !p.junior && signingFee(s, p) <= s.money)!;
    expect(signPlayer(s, agent.id, { role: 'starter' })).toMatchObject({ ok: true });
    const signed = getState().squad.find((p) => p.id === agent.id)!;
    expect(signed.deal).toMatchObject({ promise: 'starter', salary: salaryDemand(agent, 'starter') });
    expect(getState().money).toBe(s.money - signingFee(s, agent));
  });

  it('a renewal carries its own promise, and starts a clean record when it begins', () => {
    const s = getState();
    const man = promised({ ...s.squad[0]!, deal: { salary: 1000, startSeason: s.season, endSeason: s.season } }, 'rotation', [30, 30, 30]);
    setState({ squad: [man, ...s.squad.slice(1)] });
    expect(renewEarly(getState(), man.id, 'starter')).toMatchObject({ ok: true });
    const queued = getState().squad[0]!;
    expect(queued.deal).toMatchObject({ promise: 'rotation', renewal: { promise: 'starter', salary: renewalAsk(man, false, 'starter').salary } });
    const next = expireEndedDeals([queued], [], s.capAccount, s.season + 1).squad[0]!;
    expect(next.deal!.promise).toBe('starter');
    expect(next.recentMinutes).toBeUndefined();
  });

  it('a renewal that replaces a finished deal prices the old promise, then starts clean', () => {
    const s = getState();
    const man = promised({ ...s.squad[0]!, deal: { salary: 1000, startSeason: s.season, endSeason: s.season } }, 'starter', [26, 26, 26]);
    setState({ season: s.season + 1, squad: [man, ...s.squad.slice(1)] });
    expect(renewEarly(getState(), man.id, 'rotation')).toMatchObject({ ok: true });
    const next = getState().squad[0]!;
    expect(next.deal).toMatchObject({ promise: 'rotation', salary: renewalAsk(man, false, 'rotation').salary });
    expect(next.recentMinutes).toBeUndefined();
  });

  it('a broken promise makes the next deal 15% dearer', () => {
    const p = getState().squad[0]!;
    const plain = renewalAsk(p, false).salary;
    expect(renewalAsk(promised(p, 'starter', [60, 60, 60]), false).salary).toBe(plain);
    const dearer = renewalAsk(promised(p, 'starter', [30, 30, 30]), false);
    expect(dearer.salary).toBe(Math.round(plain * PROMISES.brokenAsk / 100) * 100);
    expect(dearer.why).toContain('broken promise');
  });

  it('an import, a broken promise and a role all count in one price', () => {
    const p: Player = { ...getState().squad[0]!, age: 27 };
    const plain = renewalAsk(p, false).salary;
    const sour: Player = { ...promised(p, 'starter', [30, 30, 30]), import: true };
    for (const role of ['starter', 'rotation', 'prospect'] as const) {
      const exact = plain * IMPORT_SALARY * PROMISES.brokenAsk * roleSalary(1e6, 27, role) / 1e6;
      // Each step rounds to $100.
      expect(Math.abs(renewalAsk(sour, false, role).salary - exact), role).toBeLessThanOrEqual(200);
    }
  });
});

describe('judging a promise', () => {
  it('says nothing before three matches, then judges the average', () => {
    const p = getState().squad[0]!;
    expect(promiseState(p)).toBeNull();
    expect(promiseState(promised(p, 'prospect', [0, 0, 0]))).toBeNull();
    expect(promiseState(promised(p, 'starter', [0, 0]))).toMatchObject({ state: 'early', playing: null });
    expect(promiseState(promised(p, 'starter', [40, 60, 65]))).toMatchObject({ state: 'kept', playing: 55 });
    expect(promiseState(promised(p, 'starter', [40, 60, 62]))).toMatchObject({ state: 'broken', playing: 54 });
  });

  it('is worth +1 morale a week kept and −3 broken', () => {
    const p = { ...getState().squad[0]!, morale: 50 };
    const plain = nextMorale(p, 0, 0);
    expect(nextMorale(promised(p, 'rotation', [30, 30, 30]), 0, 0) - plain).toBe(1);
    expect(nextMorale(promised(p, 'rotation', [5, 5, 5]), 0, 0) - plain).toBe(-3);
    expect(promiseMorale(promised(p, 'rotation', [5]))).toBe(0);
  });

  it('counts the matches he was there for: not hurt, banned, away or hurt in it, and fouling out is kept', () => {
    const { squad, clubId } = getState();
    const [on, sat, hurt, banned, away, went, fouled, ...rest] = squad as [Player, Player, Player, Player, Player, Player, Player, ...Player[]];
    const men = [on, sat, { ...hurt, injuredWeeks: 2 }, { ...banned, suspendedWeeks: 1 }, away, went, promised(fouled, 'starter'), ...rest];
    const box = (id: string, seconds: number, fouls = 0): PlayerBox => ({ teamId: clubId, playerId: id, seconds, fouls }) as PlayerBox;
    const players = [box(on.id, 480), box(went.id, 100), box(fouled.id, 120, HOOPS.foul.out), box('a', 480), box('b', 480), box('c', 480), box('d', 260)];
    const after = afterMatchMinutes(men, { players, injuries: [{ teamId: clubId, playerId: went.id }] as never }, clubId, new Set([away.id]));
    expect(after.slice(0, 7).map((p) => p.recentMinutes)).toEqual([[100], [0], undefined, undefined, undefined, undefined, [55]]);
  });

  it('keeps the last five', () => {
    const { squad, clubId } = getState();
    const p = { ...squad[0]!, recentMinutes: [1, 2, 3, 4, 5] };
    const players = [{ teamId: clubId, playerId: p.id, seconds: 480, fouls: 0 }, { teamId: clubId, playerId: 'x', seconds: 1920, fouls: 0 }] as PlayerBox[];
    expect(afterMatchMinutes([p], { players, injuries: [] }, clubId, new Set())[0]!.recentMinutes).toEqual([2, 3, 4, 5, 100]);
  });

  it('the save keeps a promise and its record, and refuses a made-up one', () => {
    const p = getState().squad[0]!;
    expect(isPlayer(promised(p, 'starter', [0, 100]))).toBe(true);
    expect(isPlayer({ ...p, recentMinutes: [1, 2, 3, 4, 5, 6] })).toBe(false);
    expect(isPlayer({ ...p, recentMinutes: [101] })).toBe(false);
  });
});

describe('the plan and the promises', () => {
  const side = (rotation: 'tight' | 'standard' | 'deep') => {
    const { squad } = getState();
    const lineup = setRotation(autoPick(squad), rotation);
    const today = { starters: lineup.starters.map((id) => squad.find((p) => p.id === id)!), bench: lineup.bench.map((id) => squad.find((p) => p.id === id)!) };
    const men = squad.map((p) => (lineup.starters.includes(p.id) ? promised(p, 'starter') : lineup.bench.includes(p.id) ? promised(p, 'rotation') : p));
    return { lineup, today, men };
  };

  it('Standard keeps five starters and five rotation men; Tight breaks the bench, and Deep is too close for the starters', () => {
    const breaks = (rotation: 'tight' | 'standard' | 'deep') => {
      const { lineup, today, men } = side(rotation);
      return plannedBreaks(men, plannedShares(lineup, today)).map((b) => [b.promised, b.planned]);
    };
    expect(breaks('standard')).toEqual([]);
    expect(breaks('tight')).toEqual(Array(5).fill([PROMISES.share.rotation, 19]));
    expect(breaks('deep')).toEqual(Array(5).fill([PROMISES.share.starter, 56]));
  });

  it('counts what is promised, his next deal over this one, and whether one more fits', () => {
    const { lineup, men } = side('standard');
    expect(promisedNow(men)).toEqual({ starter: 5, rotation: 5 });
    const full = { squad: men, lineup };
    expect(roleFits(full, 'starter')).toBe(false);
    expect(roleFits(full, 'rotation')).toBe(false);
    expect(roleFits(full, 'prospect')).toBe(true);
    expect(roleFits(full, 'starter', lineup.starters[0]!)).toBe(true);
    // Deep cannot safely keep a Starter, but it has minutes for a Rotation man beside him.
    const deep = { squad: men.map((p) => (p.id === lineup.starters[0] ? p : promised(p, 'prospect'))), lineup: setRotation(lineup, 'deep') };
    expect(roleFits(deep, 'rotation')).toBe(true);
    expect(roleFits(deep, 'starter')).toBe(false);
    const moving = men.map((p) => (p.id === lineup.starters[0] ? { ...p, deal: { ...p.deal!, renewal: { salary: 1, startSeason: 9, endSeason: 9, promise: 'rotation' as const } } } : p));
    expect(promisedNow(moving)).toEqual({ starter: 4, rotation: 6 });
  });

  it('Do it for me gives both men what they were promised, the starter first', () => {
    const p = getState().squad[0]!, starter = promised(p, 'starter'), rotation = promised(p, 'rotation');
    expect(keepingPromises(420, starter, rotation)).toBe(360);
    expect(keepingPromises(240, starter, null)).toBe(300);
    expect(keepingPromises(330, starter, rotation)).toBe(330);
    expect(keepingPromises(330, p, starter)).toBe(180);
    expect(keepingPromises(330, starter, starter)).toBe(300);
  });

  it('Do it for me gives a promised man the seat of the weakest one promised nothing, and starts the same five', () => {
    const { lineup, men } = side('standard');
    const spare = men.find((p) => !lineup.starters.includes(p.id) && !lineup.bench.includes(p.id))!;
    const owed = men.map((p) => (p.id === spare.id ? promised(p, 'rotation') : p));
    expect(benchWithPromised(owed, lineup)).toEqual(lineup.bench); // everyone on it was promised his place
    const free = owed.map((p) => (p.id === lineup.bench[2] || p.id === lineup.bench[4] ? promised(p, 'prospect') : p));
    const next = benchWithPromised(free, lineup);
    expect(next).toHaveLength(lineup.bench.length);
    expect(next).toContain(spare.id);
    expect(lineup.bench.filter((id) => !next.includes(id))).toHaveLength(1);
    expect([lineup.bench[2], lineup.bench[4]]).toContain(lineup.bench.find((id) => !next.includes(id)));
    expect(benchWithPromised(free.map((p) => (p.id === spare.id ? { ...p, injuredWeeks: 2 } : p)), lineup)).toEqual(lineup.bench);
  });
});
