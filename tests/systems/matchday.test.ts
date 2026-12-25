import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
// tests/systems/matchday.test.ts — player match tick: result toast timing (the
// result comes at full time from the match played on screen, BAK-207),
// SQUAD_MIN forfeit (GitHub #4), big-hit injuries applied to squad (GitHub #7),
// the difficulty's edge on the rival (N12.2).
import { describe, it, expect, beforeEach } from 'vitest';
import { bus } from '../../src/core/events';
import { getState, setState } from '../../src/core/state';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearTickHooks, clearSeasonHooks } from '../../src/core/time';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import {
  registerPlayerMatchSystem,
  forfeitResult,
  fitSquadCount,
} from '../../src/systems/matchday';
import { DIFFICULTY, FORFEIT_SCORE, PROGRESSION, SQUAD_MIN, type Difficulty } from '../../src/config';
import { generatePlayer } from '../../src/data/player';
import { makeRng } from '../../src/utils/rng';
import type { Fixture, Player } from '../../src/core/state';
import type { MatchResult, TeamSheet } from '../../src/sim/events';
import type { LiveMatchData } from '../../src/core/events';
import { playerBox } from '../helpers/result';
import { runMatch } from '../../src/match/club/match';
import { OFFICE_CALLS } from '../../src/match/club/plans';
import { LINEUP_SLOTS, autoPick, placeAt, resolveLineup, setMatchUps, swapSpots } from '../../src/systems/lineup';
import { teamSheetFromRival, teamSheetFromSquad, withRivalStyle } from '../../src/match/club/sheets';
import { hoopsSides } from '../../src/match/club/sheets';
import { homeEdge } from '../../src/systems/homeCourt';

function collect(): {
  toasts: string[];
  started: { fixture: Fixture; sim: MatchResult }[];
  stop: () => void;
} {
  const toasts: string[] = [];
  const started: { fixture: Fixture; sim: MatchResult }[] = [];
  const offs = [
    bus.on('ui:notify', ({ text }) => toasts.push(text)),
    // The match the Match scene would play: with no plan changes, runMatch on the seed.
    bus.on('match:started', ({ fixture, home, away, live }) =>
      started.push({ fixture, sim: runMatch(home, away, { seed: live.seed, ...(live.injuryRate !== undefined ? { injuryRate: live.injuryRate } : {}), ...(live.difficultyEdge ? { difficultyEdge: live.difficultyEdge } : {}) }) })),
  ];
  return { toasts, started, stop: () => offs.forEach((off) => off()) };
}

