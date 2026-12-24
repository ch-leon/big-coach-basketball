// tests/match/hoops/m3.test.ts — M3: fouls out of the contests at the spec's rates (§5.8), free
// throws and "and one", the team-foul count and its penalty, and what a coach is shown of
// them. Whole matches are played once and read by every test.
import { beforeAll, describe, expect, it } from 'vitest';
import { makeRng } from '../../../src/utils/rng';
import { freeThrowChance, freeThrowContest, reboundContested, reboundFoul, scoreChance, shotContest, shotFoulChance, type ReboundCandidate, type ShotSituation } from '../../../src/match/hoops/contests';
import { applyHoops, HOOPS } from '../../../src/match/hoops/knobs';
import { stat } from '../../../src/match/balance/stats';
import { measureMatches, shotLuck } from '../../../src/match/hoops/balance/measure';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { shooting } from '../../../src/match/hoops/totals';
import { popupFor } from '../../../src/match/hoops/view/popups';
import { boardModel } from '../../../src/match/hoops/view/scoreboard';
import { summaryModel } from '../../../src/match/hoops/view/summary';

const { home: RED, away: BLUE } = labSides('red', 'blue');
const N = 40_000;
const rate = (hit: (roll: number) => boolean, seed = 7): number => {
  const rng = makeRng(seed);
  let n = 0;
  for (let i = 0; i < N; i++) if (hit(rng.next())) n++;
  return n / N;
};

interface Tick {
  snap: HoopsSnapshot;
  events: HoopsEvent[];
}
function trace(seed: number, over: Record<string, number> = {}): Tick[] {
  const undo = applyHoops(over);
  try {
    const sim = new HoopsSim(RED, BLUE, seed);
    const out: Tick[] = [];
    while (!sim.finished && out.length < 60_000) {
      sim.step();
      const snap = sim.snapshot();
      out.push({ snap, events: snap.events });
    }
    return out;
  } finally {
    undo();
  }
}
let games: Tick[][] = [];
beforeAll(() => {
  games = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => trace(s));
}, 120_000);
const eventsOf = (g: Tick[]): HoopsEvent[] => g.flatMap((t) => t.events);

describe('fouls out of the contests (§5.8)', () => {
  const sit = (zone: ShotSituation['zone'], near: number | null): ShotSituation => ({ zone, skill: 60, heightCm: 200, defender: near === null ? null : { dist: near, heightCm: 200, set: false }, style: 'set', late: false });

  it('a contested shot at the rim is fouled 18% of the time and a jumper 2%; an open one never', () => {
    expect(shotFoulChance(sit('rim', 1.5))).toBeCloseTo(0.18, 6);
    expect(shotFoulChance(sit('three', 1.5))).toBeCloseTo(0.02, 6);
    expect(shotFoulChance(sit('rim', null))).toBe(0);
    expect(rate((r) => shotContest(r, sit('rim', 1.5)).fouled)).toBeCloseTo(0.18, 2);
  });

  it('a quarter of fouled shots go in, and the rest of the roll keeps the shot\'s own chance', () => {
    const s = sit('rim', 1.5);
    expect(rate((r) => { const c = shotContest(r, s); return c.fouled && c.made; })).toBeCloseTo(0.045, 2);
    expect(rate((r) => { const c = shotContest(r, s); return !c.fouled && c.made; })).toBeCloseTo(0.82 * scoreChance(s), 2);
  });

  it('a rebound is fouled 5% of the time, only when both sides went for it', () => {
    const man = (offence: boolean, dist: number): ReboundCandidate => ({ offence, dist, rating: 60, heightCm: 200, inside: false });
    expect(reboundContested([man(true, 1), man(false, 1)])).toBe(true);
    expect(reboundContested([man(true, 9), man(false, 1)])).toBe(false);
    expect(rate(reboundFoul)).toBeCloseTo(0.05, 2);
  });

  it('a free throw goes in at 50% + 0.4 x Shooting; Hoops IQ counts only in the clutch', () => {
    expect(freeThrowChance({ shooting: 60, iq: 90, clutch: false })).toBeCloseTo(0.74, 6);
    expect(freeThrowChance({ shooting: 60, iq: 90, clutch: true })).toBeGreaterThan(0.74);
    expect(freeThrowChance({ shooting: 60, iq: 40, clutch: true })).toBeLessThan(0.74);
    expect(Math.abs(rate((r) => freeThrowContest(r, { shooting: 60, iq: 60, clutch: false })) - 0.74)).toBeLessThan(0.01);
  });
});

