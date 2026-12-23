// tests/match/hoops/sim.test.ts — the M2 sim, a whole game: deterministic per seed,
// replayable to any tick, finished at the final buzzer, every possession ending in a
// make or a change of possession, the ball never lost, the late shot's penalty, and the forced shot late.
import { describe, expect, it } from 'vitest';
import { replayRange, replayTo } from '../../../src/match/core/engine';
import { HoopsSim, hoopsFactory } from '../../../src/match/hoops/sim';
import { labSides } from '../../../src/match/hoops/sheets';
import { copyHoopsSnapshot, type HoopsEvent, type HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { applyHoops, HOOPS } from '../../../src/match/hoops/knobs';
import { runMatch } from '../../../src/match/hoops/runMatch';

const { home: RED, away: BLUE } = labSides('red', 'blue');
const factory = hoopsFactory(RED, BLUE);

function play(seed: number, each?: (s: HoopsSnapshot) => void): { events: HoopsEvent[]; last: HoopsSnapshot; ticks: number } {
  const sim = new HoopsSim(RED, BLUE, seed);
  const events: HoopsEvent[] = [];
  let n = 0;
  while (!sim.finished && n < 60_000) {
    sim.step();
    n++;
    const s = sim.snapshot();
    events.push(...s.events);
    each?.(s);
  }
  return { events, last: sim.snapshot(), ticks: n };
}

describe('hoops sim: determinism and a whole game', () => {
  it('the same seed gives the same events and final snapshot; another seed differs', () => {
    const a = play(11);
    const b = play(11);
    expect(a.events).toEqual(b.events);
    expect(a.last).toEqual(b.last);
    const c = play(12);
    expect(c.events).not.toEqual(a.events);
  });

  it('plays its quarters (and any overtime) and finishes at full time, with the score by quarter adding up', () => {
    const { events, last } = play(3);
    expect(last.finished).toBe(true);
    expect(last.phase).toBe('over');
    expect(events.filter((e) => e.kind === 'quarter-start').map((e) => e.quarter)).toEqual(last.periods.home.map((_, i) => i + 1).slice(1));
    expect(events.filter((e) => e.kind === 'quarter-end')).toHaveLength(last.periods.home.length);
    expect(events[events.length - 1]!.kind).toBe('end');
    expect(last.periods.home.length).toBeGreaterThanOrEqual(HOOPS.match.quarters);
    expect(last.periods.home.reduce((a, b) => a + b, 0)).toBe(last.score.home);
    expect(last.periods.away.reduce((a, b) => a + b, 0)).toBe(last.score.away);
    const r = runMatch(RED, BLUE, { seed: 3 });
    expect(r.score).toEqual(last.score);
    expect(r.events).toEqual(events);
  });

  it('a match of one quarter, or of 3:00 quarters, finishes too', () => {
    for (const over of [{ 'match.quarters': 1, 'clock.overtime': 0 }, { 'clock.quarter': 180, 'clock.overtime': 0 }]) {
      const undo = applyHoops(over);
      try {
        const { last } = play(8);
        expect(last.finished).toBe(true);
        expect(last.periods.home).toHaveLength(HOOPS.match.quarters);
      } finally {
        undo();
      }
    }
  });

  it('replayTo matches stepping, and replayRange matches it tick for tick', () => {
    const sim = new HoopsSim(RED, BLUE, 21);
    const seen: HoopsSnapshot[] = [];
    for (let i = 0; i < 900; i++) {
      sim.step();
      seen.push(copyHoopsSnapshot(sim.snapshot()));
    }
    for (const t of [1, 137, 450, 900]) expect(replayTo(factory, 21, t)).toEqual(seen[t - 1]);
    const range = replayRange(factory, 21, 300, 320, copyHoopsSnapshot);
    expect(range).toEqual(seen.slice(299, 320));
  });
});

describe('hoops sim: possessions and the ball', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it('seed ' + seed + ': each possession ends in a make, a defensive rebound or a turnover; the ball is always in a known state', () => {
      const { events } = play(seed, (s) => {
        const b = s.ball;
        expect(['held', 'pass', 'shot', 'loose', 'toss']).toContain(b.kind);
        if (b.kind === 'held') expect(s.players[b.by]).toBeDefined();
        // The man due to inbound may be on his way off (all five are changing): his replacement fetches it.
        if (b.kind === 'loose') expect(s.phase === 'inbound' ? ['chase', 'sub'] : ['chase']).toContain(s.players[b.chaser]!.job);
        if (b.kind === 'pass') expect(s.players[b.receiver]!.side).toBe(s.players[b.passer]!.side);
        expect(Number.isFinite(s.ballAt.x) && Number.isFinite(s.ballAt.y)).toBe(true);
        for (const p of s.players) expect(p.at.x).toBeGreaterThanOrEqual(-1.01);
      });
      const poss = events.filter((e) => e.kind === 'possession');
      expect(poss.length).toBeGreaterThan(40);
      const ends = events.filter((e) => e.kind === 'make' || (e.kind === 'rebound' && !e.offensive) || e.kind === 'turnover' || e.kind === 'quarter-end' || e.kind === 'end');
      expect(ends.length).toBeGreaterThanOrEqual(poss.length - 2);
      // The offence never shoots, passes or drives for the other side.
      let side = poss[0]!.side;
      for (const e of events) {
        if (e.kind === 'possession') side = e.side;
        if (e.kind === 'shot' || e.kind === 'pass' || e.kind === 'drive') expect(e.side).toBe(side);
        if (e.kind === 'turnover') expect(e.side).toBe(side);
      }
    }, 120_000);
  }

  it('the score is the sum of the makes', () => {
    const { events, last } = play(9);
    const sum = (side: string) => events.filter((e) => e.kind === 'make' && e.side === side).reduce((a, e) => a + e.points!, 0);
    expect(last.score).toEqual({ home: sum('home'), away: sum('away') });
  });
});

