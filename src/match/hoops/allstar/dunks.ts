// src/match/hoops/allstar/dunks.ts — the dunk contest (docs/specs/basketball-all-star.md):
// four men, two rounds, the totals added. Each turn the coach picks one of three dunks from
// his man's list; a miss may be tried once more, for less. Pure: the same seed, men and picks
// give the same contest, so a pick can be saved as it is made and the rest worked out again.
// Every roll is its own (round, man, go), so one man's pick never changes another's luck.
import { makeRng } from '../../../utils/rng';
import { hashId, type HoopsStats } from '../sheets';
import type { DunkStyle } from '../view/show/styles';
import { ALLSTAR, type Tier } from './knobs';

/** A man in a contest: what decides it. Who he is belongs to the caller, by his place in the field. */
export interface Contestant {
  stats: Pick<HoopsStats, 'speed' | 'strength' | 'stamina' | 'shooting'>;
}

export interface DunkMove {
  style: DunkStyle;
  /** Off a pass thrown up to him. */
  oop: boolean;
}
export const TIERS: readonly Tier[] = ['easy', 'mid', 'hard'];

const EASY: readonly DunkMove[] = [{ style: 'tomahawk', oop: false }, { style: 'hammer', oop: false }];
const MID: readonly DunkMove[] = [{ style: 'star', oop: false }, { style: 'reverse', oop: false }, { style: 'windmill', oop: false }, { style: 'hammer', oop: true }];
const HARD: readonly DunkMove[] = [{ style: 'legs', oop: false }, { style: 'twirl', oop: false }, { style: 'flip', oop: false }, { style: 'windmill', oop: true }, { style: 'twirl', oop: true }, { style: 'flip', oop: true }];

export type DunkList = Readonly<Record<Tier, readonly DunkMove[]>>;
export const moveKey = (m: DunkMove): string => `${m.oop ? 'oop-' : ''}${m.style}`;

/** How good a dunker he is: Strength with Speed. */
export const dunking = (c: Contestant): number => c.stats.strength * ALLSTAR.dunk.strength + c.stats.speed * (1 - ALLSTAR.dunk.strength);

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const roller = (seed: number, what: string): ReturnType<typeof makeRng> => makeRng(hashId(`${seed}|${what}`));

/** The dunks he has in him: one safe one, two good ones, and more of the big ones the better he is. */
export function dunkList(seed: number, man: number, c: Contestant): DunkList {
  const k = ALLSTAR.dunk;
  const rng = roller(seed, `list|${man}`);
  const skill = dunking(c);
  return {
    easy: rng.shuffle(EASY).slice(0, 1),
    mid: rng.shuffle(MID).slice(0, 2),
    hard: rng.shuffle(HARD).slice(0, skill >= k.thirdHard ? 3 : skill >= k.secondHard ? 2 : 1),
  };
}

export interface DunkOption {
  tier: Tier;
  move: DunkMove;
  /** The chance it goes down, 0..1, and what the judges should give it if it does. */
  chance: number;
  score: number;
  /** He has landed this one tonight. */
  seen: boolean;
}
export interface DunkGo {
  man: number;
  /** 0-based, and which go at it this is: 0, or 1 after a miss. */
  round: number;
  go: 0 | 1;
  pick: DunkOption;
  made: boolean;
  /** Five cards, on a dunk that went down or a second miss; none on a miss he may try again. */
  cards: readonly number[];
  /** What the turn scored; null while he has another go coming. */
  score: number | null;
}
export interface DunkTurn {
  man: number;
  round: number;
  go: 0 | 1;
  /** Three, easy to hard. */
  options: readonly DunkOption[];
}
export interface DunkContest {
  goes: readonly DunkGo[];
  /** The coach's man is up, and no pick has been made for it. */
  waiting: DunkTurn | null;
  /** By man: his two rounds added, and his best single dunk. */
  totals: readonly number[];
  bests: readonly number[];
  /** The men, first to last, once it is over. */
  places: readonly number[] | null;
}

/** Five judges' cards out of 10 that add up to about `score`. */
function judged(seed: number, key: string, score: number): number[] {
  const rng = roller(seed, `judges|${key}`);
  return Array.from({ length: 5 }, () => Math.round(clamp(score / 5 + (rng.next() * 2 - 1) * ALLSTAR.dunk.judge, 1, 10)));
}
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

