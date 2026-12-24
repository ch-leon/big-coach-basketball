import { FACILITY_PLOTS, STADIUM_SITE } from '../../src/data/grounds';
import { FACILITY_CATALOG } from '../../src/data/facility';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  generateObjectives, generateLeagueObjectives, evaluateObjective, reviewObjectives, finalsPrize, finalsTarget,
  finalsObjectiveText,
  applyBoardReview, boardVerdictReason, ensureObjectives, registerBoardSystem, sackedSummary, sackingReason, type SeasonOutcome,
} from '../../src/systems/board';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import { createNewGame, getState, setState, type GameState, type Objective } from '../../src/core/state';
import { repairClosedSeasonTrip } from '../../src/systems/leagueTripRepair';
import { buildCompletedSeasonReview } from '../../src/systems/stats';
import { bus } from '../../src/core/events';
import { clearSeasonHooks, clearTickHooks, advanceWeeks } from '../../src/core/time';
import * as rngUtils from '../../src/utils/rng';
import { BOARD, DIFFICULTY, PRIZE, scaledMoney } from '../../src/config';

beforeEach(() => bus.clear());

const fresh = (seed = 7, rep = 40) => {
  createNewGame('Test FC', seed);
  initLeague(getState());
  setState({ reputation: rep });
  setState({ objectives: generateObjectives(getState()) });
  return getState();
};

const outcome = (over: Partial<SeasonOutcome> = {}): SeasonOutcome => ({
  ladderPosition: 5, positions: { [PLAYER_ID]: 5, 'rival-reapers': 3, 'rival-larrikins': 16 },
  finalsPlayed: 0, playedGrandFinal: false, premiership: false, ...over,
});