describe('player matchday result toast', () => {
  beforeEach(() => {
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
    createNewGame('Tester', 42);
    initLeague(getState());
    registerPlayerMatchSystem();
  });
  it('ignores an old watched callback after a fresh same-seed career starts the same fixture', () => {
    const c = collect(); advanceWeek(); const old = c.started[0]!;
    createNewGame('Tester',42);initLeague(getState());registerPlayerMatchSystem();advanceWeek();
    const current=c.started[1]!;const before=JSON.stringify(getState());
    bus.emit('match:finished',{fixture:old.fixture,result:old.sim});
    expect(JSON.stringify(getState())).toBe(before);
    bus.emit('match:finished',{fixture:current.fixture,result:current.sim});
    expect(getState().week).toBe(2);c.stop();
  });

  it('holds the result until playback finishes', () => {
    const c = collect();
    advanceWeek();
    expect(c.started).toHaveLength(1);
    expect(c.toasts.filter((t) => t.startsWith('Round'))).toHaveLength(0);

    const { fixture, sim } = c.started[0]!;
    const xpBefore = getState().squad.map(p => p.xp);
    expect(xpBefore.every(xp => xp === 0)).toBe(true);
    bus.emit('match:finished', { fixture, result: sim });
    expect(c.toasts.filter((t) => t.startsWith('Round'))).toHaveLength(1);

    const xpAfter = getState().squad.map(p => ({ xp: p.xp, level: p.level, points: p.unspentPoints }));
    expect(xpAfter.some(p => p.xp !== 0 || p.level !== 1)).toBe(true);
    // Only once, even if match:finished is echoed again.
    bus.emit('match:finished', { fixture, result: sim });
    expect(c.toasts.filter((t) => t.startsWith('Round'))).toHaveLength(1);
    expect(getState().squad.map(p => ({ xp: p.xp, level: p.level, points: p.unspentPoints }))).toEqual(xpAfter);
    c.stop();
  });

  it('banks match level points for the coach while "spend points myself" is on (SuperCOOKED §7 #1)', () => {
    // 55 XP: the week's trickle (+10) levels nobody, a starter's match XP (+40) does.
    setState({
      settings: { ...getState().settings, spendPointsMyself: true },
      squad: getState().squad.map(p => ({ ...p, xp: 55, level: 1, unspentPoints: 0 })),
    });
    const c = collect();
    advanceWeek();
    const { fixture, sim } = c.started[0]!;
    const before = new Map(getState().squad.map(p => [p.id, p.stats]));
    expect(getState().squad.every(p => (p.level ?? 1) === 1)).toBe(true);
    bus.emit('match:finished', { fixture, result: sim });
    const levelled = getState().squad.filter(p => (p.level ?? 1) > 1);
    expect(levelled.length).toBeGreaterThan(0);
    for (const p of levelled) {
      expect(p.unspentPoints).toBe((p.level! - 1) * PROGRESSION.POINTS_PER_LEVEL);
      expect(p.stats).toEqual(before.get(p.id));
    }
    c.stop();
  });

  it('puts the match on both clubs\' season records, once (#181)', () => {
    const c = collect(); advanceWeek();
    const { fixture, sim } = c.started[0]!;
    bus.emit('match:finished', { fixture, result: sim });
    bus.emit('match:finished', { fixture, result: sim });
    const theirs = fixture.homeId === PLAYER_ID ? fixture.awayId : fixture.homeId;
    const squads = { [PLAYER_ID]: getState().squad, [theirs]: getState().league.clubs.find(club => club.id === theirs)!.squad! };
    for (const [id, squad] of Object.entries(squads)) {
      const boxes = sim.players.filter(b => b.teamId === id && b.playerId && b.seconds > 0);
      expect(boxes.length).toBeGreaterThan(4);
      for (const b of boxes) expect(squad.find(p => p.id === b.playerId)!.seasonStats).toMatchObject({ games: 1, points: b.points, rebounds: b.rebounds });
    }
    c.stop();
  });

  it('reconciles accepted cash without applying sporting stats again on redelivery', () => {
    const c = collect(); advanceWeek();
    const { fixture, sim } = c.started[0]!;
    const before = getState();
    const accepted = { ...before.league, fixtures: before.league.fixtures.map(f => f.round === fixture.round && f.homeId === fixture.homeId && f.awayId === fixture.awayId
      ? { ...f, result: { homeScore: sim.homeScore, awayScore: sim.awayScore } } : f) };
    setState({ league: accepted });
    const squad = JSON.stringify(getState().squad);
    bus.emit('match:finished', { fixture, result: sim });
    expect(JSON.stringify(getState().squad)).toBe(squad);
    expect(getState().money).toBeGreaterThan(before.money);
    expect(getState().matchIncome.filter(r => r.receipt)).toHaveLength(1);
    const paid = getState().money;
    bus.emit('match:finished', { fixture, result: sim });
    expect(getState().money).toBe(paid);
    c.stop();
  });

  it('announces immediately when fast-forwarding (no playback)', () => {
    const c = collect();
    advanceWeeks(1);
    expect(c.started).toHaveLength(0);
    expect(getState().squad.some(p => (p.xp ?? 0) > 0 || (p.level ?? 1) > 1)).toBe(true);
    expect(c.toasts.filter((t) => t.startsWith('Round'))).toHaveLength(1);
    c.stop();
  });
});

