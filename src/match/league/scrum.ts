import { FIELD_LENGTH, FIELD_WIDTH, MID_Y, clampToGround } from '../core/field';
import { clamp, type Vec } from '../core/vec';
import { FIVE_EIGHTH, FULLBACK, HOOKER, KICKER, ONSIDE_M, PROP, ROLES, formationTarget } from './roles';
import { TOUCH } from './touch';

export type ScrumCause = 'knock-on' | 'forward-pass';
export interface ScrumPack { prop: number; hooker: number; secondRow: number; half: number }
interface PackMember { slot: number; energy: number; stats: { strength: number; hoopsIQ: number } }

export const SCRUM = {
  on: 1,
  bindTicks: 22, shoveTicks: 44, heelTicks: 14,
  formMaxTicks: 190,
  stealBase: 0.125, shovePerPoint: 0.004, strikePerPoint: 0.001,
  minSteal: 0.025, maxSteal: 0.36,
  firstReceiverDepthM: 7, firstReceiverWidthM: 6,
};

/** Both axes are clamped independently. An error in midfield stays where it happened. */
export function scrumMark(at: Vec): Vec {
  return { x: clamp(at.x, TOUCH.restartFromLineM, FIELD_LENGTH - TOUCH.restartFromLineM),
    y: clamp(at.y, TOUCH.restartInM, FIELD_WIDTH - TOUCH.restartInM) };
}

export function shoveOf(p: PackMember): number {
  return p.stats.strength * (0.5 + 0.5 * clamp(p.energy, 0, 1));
}

/** Slots keep their match positions through an interchange. The list contains only players on the field. */
export function scrumPack(onField: readonly PackMember[]): ScrumPack {
  const active = (slot: number) => onField.find(p => p.slot === slot);
  const covers = [3, 1, 2, FULLBACK].flatMap(slot => active(slot) ?? [])
    .sort((a, b) => shoveOf(b) - shoveOf(a));
  const half = active(KICKER)?.slot ?? FIVE_EIGHTH;
  // A side that is short (a man down for the match, or several: a club with no minimum squad) can run out of
  // cover. The pack then takes the next empty slot, whose absent man shoves at half strength at most.
  const taken = new Set<number>();
  const next = (): number => {
    const slot = covers.shift()?.slot ?? [HOOKER, PROP, 8, 3, 1, 2, FULLBACK, 0, 4, 5, 6, 7].find(s => !taken.has(s))!;
    taken.add(slot);
    return slot;
  };
  const hooker = active(HOOKER)?.slot ?? active(PROP)?.slot ?? next();
  taken.add(hooker);
  const prop = hooker !== PROP && active(PROP) ? PROP : next();
  taken.add(prop);
  const secondRow = active(8)?.slot ?? next();
  taken.add(secondRow);
  return { prop, hooker, secondRow, half };
}

export function inPack(pack: ScrumPack, slot: number): boolean {
  return slot === pack.prop || slot === pack.hooker || slot === pack.secondRow;
}

export function scrumWing(pack: ScrumPack, openSlot: 1 | 2, available: (slot: number) => boolean): number | undefined {
  return [openSlot, 3 - openSlot].find(slot => available(slot) && !inPack(pack, slot) && slot !== pack.half);
}

export function scrumStealChance(feed: ScrumPack, opposition: ScrumPack,
  feedingPlayer: (slot: number) => PackMember, opposingPlayer: (slot: number) => PackMember): number {
  const shove = (pack: ScrumPack, player: (slot: number) => PackMember) =>
    (shoveOf(player(pack.prop)) + shoveOf(player(pack.hooker)) + shoveOf(player(pack.secondRow))) / 3;
  const shoveDiff = shove(opposition, opposingPlayer) - shove(feed, feedingPlayer);
  const strikeDiff = opposingPlayer(opposition.hooker).stats.hoopsIQ - feedingPlayer(feed.hooker).stats.hoopsIQ;
  return clamp(SCRUM.stealBase + shoveDiff * SCRUM.shovePerPoint + strikeDiff * SCRUM.strikePerPoint,
    SCRUM.minSteal, SCRUM.maxSteal);
}

/** Three bound shoulders across the mark, a half at the tunnel and a receiving winger one cut-out away. */
export function scrumPosition(slot: number, pack: ScrumPack, spot: Vec, attackDir: 1 | -1,
  feeding: boolean, fed: boolean, openWing: number | undefined, firstReceiver: number | undefined): Vec {
  const dir = feeding ? attackDir : -attackDir;
  const open = spot.y < MID_Y ? 1 : -1;
  if (inPack(pack, slot)) {
    const row = slot === pack.prop ? -1 : slot === pack.secondRow ? 1 : 0;
    return { x: spot.x - dir * 0.95, y: spot.y + dir * row * 1.85 };
  }
  if (slot === pack.half) {
    return { x: spot.x - dir * (fed || !feeding ? 3.6 : 1.5), y: spot.y - open * (fed || !feeding ? 0.8 : 3.7) };
  }
  if (feeding && slot === openWing) return clampToGround({ x: spot.x - dir * 6, y: spot.y + open * 20 }, 1.5);
  if (slot === firstReceiver) {
    const depth = feeding ? SCRUM.firstReceiverDepthM : ONSIDE_M;
    return { x: spot.x - dir * depth, y: spot.y + open * SCRUM.firstReceiverWidthM };
  }
  return formationTarget(ROLES[slot]!, spot, attackDir, feeding);
}
