// src/match/hoops/court.ts — the basketball court in metres (spec §2): both hoops,
// the three-point lines with their straight corner sections, the keys and the
// half-way line, and what the sim asks of them: distance to a hoop, which shot zone
// a point is in (§5.1), and whether it is beyond the arc. Pure; reads the knob table.
//
// x runs along the length (0 at the home team's own baseline), y across (0..width).
// Home attacks the hoop at +x, away the hoop at −x, for the whole M1 match.
import { HOOPS } from './knobs';
import type { Vec } from '../core/vec';

export type Side = 'home' | 'away';
export type Dir = 1 | -1;
export type Zone = 'rim' | 'short' | 'mid' | 'three' | 'corner' | 'heave';

export const otherSide = (s: Side): Side => (s === 'home' ? 'away' : 'home');
/** The way a side attacks: home +x, away −x. */
export const attackDir = (s: Side): Dir => (s === 'home' ? 1 : -1);

/** The centre of the hoop at the end `dir` points to. */
export function hoopAt(dir: Dir): Vec {
  const c = HOOPS.court;
  return { x: dir > 0 ? c.length - c.hoopIn : c.hoopIn, y: c.width / 2 };
}

/** The hoop a side attacks. */
export const hoopOf = (s: Side): Vec => hoopAt(attackDir(s));

/** Metres from the baseline at the `dir` end (positive on court). */
export function depthFrom(p: Vec, dir: Dir): number {
  return dir > 0 ? HOOPS.court.length - p.x : p.x;
}

/** A point given as metres in from the `dir` baseline and across from the centre line of the court. */
export function fromBaseline(dir: Dir, depth: number, across: number): Vec {
  const c = HOOPS.court;
  return { x: dir > 0 ? c.length - depth : depth, y: c.width / 2 + across * dir };
}

export function distToHoop(p: Vec, dir: Dir): number {
  const h = hoopAt(dir);
  return Math.hypot(p.x - h.x, p.y - h.y);
}

/** Angle of `p` seen from the hoop, radians: 0 straight out from the baseline, ±π/2 along it. */
export function angleFromHoop(p: Vec, dir: Dir): number {
  const h = hoopAt(dir);
  return Math.atan2((p.y - h.y) * dir, (h.x - p.x) * dir);
}

/** Depth from the baseline at which the straight corner line meets the arc. */
export function cornerDepth(): number {
  const c = HOOPS.court;
  return c.hoopIn + Math.sqrt(Math.max(0, c.threeArc ** 2 - c.threeCorner ** 2));
}

/** In the straight corner section: below where the line meets the arc. */
export function inCorner(p: Vec, dir: Dir): boolean {
  return depthFrom(p, dir) <= cornerDepth();
}

/** Beyond the three-point line (on the line is two, as in the real game). */
export function beyondArc(p: Vec, dir: Dir): boolean {
  const c = HOOPS.court;
  if (inCorner(p, dir)) return Math.abs(p.y - c.width / 2) > c.threeCorner;
  return distToHoop(p, dir) > c.threeArc;
}

/** The shot zone of a shot from `p` at the `dir` hoop (§5.1). */
export function zoneOf(p: Vec, dir: Dir): Zone {
  const z = HOOPS.zones;
  const d = distToHoop(p, dir);
  if (d > z.heave) return 'heave';
  if (beyondArc(p, dir)) return inCorner(p, dir) ? 'corner' : 'three';
  if (d < z.rim) return 'rim';
  if (d < z.short) return 'short';
  return 'mid';
}

export const zonePoints = (z: Zone): 2 | 3 => (z === 'three' || z === 'corner' || z === 'heave' ? 3 : 2);

/** Keep a point on the floor (bodies may stand `outside` metres out of bounds). */
export function clampToFloor(p: Vec, margin = HOOPS.court.outside): Vec {
  const c = HOOPS.court;
  return { x: Math.max(-margin, Math.min(c.length + margin, p.x)), y: Math.max(-margin, Math.min(c.width + margin, p.y)) };
}
