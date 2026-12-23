// tests/match/view/runOn.test.ts — the sides run out for a half (docs/specs/match-intros.md): every man
// from the tunnel to exactly where the sim has him, and the match the same with it or without it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewGame } from '../../../src/core/state';
import { sideSheet } from '../../../src/match/balance/measure';
import { LiveSim } from '../../../src/match/league/live';
import { NINES } from '../../../src/match/league/rules';
import { LivePlayback, type LivePlaybackScene } from '../../../src/match/view/livePlayback';
import { RUN_BACK_MS, RUN_DONE, RUN_FAST_MS, RUN_OUT_MS, RUN_STILL_MS, runOnMs, runOnScene } from '../../../src/match/view/runOn';
import { TUNNEL } from '../../../src/match/view/walkOff';
import { toFieldPt } from '../../../src/match/core/field';
import type { Snapshot } from '../../../src/match/core/snapshot';
import type Phaser from 'phaser';

vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));

const home = sideSheet('H', { rating: 60 }); const away = sideSheet('A', { rating: 60 });
const first = () => new LiveSim(home, away, 5).snapshot();

describe('the run-out picture', () => {
  it('nobody is out before it begins, and everyone is on his spot at the end', () => {
    const s = first();
    expect(runOnScene(s, { ms: null, total: RUN_OUT_MS }).men.every((m) => m.alpha === 0)).toBe(true);
    for (const run of [{ ms: RUN_OUT_MS, total: RUN_OUT_MS }, RUN_DONE, { ms: RUN_STILL_MS, total: RUN_STILL_MS, still: true }]) {
      expect(runOnScene(s, run).men.every((m) => m.alpha === 1 && m.dx === 0 && m.dy === 0 && m.action === null)).toBe(true);
    }
  });

  it('each man runs a straight line from the tunnel, always closer to his spot, never jumping', () => {
    const s = first();
    for (const total of [RUN_OUT_MS, RUN_BACK_MS, RUN_FAST_MS]) {
      const far = new Map<string, number>();
      let seen = 0;
      for (let ms = 0; ms <= total; ms += 16) {
        for (const m of runOnScene(s, { ms, total }).men) {
          const key = `${m.side}/${m.slot}`; const p = s.players.find((q) => q.side === m.side && q.slot === m.slot)!;
          if (m.alpha === 0) { expect(far.has(key)).toBe(false); continue; }
          const left = Math.hypot(m.dx, m.dy);
          const before = far.get(key);
          if (before !== undefined) { expect(left).toBeLessThanOrEqual(before); expect(before - left).toBeLessThan(0.5); }
          far.set(key, left);
          if (left > 0) {
            seen++;
            const gateX = TUNNEL.x + (m.side === 'home' ? -TUNNEL.sideM : TUNNEL.sideM);
            const cross = (p.x + m.dx - gateX) * (p.y - TUNNEL.y) - (p.y + m.dy - TUNNEL.y) * (p.x - gateX);
            expect(Math.abs(cross)).toBeLessThan(1e-6);
          }
        }
      }
      expect(far.size).toBe(18); expect(seen).toBeGreaterThan(0);
    }
  });

  it('is short at speed and a fade under reduced motion', () => {
    expect(runOnMs(1, 1, false)).toBe(RUN_OUT_MS); expect(runOnMs(2, 2, false)).toBe(RUN_BACK_MS);
    expect(runOnMs(1, 8, false)).toBe(RUN_FAST_MS); expect(runOnMs(2, 1, true)).toBe(RUN_STILL_MS);
  });
});

const noop: unknown = new Proxy(function () {}, { get: (_t, p) => p === Symbol.toPrimitive ? () => 0 : noop, apply: () => noop });
function scene(): LivePlaybackScene & Phaser.Scene {
  const actor = () => ({ sprite: { x: 0, y: 0, flipX: false }, place(this: { sprite: { x: number } }, x: number) { this.sprite.x = x; }, play() {}, fade() {}, setSpriteVisible() {} });
  const base: Record<string | symbol, unknown> = {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) }, ball: { place() {} },
    cameras: { main: { zoom: 1, worldView: { x: 0, y: 0, width: 800, height: 400 }, shake() {}, centerOn() {} } },
    fieldToWorld: (fx: number, fy: number) => ({ x: fx * 10, y: fy * 4 }), focus: { carrier() {} }, sideColors: { home: 0xffffff, away: 0 }, officials: undefined,
  };
  return new Proxy(base, { get: (t, p) => p in t ? t[p] : noop }) as unknown as LivePlaybackScene & Phaser.Scene;
}