describe('generateObjectives', () => {
  it('scales League targets from the original 16-club policy and restricts rival and RNG to the actual field', () => {
    const s = fresh(7, 30); const ids = s.league.clubs.slice(0, 8).map(c => c.id);
    const expected = {easy: 5, normal: 5, hard: 4};
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const goals = generateLeagueObjectives({...s, settings: {...s.settings, difficulty}}, ids);
      expect(goals[0]!.target).toBe(expected[difficulty]);
      expect(goals.filter(o => o.rivalId).every(o => ids.includes(o.rivalId!))).toBe(true);
    }
    expect(generateLeagueObjectives({...s, reputation: 100}, ids)[0]!.target).toBe(2);
    const subset = {...s, league: {...s.league, clubs: s.league.clubs.filter(c => ids.includes(c.id))}};
    expect(generateLeagueObjectives(s, ids)).toEqual(generateLeagueObjectives(subset, ids));
    expect(generateObjectives(s)[0]!.target).toBe(9);
  });
  it('is deterministic and gives 2–3 objectives', () => {
    const s = fresh();
    expect(generateObjectives(s)).toEqual(generateObjectives(s));
    const n = generateObjectives(s).length;
    expect(n === 1 || n === 2).toBe(true);
    expect(generateObjectives({ ...s, reputation: 10 })).toHaveLength(1);
  });

  it('keeps the no-derby seed-7 objectives captured from main (eba6d46)', () => {
    createNewGame('Test FC', 7); initLeague(getState());
    const s = getState();
    const expected = [
      { id: 's1-finals', kind: 'finals', text: finalsObjectiveText(9), target: 9, status: 'pending' },
      { id: 's1-rival', kind: 'beatRival', target: 0, rivalId: 'rival-brumbies', status: 'pending', text: 'Finish above Innisfail Cassowaries' },
    ];
    expect(generateObjectives(s)).toEqual(expected);
    expect(generateObjectives({ ...s, home: { town: 'Unlisted' } })).toEqual(expected);
    expect(getState().rngSeed).toBe(s.rngSeed);
  });

  it('ignores legacy coordinates for both rival and build goals', () => {
    const s = fresh();
    const home = { town: 'Cairns', lat: -16.9203, lon: 145.771 };
    expect(generateObjectives({ ...s, home })).toEqual(generateObjectives(s));
    const buildSeason = Array.from({ length: 20 }, (_, i) => i + 1)
      .find(season => generateObjectives({ ...s, season }).some(o => o.kind === 'build'))!;
    expect(buildSeason).toBeDefined();
    expect(generateObjectives({ ...s, season: buildSeason, home })).toEqual(generateObjectives({ ...s, season: buildSeason }));
  });

  it('consumes the same private RNG draws with and without legacy coordinates', () => {
    const s = fresh();
    const original = rngUtils.makeRng;
    const draws: ReturnType<typeof vi.fn>[] = [];
    const spy = vi.spyOn(rngUtils, 'makeRng').mockImplementation(seed => {
      const rng = original(seed);
      const next = vi.fn(rng.next); draws.push(next);
      return { ...rng, next };
    });
    try {
      for (const reputation of [10, 30, 60]) for (const season of [1, 2, 3]) {
        generateObjectives({ ...s, reputation, season });
        generateObjectives({ ...s, reputation, season, home: { town: 'Cairns', lat: -16.92, lon: 145.77 } });
        expect(draws[draws.length - 1]!.mock.calls.length).toBe(draws[draws.length - 2]!.mock.calls.length);
        expect(draws[draws.length - 1]!.mock.calls.length).toBe(reputation < 25 ? 0 : 1);
      }
    } finally { spy.mockRestore(); }
  });

  it('scales the finals target to reputation and difficulty', () => {
    const s = fresh();
    expect(finalsTarget({ ...s, reputation: 20 })).toBeGreaterThan(finalsTarget({ ...s, reputation: 80 }));
    const at = (d: 'easy' | 'normal' | 'hard') => finalsTarget({ reputation: 50, settings: { ...s.settings, difficulty: d } });
    expect(at('easy')).toBeGreaterThan(at('normal'));
    expect(at('normal')).toBeGreaterThan(at('hard'));
  });

  it('prices two different builds instead of charging twice for the cheapest one', () => {
    const s = fresh();
    const season = Array.from({ length: 20 }, (_, i) => i + 1)
      .find(season => generateObjectives({ ...s, season }).some(o => o.kind === 'build'))!;
    expect(season).toBeDefined();
    const target = (money: number) => generateObjectives({ ...s, season, money }).find(o => o.kind === 'build')?.target;
    expect(target(7_999)).toBeUndefined();
    expect(target(8_000)).toBe(1);
    expect(target(16_000)).toBe(1);
    expect(target(17_999)).toBe(1);
    expect(target(18_000)).toBe(2);
    expect(target(500_000)).toBe(BOARD.BUILD_TARGET_EXTRA);
  });

  it('never asks a League club to build duplicates or counts upgrades as new facilities (#836)', () => {
    const s = fresh();
    const field = s.league.clubs.slice(0, 8).map(c => c.id);
    const facilities = Object.values(FACILITY_CATALOG).map(({ id }, i) => ({
      id: `f${i}`, defId: id, level: 2 as const,
      ...(id === 'grandstand' ? STADIUM_SITE : FACILITY_PLOTS[i]!),
    }));
    const full = { ...s, facilities, money: 500_000, unlocks: undefined };
    const short = { ...full, facilities: facilities.filter(f => f.defId !== 'academy') };
    const season = Array.from({ length: 20 }, (_, i) => i + 1)
      .find(season => generateLeagueObjectives({ ...short, season }, field).some(o => o.kind === 'build'))!;
    expect(season).toBeDefined();
    const build = (state: typeof s) => generateLeagueObjectives({ ...state, season }, field).find(o => o.kind === 'build');
    expect(build(short)?.target).toBe(facilities.length);
    expect(build({ ...short, money: FACILITY_CATALOG.academy.cost - 1 })).toBeUndefined();
    expect(build({ ...short, unlocks: { facilities: ['canteen'] } })).toBeUndefined();
    expect(build(full)).toBeUndefined();
    expect(build({ ...full, facilities: facilities.map(f => ({ ...f, level: 3 })) })).toBeUndefined();

    const objectives = generateLeagueObjectives({ ...full, season }, field);
    const review = reviewObjectives({ ...full, objectives, boardPatience: 1 }, outcome({ ladderPosition: 1 }));
    expect(review).toMatchObject({ missed: 0, patience: 2, sacked: false });

    // A legacy duplicate can make a thirteenth building possible at assignment.
    // Demolishing it later must not erase a genuine miss.
    const duplicate = { ...short.facilities.find(f => f.defId === 'canteen')!, ...FACILITY_PLOTS[15]!, id: 'legacy' };
    const valid = build({ ...short, facilities: [...short.facilities, duplicate] })!;
    expect(valid.target).toBe(facilities.length + 1);
    expect(reviewObjectives({ ...full, objectives: [valid] }, outcome()).missed).toBe(1);

    // Existing careers can already have last version's impossible demand.
    const stale: Objective = { id: 'old-build', kind: 'build', text: 'Have 14 facilities built', target: 14, status: 'pending' };
    expect(reviewObjectives({ ...full, objectives: [...objectives, stale], boardPatience: 1 },
      outcome({ ladderPosition: 1 }))).toEqual(review);
  });

  it('leaves out a building with no legal site even with enough money', () => {
    const s = fresh();
    const season = Array.from({ length: 20 }, (_, i) => i + 1)
      .find(season => generateObjectives({ ...s, season, money: 500_000 }).some(o => o.kind === 'build'))!;
    const state = { ...s, season, money: 500_000, unlocks: { facilities: ['grandstand' as const] } };
    expect(generateObjectives(state).find(o => o.kind === 'build')?.target).toBe(1);
    const blocked = { ...state, facilities: [{ ...STADIUM_SITE, defId: 'canteen' as const, level: 1 as const, id: 'legacy' }] };
    expect(generateObjectives(blocked).some(o => o.kind === 'build')).toBe(false);
  });

  it('may name a rival that exists in the league', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = fresh(seed, 60);
      const r = generateObjectives(s).find((o) => o.kind === 'beatRival');
      if (r) expect(s.league.clubs.some((c) => c.id === r.rivalId)).toBe(true);
    }
  });
});

