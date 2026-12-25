// src/match/hoops/contests.ts — the contests of spec §5 the match plays: the shot, the
// drive, the pass, the steal, the loose ball, the rebound and the tip-off. Each is a
// pure function of one seeded roll in [0, 1) and a situation, so it can be tested
// without a match: baseline(situation) → ± attributes → one roll (BAK-208's recipe;
// traits come in M6).
//
// Fouls come out of these contests (§5.8), never from a separate roll over the top.
import { exp } from './exact';
import { HOOPS } from './knobs';
import type { Zone } from './court';
import { shotPenalty } from './fatigue';

const pct = (v: number): number => v / 100;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

// ── The shot (§5.1) ──────────────────────────────────────────────────────────

export type Contest = 'open' | 'contested' | 'tight';
export type ShotStyle = 'catch' | 'dribble' | 'set' | 'post';

export interface ShotSituation {
  zone: Zone;
  /** Shooting, or Finish at the rim. */
  skill: number;
  heightCm: number;
  /** The nearest defender: how far, how tall, and whether he is set. Null when nobody is near. */
  defender: { dist: number; heightCm: number; set: boolean; tired?: number; careful?: boolean; interior?: number } | null;
  style: ShotStyle;
  /** Points of make % for the two plans (§6.2) and his home crowd. */
  plan?: number;
  /** Points of make % the man their coach put on him takes off a contested one (matchups.ts). */
  bite?: number;
  /** The finish of an alley-oop. */
  oop?: boolean;
  /** Late in the clock: under `shot.lateUnder` left, or forced by the possession cap. */
  late: boolean;
  /** How tired his legs are, 0 to 1 (§9); the defender's take some of his contest away. */
  tired?: number;
}

export function contestOf(def: ShotSituation['defender']): Contest {
  const s = HOOPS.shot;
  if (!def || def.dist > s.near) return 'open';
  return def.dist <= s.tight && def.set ? 'tight' : 'contested';
}

/** Inside short range: where a big man's Interior defence counts. */
const inside = (z: Zone): boolean => z === 'rim' || z === 'short';

/** The make chance of a shot that is not blocked, 0..1. */
export function shotChance(sit: ShotSituation): number {
  const s = HOOPS.shot;
  let p = s[sit.zone] + s.perSkill * (sit.skill - HOOPS.stat.baseline);
  const c = contestOf(sit.defender);
  if (c !== 'open' && sit.defender) {
    p -= (c === 'tight' ? s.tightPenalty : s.nearPenalty) * (1 - pct(HOOPS.tired.contest) * (sit.defender.tired ?? 0));
    p -= sit.bite ?? 0;
    // Height applies on top of a contest: the defender's edge in stat points, at the shooter's rate.
    p -= s.perSkill * ((sit.defender.heightCm - sit.heightCm) / 5) * HOOPS.height.pointsPer5cm;
    if (inside(sit.zone)) p -= HOOPS.block.interior * ((sit.defender.interior ?? HOOPS.stat.baseline) - HOOPS.stat.baseline);
  }
  p += sit.plan ?? 0;
  if (sit.style === 'post') p += HOOPS.post.bonus;
  if (sit.oop) p += HOOPS.lob.finish;
  if (sit.style === 'catch') p += s.catchBonus;
  if (sit.style === 'dribble') p -= s.dribblePenalty;
  if (sit.late) p -= s.latePenalty;
  p -= shotPenalty(sit.tired ?? 0, sit.zone);
  return pct(Math.max(s.floor, Math.min(s.ceiling, p)));
}

/** What is left of a man's foul chance when one more puts him out of the match. */
const safe = (careful: boolean | undefined): number => (careful ? 1 - pct(HOOPS.foul.careful) : 1);

/** How often a shot is fouled, 0..1 (§5.8): only a contested one, and far more at the rim. */
export function shotFoulChance(sit: ShotSituation): number {
  if (contestOf(sit.defender) === 'open') return 0;
  return clamp01(pct(sit.zone === 'rim' ? HOOPS.foul.rim : HOOPS.foul.jumper) * safe(sit.defender?.careful));
}

