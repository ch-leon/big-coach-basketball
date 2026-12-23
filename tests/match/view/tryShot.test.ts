// tests/match/view/tryShot.test.ts — a try's celebration (#1568): the camera holds the scorer from his
// rise until he is done, at ×1 he has time to be read, and a tap or a faster speed gets past it. The
// match itself never changes.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { LivePlayback, type LivePlaybackOptions, type LivePlaybackScene } from '../../../src/match/view/livePlayback';
import { FRAME_MARGIN } from '../../../src/match/view/kickLayer';
import { SHOT_HALF_W, SHOT_IN, SHOT_OUT, SHOT_PACE, SHOT_UP, SHOT_ZOOM_STEPS, shotFrame, shotHeld, shotMargin, shotPace, tryShot } from '../../../src/match/view/tryShot';
import { MOB_IN, MOB_HOLD, MOB_OPEN, tryScene } from '../../../src/match/view/tryMob';
import { LIVE } from '../../../src/match/league/live/knobs';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning } from '../../../src/match/league/tuning';
import { DEFAULT_AWAY, DEFAULT_HOME, labSheet } from '../../../src/match/lab/sheets';
import { fieldToWorldPoint } from '../../../src/scenes/matchField';
import { toFieldPt } from '../../../src/match/core/field';
import { ZOOM_DEFAULT, zoomForBeat } from '../../../src/world/readability';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';
import type { MatchOverlayHandle } from '../../../src/ui/screens/matchOverlay';

const home = labSheet(DEFAULT_HOME), away = labSheet(DEFAULT_AWAY);
/** The lab's seed 1: its first try, at the right end, and one at the left. */
const FIRST = 1221, LEFT = 4911;
// Found with the hooker always at dummy-half (before engine revision 48).
let restore = (): void => {};
beforeAll(() => { restore = applyTuning({ 'dhCover.on': 0, 'live.restartChaseOn': 0 }); });
afterAll(() => restore());

const snap = (kind: string, scorer?: Partial<PlayerSnap>, tick = 130): Snapshot => ({
  tick, phase: { kind, since: 100, golden: false }, events: [], label: '', ball: { x: 0, y: 30, lift: 0, holder: null },
  players: [{ side: 'home', slot: 3, x: 0, y: 30, pose: 'dive', headX: 1, speed: 0, ...scorer }],
}) as unknown as Snapshot;

