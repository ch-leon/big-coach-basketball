// src/match/hoops/view/show/styles.ts — the dunks a player has in him, and which one he
// throws down. The sim says only that a shot at the rim went in; which dunk it is is the
// picture's own choice, made from the event history so the same match shows the same dunks,
// after a seek too, and never from the match's dice. No style comes round again until two
// others have been seen.
import { dunkFor } from '../../../../art/playerFigure';
import type { HoopsEvent, HoopsSnapshot } from '../../snapshot';
import type { HoopsAnim } from '../art/hooper/picture';
import { hashKey } from '../art/look';

export type DunkStyle = ReturnType<typeof dunkFor>;

export interface StyleSpec {
  /** His pictures in the air. The last frame is the slam: the ball over the ring. */
  anim: HoopsAnim;
  /** Which frame from which point of the flight (0 the take-off, 1 the basket). */
  reel: readonly (readonly [from: number, frame: number])[];
  /** How high his feet get, metres. */
  apex: number;
  /** Turns on his own axis, in sixths of a circle, and head over heels, in whole turns; between these points of the flight. */
  yaw?: number;
  roll?: number;
  turn?: readonly [from: number, to: number];
  /** How big a moment it is, 1 to 3: the slow motion, the shake and the sparks go by it. */
  big: 1 | 2 | 3;
  /** What goes up on the screen. */
  calls: readonly string[];
}

export const STYLES: Readonly<Record<DunkStyle, StyleSpec>> = {
  tomahawk: { anim: 'dunkOne', reel: [[0, 0], [0.2, 1], [0.74, 3], [0.84, 4]], apex: 4.4, big: 1, calls: ['TIMBER!', 'CHOPPED IT!'] },
  hammer: { anim: 'dunkTwo', reel: [[0, 0], [0.24, 2], [0.74, 3], [0.84, 4]], apex: 4.5, big: 2, calls: ['HAMMERED!', 'NAILED IT IN!'] },
  star: { anim: 'dunkOne', reel: [[0, 0], [0.22, 2], [0.74, 3], [0.84, 4]], apex: 5, big: 2, calls: ['STAR JUMP!', 'NOW BOARDING!'] },
  windmill: { anim: 'dunkMill', reel: [[0, 0], [0.24, 1], [0.32, 2], [0.4, 3], [0.48, 4], [0.56, 5], [0.65, 6], [0.76, 7], [0.85, 8]], apex: 4.8, big: 2, calls: ['WINDMILL!', 'FREE POWER!'] },
  legs: { anim: 'dunkLegs', reel: [[0, 0], [0.24, 1], [0.34, 2], [0.48, 3], [0.6, 4], [0.7, 5], [0.78, 6], [0.86, 7]], apex: 5, big: 3, calls: ['THROUGH THE LEGS!', 'NUTMEGGED HIMSELF!'] },
  twirl: { anim: 'dunkTwo', reel: [[0, 0], [0.18, 1], [0.62, 2], [0.76, 3], [0.85, 4]], apex: 5, yaw: 6, turn: [0.16, 0.7], big: 3, calls: ['FULL SPIN!', 'DIZZY YET?'] },
  reverse: { anim: 'dunkBack', reel: [[0, 0], [0.24, 1], [0.5, 2], [0.76, 3], [0.85, 4]], apex: 4.6, yaw: 3, turn: [0.12, 0.42], big: 2, calls: ['BACKWARDS!', 'DIDN\'T EVEN LOOK!'] },
  flip: { anim: 'dunkTwo', reel: [[0, 0], [0.14, 1], [0.64, 2], [0.76, 3], [0.85, 4]], apex: 5.4, roll: 1, turn: [0.12, 0.7], big: 3, calls: ['HEAD OVER HEELS!', 'WHO DOES THAT?!'] },
};
export const DUNK_STYLES = Object.keys(STYLES) as DunkStyle[];

/** One cast per stage, indexed by the man on the sheet, never the place on court.
 * The cache belongs to that cast, as a club and a lab can dress the same events differently. */
