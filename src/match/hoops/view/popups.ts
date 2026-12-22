// src/match/hoops/view/popups.ts — the short pop-up at the moments a coach must be able
// to follow (spec §10): a shot, a make, a miss, a rebound, a steal, a turnover and the
// tip, each naming the player.
// Pure: an event and the players in, a line out.
import type { HoopsEvent, HoopsPlayerView } from '../snapshot';

export interface Popup {
  text: string;
  /** The player it sits over. */
  player: number;
  /** Bigger and gold, for a make or a steal. */
  big: boolean;
}

export function popupFor(e: HoopsEvent, players: readonly HoopsPlayerView[]): Popup | null {
  if (e.player === undefined) return null;
  const p = players[e.player];
  if (!p) return null;
  const who = `#${p.num} ${p.name}`;
  switch (e.kind) {
    case 'shot':
      return { text: `${who} SHOOTS`, player: p.id, big: false };
    case 'make':
      return { text: e.points === 3 ? `THREE! ${who}` : `SCORES! ${who}`, player: p.id, big: true };
    case 'miss':
      return { text: `MISS ${who}`, player: p.id, big: false };
    case 'rebound':
      return { text: `REBOUND ${who}`, player: p.id, big: false };
    case 'tip-off':
      return { text: `TIP ${who}`, player: p.id, big: false };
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