describe('evaluateObjective', () => {
  const s = fresh();
  const mk = (o: Partial<Objective>): Objective => ({ id: 'x', kind: 'finals', text: '', target: 8, status: 'pending', ...o });
  it('finals', () => {
    expect(evaluateObjective(mk({}), s, outcome({ ladderPosition: 8 }))).toBe(true);
    expect(evaluateObjective(mk({}), s, outcome({ ladderPosition: 9 }))).toBe(false);
  });
  it('solvent', () => {
    expect(evaluateObjective(mk({ kind: 'solvent', target: 0 }), { ...s, money: 0 }, outcome())).toBe(true);
    expect(evaluateObjective(mk({ kind: 'solvent', target: 0 }), { ...s, money: -1 }, outcome())).toBe(false);
  });
  it('beatRival compares ladder positions', () => {
    const o = mk({ kind: 'beatRival', rivalId: 'rival-reapers' });
    expect(evaluateObjective(o, s, outcome({ ladderPosition: 2 }))).toBe(true);
    expect(evaluateObjective(o, s, outcome({ ladderPosition: 5 }))).toBe(false);
  });
  it('build', () => {
    expect(evaluateObjective(mk({ kind: 'build', target: 1 }), s, outcome())).toBe(false);
  });
  it('a grand final or the title meets the finals goal from outside the target', () => {
    const o = mk({ target: 3 });
    expect(evaluateObjective(o, s, outcome({ ladderPosition: 7 }))).toBe(false);
    expect(evaluateObjective(o, s, outcome({ ladderPosition: 7, playedGrandFinal: true }))).toBe(true);
    expect(evaluateObjective(o, s, outcome({ ladderPosition: 7, premiership: true }))).toBe(true);
    expect(evaluateObjective(o, s, outcome({ ladderPosition: 3 }))).toBe(true);
  });
});

