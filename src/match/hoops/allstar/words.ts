// src/match/hoops/allstar/words.ts — what the contests say: the dunks' names, the odds in
// words, and what a choice of rack and pace comes to. Pure, so it is tested without a browser.
import type { DunkStyle } from '../view/show/styles';
import type { Contestant, DunkGo, DunkMove, DunkOption } from './dunks';
import { ALLSTAR, type Pace } from './knobs';
import { favouriteSpot, rackChance, timeNeeded } from './threes';

export type StarEvent = 'dunk' | 'threes';
export const EVENT_NAMES: Readonly<Record<StarEvent, string>> = { dunk: 'Dunk contest', threes: 'Three-point shootout' };

const MOVES: Readonly<Record<DunkStyle, string>> = {
  tomahawk: 'Tomahawk', hammer: 'Two-hand hammer', star: 'Star jump', windmill: 'Windmill',
  legs: 'Through the legs', twirl: 'Full spin', reverse: 'Backwards', flip: 'Somersault',
};
export const moveName = (m: DunkMove): string => (m.oop ? `Alley-oop: ${MOVES[m.style].toLowerCase()}` : MOVES[m.style]);

/** A chance of one dunk, in words. The first whose least it meets. */
const ODDS: readonly (readonly [least: number, words: string])[] = [
  [0.9, 'Could do it asleep'],
  [0.72, 'Should land it'],
  [0.58, 'More often than not'],
  [0.44, 'Could go either way'],
  [0.3, 'Needs a bit of luck'],
  [0, 'Mick can\'t watch'],
];
export const oddsWords = (chance: number): string => ODDS.find(([least]) => chance >= least)![1];

/** What the judges make of it, in words: how it pays beside the other two. */
export function scoreWords(o: DunkOption): string {
  const n = Math.round(o.score);
  return o.seen ? `about ${n}, they've seen it` : `about ${n}`;
}

export const RACK_NAMES = ['First corner', 'First wing', 'Up top', 'Second wing', 'Last corner'] as const;
export const PACE_NAMES: Readonly<Record<Pace, string>> = { quick: 'Quick', steady: 'Steady', slow: 'Slow' };

/** What putting the money rack here comes to for him. */
export function rackWords(seed: number, man: number, c: Contestant, rack: number, pace: Pace): string {
  const chance = rackChance(seed, man, c, rack, pace);
  const n = Math.max(1, Math.round(chance * ALLSTAR.threes.balls));
  const why = favouriteSpot(seed, man) === rack ? 'His favourite spot'
    : rack === 0 ? 'He\'ll be cold'
      : rack >= ALLSTAR.threes.racks - 2 ? (c.stats.stamina < 50 ? 'Warm, but his arms will be gone' : 'Warm by then')
        : 'Nothing special about it';
  return `${why}. About ${n} of ${ALLSTAR.threes.balls} drop there.`;
}

/** What a pace does to his form and to his chances of getting round. */
export function paceWords(c: Contestant, pace: Pace): string {
  const spare = ALLSTAR.threes.clock - timeNeeded(c, pace);
  const form = pace === 'quick' ? 'Rushes his shot a bit.' : pace === 'slow' ? 'His best form.' : 'His normal shot.';
  const time = spare > 1.5 ? 'Gets round with time to spare.' : spare > -0.6 ? 'Only just gets round.' : spare > -2.6 ? 'Might leave a ball on the last rack.' : 'Will leave a few on the last rack.';
  return `${form} ${time}`;
}

/** The line under a dunk that has just been scored. */
export function goWords(g: DunkGo): string {
  if (g.score === null) return 'Off the ring. One more go, for less.';
  if (!g.made) return 'Missed the lot. The judges are being kind.';
  return g.score >= 48 ? 'The judges are on the table.' : g.score >= 44 ? 'That\'ll do nicely.' : g.score >= 39 ? 'Tidy. Nobody spilt a drink.' : 'Polite applause.';
}

export const ordinal = (place: number): string => ['1st', '2nd', '3rd'][place] ?? `${place + 1}th`;
