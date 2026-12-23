// src/match/hoops/view/show/reel.ts — every dunk and alley-oop, one after another, for the
// lab (`#hooplab?reel=all`, or one of them: `reel=windmill`, `reel=oop`). A scripted stand-in
// for the sim: it moves ten men and a ball through the same snapshots and events the real
// one sends, so the lab, the scene and the Runner play it, slow it and scrub it as they do a
// match. Nothing here is a match, and no match uses it.
import type { MatchSim } from '../../../core/engine';
import type { Vec } from '../../../core/vec';
import { ballPlace } from '../../ball';
import { attackDir, fromBaseline, hoopAt, type Dir } from '../../court';
import type { HoopsTeamSheet } from '../../sheets';
import { HoopsSim } from '../../sim';
import type { HoopsBall, HoopsEvent, HoopsSnapshot } from '../../snapshot';
import { DUNK_STYLES, type DunkStyle } from './styles';

export interface ReelItem {
  style: DunkStyle;
  oop: boolean;
}
const LOBS: readonly DunkStyle[] = ['hammer', 'twirl', 'windmill', 'flip'];
const OOPS: readonly ReelItem[] = LOBS.map((style) => ({ style, oop: true }));
/** Everything there is, the lobs spread through it. */
const ALL: readonly ReelItem[] = DUNK_STYLES.flatMap((style, k) => [{ style, oop: false }, ...(k % 2 ? [OOPS[(k - 1) / 2]!] : [])]);

/** What a `reel=` asks for; null when it isn't one. */
export function reelItems(name: string | null | undefined): readonly ReelItem[] | null {
  if (!name) return null;
  if (name === 'all') return ALL;
  if (name === 'oop') return OOPS;
  const style = DUNK_STYLES.find((s) => s === name);
  return style ? [{ style, oop: false }] : null;
}

/** Ticks: one dunk's turn, when he sets off, lets fly or is thrown to, and the shot's flight, as the sim has them. */
export const REEL = { every: 120, go: 24, pass: 40, passFor: 11, gather: 51, gatherFor: 7, flight: 12 } as const;
const SHOT = REEL.gather + REEL.gatherFor;
const MAKE = SHOT + REEL.flight;

/** Where the ten stand, metres from the baseline and across: the attack, then the men guarding them. */
const ATTACK: readonly Vec[] = [{ x: 9.5, y: 1 }, { x: 7, y: 5.4 }, { x: 1.4, y: -6.6 }, { x: 7.4, y: -4.6 }, { x: 4.6, y: 3.4 }];
const GUARD: readonly Vec[] = [{ x: 7.4, y: 0.8 }, { x: 5, y: 3.6 }, { x: 1.6, y: -4.6 }, { x: 5.4, y: -3 }, { x: 3.4, y: 2 }];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: Vec, b: Vec, u: number): Vec => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
const ease = (v: number): number => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};

export class ReelSim implements MatchSim<HoopsSnapshot> {
  tick = 0;
  readonly finished = false;
  private readonly base: HoopsSnapshot;
  private readonly score = { home: 0, away: 0 };
  private events: HoopsEvent[] = [];

  constructor(home: HoopsTeamSheet, away: HoopsTeamSheet, seed: number, private readonly items: readonly ReelItem[]) {
    this.base = structuredClone(new HoopsSim(home, away, seed).snapshot());
  }

  /** The turn being shown: which dunk, who, at which end. The first time through at the far ring, then at the near one. */
  private turn(n: number): { item: ReelItem; dir: Dir; first: number; dunker: number; passer: number; guard: number; tight: boolean } {
    const item = this.items[n % this.items.length]!;
    const dir: Dir = Math.floor(n / this.items.length) % 2 === 0 ? -1 : 1;
    const first = dir > 0 ? 0 : 5;
    const slot = [4, 2, 3, 1, 0][n % 5]!;
    const other = dir > 0 ? 5 : 0;
    return { item, dir, first, dunker: first + slot, passer: first + (slot === 0 ? 1 : 0), guard: other + slot, tight: n % 2 === 0 };
  }

  private place(id: number, t: number, n: number): Vec {
    const { dir, first, dunker, guard, tight } = this.turn(n);
    const slot = id % 5;
    const attacking = id >= first && id < first + 5;
    const spot = (attacking ? ATTACK : GUARD)[slot]!;
    const start: Vec = id === dunker ? { x: 8.6, y: spot.y > 0 ? 2.6 : -2.6 } : spot;
    const rim: Vec = { x: hoopDepth() + 1.1, y: Math.sign(start.y) * 0.45 };
    let at = start;
    if (id === dunker) {
      at = mix(start, rim, clamp01((t - REEL.go) / (REEL.gather - REEL.go)) ** 1.15);
      // After it he trots back up the floor.
      at = mix(at, { x: 10, y: rim.y }, ease((t - MAKE - 22) / 44));
    } else if (id === guard) {
      const by: Vec = tight ? { x: hoopDepth() + 1, y: -rim.y * 1.9 } : { x: 5.6, y: -rim.y * 5 };
      at = mix(spot, by, ease((t - REEL.go) / (REEL.gather - REEL.go)));
      at = mix(at, spot, ease((t - MAKE - 26) / 40));
    }
    return fromBaseline(dir, at.x, at.y);
  }