describe('reviewObjectives', () => {
  it('missing objectives lowers patience; a clean sweep earns it back', () => {
    const s0 = fresh();
    const s = { ...s0, objectives: s0.objectives.filter((o) => o.kind !== 'build' && o.kind !== 'beatRival') };
    const bad = reviewObjectives({ ...s, money: -5, boardPatience: 3 }, outcome({ ladderPosition: 12 }));
    expect(bad.missed).toBe(1);
    expect(bad.patience).toBe(2);
    const good = reviewObjectives({ ...s, money: 5, boardPatience: 3 }, outcome({ ladderPosition: 1 }));
    expect(good.missed).toBe(0);
    expect(good.patience).toBe(4);
    expect(good.reputation).toBeGreaterThan(s.reputation);
    expect(good.grant).toBeGreaterThan(0);
  });

  it('does not sack a premier who finished outside the finals target', () => {
    const s0 = fresh();
    const s = { ...s0, boardPatience: 1, objectives: [
      { id: 'a', kind: 'finals' as const, text: 'Finish in the top 3', target: 3, status: 'pending' as const },
    ] };
    const review = reviewObjectives(s, outcome({ ladderPosition: 6, playedGrandFinal: true, premiership: true }));
    expect(review.objectives[0]!.status).toBe('met');
    expect(review.missed).toBe(0);
    expect(review.sacked).toBe(false);
    expect(review.patience).toBe(2);
  });

  it('does not sack a premier on one patience who misses another objective', () => {
    const s0 = fresh();
    const s = { ...s0, boardPatience: 1, objectives: [
      { id: 'a', kind: 'finals' as const, text: 'Finish in the top 3', target: 3, status: 'pending' as const },
      { id: 'b', kind: 'build' as const, text: 'Have 4 facilities built', target: 4, status: 'pending' as const },
    ] };
    const review = reviewObjectives(s, outcome({ ladderPosition: 6, playedGrandFinal: true, premiership: true }));
    expect(review.objectives.map(o => o.status)).toEqual(['met', 'missed']);
    expect(review.patience).toBe(0);
    expect(review.sacked).toBe(false);
  });

  it('still sacks a grand-final loser on one patience who misses another objective', () => {
    const s0 = fresh();
    const s = { ...s0, boardPatience: 1, objectives: [
      { id: 'a', kind: 'finals' as const, text: 'Finish in the top 3', target: 3, status: 'pending' as const },
      { id: 'b', kind: 'build' as const, text: 'Have 4 facilities built', target: 4, status: 'pending' as const },
    ] };
    const review = reviewObjectives(s, outcome({ ladderPosition: 6, playedGrandFinal: true }));
    expect(review.objectives.map(o => o.status)).toEqual(['met', 'missed']);
    expect(review.sacked).toBe(true);
  });
});

describe('finalsPrize', () => {
  it('pays per finals week, plus grand final and premiership bonuses', () => {
    expect(finalsPrize({ finalsPlayed: 0, playedGrandFinal: false, premiership: false })).toBe(0);
    expect(finalsPrize({ finalsPlayed: 1, playedGrandFinal: false, premiership: false })).toBe(PRIZE.PER_FINALS_WEEK);
    expect(finalsPrize({ finalsPlayed: 3, playedGrandFinal: true, premiership: true }))
      .toBe(3 * PRIZE.PER_FINALS_WEEK + PRIZE.GRAND_FINAL + PRIZE.PREMIERSHIP);
  });
});

describe('difficulty scales the prize and the grant, not the reputation', () => {
  const base = { finalsPlayed: 2, playedGrandFinal: true, premiership: false };
  const raw = finalsPrize(base);

  it.each(['easy', 'normal', 'hard'] as const)('%s pays prize × its factor and the same for a met objective', (d) => {
    createNewGame('Test FC', 3, { difficulty: d });
    initLeague(getState());
    setState({
      objectives: [{ id: 'a', kind: 'finals', text: 'top 8', target: 8, status: 'pending' }],
      money: 0,
      boardPatience: 5,
    });
    const beforeRep = getState().reputation;
    applyBoardReview(outcome({ ladderPosition: 1, ...base }));
    const after = getState();
    const factor = DIFFICULTY[d].prize;
    expect(after.money).toBe(scaledMoney(raw, factor) + scaledMoney(BOARD.GRANT_PER_MET, factor));
    expect(after.reputation - beforeRep).toBe(BOARD.REP_PER_MET);
    expect(reviewObjectives(getState(), outcome({ ladderPosition: 1 })).grant).toBe(scaledMoney(BOARD.GRANT_PER_MET, factor));
  });
});