function optionsFor(c: Contestant, list: DunkList, round: number, go: 0 | 1, landed: ReadonlySet<string>): DunkOption[] {
  const k = ALLSTAR.dunk;
  const over = dunking(c) - k.par;
  return TIERS.map((tier) => {
    // One he hasn't landed yet if he has one; the next on the list in the second round.
    const from = [...list[tier].slice(round), ...list[tier].slice(0, round)];
    const move = from.find((m) => !landed.has(moveKey(m))) ?? from[0]!;
    const seen = landed.has(moveKey(move));
    return {
      tier, move, seen,
      chance: clamp(k[tier].chance + over * k.chanceSlope, k.longest, k.surest),
      score: clamp(k[tier].score + over * k.scoreSlope - (go ? k.again : 0) - (seen ? k.repeat : 0), 5, 50),
    };
  });
}

/** What a rival goes for: harder when he has ground to make up, safe when he has the lead or has just missed. */
function rivalPick(seed: number, turn: DunkTurn, totals: readonly number[]): Tier {
  const k = ALLSTAR.dunk;
  const u = roller(seed, `rival|${turn.round}|${turn.man}|${turn.go}`).next();
  if (turn.go === 1) return u < 0.5 ? 'easy' : 'mid';
  if (turn.round === 0) return u < k.rivalHard ? 'hard' : 'mid';
  const lead = Math.max(...totals.filter((_, m) => m !== turn.man)) - totals[turn.man]!;
  return lead > k.rivalChase ? 'hard' : u < k.rivalHard ? 'hard' : u > 0.85 ? 'easy' : 'mid';
}

/** The order of a round: as drawn first, then whoever is last goes first and the leader last. */
function order(seed: number, round: number, men: number, totals: readonly number[]): number[] {
  const drawn = roller(seed, 'draw').shuffle(Array.from({ length: men }, (_, i) => i));
  return round === 0 ? drawn : drawn.map((m, i) => ({ m, i })).sort((a, b) => totals[a.m]! - totals[b.m]! || a.i - b.i).map((x) => x.m);
}

/**
 * The contest as far as `picks` take it. `ours` is the coach's man (his place in the field), or
 * null when he has nobody in it. `rest` finishes it without him: his man picks as a rival would.
 */
export function dunkContest(seed: number, field: readonly Contestant[], ours: number | null, picks: readonly Tier[], rest = false): DunkContest {
  const k = ALLSTAR.dunk;
  const lists = field.map((c, m) => dunkList(seed, m, c));
  const landed = field.map(() => new Set<string>());
  const totals = field.map(() => 0);
  const bests = field.map(() => 0);
  const goes: DunkGo[] = [];
  let used = 0;
  for (let round = 0; round < k.rounds; round++) {
    for (const man of order(seed, round, field.length, totals)) {
      for (const go of [0, 1] as const) {
        const turn: DunkTurn = { man, round, go, options: optionsFor(field[man]!, lists[man]!, round, go, landed[man]!) };
        const asked = man === ours ? picks[used] : undefined;
        if (man === ours && !asked && !rest) return { goes, waiting: turn, totals, bests, places: null };
        if (asked) used++;
        const pick = turn.options[TIERS.indexOf(asked ?? rivalPick(seed, turn, totals))]!;
        const key = `${round}|${man}|${go}`;
        const made = roller(seed, `dunk|${key}`).next() < pick.chance;
        const cards = made ? judged(seed, key, pick.score) : go === 1 ? judged(seed, key, k.missed) : [];
        const score = cards.length ? sum(cards) : null;
        goes.push({ man, round, go, pick, made, cards, score });
        if (score === null) continue;
        if (made) landed[man]!.add(moveKey(pick.move));
        totals[man]! += score;
        bests[man] = Math.max(bests[man]!, score);
        break;
      }
    }
  }
  // Level on points: the better single dunk, then the toss of a coin.
  const coin = roller(seed, 'tie').shuffle(field.map((_, i) => i));
  const places = field.map((_, m) => m).sort((a, b) => totals[b]! - totals[a]! || bests[b]! - bests[a]! || coin.indexOf(a) - coin.indexOf(b));
  return { goes, waiting: null, totals, bests, places };
}
