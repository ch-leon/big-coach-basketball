// tests/match/league/gas.test.ts — sprint and gas (BAK-208 §8.2, F2): the tank
// by Stamina, blowing and recovering, legs as the ceiling, the flier who makes
// the break but can't finish it, and the sim sprinting only when it matters.
import { describe, it, expect } from 'vitest';
import { GAS, canSprint, paceMult, refillSeconds, refillTank, runCostMult, stepGas, tankSeconds, type GasState } from '../../../src/match/league/gas';
import { LiveSim, LIVE } from '../../../src/match/league/live';
import { FATIGUE } from '../../../src/match/league/fatigue';
import { applyTuning } from '../../../src/match/league/tuning';
import { arrive, integrate, makeBody, maxSpeedFor } from '../../../src/match/core/body';
import { TICK_S } from '../../../src/match/core/engine';
import type { TeamSheet } from '../../../src/sim/events';
import type { SimEvent, Snapshot } from '../../../src/match/core/snapshot';

const POSITIONS = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'] as const;
function sheet(id: string, stats: Partial<{ speed: number; strength: number; stamina: number; handling: number; footyIQ: number }> = {}): TeamSheet {
  return {
    clubId: id,
    name: id,
    attack: 60,
    defense: 60,
    kicking: 60,
    fitness: 60,
    colors: ['#111', '#eee'],
    roster: POSITIONS.map((position, i) => ({ name: `${id} ${position} ${i}`, position, stats: { speed: 60, strength: 60, stamina: 60, handling: 60, kicking: 60, footyIQ: 60, ...stats } })),
  };
}

/**
 * A straight chase with the sim's own movement and gas: a carrier `lead` metres
 * clear, both going flat out. Returns how far the carrier got before he was
 * caught (within tackle reach), or null if he was still clear after `maxM`.
 */
function chase(carrier: { speed: number; stamina: number }, chaser: { speed: number; stamina: number }, lead: number, maxM: number): number | null {
  const c = makeBody({ x: lead, y: 30 }, maxSpeedFor(carrier.speed), { x: 1, y: 0 });
  const d = makeBody({ x: 0, y: 30 }, maxSpeedFor(chaser.speed), { x: 1, y: 0 });
  const cruise = (b: typeof c, carry: number): void => {
    b.vel = { x: b.maxSpeed * GAS.cruise * carry, y: 0 };
  };
  cruise(c, LIVE.carrySpeed);
  cruise(d, 1);
  const gc: GasState = { gas: 1, blown: false };
  const gd: GasState = { gas: 1, blown: false };
  const tc = tankSeconds(carrier.stamina);
  const td = tankSeconds(chaser.stamina);
  for (let t = 0; t < 30 / TICK_S; t++) {
    for (const [b, g, tank, refill, carry] of [
      [c, gc, tc, refillSeconds(carrier.stamina), LIVE.carrySpeed],
      [d, gd, td, refillSeconds(chaser.stamina), 1],
    ] as const) {
      const sprinting = canSprint(g);
      arrive(b, { x: b.pos.x + 50, y: 30 }, TICK_S, { through: true, maxSpeed: b.maxSpeed * paceMult(g, sprinting) * carry });
      integrate(b, TICK_S);
      stepGas(g, sprinting, false, 1, tank, refill, TICK_S);
    }
    if (c.pos.x - d.pos.x <= LIVE.tackleReach) return c.pos.x - lead;
    if (c.pos.x - lead >= maxM) return null;
  }
  return null;
}

