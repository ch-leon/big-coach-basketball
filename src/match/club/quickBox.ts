// src/match/club/quickBox.ts — a box score for a fixture that only got a quick score
// (systems/fixtures.ts `cheapSimScore`), so the players in it have a season's numbers too (#111).
// Each man gets a rate for every line of the box, from his position, his stats and what his side
// runs; the score is dealt out basket by basket at those rates, so a side's points add up to it,
// and the rest is rolled. The rates are fitted to the match itself: quickBoxFit.json, written by
// `npm run quick-box -- --write` (scripts/quick-box.ts), which also prints how close the two are.
import type { PlayerBox, TeamSheet } from '../../sim/events';
import { makeRng, type Rng } from '../../utils/rng';
import { LINEUP_SLOTS } from '../../systems/lineup';
import { exp } from '../hoops/exact';
import { HOOPS } from '../hoops/knobs';
import { gameScore } from '../hoops/totals';
import { OFFENCES, ROTATIONS } from './plans';
import FIT from './quickBoxFit.json';
import { hoopsSides, type HoopsSides, type SideMan } from './sheets';

/** What is counted for each man: baskets and misses from two, from three and from the line, then the rest of his line. */
export const COUNTS = ['two', 'twoMiss', 'three', 'threeMiss', 'free', 'freeMiss', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fouls'] as const;
export type Count = (typeof COUNTS)[number];
const STATS = ['speed', 'strength', 'stamina', 'handling', 'shooting', 'iq'] as const;

export interface QuickBoxFit {
  /** Log of what a man does in a minute: one number for each of `features`. */
  rates: Record<Count, number[]>;
  /** A starter's share of his place's minutes, by rotation, and how far one match strays from it. */
  starter: Record<(typeof ROTATIONS)[number], number>;
  stray: number;
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
/** A side on paper: its ten men's stats, averaged. */
export const paper = (men: readonly Pick<SideMan, 'sheet'>[]): number => mean(men.flatMap((m) => STATS.map((k) => m.sheet.stats[k])));

/** What a man's rates are read from: his position, his stats, his side's offence, coming off the bench, and how good the others are. */
export function features(m: Pick<SideMan, 'sheet' | 'starter'>, offence: string, others: number): number[] {
  return [
    ...LINEUP_SLOTS.map((p) => (p === m.sheet.pos ? 1 : 0)),
    ...STATS.map((k) => (m.sheet.stats[k] - 60) / 10),
    ...OFFENCES.slice(1).map((o) => (o === offence ? 1 : 0)),
    m.starter ? 0 : 1,
    (others - 60) / 10,
  ];
}

const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);

/** A roll around `rate`: how many times it happened (Knuth's Poisson; the rates are small). */
function roll(rng: Rng, rate: number): number {
  const floor = exp(-rate);
  let n = 0;
  for (let p = rng.next(); p > floor && n < 60; p *= rng.next()) n++;
  return n;
}

type Counts = Record<Count, number>;

/** Free throws are dealt this much rarer than their rate, since a side one point short of its score always gets there with one. */
const FREE_DEAL = 0.86;

function sideCounts(rates: readonly Counts[], score: number, rng: Rng): Counts[] {
  const out = rates.map((): Counts => Object.fromEntries(COUNTS.map((c) => [c, 0])) as Counts);
  // The score, a basket at a time: whose it was, and what it was worth, at the men's own rates.
  const worth = { free: 1, two: 2, three: 3 } as const;
  for (let left = score; left > 0;) {
    const chances = rates.flatMap((r, man) => (['free', 'two', 'three'] as const).filter((k) => worth[k] <= left).map((k) => ({ man, k, w: k === 'free' ? FREE_DEAL * r[k] : r[k] })));
    let at = rng.next() * chances.reduce((a, c) => a + c.w, 0);
    const hit = chances.find((c) => (at -= c.w) < 0) ?? chances[chances.length - 1]!;
    out[hit.man]![hit.k]++;
    left -= worth[hit.k];
  }
  for (const [i, r] of rates.entries()) for (const c of COUNTS) if (!(c in worth)) out[i]![c] = roll(rng, r[c]);
  // No more assists than baskets for the others to score.
  let baskets = out.reduce((a, o) => a + o.two + o.three, 0);
  for (const o of out) { o.assists = Math.min(o.assists, baskets); baskets -= o.assists; }
  for (const o of out) o.fouls = Math.min(o.fouls, HOOPS.foul.out);
  return out;
}

/** The box score of a fixture that ended `score`: both sides, starters first, as the match lists them. */
export function quickBox(home: TeamSheet, away: TeamSheet, score: { homeScore: number; awayScore: number }, seed: number, fit: QuickBoxFit = FIT as QuickBoxFit): PlayerBox[] {
  const rng = makeRng(seed);
  const sides: HoopsSides = hoopsSides(home, away);
  const whole = HOOPS.match.quarters * HOOPS.clock.quarter;
  return (['home', 'away'] as const).flatMap((side) => {
    const men = sides.men.filter((m) => m.side === side), others = paper(sides.men.filter((m) => m.side !== side));
    const sheet = sides[side];
    // A place is its starter's and the man behind him; between them they play all of it.
    const first = LINEUP_SLOTS.map(() => Math.max(0.2, Math.min(1, fit.starter[sheet.rotation ?? 'standard'] + (rng.next() + rng.next() - 1) * 2.45 * fit.stray)));
    const seconds = men.map((_, i) => Math.round(whole * (i < LINEUP_SLOTS.length ? first[i]! : 1 - first[i - LINEUP_SLOTS.length]!)));
    const rates = men.map((m, i): Counts => {
      const x = features(m, sheet.offence ?? 'balanced', others);
      return Object.fromEntries(COUNTS.map((c) => [c, exp(dot(fit.rates[c], x)) * seconds[i]! / 60])) as Counts;
    });
    const counts = sideCounts(rates, side === 'home' ? score.homeScore : score.awayScore, rng);
    return men.map((m, i): PlayerBox => {
      const c = counts[i]!;
      const line = {
        points: 2 * c.two + 3 * c.three + c.free, shotsMade: c.two + c.three, shotsTaken: c.two + c.twoMiss + c.three + c.threeMiss,
        threesMade: c.three, threesTaken: c.three + c.threeMiss, freeMade: c.free, freeTaken: c.free + c.freeMiss,
        rebounds: c.rebounds, assists: c.assists, steals: c.steals, blocks: c.blocks, turnovers: c.turnovers, fouls: c.fouls,
      };
      return { teamId: side === 'home' ? home.clubId : away.clubId, name: m.entry?.name ?? m.sheet.name, ...(m.entry?.id ? { playerId: m.entry.id } : {}),
        position: m.sheet.pos, num: m.sheet.num, starter: m.starter, seconds: seconds[i]!, ...line, score: gameScore({ id: i, side, ...line }) };
    });
  });
}
