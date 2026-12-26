// src/match/hoops/sheets.ts — a basketball team sheet (spec §3): five players in the
// five positions, each with the six stats, a height, a shirt number and a short name.
// The lab makes a sheet from a team id and a rating, so two sides exist without the
// club game. Names are invented from syllables; no real player is meant.
import { MOST_PLAYS, PLAY_IDS, STARTER_PLAYS, type PlayId } from './plays/book';
import { DEFENCES, OFFENCES, type Defence, type Offence } from './tactics';
import { makeRng, type Rng } from '../../utils/rng';
import { COACH, LIVE_CALLS, type CallAllowance } from './calls';
import { HOOPS } from './knobs';
import { OWN_MEN, putOn, type MatchUps } from './matchups';

export type Position = 'PG' | 'SG' | 'SF' | 'PF' | 'C';
export const POSITIONS: readonly Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];

export interface HoopsStats {
  speed: number;
  strength: number;
  stamina: number;
  handling: number;
  shooting: number;
  iq: number;
}
export type StatKey = keyof HoopsStats;

export interface HoopsPlayerSheet {
  name: string;
  num: number;
  pos: Position;
  heightCm: number;
  stats: HoopsStats;
  /** The legs he starts with, 0 to 100 (the week's fatigue, §9). Left out, fresh. */
  legs?: number;
  /** His chance of being hurt if he plays the whole match, 0 to 1 (§13). Left out, none. */
  injury?: number;
}

/** What a side changes at a break (§6.3); what is left out stays as it is. */
export interface PlanChange {
  offence?: Offence;
  defence?: Defence;
  rotation?: Rotation;
  /** Who guards whom from now on, in place of what was said before. */
  matchUps?: MatchUps;
}

/** How much the bench plays (§6.3). */
export type Rotation = 'tight' | 'standard' | 'deep';
export const ROTATIONS: readonly Rotation[] = ['tight', 'standard', 'deep'];

export interface HoopsTeamSheet {
  id: string;
  name: string;
  rating: number;
  /** Five starters, in POSITIONS order. */
  players: HoopsPlayerSheet[];
  /** Five more, one for each position in the same order. */
  bench: HoopsPlayerSheet[];
  rotation: Rotation;
  /** What they run (§6), at the tip. */
  offence: Offence;
  defence: Defence;
  /** Who guards whom at the tip (§6.2). Left out, every man has his own. */
  matchUps?: MatchUps;
  /** How much of a full top home court is behind it, 0 to 1. Left out, none: a neutral venue, or the visitors. */
  homeEdge?: number;
  /** What its coach may call each half (§8). Left out, nothing. */
  calls?: CallAllowance;
  /** What it changes to at each break in turn, the first after the first quarter. */
  breaks?: readonly (PlanChange | null)[];
  /**
   * Seconds of the match each man should play (§6.3), by place: the five starters, then the five on the bench, a starter
   * and the man behind him adding up to the match. In place of the rotation until a change of plan names one. Left out, the rotation.
   */
  minutes?: readonly number[];
  /** What it changes to instead at a break it reaches this many points behind, or more. */
  behind?: PlanChange & { by: number };
  /** The set plays they take into the match (§7), up to `MOST_PLAYS`. Left out, they run none. */
  plays?: readonly PlayId[];
}

/** The match without overtime, s. */
export const wholeMatch = (): number => HOOPS.match.quarters * HOOPS.clock.quarter;

/** A sheet's `minutes` from its five starters': the man behind each has the rest of the match. */
export const minutesPlan = (starters: readonly number[]): number[] => [...starters, ...starters.map((s) => wholeMatch() - s)];

/** Height band by position, cm (§3.1): the `heights.<pos>` knobs. */
export function heightBand(pos: Position): readonly [number, number] {
  const b = HOOPS.heights[pos.toLowerCase() as Lowercase<Position>];
  return [b.low, b.high];
}

/** The four stats each group shows (§3.3); the other two are hidden. */
const SHOWN: Readonly<Record<Position, readonly StatKey[]>> = {
  PG: ['handling', 'shooting', 'speed', 'iq'],
  SG: ['handling', 'shooting', 'speed', 'iq'],
  SF: ['shooting', 'strength', 'speed', 'iq'],
  PF: ['shooting', 'strength', 'speed', 'iq'],
  C: ['strength', 'stamina', 'speed', 'iq'],
};
const STATS: readonly StatKey[] = ['speed', 'strength', 'stamina', 'handling', 'shooting', 'iq'];

