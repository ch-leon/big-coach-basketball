// tests/match/hoops/contests.test.ts — each contest over many seeded rolls lands near its
// configured rate (spec §5), and moves the right way with the situation.
import { describe, expect, it } from 'vitest';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { makeRng } from '../../../src/utils/rng';
import {
  DRIVE_OUTCOMES,
  blockChance,
  driveContest,
  driveShares,
  offenceReboundShare,
  passChance,
  passContest,
  reboundContest,
  shotChance,
  scoreChance,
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
  it('open shots by two 60s make at the tuned table rates (raised in M2 from the spec starts)', () => {
    const table = { rim: 0.76, short: 0.53, mid: 0.48, three: 0.43, corner: 0.45, heave: 0.12 } as const;
    for (const [zone, p] of Object.entries(table)) {
      expect(shotChance(open(zone as ShotSituation['zone']))).toBeCloseTo(p, 6);
      expect(rate((r) => shotContest(r, open(zone as ShotSituation['zone'])), (v) => v.made)).toBeCloseTo(p, 1);
    }
  });

  it('a contest, the style and late clock move it by the spec points', () => {
    const base = open('three');
    const p = HOOPS.shot.three / 100;
    const near = { ...base, defender: { dist: 1.5, heightCm: 195, set: true } };
    const tight = { ...base, defender: { dist: 0.9, heightCm: 195, set: true } };
    expect(shotChance(near)).toBeCloseTo(p - 0.08, 6);
    expect(shotChance(tight)).toBeCloseTo(p - 0.16, 6);
    expect(shotChance({ ...base, style: 'catch' })).toBeCloseTo(p + 0.03, 6);
    expect(shotChance({ ...base, style: 'dribble' })).toBeCloseTo(p - 0.03, 6);
    expect(shotChance({ ...base, late: true })).toBeCloseTo(p - 0.05, 6);
    expect(shotChance({ ...base, skill: 70 })).toBeCloseTo(p + 0.05, 6);
    // 5 cm of height on the contesting defender is 0.8 of a point as played: −0.4.
    expect(shotChance({ ...near, defender: { dist: 1.5, heightCm: 200, set: true } })).toBeCloseTo(p - 0.084, 6);
  });

  it('a big man near the rim takes points off a shot inside, and none off a jumper (§5.7)', () => {
    const by = (zone: ShotSituation['zone'], interior: number): ShotSituation => ({ ...open(zone), defender: { dist: 1.5, heightCm: 195, set: true, interior } });
    for (const zone of ['rim', 'short'] as const) expect(shotChance(by(zone, 70))).toBeCloseTo(shotChance(by(zone, 60)) - 0.04, 6);
    expect(shotChance(by('three', 70))).toBeCloseTo(shotChance(by('three', 60)), 6);
  });
});

describe('the block (§5.7)', () => {
  const sit = (zone: ShotSituation['zone'], extra: Partial<NonNullable<ShotSituation['defender']>> = {}): ShotSituation => ({ ...open(zone), defender: { dist: 1.5, heightCm: 195, set: true, interior: 60, ...extra } });

  it('takes 12% of contested shots at the rim, 6% in close and 1% of jumpers; never an open one or a heave', () => {
    const table = { rim: 0.12, short: 0.06, mid: 0.01, three: 0.01, corner: 0.01, heave: 0 } as const;
    for (const [zone, p] of Object.entries(table)) expect(blockChance(sit(zone as ShotSituation['zone']))).toBeCloseTo(p, 6);
    expect(blockChance(open('rim'))).toBe(0);
    expect(blockChance(sit('rim', { dist: 3 }))).toBe(0);
  });

  it('a better or a taller rim protector blocks more, up to a cap', () => {
    expect(blockChance(sit('rim', { interior: 70 }))).toBeCloseTo(0.145, 6);
    expect(blockChance(sit('rim', { heightCm: 215 }))).toBeGreaterThan(blockChance(sit('rim')));
    expect(blockChance(sit('rim', { interior: 1000 }))).toBeCloseTo(HOOPS.block.max / 100, 6);
  });

  it('one roll is fouled, blocked or shot, and the rest keeps the shot\'s own chance', () => {
    const s = sit('rim');
    const foul = HOOPS.foul.rim / 100;
    expect(rate((r) => shotContest(r, s), (v) => v.fouled)).toBeCloseTo(foul, 2);
    expect(rate((r) => shotContest(r, s), (v) => v.blocked)).toBeCloseTo((1 - foul) * 0.12, 2);
    expect(rate((r) => shotContest(r, s), (v) => v.made && !v.fouled)).toBeCloseTo((1 - foul) * scoreChance(s), 2);
    expect(rate((r) => shotContest(r, s), (v) => v.blocked && (v.made || v.fouled))).toBe(0);
  });
});

describe('the drive (§5.2)', () => {
  it('lands on the spec shares at 60 v 60', () => {
    const sit = { drive: 60, defence: 60 };
    const table = { 'blow-by': 0.22, contained: 0.53, 'pull-up': 0.1, stripped: 0.04, foul: 0.07, charge: 0.02 } as const;
    for (const o of DRIVE_OUTCOMES) expect(rate((r) => driveContest(r, sit), (v) => v === o)).toBeCloseTo(table[o], 1);
  });

  it('a loose dribble is stripped more, and sure hands less', () => {
    const stripped = (handling: number): number => driveShares({ drive: 60, defence: 60, handling })[DRIVE_OUTCOMES.indexOf('stripped')]!;
    expect(stripped(50)).toBeGreaterThan(stripped(60) + 0.01);
    expect(stripped(70)).toBeLessThan(stripped(60) - 0.01);
  });

  it('a better driver gets more blow-bys', () => {
    const blow = (d: number) => rate((r) => driveContest(r, { drive: d, defence: 60 }), (v) => v === 'blow-by');
    expect(blow(75)).toBeGreaterThan(blow(60) + 0.04);
  });
});

describe('the pass (§5.3)', () => {
  const sit = (length: number) => ({ length, passing: 60, lane: false, pressure: false });
  it('completes at the spec rates by length', () => {
    expect(rate((r) => passContest(r, sit(3)), (v) => v === 'complete')).toBeCloseTo(0.99, 2);
    expect(rate((r) => passContest(r, sit(7)), (v) => v === 'complete')).toBeCloseTo(0.98, 2);
    expect(rate((r) => passContest(r, sit(12)), (v) => v === 'complete')).toBeCloseTo(0.95, 2);
  });

  it('the lane and pressure take their penalties (4 and 2 points since M2); failures split 50/35/15', () => {
    expect(passChance({ ...sit(7), lane: true, pressure: true })).toBeCloseTo(0.92, 6);
    const fails = { deflected: 0, intercepted: 0, 'thrown-away': 0 };
    const rng = makeRng(3);
    let n = 0;
    for (let i = 0; i < N; i++) {
      const o = passContest(rng.next(), sit(12));
      if (o !== 'complete') {
        fails[o]++;
        n++;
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
