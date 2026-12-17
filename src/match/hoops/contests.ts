// src/match/hoops/contests.ts — the contests of spec §5 that M1 plays: the shot, the
// drive, the pass and the rebound. Each is a pure function of one seeded roll in
// [0, 1) and a situation, so it can be tested without a match: baseline(situation)
// → ± attributes → one roll (BAK-208's recipe; traits come in M6).
//
// Where a contest has outcomes M1 does not play yet (fouls, steals, turnovers), the
// contest still returns them at the spec's rates, and `m1Drive` / `m1Pass` say what the
// M1 sim shows instead (docs/specs/basketball-tuning.md lists each fold).
import { HOOPS } from './knobs';
import type { Zone } from './court';

const pct = (v: number): number => v / 100;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

// ── The shot (§5.1) ──────────────────────────────────────────────────────────

export type Contest = 'open' | 'contested' | 'tight';
export type ShotStyle = 'catch' | 'dribble' | 'set';

export interface ShotSituation {
  zone: Zone;
  /** Shooting, or Finish at the rim. */
  skill: number;
  heightCm: number;
  /** The nearest defender: how far, how tall, and whether he is set. Null when nobody is near. */
  defender: { dist: number; heightCm: number; set: boolean } | null;
  style: ShotStyle;
  /** Late in the clock (M1: the forced shot). */
  late: boolean;
}

export function contestOf(def: ShotSituation['defender']): Contest {
  const s = HOOPS.shot;
  if (!def || def.dist > s.near) return 'open';
  return def.dist <= s.tight && def.set ? 'tight' : 'contested';
}

/** The make chance of a shot, 0..1. */
export function shotChance(sit: ShotSituation): number {
  const s = HOOPS.shot;
  let p = s[sit.zone] + s.perSkill * (sit.skill - HOOPS.stat.baseline);
  const c = contestOf(sit.defender);
  if (c !== 'open' && sit.defender) {
    p -= c === 'tight' ? s.tightPenalty : s.nearPenalty;
    // Height applies on top of a contest: the defender's edge in stat points, at the shooter's rate.
    p -= s.perSkill * ((sit.defender.heightCm - sit.heightCm) / 5) * HOOPS.height.pointsPer5cm;
  }
  if (sit.style === 'catch') p += s.catchBonus;
  if (sit.style === 'dribble') p -= s.dribblePenalty;
  if (sit.late) p -= s.latePenalty;
  return pct(Math.max(s.floor, Math.min(s.ceiling, p)));
}

/** One roll: does it go in? */
export function shotContest(roll: number, sit: ShotSituation): { made: boolean; chance: number; contest: Contest } {
  const chance = shotChance(sit);
  return { made: roll < chance, chance, contest: contestOf(sit.defender) };
}

// ── The drive (§5.2) ─────────────────────────────────────────────────────────

export type DriveOutcome = 'blow-by' | 'contained' | 'pull-up' | 'stripped' | 'foul' | 'charge';
export const DRIVE_OUTCOMES: readonly DriveOutcome[] = ['blow-by', 'contained', 'pull-up', 'stripped', 'foul', 'charge'];

export interface DriveSituation {
  /** Driver's Drive rating, defender's Perimeter defence. */
  drive: number;
  defence: number;
}

/** The outcome shares, 0..1, in DRIVE_OUTCOMES order. A better driver moves share from contained to blow-by. */
export function driveShares(sit: DriveSituation): number[] {
  const d = HOOPS.drive;
  const shift = Math.max(-d.blowBy + 1, Math.min(d.contained - 1, d.perPoint * (sit.drive - sit.defence)));
  const raw = [d.blowBy + shift, d.contained - shift, d.pullUp, d.stripped, d.foul, d.charge];
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((v) => v / total);
}

export function driveContest(roll: number, sit: DriveSituation): DriveOutcome {
  const shares = driveShares(sit);
  let acc = 0;
  for (let i = 0; i < shares.length; i++) {
    acc += shares[i]!;
    if (roll < acc) return DRIVE_OUTCOMES[i]!;
  }
  return 'contained';
}

