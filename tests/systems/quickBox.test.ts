// tests/systems/quickBox.test.ts — a quick-scored fixture's box score adds up, and gives players the
// averages the match gives them (#111). `npm run quick-box` prints the full comparison.
import { describe, expect, it } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { compare, playLeagueMatches } from '../../src/match/club/quickBoxCheck';
import { quickBox } from '../../src/match/club/quickBox';
import { teamSheetFromRival } from '../../src/match/club/sheets';
import { cheapSimScore, initLeague, PLAYER_ID, simulateRivalRound } from '../../src/systems/fixtures';
import { makeRng } from '../../src/utils/rng';
import { createLegacyGame } from '../helpers/legacyGame';
import type { RivalClub } from '../../src/core/state';

const club = (id: string, strength: number): RivalClub => ({ id, name: id, colors: ['#111111', '#eeeeee'], strength });
const [home, away] = [teamSheetFromRival(club('a', 62)), teamSheetFromRival(club('b', 55))];

describe('the quick box score', () => {
  it('adds up to its score, for any score, and lists both sides whole', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const score = { homeScore: seed % 45, awayScore: (seed * 7) % 50 };
      const box = quickBox(home, away, score, seed);
      expect(box).toHaveLength(20);
      for (const [id, points] of [['a', score.homeScore], ['b', score.awayScore]] as const) {
        const men = box.filter((p) => p.teamId === id);
        const sum = (f: (p: (typeof men)[number]) => number): number => men.reduce((a, p) => a + f(p), 0);
        expect(sum((p) => p.points)).toBe(points);
        expect(sum((p) => p.assists)).toBeLessThanOrEqual(sum((p) => p.shotsMade));
        expect(Math.abs(sum((p) => p.seconds) - 5 * 480)).toBeLessThanOrEqual(5);
        expect(men.filter((p) => p.starter)).toHaveLength(5);
      }
      for (const p of box) {
        expect(p.points).toBe(2 * (p.shotsMade - p.threesMade) + 3 * p.threesMade + p.freeMade);
        expect(p.shotsTaken).toBeGreaterThanOrEqual(p.shotsMade);
        expect(p.threesTaken).toBeGreaterThanOrEqual(p.threesMade);
        expect(p.freeTaken).toBeGreaterThanOrEqual(p.freeMade);
      }
    }
    expect(quickBox(home, away, { homeScore: 30, awayScore: 28 }, 5)).toEqual(quickBox(home, away, { homeScore: 30, awayScore: 28 }, 5));
  });

  it('gives starters and bench the averages the match gives them', async () => {
    const rows = compare(await playLeagueMatches(Array.from({ length: 120 }, (_, n) => n)));
    const near = (who: string, key: string, band: number): void => {
      const r = rows.find((x) => x.who === who)!;
      expect(Math.abs(r.live[key]! - r.quick[key]!), `${who} ${key}: match ${r.live[key]!.toFixed(2)}, quick ${r.quick[key]!.toFixed(2)}`).toBeLessThanOrEqual(band);
    };
    // Bands for 120 matches, luck included; over 1,200 every one is far closer (see the PR and the spec).
    const bands = { minutes: 0.4, points: 0.8, rebounds: 0.6, assists: 0.5, steals: 0.3, blocks: 0.25 };
    for (const p of ['PG', 'SG', 'SF', 'PF', 'C']) for (const role of ['starting', 'bench']) for (const [k, band] of Object.entries(bands)) near(`${p} ${role}`, k, band);
    near('everyone', 'FG%', 3);
    near('everyone', '3PT%', 4);
    near('everyone', 'FT%', 6);
  }, 120_000);
});

describe('a round of quick scores', () => {
  it('puts a season line on every rival who played, and moves no score and no dice', () => {
    createLegacyGame('Rivals FC', 92);
    initLeague(getState());
    setState({ settings: { ...getState().settings, liveRivals: false } });
    const s = getState();
    const rng = makeRng(s.rngSeed), bare = makeRng(s.rngSeed);
    const next = simulateRivalRound(s, rng);
    const played = s.league.fixtures.filter((f) => f.round === s.week && f.homeId !== PLAYER_ID && f.awayId !== PLAYER_ID);
    expect(played.length).toBeGreaterThan(0);
    const clubOf = (state: typeof s, id: string): RivalClub => state.league.clubs.find((c) => c.id === id)!;
    for (const f of played) {
      const score = cheapSimScore(clubOf(s, f.homeId), clubOf(s, f.awayId), bare);
      expect(next.league.fixtures.find((x) => x.round === f.round && x.homeId === f.homeId)!.result).toEqual(score);
      for (const [id, points] of [[f.homeId, score.homeScore], [f.awayId, score.awayScore]] as const) {
        const men = clubOf(next, id).squad!.filter((p) => p.seasonStats);
        expect(men.reduce((a, p) => a + p.seasonStats!.points, 0)).toBe(points);
        expect(men.length).toBeGreaterThanOrEqual(8);
        expect(men.every((p) => p.seasonStats!.games === 1 && p.seasonStats!.floor![0] === 1)).toBe(true);
      }
    }
    expect(rng.state()).toBe(bare.state());
  });
});
