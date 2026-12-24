// tests/match/hoops/boxScore.test.ts — the full-time card's box score and the player of the
// match: a side's lines add up to its score and its totals over many seeds, and the rule
// for the best player holds, ties and draws included.
import { beforeAll, describe, expect, it } from 'vitest';
import { TICK_S } from '../../../src/match/core/engine';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { labSides } from '../../../src/match/hoops/sheets';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { gameScore, playerLines, playerOfMatch, shooting, THREES, type PlayerLine } from '../../../src/match/hoops/totals';
import { BOX_HEADS, boxScore, minutesText, sumLines } from '../../../src/match/hoops/view/boxScore';
import { fullTime, type FullTime } from '../../../src/match/hoops/view/cardTab';
import { bestText, TABS } from '../../../src/match/hoops/view/summary';

const SEEDS = 40;
const SIDES = ['home', 'away'] as const;

function play(seed: number): FullTime {
  const t = labSides('red', 'blue');
  const sim = new HoopsSim(t.home, t.away, seed);
  const events: HoopsEvent[] = [];
  while (!sim.finished) {
    sim.step();
    events.push(...sim.state.events);
  }
  return fullTime(sim.snapshot(), events);
}
let games: FullTime[] = [];
beforeAll(() => {
  games = Array.from({ length: SEEDS }, (_, i) => play(i + 1));
}, 120_000);

const line = (id: number, x: Partial<PlayerLine> = {}): PlayerLine => ({ ...playerLines([], [{ id, side: id < 10 ? 'home' : 'away' }])[0]!, ...x });

describe('the box score over many seeds', () => {
  it('each side\'s lines add up to the final score and to its totals', () => {
    for (const [i, g] of games.entries()) {
      for (const side of SIDES) {
        const why = `seed ${i + 1} ${side}`;
        const s = sumLines(g.lines.filter((l) => l.side === side));
        const t = g.totals[side];
        const all = shooting(t);
        const threes = shooting(t, THREES);
        expect(s.points, why).toBe(g.snap.score[side]);
        expect(s, why).toMatchObject({
          points: t.points, shotsMade: all.made, shotsTaken: all.taken, threesMade: threes.made, threesTaken: threes.taken, freeMade: t.freeMade, freeTaken: t.freeTaken,
          rebounds: t.offReb + t.defReb, assists: t.assists, steals: t.steals, blocks: t.blocks, turnovers: t.turnovers, fouls: t.fouls,
        });
        const box = boxScore(g).find((b) => b.side === side)!;
        expect(box.total[BOX_HEADS.indexOf('PTS')], why).toBe(String(g.snap.score[side]));
      }
    }
  });

  it('each line adds up in itself, and a man\'s fouls are the ones the match has against him', () => {
    for (const g of games) for (const l of g.lines) {
      expect(l.points).toBe(2 * l.shotsMade + l.threesMade + l.freeMade);
      expect(l.shotsMade).toBeLessThanOrEqual(l.shotsTaken);
      expect(l.threesTaken).toBeLessThanOrEqual(l.shotsTaken);
      expect(l.freeMade).toBeLessThanOrEqual(l.freeTaken);
      expect(l.fouls).toBe(g.snap.men[l.id]!.fouls);
    }
  });

  it('has ten rows a side, starters first, the minutes adding up to five men for the whole match', () => {
    for (const g of games) for (const b of boxScore(g)) {
      expect(b.rows.map((r) => r.starter)).toEqual([...Array(5).fill(true), ...Array(5).fill(false)]);
      for (const r of b.rows) expect([0, BOX_HEADS.length]).toContain(r.cells.length);
      const extra = g.snap.periods.home.length - HOOPS.match.quarters;
      const match = 5 * (HOOPS.match.quarters * HOOPS.clock.quarter + extra * HOOPS.clock.overtime);
      const played = g.snap.men.filter((m) => m.side === b.side).reduce((a, m) => a + m.played, 0);
      expect(Math.abs(played - match)).toBeLessThanOrEqual(5 * g.snap.periods.home.length * TICK_S + 1e-6);
    }
  });

  it('marks one player of the match, on the winning side, with no better game score beside him', () => {
    for (const g of games) {
      const { home, away } = g.snap.score;
      const marked = boxScore(g).flatMap((b) => b.rows.filter((r) => r.best).map((r) => ({ ...r, side: b.side })));
      expect(marked).toHaveLength(1);
      if (home !== away) expect(marked[0]!.side).toBe(home > away ? 'home' : 'away');
      const rivals = g.lines.filter((l) => home === away || l.side === marked[0]!.side);
      expect(gameScore(g.best)).toBe(Math.max(...rivals.map(gameScore)));
      expect(bestText(g)).toContain(marked[0]!.name);
    }
  });
});

