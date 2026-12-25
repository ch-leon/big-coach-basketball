// src/match/hoops/allstar/kits.ts — the All-Star kits: the contestants (the away side) in gold,
// and the men along to watch in purple.
import type { Side } from '../court';
import type { SideColours } from '../view/art/look';

export const STAR_KITS: Readonly<Record<Side, SideColours>> = {
  home: { jersey: 0x5b2a86, trim: 0xffd84a, shorts: 0x4b2170 },
  away: { jersey: 0xf2b91d, trim: 0x3b1a5c, shorts: 0xe0a80f },
};