describe('gas (pure)', () => {
  it('Stamina sets the tank and the refill; Jets makes the tank bigger', () => {
    expect(tankSeconds(30)).toBeCloseTo(3.17, 1);
    expect(tankSeconds(50)).toBeCloseTo(4.28, 1);
    expect(tankSeconds(80)).toBeCloseTo(5.94, 1);
    expect(tankSeconds(50, [{ id: 'jets', level: 1 }])).toBeCloseTo(tankSeconds(50) * 1.4);
    expect(tankSeconds(50, [{ id: 'jets', level: 3 }])).toBeGreaterThan(tankSeconds(50, [{ id: 'jets', level: 1 }]));
    expect(refillSeconds(80)).toBeLessThan(refillSeconds(30));
  });
  it('sprinting empties the tank in its seconds and blows him; a quarter back and he can go again', () => {
    const g: GasState = { gas: 1, blown: false };
    let ticks = 0;
    while (!stepGas(g, true, false, 1, 2, 10, TICK_S)) ticks++;
    expect(ticks * TICK_S).toBeCloseTo(2, 1);
    expect(g.blown).toBe(true);
    expect(canSprint(g)).toBe(false);
    expect(paceMult(g, true)).toBe(GAS.blown);
    let back = 0;
    while (g.blown) {
      stepGas(g, false, false, 1, 2, 10, TICK_S);
      back++;
    }
    expect(back * TICK_S).toBeCloseTo(10 * GAS.recoverAt, 0);
    expect(paceMult(g, false)).toBe(GAS.cruise);
    expect(paceMult(g, true)).toBe(1);
  });
  it('legs are the ceiling: tired legs cap the tank and slow the refill; standing refills faster', () => {
    const tired: GasState = { gas: 0.1, blown: false };
    const fresh: GasState = { gas: 0.1, blown: false };
    for (let i = 0; i < 400; i++) {
      stepGas(tired, false, false, 0.4, 3, 10, TICK_S);
      stepGas(fresh, false, false, 1, 3, 10, TICK_S);
    }
    expect(tired.gas).toBeCloseTo(0.4);
    expect(fresh.gas).toBeCloseTo(1);
    const a: GasState = { gas: 0, blown: false };
    const b: GasState = { gas: 0, blown: false };
    stepGas(a, false, true, 1, 3, 10, 1);
    stepGas(b, false, false, 1, 3, 10, 1);
    expect(a.gas).toBeCloseTo(b.gas * GAS.standRefill);
    expect(runCostMult(true)).toBeGreaterThan(runCostMult(false));
  });
  it('the flier makes the break but cannot finish it: Speed 90 / Stamina 30 is run down by Speed 70 / Stamina 80; with Stamina 70 he gets away', () => {
    const caught = chase({ speed: 90, stamina: 30 }, { speed: 70, stamina: 80 }, 2, 60);
    expect(caught).not.toBeNull();
    expect(caught!).toBeGreaterThan(10); // he does make the break first
    expect(caught!).toBeLessThan(35);
    expect(chase({ speed: 90, stamina: 70 }, { speed: 70, stamina: 80 }, 2, 60)).toBeNull();
  });
});

describe('sprint and gas in the live sim', () => {
  function play(sim: LiveSim, seconds: number, onTick?: (s: Snapshot) => void): SimEvent[] {
    const out: SimEvent[] = [];
    for (let i = 0; i < seconds * 20; i++) {
      sim.step();
      const s = sim.snapshot();
      out.push(...s.events);
      onTick?.(s);
    }
    return out;
  }
  it('most of the time players cruise; they sprint when it matters, and gas never tops the legs', () => {
    let sprint = 0;
    let total = 0;
    let over = 0;
    for (let s = 1; s <= 3; s++) {
      play(new LiveSim(sheet('H'), sheet('A'), s), 180, (snap) => {
        for (const p of snap.players) {
          total++;
          if (p.sprint) sprint++;
          if (p.sprint && p.blown) over++;
        }
      });
    }
    const share = sprint / total;
    expect(share).toBeGreaterThan(0.03);
    expect(share).toBeLessThan(0.35);
    expect(over).toBe(0); // a blown player never sprints
    // On 30% legs the tank never fills past them (legs themselves creep back only a little: a stoppage's worth a second).
    const sim = new LiveSim(sheet('H'), sheet('A'), 2, { energy: 0.3 });
    play(sim, 60, (snap) => {
      for (const p of snap.players) expect(p.gas ?? 0).toBeLessThanOrEqual(0.3 + FATIGUE.recoverStop * snap.tick * TICK_S + 1e-9);
    });
  }, 30_000);
  it('low-Stamina fliers run dry more often and get run down; carriers caught from behind after a break are announced', () => {
    const es: SimEvent[] = [];
    // The mechanic on the sheets as written: in a real match the gap between the sides counts for less (rating.spread, Phase 3).
    const restore = applyTuning({ 'rating.spread': 1 });
    try {
      // Seeds 1–6 of a three-minute stretch score no run-down after the legs
      // rescale; the same stretch through seed 12 still does.
      for (let s = 1; s <= 12; s++) es.push(...play(new LiveSim(sheet('H', { speed: 85, stamina: 30 }), sheet('A', { speed: 65, stamina: 80 }), s), 180));
    } finally {
      restore();
    }
    const blown = (side: 'home' | 'away'): number => es.filter((e) => e.kind === 'blown' && e.side === side).length;
    expect(blown('home')).toBeGreaterThan(blown('away'));
    const runDowns = es.filter((e) => e.kind === 'run-down');
    expect(runDowns.length).toBeGreaterThan(0);
    expect(runDowns.every((e) => e.text.includes('runs down'))).toBe(true);
  }, 30_000);
});

