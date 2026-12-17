// tests/match/hoops/contests.test.ts — each contest over many seeded rolls lands near its
// configured rate (spec §5), and moves the right way with the situation.
import { describe, expect, it } from 'vitest';
import { makeRng } from '../../../src/utils/rng';
import {
  DRIVE_OUTCOMES,
  driveContest,
  m1Drive,
  m1Pass,
  offenceReboundShare,
  passChance,
  passContest,
  reboundContest,
  shotChance,
  shotContest,
  type ReboundCandidate,
  type ShotSituation,
} from '../../../src/match/hoops/contests';

const N = 40_000;
const rate = <T>(f: (roll: number) => T, hit: (v: T) => boolean, seed = 7): number => {
  const rng = makeRng(seed);
  let n = 0;
  for (let i = 0; i < N; i++) if (hit(f(rng.next()))) n++;
  return n / N;
};
const open = (zone: ShotSituation['zone']): ShotSituation => ({ zone, skill: 60, heightCm: 195, defender: null, style: 'set', late: false });

describe('the shot (§5.1)', () => {
  it('open shots by two 60s make at the spec table rates', () => {
    const table = { rim: 0.62, short: 0.44, mid: 0.4, three: 0.35, corner: 0.37, heave: 0.12 } as const;
    for (const [zone, p] of Object.entries(table)) {
      expect(shotChance(open(zone as ShotSituation['zone']))).toBeCloseTo(p, 6);
      expect(rate((r) => shotContest(r, open(zone as ShotSituation['zone'])), (v) => v.made)).toBeCloseTo(p, 1);
    }
  });

  it('a contest, the style and late clock move it by the spec points', () => {
    const base = open('three');
    const near = { ...base, defender: { dist: 1.5, heightCm: 195, set: true } };
    const tight = { ...base, defender: { dist: 0.9, heightCm: 195, set: true } };
    expect(shotChance(near)).toBeCloseTo(0.27, 6);
    expect(shotChance(tight)).toBeCloseTo(0.19, 6);
    expect(shotChance({ ...base, style: 'catch' })).toBeCloseTo(0.38, 6);
    expect(shotChance({ ...base, style: 'dribble' })).toBeCloseTo(0.32, 6);
    expect(shotChance({ ...base, late: true })).toBeCloseTo(0.3, 6);
    expect(shotChance({ ...base, skill: 70 })).toBeCloseTo(0.39, 6);
    // 5 cm of height on the contesting defender is 4 stat points: −1.6.
    expect(shotChance({ ...near, defender: { dist: 1.5, heightCm: 200, set: true } })).toBeCloseTo(0.254, 6);
  });
});

describe('the drive (§5.2)', () => {
  it('lands on the spec shares at 60 v 60', () => {
    const sit = { drive: 60, defence: 60 };
    const table = { 'blow-by': 0.22, contained: 0.53, 'pull-up': 0.1, stripped: 0.06, foul: 0.07, charge: 0.02 } as const;
    for (const o of DRIVE_OUTCOMES) expect(rate((r) => driveContest(r, sit), (v) => v === o)).toBeCloseTo(table[o], 1);
  });

  it('a better driver gets more blow-bys; M1 folds strip, foul and charge into contained', () => {
    const blow = (d: number) => rate((r) => driveContest(r, { drive: d, defence: 60 }), (v) => v === 'blow-by');
    expect(blow(75)).toBeGreaterThan(blow(60) + 0.04);
    expect(rate((r) => m1Drive(driveContest(r, { drive: 60, defence: 60 })), (v) => v === 'contained')).toBeCloseTo(0.68, 1);
  });
});

describe('the pass (§5.3)', () => {
  const sit = (length: number) => ({ length, passing: 60, lane: false, pressure: false });
  it('completes at the spec rates by length', () => {
    expect(rate((r) => passContest(r, sit(3)), (v) => v === 'complete')).toBeCloseTo(0.97, 2);
    expect(rate((r) => passContest(r, sit(7)), (v) => v === 'complete')).toBeCloseTo(0.93, 2);
    expect(rate((r) => passContest(r, sit(12)), (v) => v === 'complete')).toBeCloseTo(0.85, 2);
  });

  it('the lane and pressure take 8 and 5 points; failures split 50/35/15; M1 shows them as tipped', () => {
    expect(passChance({ ...sit(7), lane: true, pressure: true })).toBeCloseTo(0.8, 6);
    const fails = { deflected: 0, intercepted: 0, 'thrown-away': 0 };
    const rng = makeRng(3);
    let n = 0;
    for (let i = 0; i < N; i++) {
      const o = passContest(rng.next(), sit(12));
      if (o !== 'complete') {
        fails[o]++;
        n++;
        expect(m1Pass(o)).toBe('tipped');
      }
    }
    expect(fails.deflected / n).toBeCloseTo(0.5, 1);
    expect(fails.intercepted / n).toBeCloseTo(0.35, 1);
    expect(fails['thrown-away'] / n).toBeCloseTo(0.15, 1);
  });
});

describe('the rebound (§5.6)', () => {
  const man = (offence: boolean, dist: number, extra: Partial<ReboundCandidate> = {}): ReboundCandidate => ({ offence, rating: 60, heightCm: 200, dist, inside: false, ...extra });
  const even = [man(true, 1), man(true, 2), man(false, 1), man(false, 2)];

  it('the offence wins 26% at 60 v 60', () => {
    expect(offenceReboundShare(even)).toBeCloseTo(0.26, 6);
    expect(rate((r) => reboundContest(r, even), (i) => even[i]!.offence)).toBeCloseTo(0.26, 1);
  });

  it('inside position, height and nearness all help; the nearer man of a side wins more of its share', () => {
    const boxed = [man(true, 1), man(false, 1, { inside: true })];
    expect(offenceReboundShare(boxed)).toBeLessThan(0.26);
    const tall = [man(true, 1, { heightCm: 215 }), man(false, 1)];
    expect(offenceReboundShare(tall)).toBeGreaterThan(0.26);
    const wins = (i: number) => rate((r) => reboundContest(r, even), (w) => w === i);
    expect(wins(2)).toBeGreaterThan(wins(3));
  });
});