describe('applyBoardReview / sacking', () => {
  it('pays prize money and grants on met objectives', () => {
    const s = fresh();
    setState({ objectives: [{ id: 'a', kind: 'finals', text: 'top 8', target: 8, status: 'pending' }], money: 1000 });
    applyBoardReview(outcome({ ladderPosition: 1, finalsPlayed: 3, playedGrandFinal: true, premiership: true }));
    const after = getState();
    expect(after.money).toBe(1000 + finalsPrize({ finalsPlayed: 3, playedGrandFinal: true, premiership: true }) + BOARD.GRANT_PER_MET);
    expect(after.objectives[0]!.status).toBe('met');
    expect(after.sacked).toBeUndefined();
    expect(s.season).toBe(after.season);
  });

  it('sacks the player when patience reaches zero and emits board:sacked', () => {
    fresh();
    setState({ boardPatience: 2, money: -100, season: 4 });
    setState({ objectives: [
      { id: 'a', kind: 'finals', text: 'Finish in the top 8', target: 8, status: 'pending' },
      { id: 'b', kind: 'solvent', text: 'Finish the season solvent', target: 0, status: 'pending' },
    ] });
    const seen: string[] = [];
    bus.on('board:sacked', (e) => seen.push(e.reason));
    applyBoardReview(outcome({ ladderPosition: 14 }));
    const s = getState();
    expect(s.boardPatience).toBe(0);
    expect(s.sacked?.season).toBe(3);
    expect(seen).toHaveLength(1);
    expect(sackedSummary(s).reason).toContain('top 8');
  });

  it('a premiership does not sack when another goal is missed on one patience', () => {
    fresh();
    setState({ boardPatience: 1, objectives: [
      { id: 'a', kind: 'finals', text: 'Finish in the top 3', target: 3, status: 'pending' },
      { id: 'b', kind: 'build', text: 'Have 9 facilities built', target: 9, status: 'pending' },
    ] });
    const seen: string[] = [];
    bus.on('board:sacked', (e) => seen.push(e.reason));
    applyBoardReview(outcome({ ladderPosition: 7, playedGrandFinal: true, premiership: true }));
    const s = getState();
    expect(s.sacked).toBeUndefined();
    expect(s.boardPatience).toBe(0);
    expect(s.objectives.map(o => o.status)).toEqual(['met', 'missed']);
    expect(seen).toEqual([]);
  });

  it('is not sacked while patience remains', () => {
    fresh();
    setState({ boardPatience: 5, money: -100, objectives: [
      { id: 'a', kind: 'finals', text: 't', target: 8, status: 'pending' }] });
    applyBoardReview(outcome({ ladderPosition: 14 }));
    expect(getState().boardPatience).toBe(4);
    expect(getState().sacked).toBeUndefined();
  });
});

describe('ensureObjectives', () => {
  it('fills missing objectives once the league exists', () => {
    createNewGame('X', 1);
    ensureObjectives();
    expect(getState().objectives).toHaveLength(0);
    initLeague(getState());
    ensureObjectives();
    expect(getState().objectives.length).toBeGreaterThanOrEqual(2);
  });
});

describe('season rollover integration', () => {
  it('reviews the finished season and sets fresh objectives for the next', async () => {
    const { clearTickHooks, clearSeasonHooks, advanceWeeks } = await import('../../src/core/time');
    const { registerFixturesSystem } = await import('../../src/systems/fixtures');
    const { registerPlayerMatchSystem } = await import('../../src/systems/matchday');
    const { registerBoardSystem } = await import('../../src/systems/board');
    const { WEEKS_PER_SEASON } = await import('../../src/config');
    clearTickHooks(); clearSeasonHooks();
    fresh(42);
    registerFixturesSystem(); registerPlayerMatchSystem(); registerBoardSystem();
    const first = getState().objectives.map((o) => o.id);
    expect(first.every((id) => id.startsWith('s1-'))).toBe(true);
    advanceWeeks(WEEKS_PER_SEASON + 2);
    const s = getState();
    expect(s.season).toBe(2);
    expect(s.objectives.every((o) => o.id.startsWith('s2-') && o.status === 'pending')).toBe(true);
    expect(s.boardPatience).toBeLessThanOrEqual(BOARD.MAX_PATIENCE);
  }, 120_000);
});