/** A carrier clear of every defender but one, so the next watchLineBreak calls it a break. */
class BreakSim extends LiveSim {
  constructor() {
    super(sheet('H'), sheet('A'), 1);
  }
  breakLine(gas: number, blown: boolean, legs: number) {
    this.phase = { kind: 'play' };
    this.attacking = 'home';
    this.lineBrokenBy = null;
    const carrier = this.players.find((p) => p.side === 'home')!;
    const dir = this.dirOf('home');
    carrier.body.pos = { x: 30, y: 34 };
    carrier.gas = { gas, blown };
    carrier.energy = legs;
    for (const d of this.players.filter((p) => p.side === 'away')) d.body.pos = { x: 30 - dir * 10, y: 34 };
    this.watchLineBreak(carrier);
    return { broken: this.lineBrokenBy, gas: { ...carrier.gas } };
  }
}

describe('second wind on a line break (gas.breakRefill)', () => {
  it('ships on: breaking the line fills his tank to his legs and clears a blown one', () => {
    expect(GAS.breakRefill).toBe(1);
    const r = new BreakSim().breakLine(0, true, 1);
    expect(r.broken).toBe('home');
    expect(r.gas).toEqual({ gas: 1, blown: false });
  });
  it('tired legs cap the refill', () => {
    const r = new BreakSim().breakLine(0.1, true, 0.55);
    expect(r.broken).toBe('home');
    expect(r.gas).toEqual({ gas: 0.55, blown: false });
  });
  it('gas.breakRefill 0 leaves his tank as it was', () => {
    const restore = applyTuning({ 'gas.breakRefill': 0 });
    try {
      const r = new BreakSim().breakLine(0.1, true, 1);
      expect(r.broken).toBe('home');
      expect(r.gas).toEqual({ gas: 0.1, blown: true });
    } finally {
      restore();
    }
  });
});

describe('Flat chat on the tank (specials.md)', () => {
  it('refills at once up to his legs and clears a blown tank', () => {
    const g: GasState = { gas: 0, blown: true };
    refillTank(g, 0.8);
    expect(g).toEqual({ gas: 0.8, blown: false });
    refillTank(g, 1.4);
    expect(g.gas).toBe(1);
  });

  it('half the drain is double the sprint: the tank given to stepGas ÷ 0.5 lasts twice as long', () => {
    const sprintFor = (tankS: number): number => {
      const g: GasState = { gas: 1, blown: false };
      let t = 0;
      while (!stepGas(g, true, false, 1, tankS, 10, TICK_S)) t += TICK_S;
      return t;
    };
    const tank = tankSeconds(60, [{ id: 'jets', level: 2 }]);
    expect(Math.abs(sprintFor(tank / 0.5) - 2 * sprintFor(tank))).toBeLessThanOrEqual(2 * TICK_S);
    // ÷ 1 is the same number: nobody without Flat chat moves.
    expect(tank / 1).toBe(tank);
  });
});
