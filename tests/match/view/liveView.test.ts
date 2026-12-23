// tests/match/view/liveView.test.ts — snapshots → sprite placement with
// interpolation (BAK-207 view/). Fake actors, real field projection.
// Screen positions and the pinned seed-1 passes were recorded on the 100m field.
import '../../helpers/beforeGoldStars';
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { describe, it, expect } from 'vitest';
import { LIFT_PX_PER_M, LiveView, type ActorView, type BallView } from '../../../src/match/view/liveView';
import { fieldOffsetX, fieldToWorldPoint } from '../../../src/scenes/matchField';
import { FIELD_WIDTH, toFieldPt } from '../../../src/match/core/field';
import { copySnapshot, type Snapshot, type PlayerSnap } from '../../../src/match/core/snapshot';
import { replayRange, replayTo } from '../../../src/match/core/engine';
import { LiveSim } from '../../../src/match/league/live';
import { labSheet, DEFAULT_HOME, DEFAULT_AWAY } from '../../../src/match/lab/sheets';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { caseSnapshot } from '../../../src/labs/art/contactCases';

interface FakeActor extends ActorView {
  x: number;
  y: number;
  depth: number;
  anim: string;
  faceLeft: boolean;
  scale: number;
}

function actor(): FakeActor {
  const a: FakeActor = {
    x: 0,
    y: 0,
    depth: 0,
    anim: '',
    faceLeft: false,
    scale: 1,
    place(x, y, depth) {
      a.x = x;
      a.y = y;
      a.depth = depth;
    },
    play(anim, faceLeft, timeScale) {
      a.anim = anim;
      a.faceLeft = faceLeft;
      a.scale = timeScale;
    },
  };
  return a;
}

function surface() {
  const off = fieldOffsetX();
  const ball = { x: 0, y: 0, lift: 0, depth: 0 } as BallView & { x: number; y: number; lift: number; depth: number };
  ball.place = (x, y, lift, depth) => Object.assign(ball, { x, y, lift, depth });
  const marks: ({ side: string; x: number; y: number } | null)[] = [];
  return {
    players: { home: Array.from({ length: 9 }, actor), away: Array.from({ length: 9 }, actor) },
    ball,
    marks,
    fieldToWorld: (fx: number, fy: number) => fieldToWorldPoint(fx, fy, off),
    focus: { carrier: (t: { side: 'home' | 'away'; x: number; y: number } | null) => void marks.push(t) },
  };
}

const player = (over: Partial<PlayerSnap>): PlayerSnap => ({ side: 'home', slot: 0, x: 50, y: FIELD_WIDTH / 2, pose: 'idle', headX: 1, speed: 0, ...over });

function snap(tick: number, players: PlayerSnap[], ball: Snapshot['ball']): Snapshot {
  return { tick, players, ball, label: '', events: [] };
}