describe('the shot (#1568)', () => {
  it('is only ever of an awarded scorer', () => {
    expect(tryShot(snap('try', { tryTick: 100 }))).toEqual({ side: 'home', slot: 3, age: 30 });
    // A held-up carrier, a dive in open play, the conversion after it.
    expect(tryShot(snap('tackle'))).toBeNull();
    expect(tryShot(snap('play'))).toBeNull();
    expect(tryShot(snap('conversion', { tryTick: 100 }))).toBeNull();
  });

  it('starts after the grounding, ends before the conversion, and stays out of fast playback', () => {
    const at = (age: number, speed = 1) => shotHeld({ side: 'home', slot: 3, age }, speed);
    expect(at(SHOT_IN - 1)).toBe(false);
    expect(at(SHOT_IN)).toBe(true);
    expect(at(SHOT_OUT - 1)).toBe(true);
    expect(at(SHOT_OUT)).toBe(false);
    expect(SHOT_IN).toBeGreaterThan(10); // the dive is LIVE's first ten ticks
    expect(SHOT_OUT).toBeLessThan(LIVE.tryTicks);
    expect(at(30, 4)).toBe(false);
    expect(shotHeld(null, 1)).toBe(false);
  });

  it('slows only his reaction, easing in and out', () => {
    expect(shotPace(0)).toBe(1);
    expect(shotPace(30)).toBeCloseTo(SHOT_PACE);
    expect(shotPace(LIVE.tryTicks)).toBeCloseTo(1);
    for (let a = 0; a < LIVE.tryTicks; a++) expect(Math.abs(shotPace(a + 1) - shotPace(a))).toBeLessThan(0.15);
  });

  it.each([[844, 390, 2], [667, 375, 2], [568, 320, 2, 1], [844, 390, 1.5], [390, 844, 2], [1280, 800, 1]])('holds the whole man clear of the overlay at %i×%i, density %s', (w, h, density, steps = SHOT_ZOOM_STEPS) => {
    const base = zoomForBeat(ZOOM_DEFAULT, { width: w, height: h }, density);
    const view = { width: w * density, height: h * density };
    const feet = { x: 500, y: 300 };
    const f = shotFrame(feet, view, base, density);
    expect(Number.isInteger(f.zoom)).toBe(true);
    expect(f.zoom).toBe(base + steps);
    const css = (x: number, y: number) => [((x - f.cx) * f.zoom + view.width / 2) / density, ((y - f.cy) * f.zoom + view.height / 2) / density] as const;
    const [left, top] = css(feet.x - SHOT_HALF_W, feet.y - SHOT_UP);
    const [right, foot] = css(feet.x + SHOT_HALF_W, feet.y);
    expect(left).toBeGreaterThanOrEqual(FRAME_MARGIN.left);
    expect(right).toBeLessThanOrEqual(w - shotMargin(w, h).right);
    expect(top).toBeGreaterThanOrEqual(FRAME_MARGIN.top);
    expect(foot).toBeLessThanOrEqual(h - FRAME_MARGIN.bottom);
    // A short landscape phone has the Replay chip beside him: 16 px in, a line up to 36vw, 48 px of padding and countdown.
    if (h <= 450) expect(left).toBeGreaterThanOrEqual(16 + Math.min(0.36 * w, 300) + 48);
    expect(shotMargin(w, h).left).toBeGreaterThanOrEqual(FRAME_MARGIN.left);
  });
});

const noop: unknown = new Proxy(function () {}, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
function fakeScene(): LivePlaybackScene & Phaser.Scene {
  const actor = () => ({ sprite: { x: 0, y: 0, flipX: false }, place() {}, play() {} });
  const base = {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) },
    ball: { place() {} },
    cameras: { main: { zoom: 1, worldView: { x: 0, y: 0, width: 800, height: 400 }, shake() {} } },
    fieldToWorld: (fx: number, fy: number) => ({ x: fx * 10, y: fy * 4 }),
    focus: { carrier() {} },
    sideColors: { home: 0xffffff, away: 0 },
  };
  return new Proxy(base, { get: (t, p) => (p in t ? (t as Record<string | symbol, unknown>)[p] : noop) }) as unknown as LivePlaybackScene & Phaser.Scene;
}

/** Seed 1, a few ticks before its first try. */
function atTheTry(opts: Partial<LivePlaybackOptions> = {}) {
  const setPlayOn = vi.fn();
  const pb = new LivePlayback(fakeScene(), {
    home, away, seed: 1, weather: 'clear', calls: [], speed: 1, keyMoments: () => true, fixture: undefined, closeUpDone: () => {},
    overlay: { setPlayOn, setTackle() {}, setClock() {}, comment() {}, offerReplay() {}, caughtUp() {} } as unknown as MatchOverlayHandle,
    resumeAt: FIRST - 3, ...opts,
  });
  return { pb, setPlayOn };
}
/** Real ms from the award to the conversion, and the ages the camera was on the scorer. */
function watch(pb: LivePlayback) {
  let ms = 0;
  const ages: number[] = [];
  for (let i = 0; i < 2000 && pb.controlPhase !== 'conversion'; i++) {
    pb.update(16);
    if (pb.controlPhase === 'try') ms += 16;
    if (pb.celebration) ages.push(pb.celebration.age);
  }
  return { ms, ages };
}

