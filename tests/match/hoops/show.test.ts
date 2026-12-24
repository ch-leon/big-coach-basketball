// tests/match/hoops/show.test.ts — the dunk show: no two dunks alike in a row, the same
// ones for the same match, pictures that exist, a word that fits, and the lab's reel,
// which must play every one of them through the real stage without the ball leaving his
// hand or anybody jumping about.
import { describe, expect, it, vi } from 'vitest';
import { Runner, TICK_S } from '../../../src/match/core/engine';
import { hoopAt } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { hoopLabHash, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { FRAMES } from '../../../src/match/hoops/view/art/hooper/picture';
import { readMoments } from '../../../src/match/hoops/view/anim';
import { courtToWorld } from '../../../src/match/hoops/view/layout';
import { popupFor } from '../../../src/match/hoops/view/popups';
import { afterwards, focusOf, inFlight, paceOf, ringBend, SHOW, type Move, type Show } from '../../../src/match/hoops/view/show/choreo';
import { REEL, reelFactory, reelItems, ReelSim } from '../../../src/match/hoops/view/show/reel';
import { callFor, DUNK_STYLES, isDunkMake, STYLES, styleOf } from '../../../src/match/hoops/view/show/styles';
import { Stage } from '../../../src/match/hoops/view/stage';

// Whole matches, on a slow runner.
vi.setConfig({ testTimeout: 60_000 });

const sides = labSides('red', 'blue');
const move = (): Move => ({ anim: 'idle', frame: 0, lift: 0, toRim: 0, slam: 0, yaw: 0, roll: 0, view: null });

describe('the dunks', () => {
  it('show a frame that is painted, at every moment, on and off a lob', () => {
    for (const style of DUNK_STYLES)
      for (const oop of [false, true]) {
        for (let k = 0; k <= 100; k++) {
          const m = move();
          inFlight(style, k / 100, 0.4, oop, m);
          expect(m.frame, style).toBeLessThan(FRAMES[m.anim]);
          expect(m.lift).toBeGreaterThan(0);
          expect(m.lift).toBeLessThan(6);
          if (k === 100) expect([m.toRim, m.slam, m.roll], style).toEqual([1, 1, 0]);
        }
        for (let s = 0; s < SHOW.back; s += 0.02) {
          const m = move();
          afterwards(style, oop, s, 100, 0.3, m);
          expect(m.frame, `${style} ${s}`).toBeLessThan(FRAMES[m.anim]);
          expect(m.frame).toBeGreaterThanOrEqual(0);
        }
      }
  });

  it('have words of their own, short enough to be big, and an alley-oop says so', () => {
    const all = DUNK_STYLES.flatMap((s) => STYLES[s].calls);
    expect(new Set(all).size).toBe(all.length);
    for (const w of all) expect(w.length, w).toBeLessThanOrEqual(18);
    expect(callFor('hammer', true, 40)).toMatch(/OOP/);
  });

  it('are never the same twice running in a match, there are plenty of kinds, and a replay has the same ones', () => {
    const run = (seed: number): string[] => {
      const sim = new HoopsSim(sides.home, sides.away, seed);
      const history: HoopsEvent[] = [];
      const out: string[] = [];
      while (!sim.finished) {
        sim.step();
        const s = sim.snapshot();
        history.push(...s.events);
        for (const e of s.events) if (e.kind === 'make' && isDunkMake(e, s)) out.push(styleOf(history, history.map((x) => x.kind === 'shot' && x.tick < e.tick).lastIndexOf(true), s.men));
      }
      return out;
    };
    const a = run(4);
    expect(run(4)).toEqual(a);
    expect(a.length).toBeGreaterThan(2);
    // (6, 29, 33 and 40 are matches with misses and layups between their dunks.)
    for (const seed of [4, 6, 29, 33, 40]) {
      const all = run(seed);
      for (let i = 1; i < all.length; i++) expect([all[i - 1], all[i - 2]], `seed ${seed}, dunk ${i}`).not.toContain(all[i]);
    }
    expect(new Set([...a, ...run(6), ...run(9)]).size).toBeGreaterThanOrEqual(5);
  });

  it('slow the match in the air and give it back, and the camera lets go', () => {
    const at = (part: Show['part'], a: number, s: number): Show => ({ part, who: 0, style: 'windmill', oop: false, a, s });
    expect(paceOf(at('air', 0, -0.6))).toBeCloseTo(1);
    expect(paceOf(at('air', 0.5, -0.3))).toBeLessThan(0.5);
    expect(paceOf(at('after', 1, 0.6))).toBeCloseTo(1);
    for (let k = 0; k <= 20; k++) expect(paceOf(at('air', k / 20, -0.1))).toBeGreaterThan(0.2);
    expect(focusOf(at('air', 0.5, -0.3))).toBe(1);
    expect(focusOf(at('after', 1, 1.5))).toBe(0);
    expect(ringBend(0.2)).toBeGreaterThan(0.1);
    expect(ringBend(2)).toBe(0);
  });

  it('do without the small pop-ups: the big word has it', () => {
    const s = new HoopsSim(sides.home, sides.away, 1).snapshot();
    const e = { tick: 1, kind: 'make', side: 'home', player: 4, points: 2, text: '' } as const;
    expect(popupFor(e, s.players, true)).toBeNull();
    expect(popupFor(e, s.players)?.text).toMatch(/SCORES/);
    // Fouled on it, AND ONE! goes under the word (dunkLine).
    expect(popupFor({ ...e, fouled: true } as HoopsEvent, s.players, true)).toBeNull();
  });
});

describe('dunks in whole matches', () => {
  // The seeds where a dunker turned in the air, two men went down under one dunk, and a free throw cut the show short.
  it.each([4, 8, 9, 11])('seed %i: he is turned one way until he lands, one man goes down, and nobody jumps', (seed) => {
    const sim = new HoopsSim(sides.home, sides.away, seed);
    let prev = structuredClone(sim.snapshot());
    const stage = new Stage(prev);
    const history: HoopsEvent[] = [];
    const was = prev.players.map(() => ({ x: 0, y: 0, away: false, left: false, man: -1 }));
    let up = -1;
    let first = true;
    let most = 0;
    while (!sim.finished) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      history.push(...cur.events);
      readMoments(history, cur.tick, stage.moments, cur.men);
      for (let k = 0; k < 3; k++) {
        stage.update(prev, cur, k / 3, 1 / 60, first);
        const show = stage.show;
        const air = show && show.s < SHOW.land ? show.who : -1;
        stage.bodies.forEach((b, i) => {
          const w = was[i]!;
          const man = stage.ctx.snap.players[i]!.man;
          if (i === air && up === air) expect(b.facing.left, `t${prev.tick}`).toBe(w.left);
          if (!first && man === w.man && (b.away || w.away)) most = Math.max(most, Math.hypot(b.x - w.x, b.ground - w.y));
          Object.assign(w, { x: b.x, y: b.ground, away: b.away, left: b.facing.left, man });
        });
        up = air;
        first = false;
        expect(stage.bodies.filter((b) => b.picture.anim === 'floored').length, `t${prev.tick}`).toBeLessThanOrEqual(1);
      }
      prev = cur;
    }
    expect(most).toBeLessThan(14);
  });
});