describe('player matchday injuries (GitHub #7)', () => {
  beforeEach(() => {
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
    createNewGame('Tester', 7);
    initLeague(getState());
    registerPlayerMatchSystem();
  });

  it('uses the frozen sheet for legacy injury names and ignores IDs outside the match', () => {
    const s = getState();
    const absent = s.squad[0]!;
    const lineup = autoPick(s.squad.filter((p) => p.id !== absent.id));
    const benchId = lineup.bench[0]!;
    const name = s.squad.find((p) => p.id === benchId)!.name;
    const squad = s.squad.map((p) => p.id === absent.id ? { ...p, name } : p);
    setState({ squad, lineup });
    const c = collect();
    advanceWeek();
    const { fixture, sim } = c.started[0]!;
    setState({ lineup: { ...lineup, bench: [absent.id, ...lineup.bench.slice(1)] } });
    bus.emit('match:finished', {
      fixture,
      result: {
        ...sim,
        players: [playerBox({ teamId: PLAYER_ID, name, points: 5, seconds: 60 })],
        injuries: [
          { teamId: PLAYER_ID, playerName: name, weeks: 2 },
          { teamId: PLAYER_ID, playerId: absent.id, playerName: name, weeks: 3 },
        ],
      },
    });
    c.stop();
    expect(getState().squad.find((p) => p.id === absent.id)).toEqual(squad[0]);
    const played = getState().squad.find((p) => p.id === benchId)!;
    expect(played.injuredWeeks).toBe(2);
    expect(played.career).toMatchObject({ games: 1, points: 5 });
  });

  /** The first of these careers with an injury in the opener (revision 48; the search from 1000 took ten matches). */
  const INJURY_SEED = 1009;

  it('applies sim injuries onto squad players and notifies', () => {
    // Force high injuryRisk so a big-hit injury is likely across a few seeds.
    const boosted: Player[] = getState().squad.map((p) => ({ ...p, injuryRisk: 95, injuredWeeks: 0 }));
    setState({ squad: boosted });

    let applied = false;
    for (let attempt = 0; attempt < 40 && !applied; attempt++) {
      clearTickHooks();
      clearSeasonHooks();
      clearHeldWeek();
      createNewGame('Tester', INJURY_SEED + attempt);
      initLeague(getState());
      setState({
        squad: getState().squad.map((p) => ({ ...p, injuryRisk: 95, injuredWeeks: 0 })),
      });
      registerPlayerMatchSystem();

      const c = collect();
      advanceWeeks(1); // fast-forward: apply + notify immediately
      const injuredNow = getState().squad.filter((p) => p.injuredWeeks > 0);
      if (injuredNow.length > 0) {
        expect(c.toasts.some((t) => t.includes('injured — out'))).toBe(true);
        for (const p of injuredNow) {
          expect(p.injuredWeeks).toBeGreaterThanOrEqual(1);
          expect(p.injuredWeeks).toBeLessThanOrEqual(3);
        }
        applied = true;
      }
      c.stop();
    }
    expect(applied).toBe(true);
  }, 120_000);

  it('holds injury toasts until playback finishes (no spoilers)', () => {
    let checked = false;
    for (let attempt = 0; attempt < 40 && !checked; attempt++) {
      clearTickHooks();
      clearSeasonHooks();
      clearHeldWeek();
      createNewGame('Tester', INJURY_SEED + attempt);
      initLeague(getState());
      setState({
        squad: getState().squad.map((p) => ({ ...p, injuryRisk: 95, injuredWeeks: 0 })),
      });
      registerPlayerMatchSystem();

      const c = collect();
      advanceWeek(); // interactive: the match plays on screen
      const { fixture, sim } = c.started[0]!;
      if (sim.injuries.some((i) => i.teamId === PLAYER_ID)) {
        // Nothing is applied or announced at kick-off.
        expect(getState().squad.some((p) => p.injuredWeeks > 0)).toBe(false);
        expect(c.toasts.some((t) => t.includes('injured — out'))).toBe(false);
        bus.emit('match:finished', { fixture, result: sim });
        expect(getState().squad.some((p) => p.injuredWeeks > 0)).toBe(true);
        expect(c.toasts.some((t) => t.includes('injured — out'))).toBe(true);
        checked = true;
      }
      c.stop();
    }
    expect(checked).toBe(true);
  }, 120_000);

  it('still plays when some (not all) players are injured', () => {
    const squad = getState().squad.map((p, i) =>
      i < 3 ? { ...p, injuredWeeks: 2 } : { ...p, injuredWeeks: 0 },
    );
    setState({ squad });
    const c = collect();
    advanceWeek();
    expect(c.started).toHaveLength(1);
    c.stop();
  });
});