  private at(id: number, tick: number): Vec {
    const n = Math.floor(tick / REEL.every);
    const t = tick - n * REEL.every;
    const here = this.place(id, t, n);
    // Walked over from where the turn before left him, while it stays at one end; the other end is a cut.
    if (n === 0 || t >= REEL.go || this.turn(n - 1).dir !== this.turn(n).dir) return here;
    return mix(this.place(id, REEL.every, n - 1), here, ease(t / REEL.go));
  }

  private ball(tick: number): HoopsBall {
    const n = Math.floor(tick / REEL.every);
    const t = tick - n * REEL.every;
    const t0 = n * REEL.every;
    const { item, dir, dunker, passer, guard } = this.turn(n);
    const hoop = hoopAt(dir);
    if (item.oop && t < REEL.pass) return { kind: 'held', by: passer, dribbling: true };
    if (item.oop && t < REEL.gather) {
      return { kind: 'pass', from: this.at(passer, t0 + REEL.pass), to: this.at(dunker, t0 + REEL.gather), t0: t0 + REEL.pass, ticks: REEL.passFor, passer, receiver: dunker, fate: 'complete', by: null, setup: true, lob: true };
    }
    if (t < SHOT) return { kind: 'held', by: dunker, dribbling: t < REEL.gather };
    if (t < MAKE) {
      return { kind: 'shot', from: this.at(dunker, t0 + SHOT), to: hoop, t0: t0 + SHOT, ticks: REEL.flight, shooter: dunker, made: true, zone: 'rim', points: 2, assist: item.oop ? passer : null, fast: true, dunk: true, style: item.style, ...(item.oop ? { oop: true as const } : {}) };
    }
    return { kind: 'loose', from: hoop, to: fromBaseline(dir, 0.6, 1.4), t0: t0 + MAKE, ticks: 14, fromLift: 3.05, chaser: guard >= 5 ? (guard === 9 ? 8 : 9) : guard === 4 ? 3 : 4 };
  }

  step(): void {
    this.tick++;
    this.events = [];
    const n = Math.floor(this.tick / REEL.every);
    const t = this.tick % REEL.every;
    const { item, dir, dunker, passer, tight } = this.turn(n);
    const side = dir > 0 ? 'home' : 'away';
    const name = (id: number): string => `#${this.base.players[id]!.num} ${this.base.players[id]!.name}`;
    const what = item.oop ? `alley-oop, ${item.style}` : item.style;
    const facts = { player: dunker, zone: 'rim' as const, points: 2 as const, fast: true, dunk: true, style: item.style, contest: tight ? ('tight' as const) : ('open' as const), ...(item.oop ? { oop: true as const, assist: passer } : {}) };
    if (item.oop && t === REEL.pass) this.events.push({ tick: this.tick, kind: 'pass', side, player: passer, to: dunker, lob: true, text: `${name(passer)} throws it up for ${name(dunker)}` });
    if (t === SHOT) this.events.push({ tick: this.tick, kind: 'shot', side, ...facts, text: `${name(dunker)} goes up (${what})` });
    if (t === MAKE) {
      this.score[side] += 2;
      this.events.push({ tick: this.tick, kind: 'make', side, ...facts, text: `${name(dunker)} throws it down (${what})` });
    }
  }

  snapshot(): HoopsSnapshot {
    const { base, tick } = this;
    const n = Math.floor(tick / REEL.every);
    const t = tick % REEL.every;
    const { dir, dunker, item } = this.turn(n);
    const hoop = hoopAt(dir);
    const players = base.players.map((p) => {
      const at = this.at(p.id, tick);
      const next = this.at(p.id, tick + 1);
      const [dx, dy] = [next.x - at.x, next.y - at.y];
      const far = Math.hypot(dx, dy);
      const aim = far > 0.02 ? { x: dx / far, y: dy / far } : unit({ x: hoop.x - at.x, y: hoop.y - at.y });
      return { ...p, at, heading: aim };
    });
    const ball = this.ball(tick);
    const place = ballPlace(ball, tick, (id) => ({ pos: players[id]!.at, heading: players[id]!.heading }));
    const offence = dir > 0 ? 'home' : 'away';
    return {
      ...base,
      tick,
      events: this.events.map((e) => ({ ...e })),
      players: players.map((p) => ({ ...p, job: p.id === dunker ? ('drive' as const) : ('space' as const) })),
      ball,
      ballAt: place.at,
      ballLift: place.lift,
      score: { ...this.score },
      offence,
      dir: attackDir(offence),
      phase: t >= REEL.gather && t < MAKE ? 'shot' : t >= MAKE ? 'inbound' : item.oop ? 'half-court' : 'fast-break',
      clock: { ...base.clock, running: false, shot: null },
      finished: false,
    };
  }
}

const hoopDepth = (): number => hoopAt(-1).x;
const unit = (v: Vec): Vec => {
  const d = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / d, y: v.y / d };
};

/** The factory the Runner rebuilds from. */
export const reelFactory =
  (home: HoopsTeamSheet, away: HoopsTeamSheet, items: readonly ReelItem[]) =>
  (seed: number): ReelSim =>
    new ReelSim(home, away, seed, items);
