import { describe, expect, it, onTestFinished } from 'vitest';
import { SET_TACKLES } from '../../../src/config';
import { sideSheet } from '../../../src/match/balance/measure';
import { dist } from '../../../src/match/core/vec';
import { DH_COVER, coverCost, pickCover } from '../../../src/match/league/dummyHalfCover';
import { LiveSim } from '../../../src/match/league/live';
import { LIVE } from '../../../src/match/league/live/knobs';
import { FIVE_EIGHTH, FULLBACK, HOOKER, KICKER, PROP } from '../../../src/match/league/roles';
import { applyTuning } from '../../../src/match/league/tuning';

const ROW = 8;

interface Heel { slot: number; self: boolean; metres: number }

class CoverSim extends LiveSim {
  constructor(seed = 1) {
    super(sideSheet('H', { rating: 60 }), sideSheet('A', { rating: 60 }), seed);
  }
  /** Who the ball has just been heeled to, on the tick it is. */
  heel(): Heel | null {
    const ph = this.phase;
    if (ph.kind !== 'ruck' || ph.stage !== 'dh' || ph.t0 !== this.tick) return null;
    const dh = this.dummyHalf(this.attacking);
    return { slot: dh.slot, self: this.indexOf(dh) === ph.carrier, metres: dist(dh.body.pos, this.dummyHalfSpot()) };
  }
  /**
   * A home ruck at 50, 34 about to be played, `carrier` on the ball. Everyone stands
   * 20 m back from it but the men in `at`, each that many metres behind the spot.
   */
  ruck(carrier: number, at: Record<number, number>, tackles = 1, handover = false): this {
    this.tick = 100;
    this.attacking = 'home';
    this.dir = this.dirOf('home');
    this.tackles = tackles;
    this.mark = { x: 50, y: 34 };
    const away = handover ? this.dirOf('away') : this.dir;
    for (const p of this.players) {
      p.lockUntil = 0;
      p.busyUntil = 0;
      p.body.vel = { x: 0, y: 0 };
      const own = p.side === (handover ? 'away' : 'home');
      const back = own ? (at[p.slot] ?? 20) : 20;
      p.body.pos = own
        ? { x: 50 - away * (1.6 + back), y: 34.4 + (at[p.slot] === undefined ? (p.slot - 4) * 2 : 0) }
        : { x: 50 + away * 20, y: 4 + p.slot * 7 };
    }
    this.at('home', carrier).body.pos = { ...this.mark };
    this.ball = { kind: 'held', by: this.indexOf(this.at('home', carrier)) };
    this.phase = { kind: 'ruck', t0: this.tick - LIVE.ptbTicks, carrier: this.indexOf(this.at('home', carrier)), tackler: this.indexOf(this.at('away', 7)),
      stage: 'ptb', handover, heldAt: 0, down: 0, pace: null };
    this.rng.next = () => 0.99; // no offside at the ruck, no dart
    return this;
  }
  /** Play the ball and say who is at dummy-half, then who holds it once it arrives. */
  play(): { dh: number; side: string; holder: number } {
    const ph = this.phase;
    if (ph.kind !== 'ruck') throw new Error('no ruck');
    this.stepRuck(ph);
    const dh = this.dummyHalf(this.attacking);
    for (let i = 0; i <= LIVE.rollTicks && this.ball.kind !== 'held'; i++) this.step();
    return { dh: dh.slot, side: dh.side, holder: this.holder()?.slot ?? -1 };
  }
  callAttack(call: 'grubber'): void {
    this.callState.home.attack = call;
  }
  /** On from the heel to the dummy-half's release: who has the ball then. -1: it is in the air. */
  released(): number {
    for (let i = 0; i < 40 && this.phase.kind === 'ruck'; i++) this.step();
    if (this.phase.kind !== 'play') throw new Error(`no release: ${this.phase.kind}`);
    return this.holder()?.slot ?? -1;
  }
  tackled(slot: number): { dh: number; target: number } {
    const c = this.at('home', slot);
    c.body.pos = { x: 60, y: 34 };
    this.ball = { kind: 'held', by: this.indexOf(c) };
    this.phase = { kind: 'tackle', t0: this.tick, carrier: this.indexOf(c), tackler: this.indexOf(this.at('away', 7)), big: false, wrestle: null, wreck: 0 };
    this.readyDummyHalf('home', LIVE.contactTicks + LIVE.downTicks + LIVE.ptbTicks);
    this.assignTargets();
    const dh = this.dummyHalf('home');
    return { dh: dh.slot, target: dist(dh.target, c.body.pos) };
  }
}

function heels(seeds: number): Heel[] {
  const out: Heel[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const sim = new CoverSim(seed);
    while (!sim.finished) {
      sim.step();
      const h = sim.heel();
      if (h) out.push(h);
    }
  }
  return out;
}
const off = (): void => onTestFinished(applyTuning({ 'dhCover.on': 0 }));