describe('the held kick-offs', () => {
  const restoreHalf = NINES.halfMinutes;
  beforeEach(() => { createNewGame('Run Out', 3); NINES.halfMinutes = 1; });
  afterEach(() => { NINES.halfMinutes = restoreHalf; });
  const make = (on = scene(), seed = 9) => new LivePlayback(on, { home, away, fixture: undefined, seed, overlay: null, closeUpDone() {}, calls: [] } as unknown as ConstructorParameters<typeof LivePlayback>[1]);
  const until = (pb: LivePlayback, done: () => boolean) => { for (let i = 0; i < 20000 && !done(); i++) pb.update(50); expect(done()).toBe(true); };

  it('holds the first kick-off until they are out, then plays on', () => {
    const pb = make();
    pb.stageRunOn(1);
    pb.update(5000);
    expect(pb.tick).toBe(0); expect(pb.runOnStaged).toBe(true); expect(pb.breakKind).toBeNull();
    const done = vi.fn();
    pb.startRunOn(done);
    pb.update(RUN_OUT_MS - 100);
    expect(pb.tick).toBe(0); expect(done).not.toHaveBeenCalled();
    pb.update(200);
    expect(done).toHaveBeenCalledOnce(); expect(pb.runningOn).toBe(false);
    pb.update(100);
    expect(pb.tick).toBeGreaterThan(0);
  });

  it("stands still under the player's own pause", () => {
    const pb = make();
    pb.stageRunOn(1); pb.startRunOn(); pb.hold();
    pb.update(RUN_OUT_MS * 2);
    expect(pb.runningOn).toBe(true);
    pb.release();
    pb.update(RUN_OUT_MS);
    expect(pb.runningOn).toBe(false);
  });

  it('stages the second half on its first tick, hurried or not, and the match is the same', () => {
    const plain = make();
    until(plain, () => plain.finished);
    for (const hurry of [false, true]) {
      const pb = make();
      expect(pb.armRunOn()).toBe(false); // not at the break
      until(pb, () => pb.breakKind === 'half-time');
      expect(pb.armRunOn()).toBe(true);
      if (hurry) pb.hurryBreak();
      else until(pb, () => pb.runOnStaged);
      expect(pb.runOnStaged).toBe(true); expect(pb.half).toBe(2);
      const at = pb.tick;
      pb.update(3000);
      expect(pb.tick).toBe(at);
      pb.startRunOn(); pb.endRunOn();
      until(pb, () => pb.finished);
      expect(pb.score).toEqual(plain.score); expect(pb.tick).toBe(plain.tick);
      expect(pb.recordedEvents).toEqual(plain.recordedEvents);
    }
  }, 30_000);

  it('nobody steps back to his half-time place as the run ends', () => {
    const s = scene();
    const pb = make(s, 22);
    until(pb, () => pb.breakKind === 'half-time');
    pb.armRunOn(); pb.hurryBreak(); pb.startRunOn();
    const { cur, prev } = (pb as unknown as { runner: { cur: Snapshot; prev: Snapshot } }).runner;
    // Someone has to have been near enough to his spot at the break to be drawn between the two (LiveView's SNAP_M).
    const near = cur.players.filter((p) => { const was = prev.players.find((q) => q.side === p.side && q.slot === p.slot)!; const d = Math.hypot(p.x - was.x, p.y - was.y); return d > 1 && d < 4; });
    expect(near.length).toBeGreaterThan(0);
    const spots = () => cur.players.filter((p) => !p.binned && !p.absent).map((p) => Math.abs(s.players[p.side][p.slot]!.sprite.x - toFieldPt(p).fx * 10));
    pb.update(RUN_BACK_MS + 1); // the frame the run ends on
    expect(pb.runningOn).toBe(false); expect(pb.tick).toBe(cur.tick);
    expect(Math.max(...spots())).toBeLessThan(1);
    pb.update(20); // …and the next, before the match has ticked
    expect(pb.tick).toBe(cur.tick);
    expect(Math.max(...spots())).toBeLessThan(1);
  });

  it('Skip lets go of a held kick-off', () => {
    const pb = make();
    pb.stageRunOn(1);
    pb.skip();
    expect(pb.finished).toBe(true); expect(pb.runningOn).toBe(false);
  });
});