describe('board objectives address (#475)', () => {
  it.each([['Sam Hale', 'Sam Hale'], ['', 'Coach']])('announces season 1 to %j and keeps the name at rollover', (coachName, address) => {
    clearSeasonHooks(); clearTickHooks();
    createNewGame('Test FC', 42, { coachName });
    initLeague(getState());
    const lines: string[] = [];
    const quiet: (boolean | undefined)[] = [];
    bus.on('ui:notify', (notice) => { lines.push(notice.text); quiet.push(notice.quiet); });
    registerBoardSystem();
    expect(lines).toEqual([`${address}, here's what the board wants in our first season in the league. ${getState().objectives.map((o) => o.text).join(' · ')}.`]);
    expect(quiet).toEqual([true]); // News only while the first tutorial is teaching
    registerBoardSystem();
    expect(lines).toHaveLength(1); // loading existing goals never announces them again
    advanceWeeks(29);
    expect(lines.some((line) => line.startsWith(`${address}, the board's objectives for season 2:`))).toBe(true);
    expect(quiet).toEqual([true, false]);
    clearSeasonHooks(); clearTickHooks();
  });
});

describe('boardVerdictReason (#1776)', () => {
  const FINALS: Objective = { id: 'f', kind: 'finals', text: finalsObjectiveText(6), target: 6, status: 'pending' };
  const BUILD: Objective = { id: 'b', kind: 'build', text: 'Have 99 facilities built', target: 99, buildCapacity: 99, status: 'pending' };
  const RIVAL: Objective = { id: 'r', kind: 'beatRival', text: 'Finish above Redcliffe Reapers', target: 0, rivalId: 'rival-reapers', status: 'pending' };

  /** Judge a season through the real rules, then read the reason off the record the review saves. */
  const judge = (objectives: Objective[], patience: number, over: Partial<SeasonOutcome> = {}) => {
    const s = { ...fresh(), objectives, boardPatience: patience };
    const o = outcome(over);
    const board = reviewObjectives(s, o);
    const after = { ...s, objectives: board.objectives, boardPatience: board.patience,
      ...(board.sacked ? { sacked: { season: s.season, reason: sackingReason(board) } } : {}) };
    const review = buildCompletedSeasonReview({ season: s.season, reputation: s.reputation }, after);
    return { board, after, entry: { season: s.season, ladderPosition: o.ladderPosition, premiership: o.premiership, review } };
  };

  it('says so when every goal is met', () => {
    const { entry } = judge([FINALS], 3);
    expect(entry.review.board).toMatchObject({ missed: 0, patience: 4 });
    expect(boardVerdictReason(entry)).toBe("You met every goal the board set, so they've got nothing to grumble about.");
  });

  it('names one missed goal, how far off it was and what it cost', () => {
    expect(boardVerdictReason(judge([FINALS], 5, { ladderPosition: 9 }).entry))
      .toBe('You finished 9th, 3 places short of the top 6, which cost you a point of patience.');
    expect(boardVerdictReason(judge([FINALS], 5, { ladderPosition: 7 }).entry)).toContain('7th, 1 place short of the top 6');
    expect(boardVerdictReason(judge([{ ...FINALS, text: finalsObjectiveText(1), target: 1 }], 5, { ladderPosition: 2 }).entry)).toContain('2nd, 1 place short of top spot');
    expect(boardVerdictReason(judge([FINALS, RIVAL], 5).entry)).toBe('You ended up below Redcliffe Reapers, which cost you a point of patience.');
    expect(boardVerdictReason(judge([FINALS, BUILD], 5).entry)).toBe('You stopped short of 99 facilities, which cost you a point of patience.');
  });

  it('names every goal when several are missed', () => {
    const { board, entry } = judge([FINALS, BUILD], 5, { ladderPosition: 9 });
    expect(board.patience).toBe(3);
    expect(boardVerdictReason(entry))
      .toBe('You finished 9th, 3 places short of the top 6, and stopped short of 99 facilities, which cost you 2 points of patience.');
  });

  const SAVED = 'You stopped short of 99 facilities and the board has no patience left, but nobody sacks a title-winning coach.';
  it('credits the premiership only when the board is out of patience', () => {
    const title = { ladderPosition: 7, playedGrandFinal: true, premiership: true };
    const saved = judge([FINALS, BUILD], 1, title);
    expect(saved.board).toMatchObject({ patience: 0, sacked: false });
    expect(boardVerdictReason(saved.entry)).toBe(SAVED);
    expect(boardVerdictReason(judge([FINALS, BUILD], 4, title).entry)).toBe('You stopped short of 99 facilities, which cost you a point of patience.');
  });

  it('stays true when the trip repair (#837) takes the last patience after the board judged a title season', () => {
    const { after, entry } = judge([FINALS, BUILD], 2, { ladderPosition: 7, playedGrandFinal: true, premiership: true });
    expect(boardVerdictReason(entry)).toBe('You stopped short of 99 facilities, which cost you a point of patience.');
    const repaired = repairClosedSeasonTrip({ ...after, boardPatience: 0, history: [entry],
      eventDeck: { ...after.eventDeck, pending: [], flags: ['baliIncident'], cooldowns: { baliTrip: 9_999 } },
      competitions: { leagueCareer: { phase: 'next-season-choice' } } } as unknown as GameState);
    expect(repaired!.state.history[0]!.review!.board!.patience).toBe(0);
    expect(boardVerdictReason(repaired!.state.history[0]!)).toBe(SAVED);
  });

  it('gives a sacking the goals the sacked screen gives', () => {
    const { board, after, entry } = judge([FINALS, RIVAL, BUILD], 1, { ladderPosition: 9 });
    expect(board.sacked).toBe(true);
    expect(boardVerdictReason(entry)).toBe("The board's patience ran out after you finished 9th, 3 places short of the top 6, ended up below Redcliffe Reapers, and stopped short of 99 facilities.");
    expect(sackedSummary(after).reason).toBe("The board's patience ran out after you failed to: finish in the top 6 (the grand final or the title counts); finish above redcliffe reapers; have 99 facilities built.");
    // A goal that was met is in neither.
    const one = judge([FINALS, BUILD], 1);
    expect(boardVerdictReason(one.entry)).not.toContain('top 6');
    expect(sackedSummary(one.after).reason).not.toContain('top 6');
  });

  it('reads old wordings, falls back to the goal itself, and stays quiet with nothing to say', () => {
    const old = (text: string, ladderPosition = 10) => boardVerdictReason({ ladderPosition, premiership: false,
      review: { board: { met: 0, missed: 1, patience: 2, sacked: false, objectives: [{ text, met: false }] } } });
    expect(old('Finish in the top 8')).toContain('10th, 2 places short of the top 8');
    expect(old('Finish above Bendigo Blow-Ins, our derby rival')).toBe('You ended up below Bendigo Blow-Ins, which cost you a point of patience.');
    expect(old('Finish in the top 8', 0)).toContain("didn't finish in the top 8");
    expect(old('Finish the season with cash in the bank')).toBe("You didn't finish the season with cash in the bank, which cost you a point of patience.");
    expect(boardVerdictReason({ ladderPosition: 4, premiership: false })).toBe('');
    expect(boardVerdictReason({ ladderPosition: 4, premiership: false, review: { reputation: { from: 30, to: 31 } } })).toBe('');
  });

  it('reads the wording the board writes today', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) for (const rep of [20, 45, 80]) {
      const s = { ...fresh(seed, rep), season: seed, money: 5_000_000 };
      for (const o of generateObjectives(s)) {
        seen.add(o.kind);
        const said = boardVerdictReason({ ladderPosition: 16, premiership: false,
          review: { board: { met: 0, missed: 1, patience: 2, sacked: false, objectives: [{ text: o.text, met: false }] } } });
        expect(said, o.text).not.toContain("didn't");
      }
    }
    expect([...seen].sort()).toEqual(['beatRival', 'build', 'finals']);
  });
});