describe('who fills in at dummy-half', () => {
  it('takes the nearest forward before a half, a back or the fullback who is only a little closer', () => {
    const near = (role: 'prop' | 'halfback' | 'winger' | 'fullback', metres: number, idx: number) => ({ idx, role, metres });
    expect(pickCover([near('halfback', 2, 1), near('prop', 4, 2)], false)).toBe(2);
    expect(pickCover([near('halfback', 0.5, 1), near('prop', 4, 2)], false)).toBe(1);
    expect(pickCover([near('fullback', 1, 0), near('winger', 3, 3), near('halfback', 5, 1)], false)).toBe(1);
    // On the last the halves are wanted for the kick.
    expect(pickCover([near('halfback', 0.5, 1), near('prop', 4, 2)], true)).toBe(2);
    expect(coverCost('five-eighth', true)).toBe(DH_COVER.lastHalfM);
    expect(pickCover([], false)).toBeNull();
  });
});

describe('dummy-half cover at the ruck', () => {
  it('is the hooker whenever he is there, even with a prop closer', () => {
    expect(new CoverSim().ruck(ROW, { [HOOKER]: 2.5, [PROP]: 0.5 }).play()).toEqual({ dh: HOOKER, side: 'home', holder: HOOKER });
  });
  it('is a teammate when the hooker is the man tackled', () => {
    expect(new CoverSim().ruck(HOOKER, { [PROP]: 1 }).play()).toEqual({ dh: PROP, side: 'home', holder: PROP });
  });
  it('is a teammate when the hooker is too far away', () => {
    expect(new CoverSim().ruck(PROP, { [HOOKER]: 9, [ROW]: 2 }).play()).toEqual({ dh: ROW, side: 'home', holder: ROW });
  });
  it('leaves a late hooker the job when nobody else is closer', () => {
    expect(new CoverSim().ruck(PROP, { [HOOKER]: 6 }).play().dh).toBe(HOOKER);
  });
  it('covers for the side getting the ball at a handover', () => {
    expect(new CoverSim().ruck(PROP, { [ROW]: 1 }, SET_TACKLES, true).play()).toEqual({ dh: ROW, side: 'away', holder: ROW });
  });
  it('keeps the halfback for the last-tackle kick', () => {
    expect(new CoverSim().ruck(HOOKER, { [KICKER]: 0.5, [PROP]: 4 }, SET_TACKLES - 1).play().dh).toBe(PROP);
    expect(new CoverSim().ruck(HOOKER, { [KICKER]: 0.5, [PROP]: 4 }, 1).play().dh).toBe(KICKER);
  });
  it('a halfback who has to cover on the last keeps the ball, and never passes to himself', () => {
    for (const call of [null, 'grubber'] as const) {
      const sim = new CoverSim().ruck(HOOKER, { [KICKER]: 0.5 }, SET_TACKLES - 1);
      if (call) sim.callAttack(call);
      expect(sim.play(), `${call}`).toEqual({ dh: KICKER, side: 'home', holder: KICKER });
      expect(sim.released(), `${call}`).toBe(KICKER);
    }
  });
  it('sends the cover to the new ruck as soon as the hooker is tackled, and the hooker there for anyone else', () => {
    const own = new CoverSim().ruck(PROP, { [HOOKER]: 1, [FIVE_EIGHTH]: 1, [FULLBACK]: 1 }).tackled(HOOKER);
    expect(own.dh).toBe(PROP);
    expect(own.target).toBeLessThan(2);
    const mate = new CoverSim().ruck(PROP, { [HOOKER]: 1 }).tackled(ROW);
    expect(mate.dh).toBe(HOOKER);
    // At the man tackled, not back at the last ruck.
    expect(mate.target).toBeLessThan(2);
  });
  it('gives the job back to the hooker at the next tackle', () => {
    const sim = new CoverSim().ruck(HOOKER, { [PROP]: 1, [ROW]: 5 });
    expect(sim.play().dh).toBe(PROP);
    sim.ruck(PROP, { [HOOKER]: 1 });
    expect(sim.tackled(PROP).dh).toBe(HOOKER);
  });
  it('off (dhCover.on 0), it is the hooker wherever he is', () => {
    off();
    expect(new CoverSim().ruck(HOOKER, { [PROP]: 1 }).play().dh).toBe(HOOKER);
    expect(new CoverSim().ruck(PROP, { [HOOKER]: 15, [ROW]: 1 }).play().dh).toBe(HOOKER);
  });
});

describe('dummy-half cover over whole matches', () => {
  it('never heels it to the man who played it, and hardly ever to a man who is not there', () => {
    const all = heels(30);
    const share = (f: (h: Heel) => boolean) => all.filter(f).length / all.length;
    expect(share(h => h.self)).toBe(0);
    expect(share(h => h.metres >= 3)).toBeLessThan(0.03); // 11% before
    expect(share(h => h.slot === HOOKER)).toBeGreaterThan(0.7);
  }, 60_000);
});