describe('free throws in the match', () => {
  it('every trip is shot to the end, with the number its foul gave: 1 for an and one, 3 on a three', () => {
    let trips = 0;
    let andOnes = 0;
    for (const g of games) {
      const es = eventsOf(g);
      es.forEach((e, i) => {
        if (e.kind !== 'free-throws') return;
        trips++;
        const shots = es.slice(i + 1).filter((x) => x.free).slice(0, e.shots);
        expect(shots.map((x) => x.free!.n)).toEqual(Array.from({ length: e.shots! }, (_, k) => k + 1));
        for (const x of shots) expect([x.player, x.side, x.free!.of, x.points]).toEqual([e.player, e.side, e.shots, 1]);
        const foul = es.slice(0, i).filter((x) => x.kind === 'foul').pop()!;
        expect([foul.to, foul.shots]).toEqual([e.player, e.shots]);
        expect(foul.side).not.toBe(e.side);
        if (foul.detail === 'shooting') {
          const shot = es.slice(0, i).filter((x) => x.kind === 'shot').pop()!;
          const down = es.slice(0, i).filter((x) => (x.kind === 'make' || x.kind === 'miss') && !x.free).pop()!;
          expect(shot.fouled && down.fouled).toBe(true);
          expect(e.shots).toBe(down.kind === 'make' ? 1 : shot.points);
          if (down.kind === 'make') andOnes++;
        }
      });
    }
    expect(trips).toBeGreaterThan(15);
    expect(andOnes).toBeGreaterThan(0);
  });

  it('the clocks stand still from the whistle until the ball is live again', () => {
    for (const g of games)
      for (let i = 1; i < g.length; i++) {
        const [a, b] = [g[i - 1]!.snap, g[i]!.snap];
        if (a.phase !== 'free-throw' || b.phase !== 'free-throw') continue;
        expect(b.clock.game).toBe(a.clock.game);
        expect(b.clock.running).toBe(false);
        expect(b.clock.shot).toBeNull();
      }
  });

  it('he shoots from behind the line with the rest on their places, and nobody on top of him or another', () => {
    let seen = 0;
    for (const g of games)
      for (let i = 1; i < g.length; i++) {
        const s = g[i]!.snap;
        // Let go this tick.
        if (s.ball.kind !== 'shot' || s.ball.points !== 1 || s.ball.t0 !== s.tick) continue;
        seen++;
        const shooter = s.players[s.ball.shooter]!;
        const depth = shooter.side === 'home' ? HOOPS.court.length - shooter.at.x : shooter.at.x;
        expect(depth).toBeGreaterThan(HOOPS.court.freeThrowLine - 0.3);
        expect(depth).toBeLessThan(HOOPS.court.freeThrowLine + 1);
        for (const p of s.players) {
          if (p === shooter) continue;
          expect(Math.hypot(p.at.x - shooter.at.x, p.at.y - shooter.at.y)).toBeGreaterThan(2.2);
          for (const q of s.players) if (q.id > p.id) expect(Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y)).toBeGreaterThan(HOOPS.move.bodyRadius);
        }
      }
    expect(seen).toBeGreaterThan(30);
  });

  it('a miss on the last one is a live rebound; a make gives the other side the ball', () => {
    let live = 0;
    for (const g of games) {
      const es = eventsOf(g).filter((e) => e.kind !== 'foul');
      es.forEach((e, i) => {
        if (!e.free || e.free.n < e.free.of) return;
        const next = es[i + 1]!;
        if (e.kind === 'miss') {
          live++;
          expect(['rebound', 'quarter-end']).toContain(next.kind);
        } else expect([next.kind, next.side === e.side]).toEqual(['possession', false]);
      });
    }
    expect(live).toBeGreaterThan(3);
  });
});

