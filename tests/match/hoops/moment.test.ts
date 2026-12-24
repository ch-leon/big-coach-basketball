// tests/match/hoops/moment.test.ts — which moments are played slowly and seen close, that
// both are put back after, that they can be switched off, and that none of it changes a match.
import { describe, expect, it } from 'vitest';
import { Runner } from '../../../src/match/core/engine';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim, hoopsFactory } from '../../../src/match/hoops/sim';
import { hoopOf } from '../../../src/match/hoops/court';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { emptyMoments, readMoments } from '../../../src/match/hoops/view/anim';
import { bigShot, MOMENT, playback, SlowMotion } from '../../../src/match/hoops/view/moment';
import type { Show } from '../../../src/match/hoops/view/show/choreo';

const { home, away } = labSides('red', 'blue');
/** Home's two-point shot half a second into its flight, `down` points behind, `left` seconds on the clock of quarter `quarter`. */
function shot(over: { down?: number; left?: number; quarter?: number; points?: 1 | 2 | 3; made?: boolean; far?: number } = {}): HoopsSnapshot {
  const s = structuredClone(new HoopsSim(home, away, 1).snapshot());
  const { down = 1, left = 20, quarter = 4, points = 2, made = true, far = 5 } = over;
  const hoop = hoopOf('home');
  const from = { x: hoop.x - far, y: hoop.y };
  s.tick = 1010;
  s.ball = { kind: 'shot', from, at: from, to: hoop, t0: 1000, ticks: 20, shooter: 0, made, zone: 'mid', points, assist: null, fast: false };
  s.offence = 'home';
  s.dir = 1;
  s.phase = 'shot';
  s.score = { home: 30, away: 30 + down };
  s.clock = { ...s.clock, quarter, quarters: 4, game: left, running: true };
  return s;
}
const why = (s: HoopsSnapshot): string | null => bigShot(s, emptyMoments(), s.tick)?.why ?? null;

describe('choosing the moment', () => {
  it('a shot for the lead in the last minute, from level or behind, in the last quarter or an overtime', () => {
    expect(why(shot())).toBe('lead');
    expect(why(shot({ down: 0 }))).toBe('lead');
    expect(why(shot({ down: 2, points: 3 }))).toBe('lead');
    expect(why(shot({ quarter: 5 }))).toBe('lead');
    expect(why(shot({ down: 2 }))).toBeNull();
    expect(why(shot({ down: -1 }))).toBeNull();
    expect(why(shot({ left: MOMENT.last + 1 }))).toBeNull();
    expect(why(shot({ quarter: 3 }))).toBeNull();
    expect(why(shot({ points: 1, down: 0 }))).toBeNull();
  });

  it('one that comes down after the clock has run out, in any quarter', () => {
    expect(why(shot({ quarter: 1, left: 0.4, down: 9 }))).toBe('buzzer');
    expect(why(shot({ quarter: 1, left: 0.6, down: 9 }))).toBeNull();
  });

  it('is slowed the same whether it goes in or not', () => {
    for (const time of [1000, 1004, 1010, 1019.9]) {
      const [a, b] = [true, false].map((made) => playback(null, bigShot(shot({ made }), emptyMoments(), time), true));
      expect(a).toEqual(b);
    }
  });

  it('leaves the camera be for a heave that would leave the window', () => {
    const s = shot({ left: 0.1, far: 16 });
    expect(playback(null, bigShot(s, emptyMoments(), 1010), true)).toEqual({ pace: MOMENT.pace, focus: 0 });
  });
});

describe('playing it', () => {
  it('eases down to its pace in the air, leans in, and is back to normal soon after it lands', () => {
    const at = (time: number): { pace: number; focus: number } => playback(null, bigShot(shot(), emptyMoments(), time), true);
    expect(at(1000).pace).toBe(1);
    expect(at(1002).pace).toBeLessThan(1);
    expect(at(1010)).toEqual({ pace: MOMENT.pace, focus: MOMENT.focus });
    const s = shot();
    s.score.home += 2;
    s.ball = { kind: 'loose', from: { x: 26, y: 7 }, to: { x: 26, y: 7 }, t0: 1020, ticks: 10, fromLift: 3, chaser: 5 };
    s.phase = 'inbound';
    const m = { ...emptyMoments(), makeTick: 1020, makePlayer: 0, makeSide: 'home' as const, makePoints: 2 };
    const after = (t: number): { pace: number; focus: number } => playback(null, bigShot(s, m, t), true);
    expect(after(1020).pace).toBeCloseTo(MOMENT.pace, 6);
    expect(after(1024).pace).toBeGreaterThan(MOMENT.pace);
    expect(after(1020 + MOMENT.back * 20)).toEqual({ pace: 1, focus: 0 });
    // Missed, it is over as it comes off the rim; at full time too, when the clock stands still.
    expect(playback(null, bigShot(s, emptyMoments(), 1021), true)).toEqual({ pace: 1, focus: 0 });
    expect(playback(null, bigShot({ ...s, phase: 'over' }, m, 1020), true)).toEqual({ pace: 1, focus: 0 });
  });

  it('a dunk keeps its own show, and switched off everything is at one pace', () => {
    const show: Show = { part: 'air', who: 0, style: 'windmill', oop: false, a: 0.5, s: -0.3 };
    const big = bigShot(shot(), emptyMoments(), 1010);
    expect(playback(show, big, true).pace).toBeLessThan(MOMENT.pace);
    expect(playback(show, big, false)).toEqual({ pace: 1, focus: 0 });
    expect(playback(null, big, false)).toEqual({ pace: 1, focus: 0 });
  });

  it('the switch is remembered, and a device that asks for less motion has it off', () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    const a = new SlowMotion(store, false);
    expect(a.on).toBe(true);
    a.toggle();
    expect(a.on).toBe(false);
    expect(new SlowMotion(store, false).on).toBe(false);
    a.toggle();
    expect(new SlowMotion(store, false).on).toBe(true);
    const calm = new SlowMotion(store, true);
    calm.toggle();
    expect(calm.on).toBe(false);
    expect(new SlowMotion(store, false).on).toBe(true);
    expect(new SlowMotion(undefined, false).on).toBe(true);
  });

  it('never changes the match: played slowly through its big moments, it is the match it was', () => {
    const run = (slow: boolean): { events: unknown; score: unknown; tick: number; slowed: number } => {
      const r = new Runner<HoopsSnapshot>(hoopsFactory(home, away), 1);
      r.play();
      r.setSpeed(1);
      const m = emptyMoments();
      let slowed = 0;
      while (!r.finished) {
        readMoments(r.history, r.cur.tick, m, r.cur.men);
        const { pace } = playback(null, bigShot(r.prev, m, r.prev.tick + r.alpha), slow);
        if (pace < 1) slowed++;
        r.update(45 * pace);
      }
      return { events: r.history, score: r.cur.score, tick: r.tick, slowed };
    };
    const [slow, plain] = [run(true), run(false)];
    expect(slow.slowed).toBeGreaterThan(10);
    expect(plain.slowed).toBe(0);
    expect({ ...slow, slowed: 0 }).toEqual({ ...plain, slowed: 0 });
  });
});
