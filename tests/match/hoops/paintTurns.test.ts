// tests/match/hoops/paintTurns.test.ts — a frame paints only a few new pictures of players, and
// some keep the one they have on (art/hooper/frames.ts). Whoever waits, the ball is drawn once,
// nobody is drawn as another man, and nobody waits long, however fast the match is played.
import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../../../src/art/pixel';
import { Runner, TICK_S } from '../../../src/match/core/engine';
import { labSides } from '../../../src/match/hoops/sheets';
import { hoopsFactory } from '../../../src/match/hoops/sim';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { readMoments } from '../../../src/match/hoops/view/anim';
import { FRAME_H, FRAME_W, type Hooper } from '../../../src/match/hoops/view/art/hooper/body';
import { HooperFrames, PAINT, type Worn } from '../../../src/match/hoops/view/art/hooper/frames';
import type { HooperPicture } from '../../../src/match/hoops/view/art/hooper/picture';
import { Stage } from '../../../src/match/hoops/view/stage';

const FRAME_MS = 1000 / 60;
/** Long enough for a quarter break and its substitutions. */
const TICKS = 3600;

describe('players painted a few at a time', () => {
  it.each([1, 4, 8])('at ×%i the ball is drawn once, every man is himself and nobody waits long', (speed) => {
    const t = labSides('red', 'blue');
    const r = new Runner<HoopsSnapshot>(hoopsFactory(t.home, t.away), 1);
    const stage = new Stage(r.cur);
    const frames = new HooperFrames();
    const out = new PixelBuffer(FRAME_W, FRAME_H);
    const worn = (): Worn => ({ shown: '', man: null, ball: false, waited: 0 });
    const [floor, bench] = [stage.bodies.map(worn), stage.bench.seats.map(worn)];
    const wrong: string[] = [];
    let waits = 0;
    let first = true;
    const dress = (on: Worn, h: Hooper, p: HooperPicture, late: number[], k: number): void => {
      const key = frames.next(on, h, p);
      if (key !== null) frames.read(h, p, out, key);
      late[k] = on.shown === frames.key(h, p) ? 0 : late[k]! + 1;
      if (late[k]) waits++;
      if (on.man !== h) wrong.push(`${r.tick}: drawn as another man`);
      if (late[k]! > PAINT.wait) wrong.push(`${r.tick}: ${late[k]} frames behind`);
    };
    const late = { floor: floor.map(() => 0), bench: bench.map(() => 0) };
    r.setSpeed(speed);
    r.play();
    while (r.tick < TICKS) {
      r.update(FRAME_MS);
      readMoments(r.history, r.cur.tick, stage.moments, r.cur.men);
      stage.update(r.prev, r.cur, r.alpha, (FRAME_MS / 1000) * speed, first, r.history);
      frames.begin(first);
      first = false;
      stage.bodies.forEach((b, i) => dress(floor[i]!, b.hooper, b.picture, late.floor, i));
      stage.bench.seats.forEach((s, i) => {
        const man = stage.men[s.man];
        if (man) dress(bench[i]!, man, s.picture, late.bench, i);
      });
      const balls = floor.filter((w) => w.ball).length + (stage.ball.loose ? 1 : 0);
      if (balls !== 1) wrong.push(`${r.tick}: ${balls} balls`);
    }
    expect(TICKS * TICK_S).toBeGreaterThan(120);
    expect(waits, 'nobody ever had to wait').toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  }, 60_000);
});