describe('team fouls and the penalty (§2)', () => {
  it('defensive fouls count by half; from the 4th each one gives two free throws; a charge never does', () => {
    let given = 0;
    // More reaching, so the penalty comes round often.
    for (const seed of [1, 2, 3, 4]) {
      const count = { home: 0, away: 0 };
      for (const { snap, events } of trace(seed, { 'steal.reachRate': 12, 'steal.reachFoul': 40 })) {
        for (const e of events) {
          if (e.kind === 'quarter-start' && e.quarter === 3) count.home = count.away = 0;
          if (e.kind !== 'foul') continue;
          if (e.detail === 'charge') expect(e.shots).toBe(0);
          else count[e.side]++;
          expect(e.team).toBe(count[e.side]);
          if (e.detail !== 'charge' && e.detail !== 'shooting') {
            expect(e.shots).toBe(count[e.side] >= 4 ? 2 : 0);
            if (e.shots) given++;
          }
        }
        expect(snap.teamFouls).toEqual(count);
        expect(snap.penalty.home).toBe(count.home >= 3);
      }
    }
    expect(given).toBeGreaterThan(5);
  }, 120_000);

  it('a foul with no free throws leaves the ball with the same side and at least 7 s to shoot', () => {
    let checked = 0;
    for (const g of games)
      g.forEach((t, i) => {
        const foul = t.events.find((e) => e.kind === 'foul' && e.detail !== 'charge' && e.shots === 0);
        if (!foul || t.events.some((e) => e.kind === 'possession')) return;
        checked++;
        expect(t.snap.offence).not.toBe(foul.side);
        const catches = g.slice(i).find((x) => x.snap.phase !== 'inbound')!;
        expect(catches.snap.offence).toBe(t.snap.offence);
        if (catches.snap.clock.shot !== null) expect(catches.snap.clock.shot).toBeGreaterThan(HOOPS.clock.shotFoul - 0.1);
      });
    expect(checked).toBeGreaterThan(10);
  });
});