const FRONT = ['Bar', 'Kel', 'Dun', 'Mar', 'Tal', 'Wes', 'Cor', 'Hal', 'Fen', 'Rad', 'Mol', 'Sto', 'Bri', 'Lan', 'Pel', 'Gar', 'Ash', 'Tor', 'Wil', 'Nor'];
const BACK = ['rett', 'ley', 'more', 'ton', 'ridge', 'wood', 'by', 'den', 'ling', 'ster', 'ford', 'croft', 'ham', 'well', 'son', 'kin'];

/** A stable number from a string (FNV-1a), for seeding a team from its id. */
export function hashId(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const clampStat = (v: number): number => Math.max(1, Math.min(100, Math.round(v)));

function makePlayer(rng: Rng, pos: Position, rating: number, num: number, name: string): HoopsPlayerSheet {
  const s = HOOPS.sheet;
  const stats = {} as HoopsStats;
  for (const k of STATS) {
    stats[k] = SHOWN[pos].includes(k) ? clampStat(rating + rng.int(-s.spread, s.spread)) : rng.int(s.hiddenLow, s.hiddenHigh);
  }
  const [lo, hi] = heightBand(pos);
  return { name, num, pos, heightCm: rng.int(lo, hi), stats };
}

/**
 * A lab side: the same id and rating always make the same ten, a bench `sheet.benchDrop`
 * points behind its starters. Shirt numbers come from 1 to `sheet.numberPool` (twenty or
 * more, or two sides could not differ), never one in `avoid` (the other side's), so no two
 * men in the match wear the same number.
 */
export function labTeam(id: string, rating = HOOPS.stat.baseline, name = labTeamName(id), avoid: ReadonlySet<number> = new Set()): HoopsTeamSheet {
  const rng = makeRng(hashId(`${id}:${rating}`));
  const pool = Array.from({ length: Math.round(HOOPS.sheet.numberPool) }, (_, i) => i + 1);
  const nums = rng.shuffle(pool).filter((n) => !avoid.has(n)).slice(0, 10);
  const used = new Set<string>();
  const five = (rate: number, from: number): HoopsPlayerSheet[] => POSITIONS.map((pos, i) => {
    let n = '';
    do n = rng.pick(FRONT) + rng.pick(BACK);
    while (used.has(n));
    used.add(n);
    return makePlayer(rng, pos, rate, nums[from + i]!, n);
  });
  // The starters first: adding a bench left every lab five as it was.
  const players = five(rating, 0);
  return { id, name, rating, players, bench: five(rating - HOOPS.sheet.benchDrop, 5), rotation: 'standard', offence: 'balanced', defence: 'man' };
}

/** `red` → `Red`. */
export function labTeamName(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

export interface LabTeamId {
  id: string;
  rating: number;
  rotation?: Rotation;
  offence?: Offence;
  defence?: Defence;
  /** Its set plays: `red.highscreen.feed`, or `red.plays` for three of them. */
  plays?: PlayId[];
  /** `coach`: he uses his calls; or one of them, at every chance. */
  calls?: CallAllowance;
  /** `crowd80`: its home edge, % of a full top court. */
  homeEdge?: number;
  /** `sfonpg`: the small forward takes their point guard, and the point guard his man. `twoonpg`: their point guard is doubled. */
  matchUps?: MatchUps;
  /** Every man's starting legs. */
  legs?: number;
  /** Every man this many cm taller. */
  tall?: number;
  /** Every man this much better at one stat. */
  plus?: { stat: StatKey; by: number };
  /** One starter better (or worse) than the man he replaces: at everything, or at one stat. */
  man?: { place: number; stat?: StatKey; by: number };
  /** The plan for a break it reaches this many points behind. */
  behind?: PlanChange & { by: number };
  /** A squad built for a plan: every man traded `sheet.built` points toward what it asks for. */
  built?: keyof typeof BUILT;
}

/** What a squad built for a plan has more of, and what it gave up for it: as many stats up as down, so it is no better a squad. */
export const BUILT: Readonly<Record<Exclude<Offence, 'balanced'> | Exclude<Defence, 'man'>, { up: readonly StatKey[]; down: readonly StatKey[] }>> = {
  inside: { up: ['strength'], down: ['shooting'] },
  perimeter: { up: ['shooting'], down: ['strength'] },
  gun: { up: ['speed', 'handling'], down: ['strength', 'iq'] },
  motion: { up: ['handling', 'iq'], down: ['strength', 'shooting'] },
  zone: { up: ['strength'], down: ['speed'] },
  press: { up: ['speed', 'stamina'], down: ['strength', 'shooting'] },
};

/**
 * A lab team id may carry its rating (1 to 100), its rotation and its starting legs:
 * `red`, `blue72`, `red.deep`, `blue72.tight.legs40`; and its plans: `red.inside.zone`. To measure what something is worth, every man
 * may be taller or better at one stat: `red.tall10`, `red.handling15`; `red.forpress` is a squad built for the Press.
 * `red.coach` uses his timeouts and calls, `red.callpress` makes one call at every chance.
 * `red.down8perimeter-press` turns to that plan at a break it reaches 8 or more points behind.
 * `red.sfonpg` has the small forward guard their point guard, and `red.twoonpg` keeps two men on him.
 * `red.crowd100` has a full top home court behind it.
 * One starter alone: `red.pg20` is 20 better at everything than the man he replaces, `red.c-20` worse, `red.sgshooting15` better at one stat. Default `stat.baseline`, Standard, fresh.
 */
export function parseTeamId(text: string): LabTeamId {
  const [head = '', ...options] = text.split('.');
  const out: LabTeamId = { id: head, rating: HOOPS.stat.baseline };
  const m = /^(.*?)(\d{1,3})$/.exec(head);
  if (m && m[1]) {
    const r = Number(m[2]);
    if (r >= 1 && r <= 100) Object.assign(out, { id: m[1], rating: r });
  }
  for (const o of options) {
    const rotation = ROTATIONS.find((r) => r === o);
    const legs = /^legs(\d{1,3})$/.exec(o);
    if (rotation) out.rotation = rotation;
    const offence = OFFENCES.find((r) => r === o);
    if (offence) out.offence = offence;
    const defence = DEFENCES.find((r) => r === o);
    if (defence) out.defence = defence;
    const tall = /^tall(\d{1,2})$/.exec(o);
    if (tall) out.tall = Number(tall[1]);
    const plus = /^([a-z]+)(\d{1,2})$/.exec(o);
    const stat = STATS.find((k) => k === plus?.[1]);
    if (stat) out.plus = { stat, by: Number(plus![2]) };
    const man = /^(pg|sg|sf|pf|c)([a-z]*)(-?\d{1,2})$/.exec(o);
    const his = STATS.find((k) => k === man?.[2]);
    if (man && (his || !man[2])) out.man = { place: POSITIONS.indexOf(man[1]!.toUpperCase() as Position), by: Number(man[3]), ...(his ? { stat: his } : {}) };
    const built = o.startsWith('for') ? o.slice(3) : '';
    if (Object.keys(BUILT).includes(built)) out.built = built as keyof typeof BUILT;
    const down = /^down(\d{1,2})([a-z]+)-([a-z]+)$/.exec(o);
    const [to, cover] = [OFFENCES.find((r) => r === down?.[2]), DEFENCES.find((r) => r === down?.[3])];
    if (to && cover) out.behind = { offence: to, defence: cover, by: Number(down![1]) };
    const play = PLAY_IDS.find((r) => r === o);
    const more = play ? [play] : o === 'plays' ? STARTER_PLAYS : [];
    if (more.length) out.plays = [...new Set([...(out.plays ?? []), ...more])].slice(0, MOST_PLAYS);
    if (o === 'coach') out.calls = { ...COACH, auto: true };
    const one = LIVE_CALLS.find((c) => o === `call${c}`);
    if (one) out.calls = { timeouts: 0, live: 99, each: 99, auto: one };
    const on = /^(pg|sg|sf|pf|c|two)on(pg|sg|sf|pf|c)$/.exec(o);
    if (on) {
      const [by, whom] = [on[1]!, on[2]!].map((p) => POSITIONS.indexOf(p.toUpperCase() as Position)) as [number, number];
      const was = out.matchUps ?? { guards: OWN_MEN };
      out.matchUps = by < 0 ? { ...was, double: whom } : { ...was, guards: putOn(was.guards, by, whom) };
    }
    const crowd = /^crowd(\d{1,3})$/.exec(o);
    if (crowd) out.homeEdge = Math.min(100, Number(crowd[1])) / 100;
    if (legs) out.legs = Math.min(100, Number(legs[1]));
  }
  return out;
}

/** `text` (a team id with its options) with these set plays in it and no others. `plays` is three of them. */
export function withPlays(text: string, plays: readonly (PlayId | 'plays')[]): string {
  const [head = '', ...options] = text.split('.');
  return [head, ...options.filter((o) => o !== 'plays' && !PLAY_IDS.some((r) => r === o)), ...plays].join('.');
}

function builtFor(s: HoopsStats, plan: LabTeamId['built']): HoopsStats {
  if (!plan) return s;
  const { up, down } = BUILT[plan];
  const by = HOOPS.sheet.built;
  return { ...s, ...Object.fromEntries([...up.map((k) => [k, clampStat(s[k] + by)]), ...down.map((k) => [k, clampStat(s[k] - by)])]) };
}

/** The lab sheet for a team id from the URL or a Flag code; `second` for a side's second string. */
export function sheetForId(id: string, avoid?: ReadonlySet<number>, second = false): HoopsTeamSheet {
  const t = parseTeamId(id);
  const sheet = labTeam(second ? `${t.id}-b` : t.id, t.rating, `${labTeamName(t.id)}${second ? ' B' : ''}`, avoid);
  const start = (p: HoopsPlayerSheet): HoopsPlayerSheet => ({
    ...p,
    ...(t.legs === undefined ? {} : { legs: t.legs }),
    heightCm: p.heightCm + (t.tall ?? 0),
    stats: builtFor(t.plus ? { ...p.stats, [t.plus.stat]: clampStat(p.stats[t.plus.stat] + t.plus.by) } : p.stats, t.built),
  });
  const signed = (p: HoopsPlayerSheet, place: number): HoopsPlayerSheet => {
    const m = t.man;
    if (m?.place !== place) return p;
    return { ...p, stats: { ...p.stats, ...Object.fromEntries(STATS.filter((k) => !m.stat || k === m.stat).map((k) => [k, clampStat(p.stats[k] + m.by)])) } };
  };
  return { ...sheet, players: sheet.players.map(start).map(signed), bench: sheet.bench.map(start), rotation: t.rotation ?? sheet.rotation, offence: t.offence ?? sheet.offence, defence: t.defence ?? sheet.defence, ...(t.behind ? { behind: t.behind } : {}), ...(t.plays ? { plays: t.plays } : {}), ...(t.calls ? { calls: t.calls } : {}), ...(t.matchUps ? { matchUps: t.matchUps } : {}), ...(t.homeEdge ? { homeEdge: t.homeEdge } : {}) };
}

/**
 * Both lab sides from their ids: the away side's numbers keep clear of the home side's.
 * The same team twice (`red` v `red`, or `red` v `red72`) plays its second string: the
 * away side is `Red B`, ten other men, so the two can be told apart.
 */
export function labSides(home: string, away: string): { home: HoopsTeamSheet; away: HoopsTeamSheet } {
  const h = sheetForId(home);
  const avoid = new Set([...h.players, ...h.bench].map((p) => p.num));
  return { home: h, away: sheetForId(away, avoid, parseTeamId(away).id === parseTeamId(home).id) };
}

/** What a man is worth in his position: the mean of the four stats his card shows (§3.3). */
export const overall = (p: HoopsPlayerSheet): number => SHOWN[p.pos].reduce((a, k) => a + p.stats[k], 0) / SHOWN[p.pos].length;

// Derived ratings (§3.2), without height: height is a difference between two players, applied in the contest.
export const driveRating = (s: HoopsStats): number => (s.speed + s.handling) / 2;
export const finishRating = (s: HoopsStats): number => (s.strength + s.speed) / 2;
export const postRating = (s: HoopsStats): number => s.strength;
export const passingRating = (s: HoopsStats): number => (s.handling + s.iq) / 2;
export const perimeterDefence = (s: HoopsStats): number => (s.speed + s.iq) / 2;
export const interiorDefence = (s: HoopsStats): number => (s.strength + s.iq) / 2;
export const reboundingRating = (s: HoopsStats): number => (s.strength + s.iq) / 2;

/** Top speed for a Speed stat, m/s. */
export function topSpeed(speedStat: number): number {
  const m = HOOPS.move;
  return m.slowest + (m.fastest - m.slowest) * (Math.max(1, Math.min(100, speedStat)) / 100);
}
