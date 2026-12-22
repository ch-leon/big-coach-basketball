// Ball-watching (#1203, BAK-208 §5.2): when an attacker catches an ordinary pass,
// a low footy IQ or tired line defender marking him can be caught watching the
// ball and leave a hole. On by default; `lapse.on` 0 is inert.
import { afterEach, describe, expect, it } from 'vitest';
import { SET_TACKLES } from '../../../src/config';
import { passFlight } from '../../../src/match/core/ball';
import type { SimEvent } from '../../../src/match/core/snapshot';
import { sideSheet } from '../../../src/match/balance/measure';
import type { SideSpec } from '../../../src/match/balance/plan';
import { LiveSim } from '../../../src/match/league/live';
import type { Phase, Player } from '../../../src/match/league/live/types';
import { LAPSE, lapseChance, lapseShortfall, lapseSize } from '../../../src/match/league/lapse';
import { LOOKAHEAD_M } from '../../../src/match/league/tactics';
import { applyTuning } from '../../../src/match/league/tuning';
import { Commentator, LINES, lineKey } from '../../../src/match/view/commentary';
import { popupFor } from '../../../src/match/view/popups';

const IQ30: SideSpec = { rating: 60, stats: { footyIQ: 30 } };
const IQ80: SideSpec = { rating: 60, stats: { footyIQ: 80 } };

let restore: (() => void) | null = null;
function tune(overrides: Record<string, number>): void {
  restore?.();
  restore = applyTuning(overrides);
}
afterEach(() => {
  restore?.();
  restore = null;
});

interface Roll { defender: Player; carrier: Player; fullback: boolean; heldMarker: boolean; ahead: number; across: number }

/** A sim that exposes the lapse and can be put in open play with a pass about to land. */
class LapseSim extends LiveSim {
  readonly rolls: Roll[] = [];
  constructor(seed = 1, home: SideSpec = IQ30, away: SideSpec = IQ30) {
    super(sideSheet('H', home), sideSheet('A', away), seed);
  }
  get draws(): number { return this.lapseDraws; }
  get watching() { return this.lapse; }
  get evs(): SimEvent[] { return this.events; }
  protected override rollLapse(r: Player, fromY: number): void {
    super.rollLapse(r, fromY);
    const l = this.lapse;
    if (l && l.carrier === r && l.catchTick === this.tick) {
      const d = l.defender;
      this.rolls.push({ defender: d, carrier: r, fullback: d === this.fullback(d.side),
        heldMarker: this.tick < this.ruckPlayedAt + 10 && this.markers.includes(this.indexOf(d)),
        ahead: (d.body.pos.x - r.body.pos.x) * this.dir, across: Math.abs(d.body.pos.y - r.body.pos.y) });
    }
  }
  /** Home's ball in open play going `dir`: home a few metres back, the away line flat across the field, its fullback deep. */
  open(dir: 1 | -1 = 1): void {
    this.tick = 100; this.ends = dir;
    this.attacking = 'home'; this.dir = dir; this.mark = { x: 50, y: 34 };
    this.lineX = 50 + dir * 2;
    this.retreat = null; this.markers = []; this.ruckPlayedAt = -1000;
    this.phase = { kind: 'play' };
    for (const p of this.players) {
      p.lockUntil = 0; p.busyUntil = 0; p.cooldownUntil = 0;
      p.body.pos = { x: 50 + dir * (p.side === 'away' ? 2 : -6), y: 4 + p.slot * 7 };
      p.body.vel = { x: 0, y: 0 };
    }
    this.fullback('away').body.pos = { x: 50 + dir * 25, y: 34 };
    this.ball = { kind: 'held', by: this.indexOf(this.at('home', 6)) };
  }
  /** `from`'s pass lands in `to`'s hands this tick. */
  throwTo(from: Player, to: Player, via: 'pass' | 'kick' = 'pass'): void {
    this.events = [];
    to.stats.handling = 99;
    this.ball = { ...passFlight(from.body.pos, to.body.pos, this.tick - 100, this.indexOf(to)), via } as typeof this.ball;
    this.landings();
  }
  targets(): void { this.assignTargets(); }
  committedTo(h: Player): Player[] { return this.committed(h, this.side('away')); }
  watch(h: Player | null): void { this.events = []; this.watchLapse(h); }
  drop(): void { this.lapse = null; }
  holdMarker(p: Player): void { this.markers = [this.indexOf(p)]; this.ruckPlayedAt = this.tick; }
  offload(p: Player): void { this.offloadReceiver = this.indexOf(p); }
  script(): void { this.scripted = {} as never; }
  setPhase(ph: Phase): void { this.phase = ph; }
  passOn(from: Player, to: Player): void { this.ball = passFlight(from.body.pos, to.body.pos, this.tick, this.indexOf(to)); }
  get ballNow() { return this.ball; }
  at(side: 'home' | 'away', slot: number): Player { return super.at(side, slot); }
  fb(side: 'home' | 'away'): Player { return this.fullback(side); }
  setTick(t: number): void { this.tick = t; }
  /** Contests started, with who made them and the defenders the contest counted (not played out). */
  readonly contests: { t: Player; committed: Player[]; defenders: number }[] = [];
  protected override contest(c: Player, t: Player, committed: readonly Player[]): void {
    this.contests.push({ t, committed: [...committed], defenders: this.situation(c, t, committed).defenders });
  }
  playTick(): void { this.stepPlay(); }
  indexOfMan(p: Player): number { return this.indexOf(p); }
  /** An ordinary open-side shift (#649) under way toward `edge`, `links` its hands from the carrier out. */
  shiftWide(edge: 1 | -1, links: Player[]): void {
    this.phase = { kind: 'play', shape: { kind: 'spread', dir: this.dir, side: this.attacking, edge, startedTick: this.tick,
      openSide: { line: links.map(p => ({ player: { side: p.side, slot: p.slot, who: p.key }, y: p.body.pos.y })), receiving: 0 } } };
  }
  get shape() { return this.phase.kind === 'play' ? this.phase.shape : undefined; }
  /** The last tackle, the side's own call to shift it wide (#650). */
  shiftOnLast(): void { this.lastPlay = true; this.tackles = SET_TACKLES - 1; this.kickCall = 'pass'; }
  get lastCall() { return this.kickCall; }
}

