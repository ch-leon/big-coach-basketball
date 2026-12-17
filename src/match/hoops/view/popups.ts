// src/match/hoops/view/popups.ts — the short pop-up at the moments M1 must make
// followable (spec §10): a shot, a make, a miss and a rebound, each naming the player.
// Pure: an event and the players in, a line out.
import type { HoopsEvent, HoopsPlayerView } from '../snapshot';

export interface Popup {
  text: string;
  /** The player it sits over. */
  player: number;
  /** Bigger and gold for a make. */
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
    default:
      return null;
  }
}
