// tests/match/hoops/screenPost.test.ts — the screen (spec §5.4) and the post-up (§5.5): the defence's
// choice and the post man's outcomes come in the spec's shares and lean the right way, and in a match
// each does what it says.
import { describe, expect, it } from 'vitest';
import { postContest, postEdge, screenContest, scoreChance, type PostOutcome, type ScreenChoice } from '../../../src/match/hoops/contests';
import { applyHoops, HOOPS } from '../../../src/match/hoops/knobs';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { markOf } from '../../../src/match/hoops/state';

const N = 2000;
const shares = <T extends string>(f: (roll: number) => T): Record<T, number> => {
  const out = {} as Record<T, number>;
  for (let i = 0; i < N; i++) {
    const k = f((i + 0.5) / N);
    out[k] = (out[k] ?? 0) + 100 / N;
  }
  return out;
};

describe('the screen contest', () => {
  const at = (shooting: number, iq: number): Record<ScreenChoice, number> => shares((r) => screenContest(r, { shooting, iq }));

  it('comes in the shares of §5.4', () => {
    const s = at(60, 60);
    expect(s.over).toBeCloseTo(HOOPS.cover.man.over, 0);
    expect(s.under).toBeCloseTo(HOOPS.cover.man.under, 0);
    expect(s.switch).toBeCloseTo(HOOPS.cover.man.switch, 0);
    expect(s.hedge).toBeCloseTo(HOOPS.cover.man.hedge, 0);
  });

  it('a smart man goes over against a shooter, not under; it makes no odds against one who cannot shoot', () => {
    expect(at(65, 70).under).toBeCloseTo(HOOPS.cover.man.under - 10, 0);
    expect(at(65, 70).over).toBeCloseTo(HOOPS.cover.man.over + 10, 0);
    expect(at(65, 99).under).toBeCloseTo(HOOPS.cover.man.under - HOOPS.screen.iqMax, 0);
    expect(at(65, 50).under).toBeGreaterThan(HOOPS.cover.man.under);
    expect(at(55, 70).under).toBeCloseTo(HOOPS.cover.man.under, 0);
  });
});

describe('the post-up contest', () => {
  const at = (edge: number, careful = false): Record<PostOutcome, number> => shares((r) => postContest(r, edge, careful));

  it('comes in the shares of §5.5, and a better post man shoots more and loses it less', () => {
    const even = at(0);
    for (const k of ['shoots', 'passes', 'resets', 'fouled', 'loses'] as const) expect(even[k]).toBeCloseTo(HOOPS.post[k], 0);
    expect(at(10).shoots).toBeGreaterThan(even.shoots);
    expect(at(10).loses).toBeLessThan(even.loses);
    expect(at(-10).loses).toBeGreaterThan(even.loses);
    expect(at(100).loses ?? 0).toBe(0);
    expect(at(0, true).fouled).toBeLessThan(even.fouled);
  });

  it('height counts, and the shot is better by the bonus', () => {
    const base = { post: 60, interior: 60, heightCm: 200, defHeightCm: 200 };
    expect(postEdge(base)).toBe(0);
    expect(postEdge({ ...base, heightCm: 205 })).toBeCloseTo(HOOPS.height.pointsPer5cm, 9);
    const shot = { zone: 'short', skill: 60, heightCm: 200, defender: null, late: false } as const;
    expect(scoreChance({ ...shot, style: 'post' }) - scoreChance({ ...shot, style: 'set' })).toBeCloseTo(HOOPS.post.bonus / 100, 9);
  });
});

describe('in the match', () => {
  const { home, away } = labSides('red', 'blue');

  it('a big man sets the screen for the man with the ball, one a set; a switch swaps two men until the ball changes hands', () => {
    let screens = 0;
    let switches = 0;
    // Counted, not expected one by one: over a million of them take half a minute on a slow machine.
    const wrong: string[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const sim = new HoopsSim(home, away, seed);
      let swapped = -1;
      while (!sim.finished) {
        const had = sim.state.ball.kind === 'held' ? sim.state.ball.by : -1;
        const possession = sim.state.possession;
        sim.step();
        const st = sim.state;
        for (const e of sim.snapshot().events) {
          if (e.kind !== 'screen') continue;
          screens++;
          expect(e.to).toBe(had);
          expect(st.players[e.player!]!.slot).toBeGreaterThanOrEqual(HOOPS.screen.bigs);
          if (e.detail !== 'switch') continue;
          switches++;
          swapped = possession;
        }
        // Matched up both ways round, whoever has whom.
        for (const p of st.players) if (markOf(st, markOf(st, p)).id !== p.id) wrong.push(`seed ${seed} t${st.tick}: ${p.id} is not matched both ways`);
        if (st.possession !== swapped) {
          if (st.swap) wrong.push(`seed ${seed} t${st.tick}: still switched`);
        } else if (st.swap && markOf(st, st.players[st.offence === 'home' ? st.swap[0] : 5 + st.swap[0]]!).slot !== st.swap[1]) wrong.push(`seed ${seed} t${st.tick}: not the man he switched on to`);
      }
    }
    expect(wrong).toEqual([]);
    expect(screens).toBeGreaterThan(60);
    expect(switches).toBeGreaterThan(5);
  }, 120_000);

  it('a post-up ends the way it says: a shot by him, a pass from him, a foul on him, or a steal', () => {
    const next: Record<string, readonly string[]> = { shoots: ['shot', 'foul'], passes: ['pass'], resets: ['pass'], fouled: ['foul'], loses: ['turnover'] };
    let n = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const events = runMatch(home, away, { seed }).events;
      events.forEach((e, i) => {
        if (e.kind !== 'post') return;
        const then = events[i + 1]!;
        if (then.kind === 'quarter-end' || then.kind === 'end') return;
        n++;
        expect(next[e.detail as string]).toContain(then.kind);
        expect(then.kind === 'foul' ? then.to : then.player).toBe(e.player);
      });
    }
    expect(n).toBeGreaterThan(40);
  });

  it('with both off there are none', () => {
    const undo = applyHoops({ 'screen.weight': 0, 'post.weight': 0 });
    try {
      expect(runMatch(home, away, { seed: 3 }).events.some((e) => e.kind === 'screen' || e.kind === 'post')).toBe(false);
    } finally {
      undo();
    }
  });
});
