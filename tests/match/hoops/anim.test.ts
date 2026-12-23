// tests/match/hoops/anim.test.ts — the view's animation-state selector: given the snapshot,
// the tick on screen and the moments just gone, each body's animation, frame and jump.
// Hand-made situations for each state, then a whole replayed match that must show every
// one of them, and the helpers round it (facing, the net, the rim, the crowd).
import { describe, expect, it } from 'vitest';
import { TICK_S } from '../../../src/match/core/engine';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { labSides } from '../../../src/match/hoops/sheets';
import { hoopOf } from '../../../src/match/hoops/court';
import type { HoopsBall, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import type { HoopsAnim } from '../../../src/match/hoops/view/art/players';
import { headingToScreen } from '../../../src/match/hoops/view/layout';
import { NET } from '../../../src/match/hoops/view/art/hoop';
import {
  ANIM,
  contester,
  crowdMood,
  dribbleFrame,
  dribbleHeight,
  emptyMoments,
  faceToward,
  netFrame,
  newPick,
  pickAnim,
  readMoments,
  rimShake,
  spriteView,
  type AnimPick,
  type Facing,
  type Moments,
  type Motion,
} from '../../../src/match/hoops/view/anim';

const T = 1 / TICK_S;

/** A half-court snapshot (seed 1), copied so each test can change it. */
function base(): HoopsSnapshot {
  const t = labSides('red', 'blue');
  const sim = new HoopsSim(t.home, t.away, 1);
  for (;;) {
    sim.step();
    const s = sim.snapshot();
    if (s.phase === 'half-court' && s.ball.kind === 'held') return structuredClone(s);
  }
}

const still = (): Motion => ({ speed: 0, cycle: 0, gather: -1 });
const pick = (i: number, s: HoopsSnapshot, opts: { time?: number; motion?: Partial<Motion>; moments?: Moments } = {}): AnimPick =>
  pickAnim(i, { ...still(), ...opts.motion }, { snap: s, time: opts.time ?? s.tick, moments: opts.moments ?? emptyMoments() }, newPick());

/** Put player i on the spot `at` metres from his attacked hoop, straight out. */
function standOff(s: HoopsSnapshot, i: number, metres: number): void {
  const p = s.players[i]!;
  const h = hoopOf(p.side);
  p.at = { x: h.x - (p.side === 'home' ? 1 : -1) * metres, y: h.y };
}

/** Move everyone else well away from player i (so nobody contests or gets in the way). */
function clearAround(s: HoopsSnapshot, i: number): void {
  s.players.forEach((p, k) => {
    if (k !== i) p.at = { x: 14, y: k < 5 ? 1 : 14 };
  });
}

describe('pickAnim: one state at a time', () => {
  it('a handler dribbling, his frame from the bounce; holding it, the triple threat', () => {
    const s = base();
    const by = (s.ball as Extract<HoopsBall, { kind: 'held' }>).by;
    s.ball = { kind: 'held', by, dribbling: true };
    for (const cycle of [0, 0.2, 0.45, 0.7]) {
      const p = pick(by, s, { motion: { cycle } });
      expect(p.anim).toBe('dribble');
      expect(p.frame).toBe(dribbleFrame(cycle));
    }
    s.ball = { kind: 'held', by, dribbling: false };
    expect(pick(by, s).anim).toBe('hold');
  });

  it('a passer winds and releases; the receiver gets his hands ready', () => {
    const s = base();
    const from = s.players[0]!;
    const to = s.players[1]!;
    s.ball = { kind: 'pass', from: from.at, to: to.at, t0: s.tick, ticks: 20, passer: 0, receiver: 1, fate: 'complete', by: null, setup: false };
    expect(pick(0, s)).toMatchObject({ anim: 'pass', frame: 0 });
    expect(pick(0, s, { time: s.tick + 0.15 * T })).toMatchObject({ anim: 'pass', frame: 1 });
    expect(pick(0, s, { time: s.tick + (ANIM.passRelease + 0.05) * T }).anim).not.toBe('pass');
    expect(pick(1, s, { time: s.tick + 18 }).anim).toBe('hold');
  });

  it('a jump shot: crouched in the gather, rising at its end, the release at the top and the follow-through', () => {
    const s = base();
    clearAround(s, 2);
    standOff(s, 2, 6);
    s.phase = 'shot';
    s.ball = { kind: 'held', by: 2, dribbling: false };
    const crouch = pick(2, s, { motion: { gather: 0 } });
    expect(crouch).toMatchObject({ anim: 'jumpShot', frame: 0, lift: 0 });
    const rising = pick(2, s, { motion: { gather: ANIM.gather - 0.02 } });
    expect(rising.anim).toBe('jumpShot');
    expect(rising.lift).toBeGreaterThan(0.3);
    const p = s.players[2]!;
    s.ball = { kind: 'shot', from: p.at, to: hoopOf(p.side), t0: s.tick, ticks: 20, shooter: 2, made: true, zone: 'three', points: 3, assist: null, fast: false };
    const release = pick(2, s, { time: s.tick + 0.05 * T });
    expect(release).toMatchObject({ anim: 'jumpShot', frame: 1 });
    expect(release.lift).toBeCloseTo(ANIM.jumpShot, 1);
    const follow = pick(2, s, { time: s.tick + 0.3 * T });
    expect(follow).toMatchObject({ anim: 'jumpShot', frame: 2 });
    expect(follow.lift).toBeLessThan(release.lift);
    expect(pick(2, s, { time: s.tick + 0.8 * T }).anim).not.toBe('jumpShot');
  });

  it('at the rim: a layup in the gather and the finish; a dunk for a big man who makes it', () => {
    const s = base();
    clearAround(s, 4);
    standOff(s, 4, 0.8);
    s.phase = 'shot';
    s.ball = { kind: 'held', by: 4, dribbling: false };
    expect(pick(4, s, { motion: { gather: 0.1 } })).toMatchObject({ anim: 'layup', frame: 0 });
    const p = s.players[4]!;
    const shot = (made: boolean, shooter: number): HoopsBall => ({ kind: 'shot', from: p.at, to: hoopOf(p.side), t0: s.tick, ticks: 12, shooter, made, zone: 'rim', points: 2, assist: null, fast: false });
    s.ball = shot(false, 4);
    const finish = pick(4, s, { time: s.tick + 0.1 * T });
    expect(finish).toMatchObject({ anim: 'layup', frame: 1 });
    expect(finish.lift).toBeGreaterThan(0.4);
    expect(s.players[4]!.pos).toBe('C');
    s.ball = shot(true, 4);
    expect(pick(4, s, { time: s.tick + 0.1 * T }).anim).toBe('dunk');
    expect(pick(4, s, { time: s.tick + 0.3 * T })).toMatchObject({ anim: 'dunk', frame: 1 });
    // A guard's made layup in the half court stays a layup.
    clearAround(s, 0);
    standOff(s, 0, 0.8);
    s.ball = shot(true, 0);
    expect(pick(0, s, { time: s.tick + 0.1 * T }).anim).toBe('layup');
  });

  it('the nearest defender within reach contests the shot; one further off does not', () => {
    const s = base();
    clearAround(s, 1);
    standOff(s, 1, 6);
    const sp = s.players[1]!;
    s.players[6]!.at = { x: sp.at.x + 0.9, y: sp.at.y };
    s.players[7]!.at = { x: sp.at.x + 1.6, y: sp.at.y };
    s.phase = 'shot';
    s.ball = { kind: 'shot', from: sp.at, to: hoopOf(sp.side), t0: s.tick, ticks: 20, shooter: 1, made: false, zone: 'three', points: 3, assist: null, fast: false };
    expect(contester(s)).toBe(6);
    const c = pick(6, s, { time: s.tick + 0.2 * T });
    expect(c).toMatchObject({ anim: 'contest', frame: 1 });
    expect(c.lift).toBeGreaterThan(0);
    expect(pick(7, s, { time: s.tick + 0.2 * T }).anim).not.toBe('contest');
    s.players[6]!.at = { x: sp.at.x + ANIM.contestM + 0.5, y: sp.at.y };
    s.players[7]!.at = { x: 14, y: 14 };
    expect(contester(s)).toBe(-1);
  });

  it('a steal: the stealer lunges and swipes; a defender reaching a pass lunges at it', () => {
    const s = base();
    const m = emptyMoments();
    m.stealTick = s.tick;
    m.stealPlayer = 7;
    m.stealSide = 'away';
    expect(pick(7, s, { moments: m })).toMatchObject({ anim: 'steal', frame: 0 });
    expect(pick(7, s, { moments: m, time: s.tick + 0.35 * T })).toMatchObject({ anim: 'steal', frame: 1 });
    expect(pick(7, s, { moments: m, time: s.tick + (ANIM.steal + 0.1) * T }).anim).not.toBe('steal');
    s.ball = { kind: 'pass', from: s.players[0]!.at, to: s.players[1]!.at, t0: s.tick, ticks: 10, passer: 0, receiver: 1, fate: 'intercepted', by: 8, setup: false };
    expect(pick(8, s, { time: s.tick + 8 }).anim).toBe('steal');
  });

  it('a rebound: the chaser goes up for the ball off the rim, then comes down with it', () => {
    const s = base();
    const p = s.players[9]!;
    s.phase = 'rebound';
    s.ball = { kind: 'loose', from: p.at, to: p.at, t0: s.tick, ticks: 10, fromLift: 3.05, chaser: 9 };
    s.ballAt = { x: p.at.x + 0.5, y: p.at.y };
    s.ballLift = 2.7;
    const up = pick(9, s);
    expect(up).toMatchObject({ anim: 'rebound', frame: 0 });
    expect(up.lift).toBeGreaterThan(0.5);
    s.ballLift = 1;
    const m = emptyMoments();
    m.reboundTick = s.tick;
    m.reboundPlayer = 9;
    expect(pick(9, s, { moments: m })).toMatchObject({ anim: 'rebound', frame: 1 });
  });

  it('the scorer and the passer who set it up celebrate, then play on', () => {
    const s = base();
    const m = emptyMoments();
    m.makeTick = s.tick;
    m.makePlayer = 3;
    m.makeAssist = 1;
    m.makeSide = 'home';
    expect(pick(3, s, { moments: m }).anim).toBe('celebrate');
    expect(pick(1, s, { moments: m, time: s.tick + 0.5 * T }).anim).toBe('celebrate');
    expect(pick(2, s, { moments: m }).anim).not.toBe('celebrate');
    expect(pick(3, s, { moments: m, time: s.tick + (ANIM.celebrate + 0.1) * T }).anim).not.toBe('celebrate');
  });

  it('without the ball: running when moving, a defensive stance on D, standing otherwise', () => {
    const s = base();
    const off = s.players.find((p) => p.side === s.offence && (s.ball.kind !== 'held' || s.ball.by !== p.id))!;
    const def = s.players.find((p) => p.side !== s.offence && contester(s) !== p.id)!;
    expect(pick(off.id, s, { motion: { speed: 4, cycle: 0.3 } })).toMatchObject({ anim: 'run', frame: 1 });
    expect(pick(def.id, s).anim).toBe('defend');
    expect(pick(off.id, s).anim).toBe('idle');
    s.phase = 'interval';
    expect(pick(def.id, s).anim).toBe('idle');
  });

  it('at full time the winners celebrate and the losers stand', () => {
    const s = base();
    s.phase = 'over';
    s.score = { home: 60, away: 52 };
    for (const p of s.players) expect(pick(p.id, s).anim).toBe(p.side === 'home' ? 'celebrate' : 'idle');
  });

  it('allocates nothing new when handed an out: the same object comes back', () => {
    const s = base();
    const out = newPick();
    expect(pickAnim(0, still(), { snap: s, time: s.tick, moments: emptyMoments() }, out)).toBe(out);
  });
});

describe('pickAnim over a whole replayed match', () => {
  it('shows every animation a coach should see, and the same picture for the same snapshot', () => {
    const t = labSides('red', 'blue');
    const sim = new HoopsSim(t.home, t.away, 7);
    const history: HoopsSnapshot['events'] = [];
    const seen = new Set<HoopsAnim>();
    const motions = Array.from({ length: 10 }, still);
    const gatherFrom = new Array<number>(10).fill(NaN);
    const m = emptyMoments();
    let prev = sim.snapshot();
    while (!sim.finished) {
      sim.step();
      const s = sim.snapshot();
      history.push(...s.events);
      readMoments(history, s.tick, m);
      for (let i = 0; i < 10; i++) {
        const mo = motions[i]!;
        mo.speed = Math.hypot(s.players[i]!.at.x - prev.players[i]!.at.x, s.players[i]!.at.y - prev.players[i]!.at.y) / TICK_S;
        const gathering = s.phase === 'shot' && s.ball.kind === 'held' && s.ball.by === i;
        if (!gathering) gatherFrom[i] = NaN;
        else if (Number.isNaN(gatherFrom[i]!)) gatherFrom[i] = s.tick;
        mo.gather = gathering ? (s.tick - gatherFrom[i]!) * TICK_S : -1;
        const a = pickAnim(i, mo, { snap: s, time: s.tick, moments: m }, newPick());
        const b = pickAnim(i, mo, { snap: structuredClone(s), time: s.tick, moments: { ...m } }, newPick());
        expect(b).toEqual(a);
        expect(a.lift).toBeGreaterThanOrEqual(0);
        expect(a.lift).toBeLessThan(1);
        seen.add(a.anim);
        mo.cycle += TICK_S * 2;
      }
      prev = s;
    }
    for (const a of ['idle', 'defend', 'run', 'dribble', 'hold', 'pass', 'jumpShot', 'layup', 'rebound', 'contest', 'steal', 'celebrate'] as const) expect(seen, a).toContain(a);
  }, 60_000);
});

describe('moments, the ball, facing, the net, the rim and the crowd', () => {
  const t = labSides('red', 'blue');
  const sim = new HoopsSim(t.home, t.away, 7);
  const history: HoopsSnapshot['events'] = [];
  while (!sim.finished && !history.some((e) => e.kind === 'make')) {
    sim.step();
    history.push(...sim.snapshot().events);
  }
  const make = history.find((e) => e.kind === 'make')!;

  it('readMoments finds the newest make up to the tick on screen, and nothing from after it', () => {
    const m = readMoments(history, make.tick + 5, emptyMoments());
    expect(m.makeTick).toBe(make.tick);
    expect(m.makePlayer).toBe(make.player);
    expect(m.makeSide).toBe(make.side);
    expect(readMoments(history, make.tick - 1, emptyMoments()).makeTick).toBe(-Infinity);
    // Long after, it has gone out of the window.
    expect(readMoments(history, make.tick + 10_000, emptyMoments()).makeTick).toBe(-Infinity);
  });

  it('the dribbled ball leaves the hand, touches the floor half way, and comes back', () => {
    expect(dribbleHeight(0)).toBeCloseTo(1);
    expect(dribbleHeight(0.5)).toBeCloseTo(0);
    expect(dribbleHeight(0.999)).toBeGreaterThan(0.9);
    expect([0, 0.2, 0.5, 0.7].map(dribbleFrame)).toEqual([0, 1, 2, 3]);
  });

  it('faces front, side or back, left or right, by the heading as it points on screen', () => {
    const facing = (dx: number, dy: number, from: Facing = { view: 'front', left: false }): Facing => faceToward(dx, dy, { ...from });
    expect(facing(-1, 0)).toEqual({ view: 'side', left: true });
    expect(facing(1, 0)).toEqual({ view: 'side', left: false });
    expect(facing(1, -1)).toEqual({ view: 'back', left: false });
    expect(facing(-1, 1)).toEqual({ view: 'front', left: true });
    // Straight up or down the screen, he keeps the side he was on; standing still, all of it.
    expect(facing(0.1, -1, { view: 'front', left: true })).toEqual({ view: 'back', left: true });
    expect(facing(0, 1, { view: 'back', left: true })).toEqual({ view: 'front', left: true });
    expect(facing(0, 0, { view: 'back', left: true })).toEqual({ view: 'back', left: true });
    // On the edge of side-on he stays as he was, so he doesn't flicker.
    const edge = Math.sin(0.31);
    expect(facing(1, edge, { view: 'side', left: false }).view).toBe('side');
    expect(facing(1, edge, { view: 'front', left: false }).view).toBe('front');
  });

  it('running at a hoop faces the way the isometric court does: home toward the camera and right, away up the screen and left', () => {
    const run = (vx: number, vy: number): Facing => {
      const h = headingToScreen(vx, vy);
      return faceToward(h.x, h.y, { view: 'side', left: false });
    };
    expect(run(1, 0)).toEqual({ view: 'front', left: false });
    expect(run(-1, 0)).toEqual({ view: 'back', left: true });
    expect(run(0, 1)).toEqual({ view: 'front', left: true });
    expect(run(0, -1)).toEqual({ view: 'back', left: false });
    // Across the screen is a diagonal of the floor.
    expect(run(1, -1)).toEqual({ view: 'side', left: false });
    expect(run(-1, 1)).toEqual({ view: 'side', left: true });
    // Until there is a profile to draw, side-on borrows the front view.
    expect((['front', 'side', 'back'] as const).map(spriteView)).toEqual(['front', 'front', 'back']);
  });

  it('the net swishes at the hoop scored on, the other stays at rest; a miss rattles the rim', () => {
    const m = emptyMoments();
    m.makeTick = 100;
    m.makeSide = 'home';
    expect(netFrame(m, 100, 1)).toBe(NET.swish);
    expect(netFrame(m, 100, -1)).toBe(NET.rest);
    expect(netFrame(m, 100 + 0.3 * T, 1)).toBe(NET.whip);
    expect(netFrame(m, 100 + ANIM.swish * T + 1, 1)).toBe(NET.rest);
    m.missTick = 200;
    m.missSide = 'away';
    expect(Math.abs(rimShake(m, 200, -1))).toBe(1);
    expect(rimShake(m, 200, 1)).toBe(0);
    expect(rimShake(m, 200 + ANIM.rattle * T + 1, -1)).toBe(0);
    expect([NET.swayA, NET.swayB]).toContain(netFrame(m, 201, -1));
  });

  it('the crowd gets up for the side that scored, then sits back down', () => {
    const s = base();
    const m = readMoments(history, make.tick, emptyMoments());
    expect(crowdMood(s, m, make.tick).mood).toBe(make.side);
    expect(crowdMood(s, m, make.tick + (ANIM.cheerMake + 0.5) * T).mood).toBe('calm');
    const beats = new Set([0, 3, 6, 9].map((k) => crowdMood(s, m, make.tick + k).beat));
    expect(beats.size).toBe(2);
  });
});