export interface DunkCast {
  preferred: readonly (DunkStyle | undefined)[];
  chosen: WeakMap<HoopsEvent, DunkStyle>;
}

const REGULAR: readonly DunkStyle[] = ['tomahawk', 'hammer', 'star', 'reverse', 'windmill'];
const LOB: readonly DunkStyle[] = ['hammer', 'windmill', 'tomahawk', 'star'];

const isStyle = (v: string | undefined): v is DunkStyle => v !== undefined && Object.prototype.hasOwnProperty.call(STYLES, v);
const extreme = (style: DunkStyle | null) => style !== null && STYLES[style].big === 3;

function finish(e: HoopsEvent, favourite: DunkStyle, last: DunkStyle | null, before: DunkStyle | null): DunkStyle {
  // A named move in the contest or reel always wins.
  if (isStyle(e.style)) return e.style;
  const fresh = (style: DunkStyle) => style !== last && style !== before;
  const pool = e.oop ? LOB : REGULAR;
  if (fresh(favourite) && pool.includes(favourite)) return favourite;

  const roll = hashKey(`${e.tick}/dunk`);
  // Only a specialist with room. Keep two ordinary finishes between big tricks.
  const room = e.oop ? favourite !== 'legs' : e.fast || e.contest === 'open';
  const rarity = favourite === 'flip' ? 6 : 3;
  if (extreme(favourite) && room && !extreme(last) && !extreme(before) && roll % rarity === 0) return favourite;

  const options = pool.filter(fresh);
  return options[roll % options.length]!;
}

type Men = HoopsSnapshot['men'];

/** Whether the shot at `history[k]` went in as a dunk: what came of it is the next make or miss, before anyone shoots again. */
function wentDown(history: readonly HoopsEvent[], k: number, upTo: number, men: Men | undefined): boolean {
  for (let j = k + 1; j < upTo; j++) {
    const e = history[j]!;
    if (e.kind === 'shot' || e.kind === 'miss') return false;
    if (e.kind === 'make') return men ? isDunkMake(e, { men, players: [] }) : e.zone === 'rim';
  }
  return false;
}

/**
 * The dunk the shot at `history[at]` would be: not either of the last two that were seen, so
 * they are chosen in order and kept. `men` says who is big enough to have dunked those.
 */
export function styleOf(history: readonly HoopsEvent[], at: number, men?: Men, cast?: DunkCast): DunkStyle {
  const kept = cast?.chosen.get(history[at]!);
  if (kept) return kept;
  let last: DunkStyle | null = null;
  let before: DunkStyle | null = null;
  let style: DunkStyle = 'tomahawk';
  for (let k = 0; k <= at; k++) {
    const e = history[k]!;
    if (e.kind !== 'shot' || e.zone !== 'rim') continue;
    let s = cast?.chosen.get(e);
    if (!s) {
      const favourite = e.man === undefined ? 'tomahawk' : cast?.preferred[e.man] ?? dunkFor(men?.[e.man]?.rosterKey);
      s = finish(e, favourite, last, before);
      cast?.chosen.set(e, s);
    }
    style = s;
    if (k < at && wentDown(history, k, at, men)) {
      before = last;
      last = s;
    }
  }
  return style;
}

/** Is this basket a dunk? The sim's word if it gives one; else a big man at the rim, or anyone on a break. */
export function isDunkMake(e: HoopsEvent, s: Pick<HoopsSnapshot, 'players' | 'men'>): boolean {
  if (e.kind !== 'make' || e.zone !== 'rim' || e.player === undefined) return false;
  if (e.dunk !== undefined) return e.dunk;
  const pos = (e.man !== undefined ? s.men[e.man]?.pos : undefined) ?? s.players[e.player]?.pos;
  return e.oop === true || e.fast === true || pos === 'C' || pos === 'PF';
}

/** The words for a dunk: the same for the same basket. */
export function callFor(style: DunkStyle, oop: boolean, tick: number): string {
  if (oop) return 'ALLEY-OOP!';
  const c = STYLES[style].calls;
  return c[tick % c.length]!;
}