describe('LiveView', () => {
  it('draws the real participants together, restores them after contact and paints only one ball', () => {
    const groups: unknown[] = []; const hidden = new Set<string>(); const balls: boolean[] = [];
    const s = { ...surface(), contact: { paint: (...args: unknown[]) => { groups.push(args[1]); } } };
    for (const side of ['home', 'away'] as const) s.players[side].forEach((actor, slot) => {
      actor.paint = () => {};
      actor.setSpriteVisible = visible => { if (visible) hidden.delete(`${side}/${slot}`); else hidden.add(`${side}/${slot}`); };
    });
    s.ball.setRendered = visible => balls.push(visible);
    const view = new LiveView(s);
    let previous = caseSnapshot('three', 0);
    for (let tick = 1; tick <= 30; tick++) { const next = caseSnapshot('three', tick); view.draw(previous, next, 1); previous = next; }
    expect([...hidden].sort()).toEqual(['away/1', 'away/5', 'away/7', 'home/4']);
    expect(groups[groups.length - 1]).not.toBeNull(); expect(balls[balls.length - 1]).toBe(false);
    for (let tick = 31; tick <= 58; tick++) { const next = caseSnapshot('three', tick); view.draw(previous, next, 1); previous = next; }
    expect(hidden.size).toBe(0); expect(groups[groups.length - 1]).toBeNull();
    const loose = { ...previous, tick: previous.tick + 1, ball: { ...previous.ball, holder: null } };
    view.draw(previous, loose, 1); expect(balls[balls.length - 1]).toBe(true);
  });

  it('hands the ball to the actual interceptor once and restores the same take after a seek', () => {
    const home = labSheet(DEFAULT_HOME), away = labSheet(DEFAULT_AWAY);
    const factory = (seed: number) => new LiveSim(home, away, seed);
    // The take moves when a quick tap changes the match. Find one whose pass is still in the air.
    let hit: { seed: number; tick: number } | undefined;
    for (const seed of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 18, 26, 37, 1]) {
      const sim = factory(seed);
      let prev = sim.snapshot();
      while (!sim.finished && sim.tick < 12_000) {
        sim.step();
        const cur = sim.snapshot();
        const player = cur.interception?.player;
        const receiver = prev.ball.flight?.receiver;
        const runner = player && prev.players.find(p => p.side === player.side && p.slot === player.slot && p.who === player.who);
        if (player && receiver && runner?.pose === 'run' && receiver.side === player.side && receiver.slot === player.slot
          && cur.events.some(e => e.kind === 'intercept' && e.side === player.side && e.slot === player.slot)) {
          hit = { seed, tick: cur.tick };
          break;
        }
        prev = cur;
      }
      if (hit) break;
    }
    expect(hit).toBeDefined();
    const [air, take, turn, gather] = replayRange(factory, hit!.seed, hit!.tick - 1, hit!.tick + 2, copySnapshot) as [Snapshot, Snapshot, Snapshot, Snapshot];
    const ref = take.interception!.player;
    expect(air.ball.flight?.receiver).toEqual(ref);
    expect(take.events.some(e => e.kind === 'intercept' && e.side === ref.side && e.slot === ref.slot)).toBe(true);
    expect(gather.interception).toEqual(replayTo(factory, hit!.seed, gather.tick).interception);

    const s = surface();
    const actor = s.players[ref.side][ref.slot]!;
    let picture: PlayerPicture | undefined;
    let flying = false;
    actor.paint = p => { picture = p; };
    s.ball.setRendered = visible => { flying = visible; };
    const view = new LiveView(s);
    view.draw(air, air, 1);
    expect(picture).toMatchObject({ action: 'run', possession: false });
    expect(flying).toBe(true);
    view.draw(air, take, 1);
    expect(picture).toMatchObject({ who: ref.who, action: 'intercept', possession: true });
    expect(flying).toBe(false);
    view.draw(turn, gather, 1);
    const firstGather = picture;
    expect(firstGather).toMatchObject({ action: 'intercept', possession: true });
    view.draw(air, air, 1);
    view.draw(turn, gather, 1);
    expect(picture).toEqual(firstGather);
  }, 30_000);

  it('does not interpolate an interchanged player from the previous occupant’s position', () => {
    const s = surface(); const view = new LiveView(s);
    const ball = { x: 0, y: 0, lift: 0, holder: null };
    const old = snap(1, [player({ who: 'old', x: 5 })], ball);
    const fresh = snap(2, [player({ who: 'new', x: 80 })], ball);
    view.draw(old, fresh, .1);
    expect(s.players.home[0]!.x).toBe(Math.round(fieldToWorldPoint(80, 50, fieldOffsetX()).x));
  });
  it('places players at the interpolated field point and the ball in the holder’s hand', () => {
    const s = surface();
    const view = new LiveView(s);
    const prev = snap(0, [player({ x: 40, y: 34 })], { x: 40, y: 34, lift: 1, holder: { side: 'home', slot: 0 } });
    const cur = snap(1, [player({ x: 44, y: 34, pose: 'run', speed: 7 })], { x: 44, y: 34, lift: 1, holder: { side: 'home', slot: 0 } });
    view.draw(prev, cur, 0.5, 1);
    const w = fieldToWorldPoint(42, 50, fieldOffsetX());
    const a = s.players.home[0]!;
    // Snapped to whole world pixels so moving sprites don't shimmer.
    expect(a.x).toBe(Math.round(w.x));
    expect(a.y).toBe(Math.round(w.y));
    expect(Number.isInteger(a.x) && Number.isInteger(a.y)).toBe(true);
    expect(a.depth).toBeCloseTo(Math.round(w.y) + 1, 2);
    expect(a.anim).toBe('run');
    expect(a.scale).toBeCloseTo(1); // 7 m/s is cadence 1
    expect(Math.abs(s.ball.x - Math.round(w.x))).toBe(4);
    expect(s.ball.lift).toBe(LIFT_PX_PER_M);
    expect(s.marks[s.marks.length - 1]).toMatchObject({ side: 'home' });
  });

  it('faces the way the body is heading on screen; still players keep their heading', () => {
    const s = surface();
    const view = new LiveView(s);
    const right = fieldToWorldPoint(60, 50, fieldOffsetX()).x > fieldToWorldPoint(40, 50, fieldOffsetX()).x;
    const cur = snap(1, [player({ headX: 1 }), player({ slot: 1, headX: -1, side: 'away' })], { x: 50, y: 34, lift: 0, holder: null });
    view.draw(cur, cur, 0, 1);
    expect(s.players.home[0]!.faceLeft).toBe(!right);
    expect(s.players.away[1]!.faceLeft).toBe(right);
    expect(s.marks[s.marks.length - 1]).toBeNull();
  });

  it('a flying ball is drawn at its lifted position with no carrier ring', () => {
    const s = surface();
    const view = new LiveView(s);
    const prev = snap(0, [], { x: 50, y: 34, lift: 0, holder: null });
    const cur = snap(1, [], { x: 52, y: 34, lift: 4, holder: null });
    view.draw(prev, cur, 0.25, 2);
    const w = fieldToWorldPoint(50.5, 50, fieldOffsetX());
    expect(s.ball.x).toBe(Math.round(w.x));
    expect(s.ball.lift).toBe(LIFT_PX_PER_M);
    expect(s.ball.depth).toBe(Math.round(w.y) + 2);
  });

  it('the hand offset fades over two ticks after a release, so the ball does not hop sideways', () => {
    const s = surface();
    const view = new LiveView(s);
    const held = { x: 50, y: 34, lift: 1, holder: { side: 'home' as const, slot: 0 } };
    const loose = { x: 50, y: 34, lift: 1, holder: null };
    const t0 = snap(0, [player({})], held);
    const t1 = snap(1, [player({})], held);
    const offsets: number[] = [];
    const w = Math.round(fieldToWorldPoint(50, 50, fieldOffsetX()).x);
    view.draw(t0, t1, 1);
    offsets.push(Math.abs(s.ball.x - w));
    let before = t1;
    for (let t = 2; t <= 4; t++) {
      const next = snap(t, [player({})], loose);
      view.draw(before, next, 1);
      offsets.push(Math.abs(s.ball.x - w));
      before = next;
    }
    expect(offsets).toEqual([4, 4, 2, 0]);
  });

  it('tells the ball its heading on screen and the tick it is drawn at, for its turn and spin', () => {
    const s = surface();
    const motions: unknown[] = [];
    s.ball.place = (_x, _y, _l, _d, m) => void motions.push(m);
    const view = new LiveView(s);
    const prev = snap(7, [], { x: 50, y: 34, lift: 0, holder: null });
    const cur = snap(8, [], { x: 52, y: 34, lift: 2, holder: null });
    view.draw(prev, cur, 0.5);
    const m = motions[0] as { dx: number; dy: number; t: number };
    expect(m.t).toBeCloseTo(7.5);
    const a = fieldToWorldPoint(50, 50, fieldOffsetX());
    const b = fieldToWorldPoint(52, 50, fieldOffsetX());
    expect(m.dx).toBeCloseTo(b.x - a.x);
    expect(m.dy).toBeCloseTo(b.y - a.y - 2 * LIFT_PX_PER_M);
  });

  it('snaps bodies and the ball placed in one tick, and cuts the camera only for a restart', () => {
    const s = surface();
    let cuts = 0;
    (s as { cut?: () => void }).cut = () => void cuts++;
    const view = new LiveView(s);
    const ball = { x: 50, y: 34, lift: 0, holder: null };
    const bodies = (x: number): PlayerSnap[] => Array.from({ length: 9 }, (_, slot) => player({ slot, x, y: 10 + slot * 4 }));
    const world = (x: number, y: number) => {
      const f = toFieldPt({ x, y });
      return fieldToWorldPoint(f.fx, f.fy, fieldOffsetX());
    };
    // A restart: nine men 40 m away from where they were last tick. Halfway through the tick they are already there.
    view.draw(snap(1, bodies(10), ball), snap(2, bodies(50), ball), 0.5);
    expect(s.players.home[0]!.x).toBe(Math.round(world(50, 10).x));
    expect(cuts).toBe(1);
    // One man sent off to the touchline is placed too, but the camera stays on the play.
    const before = bodies(50);
    const after = bodies(50);
    after[3] = player({ slot: 3, x: 50, y: 98 });
    view.draw(snap(3, before, ball), snap(4, after, ball), 0.25);
    expect(s.players.home[3]!.y).toBe(Math.round(world(50, 98).y));
    expect(cuts).toBe(1);
    // The ball put on a mark snaps; a run does not.
    const places: number[] = [];
    s.ball.place = (x) => void places.push(x);
    view.draw(snap(5, [], { ...ball, x: 20 }), snap(6, [], { ...ball, x: 60 }), 0.25);
    expect(places[0]).toBe(Math.round(fieldToWorldPoint(60, 50, fieldOffsetX()).x));
    view.draw(snap(6, [], { ...ball, x: 60 }), snap(7, [], { ...ball, x: 61 }), 0.5);
    expect(places[1]).toBe(Math.round(fieldToWorldPoint(60.5, 50, fieldOffsetX()).x));
  });

  it('a substitute fades in over a few ticks, and nobody else does', () => {
    const s = surface();
    const alphas: number[] = [];
    s.players.home[0]!.fade = (a) => void alphas.push(a);
    const view = new LiveView(s);
    const ball = { x: 50, y: 34, lift: 0, holder: null };
    const man = (who: string) => snap(0, [player({ who })], ball);
    const at = (tick: number, who: string): Snapshot => ({ ...man(who), tick });
    view.draw(at(1, 'old'), at(2, 'old'), 0.5);
    expect(alphas).toEqual([]);
    view.draw(at(2, 'old'), at(3, 'new'), 0);
    view.draw(at(3, 'new'), at(4, 'new'), 0.5);
    view.draw(at(5, 'new'), at(6, 'new'), 1);
    view.draw(at(7, 'new'), at(8, 'new'), 0.5);
    expect(alphas[0]).toBe(0);
    expect(alphas[1]).toBeGreaterThan(0.2);
    expect(alphas[1]!).toBeLessThan(1);
    expect(alphas[alphas.length - 1]).toBe(1);
  });

  it('run cadence scales with ground speed and playback speed, within bounds', () => {
    const s = surface();
    const view = new LiveView(s);
    const cur = snap(1, [player({ pose: 'run', speed: 3.5 }), player({ slot: 1, pose: 'run', speed: 20 }), player({ slot: 2, pose: 'idle', speed: 0 })], {
      x: 0,
      y: 0,
      lift: 0,
      holder: null,
    });
    view.draw(cur, cur, 0, 2);
    expect(s.players.home[0]!.scale).toBeCloseTo(1); // 0.5 cadence × ×2
    expect(s.players.home[1]!.scale).toBeCloseTo(3.4); // capped 1.7 × ×2
    expect(s.players.home[2]!.scale).toBe(2);
  });
});