/** How often a shot nobody fouls is blocked, 0..1 (§5.7): only a contested one, and far more at the rim. */
export function blockChance(sit: ShotSituation): number {
  const b = HOOPS.block;
  if (!sit.defender || contestOf(sit.defender) === 'open' || sit.zone === 'heave') return 0;
  const edge = (sit.defender.interior ?? HOOPS.stat.baseline) - sit.skill + ((sit.defender.heightCm - sit.heightCm) / 5) * HOOPS.height.pointsPer5cm;
  const base = sit.zone === 'rim' ? b.rim : sit.zone === 'short' ? b.short : b.jumper;
  // The edge is a share of the base, so a jump shot is rarely blocked by anyone.
  return pct(Math.max(0, Math.min(b.max, base * (1 + (b.perPoint * edge) / Math.max(1e-9, b.rim)))));
}

/** The chance it goes in when nobody fouls him, a block counted: what the shot is worth to a man choosing. */
export const scoreChance = (sit: ShotSituation): number => (1 - blockChance(sit)) * shotChance(sit);

/**
 * One roll: is he fouled, is it blocked, and does it go in? The bottom of the roll is the foul's share
 * (a part of it goes in all the same, "and one"), the next is the block's; what is left is
 * the shot as it stood.
 * `chance` is the make chance of the shot nobody fouled or blocked.
 */
export function shotContest(roll: number, sit: ShotSituation): { made: boolean; fouled: boolean; blocked: boolean; chance: number; contest: Contest } {
  const chance = shotChance(sit);
  const contest = contestOf(sit.defender);
  const foul = shotFoulChance(sit);
  if (roll < foul) return { made: roll < foul * pct(HOOPS.foul.andOne), fouled: true, blocked: false, chance, contest };
  const u = (roll - foul) / (1 - foul);
  const block = blockChance(sit);
  if (u < block) return { made: false, fouled: false, blocked: true, chance, contest };
  return { made: (u - block) / (1 - block) < chance, fouled: false, blocked: false, chance, contest };
}

// ── The free throw (§5.8) ────────────────────────────────────────────────────

export interface FreeThrowSituation {
  shooting: number;
  iq: number;
  /** The last minute of a game within one score: his Hoops IQ tells. */
  clutch: boolean;
  /** How much of a full top home court is trying to put him off, 0 to 1. */
  noise?: number;
}

export function freeThrowChance(sit: FreeThrowSituation): number {
  const f = HOOPS.free;
  const p = f.base + f.perShooting * sit.shooting + (sit.clutch ? f.clutchPerIq * (sit.iq - HOOPS.stat.baseline) : 0) - HOOPS.home.free * (sit.noise ?? 0);
  return pct(Math.max(HOOPS.shot.floor, Math.min(HOOPS.shot.ceiling, p)));
}
export const freeThrowContest = (roll: number, sit: FreeThrowSituation): boolean => roll < freeThrowChance(sit);

// ── The drive (§5.2) ─────────────────────────────────────────────────────────

export type DriveOutcome = 'blow-by' | 'contained' | 'pull-up' | 'stripped' | 'foul' | 'charge';
export const DRIVE_OUTCOMES: readonly DriveOutcome[] = ['blow-by', 'contained', 'pull-up', 'stripped', 'foul', 'charge'];

export interface DriveSituation {
  /** Driver's Drive rating, defender's Perimeter defence. */
  drive: number;
  defence: number;
  /** The driver's Handling: a loose dribble is stripped. Left out, even with the defence. */
  handling?: number;
  /** The defender is one foul short of out. */
  careful?: boolean;
}

