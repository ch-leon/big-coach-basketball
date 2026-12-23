// src/match/hoops/words/nicknames.ts — what the boys call each other. A pool of player
// nicknames, sorted by who they suit, for the Stage 2 squads; nothing uses it yet. All are
// invented or plain Australian habit, and none is a known player's.
import type { Position } from '../sheets';

export interface NicknamePool {
  /** Anybody. */
  any: readonly string[];
  /** The bigs: power forwards and centres. */
  big: readonly string[];
  /** The guards. */
  small: readonly string[];
}

export const NICKNAMES: NicknamePool = {
  any: [
    'Snags', 'Chook', 'Dimmo', 'Lunchbox', 'Servo', 'Tradie', 'Thongs', 'Doona', 'Ferret', 'Gumboot',
    'Sunscreen', 'Wheelie Bin', 'Cricket Bat', 'Two Pies', 'Smoko', 'Half Day', 'Sick Note', 'Parma', 'Biscuit', 'Tinnie',
    'Trackies', 'Budgie', 'Sauce', 'Lamington', 'Hi-Vis', 'Bunyip', 'Dropsy', 'Rego', 'Overdue', 'Group Chat',
  ],
  big: [
    'Fridge', 'Caravan', 'Doorframe', 'Ute', 'Water Tank', 'Tiny', 'Silo', 'Granny Flat', 'Shipping Crate', 'Lamp Post',
    'Big Rig', 'Roof Rack', 'Wardrobe', 'Bus Shelter', 'Tree Stump', 'Chest Freezer', 'Double Shift', 'Stepladder', 'Speed Hump', 'Bouncer',
  ],
  small: [
    'Whippet', 'Skink', 'Zippy', 'Mosquito Net', 'Postie', 'Matchbox', 'Blowie', 'Pocket Change', 'Willy-Wagtail', 'Moped',
    'Shortbread', 'Skateboard', 'Swooper', 'Hot Chip', 'Shoelace', 'Espresso', 'Garden Gnome', 'Slippery Dip', 'Junior Burger', 'Whistle',
  ],
};

/** The nicknames that suit a position. */
export function nicknamesFor(pos: Position): readonly string[] {
  return [...NICKNAMES.any, ...(pos === 'PF' || pos === 'C' ? NICKNAMES.big : pos === 'PG' || pos === 'SG' ? NICKNAMES.small : [])];
}