it('aligns current-pass sprite centres with painted moving/tired anchors and the interpolated receiver, preserving ground placement', async () => {
  const { PlayerFrameCache } = await import('../../../src/scenes/matchPlayers');
  const { buildKit } = await import('../../../src/art/match/kit');
  const { pictureContext, playerPicture, strideFor, tiredLevel } = await import('../../../src/match/view/playerPicture');
  const { screenPlayerFacing } = await import('../../../src/match/view/screenFacing');
  const kit = buildKit(0xe6b632, 0x21394a, 'v'), cache = new PlayerFrameCache({ home: kit, away: kit });
  const from = player({ who: 'passer', x: 50, y: 34, pose: 'pass', slot: 5, headY: .1, speed: 6, odometer: 11, legs: .2 });
  const to = player({ who: 'receiver', x: 49, y: 15, pose: 'run', slot: 1, headY: .1, speed: 6, odometer: 15, legs: .2 });
  const flight = { via: 'pass' as const, from: { x: 50, y: 34 }, to: { x: 49, y: 15 }, startedTick: 100, arrivesTick: 116, fromLift: 1,
    receiver: { side: to.side, slot: to.slot, who: to.who! }, source: { player: { side: from.side, slot: from.slot, who: from.who! }, headX: from.headX, headY: from.headY!, speed: 6, odometer: 11, legs: .2, blown: false } };
  const s = surface();
  let shown: { x: number; y: number; lift: number; motion: import('../../../src/match/view/liveView').BallMotion | undefined } | undefined;
  s.ball.place = (x, y, lift, _depth, motion) => { shown = { x, y, lift, motion }; };
  for (const actor of s.players.home) { actor.paint = () => {}; actor.ballAnchor = p => cache.ballAnchor(p); }
  const view = new LiveView(s);
  const release = snap(100, [from, to], { x: 50, y: 34, lift: 1, holder: null, flight });
  const held = snap(99, [from, to], { x: 50, y: 34, lift: 1, holder: { side: 'home', slot: 5 } });
  view.draw(held, release, 1);
  const face = screenPlayerFacing(from, from), tired = tiredLevel(from);
  const sourceAnchor = cache.ballAnchor({ who: from.who!, action: 'carry', frame: 0, strideFrame: strideFor(from, from, 100), ...(tired ? { tired } : {}), possession: true, ...face });
  const sourceField = toFieldPt(flight.from), sourceWorld = s.fieldToWorld(sourceField.fx, sourceField.fy);
  expect(shown!.x + shown!.motion!.offsetX!).toBeCloseTo(Math.round(sourceWorld.x) + sourceAnchor.x);
  expect(shown!.y - shown!.lift - 1.5 + shown!.motion!.offsetY!).toBeCloseTo(Math.round(sourceWorld.y) + sourceAnchor.y);
  const beforeReceiver = { ...to, x: to.x - .3, odometer: 14.7 };
  const before = snap(114, [from, beforeReceiver], { x: 49.125, y: 17.375, lift: .4, holder: null, flight });
  const last = snap(115, [from, to], { x: 49.0625, y: 16.1875, lift: .2, holder: null, flight });
  for (const alpha of [.25, .5, 1]) {
    view.draw(before, last, alpha);
    const ground = toFieldPt({ x: before.ball.x + (last.ball.x - before.ball.x) * alpha, y: before.ball.y + (last.ball.y - before.ball.y) * alpha });
    const expectedGround = s.fieldToWorld(ground.fx, ground.fy);
    expect(shown!.x).toBe(Math.round(expectedGround.x)); expect(shown!.y).toBe(Math.round(expectedGround.y));
    const picture = playerPicture(to, beforeReceiver, 115, null, 1, pictureContext(last, before));
    const anchor = cache.ballAnchor({ ...picture, action: 'catch', frame: 0, possession: true });
    const aimed = toFieldPt(flight.to), aim = s.fieldToWorld(aimed.fx, aimed.fy);
    const actual = s.players.home[1]!, u = (114 + alpha - 100) / 16;
    expect(shown!.motion!.offsetX).toBeCloseTo(sourceAnchor.x * (1 - u) + (anchor.x + actual.x - aim.x) * u);
    expect(shown!.motion!.offsetY).toBeCloseTo((sourceAnchor.y + 11.5) * (1 - u) + (anchor.y + actual.y - aim.y + 1.5) * u);
    const cold = new LiveView(s); cold.draw(before, last, alpha);
    expect(shown!.motion!.offsetX).toBeCloseTo(sourceAnchor.x * (1 - u) + (anchor.x + actual.x - aim.x) * u);
  }
});

