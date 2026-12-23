// src/match/hoops/tactics.ts — the plans (spec §6): five for the offence, three for the defence. A
// plan is a set of named knobs that leans on choices the match already makes; Balanced and Man lean on
// nothing. The state holds each side's plan, so a coach can change it during the match.
import { fromBaseline, attackDir, type Side } from './court';
import { otherSide } from './court';
import { HOOPS } from './knobs';
import type { HoopsState } from './state';
import type { Vec } from '../core/vec';

export const OFFENCES = ['inside', 'balanced', 'perimeter', 'gun', 'motion'] as const;
export const DEFENCES = ['man', 'zone', 'press'] as const;
export type Offence = (typeof OFFENCES)[number];
export type Defence = (typeof DEFENCES)[number];
export interface Plan {
  offence: Offence;
  defence: Defence;
}

export const OFFENCE_NAMES: Readonly<Record<Offence, string>> = { inside: 'Inside', balanced: 'Balanced', perimeter: 'Perimeter', gun: 'Run and gun', motion: 'Motion' };
export const DEFENCE_NAMES: Readonly<Record<Defence, string>> = { man: 'Man', zone: 'Zone', press: 'Press' };

/** What the side with the ball is running. */
export const attack = (st: HoopsState): (typeof HOOPS.offence)[Offence] => HOOPS.offence[st.plan[st.offence].offence];
/** What the side without it is running. */
export const cover = (st: HoopsState): (typeof HOOPS.cover)[Defence] => HOOPS.cover[st.plan[otherSide(st.offence)].defence];

const ZONE_KEYS = ['pg', 'sg', 'sf', 'pf', 'c'] as const;

/** Slot `slot`'s place in the zone against `side`'s attack: two up top and three across the back, sliding toward the ball. */
export function zoneSpot(side: Side, slot: number, ballAt: Vec): Vec {
  const z = HOOPS.zoneSpots;
  const s = z[ZONE_KEYS[slot]!];
  const spot = fromBaseline(attackDir(side), s.depth, s.across);
  return { x: spot.x, y: spot.y + (ballAt.y - HOOPS.court.width / 2) * z.slide };
}