/** What M1 shows: a strip (M2), a foul (M3) or a charge (M2) stops the drive, as contained does. */
export function m1Drive(o: DriveOutcome): 'blow-by' | 'contained' | 'pull-up' {
  return o === 'blow-by' || o === 'pull-up' ? o : 'contained';
}

// ── The pass (§5.3) ──────────────────────────────────────────────────────────

export type PassOutcome = 'complete' | 'deflected' | 'intercepted' | 'thrown-away';

export interface PassSituation {
  length: number;
  /** Passing rating of the passer. */
  passing: number;
  /** A defender in the lane; an on-ball defender pressuring the passer. */
  lane: boolean;
  pressure: boolean;
}

export function passChance(sit: PassSituation): number {
  const p = HOOPS.pass;
  let c = sit.length < p.shortM ? p.short : sit.length <= p.longM ? p.medium : p.long;
  if (sit.lane) c -= p.lanePenalty;
  if (sit.pressure) c -= p.pressurePenalty;
  c += p.perPassing * (sit.passing - HOOPS.stat.baseline);
  return clamp01(pct(c));
}

/** One roll: completed, or how it failed (the failure's kind from the same roll's remainder). */
export function passContest(roll: number, sit: PassSituation): PassOutcome {
  const c = passChance(sit);
  if (roll < c) return 'complete';
  const p = HOOPS.pass;
  const u = (roll - c) / Math.max(1e-9, 1 - c);
  const total = p.deflected + p.intercepted + p.thrownAway;
  if (u < p.deflected / total) return 'deflected';
  if (u < (p.deflected + p.intercepted) / total) return 'intercepted';
  return 'thrown-away';
}

/** What M1 shows: every failed pass is tipped and reaches its man late (steals and turnovers are M2). */
export function m1Pass(o: PassOutcome): 'complete' | 'tipped' {
  return o === 'complete' ? 'complete' : 'tipped';
}

// ── The rebound (§5.6) ───────────────────────────────────────────────────────

export interface ReboundCandidate {
  offence: boolean;
  /** Rebounding rating. */
  rating: number;
  heightCm: number;
  /** Metres from where the ball comes down. */
  dist: number;
  /** A defender between his man and the hoop (boxed out); an attacker who is boxed out. */
  inside: boolean;
}

/** A man's claim on the ball: rating, height and inside position, less distance. */
export function reboundClaim(c: ReboundCandidate): number {
  const r = HOOPS.rebound;
  return c.rating + ((c.heightCm - HOOPS.height.reference) / 5) * HOOPS.height.pointsPer5cm - r.perMetre * c.dist + (c.inside ? r.inside : 0);
}

/** The offence's share: the spec's 26% at even claims, moved by the best man each side. */
export function offenceReboundShare(cands: readonly ReboundCandidate[]): number {
  const r = HOOPS.rebound;
  const best = (off: boolean): number => Math.max(-Infinity, ...cands.filter((c) => c.offence === off).map(reboundClaim));
  const o = best(true);
  const d = best(false);
  if (!Number.isFinite(o)) return 0;
  if (!Number.isFinite(d)) return 1;
  // Inside position is already in the claims; at equal claims the base share holds.
  return pct(Math.max(r.minShare, Math.min(r.maxShare, r.offence + r.perPoint * (o - d))));
}

/**
 * One roll picks the winner: first which side (the offence's share), then the man on
 * that side, weighted by his claim. Returns an index into `cands`.
 */
export function reboundContest(roll: number, cands: readonly ReboundCandidate[]): number {
  const share = offenceReboundShare(cands);
  const off = roll < share;
  const u = off ? roll / Math.max(1e-9, share) : (roll - share) / Math.max(1e-9, 1 - share);
  const pool = cands.map((c, i) => ({ c, i })).filter((x) => x.c.offence === off);
  const top = Math.max(...pool.map((x) => reboundClaim(x.c)));
  // Weight falls off by e for each `falloff` points behind the best claim.
  const w = pool.map((x) => Math.exp((reboundClaim(x.c) - top) / HOOPS.rebound.falloff));
  const total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let k = 0; k < pool.length; k++) {
    acc += w[k]! / total;
    if (u < acc) return pool[k]!.i;
  }
  return pool[pool.length - 1]!.i;
}