describe('forfeit only when nobody is fit (a short squad plays a man short)', () => {
  beforeEach(() => {
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
    bus.clear();
    createNewGame('Tester', 42);
    initLeague(getState());
    registerPlayerMatchSystem();
  });

  it('forfeitResult awards FORFEIT_SCORE to the opponent', () => {
    expect(forfeitResult({ homeId: PLAYER_ID, awayId: 'rival-x' })).toEqual({
      homeScore: 0,
      awayScore: FORFEIT_SCORE,
    });
    expect(forfeitResult({ homeId: 'rival-x', awayId: PLAYER_ID })).toEqual({
      homeScore: FORFEIT_SCORE,
      awayScore: 0,
    });
  });

  it('a short squad still plays: with 3 fit players the match starts a man short, with no forfeit (4 Dec 2026)', () => {
    const fit = Array.from({ length: 3 }, (_, i) => ({
      ...generatePlayer(makeRng(200 + i), { age: 24 }),
      id: `short${i}`,
      injuredWeeks: 0,
    }));
    setState({ squad: fit, week: 1 });
    const c = collect();
    advanceWeek();
    expect(c.toasts.some((t) => t.includes('forfeited'))).toBe(false);
    expect(c.started.length).toBeGreaterThanOrEqual(1);
    c.stop();
  });

  it('applies a loss and notifies only when nobody at all is fit (a short squad plays a man short)', () => {
    const injured = Array.from({ length: SQUAD_MIN }, (_, i) => ({
      ...generatePlayer(makeRng(i + 1), { age: 24 }),
      id: `p${i}`,
      injuredWeeks: 1,
    }));
    setState({ squad: injured, week: 1 });
    expect(fitSquadCount(getState().squad)).toBe(0);

    const c = collect();
    const beforePts = getState().league.ladder.find((r) => r.clubId === PLAYER_ID)?.points ?? 0;
    advanceWeeks(1);
    expect(c.started).toHaveLength(0);
    expect(c.toasts.some((t) => t.includes('forfeited'))).toBe(true);

    const fx = getState().league.fixtures.find(
      (f) => f.round === 1 && (f.homeId === PLAYER_ID || f.awayId === PLAYER_ID),
    );
    expect(fx?.result).toBeDefined();
    const playerHome = fx!.homeId === PLAYER_ID;
    if (playerHome) {
      expect(fx!.result).toEqual({ homeScore: 0, awayScore: FORFEIT_SCORE });
    } else {
      expect(fx!.result).toEqual({ homeScore: FORFEIT_SCORE, awayScore: 0 });
    }
    const row = getState().league.ladder.find((r) => r.clubId === PLAYER_ID)!;
    expect(row.losses).toBeGreaterThanOrEqual(1);
    expect(row.points).toBe(beforePts); // loss adds 0 pts
    c.stop();
  });
});

describe('rival rosters come from the rival squad (#74)', () => {
  beforeEach(() => {
    bus.clear();
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
  });

  it('fields the rival\'s own fit players, the same names week to week, and falls back when short', () => {
    createNewGame('Roster FC', 31);
    initLeague(getState());
    registerPlayerMatchSystem();
    const sheets: { home: { clubId: string; roster?: { name: string; id?: string }[] }; away: { clubId: string; roster?: { name: string; id?: string }[] } }[] = [];
    bus.on('match:started', ({ home, away }) => sheets.push({ home, away }));
    advanceWeek();
    const first = sheets[0]!;
    const rivalSheet = first.home.clubId === PLAYER_ID ? first.away : first.home;
    const rival = getState().league.clubs.find((c) => c.id === rivalSheet.clubId)!;
    const ids = new Set(rival.squad!.map((p) => p.id));
    expect(rivalSheet.roster!.length).toBe(5);
    for (const r of rivalSheet.roster!) expect(ids.has(r.id!)).toBe(true);
    // The week holds until full time (BAK-207): finish the match, then the next week.
    clearHeldWeek();

    // With fewer than five fit, the strength-based sheet steps in (no squad ids).
    const lg = getState().league;
    setState({
      league: { ...lg, clubs: lg.clubs.map((c) => ({ ...c, ...(c.squad ? { squad: c.squad.map((p) => ({ ...p, injuredWeeks: 5 })) } : {}) })) },
    });
    advanceWeek();
    const second = sheets[1]!;
    const rival2 = second.home.clubId === PLAYER_ID ? second.away : second.home;
    expect(rival2.roster!.every((r) => r.id === undefined)).toBe(true);
  });
});

