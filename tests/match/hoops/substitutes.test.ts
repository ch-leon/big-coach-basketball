// tests/match/hoops/substitutes.test.ts — who is drawn in each place. A substitution puts
// another man in a place on the floor, and the picture must show him: his face, his number
// and his build, whether the change was played through, stepped over or jumped to.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PixelBuffer } from '../../../src/art/pixel';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { applyHoops } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { FRAME_H, FRAME_W, hooperAnchors, paintHooper, type Hooper } from '../../../src/match/hoops/view/art/hooper/body';
import { hooperMen, hooperTeam } from '../../../src/match/hoops/view/art/hooper/cast';
import { HooperFrames, hooperTag, LIMITS } from '../../../src/match/hoops/view/art/hooper/frames';
import { HOOPER_SCALE, Stage } from '../../../src/match/hoops/view/stage';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const SIDES = ['home', 'away'] as const;

/** Each of the twenty as his team sheet has him, by id, and the art he should have: worked out from the sheets, not from the match. */
function roster(home = 'red', away = 'blue'): { name: string; num: number; hooper: Hooper }[] {
  const t = labSides(home, away);
  return SIDES.flatMap((side) => {
    const men = [...t[side].players, ...t[side].bench];
    const art = hooperTeam(men.map((p, i) => ({ ...p, side, rosterKey: `${t[side].id}/${i}` })));
    return men.map((p, i) => ({ name: p.name, num: p.num, hooper: art[i]! }));
  });
}

/** The lab as the scene runs it, without the browser: the controller and the stage, a frame at a time. */
class Lab {
  readonly ctrl: HoopLabController;
  readonly stage: Stage;
  private last = -1;

  constructor(hash: string) {
    this.ctrl = new HoopLabController(parseHoopLabHash(hash));
    this.stage = new Stage(this.ctrl.runner.cur);
    this.frame(0);
  }

  /** One frame, `ms` after the last. */
  frame(ms: number): void {
    const r = this.ctrl.runner;
    r.update(ms);
    const alpha = !r.playing && r.alpha === 0 ? 1 : r.alpha;
    const jumped = this.last < 0 || r.cur.tick < this.last || r.cur.tick - this.last > 12 || (!r.playing && r.cur.tick !== this.last);
    this.last = r.cur.tick;
    this.stage.update(r.prev, r.cur, alpha, r.playing ? ms / 1000 : 0, jumped, r.history);
  }

  /** To a tick either way. It plays the match again from the start, so use `forward` to go through one. */
  seek(tick: number): void {
    this.ctrl.seek(tick);
    this.frame(0);
  }

  /** On to a tick, a step at a time. */
  forward(tick: number): void {
    while (this.ctrl.tick < tick && !this.ctrl.runner.finished) this.ctrl.step();
    this.frame(0);
  }

  /** What is wrong with the picture: each place whose man on screen isn't the roster's. */
  wrong(men = roster()): string[] {
    const s = this.stage.ctx.snap;
    return s.players.flatMap((p, i) => {
      const want = men[p.man]!;
      const drawn = this.stage.bodies[i]!.hooper;
      const same = want.name === p.name && want.num === p.num && drawn.number === p.num && hooperTag(drawn) === hooperTag(want.hooper);
      return same ? [] : [`tick ${s.tick} place ${i}: ${p.name} ${p.num} is there, number ${drawn.number} is drawn`];
    });
  }
}

const HASH = '#hooplab?seed=5&home=red&away=blue';

interface Match {
  seed: number;
  subs: HoopsEvent[];
  outs: HoopsEvent[];
  end: number;
}

function played(seed: number): Match {
  const t = labSides('red', 'blue');
  const sim = new HoopsSim(t.home, t.away, seed);
  const out: Match = { seed, subs: [], outs: [], end: 0 };
  while (!sim.finished) {
    sim.step();
    for (const e of sim.snapshot().events) if (e.kind === 'substitution') out.subs.push(e);
      else if (e.kind === 'foul-out') out.outs.push(e);
  }
  out.end = sim.tick;
  return out;
}

