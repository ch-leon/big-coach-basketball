// tests/match/hoops/benchView.test.ts — the men off the court as drawn: the five on each
// bench are the five who are off, a change walks one to the table and the other to the seat
// he left, a seek lands on the same bench, and nobody waiting at the table is drawn on top
// of anyone else. Then the picture of tired legs and of the lane at a free throw.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Runner, TICK_S } from '../../../src/match/core/engine';
import { applyHoops } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim, hoopsFactory } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { ANIM, freeThrow, onLane, readMoments } from '../../../src/match/hoops/view/anim';
import { BENCH, seatAt } from '../../../src/match/hoops/view/bench';
import { courtToWorld, FIGURE_HALF_W } from '../../../src/match/hoops/view/layout';
import { Stage } from '../../../src/match/hoops/view/stage';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const FRAMES = 3;
interface Seen {
  s: HoopsSnapshot;
  stage: Stage;
  history: HoopsEvent[];
}
/** Play a match through the stage, three frames to a tick. */
function play(seed: number, look: (q: Seen) => void, sides = labSides('red', 'blue')): { history: HoopsEvent[]; end: HoopsSnapshot } {
  const sim = new HoopsSim(sides.home, sides.away, seed);
  const history: HoopsEvent[] = [];
  let prev = sim.snapshot();
  const stage = new Stage(prev);
  let first = true;
  while (!sim.finished) {
    sim.step();
    const cur = sim.snapshot();
    history.push(...cur.events);
    readMoments(history, cur.tick, stage.moments, cur.men);
    for (let k = 0; k < FRAMES; k++) {
      stage.update(prev, cur, k / FRAMES, TICK_S / FRAMES, first, history);
      first = false;
      look({ s: stage.ctx.snap, stage, history });
    }
    prev = cur;
  }
  return { history, end: prev };
}
/** The same tick, jumped to. */
function jumpTo(seed: number, tick: number): Stage {
  const t = labSides('red', 'blue');
  const sim = new HoopsSim(t.home, t.away, seed);
  const stage = new Stage(sim.snapshot());
  const history: HoopsEvent[] = [];
  let s = sim.snapshot();
  while (sim.tick < tick) {
    sim.step();
    s = sim.snapshot();
    history.push(...s.events);
  }
  readMoments(history, s.tick, stage.moments, s.men);
  stage.update(s, s, 1, 0, true, history);
  return stage;
}
const order = (stage: Stage): string => stage.bench.seats.map((t) => t.man).join(' ');

