import { createLegacyGame } from '../helpers/legacyGame';
// tests/systems/fixtures.test.ts — fixture completeness/no-dupes/no self-play,
// ladder math + tie-breaks, cheap-sim determinism, finals bracket. See BAK-184.
import { describe, it, expect, beforeEach } from 'vitest';
import {
  generateFixtures,
  applyResult,
  getCurrentFixture,
  simulateRivalRound,
  runFinals,
  ensureFinalsRound,
  cheapSimScore,
  CHEAP,
  sortLadder,
  emptyLadder,
  ladderPosition,
  initLeague,
  registerFixturesSystem,
  PLAYER_ID,
  FIXTURES_PER_ROUND,
  LEAGUE_SIZE,
  PREMIERSHIP_REP_BONUS,
} from '../../src/systems/fixtures';
import { RIVAL_CLUBS } from '../../src/data/league';
import { createNewGame, getState, setState, type Fixture, type LadderRow, type RivalClub, type GameState } from '../../src/core/state';
import { makeRng } from '../../src/utils/rng';
import { NINES } from '../../src/match/league/rules';
import { bus } from '../../src/core/events';
import { SEASON_ROUNDS, LEAGUE } from '../../src/config';
import { advanceWeek, advanceWeeks, clearTickHooks, clearSeasonHooks } from '../../src/core/time';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';

beforeEach(() => {
  bus.clear();
  clearTickHooks();
  clearSeasonHooks();
});

const ids16 = (): string[] => [PLAYER_ID, ...RIVAL_CLUBS.map((c) => c.id)];

// ── RIVAL_CLUBS data ──────────────────────────────────────────────────────────

describe('RIVAL_CLUBS data', () => {
  it('has 15 entries with strength in 42..70 around the league mean and two hex colours', () => {
    expect(RIVAL_CLUBS).toHaveLength(15);
    const mean = RIVAL_CLUBS.reduce((t, c) => t + c.strength, 0) / RIVAL_CLUBS.length;
    expect(Math.abs(mean - LEAGUE.MEAN)).toBeLessThan(1.5);
    for (const c of RIVAL_CLUBS) {
      expect(c.strength).toBeGreaterThanOrEqual(42);
      expect(c.strength).toBeLessThanOrEqual(70);
      expect(c.colors).toHaveLength(2);
      for (const hex of c.colors) expect(hex).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(c.id.startsWith('rival-')).toBe(true);
    }
  });

  it('has unique ids and names, none matching the player id', () => {
    const idSet = new Set(RIVAL_CLUBS.map((c) => c.id));
    const nameSet = new Set(RIVAL_CLUBS.map((c) => c.name));
    expect(idSet.size).toBe(15);
    expect(nameSet.size).toBe(15);
    expect(idSet.has(PLAYER_ID)).toBe(false);
  });
});

// ── generateFixtures ──────────────────────────────────────────────────────────