describe('who is drawn in each place', () => {
  const men = roster();
  let match: Match;
  /** A few of its changes, first to last. */
  let some: HoopsEvent[];

  beforeAll(() => {
    match = played(5);
    some = match.subs.filter((_, k) => k % Math.ceil(match.subs.length / 5) === 0);
  });

  it('the match has changes on both sides, men who come back, and several at once', () => {
    for (const side of SIDES) expect(match.subs.filter((e) => e.side === side).length).toBeGreaterThan(2);
    expect(match.subs.some((e, k) => match.subs.slice(0, k).some((o) => o.off === e.man))).toBe(true);
    // Within a second of each other: they are at the table together.
    expect(match.subs.some((e, k) => k > 0 && e.tick - match.subs[k - 1]!.tick < 20)).toBe(true);
  });

  it('is the man the roster has there, on every frame of a match played through', () => {
    const lab = new Lab(HASH);
    lab.ctrl.play();
    lab.ctrl.setSpeed(4);
    const wrong: string[] = [];
    const seen = new Set<number>();
    let last = -1;
    // Frames that fall between ticks as well as on them.
    for (let f = 0; f < 200_000 && last !== match.end; f++) {
      lab.frame(4.7);
      wrong.push(...lab.wrong(men));
      last = lab.stage.ctx.snap.tick;
      for (const p of lab.stage.ctx.snap.players) seen.add(p.man);
    }
    expect(last).toBe(match.end);
    expect(wrong.length, wrong[0]).toBe(0);
    expect(seen.size).toBeGreaterThan(15);
  });

  it('changes on the tick the new man takes the place, and not a frame before', () => {
    for (const e of some) {
      const lab = new Lab(`${HASH}&tick=${e.tick - 1}`);
      const place = e.player!;
      const who = (): string => hooperTag(lab.stage.bodies[place]!.hooper);
      const off = hooperTag(men[e.off!]!.hooper);
      const on = hooperTag(men[e.man!]!.hooper);
      expect(who()).toBe(off);
      lab.ctrl.play();
      // Where each of the two is drawn, on the floor or off it.
      const drawn = (man: number): { x: number; y: number } => {
        const b = lab.stage.bodies[place]!;
        const t = lab.stage.bench.seats.find((q) => q.man === man);
        return t ? { x: t.x, y: t.ground } : { x: b.x, y: b.ground };
      };
      const at: { x: number; y: number }[][] = [];
      // Ten frames to the tick, and on into the next.
      for (let f = 0; f < 25; f++) {
        lab.frame(5);
        expect(who(), `${lab.stage.ctx.time}`).toBe(lab.stage.ctx.time < e.tick ? off : on);
        at.push([drawn(e.off!), drawn(e.man!)]);
      }
      expect(who()).toBe(on);
      // Each goes on from where he was, one off the floor and one on to it: nobody jumps.
      for (let k = 1; k < at.length; k++) for (const m of [0, 1]) expect(Math.hypot(at[k]![m]!.x - at[k - 1]![m]!.x, at[k]![m]!.y - at[k - 1]![m]!.y), `${m ? 'on' : 'off'} at frame ${k}`).toBeLessThan(2);
    }
  });

  it('is right after a seek or a step either way across any change', () => {
    const lab = new Lab(HASH);
    for (const e of some) {
      for (const tick of [e.tick, e.tick - 1, e.tick + 30, e.tick - 30, e.tick]) {
        lab.seek(tick);
        expect(lab.wrong(men)).toEqual([]);
      }
      lab.seek(e.tick - 1);
      lab.ctrl.step();
      lab.frame(0);
      expect(lab.wrong(men)).toEqual([]);
      expect(hooperTag(lab.stage.bodies[e.player!]!.hooper)).toBe(hooperTag(men[e.man!]!.hooper));
    }
    lab.seek(match.end);
    expect(lab.wrong(men)).toEqual([]);
    lab.seek(0);
    expect(lab.wrong(men)).toEqual([]);
  });

  it('is the same man whether the lab opened at that tick or played to it', () => {
    const watched = new Lab(HASH);
    for (const at of [0.2, 0.45, 0.7, 0.95]) {
      const tick = Math.floor(match.end * at);
      watched.forward(tick);
      const opened = new Lab(`${HASH}&tick=${tick}`);
      expect(opened.stage.bodies.map((b) => hooperTag(b.hooper))).toEqual(watched.stage.bodies.map((b) => hooperTag(b.hooper)));
      expect(opened.wrong(men)).toEqual([]);
    }
  });

  it('is right on another seed, after a restart, and with other sides', () => {
    const lab = new Lab(HASH);
    lab.seek(match.end);
    for (const seed of [6, 5]) {
      lab.ctrl.reseed(seed);
      lab.frame(0);
      expect(lab.wrong(men)).toEqual([]);
      for (let tick = 0; tick < match.end; tick += 100) {
        lab.forward(tick);
        expect(lab.wrong(men)).toEqual([]);
      }
    }
    const other = new Lab('#hooplab?seed=2&home=green&away=gold72&tick=6000');
    expect(other.wrong(roster('green', 'gold72'))).toEqual([]);
  });

  it('is right when men foul out', () => {
    // One and he is out, so there are some in any match (3 to 10 in each of 40 seeds).
    const undo = applyHoops({ 'foul.out': 1 });
    try {
      const rough = played(5);
      const gone = rough.subs.filter((e) => e.detail === 'fouled-out');
      expect(gone.length).toBeGreaterThan(0);
      const lab = new Lab(HASH);
      for (const e of gone) {
        // (Two men can go on one tick.)
        if (lab.ctrl.tick >= e.tick) continue;
        lab.forward(e.tick - 1);
        expect(lab.wrong(men)).toEqual([]);
        expect(hooperTag(lab.stage.bodies[e.player!]!.hooper)).toBe(hooperTag(men[e.off!]!.hooper));
        lab.forward(e.tick);
        expect(lab.wrong(men)).toEqual([]);
        expect(hooperTag(lab.stage.bodies[e.player!]!.hooper)).toBe(hooperTag(men[e.man!]!.hooper));
      }
    } finally {
      undo();
    }
  });

  it('has the ball in his own hands, at the height he is', () => {
    const lab = new Lab(HASH);
    let checked = 0;
    let differs = 0;
    for (let tick = match.subs[0]!.tick; tick < match.end; tick += 20) {
      lab.forward(tick);
      const { ball, bodies, ctx } = lab.stage;
      if (ball.by < 0 || ball.loose) continue;
      const man = ctx.snap.players[ball.by]!.man;
      if (man % 10 < 5) continue;
      const b = bodies[ball.by]!;
      // On his feet with it: a dunk has its own way of carrying a man (stage.test.ts).
      if (b.picture.anim !== 'hold' && b.picture.anim !== 'dribble') continue;
      const at = hooperAnchors(men[man]!.hooper.look, b.picture).ball;
      expect(ball.x - b.x).toBeCloseTo(at.x * HOOPER_SCALE, 6);
      expect(b.up - ball.height).toBeCloseTo(at.y * HOOPER_SCALE, 6);
      checked++;
      const starter = hooperAnchors(men[Math.floor(man / 10) * 10 + (ball.by % 5)]!.hooper.look, b.picture).ball;
      if (starter.x !== at.x || starter.y !== at.y) differs++;
    }
    expect(checked).toBeGreaterThan(5);
    expect(differs).toBeGreaterThan(0);
  });
});