describe('the coach’s lineup is the side that runs out (#69)', () => {
  beforeEach(() => {
    bus.clear();
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
    createNewGame('Lineup FC', 69);
    initLeague(getState());
    registerPlayerMatchSystem();
  });

  function playerSheet(c: ReturnType<typeof collectSheets>): TeamSheet {
    const first = c.sheets[0]!;
    return first.home.clubId === PLAYER_ID ? first.home : first.away;
  }
  function collectSheets(): { sheets: { home: TeamSheet; away: TeamSheet; fixture: Fixture; sim?: MatchResult }[]; toasts: string[]; stop: () => void } {
    const sheets: { home: TeamSheet; away: TeamSheet; fixture: Fixture; sim?: MatchResult }[] = [];
    const toasts: string[] = [];
    const offs = [
      // The match the Match scene would play: with no plan changes, runMatch on the seed.
      bus.on('match:started', ({ home, away, fixture, live }) => sheets.push({ home, away, fixture, sim: runMatch(home, away, { seed: live.seed, ...(live.injuryRate !== undefined ? { injuryRate: live.injuryRate } : {}), ...(live.difficultyEdge ? { difficultyEdge: live.difficultyEdge } : {}) }) })),
      bus.on('ui:notify', ({ text }) => toasts.push(text)),
    ];
    return { sheets, toasts, stop: () => offs.forEach((off) => off()) };
  }

  it('fields the five picked, in their slots, with the bench and rotation; the result credits them a game', () => {
    const s = getState();
    // Swap two starters' slots and put a bench man in at centre: the sheet must follow.
    let lineup = swapSpots(s.lineup, { kind: 'starter', slot: 1 }, { kind: 'starter', slot: 3 });
    lineup = placeAt(lineup, { kind: 'starter', slot: 4 }, lineup.bench[0]!);
    lineup = { ...lineup, rotation: 'deep' };
    setState({ lineup });
    const c = collectSheets();
    advanceWeek();
    const mine = playerSheet(c);
    expect(mine.roster!.map((r) => r.id)).toEqual(lineup.starters);
    expect(mine.roster!.map((r) => r.position)).toEqual([...LINEUP_SLOTS]);
    expect(mine.bench!.map((b) => b.id)).toEqual(lineup.bench);
    expect(mine.rotation).toBe('deep');
    // The rival's coach picks by slot too.
    const theirs = c.sheets[0]!.home.clubId === PLAYER_ID ? c.sheets[0]!.away : c.sheets[0]!.home;
    expect(theirs.roster!.map((r) => r.position)).toEqual([...LINEUP_SLOTS]);
    expect(c.toasts.some((t) => t.startsWith('Lineup:'))).toBe(false); // everyone fit: nothing to say
    bus.emit('match:finished', { fixture: c.sheets[0]!.fixture, result: c.sheets[0]!.sim! });
    const games = new Map(getState().squad.map((p) => [p.id, p.career?.games ?? 0]));
    const played = new Set(c.sheets[0]!.sim!.players.filter((p) => p.teamId === PLAYER_ID && p.seconds > 0).map((p) => p.playerId));
    for (const id of lineup.starters) expect(games.get(id!)).toBe(1);
    for (const p of getState().squad) if (!lineup.starters.includes(p.id)) expect(games.get(p.id)).toBe(played.has(p.id) ? 1 : 0);
    c.stop();
  });

  it('an injured starter is covered for the match and the news says by whom; his slot is kept', () => {
    const s = getState();
    const fbId = s.lineup.starters[0]!;
    setState({ squad: s.squad.map((p) => (p.id === fbId ? { ...p, injuredWeeks: 2 } : p)) });
    const c = collectSheets();
    advanceWeek();
    const mine = playerSheet(c);
    expect(mine.roster![0]!.id).not.toBe(fbId);
    expect(mine.roster![0]!.position).toBe('PG');
    expect(mine.roster!.map((r) => r.id)).not.toContain(fbId);
    const fb = getState().squad.find((p) => p.id === fbId)!;
    expect(c.toasts.some((t) => t === `Lineup: ${mine.roster![0]!.name} fills in at point guard for the injured ${fb.name}.`)).toBe(true);
    expect(getState().lineup.starters[0]).toBe(fbId);
    c.stop();
  });

  it('a starter who has left the club is replaced in the saved lineup', () => {
    const s = getState();
    const pfId = s.lineup.starters[3]!;
    setState({ squad: s.squad.filter((p) => p.id !== pfId) });
    const c = collectSheets();
    advanceWeek();
    const mine = playerSheet(c);
    expect(mine.roster![3]!.position).toBe('PF');
    expect(getState().lineup.starters[3]).toBe(mine.roster![3]!.id);
    expect(getState().lineup.starters).not.toContain(pfId);
    expect(getState().lineup.bench).not.toContain(mine.roster![3]!.id);
    expect(c.toasts.some((t) => t.startsWith('Lineup:') && t.includes('comes in at power forward'))).toBe(true);
    c.stop();
  });
});