describe('generateFixtures', () => {
  const ids = ids16();
  const fixtures = generateFixtures(ids, makeRng(1));

  it('yields SEASON_ROUNDS rounds of 8 fixtures (192 total)', () => {
    expect(fixtures).toHaveLength(SEASON_ROUNDS * FIXTURES_PER_ROUND);
    for (let r = 1; r <= SEASON_ROUNDS; r++) {
      const round = fixtures.filter((f) => f.round === r);
      expect(round).toHaveLength(FIXTURES_PER_ROUND);
    }
  });

  it('has no self-fixtures and no club twice in a round', () => {
    for (let r = 1; r <= SEASON_ROUNDS; r++) {
      const round = fixtures.filter((f) => f.round === r);
      const seen = new Set<string>();
      for (const f of round) {
        expect(f.homeId).not.toBe(f.awayId);
        expect(seen.has(f.homeId)).toBe(false);
        expect(seen.has(f.awayId)).toBe(false);
        seen.add(f.homeId);
        seen.add(f.awayId);
      }
      expect(seen.size).toBe(LEAGUE_SIZE);
    }
  });

  it('every pair of clubs meets at least once; mirrored pairs meet twice', () => {
    // 24 rounds for 16 clubs is NOT a full double round-robin (that needs 30).
    // Per the spec detail: 15 base rounds (single round-robin) + 9 mirrored
    // rounds → the base rounds 1..9 pairings meet twice, the rest once. So every
    // one of the C(16,2)=120 pairs appears, with count 1 or 2, and exactly the
    // mirrored count meet twice.
    const count = new Map<string, number>();
    const key = (a: string, b: string): string => [a, b].sort().join('|');
    for (const f of fixtures) count.set(key(f.homeId, f.awayId), (count.get(key(f.homeId, f.awayId)) ?? 0) + 1);
    expect(count.size).toBe((LEAGUE_SIZE * (LEAGUE_SIZE - 1)) / 2); // all 120 pairs present
    for (const n of count.values()) expect(n === 1 || n === 2).toBe(true);
    // Mirrored rounds = SEASON_ROUNDS - (LEAGUE_SIZE - 1) = 9 → 9×8 = 72 pairs twice.
    const mirroredPairs = (SEASON_ROUNDS - (LEAGUE_SIZE - 1)) * FIXTURES_PER_ROUND;
    const twice = [...count.values()].filter((n) => n === 2).length;
    expect(twice).toBe(mirroredPairs);
  });

  it('every club plays exactly SEASON_ROUNDS games (one per round)', () => {
    const games = new Map<string, number>();
    for (const f of fixtures) {
      games.set(f.homeId, (games.get(f.homeId) ?? 0) + 1);
      games.set(f.awayId, (games.get(f.awayId) ?? 0) + 1);
    }
    expect(games.size).toBe(LEAGUE_SIZE);
    for (const n of games.values()) expect(n).toBe(SEASON_ROUNDS);
  });

  it('mirrored pairings appear once at each venue', () => {
    // The 9 mirrored rounds (16..24) flip the venues of rounds 1..9.
    const orderedCount = new Map<string, number>();
    for (const f of fixtures) {
      const k = `${f.homeId}>${f.awayId}`;
      orderedCount.set(k, (orderedCount.get(k) ?? 0) + 1);
    }
    // For the 9 mirrored base rounds, the exact reverse ordered pair exists.
    for (let r = 1; r <= SEASON_ROUNDS - (LEAGUE_SIZE - 1); r++) {
      for (const f of fixtures.filter((x) => x.round === r)) {
        expect(orderedCount.get(`${f.awayId}>${f.homeId}`)).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('is deterministic given the same rng seed', () => {
    const a = generateFixtures(ids, makeRng(99));
    const b = generateFixtures(ids, makeRng(99));
    expect(a).toEqual(b);
  });

  it('covers all pairings and stays structurally valid for any input ordering', () => {
    // Which specific pairs meet twice depends on the rotation order (input
    // ordering), so counts differ; but the coverage SET (all 120 pairs) and the
    // per-round structural guarantees must hold regardless of ordering.
    const shuffled = makeRng(7).shuffle(ids);
    const alt = generateFixtures(shuffled, makeRng(1));
    const key = (a: string, b: string): string => [a, b].sort().join('|');
    const pairSet = (fx: Fixture[]): Set<string> => new Set(fx.map((f) => key(f.homeId, f.awayId)));
    expect(alt).toHaveLength(SEASON_ROUNDS * FIXTURES_PER_ROUND);
    expect(pairSet(alt).size).toBe((LEAGUE_SIZE * (LEAGUE_SIZE - 1)) / 2);
    expect(pairSet(alt)).toEqual(pairSet(fixtures));
    // No self-fixtures / no club twice in a round, for the shuffled ordering too.
    for (let r = 1; r <= SEASON_ROUNDS; r++) {
      const seen = new Set<string>();
      for (const f of alt.filter((x) => x.round === r)) {
        expect(f.homeId).not.toBe(f.awayId);
        expect(seen.has(f.homeId)).toBe(false);
        expect(seen.has(f.awayId)).toBe(false);
        seen.add(f.homeId);
        seen.add(f.awayId);
      }
    }
  });

  it('throws on odd club counts', () => {
    expect(() => generateFixtures(['a', 'b', 'c'], makeRng(1))).toThrow();
  });
});

// ── applyResult / ladder math ─────────────────────────────────────────────────

function stateWithLadder(rows: LadderRow[]): GameState {
  createLegacyGame('Tester', 42);
  setState({ league: { clubs: [], fixtures: [{ round: 1, homeId: 'a', awayId: 'b' }], ladder: rows } });
  return getState();
}

describe('applyResult — points & re-sort', () => {
  it('awards 2 for a win, 0 for the loss, and accumulates PF/PA', () => {
    const s = stateWithLadder(emptyLadder(['a', 'b']));
    const fx: Fixture = { round: 1, homeId: 'a', awayId: 'b' };
    const next = applyResult(s, fx, { homeScore: 20, awayScore: 10 });
    const a = next.league.ladder.find((r) => r.clubId === 'a') as LadderRow;
    const b = next.league.ladder.find((r) => r.clubId === 'b') as LadderRow;
    expect(a.points).toBe(2);
    expect(a.wins).toBe(1);
    expect(a.played).toBe(1);
    expect(a.pointsFor).toBe(20);
    expect(a.pointsAgainst).toBe(10);
    expect(b.points).toBe(0);
    expect(b.losses).toBe(1);
    expect(b.pointsFor).toBe(10);
    expect(b.pointsAgainst).toBe(20);
  });

  it('awards 1 each for a draw', () => {
    const s = stateWithLadder(emptyLadder(['a', 'b']));
    const next = applyResult(s, { round: 1, homeId: 'a', awayId: 'b' }, { homeScore: 12, awayScore: 12 });
    expect(next.league.ladder.every((r) => r.points === 1 && r.draws === 1)).toBe(true);
  });

  it('does not mutate the input state or ladder', () => {
    const s = stateWithLadder(emptyLadder(['a', 'b']));
    const before = JSON.parse(JSON.stringify(s.league.ladder));
    applyResult(s, { round: 1, homeId: 'a', awayId: 'b' }, { homeScore: 20, awayScore: 10 });
    expect(s.league.ladder).toEqual(before);
  });

  it('stamps the result onto the matching fixture', () => {
    createLegacyGame('Tester', 42);
    const fx: Fixture = { round: 3, homeId: 'a', awayId: 'b' };
    setState({ league: { clubs: [], fixtures: [fx], ladder: emptyLadder(['a', 'b']) } });
    const next = applyResult(getState(), fx, { homeScore: 8, awayScore: 4 });
    expect(next.league.fixtures[0]?.result).toEqual({ homeScore: 8, awayScore: 4 });
  });

  it('sorts by points, then diff, then PF, then clubId', () => {
    // Construct rows that force each tie-break.
    const rows: LadderRow[] = [
      { clubId: 'lowpts', played: 1, wins: 0, draws: 0, losses: 1, pointsFor: 100, pointsAgainst: 0, points: 0 },
      { clubId: 'samePtsBigDiff', played: 1, wins: 1, draws: 0, losses: 0, pointsFor: 30, pointsAgainst: 0, points: 2 },
      { clubId: 'samePtsSmallDiff', played: 1, wins: 1, draws: 0, losses: 0, pointsFor: 10, pointsAgainst: 5, points: 2 },
      { clubId: 'samePtsSameDiffLowPF', played: 1, wins: 1, draws: 0, losses: 0, pointsFor: 5, pointsAgainst: 0, points: 2 },
      { clubId: 'samePtsSameDiffHighPF', played: 1, wins: 1, draws: 0, losses: 0, pointsFor: 20, pointsAgainst: 15, points: 2 },
    ];
    const sorted = sortLadder(rows).map((r) => r.clubId);
    expect(sorted[0]).toBe('samePtsBigDiff'); // diff +30
    // Next two both diff +5, break by PF: high PF (20) before low PF (5).
    expect(sorted.indexOf('samePtsSameDiffHighPF')).toBeLessThan(sorted.indexOf('samePtsSameDiffLowPF'));
    expect(sorted[sorted.length - 1]).toBe('lowpts'); // 0 points last
  });

  it('sortLadder is order-independent (stable & total)', () => {
    const rows = emptyLadder(['a', 'b', 'c', 'd']);
    rows[0]!.points = 4;
    rows[2]!.points = 4; // a and c tie on points & diff → clubId break: a before c
    const s1 = sortLadder(rows).map((r) => r.clubId);
    const s2 = sortLadder(rows.slice().reverse()).map((r) => r.clubId);
    expect(s1).toEqual(s2);
    expect(s1.indexOf('a')).toBeLessThan(s1.indexOf('c'));
  });
});

// ── getCurrentFixture ─────────────────────────────────────────────────────────

describe('getCurrentFixture', () => {
  it('returns the player fixture for the current week', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    setState({ week: 5 });
    const fx = getCurrentFixture(getState(), PLAYER_ID);
    expect(fx).toBeDefined();
    expect(fx!.round).toBe(5);
    expect(fx!.homeId === PLAYER_ID || fx!.awayId === PLAYER_ID).toBe(true);
  });

  it('returns undefined in finals weeks when the player has no tie', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    setState({ week: SEASON_ROUNDS + 1 });
    // No QF fixtures generated yet / player not in bracket → no fixture.
    expect(getCurrentFixture(getState(), PLAYER_ID)).toBeUndefined();
  });

  it('returns the player finals fixture when one exists for the week', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    const fx: Fixture = {
      round: SEASON_ROUNDS + 1,
      homeId: PLAYER_ID,
      awayId: 'rival-reapers',
    };
    setState({
      week: SEASON_ROUNDS + 1,
      league: { ...getState().league, fixtures: [...getState().league.fixtures, fx] },
    });
    expect(getCurrentFixture(getState(), PLAYER_ID)).toEqual(fx);
  });
});

// ── cheapSimScore / simulateRivalRound determinism ────────────────────────────

describe('cheapSimScore', () => {
  const strong: RivalClub = { id: 'x', name: 'X', colors: ['#000000', '#ffffff'], strength: 85 };
  const weak: RivalClub = { id: 'y', name: 'Y', colors: ['#000000', '#ffffff'], strength: 35 };

  it('is deterministic for a given seed', () => {
    const a = cheapSimScore(strong, weak, makeRng(3));
    const b = cheapSimScore(strong, weak, makeRng(3));
    expect(a).toEqual(b);
  });

  it('never returns negative scores', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = cheapSimScore(weak, strong, makeRng(seed));
      expect(r.homeScore).toBeGreaterThanOrEqual(0);
      expect(r.awayScore).toBeGreaterThanOrEqual(0);
    }
  });

  it('the stronger side wins on average', () => {
    let strongWins = 0;
    const N = 400;
    for (let seed = 0; seed < N; seed++) {
      const r = cheapSimScore(strong, weak, makeRng(seed));
      if (r.homeScore > r.awayScore) strongWins++;
    }
    expect(strongWins / N).toBeGreaterThan(0.6);
  });
  it('scores at the live sim’s rate (N9.2): about 30 per fourteen minutes, margin 10, no home edge, 75% at a 25-point gap', () => {
    const club = (id: string, strength: number): RivalClub => ({ id, name: id, colors: ['#000000', '#ffffff'], strength });
    const N = 3000;
    let points = 0;
    let margin = 0;
    let homeWins = 0;
    let strongWins = 0;
    for (let seed = 0; seed < N; seed++) {
      const even = cheapSimScore(club('a', 55), club('b', 55), makeRng(seed));
      points += even.homeScore + even.awayScore;
      margin += Math.abs(even.homeScore - even.awayScore);
      if (even.homeScore > even.awayScore) homeWins++;
      const gap = cheapSimScore(club('w', 45), club('s', 70), makeRng(seed + N));
      if (gap.awayScore > gap.homeScore) strongWins++;
    }
    // Preserve the historical rate bands while the actual cheap scores follow the short default.
    const durationScale = NINES.halfMinutes / 7;
    expect(points / N / durationScale).toBeGreaterThan(27);
    expect(points / N / durationScale).toBeLessThan(33);
    expect(margin / N / durationScale).toBeGreaterThan(8);
    expect(margin / N / durationScale).toBeLessThan(12);
    expect(homeWins / N).toBeGreaterThan(0.44);
    expect(homeWins / N).toBeLessThan(0.53);
    expect(strongWins / N).toBeGreaterThan(0.68);
    expect(strongWins / N).toBeLessThan(0.84);
  });
});