it('joins the pinned seed-1 short and long passes to the actual painted catch without an added ball hop', async () => {
  replayBeforeRunningLines();
  // Revision 33 structures (#649): pickup 169, short pass 175→181 (6 ticks).
  // The open-play dummy moves the long pass. It is 704→713 (9 ticks), at 7.4 m/s.
  // With the dummy off, the long pass is still 1001→1013 at 7.1 m/s.
  const { LiveSim } = await import('../../../src/match/league/live');
  const { labSheet, DEFAULT_HOME, DEFAULT_AWAY } = await import('../../../src/match/lab/sheets');
  const { PlayerFrameCache } = await import('../../../src/scenes/matchPlayers');
  const { castLooks } = await import('../../../src/art/prototype/player');
  const { buildKit } = await import('../../../src/art/match/kit');
  const home = labSheet(DEFAULT_HOME), away = labSheet(DEFAULT_AWAY), sim = new LiveSim(home, away, 1);
  const kit = buildKit(0xe6b632, 0x21394a, 'v'), cache = new PlayerFrameCache({ home: kit, away: kit }, castLooks([home, away]));
  const s = surface(), pictures = new Map<string, import('../../../src/match/view/playerPicture').PlayerPicture>();
  for (const side of ['home', 'away'] as const) s.players[side].forEach((actor, slot) => {
    actor.paint = p => { pictures.set(`${side}/${slot}`, p); };
    actor.ballAnchor = p => cache.ballAnchor(p);
  });
  let centre = { x: 0, y: 0 };
  s.ball.place = (x, y, lift, _depth, motion) => { centre = { x: x + (motion?.offsetX ?? 0), y: y - lift - 1.5 + (motion?.offsetY ?? 0) }; };
  const view = new LiveView(s), records = new Map<number, { centre: { x: number; y: number }; previous: { x: number; y: number } }>();
  let before = sim.snapshot(), previousCentre = centre, selected = 0;
  for (let tick = 1; tick <= 714; tick++) {
    sim.step(); const cur = sim.snapshot(); view.draw(before, cur, 1);
    if (tick === 175 || tick === 704) {
      expect(cur.ball.flight?.startedTick).toBe(tick);
      expect(cur.ball.flight?.arrivesTick).toBe(tick === 175 ? 181 : 713);
      expect(cur.ball.flight?.source).toBeDefined();
      if (tick === 704) expect(cur.ball.flight!.source!.speed).toBeGreaterThan(6);
    }
    if (tick === 180 || tick === 712) records.set(tick, { centre: { ...centre }, previous: { ...previousCentre } });
    if (tick === 181 || tick === 713) {
      const holder = cur.ball.holder!;
      expect(holder).not.toBeNull();
      const picture = pictures.get(`${holder.side}/${holder.slot}`)!;
      expect(picture).toMatchObject({ action: 'catch', frame: 0, possession: true });
      const actor = s.players[holder.side][holder.slot]!, anchor = cache.ballAnchor(picture);
      // Compare the actually painted held centre, never the hidden standalone ball sprite.
      const painted = { x: actor.x + anchor.x, y: actor.y + anchor.y }, last = records.get(tick - 1)!;
      const step = Math.hypot(last.centre.x - last.previous.x, last.centre.y - last.previous.y);
      const handoff = Math.hypot(painted.x - last.centre.x, painted.y - last.centre.y);
      expect(handoff).toBeLessThan(step * 1.8 + 3);
      selected++;
    }
    previousCentre = { ...centre }; before = cur;
  }
  expect(selected).toBe(2);
  const { applyTuning } = await import('../../../src/match/league/tuning');
  const restore = applyTuning({ 'live.dummyChance': 0 });
  try {
    const old = new LiveSim(home, away, 1);
    for (let tick = 1; tick <= 1001; tick++) old.step();
    const flight = old.snapshot().ball.flight;
    expect(flight?.startedTick).toBe(1001);
    expect(flight?.arrivesTick).toBe(1013);
    expect(flight?.source?.speed).toBeGreaterThan(6);
  } finally { restore(); }
});