describe('difficulty plays in the match: the rival’s edge (N12.2)', () => {
  beforeEach(() => {
    bus.clear();
    clearTickHooks();
    clearSeasonHooks();
    clearHeldWeek();
  });

  interface Kickoff { home: TeamSheet; away: TeamSheet; live: LiveMatchData; rival: 'home' | 'away' }
  /** Round 1 on a difficulty, as matchday hands it to the Match scene (`prep` runs on the new league first). */
  function kickoff(difficulty: Difficulty, prep?: () => void, seed = 41): Kickoff {
    createNewGame('Edge FC', seed, { difficulty });
    initLeague(getState());
    prep?.();
    registerPlayerMatchSystem();
    let k: Kickoff | null = null;
    const off = bus.on('match:started', ({ fixture, home, away, live }) => {
      k = { home, away, live, rival: fixture.homeId === PLAYER_ID ? 'away' : 'home' };
    });
    advanceWeek();
    off();
    clearHeldWeek();
    return k!;
  }
  const pick = (k: Kickoff, sheets: readonly [TeamSheet, TeamSheet], who: 'rival' | 'own'): TeamSheet =>
    sheets[(k.rival === 'home') === (who === 'rival') ? 0 : 1];

  it('the rival runs out as he is; in the match Hard’s plays stronger, Easy’s weaker, Normal’s untouched', () => {
    for (const d of ['hard', 'easy'] as const) {
      const k = kickoff(d);
      expect(k.live.difficultyEdge).toEqual({ side: k.rival, points: DIFFICULTY[d].rivalEdge });
      const theirs = pick(k, [k.home, k.away], 'rival');
      const club = getState().league.clubs.find((c) => c.id === theirs.clubId)!;
      const fit = club.squad!.filter((p) => p.injuredWeeks <= 0);
      const { calls, ...sheet } = theirs;
      expect(calls).toEqual({ ...pick(k, [k.home, k.away], 'own').calls, auto: true });
      expect(sheet).toEqual(withRivalStyle(teamSheetFromSquad(fit, club.id, club.name, club.colors, resolveLineup(autoPick(fit), fit)), club));
      const flat = hoopsSides(k.home, k.away).men, edged = hoopsSides(k.home, k.away, k.live.difficultyEdge).men;
      edged.forEach((m, i) => {
        const before = flat[i]!.sheet.stats, now = m.sheet.stats;
        if (m.side !== k.rival) expect(now).toEqual(before); // the player's side as it was
        else for (const stat of Object.keys(now) as (keyof typeof now)[]) expect(Math.sign(now[stat] - before[stat])).toBe(d === 'hard' ? 1 : -1);
      });
    }
    expect(kickoff('normal').live.difficultyEdge).toBeUndefined();
  });

  it('the home edge is on the hosts’ sheet, yours or a rival’s, and reaches the match', () => {
    const swapped = (): void => {
      const lg = getState().league;
      setState({ league: { ...lg, fixtures: lg.fixtures.map((f) => (f.round === 1 ? { ...f, homeId: f.awayId, awayId: f.homeId } : f)) } });
    };
    const hosted = [undefined, swapped].map((prep) => {
      const k = kickoff('normal', prep);
      const f = getState().league.fixtures.find((x) => x.round === 1 && (x.homeId === PLAYER_ID || x.awayId === PLAYER_ID))!;
      expect(k.home.homeEdge).toBeGreaterThan(0);
      expect(k.home.homeEdge).toBeCloseTo(homeEdge(getState(), f), 9);
      expect(k.away.homeEdge).toBeUndefined();
      const sides = hoopsSides(k.home, k.away);
      expect([sides.home.homeEdge, sides.away.homeEdge]).toEqual([k.home.homeEdge, undefined]);
      return k.rival;
    });
    expect([...hosted].sort()).toEqual(['away', 'home']);
  });

  it('who guards whom reaches the match against the club it was picked for, and no other', () => {
    const matchUps = { guards: [2, 1, 0, 3, 4], double: 0 };
    const pick = (rival: (id: string) => string) => (): void => {
      const f = getState().league.fixtures.find((x) => x.round === 1 && (x.homeId === PLAYER_ID || x.awayId === PLAYER_ID))!;
      setState({ lineup: setMatchUps(getState().lineup, rival(f.homeId === PLAYER_ID ? f.awayId : f.homeId), matchUps) });
    };
    const mine = (k: ReturnType<typeof kickoff>) => hoopsSides(k.home, k.away)[k.rival === 'home' ? 'away' : 'home'].matchUps;
    expect(mine(kickoff('normal', pick((id) => id)))).toEqual(matchUps);
    expect(mine(kickoff('normal', pick(() => 'somebody-else')))).toBeUndefined();
  });

  it('a fast-forwarded match plays with the same edge as the one on screen', () => {
    const seed = 43;
    const k = kickoff('hard', undefined, seed);
    const watched = runMatch(k.home, k.away, { seed: k.live.seed, injuryRate: k.live.injuryRate!, difficultyEdge: k.live.difficultyEdge! });
    const flat = runMatch(k.home, k.away, { seed: k.live.seed, injuryRate: k.live.injuryRate! });
    expect([watched.homeScore, watched.awayScore]).not.toEqual([flat.homeScore, flat.awayScore]); // this seed's score feels the edge
    // The same new game and week again, fast-forwarded.
    clearTickHooks();
    createNewGame('Edge FC', seed, { difficulty: 'hard' });
    initLeague(getState());
    registerPlayerMatchSystem();
    advanceWeeks(1);
    const f = getState().league.fixtures.find((x) => x.round === 1 && (x.homeId === PLAYER_ID || x.awayId === PLAYER_ID))!;
    expect(f.result).toEqual({ homeScore: watched.homeScore, awayScore: watched.awayScore });
  });

  it('a rival without five fit falls back to the strength-based sheet, unscaled, and gets the same edge on its generated players', () => {
    const k = kickoff('hard', () => {
      const lg = getState().league;
      setState({ league: { ...lg, clubs: lg.clubs.map((c) => (c.squad ? { ...c, squad: c.squad.map((p) => ({ ...p, injuredWeeks: 5 })) } : c)) } });
    });
    const theirs = pick(k, [k.home, k.away], 'rival');
    expect(theirs.roster!.every((r) => r.id === undefined)).toBe(true);
    const expected = teamSheetFromRival(getState().league.clubs.find((c) => c.id === theirs.clubId)!);
    expect(theirs).toEqual({ ...expected, calls: { ...OFFICE_CALLS[0], auto: true } });
    expect(k.live.difficultyEdge).toEqual({ side: k.rival, points: DIFFICULTY.hard.rivalEdge });
  });
});