// Golden point on the cheap sim (N9.4): a level league round goes to the side ahead before rounding.
describe('cheapSimScore golden point', () => {
  const club = (id: string, strength: number): RivalClub => ({ id, name: id, colors: ['#000000', '#ffffff'], strength });
  /** The two scores before rounding, from the same two dice in the same order. */
  const raw = (home: RivalClub, away: RivalClub, seed: number): [number, number] => {
    const rng = makeRng(seed);
    const duration = NINES.halfMinutes / 7;
    const h = (CHEAP.base + (home.strength - away.strength) * CHEAP.gap + CHEAP.home + rng.int(0, CHEAP.spread)) * duration;
    const a = (CHEAP.base + (away.strength - home.strength) * CHEAP.gap + rng.int(0, CHEAP.spread)) * duration;
    return [h, a];
  };

  it('settles a level score by a field goal to the side ahead before rounding, with no extra dice', () => {
    let settled = 0, stillLevel = 0, unchanged = 0;
    for (const [hs, as] of [[55, 55], [50, 62], [70, 48], [60, 61]] as const) {
      const home = club('h', hs), away = club('a', as);
      for (let seed = 0; seed < 2000; seed++) {
        const offRng = makeRng(seed), onRng = makeRng(seed);
        const off = cheapSimScore(home, away, offRng);
        const on = cheapSimScore(home, away, onRng, true);
        expect(onRng.state()).toBe(offRng.state());
        const [h, a] = raw(home, away, seed);
        if (off.homeScore !== off.awayScore) {
          expect(on).toEqual(off);
          unchanged++;
        } else if (h === a) {
          expect(on).toEqual(off);
          stillLevel++;
        } else {
          const homeWins = h > a;
          expect(on).toEqual(homeWins
            ? { homeScore: off.homeScore + NINES.fieldGoalPoints, awayScore: off.awayScore }
            : { homeScore: off.homeScore, awayScore: off.awayScore + NINES.fieldGoalPoints });
          expect(Math.abs(on.homeScore - on.awayScore)).toBe(1);
          settled++;
        }
      }
    }
    expect(settled).toBeGreaterThan(100);
    expect(stillLevel).toBeGreaterThan(0);
    expect(unchanged).toBeGreaterThan(settled);
  });
});

