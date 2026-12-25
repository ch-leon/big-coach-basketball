// src/match/hoops/tactics.ts — the plans (spec §6): five for the offence, three for the defence. A
// plan is a set of named knobs that leans on choices the match already makes; Balanced and Man lean on
// nothing. The state holds each side's plan, so a coach can change it during the match.
import { fromBaseline, attackDir, type Side } from './court';
import { otherSide } from './court';
import { HOOPS } from './knobs';
import { called, calledMan } from './calls';
import { holder, type HoopsState } from './state';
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
export function attack(st: HoopsState): (typeof HOOPS.offence)[Offence] {
  const side = st.offence;
  const a = HOOPS.offence[st.plan[side].offence];
  if (!st.calls[side]?.active) return a;
  const c = HOOPS.call;
  const lean = (k: { rim: number; short: number; mid: number; three: number; drive: number; post: number }): typeof a => ({ ...a, rim: a.rim * k.rim, short: a.short * k.short, mid: a.mid * k.mid, three: a.three * k.three, drive: a.drive * k.drive, post: a.post * k.post });
  if (called(st, side, 'inside')) return lean(c.inside);
  if (called(st, side, 'three')) return lean(c.three);
  if (called(st, side, 'pace')) return { ...a, push: a.push + c.pace.push, boards: Math.max(a.boards, c.pace.boards), early: a.early * c.pace.early, pace: a.pace * c.pace.pace };
  // The rest stand wide and leave him to it.
  if (called(st, side, 'clear')) return { ...a, cut: 0, screen: 0, drive: a.drive * (holder(st) === calledMan(st, side, 'clear') ? c.clear.drive : 1) };
  return a;
}
/** What the side without it is running. */
export function cover(st: HoopsState): (typeof HOOPS.cover)[Defence] {
  const side = otherSide(st.offence);
  const plan = HOOPS.cover[st.plan[side].defence];
  if (!st.calls[side]?.active && !st.calls[st.offence]?.active) return plan;
  const k = HOOPS.call;
  let c = called(st, side, 'press') ? HOOPS.cover.press : plan;
  if (st.ball.kind === 'held') {
    const h = holder(st);
    if (h === calledMan(st, side, 'double')) c = { ...c, drive: c.drive + k.double.drive, post: c.post + k.double.post, reach: c.reach * k.double.reach };
    // Nobody is near enough to help on a man with the floor to himself.
    if (h === calledMan(st, st.offence, 'clear')) c = { ...c, help: c.help - k.clear.space, drive: c.drive - k.clear.edge };
  }
  return c;
}

const ZONE_KEYS = ['pg', 'sg', 'sf', 'pf', 'c'] as const;

/** Slot `slot`'s place in the zone against `side`'s attack: two up top and three across the back, sliding toward the ball. */
export function zoneSpot(side: Side, slot: number, ballAt: Vec): Vec {
  const z = HOOPS.zoneSpots;
  const s = z[ZONE_KEYS[slot]!];
  const spot = fromBaseline(attackDir(side), s.depth, s.across);
  return { x: spot.x, y: spot.y + (ballAt.y - HOOPS.court.width / 2) * z.slide };
}