/** The outcome shares, 0..1, in DRIVE_OUTCOMES order. A better driver moves share from contained to blow-by. */
export function driveShares(sit: DriveSituation): number[] {
  const d = HOOPS.drive;
  const shift = Math.max(-d.blowBy + 1, Math.min(d.contained - 1, d.perPoint * (sit.drive - sit.defence)));
  const stripped = Math.max(0, d.stripped - d.strippedPerPoint * ((sit.handling ?? sit.defence) - sit.defence));
  const raw = [d.blowBy + shift, d.contained - shift, d.pullUp, stripped, d.foul * safe(sit.careful), d.charge];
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

/** One roll as a drive starts: does he lose it himself (travel, double dribble, off his foot)? */
export function handleContest(roll: number, handling: number, loose = 0): boolean {
  const h = HOOPS.handle;
  return roll < clamp01(pct(h.error + loose - h.perHandling * (handling - HOOPS.stat.baseline)));
}

// ── The screen (§5.4) and the post-up (§5.5) ─────────────────────────────────

/** What a screened defender does. */
export type ScreenChoice = 'over' | 'under' | 'switch' | 'hedge';

/** One roll: what the defence does about a screen on a man guarding a shooter of `shooting`; `iq` is the screened man's. */
export function screenContest(roll: number, sit: { shooting: number; iq: number }, plan: { over: number; under: number; switch: number; hedge: number; reads: number } = HOOPS.cover.man): ScreenChoice {
  const s = HOOPS.screen;
  // The smarter man does not go under a shooter.
  const shift = !plan.reads || sit.shooting < s.shooter ? 0 : Math.max(-s.iqMax, Math.min(s.iqMax, s.perIq * (sit.iq - HOOPS.stat.baseline)));
  const under = Math.max(0, plan.under - shift);
  const shares: [ScreenChoice, number][] = [['over', plan.over + plan.under - under], ['under', under], ['switch', plan.switch], ['hedge', plan.hedge]];
  return pick(roll, shares);
}

export type PostOutcome = 'shoots' | 'passes' | 'resets' | 'fouled' | 'loses';

/** A post man's edge: Post against Interior defence, height counted. */
export const postEdge = (sit: { post: number; heightCm: number; interior: number; defHeightCm: number }): number =>
  sit.post - sit.interior + ((sit.heightCm - sit.defHeightCm) / 5) * HOOPS.height.pointsPer5cm;

/** One roll: how a post-up ends. */
export function postContest(roll: number, edge: number, careful = false): PostOutcome {
  const p = HOOPS.post;
  const shift = Math.max(-p.shoots, Math.min(p.resets + p.loses, p.edge * edge));
  const left = 1 - shift / Math.max(1e-9, p.resets + p.loses);
  return pick(roll, [['shoots', p.shoots + shift], ['passes', p.passes], ['resets', p.resets * left], ['fouled', p.fouled * safe(careful)], ['loses', p.loses * left]]);
}

/** Which share of the total `roll` falls in. */
function pick<T>(roll: number, shares: readonly (readonly [T, number])[]): T {
  let u = roll * shares.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of shares) if ((u -= w) < 0) return v;
  return shares[0]![0];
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
  /** Nobody near either man or the lane: an outlet, most inbounds. */
  clear?: boolean;
  /** Thrown up at the rim (§5.3): over the lane, and harder to throw. */
  lob?: boolean;
  /** Points of % for the defence's plan (§6.2). */
  plan?: number;
  /** An inbound or an outlet, which Man does not press. */
  backCourt?: boolean;
}