/** The scores the round's rival fixtures get, replayed from `seed` in fixture order. */
function replayRound(state: GameState, round: number, seed: number, goldenPoint: boolean): { homeScore: number; awayScore: number }[] {
  const rng = makeRng(seed);
  const byId = new Map(state.league.clubs.map((c) => [c.id, c] as const));
  return state.league.fixtures
    .filter((f) => f.round === round && !f.result && f.homeId !== PLAYER_ID && f.awayId !== PLAYER_ID)
    .map((f) => cheapSimScore(byId.get(f.homeId)!, byId.get(f.awayId)!, rng, goldenPoint));
}

const roundScores = (state: GameState, round: number) => state.league.fixtures
  .filter((f) => f.round === round && f.homeId !== PLAYER_ID && f.awayId !== PLAYER_ID)
  .map((f) => f.result);

describe('simulateRivalRound golden point (N9.4)', () => {
  it('a league round plays golden point; a trial can end level; a final keeps its scores', () => {
    let levelBefore = 0, trialLevel = 0;
    for (let seed = 0; seed < 60; seed++) {
      createLegacyGame('Tester', 42);
      initLeague(getState());
      setState({ week: 1 });
      const league = getState();
      expect(roundScores(simulateRivalRound(league, makeRng(seed)), 1)).toEqual(replayRound(league, 1, seed, true));
      levelBefore += replayRound(league, 1, seed, false).filter((r) => r.homeScore === r.awayScore).length;

      createNewGame('Tester', 42);
      initLeague(getState());
      const trial = getState();
      expect(trial.preseason).toBe(1);
      const trials = roundScores(simulateRivalRound(trial, makeRng(seed)), -1);
      expect(trials).toEqual(replayRound(trial, -1, seed, false));
      trialLevel += trials.filter((r) => r!.homeScore === r!.awayScore).length;

      createLegacyGame('Tester', 42);
      initLeague(getState());
      const s = getState();
      const [a, b] = s.league.clubs.filter((c) => c.id !== PLAYER_ID);
      setState({ week: SEASON_ROUNDS + 1, league: { ...s.league, fixtures: [...s.league.fixtures, { round: SEASON_ROUNDS + 1, homeId: a!.id, awayId: b!.id }] } });
      const final = getState();
      expect(roundScores(simulateRivalRound(final, makeRng(seed)), SEASON_ROUNDS + 1)).toEqual(replayRound(final, SEASON_ROUNDS + 1, seed, false));
    }
    // The cases that changed exist: rounds that were level, and trials still level.
    expect(levelBefore).toBeGreaterThan(0);
    expect(trialLevel).toBeGreaterThan(0);
  });
});