describe('lobs and blocks in whole matches', () => {
  it.each([1, 10])('seed %i: lobs go down as alley-oops, and a blocked ball leaves from the hands it was in', (seed) => {
    const sim = new HoopsSim(sides.home, sides.away, seed);
    let prev = structuredClone(sim.snapshot());
    const stage = new Stage(prev);
    const history: HoopsEvent[] = [];
    const parts = new Set<string>();
    let [blocks, blockedLobs, blockedUntil, most, first] = [0, 0, -1, 0, true];
    const ball = { x: 0, y: 0 };
    while (!sim.finished) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      history.push(...cur.events);
      readMoments(history, cur.tick, stage.moments, cur.men);
      for (const e of cur.events)
        if (e.kind === 'block') {
          blocks++;
          if (stage.moments.blockOop) blockedLobs++;
          // (Up to where a rebounder can have it: ANIM.reboundTake of its 12 ticks.)
          blockedUntil = cur.tick + 5;
        }
      for (let k = 0; k < 3; k++) {
        stage.update(prev, cur, k / 3, 1 / 60, first);
        first = false;
        if (stage.show?.oop) parts.add(stage.show.part);
        const y = stage.ball.ground - stage.ball.height;
        if (prev.tick < blockedUntil) most = Math.max(most, Math.hypot(stage.ball.x - ball.x, y - ball.y));
        Object.assign(ball, { x: stage.ball.x, y });
      }
      prev = cur;
    }
    expect([...parts].sort()).toEqual(['after', 'air', 'catch', 'lob']);
    expect(blocks).toBeGreaterThan(0);
    expect(blockedLobs).toBeGreaterThan(0);
    expect(most).toBeLessThan(24);
  });

  it('a man whose lob is blocked keeps the way he was turned until he is down, and the ball leaves his hands when stepped through too', () => {
    for (const seed of [2, 9]) {
      const sim = new HoopsSim(sides.home, sides.away, seed);
      let prev = structuredClone(sim.snapshot());
      const [played, stepped] = [new Stage(prev), new Stage(prev)];
      const history: HoopsEvent[] = [];
      let [left, seen, first] = [false, 0, true];
      while (!sim.finished) {
        sim.step();
        const cur = structuredClone(sim.snapshot());
        history.push(...cur.events);
        for (const stage of [played, stepped]) readMoments(history, cur.tick, stage.moments, cur.men);
        for (let k = 0; k < 3; k++) {
          played.update(prev, cur, k / 3, 1 / 60, first);
          first = false;
          const m = played.moments;
          const since = prev.tick + k / 3 - m.blockTick;
          const now = played.bodies[m.blockOn]?.facing.left ?? false;
          if (m.blockOop && since >= 0 && since < 8) expect(now, `seed ${seed} t${prev.tick}`).toBe(left);
          left = played.bodies[cur.ball.kind === 'held' ? cur.ball.by : Math.max(0, m.blockOn)]!.facing.left;
        }
        stepped.update(prev, cur, 1, 0, true);
        const m = stepped.moments;
        if (m.blockOop && cur.tick === m.blockTick + 3) {
          seen++;
          // Still up where he had it, not down at the sim's own height for it.
          expect(stepped.ball.height, `seed ${seed} t${cur.tick}`).toBeGreaterThan(SHOW.lob * 16 * 0.7);
        }
        prev = cur;
      }
      expect(seen).toBeGreaterThan(0);
    }
  });

  it('a man who shoots again soon after a lob is not drawn catching another', () => {
    const sim = new HoopsSim(sides.home, sides.away, 46);
    let prev = structuredClone(sim.snapshot());
    const stage = new Stage(prev);
    const history: HoopsEvent[] = [];
    let gathers = 0;
    while (!sim.finished) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      history.push(...cur.events);
      readMoments(history, cur.tick, stage.moments, cur.men);
      stage.update(prev, cur, 1, 0, true);
      const lastShot = history.filter((e) => e.kind === 'shot').pop();
      const again = cur.phase === 'shot' && cur.ball.kind === 'held' && cur.ball.by === stage.moments.lobTo && lastShot !== undefined && lastShot.tick > stage.moments.lobTick;
      if (again) {
        gathers++;
        expect(stage.bodies[stage.moments.lobTo]!.picture.anim, `t${cur.tick}`).not.toBe('lob');
      }
      prev = cur;
    }
    expect(gathers).toBeGreaterThan(0);
  });
});