describe('the twenty', () => {
  const men = new HoopLabController(parseHoopLabHash(HASH)).runner.cur.men;

  it('each have one look, whoever is on the floor, and the starters keep the ones they had', () => {
    const art = hooperMen(men);
    expect(art.map(hooperTag)).toEqual(roster().map((m) => hooperTag(m.hooper)));
    for (const side of SIDES) {
      const squad = men.filter((m) => m.side === side);
      expect(hooperTeam(squad.slice(0, 5)).map(hooperTag)).toEqual(squad.slice(0, 5).map((m) => hooperTag(art[m.id]!)));
    }
  });

  it('never share a haircut or a number on a side', () => {
    for (const home of ['red', 'green', 'gold', 'teal60', 'plum85', 'navy']) {
      const art = roster(home, `${home}x`);
      for (const side of [art.slice(0, 10), art.slice(10)]) {
        expect(new Set(side.map((m) => m.hooper.look.head)).size).toBe(10);
        expect(new Set(side.map((m) => m.num)).size).toBe(10);
      }
    }
  });
});

describe('the painted pictures of a whole match', () => {
  it('are of the men who are on, and take no more room however many changes and restarts there are', () => {
    const men = roster();
    const frames = new HooperFrames();
    const out = new PixelBuffer(FRAME_W, FRAME_H);
    const names = new Set<string>();
    const run = (): void => {
      const lab = new Lab(HASH);
      for (let tick = 0; !lab.ctrl.runner.finished; tick += 150) {
        lab.forward(tick);
        lab.stage.bodies.forEach((b, i) => {
          const key = frames.key(b.hooper, b.picture);
          names.add(key.slice(0, key.indexOf(' ')));
          frames.read(b.hooper, b.picture, out, key);
          if (tick % 1500 !== 0) return;
          const fresh = paintHooper(men[lab.stage.ctx.snap.players[i]!.man]!.hooper, b.picture, { blink: !!b.picture.blink });
          expect(out.data.every((v, k) => v === fresh.data[k]), `tick ${tick} place ${i}`).toBe(true);
        });
      }
    };
    run();
    const first = frames.stats();
    // Twenty men, twenty names: a man who comes back is the man who went off.
    expect(names.size).toBeLessThanOrEqual(20);
    expect(names.size).toBeGreaterThan(10);
    run();
    expect(names.size).toBeLessThanOrEqual(20);
    const again = frames.stats();
    expect(again.kept).toBe(first.kept);
    expect(again.bytes).toBe(first.bytes);
    expect(again.kept).toBeLessThanOrEqual(LIMITS.frames);
    expect(again.bytes).toBeLessThanOrEqual(LIMITS.bytes);
  });
});