describe('simulateRivalRound', () => {
  it('is deterministic and skips player fixtures', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    setState({ week: 1 });
    const before = getState();
    const rA = simulateRivalRound(before, makeRng(5));
    const rB = simulateRivalRound(before, makeRng(5));
    expect(rA.league.ladder).toEqual(rB.league.ladder);

    // Player fixture for round 1 must remain unplayed.
    const playerFx = rA.league.fixtures.find(
      (f) => f.round === 1 && (f.homeId === PLAYER_ID || f.awayId === PLAYER_ID),
    );
    expect(playerFx?.result).toBeUndefined();
  });

  it('applies exactly the 7 rival games of the round to the ladder', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    setState({ week: 1 });
    const next = simulateRivalRound(getState(), makeRng(5));
    const totalPlayed = next.league.ladder.reduce((a, r) => a + r.played, 0);
    // 7 rival-vs-rival games → 14 club-appearances (player's game excluded).
    expect(totalPlayed).toBe(14);
    const playerRow = next.league.ladder.find((r) => r.clubId === PLAYER_ID);
    expect(playerRow?.played).toBe(0);
  });
});

// ── runFinals ─────────────────────────────────────────────────────────────────

describe('runFinals', () => {
  function ladderTop(playerRank: number): GameState {
    // Build a league where the player sits at ladder position `playerRank`.
    createLegacyGame('Tester', 42);
    initLeague(getState());
    const clubs = getState().league.clubs;
    // Give descending points so ordering is deterministic; player gets a chosen slot.
    const others = clubs.filter((c) => c.id !== PLAYER_ID);
    const rows: LadderRow[] = [];
    let pts = clubs.length * 2;
    const ordered = [...others];
    // Insert player at desired rank.
    ordered.splice(playerRank - 1, 0, clubs.find((c) => c.id === PLAYER_ID)!);
    for (const c of ordered) {
      rows.push({ clubId: c.id, played: 24, wins: pts / 2, draws: 0, losses: 24 - pts / 2, pointsFor: pts * 10, pointsAgainst: 0, points: pts });
      pts -= 2;
    }
    setState({ league: { ...getState().league, ladder: sortLadder(rows) } });
    return getState();
  }

  it('records a history entry with the player regular-season ladder position', () => {
    const s = ladderTop(3);
    const before = getState().history.length;
    const next = runFinals(s, makeRng(11));
    expect(next.history).toHaveLength(before + 1);
    expect(next.history[next.history.length - 1]!.ladderPosition).toBe(3);
  });

  it('grants +15 reputation and premiership=true when the player wins the GF', () => {
    // Player as top seed with an overwhelming cheap-sim edge is not guaranteed,
    // so scan seeds until the player (seed 1) takes the premiership.
    const s = ladderTop(1);
    let premSeed = -1;
    for (let seed = 0; seed < 500; seed++) {
      const r = runFinals(s, makeRng(seed));
      if (r.history[r.history.length - 1]!.premiership) { premSeed = seed; break; }
    }
    expect(premSeed).toBeGreaterThanOrEqual(0);
    const won = runFinals(s, makeRng(premSeed));
    expect(won.reputation).toBe(s.reputation + PREMIERSHIP_REP_BONUS);
    expect(won.history[won.history.length - 1]!.premiership).toBe(true);
  });

  it('is deterministic given the same rng seed', () => {
    const s = ladderTop(4);
    const a = runFinals(s, makeRng(21));
    const b = runFinals(s, makeRng(21));
    expect(a.history).toEqual(b.history);
    expect(a.reputation).toBe(b.reputation);
    expect(a.league.fixtures.filter((f) => f.round > SEASON_ROUNDS)).toEqual(
      b.league.fixtures.filter((f) => f.round > SEASON_ROUNDS),
    );
  });

  it('returns the state unchanged when fewer than 8 clubs', () => {
    const s = stateWithLadder(emptyLadder(['a', 'b', 'c']));
    expect(runFinals(s, makeRng(1))).toEqual(s);
  });

  it('appends QF/SF/GF fixtures and stamps results (headless path)', () => {
    const s = ladderTop(1);
    const next = runFinals(s, makeRng(7));
    const finals = next.league.fixtures.filter((f) => f.round > SEASON_ROUNDS);
    expect(finals.filter((f) => f.round === SEASON_ROUNDS + 1)).toHaveLength(4);
    expect(finals.filter((f) => f.round === SEASON_ROUNDS + 2)).toHaveLength(2);
    expect(finals.filter((f) => f.round === SEASON_ROUNDS + 3)).toHaveLength(1);
    expect(finals.every((f) => !!f.result)).toBe(true);
    // Finals must not alter regular-season ladder points.
    expect(next.league.ladder.map((r) => r.points)).toEqual(
      s.league.ladder.map((r) => r.points),
    );
  });
});

