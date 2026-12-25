// src/match/hoops/view/popups.ts — the short pop-up at the moments a coach must be able
// to follow (spec §10): a shot, a make, a miss, a block, a rebound, a steal, a turnover, a foul,
// a man fouled out, a change, a set play called, a trip to the line, each free throw and the tip, each naming the player.
// Pure: an event and the players in, a line out.
import { PLAYS } from '../plays/book';
import type { HoopsEvent, HoopsPlayerView } from '../snapshot';

export interface Popup {
  text: string;
  /** The player it sits over. */
  player: number;
  /** Bigger and gold, for a make or a steal. */
  big: boolean;
}

/** `dunk`: the shot going up, or the basket, is one. What there is to say goes up in bigger letters (view/show/fx.ts), `AND ONE!` with it (`dunkLine`). */
export function popupFor(e: HoopsEvent, players: readonly HoopsPlayerView[], dunk = false): Popup | null {
  if (e.player === undefined) return null;
  const p = players[e.player];
  if (!p) return null;
  if (e.call !== undefined) return e.call ? { text: e.call, player: p.id, big: e.kind === 'make' || e.flop === true } : null;
  const who = `#${p.num} ${p.name}`;
  switch (e.kind) {
    case 'shot':
      // A fouled shot's call is the whistle, over the man who fouled him.
      if (e.fouled || dunk) return null;
      return { text: `${who} SHOOTS`, player: p.id, big: false };
    case 'foul':
      // A charge is called as the turnover it is.
      return e.detail === 'charge' ? null : { text: `FOUL ${who}`, player: p.id, big: false };
    case 'foul-out':
      return { text: `FOULED OUT! ${who}`, player: p.id, big: true };
    case 'injury':
      return { text: `HURT: ${who}`, player: p.id, big: false };
    case 'substitution':
      return { text: `ON: ${who}`, player: p.id, big: false };
    case 'free-throws':
      // The one after a basket comes with AND ONE!, over the same man on the same tick: that is the call to read.
      if (e.shots === 1) return null;
      return { text: `${e.shots} FREE THROWS ${who}`, player: p.id, big: false };
    case 'make':
      if (e.free) return { text: `GOOD! ${e.free.n} OF ${e.free.of}`, player: p.id, big: true };
      if (dunk) return null;
      if (e.fouled) return { text: `AND ONE! ${who}`, player: p.id, big: true };
      return { text: e.points === 3 ? `THREE! ${who}` : `SCORES! ${who}`, player: p.id, big: true };
    case 'miss':
      if (e.free) return { text: `MISS ${e.free.n} OF ${e.free.of}`, player: p.id, big: false };
      // He is on his way to the line, and that is the pop-up.
      if (e.fouled) return null;
      return { text: `MISS ${who}`, player: p.id, big: false };
    case 'rebound':
      return { text: `REBOUND ${who}`, player: p.id, big: false };
    case 'tip-off':
      return { text: `TIP ${who}`, player: p.id, big: false };
    case 'block':
      return { text: `BLOCK! ${who}`, player: p.id, big: true };
    case 'play':
      // Called over the man it is for. Nothing more until it comes off: a shot or a dunk says the rest.
      return e.detail === 'start' && e.play ? { text: `${PLAYS[e.play].name.toUpperCase()}!`, player: p.id, big: false } : null;
    case 'steal':
      return { text: `STEAL! ${who}`, player: p.id, big: true };
    case 'turnover':
      // A stolen ball is called over the man who stole it.
      if (e.detail === 'shot-clock') return { text: 'SHOT CLOCK!', player: p.id, big: false };
      if (e.detail === 'charge') return { text: `CHARGE ${who}`, player: p.id, big: false };
      return e.detail === 'handling' ? { text: `LOSES IT ${who}`, player: p.id, big: false } : null;
    default:
      return null;
  }
}

/** The line under a dunk's word: whose it was, and that he goes to the line for one more if he was fouled on it. */
export function dunkLine(num: number, name: string, fouled: boolean): string {
  return `${fouled ? 'AND ONE! ' : ''}#${num} ${name}`;
}
