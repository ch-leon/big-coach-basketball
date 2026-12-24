// src/match/hoops/fatigue.ts — the two tanks (spec §9): legs for the match and gas for a
// sprint, 0 to 100 each. Running, guarding the ball and crashing the glass empty the legs
// while the clock runs; the bench and the breaks fill them. A flat-out run empties the gas
// and a jog fills it. What tired legs and an empty tank take off a man is here too, as pure
// functions of his legs and gas, so the contests stay as they are. No rolls.
import { TICK_S } from '../core/engine';
import { speedOf } from '../core/body';
import type { Zone } from './court';
import { HOOPS } from './knobs';
import { interiorDefence, perimeterDefence, topSpeed } from './sheets';
import { cover } from './tactics';
import { markOf, type HoopsPlayer, type HoopsState, type Man } from './state';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** How tired: 0 with legs of `legs.fresh` or more, 1 with none. */
export const tiredness = (legs: number): number => clamp((HOOPS.legs.fresh - legs) / HOOPS.legs.fresh, 0, 1);

/** How fast his legs go: 1 at 60 Stamina, more for less of it. */
export function drainRate(stamina: number): number {
  const l = HOOPS.legs;
  return clamp(1 - l.perStamina * (stamina - HOOPS.stat.baseline), l.minRate, l.maxRate);
}

/** Points of make % tired legs take off a shot from `zone`: threes hit hardest. */
export function shotPenalty(tired: number, zone: Zone): number {
  const t = HOOPS.tired;
  return tired * (zone === 'rim' ? t.rim : zone === 'short' || zone === 'mid' ? t.two : t.three);
}

/** Perimeter defence as his legs leave it. */
export const defenceNow = (p: HoopsPlayer): number => perimeterDefence(p.man.sheet.stats) - HOOPS.tired.defence * tiredness(p.man.legs);

/** Interior defence as his legs leave it. */
export const interiorNow = (p: HoopsPlayer): number => interiorDefence(p.man.sheet.stats) - HOOPS.tired.defence * tiredness(p.man.legs);

/** His top speed now, m/s: his Speed, less for tired legs, less again when the tank is nearly dry, and a limp if he is hurt. */
export function speedNow(m: Man): number {
  const t = HOOPS.tired;
  const g = HOOPS.gas;
  const winded = clamp((g.lowAt - m.gas) / Math.max(1, g.lowAt), 0, 1);
  return topSpeed(m.sheet.stats.speed) * (1 - (t.speed / 100) * tiredness(m.legs)) * (1 - (g.slow / 100) * winded) * (m.hurt ? HOOPS.hurt.pace : 1);
}

/** Legs back at a break between quarters (more at half-time), everybody. */
export function restAtBreak(st: HoopsState, half: boolean): void {
  for (const m of st.men) {
    m.legs = Math.min(100, m.legs + (half ? HOOPS.legs.halfTime : HOOPS.legs.quarterBreak));
    m.gas = 100;
  }
}

/** One tick of both tanks for all twenty, then every body's top speed for the next one. */
export function stepFatigue(st: HoopsState): void {
  const l = HOOPS.legs;
  const g = HOOPS.gas;
  const live = st.clock.running;
  const on = new Set<Man>();
  for (const p of st.players) {
    const m = p.man;
    on.add(m);
    const effort = speedOf(p.body) / topSpeed(m.sheet.stats.speed);
    if (live) {
      m.played++;
      m.since++;
      const onBall = p.job === 'guard' && st.ball.kind === 'held' && markOf(st, p).id === st.ball.by;
      const crash = p.job === 'crash' || p.job === 'box-out' || p.job === 'chase';
      const cost = l.stand + l.run * effort * effort * (p.side !== st.offence ? cover(st).legs : 1) + (onBall ? l.guardBall : 0) + (crash ? l.crash : 0);
      m.legs = Math.max(0, m.legs - cost * drainRate(m.sheet.stats.stamina) * TICK_S);
    }
    m.gas = clamp(m.gas + (effort > g.sprintAt ? -g.drain * drainRate(m.sheet.stats.stamina) : g.refill * (1 - effort)) * TICK_S, 0, 100);
    p.body.maxSpeed = speedNow(m);
  }
  if (live)
    for (const m of st.men) {
      if (on.has(m)) continue;
      m.since++;
      m.legs = Math.min(100, m.legs + l.bench * TICK_S);
      m.gas = 100;
    }
}