// ── Playable finals helpers (GitHub #2) ───────────────────────────────────────

describe('ensureFinalsRound / playable finals', () => {
  function ladderTop(playerRank: number): GameState {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    const clubs = getState().league.clubs;
    const others = clubs.filter((c) => c.id !== PLAYER_ID);
    const rows: LadderRow[] = [];
    let pts = clubs.length * 2;
    const ordered = [...others];
    ordered.splice(playerRank - 1, 0, clubs.find((c) => c.id === PLAYER_ID)!);
    for (const c of ordered) {
      rows.push({
        clubId: c.id, played: 24, wins: pts / 2, draws: 0, losses: 24 - pts / 2,
        pointsFor: pts * 10, pointsAgainst: 0, points: pts,
      });
      pts -= 2;
    }
    setState({ league: { ...getState().league, ladder: sortLadder(rows) } });
    return getState();
  }

  it('generates QF fixtures on week 25 from top-8 seeds', () => {
    ladderTop(1);
    setState({ week: SEASON_ROUNDS + 1 });
    const next = ensureFinalsRound(getState());
    const qf = next.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 1);
    expect(qf).toHaveLength(4);
    expect(qf.some((f) => f.homeId === PLAYER_ID || f.awayId === PLAYER_ID)).toBe(true);
  });

  it('skips the player when they finish outside the top 8', () => {
    ladderTop(9);
    setState({ week: SEASON_ROUNDS + 1 });
    const next = ensureFinalsRound(getState());
    const qf = next.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 1);
    expect(qf).toHaveLength(4);
    expect(qf.every((f) => f.homeId !== PLAYER_ID && f.awayId !== PLAYER_ID)).toBe(true);
    expect(getCurrentFixture(next, PLAYER_ID)).toBeUndefined();
  });

  it('builds SF from QF winners then GF from SF winners', () => {
    ladderTop(1);
    setState({ week: SEASON_ROUNDS + 1 });
    let s = ensureFinalsRound(getState());
    // Stamp QF results (player + rivals).
    for (const f of s.league.fixtures.filter((x) => x.round === SEASON_ROUNDS + 1)) {
      s = applyResult(s, f, { homeScore: 20, awayScore: 10 });
    }
    setState({ league: s.league, week: SEASON_ROUNDS + 2 });
    s = ensureFinalsRound(getState());
    const sf = s.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 2);
    expect(sf).toHaveLength(2);

    for (const f of sf) {
      s = applyResult(s, f, { homeScore: 18, awayScore: 12 });
    }
    setState({ league: s.league, week: SEASON_ROUNDS + 3 });
    s = ensureFinalsRound(getState());
    const gf = s.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 3);
    expect(gf).toHaveLength(1);
  });
});

