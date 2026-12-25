// src/match/hoops/allstar/threes.ts — the three-point shootout (docs/specs/basketball-all-star.md):
// four men, five racks of five round the arc, a minute each. The last ball on a rack is
// a money ball and one rack is all money balls. The coach says which rack that is and how fast his man shoots: quick costs him his form, slow may cost him the last rack. Pure, like
// dunks.ts: every ball, and when it leaves his hands, comes from the seed.
import { makeRng } from '../../../utils/rng';
import { hashId } from '../sheets';
import type { Contestant } from './dunks';
import { ALLSTAR, type Pace } from './knobs';

export const PACES: readonly Pace[] = ['quick', 'steady', 'slow'];
export interface ThreePick {
  /** The money rack, 0..4 in the order he shoots them. */
  rack: number;
  pace: Pace;
}
export interface Ball {
  rack: number;
  slot: number;
  money: boolean;
  /** Seconds on the clock gone as he takes it off the rack, and as it leaves his hands. */
  from: number;
  at: number;
  /** Away before the clock ran out. */
  counts: boolean;
  made: boolean;
  points: number;
}
export interface Round {
  man: number;
  pick: ThreePick;
  balls: readonly Ball[];
  score: number;
}
export interface Shootout {
  /** In the order they shoot; the coach's man last. */
  rounds: readonly Round[];
  waiting: { man: number } | null;
  totals: readonly number[];
  places: readonly number[] | null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const roller = (seed: number, what: string): ReturnType<typeof makeRng> => makeRng(hashId(`${seed}|${what}`));

/** The spot he likes best: known before he picks. */
export const favouriteSpot = (seed: number, man: number): number => roller(seed, `spot|${man}`).int(0, ALLSTAR.threes.racks - 1);

/** The chance of any ball on a rack. */
export function rackChance(seed: number, man: number, c: Contestant, rack: number, pace: Pace): number {
  const k = ALLSTAR.threes;
  const tired = rack >= k.racks - 2 ? k.tired * (1 - c.stats.stamina / 100) : 0;
  const form = rack === 0 ? -k.cold : (rack - 1) * k.warm;
  return clamp(k.chance + (c.stats.shooting - k.par) * k.slope + form - tired + k[pace].chance + (favouriteSpot(seed, man) === rack ? k.favourite : 0), k.longest, k.surest);
}

/** Seconds between racks. */
export const walkFor = (c: Contestant): number => ALLSTAR.threes.walk - c.stats.speed * ALLSTAR.threes.walkSlope;

/** Seconds he needs for all five racks at a pace, give or take. */
export function timeNeeded(c: Contestant, pace: Pace): number {
  const k = ALLSTAR.threes;
  const n = k.racks * k.balls;
  return n * (k[pace].ball + k.fumble / 2) + (n - 1) * (k.flight + k.bounce) + (k.racks - 1) * walkFor(c);
}

function shoot(seed: number, man: number, c: Contestant, pick: ThreePick): Round {
  const k = ALLSTAR.threes;
  const balls: Ball[] = [];
  let t = 0;
  for (let rack = 0; rack < k.racks; rack++) {
    if (rack) t += walkFor(c);
    for (let slot = 0; slot < k.balls; slot++) {
      // The same rolls whatever he picked.
      const rng = roller(seed, `ball|${man}|${rack}|${slot}`);
      const [luck, slip] = [rng.next(), rng.next()];
      const from = t;
      const at = from + k[pick.pace].ball + slip * k.fumble;
      const money = rack === pick.rack || slot === k.balls - 1;
      const counts = at <= k.clock;
      const made = counts && luck < rackChance(seed, man, c, rack, pick.pace);
      balls.push({ rack, slot, money, from, at, counts, made, points: made ? (money ? k.money : k.plain) : 0 });
      t = at + k.flight + k.bounce;
    }
  }
  return { man, pick, balls, score: balls.reduce((a, b) => a + b.points, 0) };
}

/** A rival puts his money where he likes to shoot from, and goes at a pace that gets him round. */
function rivalPick(seed: number, man: number, c: Contestant): ThreePick {
  const spot = favouriteSpot(seed, man);
  const pace = [...PACES].reverse().find((p) => timeNeeded(c, p) <= ALLSTAR.threes.clock) ?? 'quick';
  return { rack: spot, pace };
}

export function shootout(seed: number, field: readonly Contestant[], ours: number | null, pick: ThreePick | null, rest = false): Shootout {
  const order = roller(seed, 'draw').shuffle(field.map((_, i) => i)).filter((m) => m !== ours);
  if (ours !== null) order.push(ours);
  const rounds: Round[] = [];
  const totals = field.map(() => 0);
  for (const man of order) {
    const asked = man === ours ? pick : null;
    if (man === ours && !asked && !rest) return { rounds, waiting: { man }, totals, places: null };
    const r = shoot(seed, man, field[man]!, asked ?? rivalPick(seed, man, field[man]!));
    rounds.push(r);
    totals[man] = r.score;
  }
  // Level: more made in all, then the toss of a coin.
  const made = field.map((_, m) => rounds.find((r) => r.man === m)!.balls.filter((b) => b.made).length);
  const coin = roller(seed, 'tie').shuffle(field.map((_, i) => i));
  const places = field.map((_, m) => m).sort((a, b) => totals[b]! - totals[a]! || made[b]! - made[a]! || coin.indexOf(a) - coin.indexOf(b));
  return { rounds, waiting: null, totals, places };
}