function play(sim: LiveSim, check?: () => void): SimEvent[] {
  const out: SimEvent[] = [];
  while (!sim.finished) {
    sim.step();
    out.push(...sim.snapshot().events);
    check?.();
  }
  return out;
}

const sure = { 'lapse.on': 1, 'lapse.chance': 1 };

/** Open play, home 6 (y 46) passing to home 4 (y 32): away 4 stands flat in front of him. Seed 2 holds the catch (seed 1's next draw is a knock-on). */
function setUp(dir: 1 | -1 = 1, seed = 2): { sim: LapseSim; passer: Player; r: Player; d: Player } {
  const sim = new LapseSim(seed);
  sim.open(dir);
  return { sim, passer: sim.at('home', 6), r: sim.at('home', 4), d: sim.at('away', 4) };
}

describe('ball-watching: chance and size', () => {
  it('builds the shortfall from footy IQ and tired legs, clamped to 0–1', () => {
    expect(lapseShortfall(LAPSE.iqSafe, 0)).toBe(0);
    expect(lapseShortfall(90, 0)).toBe(0);
    expect(lapseShortfall(LAPSE.iqSafe - LAPSE.iqSpan, 0)).toBe(1);
    expect(lapseShortfall(0, 0)).toBe(1);
    expect(lapseShortfall(60, 1)).toBeGreaterThan(lapseShortfall(60, 0.5));
    expect(lapseShortfall(60, 0.5)).toBeGreaterThan(lapseShortfall(60, 0));
    expect(lapseShortfall(60, 1)).toBeCloseTo(0.25 + LAPSE.tired);
    expect(lapseShortfall(20, 1)).toBe(1);
  });

  it('follows the curve: footy IQ 60 has a sixteenth of footy IQ 30\'s chance, never past 1', () => {
    expect(lapseChance(0)).toBe(0);
    expect(lapseChance(1)).toBe(LAPSE.chance);
    expect(lapseChance(lapseShortfall(60, 0)) / lapseChance(lapseShortfall(30, 0))).toBeCloseTo(1 / 16);
    tune({ 'lapse.chance': 3 });
    expect(lapseChance(1)).toBe(1);
  });

  it('scales the time and the drift from the floor to the full size', () => {
    expect(lapseSize(1)).toEqual({ ticks: LAPSE.ticks, shadeM: LAPSE.shadeM });
    expect(lapseSize(0)).toEqual({ ticks: Math.round(LAPSE.ticks * LAPSE.sizeFloor), shadeM: LAPSE.shadeM * LAPSE.sizeFloor });
    expect(lapseSize(0.25).ticks).toBe(Math.round(LAPSE.ticks * (LAPSE.sizeFloor + (1 - LAPSE.sizeFloor) * 0.25)));
  });
});