// ── ladderPosition & initLeague ───────────────────────────────────────────────

describe('initLeague', () => {
  it('populates 16 clubs (player first), 192 fixtures and a zeroed ladder', () => {
    createLegacyGame('Cavehole Crushers', 42);
    const league = initLeague(getState());
    expect(league.clubs).toHaveLength(LEAGUE_SIZE);
    expect(league.clubs[0]?.id).toBe(PLAYER_ID);
    expect(league.clubs[0]?.name).toBe('Cavehole Crushers');
    expect(league.fixtures).toHaveLength(SEASON_ROUNDS * FIXTURES_PER_ROUND);
    expect(league.ladder).toHaveLength(LEAGUE_SIZE);
    expect(league.ladder.every((r) => r.played === 0 && r.points === 0)).toBe(true);
    // Committed to the store.
    expect(getState().league.clubs).toHaveLength(LEAGUE_SIZE);
  });

  it('advances the rng seed (deterministic per starting seed)', () => {
    createLegacyGame('A', 42);
    const seedBefore = getState().rngSeed;
    initLeague(getState());
    expect(getState().rngSeed).not.toBe(seedBefore);
  });
});

describe('ladderPosition', () => {
  it('is 1-based and 0 for absent clubs', () => {
    const s = stateWithLadder(sortLadder([
      { clubId: 'a', played: 1, wins: 1, draws: 0, losses: 0, pointsFor: 10, pointsAgainst: 0, points: 2 },
      { clubId: 'b', played: 1, wins: 0, draws: 0, losses: 1, pointsFor: 0, pointsAgainst: 10, points: 0 },
    ]));
    expect(ladderPosition(s, 'a')).toBe(1);
    expect(ladderPosition(s, 'b')).toBe(2);
    expect(ladderPosition(s, 'missing')).toBe(0);
  });
});

// ── registerFixturesSystem tick integration ───────────────────────────────────

describe('registerFixturesSystem', () => {
  it('rolls weather and simulates the rival round on a tick', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    setState({ week: 1 });
    registerFixturesSystem();
    advanceWeek(); // runs weather + rival sim + ladder refresh, then week -> 2
    const s = getState();
    expect(s.weather).toBeDefined();
    // Rival games for round 1 were applied (14 club-appearances).
    const totalPlayed = s.league.ladder.reduce((a, r) => a + r.played, 0);
    expect(totalPlayed).toBe(14);
    expect(s.week).toBe(2);
  });

  it('keeps the ladder sorted after a tick', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    setState({ week: 1 });
    registerFixturesSystem();
    advanceWeek();
    const ladder = getState().league.ladder;
    expect(ladder).toEqual(sortLadder(ladder));
  });
});

// ── Finals through the real tick pipeline (GitHub #2) ─────────────────────────

