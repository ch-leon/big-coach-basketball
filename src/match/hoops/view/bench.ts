// src/match/hoops/view/bench.ts — the ten men who are off the court: five a side, each in his
// own seat, up when he is sent for, waiting at the scorer's table, and walked back to the
// seat of the man who came on for him. A seat belongs to whoever the substitutions so far
// leave in it, read off the match's own events, so a seek lands on the same bench as playing
// there. Pure and Phaser-free. It only reads the match.
import { TICK_S } from '../../core/engine';
import type { Vec } from '../../core/vec';
import type { Side } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { ANIM, cycleFrame, cycleRate, faceToward, type Facing } from './anim';
import { BENCH_OUT } from './art/arena';
import type { Mood } from './art/crowd';
import { FRAMES, type HooperPicture } from './art/hooper/picture';
import { courtToWorld, headingToScreen, worldToCourt, type Point } from './layout';

/** Metres and metres a second. They move the picture only. */
export const BENCH = {
  /** Seats on a bench, how far the first is from half-way, and between two. */
  seats: 5,
  from: 4.6,
  apart: 1.55,
  /** Where a man waits to come on: this far from half-way, a body's width between men, past the line; and the lane in front of the bench he takes there and back. */
  waitFrom: 4,
  waitApart: 2.1,
  waitOut: 1.5,
  /** A man coming off heads for a spot in front of the one waiting for him, eased to over the last `ease` of the way. */
  offOut: 0.5,
  ease: 4,
  /** Sent for, he jogs; taken off, he walks. */
  jog: 4,
  walk: 2.4,
  /** On from the table, he makes up what the match is ahead of him this fast. */
  catchUp: 5,
} as const;

const out = (side: Side): number => (side === 'home' ? -1 : 1);
/** The floor under seat `k` of a side's bench, 0 nearest half-way. */
export const seatAt = (side: Side, k: number): Vec => ({ x: HOOPS.court.length / 2 + out(side) * (BENCH.from + k * BENCH.apart), y: HOOPS.court.width + BENCH_OUT });
/** Where a side's `k`th change waits, and where the man he replaces is drawn coming off. */
export const waitAt = (side: Side, k: number): Vec => ({ x: HOOPS.court.length / 2 + out(side) * (BENCH.waitFrom + k * BENCH.waitApart), y: HOOPS.court.width + BENCH.waitOut });
export const offAt = (side: Side, k: number): Vec => ({ ...waitAt(side, k), y: HOOPS.court.width + BENCH.offOut });

type Change = HoopsSnapshot['changes'][number];
/** Which of his side's changes this is, counted from half-way: the match makes them that way. */
export const changeNo = (c: Change): number => Math.round((Math.abs(c.at.x - HOOPS.court.length / 2) - HOOPS.subs.fromHalf) / HOOPS.subs.apart);

/** One seat of the ten, and the man it belongs to. */
export interface Sitter {
  side: Side;
  /** His id among the twenty. */
  man: number;
  /** In his seat, on his way to the table or waiting there, or on his way back from it. */
  doing: 'sat' | 'up' | 'back';
  /** The floor under him, world px. */
  x: number;
  ground: number;
  picture: HooperPicture;
  /** The way he takes, court metres, how far along it he is, the tick he came off, and his strides. */
  path: Vec[];
  gone: number;
  since: number;
  cycle: number;
}

const long = (path: readonly Vec[]): number => path.reduce((n, p, i) => (i ? n + Math.hypot(p.x - path[i - 1]!.x, p.y - path[i - 1]!.y) : 0), 0);

export class BenchView {
  /** Home's five seats, then away's. */
  readonly seats: Sitter[];
  private read = 0;
  private lastTick = -1;
  private readonly pt: Point = { x: 0, y: 0 };
  private readonly face: Facing = { view: 'back', left: false };

  constructor(s: HoopsSnapshot) {
    this.seats = (['home', 'away'] as const).flatMap((side) =>
      Array.from({ length: BENCH.seats }, (): Sitter => ({
        side, man: -1, doing: 'sat', x: 0, ground: 0, path: [], gone: 0, since: 0, cycle: 0,
        picture: { anim: 'seat', frame: 0, view: 'back', left: false, moving: false, ball: false },
      })));
    this.open(s);
  }

  /** The bench as the match began: the second five of each side, in order. */
  private open(s: HoopsSnapshot): void {
    this.read = 0;
    for (const side of ['home', 'away'] as const) {
      const men = s.men.filter((m) => m.side === side).slice(BENCH.seats);
      this.seats.filter((t) => t.side === side).forEach((t, k) => this.sit(t, men[k]?.id ?? -1));
    }
  }

  private sit(t: Sitter, man = t.man): void {
    t.man = man;
    t.doing = 'sat';
    t.path = [];
    t.gone = 0;
  }

  private no(t: Sitter): number {
    return this.seats.indexOf(t) % BENCH.seats;
  }

  /** Where he is now, court metres. */
  private at(t: Sitter): Vec {
    if (t.doing === 'sat') return seatAt(t.side, this.no(t));
    let left = t.gone;
    for (let i = 1; i < t.path.length; i++) {
      const [p, q] = [t.path[i - 1]!, t.path[i]!];
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (left <= d) return d < 1e-6 ? q : { x: p.x + ((q.x - p.x) * left) / d, y: p.y + ((q.y - p.y) * left) / d };
      left -= d;
    }
    return t.path[t.path.length - 1]!;
  }