describe('hoops sim: a snapshot is a copy', () => {
  it('mutating every part of a snapshot changes neither a second snapshot this tick nor the future', () => {
    const sim = new HoopsSim(RED, BLUE, 31);
    let n = 0;
    while (n < 3000 && !(sim.snapshot().events.length && sim.snapshot().ball.kind === 'held')) {
      sim.step();
      n++;
    }
    const a = sim.snapshot();
    expect(a.events.length).toBeGreaterThan(0);
    const clean = copyHoopsSnapshot(a);
    for (const p of a.players) {
      p.at.x += 5;
      p.at.y = -9;
      p.heading.x = 7;
      p.job = 'chase';
      p.num = 0;
    }
    a.players.length = 0;
    a.score.home += 10;
    a.score.away = -1;
    if (a.ball.kind === 'held') a.ball.by = 99;
    a.ballAt.x = 999;
    a.periods.home[0] = 99;
    a.clock.game = -5;
    for (const e of a.events) {
      e.text = 'mutated';
      e.tick = -1;
    }
    a.events.push({ tick: 0, kind: 'end', side: 'home', text: 'injected' });
    a.teams.home = 'X';
    expect(sim.snapshot()).toEqual(clean);
    for (let i = 0; i < 200; i++) sim.step();
    expect(sim.snapshot()).toEqual(replayTo(factory, 31, n + 200));
  });
});

describe('hoops sim: the late shot', () => {
  // The same seed with and without the penalty is the same match up to the first late
  // shot, so that shot's two chances differ by the penalty and nothing else.
  it('a late shot in a match carries shot.latePenalty, and the shots before it do not', () => {
    const shotsWith = (seed: number, latePenalty: number): HoopsEvent[] => {
      const undo = applyHoops({ 'shot.latePenalty': latePenalty, 'shot.floor': -100 });
      try {
        return play(seed).events.filter((e) => e.kind === 'shot');
      } finally {
        undo();
      }
    };
    for (const seed of [1, 2, 3]) {
      const off = shotsWith(seed, 0);
      const on = shotsWith(seed, 5);
      const first = off.findIndex((s) => s.late);
      expect(first, `seed ${seed} has a late shot`).toBeGreaterThanOrEqual(0);
      expect(on.slice(0, first)).toEqual(off.slice(0, first));
      expect(on[first]).toMatchObject({ tick: off[first]!.tick, player: off[first]!.player, late: true });
      expect(off[first]!.chance! - on[first]!.chance!).toBeCloseTo(0.05, 6);
    }
  });
});

describe('hoops sim: the forced shot', () => {
  it('with nothing worth doing and a huge possession cap, the shot clock still ends every possession, and its shots are late', () => {
    const undo = applyHoops({ 'decide.shoot': 0, 'decide.pass': 0, 'decide.driveFrom': 100, 'screen.weight': 0, 'post.weight': 0, 'match.possessionCap': 600 });
    try {
      const { events, last } = play(4);
      expect(last.finished).toBe(true);
      const shots = events.filter((e) => e.kind === 'shot');
      const violations = events.filter((e) => e.kind === 'turnover' && e.detail === 'shot-clock');
      expect(shots.length + violations.length).toBeGreaterThan(10);
      // (A finish on a fast break is not the handler's choice, so it is not one he was forced into.)
      expect(shots.some((s) => !s.fast)).toBe(true);
      for (const s of shots) if (!s.fast) expect(s.late).toBe(true);
    } finally {
      undo();
    }
  });

  it('with nothing worth doing and a shot clock that never runs out, the possession cap forces a late shot and the match finishes', () => {
    const undo = applyHoops({ 'decide.shoot': 0, 'decide.pass': 0, 'decide.driveFrom': 100, 'screen.weight': 0, 'post.weight': 0, 'clock.shot': 900, 'clock.shotAgain': 900, 'match.possessionCap': 6 });
    try {
      const { events, last } = play(4);
      expect(last.finished).toBe(true);
      const shots = events.filter((e) => e.kind === 'shot');
      expect(shots.length).toBeGreaterThan(5);
      expect(shots.filter((s) => s.late).length / shots.length).toBeGreaterThan(0.8);
    } finally {
      undo();
    }
  });
});