export function passChance(sit: PassSituation): number {
  const p = HOOPS.pass;
  if (sit.backCourt) return clamp01(pct(p.backCourt));
  if (sit.clear && !sit.lob) return clamp01(pct(p.clear));
  let c = sit.length < p.shortM ? p.short : sit.length <= p.longM ? p.medium : p.long;
  if (sit.lob) c -= HOOPS.lob.penalty;
  else if (sit.lane) c -= p.lanePenalty;
  if (sit.pressure) c -= p.pressurePenalty;
  c += p.perPassing * (sit.passing - HOOPS.stat.baseline) + (sit.plan ?? 0);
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

/** How often a man on his way to the rim is thrown a lob, 0..1: his size and finishing, and the passer's eye. */
export function lobChance(sit: { finish: number; heightCm: number; passing: number }): number {
  const l = HOOPS.lob;
  const b = HOOPS.stat.baseline;
  return clamp01(pct(l.chance + l.perFinish * (sit.finish - b) + l.perCm * (sit.heightCm - HOOPS.height.reference) + l.perPassing * (sit.passing - b)));
}

// ── Steals and loose balls (§5.7) ────────────────────────────────────────────

export type ReachOutcome = 'steal' | 'foul' | 'miss';

/** A reach on the ball: the defender's Perimeter defence against the handler's Handling. */
export function reachContest(roll: number, sit: { defence: number; handling: number; tired?: number; careful?: boolean }): ReachOutcome {
  const s = HOOPS.steal;
  const win = clamp01(pct(s.reachWin + s.reachPerPoint * (sit.defence - sit.handling)));
  if (roll < win) return 'steal';
  return roll < win + pct(s.reachFoul + HOOPS.tired.reachFoul * (sit.tired ?? 0)) * safe(sit.careful) ? 'foul' : 'miss';
}

/** Jumping the lane: does he get there? His Perimeter defence against the passer's Passing. */
export function jumpContest(roll: number, sit: { defence: number; passing: number }): boolean {
  const s = HOOPS.steal;
  return roll < clamp01(pct(s.jumpWin + s.jumpPerPoint * (sit.defence - sit.passing)));
}

/**
 * Who gets a loose ball: the first man there; everyone within `loose.tie` seconds of
 * him is in it too, and one roll weighted by Speed decides. Returns an index into `men`.
 */
export function looseContest(roll: number, men: readonly { eta: number; speed: number }[]): number {
  const first = Math.min(...men.map((m) => m.eta));
  const near = men.map((m, i) => ({ m, i })).filter((x) => x.m.eta <= first + HOOPS.loose.tie);
  const total = near.reduce((a, x) => a + x.m.speed, 0);
  let acc = 0;
  for (const x of near) {
    acc += x.m.speed / total;
    if (roll < acc) return x.i;
  }
  return near[near.length - 1]!.i;
}

// ── The tip-off (§2) ─────────────────────────────────────────────────────────

/** The home centre's chance of winning the jump: even, moved by Rebounding and height. */
export function tipChance(home: { rating: number; heightCm: number }, away: { rating: number; heightCm: number }): number {
  const t = HOOPS.tip;
  const edge = home.rating - away.rating + ((home.heightCm - away.heightCm) / 5) * HOOPS.height.pointsPer5cm;
  return pct(Math.max(100 - t.maxShare, Math.min(t.maxShare, 50 + t.perPoint * edge)));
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
export function reboundContest(roll: number, cands: readonly ReboundCandidate[], glass = 0): number {
  const share = clamp01(offenceReboundShare(cands) + glass / 100);
  const off = roll < share;
  const u = off ? roll / Math.max(1e-9, share) : (roll - share) / Math.max(1e-9, 1 - share);
  const pool = cands.map((c, i) => ({ c, i })).filter((x) => x.c.offence === off);
  const top = Math.max(...pool.map((x) => reboundClaim(x.c)));
  // Weight falls off by e for each `falloff` points behind the best claim.
  const w = pool.map((x) => exp((reboundClaim(x.c) - top) / HOOPS.rebound.falloff));
  const total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let k = 0; k < pool.length; k++) {
    acc += w[k]! / total;
    if (u < acc) return pool[k]!.i;
  }
  return pool[pool.length - 1]!.i;
}

/** Is a rebound contested: did men of both sides go for it, near where it came down? */
export const reboundContested = (cands: readonly ReboundCandidate[]): boolean =>
  [true, false].every((off) => cands.some((c) => c.offence === off && c.dist <= HOOPS.foul.reboundM));
/** One roll, on a contested rebound only: does the side that lost it foul the man who won it (§5.8)? */
export const reboundFoul = (roll: number): boolean => roll < pct(HOOPS.foul.rebound);