describe('what the totals and the screen say', () => {
  it('a shot he is fouled on is a shot taken only if it goes in', () => {
    const t = shooting(runMatch(RED, BLUE, { seed: 1 }).totals.home);
    const es = eventsOf(games[0]!).filter((e) => e.side === 'home');
    expect(t.taken).toBe(es.filter((e) => e.kind === 'shot' && !e.fouled).length + es.filter((e) => e.kind === 'make' && e.fouled).length);
    expect(t.made).toBe(es.filter((e) => e.kind === 'make' && !e.free).length);
  });

  it('pop-ups: the foul over the man who gave it, AND ONE, the trip and each free throw', () => {
    const words = new Set<string>();
    for (const g of games)
      for (const { snap, events } of g)
        for (const e of events) {
          const p = popupFor(e, snap.players);
          if (e.kind === 'foul') expect(p).toEqual(e.detail === 'charge' ? null : { text: `FOUL #${snap.players[e.player!]!.num} ${snap.players[e.player!]!.name}`, player: e.player, big: false });
          if (p) words.add(p.text.replace(/ #\d+ \w+$/, ''));
        }
    for (const w of ['FOUL', 'AND ONE!', '2 FREE THROWS', 'GOOD! 1 OF 2', 'MISS 1 OF 2']) expect([...words]).toContain(w);
  });

  it('AND ONE is what is left over him once the tick is drawn: the scene keeps the newest pop-up a man', () => {
    let seen = 0;
    for (const g of games)
      for (const { snap, events } of g) {
        const make = events.find((e) => e.kind === 'make' && e.fouled);
        if (!make) continue;
        seen++;
        const over = events.map((e) => popupFor(e, snap.players)).filter((p) => p?.player === make.player);
        expect(over[over.length - 1]!.text).toMatch(/^AND ONE!/);
      }
    expect(seen).toBeGreaterThan(0);
  });

  it('the scoreboard shows each side\'s fouls and lights them in the penalty; the full-time card adds them up', () => {
    const g = games.find((x) => x.some((t) => t.snap.penalty.home))!;
    const s = g.find((t) => t.snap.penalty.home)!.snap;
    expect(boardModel(s).home).toMatchObject({ fouls: String(s.teamFouls.home), penalty: true });
    expect(boardModel(g[0]!.snap).home).toMatchObject({ fouls: '0', penalty: false });
    const m = summaryModel(g[g.length - 1]!.snap, eventsOf(g));
    const count = (side: string): string => String(eventsOf(g).filter((e) => e.kind === 'foul' && e.side === side).length);
    expect(m.rows.find((r) => r[0] === 'Fouls')).toEqual(['Fouls', count('home'), count('away')]);
    expect(m.rows.some((r) => r[0] === 'Free throws')).toBe(true);
  });
});

describe('shot luck', () => {
  it("is each shot's points less its chance's worth, home less away; a fouled or blocked one, and a free throw, are none of it", () => {
    const ev = (kind: string, side: string, extra: object = {}): object => ({ tick: 1, kind, side, text: '', ...extra });
    const of = (...events: object[]): number => shotLuck({ events } as unknown as Parameters<typeof shotLuck>[0]);
    const shot = (side: string, extra: object = {}): object => ev('shot', side, { points: 3, chance: 0.4, ...extra });
    expect(of(shot('home'), ev('make', 'home', { points: 3 }))).toBeCloseTo(1.8);
    expect(of(shot('away'), ev('miss', 'away', { points: 3 }))).toBeCloseTo(1.2);
    expect(of(shot('home', { fouled: true }), ev('make', 'home', { points: 3, fouled: true }))).toBe(0);
    expect(of(shot('home'), ev('block', 'away'), ev('make', 'home', { points: 1, free: { n: 1, of: 1 } }))).toBe(0);
  });
});

describe('M3 bands over many seeds (§12)', () => {
  it('fouls, free throws taken and free throws made sit in their bands on even sides', () => {
    const results = Array.from({ length: 160 }, (_, i) => {
      const s = labSides(`h${i + 1}x60`, `a${i + 1}x60`);
      return runMatch(s.home, s.away, { seed: i + 1 });
    });
    const stats = measureMatches(results);
    const { fouls, fta, ftPct } = stats;
    console.log(`M3, 160 seeds: ${fouls!.mean.toFixed(1)} fouls, ${fta!.mean.toFixed(1)} free throws at ${ftPct!.mean.toFixed(1)}%`);
    expect(fouls!.mean).toBeGreaterThanOrEqual(9);
    expect(fouls!.mean).toBeLessThanOrEqual(14);
    expect(fta!.mean).toBeGreaterThanOrEqual(7);
    expect(fta!.mean).toBeLessThanOrEqual(12);
    expect(ftPct!.mean).toBeGreaterThanOrEqual(68);
    expect(ftPct!.mean).toBeLessThanOrEqual(78);
    // The luck of the shots is nought on average, so taking it out leaves the same answer on a smaller error.
    const luck = stat(results.map(shotLuck));
    expect(Math.abs(luck.mean)).toBeLessThan(3 * luck.se);
    expect(stats.homeFair!.se).toBeLessThan(0.9 * stats.home!.se);
    expect(stats.edgeFair!.se).toBeLessThan(0.75 * stats.homeEdge!.se);
    // Following one starter adds his own line and leaves the rest of the report as it was.
    const his = measureMatches(results, 'C');
    expect(his).toMatchObject(stats);
    expect(his['man-points']!.mean).toBeCloseTo(results.reduce((n, r) => n + r.players[4]!.points, 0) / results.length);
    expect(his['man-minutes']!.mean).toBeCloseTo(results.reduce((n, r) => n + r.men[4]!.played, 0) / results.length / 60);
  }, 120_000);
});