describe('the player of the match', () => {
  it('is points, rebounds, assists and twice the steals and blocks, less the turnovers', () => {
    expect(gameScore(line(0, { points: 10, rebounds: 4, assists: 3, steals: 2, blocks: 1, turnovers: 5, fouls: 4 }))).toBe(18);
  });

  it('comes from the winners, whatever a loser did; from either side in a draw', () => {
    const lines = [line(0, { points: 12 }), line(1, { points: 8 }), line(10, { points: 30 })];
    expect(playerOfMatch(lines, { home: 50, away: 49 }).id).toBe(0);
    expect(playerOfMatch(lines, { home: 49, away: 50 }).id).toBe(10);
    expect(playerOfMatch(lines, { home: 50, away: 50 }).id).toBe(10);
  });

  it('level on game score: more points, then fewer misses, then the first listed', () => {
    const home = { home: 2, away: 0 };
    expect(playerOfMatch([line(0, { points: 8, rebounds: 4 }), line(1, { points: 12 })], home).id).toBe(1);
    expect(playerOfMatch([line(0, { points: 12, shotsMade: 6, shotsTaken: 12 }), line(1, { points: 12, shotsMade: 6, shotsTaken: 9 })], home).id).toBe(1);
    expect(playerOfMatch([line(3, { points: 12 }), line(2, { points: 12 })], home).id).toBe(2);
  });
});

describe('shots on a line', () => {
  it('a shot he was fouled on counts only when it goes in; free throws are kept apart', () => {
    const base = { tick: 1, side: 'home' as const, man: 0, text: '' };
    const events: HoopsEvent[] = [
      { ...base, kind: 'shot', zone: 'three', points: 3, fouled: true },
      { ...base, kind: 'miss', zone: 'three', points: 3, fouled: true },
      { ...base, kind: 'miss', points: 1, free: { n: 1, of: 3 } },
      { ...base, kind: 'make', points: 1, free: { n: 2, of: 3 } },
      { ...base, kind: 'shot', zone: 'corner', points: 3, fouled: true },
      { ...base, kind: 'make', zone: 'corner', points: 3, fouled: true },
      { ...base, kind: 'shot', zone: 'rim', points: 2 },
    ];
    expect(playerLines(events, [{ id: 0, side: 'home' }])[0]).toMatchObject({ points: 4, shotsMade: 1, shotsTaken: 2, threesMade: 1, threesTaken: 1, freeMade: 1, freeTaken: 2 });
  });
});

describe('the card', () => {
  it('writes minutes as a clock, and says so when a man never got on', () => {
    expect([0, 59.6, 384].map(minutesText)).toEqual(['0:00', '1:00', '6:24']);
    const g = games[0]!;
    const snap = { ...g.snap, men: g.snap.men.map((m) => (m.id === 9 ? { ...m, played: 0 } : m)) };
    expect(boxScore({ ...g, snap })[0]!.rows[9]!.cells).toEqual([]);
  });

  it('gives each tab its own short name', () => {
    expect(new Set(TABS.map((t) => t.label)).size).toBe(TABS.length);
    for (const t of TABS) expect(t.label.length).toBeLessThanOrEqual(8);
  });
});