describe('ball-watching off', () => {
  it('draws nothing and leaves the match as it was', () => {
    tune({ 'lapse.on': 0 });
    const sim = new LapseSim(7, { rating: 60 }, IQ30);
    const events = play(sim, () => expect(sim.watching).toBeNull());
    expect(events.some(e => e.kind === 'lapse')).toBe(false);
    expect(sim.draws).toBe(0);
    // Every other lapse knob may move: off is still off, the match the same.
    tune({ 'lapse.on': 0, 'lapse.chance': 1, 'lapse.iqSafe': 100, 'lapse.markM': 70 });
    const moved = new LapseSim(7, { rating: 60 }, IQ30);
    expect(play(moved)).toEqual(events);
    expect(moved.draws).toBe(0);
  }, 30_000);

  it('rolls nothing at a catch', () => {
    tune({ 'lapse.on': 0, 'lapse.chance': 1 });
    const { sim, passer, r, d } = setUp();
    sim.throwTo(passer, r);
    expect(sim.watching).toBeNull();
    expect(sim.draws).toBe(0);
    expect(d.cooldownUntil).toBe(0);
  });
});

describe('ball-watching on', () => {
  it('never catches a footy IQ 80 line', () => {
    tune({ 'lapse.on': 1 });
    for (const seed of [1, 2, 3]) {
      const sim = new LapseSim(seed, IQ80, IQ80);
      expect(play(sim).some(e => e.kind === 'lapse')).toBe(false);
      expect(sim.draws).toBe(0);
    }
  }, 30_000);

  it('catches the man marking the catcher, silent, for the full time at full shortfall', () => {
    tune(sure);
    for (const dir of [1, -1] as const) {
      const { sim, passer, r, d } = setUp(dir);
      sim.throwTo(passer, r);
      expect(sim.ballNow).toEqual({ kind: 'held', by: 4 });
      const l = sim.watching!;
      expect(l).not.toBeNull();
      expect(l.defender).toBe(d);
      expect(l.carrier).toBe(r);
      expect(l.holeY).toBe(d.body.pos.y);
      expect(l.towardY).toBe(passer.body.pos.y);
      expect(l.until).toBe(sim.tick + LAPSE.ticks);
      expect(l.shadeM).toBe(LAPSE.shadeM);
      expect(sim.draws).toBe(1);
      // No cooldown: the line still counts him on his man.
      expect(d.cooldownUntil).toBe(0);
      const start = sim.evs.filter(e => e.kind === 'lapse');
      expect(start).toEqual([expect.objectContaining({ detail: 'start', side: 'away', slot: 4 })]);
      expect(popupFor(start[0]!)).toBeNull();
      expect(new Commentator(1, { home: 'H', away: 'A' }).said(start[0]!)).toEqual([]);
    }
  });

  it('picks the nearest man across among those ahead, within markM', () => {
    tune(sure);
    // Away 3 a metre off him, away 4 further: away 3 is his marker.
    let { sim, passer, r, d } = setUp();
    const near = sim.at('away', 3);
    near.body.pos = { x: 52, y: r.body.pos.y - 1 };
    d.body.pos = { x: 52, y: r.body.pos.y + 3 };
    sim.throwTo(passer, r);
    expect(sim.watching!.defender).toBe(near);
    // A man behind the catcher is no marker; nobody else within markM.
    ({ sim, passer, r, d } = setUp());
    d.body.pos = { x: 40, y: r.body.pos.y };
    sim.throwTo(passer, r);
    expect(sim.watching).toBeNull();
    expect(sim.draws).toBe(0);
    // Just outside markM: nobody.
    ({ sim, passer, r, d } = setUp());
    d.body.pos = { x: 52, y: r.body.pos.y + LAPSE.markM + 0.5 };
    sim.throwTo(passer, r);
    expect(sim.draws).toBe(0);
  });

  it('never picks the fullback, a held ruck marker or a man already beaten', () => {
    tune(sure);
    // The fullback right in front of him: the line man beside him is the one.
    let { sim, passer, r, d } = setUp();
    sim.fb('away').body.pos = { x: 53, y: r.body.pos.y };
    d.body.pos = { x: 52, y: r.body.pos.y + 3 };
    sim.throwTo(passer, r);
    expect(sim.watching!.defender).toBe(d);
    ({ sim, passer, r, d } = setUp());
    sim.fb('away').body.pos = { x: 53, y: r.body.pos.y };
    d.body.pos = { x: 40, y: 0 };
    sim.throwTo(passer, r);
    expect(sim.draws).toBe(0);
    // Still held at the ruck: no lapse.
    ({ sim, passer, r, d } = setUp());
    sim.holdMarker(d);
    sim.throwTo(passer, r);
    expect(sim.draws).toBe(0);
    // On cooldown (just beaten): no lapse.
    ({ sim, passer, r, d } = setUp());
    d.cooldownUntil = sim.tick + 5;
    sim.throwTo(passer, r);
    expect(sim.draws).toBe(0);
  });

  it('rolls nothing on a kick caught, an offload or a set play', () => {
    tune(sure);
    let { sim, passer, r } = setUp();
    sim.throwTo(passer, r, 'kick');
    expect(sim.draws).toBe(0);
    expect(sim.watching).toBeNull();
    ({ sim, passer, r } = setUp());
    sim.offload(r);
    sim.throwTo(passer, r);
    expect(sim.draws).toBe(0);
    ({ sim, passer, r } = setUp());
    sim.script();
    sim.throwTo(passer, r);
    expect(sim.draws).toBe(0);
  });

  it('leaves him among the committed men, as with it off: nobody is sent across in his place', () => {
    tune(sure);
    const { sim, passer, r, d } = setUp();
    sim.throwTo(passer, r);
    r.body.pos = { x: d.body.pos.x - 3, y: d.body.pos.y + 1 };
    const withLapse = sim.committedTo(r);
    expect(sim.watching).not.toBeNull();
    expect(withLapse).toContain(d);
    sim.drop();
    expect(sim.committedTo(r)).toEqual(withLapse);
  });

  /** Open play with the lapse on away 4, the carrier just short of him and only `near` within reach of the carrier. */
  function inReach(near: number[]): { sim: LapseSim; r: Player; d: Player } {
    const { sim, passer, r, d } = setUp();
    sim.throwTo(passer, r);
    expect(sim.watching?.defender).toBe(d);
    for (let slot = 1; slot <= 8; slot++) {
      const m = sim.at('away', slot);
      if (m !== d) m.body.pos = { x: 70, y: 4 + slot * 7 };
    }
    r.body.pos = { x: d.body.pos.x - 0.4, y: d.body.pos.y };
    near.forEach((slot, i) => { sim.at('away', slot).body.pos = { x: d.body.pos.x, y: d.body.pos.y + (i % 2 ? -0.6 : 0.6) }; });
    return { sim, r, d };
  }

  it('makes no tackle while the lapse holds, and tackles again once it ends', () => {
    tune(sure);
    const { sim, r, d } = inReach([]);
    sim.setTick(sim.tick + 1);
    sim.playTick();
    expect(sim.contests).toEqual([]);
    const until = sim.watching!.until;
    sim.setTick(until);
    sim.watch(null);
    expect(sim.watching).toBeNull();
    // He has had his pass/step call already: the next thing is contact.
    r.decided = true;
    r.steppedOn = sim.indexOfMan(d);
    sim.playTick();
    expect(sim.contests.map(c => c.t)).toEqual([d]);
    expect(sim.contests[0]!.committed).toContain(d);
  });

  it('leaves him out of a contest another man makes in his window', () => {
    tune(sure);
    const { sim, d } = inReach([3, 5]);
    sim.setTick(sim.tick + 1);
    sim.playTick();
    expect(sim.contests).toHaveLength(1);
    const c = sim.contests[0]!;
    expect(c.t).not.toBe(d);
    expect(c.committed).not.toContain(d);
    expect(c.defenders).toBe(2);
  });

  it('brings him up with the line, drifted toward the passer by the scaled metres, never past him', () => {
    tune(sure);
    for (const dir of [1, -1] as const) {
      // The same catch twice, once with no drift: the line comes up the same, he alone is off his spot.
      const target = (shade: boolean): { x: number; y: number } => {
        const { sim, passer, r, d } = setUp(dir);
        sim.throwTo(passer, r);
        if (!shade) sim.watching!.shadeM = 0;
        sim.targets();
        return { ...d.target };
      };
      const drifted = target(true);
      const base = target(false);
      const passer = setUp(dir).passer;
      const toBall = passer.body.pos.y - base.y;
      expect(drifted.x).toBeCloseTo(base.x);
      expect(drifted.y).toBeCloseTo(base.y + Math.sign(toBall) * Math.min(LAPSE.shadeM, Math.abs(toBall)));
      expect(drifted.y).not.toBeCloseTo(base.y);
    }
    // A drift wider than the gap to the passer stops at his y.
    tune({ ...sure, 'lapse.shadeM': 100 });
    const { sim, passer, r, d } = setUp();
    sim.throwTo(passer, r);
    sim.targets();
    expect(d.target.y).toBeCloseTo(passer.body.pos.y);
  });

  it('sends the carrier at the hole, sprinting, until he is level with the man, then the usual line', () => {
    tune(sure);
    for (const dir of [1, -1] as const) {
      const { sim, passer, r, d } = setUp(dir);
      sim.throwTo(passer, r);
      const hole = sim.watching!.holeY;
      r.body.pos = { x: r.body.pos.x, y: hole + 3 };
      sim.targets();
      expect(r.target).toEqual({ x: r.body.pos.x + dir * LOOKAHEAD_M, y: hole });
      expect(r.through).toBe(true);
      expect(r.wantsSprint).toBe(true);
      // Level with him: the normal chain, the same as with no lapse.
      r.body.pos = { x: d.body.pos.x + dir * 0.1, y: hole + 3 };
      sim.targets();
      const level = { ...r.target };
      sim.drop();
      sim.targets();
      expect(level).toEqual(r.target);
    }
  });

  it('ends when the carrier passes it on or is tackled', () => {
    tune(sure);
    let { sim, passer, r } = setUp();
    sim.throwTo(passer, r);
    expect(sim.watching).not.toBeNull();
    sim.passOn(r, passer);
    sim.watch(null);
    expect(sim.watching).toBeNull();
    ({ sim, passer, r } = setUp());
    sim.throwTo(passer, r);
    sim.setPhase({ kind: 'tackle' } as Phase);
    sim.watch(r);
    expect(sim.watching).toBeNull();
    // A new catch is a new lapse (or none): one man at a time.
    ({ sim, passer, r } = setUp());
    sim.throwTo(passer, r);
    const first = sim.watching!;
    const next = sim.at('home', 5);
    sim.setTick(sim.tick + 3);
    sim.throwTo(r, next);
    expect(sim.watching).not.toBe(first);
    expect(sim.watching?.carrier ?? next).toBe(next);
  });

  it('keeps the ball in a link of an open-side shift: the shift is off and he runs at the hole', () => {
    tune(sure);
    // Home 4 the first link, home 3 and the winger out wide of him, hands due this tick.
    const shift = (lapse: boolean) => {
      const { sim, passer, r, d } = setUp();
      sim.throwTo(passer, r);
      expect(sim.watching?.defender).toBe(d);
      if (!lapse) sim.drop();
      const next = sim.at('home', 3), wing = sim.at('home', 1);
      next.body.pos = { x: r.body.pos.x - 3, y: r.body.pos.y - 7 };
      wing.body.pos = { x: r.body.pos.x - 4, y: r.body.pos.y - 21 };
      sim.shiftWide(-1, [r, next, wing]);
      sim.setTick(r.catchTick + 5);
      sim.playTick();
      return { sim, r, next };
    };
    // Nobody watching: he passes on to the next link.
    const off = shift(false);
    expect(off.sim.ballNow).toMatchObject({ kind: 'flight', receiver: off.sim.indexOfMan(off.next) });
    // His marker watching: he backs himself, the shift is dropped and the lapse still holds.
    const on = shift(true);
    expect(on.sim.ballNow).toEqual({ kind: 'held', by: on.sim.indexOfMan(on.r) });
    expect(on.sim.shape).toBeNull();
    expect(on.sim.watching?.carrier).toBe(on.r);
    on.sim.watch(on.r);
    expect(on.sim.watching).not.toBeNull();
  });

  it('takes it himself on the last instead of shifting it wide', () => {
    tune(sure);
    // The kicker (home 5) takes the pass on the last; home 7 is a shift's width out the back.
    const last = (lapse: boolean) => {
      const { sim, passer } = setUp();
      const k = sim.at('home', 5), wide = sim.at('home', 7);
      sim.throwTo(passer, k);
      expect(sim.watching?.carrier).toBe(k);
      if (!lapse) sim.drop();
      wide.body.pos = { x: k.body.pos.x - 3, y: k.body.pos.y + 5 };
      sim.shiftOnLast();
      sim.setTick(k.catchTick + 12);
      sim.playTick();
      return { sim, k, wide };
    };
    const off = last(false);
    expect(off.sim.ballNow).toMatchObject({ kind: 'flight', receiver: off.sim.indexOfMan(off.wide) });
    const on = last(true);
    expect(on.sim.ballNow).toEqual({ kind: 'held', by: on.sim.indexOfMan(on.k) });
    expect(on.sim.lastCall).toBe('run');
    on.sim.watch(on.k);
    expect(on.sim.watching?.carrier).toBe(on.k);
  });

  it('is caught when the carrier gets level with him at the hole, once, and not wide of it', () => {
    tune(sure);
    for (const dir of [1, -1] as const) {
      const { sim, passer, r, d } = setUp(dir);
      sim.throwTo(passer, r);
      const hole = sim.watching!.holeY;
      // Short of him at the hole: nothing yet.
      r.body.pos = { x: d.body.pos.x - dir, y: hole };
      sim.watch(r);
      expect(sim.evs).toEqual([]);
      // Level with him, wide of the hole: nothing.
      r.body.pos = { x: d.body.pos.x + dir * 0.2, y: hole + LAPSE.channelM + 0.5 };
      sim.watch(r);
      expect(sim.evs).toEqual([]);
      r.body.pos = { x: d.body.pos.x + dir * 0.2, y: hole + LAPSE.channelM - 0.5 };
      sim.watch(r);
      expect(sim.evs).toEqual([expect.objectContaining({ kind: 'lapse', detail: 'caught', side: 'away', slot: d.slot,
        duel: { winner: expect.objectContaining({ side: 'home', slot: 4 }), loser: expect.objectContaining({ side: 'away', slot: d.slot }) } })]);
      sim.watch(r);
      expect(sim.evs).toEqual([]);
    }
  });

  it('starts at catches through a whole match, on a man ahead within markM, never the fullback or a held marker', () => {
    tune(sure);
    const sim = new LapseSim(3, { rating: 60 }, IQ30);
    const events = play(sim);
    const starts = events.filter(e => e.kind === 'lapse' && e.detail === 'start');
    expect(starts.length).toBeGreaterThan(5);
    expect(sim.rolls.length).toBe(starts.length);
    for (const r of sim.rolls) {
      expect(r.fullback).toBe(false);
      expect(r.heldMarker).toBe(false);
      expect(r.ahead).toBeGreaterThan(0);
      expect(r.across).toBeLessThanOrEqual(LAPSE.markM);
      expect(r.defender.side).not.toBe(r.carrier.side);
    }
  });

  it('plays the same match twice, and a match nobody lapses in is the match with it off', () => {
    tune({ 'lapse.on': 1 });
    const a = play(new LapseSim(3, IQ30, IQ30));
    expect(a.some(e => e.kind === 'lapse')).toBe(true);
    expect(play(new LapseSim(3, IQ30, IQ30))).toEqual(a);
    const on = new LapseSim(5, IQ80, IQ80);
    const withOn = play(on);
    tune({ 'lapse.on': 0 });
    expect(play(new LapseSim(5, IQ80, IQ80))).toEqual(withOn);
  }, 30_000);
});

describe('ball-watching in the view', () => {
  const caught: SimEvent = { tick: 10, kind: 'lapse', detail: 'caught', text: 'x', side: 'away', slot: 4, player: 'Jack West' };
  it('shouts BALL WATCHING! over him when he is caught, nothing when it starts', () => {
    expect(popupFor(caught)).toMatchObject({ word: 'BALL WATCHING!', sub: 'WEST' });
    expect(popupFor({ ...caught, detail: 'start' })).toBeNull();
  });
  it('says a line naming him when he is caught', () => {
    expect(lineKey(caught, false)).toBe('lapse:caught');
    expect(LINES['lapse:caught']!.length).toBeGreaterThanOrEqual(3);
    expect(LINES['lapse:caught']!.every(l => l.includes('{player}'))).toBe(true);
    expect(new Commentator(1, { home: 'H', away: 'A' }).line(caught)).toContain('Jack West');
    expect(new Commentator(1, { home: 'H', away: 'A' }).line({ ...caught, detail: 'start' })).toBe('');
  });
});