describe('in a match (#1568)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('takes about four seconds from the award to the conversion at ×1, with the camera on him through his reaction', () => {
    const { pb, setPlayOn } = atTheTry();
    const { ms, ages } = watch(pb);
    expect(ms).toBeGreaterThan(3600);
    expect(ms).toBeLessThan(4300);
    expect([ages[0], ages[ages.length - 1]]).toEqual([SHOT_IN, SHOT_OUT - 1]);
    expect(pb.tick).toBe(FIRST + LIVE.tryTicks);
    expect(pb.celebration).toBeNull();
    expect(setPlayOn.mock.calls.some(([tap]) => tap)).toBe(true);
    expect(setPlayOn.mock.lastCall![0]).toBeNull();
  });

  it('respects a faster speed: no extra time at ×2, and no shot once a tap or the setting lets it run', () => {
    const two = watch(atTheTry({ speed: 2 }).pb);
    expect(two.ms).toBeLessThan(3200);
    const off = watch(atTheTry({ speed: 4, keyMoments: () => false }).pb);
    expect(off.ms).toBeLessThan(1500);
    expect(off.ages).toEqual([]);
    const { pb } = atTheTry();
    while (!pb.celebration) pb.update(16);
    pb.setSpeed(4);
    expect(pb.celebration).toBeNull();
  });

  it('Play on goes straight to the conversion with nothing missed', () => {
    const events = (play: boolean) => {
      const { pb } = atTheTry();
      while (!pb.celebration) pb.update(16);
      if (play) {
        expect(pb.canPlayOn).toBe(true);
        pb.playOn();
        expect(pb.controlPhase).toBe('conversion');
        expect(pb.tick).toBe(FIRST + LIVE.tryTicks);
      }
      while (pb.tick < FIRST + 400) pb.update(16);
      const seen = pb.recordedEvents.map((e) => JSON.stringify(e));
      return { seen, score: pb.controlPicture.score };
    };
    expect(events(true)).toEqual(events(false));
  });

  it('Play on does nothing outside a try or while the match is held', () => {
    const { pb } = atTheTry();
    const tick = pb.tick;
    pb.playOn();
    expect(pb.tick).toBe(tick);
    while (!pb.celebration) pb.update(16);
    pb.hold();
    const held = pb.tick;
    pb.playOn();
    expect(pb.canPlayOn).toBe(false);
    expect(pb.tick).toBe(held);
  });

  it('lets go at once when the match is skipped, and never moves in under reduced motion', () => {
    const { pb } = atTheTry({ skipElsewhere: () => new Promise(() => {}) });
    while (!pb.celebration) pb.update(16);
    pb.skip();
    expect(pb.celebration).toBeNull();
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    expect(watch(atTheTry().pb).ages).toEqual([]);
  });
});

describe('the gather leaves the camera\'s side open (#1568)', () => {
  it('keeps mates from standing over a scorer at the left end, and nobody jumps', () => {
    const sim = new LiveSim(home, away, 1, { touchJudges: true });
    while (sim.tick < LEFT) sim.step();
    const world = (p: { x: number; y: number }) => { const f = toFieldPt(p); return fieldToWorldPoint(f.fx, f.fy, 0); };
    let last: Map<number, { x: number; y: number }> | null = null;
    for (let age = 0; age < LIVE.tryTicks; age++) {
      const s = sim.snapshot();
      const { scorer, offsets } = tryScene(s)!;
      expect(scorer.x).toBeLessThan(1);
      const him = world(scorer);
      const now = new Map(s.players.filter((p) => p.side === scorer.side && p !== scorer).map((p) => {
        const o = offsets.find((q) => q.slot === p.slot);
        return [p.slot, { x: p.x + (o?.dx ?? 0), y: p.y + (o?.dy ?? 0) }] as const;
      }));
      for (const [slot, at] of now) {
        const w = world(at);
        // In front of him, a mate is clear to the side or a body's height down the screen.
        if (age >= MOB_IN + 4 && age <= MOB_HOLD) expect(w.y - him.y > 2 && w.y - him.y < 25 && Math.abs(w.x - him.x) < 17, `slot ${slot}, age ${age}`).toBe(false);
        const was = last?.get(slot);
        if (was) expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(1.7);
      }
      last = now;
      sim.step();
    }
    expect(MOB_OPEN).toBeGreaterThan(1);
  }, 20000);
});