describe('playable finals via the week tick', () => {
  it('pre-generates each finals round, plays it, and records history at rollover', () => {
    createLegacyGame('Tester', 42);
    initLeague(getState());
    registerFixturesSystem();
    registerPlayerMatchSystem();

    advanceWeeks(SEASON_ROUNDS); // regular season done → week 25
    let s = getState();
    expect(s.week).toBe(SEASON_ROUNDS + 1);
    // QF ties exist BEFORE the player advances into week 25.
    const qf = s.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 1);
    expect(qf).toHaveLength(4);
    expect(qf.every((f) => !f.result)).toBe(true);
    const ladderBefore = s.league.ladder.map((r) => ({ ...r }));
    const posBefore = ladderPosition(s, PLAYER_ID);
    const inFinals = posBefore <= 8;
    expect(!!getCurrentFixture(s, PLAYER_ID)).toBe(inFinals);

    advanceWeeks(1); // QF played → SF generated
    s = getState();
    expect(s.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 1).every((f) => !!f.result)).toBe(true);
    expect(s.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 2)).toHaveLength(2);
    // Knockout results never touch the regular-season ladder.
    expect(s.league.ladder).toEqual(ladderBefore);

    advanceWeeks(1); // SF played → GF generated
    s = getState();
    const gf = s.league.fixtures.filter((f) => f.round === SEASON_ROUNDS + 3);
    expect(gf).toHaveLength(1);
    const gfTeams = [gf[0]!.homeId, gf[0]!.awayId];

    const ended: { premiership: boolean; ladderPosition: number }[] = [];
    bus.on('season:ended', (e) => ended.push(e));
    advanceWeeks(1); // GF played → rollover
    s = getState();
    expect(s.season).toBe(2);
    expect(s.history).toHaveLength(1);
    expect(s.history[0]!.ladderPosition).toBe(posBefore);
    if (!gfTeams.includes(PLAYER_ID)) expect(s.history[0]!.premiership).toBe(false);
    expect(ended).toEqual([{ season: 1, ladderPosition: posBefore, premiership: s.history[0]!.premiership }]);
    // New season has no finals ties yet.
    expect(s.league.fixtures.every((f) => f.round <= SEASON_ROUNDS)).toBe(true);
  }, 60_000);
});

describe('separate pre-season trials (#487)', () => {
  it('gives every club two deterministic trials against distinct rivals, one home and one away, without changing main fixtures or RNG', () => {
    for (const seed of [1, 42, 7919]) {
      const fresh = createNewGame('Trial Club', seed);
      initLeague(fresh);
      const withTrials = getState();
      const { preseason: _phase, ...legacy } = fresh;
      initLeague(legacy);
      const withoutTrials = getState();
      expect(withTrials.league.fixtures.filter((f) => f.round > 0)).toEqual(withoutTrials.league.fixtures);
      expect(withTrials.rngSeed).toBe(withoutTrials.rngSeed);
      expect(withTrials.league.clubs).toEqual(withoutTrials.league.clubs);
      for (const club of withTrials.league.clubs) {
        const trials = withTrials.league.fixtures.filter((f) => f.round <= 0 && [f.homeId, f.awayId].includes(club.id));
        expect(trials).toHaveLength(2);
        expect(trials.filter((f) => f.homeId === club.id)).toHaveLength(1);
        expect(new Set(trials.map((f) => f.homeId === club.id ? f.awayId : f.homeId)).size).toBe(2);
        expect(trials.every((f) => f.homeId !== f.awayId)).toBe(true);
      }
      initLeague(fresh);
      expect(getState().league).toEqual(withTrials.league);
    }
  });

  it('plays both trials then round 1; trials stamp scores without ladder points', () => {
    createNewGame('Trial Club', 42);
    initLeague(getState());
    registerFixturesSystem();
    registerPlayerMatchSystem();
    for (const phase of [1, 2]) {
      expect(getState().preseason).toBe(phase);
      expect(getCurrentFixture(getState(), PLAYER_ID)?.round).toBe(phase - 2);
      advanceWeeks(1);
      expect(getState().week).toBe(1);
      expect(getState().league.ladder.every((r) => r.played === 0 && r.points === 0)).toBe(true);
      expect(getState().league.fixtures.filter((f) => f.round === phase - 2).every((f) => f.result)).toBe(true);
    }
    expect(getState().preseason).toBe(0);
    expect(getCurrentFixture(getState(), PLAYER_ID)?.round).toBe(1);
    advanceWeeks(1);
    expect(getState().week).toBe(2);
    expect(getState().league.ladder.every((r) => r.played === 1)).toBe(true);
  });
});
