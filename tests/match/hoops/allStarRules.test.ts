// The All-Star contests' rules (docs/specs/basketball-all-star.md): harder pays more and misses
// more, no one choice is always right, and nothing but the seed and the picks decides them.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { outcome } from '../../../src/match/hoops/allstar/contest';
import { dunkContest, dunkList, moveKey, TIERS, type Contestant } from '../../../src/match/hoops/allstar/dunks';
import { ALLSTAR, listAllStar, type Pace, type Tier } from '../../../src/match/hoops/allstar/knobs';
import { PACES, shootout, type ThreePick } from '../../../src/match/hoops/allstar/threes';
import { oddsWords, paceWords, rackWords } from '../../../src/match/hoops/allstar/words';

const man = (n: number): Contestant => ({ stats: { speed: n, strength: n, stamina: n, shooting: n } });
const field = [man(70), man(70), man(70), man(70)];
const NIGHTS = 3000;
const nights = Array.from({ length: NIGHTS }, (_, i) => i + 1);

/** The coach's man goes for `a` in round one and `b` in round two, second goes the same. */
function dunkWins(a: Tier, b: Tier): number {
  let wins = 0;
  for (const seed of nights) {
    const picks: Tier[] = [];
    for (;;) {
      const c = dunkContest(seed, field, 0, picks);
      if (!c.waiting) { if (c.places![0] === 0) wins++; break; }
      picks.push(c.waiting.go ? 'easy' : c.waiting.round ? b : a);
    }
  }
  return wins / NIGHTS;
}

describe('the dunk contest', () => {
  it('offers three, and the harder one scores more and misses more', () => {
    for (const seed of nights.slice(0, 50)) {
      const { options } = dunkContest(seed, field, 0, []).waiting!;
      expect(options.map((o) => o.tier)).toEqual(TIERS);
      expect(options[0]!.chance).toBeGreaterThan(options[1]!.chance);
      expect(options[1]!.chance).toBeGreaterThan(options[2]!.chance);
      expect(options[0]!.score).toBeLessThan(options[1]!.score);
      expect(options[1]!.score).toBeLessThan(options[2]!.score);
      expect(new Set(options.map((o) => oddsWords(o.chance))).size).toBe(3);
    }
  });
  it('gives a miss one more go for less, and a second miss next to nothing', () => {
    let again = 0, blown = 0;
    for (const seed of nights.slice(0, 300)) {
      const c = dunkContest(seed, field, 0, ['hard', 'hard', 'hard', 'hard']);
      for (const g of c.goes) {
        if (g.go === 0 && !g.made) expect(g.score).toBeNull();
        if (g.go === 1) {
          again++;
          expect(g.score).not.toBeNull();
          const first = dunkContest(seed, field, 0, []).waiting;
          if (g.man === 0 && g.round === 0 && first) expect(g.pick.score).toBeLessThan(first.options[TIERS.indexOf(g.pick.tier)]!.score);
          if (!g.made) { blown++; expect(g.score!).toBeLessThan(30); }
        }
      }
    }
    expect(again).toBeGreaterThan(50);
    expect(blown).toBeGreaterThan(5);
  });
  it('scores a dunk less the second time', () => {
    let seen = 0;
    for (const seed of nights.slice(0, 400)) {
      const c = dunkContest(seed, field, 0, ['easy']);
      if (!c.waiting || c.waiting.round !== 1) continue;
      const [easy] = c.waiting.options;
      expect(easy!.seen).toBe(true);
      expect(easy!.score).toBeCloseTo(dunkContest(seed, field, 0, []).waiting!.options[0]!.score - ALLSTAR.dunk.repeat);
      seen++;
    }
    expect(seen).toBeGreaterThan(300);
  });
  it('gives a better dunker more to choose from', () => {
    expect(dunkList(3, 0, man(80)).hard.length).toBeGreaterThan(dunkList(3, 0, man(50)).hard.length);
    for (const list of Object.values(dunkList(3, 0, man(80)))) expect(new Set(list.map(moveKey)).size).toBe(list.length);
  });
  it('has no plan that is always right, and one that is always wrong', () => {
    const plans = (['mid', 'hard'] as const).flatMap((a) => (['mid', 'hard'] as const).map((b) => dunkWins(a, b)));
    // An even field is one win in four. Nothing made blind strays far above it.
    for (const w of plans) { expect(w).toBeGreaterThan(0.17); expect(w).toBeLessThan(0.33); }
    expect(dunkWins('easy', 'easy')).toBeLessThan(0.12);
  });
  it('never changes a rival’s luck with the coach’s picks in the first round', () => {
    for (const seed of nights.slice(0, 100)) {
      const first = (t: Tier) => dunkContest(seed, field, 0, [t], true).goes.filter((g) => g.man && !g.round).map((g) => [g.man, g.made, g.cards]);
      expect(first('easy')).toEqual(first('hard'));
    }
  });
});

describe('the shootout', () => {
  const average = (c: Contestant, pick: ThreePick): number =>
    nights.slice(0, 1500).reduce((sum, seed) => sum + shootout(seed, [c, ...field.slice(1)], 0, pick).totals[0]!, 0) / 1500;
  const best = (c: Contestant): Pace => PACES.reduce((a, b) => (average(c, { rack: 2, pace: b }) > average(c, { rack: 2, pace: a }) ? b : a));

  it('asks for the money rack and a pace, and our man shoots last', () => {
    const c = shootout(9, field, 0, null);
    expect(c.waiting).toBeTruthy();
    expect(c.rounds).toHaveLength(3);
    expect(shootout(9, field, 0, { rack: 1, pace: 'steady' }).rounds[3]!.man).toBe(0);
  });
  it('suits a slow man to a quick pace and a fast man to a steadier one', () => {
    expect(best({ stats: { speed: 30, strength: 60, stamina: 60, shooting: 75 } })).toBe('quick');
    expect(best({ stats: { speed: 90, strength: 60, stamina: 60, shooting: 75 } })).not.toBe('quick');
  });
  it('says what each choice comes to', () => {
    for (const pace of PACES) expect(paceWords(field[0]!, pace)).toMatch(/\.$/);
    expect(new Set([0, 1, 2, 3, 4].map((r) => rackWords(4, 0, field[0]!, r, 'steady'))).size).toBeGreaterThan(1);
    expect(paceWords(man(20), 'slow')).not.toBe(paceWords(man(95), 'slow'));
  });
});

it('plays the same night for the same seed and picks, and a better man wins more', () => {
  const ours = (n: number, event: 'dunk' | 'threes'): number => nights.slice(0, 800).filter((seed) => {
    const setup = { seed, field: [man(n), ...field.slice(1)], ours: 0 };
    const picks = event === 'dunk' ? { event, dunks: [] } as const : { event, threes: null } as const;
    const o = outcome(setup, picks, true)!;
    expect(outcome(setup, picks, true)).toEqual(o);
    expect([...o.places].sort()).toEqual([0, 1, 2, 3]);
    return o.places[0] === 0;
  }).length;
  for (const event of ['dunk', 'threes'] as const) expect(ours(90, event)).toBeGreaterThan(ours(60, event) * 1.2);
});

it('lists every knob in the tuning reference at its value', () => {
  const doc = readFileSync('docs/specs/basketball-tuning.md', 'utf8');
  for (const { path, value } of listAllStar()) expect(doc, path).toContain(`| \`${path}\` | ${value} |`);
});