describe('the reel', () => {
  it('is asked for by address, kept in it, and ignored when it means nothing', () => {
    expect(parseHoopLabHash('#hooplab?reel=windmill').reel).toBe('windmill');
    expect(parseHoopLabHash('#hooplab?reel=nonsense').reel).toBeUndefined();
    const p = parseHoopLabHash('#hooplab?seed=3&reel=oop&tick=50');
    expect(parseHoopLabHash(hoopLabHash(p))).toEqual(p);
    expect(new Set(reelItems('all')!.filter((i) => !i.oop).map((i) => i.style)).size).toBe(DUNK_STYLES.length);
    expect(reelItems('all')!.some((i) => i.oop)).toBe(true);
  });

  it('plays the same every time, and through a Runner', () => {
    const make = reelFactory(sides.home, sides.away, reelItems('oop')!);
    const r = new Runner<HoopsSnapshot>(make, 5);
    r.seek(90);
    const s = make(5);
    for (let k = 0; k < 90; k++) s.step();
    expect(r.cur).toEqual(s.snapshot());
  });

  it('shows every dunk at both ends: in his hand till it is through, at the ring as it scores, nobody jumping about', () => {
    const items = reelItems('all')!;
    const sim = new ReelSim(sides.home, sides.away, 11, items);
    let prev = structuredClone(sim.snapshot());
    const stage = new Stage(prev);
    const history: HoopsEvent[] = [];
    const seen = new Set<string>();
    const pt = { x: 0, y: 0 };
    let floored = 0;
    const last = { x: 0, y: 0, tick: -1 };
    while (sim.tick < items.length * 2 * REEL.every) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      history.push(...cur.events);
      readMoments(history, cur.tick, stage.moments, cur.men);
      for (let k = 0; k < 3; k++) {
        stage.update(prev, cur, k / 3, 1 / 60, prev.tick === 0 && k === 0);
        const t = (prev.tick % REEL.every) + k / 3;
        const { item, dunker, dir } = at(items, prev.tick);
        const name = `${item.style}${item.oop ? ' oop' : ''} ${dir} t${t.toFixed(1)}`;
        const b = stage.bodies[dunker]!;
        if (stage.show?.part === 'air') {
          expect(stage.show, name).toMatchObject({ who: dunker, style: item.style, oop: item.oop });
          expect(stage.ball.by, name).toBe(dunker);
          expect(stage.ball.loose, name).toBe(false);
          seen.add(`${item.style}/${item.oop}/${dir}`);
        }
        const y = b.ground - b.up;
        if (stage.show && last.tick === Math.floor(prev.tick / REEL.every)) expect(Math.hypot(b.x - last.x, y - last.y), name).toBeLessThan(26);
        last.x = b.x;
        last.y = y;
        last.tick = Math.floor(prev.tick / REEL.every);
        if (t > MAKE - 0.5 && t < MAKE) {
          const hoop = hoopAt(dir);
          courtToWorld(hoop.x, hoop.y, HOOPS.court.rimHeight, pt);
          expect(Math.hypot(stage.ball.x - pt.x, stage.ball.ground - stage.ball.height - pt.y), name).toBeLessThan(7);
        }
        if (stage.bodies.some((q) => q.picture.anim === 'floored')) floored++;
      }
      prev = cur;
    }
    expect(seen.size).toBe(items.length * 2);
    expect(floored * (1 / 60)).toBeGreaterThan(items.length * 0.5);
    expect(TICK_S).toBe(0.05);
  });
});

const MAKE = REEL.gather + REEL.gatherFor + REEL.flight;
function at(items: NonNullable<ReturnType<typeof reelItems>>, tick: number): { item: (typeof items)[number]; dir: 1 | -1; dunker: number } {
  const n = Math.floor(tick / REEL.every);
  const dir = Math.floor(n / items.length) % 2 === 0 ? -1 : 1;
  return { item: items[n % items.length]!, dir, dunker: (dir > 0 ? 0 : 5) + [4, 2, 3, 1, 0][n % 5]! };
}