  /** Where man `id` is on the way to the table or in his seat, world px; null when he is on the court. */
  where(id: number, to: Point): Point | null {
    const t = this.seats.find((q) => q.man === id);
    if (!t) return null;
    const p = this.at(t);
    return courtToWorld(p.x, p.y, 0, to);
  }

  /**
   * The bench at `time`, `dt` seconds of play after the last. `drawn` is where the man in a
   * place on the floor was drawn, world px, for one who has just come off it.
   */
  update(now: HoopsSnapshot, time: number, history: readonly HoopsEvent[], dt: number, jumped: boolean, mood: Mood, beat: number, drawn: (place: number) => Point): void {
    if (jumped || now.tick < this.lastTick) this.open(now);
    this.lastTick = now.tick;
    for (; this.read < history.length && history[this.read]!.tick <= now.tick; this.read++) {
      const e = history[this.read]!;
      if (e.kind === 'substitution') this.change(e, history, jumped, drawn);
    }
    this.settle(now);
    for (const t of this.seats) {
      const c = now.changes.find((q) => q.on === t.man);
      if (c && t.doing !== 'up') this.call(t, c);
      else if (!c && t.doing === 'up') this.sit(t);
      if (t.doing === 'up' && jumped && c) {
        // No telling when he got up: as near the table as the man he is on for.
        const p = now.players[c.player]!.at;
        t.gone = Math.max(0, long(t.path) - Math.max(0, Math.hypot(p.x - c.at.x, p.y - c.at.y) - 2));
      } else if (t.doing === 'back' && jumped) t.gone = BENCH.walk * Math.max(0, time - t.since) * TICK_S;
      else if (t.doing !== 'sat') t.gone += (t.doing === 'up' ? BENCH.jog : BENCH.walk) * dt;
      if (t.doing === 'back' && t.gone >= long(t.path)) this.sit(t);
      this.show(t, now, time, dt, mood, beat);
    }
  }

  /** `e.man` is on and his seat is `e.off`'s, who sets off for it. */
  private change(e: HoopsEvent, history: readonly HoopsEvent[], jumped: boolean, drawn: (place: number) => Point): void {
    const t = this.seats.find((q) => q.man === e.man);
    if (!t || e.off === undefined || e.player === undefined) return;
    this.sit(t, e.off);
    let from: Vec;
    if (jumped) {
      // One after another along the table, as they were made.
      const before = history.slice(Math.max(0, this.read - 12), this.read).filter((o) => o.kind === 'substitution' && o.side === e.side && e.tick - o.tick < BENCH.ease / TICK_S).length;
      from = offAt(t.side, before % BENCH.seats);
    } else {
      const p = drawn(e.player);
      from = worldToCourt(p.x, p.y);
    }
    t.doing = 'back';
    t.path = this.way(from, seatAt(t.side, this.no(t)));
    t.since = e.tick;
    t.cycle = 0;
  }

  private call(t: Sitter, c: Change): void {
    const from = this.at(t);
    t.doing = 'up';
    t.path = this.way(from, waitAt(t.side, changeNo(c)));
    t.gone = 0;
    t.cycle = 0;
  }

  /** Along the lane in front of the bench. */
  private way(from: Vec, to: Vec): Vec[] {
    const y = HOOPS.court.width + BENCH.waitOut;
    return [from, { x: from.x, y }, { x: to.x, y }, to];
  }

  /** Whoever the events don't account for (a match with none to read) still gets a seat, and nobody is in two places. */
  private settle(now: HoopsSnapshot): void {
    const off = (id: number): boolean => now.men[id]?.place === null;
    for (const t of this.seats) if (t.man >= 0 && !off(t.man)) this.sit(t, -1);
    for (const m of now.men) {
      if (m.place !== null || this.seats.some((t) => t.man === m.id)) continue;
      const free = this.seats.find((t) => t.side === m.side && t.man < 0);
      if (free) this.sit(free, m.id);
    }
  }

  private show(t: Sitter, now: HoopsSnapshot, time: number, dt: number, mood: Mood, beat: number): void {
    const f = t.picture;
    const p = this.at(t);
    courtToWorld(p.x, p.y, 0, this.pt);
    t.x = this.pt.x;
    t.ground = this.pt.y;
    const man = now.men[t.man];
    const spent = !!man && man.legs < ANIM.tired;
    const slow = (fps: number, n: number): number => Math.floor(time * TICK_S * fps + t.man * 2.7) % n;
    f.view = 'back';
    f.left = false;
    if (t.doing === 'sat') {
      // Everyone up for his own side's basket but the man who has fouled out.
      if (mood === t.side && man && !man.out) {
        f.anim = 'celebrate';
        f.frame = 2 * (Math.abs(beat + t.man) % 2);
      } else {
        f.anim = 'seat';
        f.frame = (spent || man?.out ? 2 : 0) + slow(ANIM.breathe / 2, 2);
      }
      return;
    }
    if (t.gone >= long(t.path)) {
      f.anim = 'idle';
      f.frame = slow(ANIM.breathe, FRAMES.idle);
      return;
    }
    const pace = t.doing === 'up' ? BENCH.jog : BENCH.walk;
    t.cycle += dt * cycleRate('run', pace);
    f.anim = spent ? 'trudge' : 'run';
    f.frame = cycleFrame(f.anim, t.cycle);
    // The way he is going: a step on from here.
    const was = t.gone;
    t.gone += 0.05;
    const q = this.at(t);
    t.gone = was;
    headingToScreen(q.x - p.x, q.y - p.y, this.pt);
    faceToward(this.pt.x, this.pt.y, this.face);
    f.view = this.face.view;
    f.left = this.face.left;
  }
}