describe('the bench', () => {
  const wrong: string[] = [];
  const seats = new Map<number, string>();
  let history: HoopsEvent[] = [];
  let closest = Infinity;
  let waited = 0;
  let sat = 0;
  let jump = 0;
  const did = new Set<string>();

  beforeAll(() => {
    const last = new Map<number, { x: number; y: number }>();
    ({ history } = play(8, ({ s, stage }) => {
      const off = s.men.filter((m) => m.place === null).map((m) => m.id).sort((a, b) => a - b);
      const drawn = stage.bench.seats.map((t) => t.man).sort((a, b) => a - b);
      if (off.join() !== drawn.join() && wrong.length < 5) wrong.push(`tick ${s.tick}: off ${off.join()}, on the bench ${drawn.join()}`);
      if (s.tick % 100 === 0) seats.set(s.tick, order(stage));
      const waiting = stage.bench.seats.filter((t) => t.doing === 'up' && t.picture.anim === 'idle');
      waited = Math.max(waited, waiting.length);
      waiting.forEach((a, i) => waiting.slice(i + 1).forEach((b) => (closest = Math.min(closest, Math.abs(a.x - b.x)))));
      // Everyone, wherever he is drawn, moves on from where he was.
      stage.bench.seats.forEach((t) => {
        did.add(t.doing);
        if (t.doing === 'sat') sat++;
        const p = last.get(t.man);
        if (p) jump = Math.max(jump, Math.hypot(t.x - p.x, t.ground - p.y));
      });
      last.clear();
      stage.bench.seats.forEach((t) => last.set(t.man, { x: t.x, y: t.ground }));
      stage.bodies.forEach((b, i) => last.set(s.players[i]!.man, { x: b.x, y: b.ground }));
    }));
  });

  it('has the five a side who are really off the court, in every frame of a match', () => {
    expect(wrong).toEqual([]);
    expect(history.filter((e) => e.kind === 'substitution').length).toBeGreaterThan(10);
  });

  it('a change walks one man to the table and the other to the seat he left, with no jumps', () => {
    expect([...did].sort()).toEqual(['back', 'sat', 'up']);
    // Frames are a sixtieth of a second: 2 px is 9 m/s, on top of the man he runs on for.
    expect(jump).toBeLessThan(3);
    const e = history.find((h) => h.kind === 'substitution')!;
    const before = jumpTo(8, e.tick - 1).bench.seats.findIndex((t) => t.man === e.man);
    expect(jumpTo(8, e.tick + 10 / TICK_S).bench.seats[before]).toMatchObject({ man: e.off, doing: 'sat' });
  });

  it('nobody waiting at the scorer\'s table is drawn on top of another', () => {
    expect(waited).toBeGreaterThan(1);
    expect(closest).toBeGreaterThan(FIGURE_HALF_W * 1.8);
  });

  it('a seek lands on the same bench as playing there', () => {
    for (const tick of [300, 3000, 7000, 11_000]) expect(order(jumpTo(8, tick)), `${tick}`).toBe(seats.get(tick));
  });

  it('pressing play after a seek or a step leaves them where they were', () => {
    for (const step of [false, true]) {
      const t = labSides('red', 'blue');
      const r = new Runner<HoopsSnapshot>(hoopsFactory(t.home, t.away), 8);
      const stage = new Stage(r.cur);
      const draw = (dt: number, jumped: boolean): void => {
        readMoments(r.history, r.cur.tick, stage.moments, r.cur.men);
        stage.update(r.prev, r.cur, r.playing ? r.alpha : 1, dt, jumped, r.history);
      };
      r.seek(7000);
      if (step) r.step();
      draw(0, true);
      const was = stage.bench.seats.map((q) => ({ ...q }));
      expect(was.every((q) => q.doing === 'sat')).toBe(true);
      r.play();
      for (let k = 0; k < 20; k++) {
        r.update(16);
        draw(0.016, false);
        stage.bench.seats.forEach((q, i) => {
          expect(q.man).toBe(was[i]!.man);
          expect(Math.hypot(q.x - was[i]!.x, q.ground - was[i]!.ground), `man ${q.man}, frame ${k}`).toBeLessThan(6);
        });
      }
    }
  });

  it('a man who has fouled out goes to a seat and stays in it while the rest get up', () => {
    const undo = applyHoops({ 'foul.out': 1 });
    try {
      let seen = 0;
      let up = 0;
      play(5, ({ s, stage }) => {
        for (const t of stage.bench.seats) {
          if (t.doing !== 'sat') continue;
          if (t.picture.anim === 'celebrate') up++;
          if (!s.men[t.man]!.out) continue;
          seen++;
          if (t.picture.anim !== 'seat') throw new Error(`tick ${s.tick}: ${t.man} is out and on his feet`);
        }
      });
      expect(seen).toBeGreaterThan(100);
      expect(up).toBeGreaterThan(100);
    } finally {
      undo();
    }
  });

  it('seats are on their own bench, a body apart', () => {
    for (const side of ['home', 'away'] as const)
      for (let k = 1; k < BENCH.seats; k++) {
        const [a, b] = [seatAt(side, k - 1), seatAt(side, k)].map((p) => courtToWorld(p.x, p.y));
        expect(Math.abs(a!.x - b!.x)).toBeGreaterThan(FIGURE_HALF_W);
      }
  });
});

describe('what the body shows', () => {
  it('a man under the set legs level stands with his hands on his knees and trudges; a fresh one does neither', () => {
    const seen = { spent: new Set<string>(), fresh: new Set<string>() };
    play(3, ({ s, stage }) => {
      stage.bodies.forEach((b, i) => {
        // A dunk's own show has its own running back.
        if (stage.show?.who !== i) seen[s.men[s.players[i]!.man]!.legs < ANIM.tired ? 'spent' : 'fresh'].add(b.picture.anim);
      });
    }, labSides('red.tight.legs60', 'blue'));
    expect(seen.spent).toContain('spent');
    expect(seen.spent).toContain('trudge');
    expect(seen.spent).not.toContain('idle');
    expect(seen.spent).not.toContain('run');
    expect(seen.fresh).toContain('idle');
    expect(seen.fresh).not.toContain('spent');
    expect(seen.fresh).not.toContain('trudge');
  });

  it('at a free throw the men along the key wait, get down and go up on their toes, and nobody guards', () => {
    const frames = new Set<number>();
    let most = 0;
    play(8, ({ s, stage }) => {
      const lane = stage.bodies.filter((b) => b.picture.anim === 'lane');
      lane.forEach((b) => frames.add(b.picture.frame));
      if (!freeThrow(s)) {
        expect(lane).toHaveLength(0);
        return;
      }
      most = Math.max(most, lane.length);
      stage.bodies.forEach((b, i) => {
        if (b.picture.anim === 'defend') throw new Error(`tick ${s.tick}: ${i} is guarding at a free throw`);
        if (b.picture.anim === 'lane') expect(onLane(s, i)).toBe(true);
      });
    });
    expect(most).toBe(5);
    expect([...frames].sort()).toEqual([0, 1, 2, 3]);
  });
});
