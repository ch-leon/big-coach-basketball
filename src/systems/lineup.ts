// src/systems/lineup.ts — the coach's team selection (GitHub #69): nine
// starters by formation slot, an interchange bench, and how hard the bench is
// rotated (BAK-207 2b). A man out of position plays below his rating: the same
// position keeps all of it, a related one (centre and winger, the two halves,
// prop and second-row) ×0.92, anything else (a prop at halfback) ×0.8. The
// saved lineup is the coach's intent; `resolveLineup` turns it into the side
// that actually runs out on the day, filling a slot whose man is unavailable or
// has left the club. Pure: the lineup screen, matchday and the save migration
// call these. Calculations stay pure; commitLineup owns the coach edits'
// store write and immediate save. No Phaser, no dice.
import { getState, setState, type GameState, type Lineup, type Player, type PlayerStats, type Position } from '../core/state';
import { bus } from '../core/events';
import { save } from '../core/save';
import { overallRating } from '../data/player';
import { lineupAbsences } from './playerAvailability';
import { awaitingCampReplay } from './parkedLeagueFixture';
import { BENCH, DEFAULT_ROTATION, isRotation, type Rotation } from '../match/league/bench';
import { DEFAULT_TACTICS, isAttackPreset, isDefencePreset, type TeamTactics } from '../match/league/presets';

/**
 * The nine formation slots in order. The live sim's roles (match/league/roles.ts)
 * share this order, so a sheet built in it puts each man in the slot the coach
 * picked him for.
 */
export const LINEUP_SLOTS: readonly Position[] = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'];

/** Short position labels for tiles and badges. */
export const POSITION_SHORT: Readonly<Record<Position, string>> = {
  fullback: 'FB', winger: 'WG', centre: 'CE', 'five-eighth': '5/8', halfback: 'HB', hooker: 'HK', prop: 'PR', 'second-row': 'SR', lock: 'LK',
};

/** Positional fit (#69, tuning reference §21): the share of his rating a man keeps in a slot. */
export const FIT = {
  same: 1,
  related: 0.92,
  unrelated: 0.8,
};

/**
 * Positions near enough that a man moves between them at the small cost
 * (symmetric): the outside backs; the halves, and a ball-playing fullback at
 * five-eighth; dummy-half and halfback; the pack; a lock anywhere in the middle.
 */
const RELATED: readonly (readonly [Position, Position])[] = [
  ['fullback', 'winger'], ['fullback', 'centre'], ['winger', 'centre'],
  ['five-eighth', 'halfback'], ['five-eighth', 'fullback'],
  ['halfback', 'hooker'],
  ['prop', 'second-row'], ['prop', 'lock'], ['second-row', 'lock'], ['hooker', 'lock'],
];

/** How much of his rating a `natural` player keeps playing `slot`. */
export function positionFit(natural: Position, slot: Position): number {
  if (natural === slot) return FIT.same;
  return RELATED.some(([a, b]) => (a === natural && b === slot) || (a === slot && b === natural)) ? FIT.related : FIT.unrelated;
}

type PlayerRole = Pick<Player, 'position' | 'learnedProp'>;

/** Learning prop removes only that slot's penalty. The player's natural role
 * still determines his displayed stats, potential and every other fit. */
export function playerFit(p: PlayerRole, slot: Position): number {
  return slot === 'prop' && p.learnedProp ? FIT.same : positionFit(p.position, slot);
}

/** His rating as he plays `slot`: overall × fit, never below 1. */
export function effectiveRating(p: PlayerRole & Pick<Player, 'stats'>, slot: Position): number {
  return Math.max(1, Math.round(overallRating(p) * playerFit(p, slot)));
}

export function learningProp(s: Pick<GameState,'miniMissions'>) {
  const t = s.miniMissions?.active?.terms;
  return t?.kind === 'rivalUnsettled' ? t.people[0].id : undefined;
}

/** His stats as he plays `slot`, each scaled by his fit there, so the sim sees the lesser player he is out of position. */
export function statsAt(p: PlayerRole & Pick<Player, 'stats'> & {id?:string}, slot: Position, traineeId?: string): PlayerStats {
  const f = playerFit(p, slot);
  if (f === 1) return { ...p.stats };
  // Preserve 92% for the trainee. Independently rounding four bars can
  // turn his 38 into a 39. Keep ordinary and parked games unchanged (#1360).
  const relatedProp = slot === 'prop' && f === FIT.related && traineeId && p.id === traineeId;
  const scale = (n: number): number => Math.max(1, relatedProp ? n * f : Math.round(n * f));
  return { speed: scale(p.stats.speed), strength: scale(p.stats.strength), stamina: scale(p.stats.stamina), handling: scale(p.stats.handling), kicking: scale(p.stats.kicking), footyIQ: scale(p.stats.footyIQ) };
}

/** Fit to play: not injured and not banned (#324). A missing ban field is 0. */
export function isFieldable(p: { injuredWeeks: number; suspendedWeeks?: number }): boolean {
  return p.injuredWeeks <= 0 && (p.suspendedWeeks ?? 0) <= 0;
}

/** Temporarily away player IDs. They still belong to the squad. */
export type LineupAvailability = ReadonlySet<string>;

export function isSelectable(p: Pick<Player, 'id' | 'injuredWeeks' | 'suspendedWeeks'>, away?: LineupAvailability): boolean {
  return isFieldable(p) && !away?.has(p.id);
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byOverall = (a: Player, b: Player): number => overallRating(b) - overallRating(a) || cmp(a.id, b.id);

/**
 * Today's best side: every fit man is tried in every slot, and the pairings
 * are taken best effective rating first until the nine are filled, so a
 * natural halfback gets his slot before a centre is moved there. The bench is
 * the next best fit players by overall. Old saves and the Auto pick button.
 */
export function autoPick(squad: readonly Player[], rotation: Rotation = DEFAULT_ROTATION, tactics: TeamTactics = DEFAULT_TACTICS, away?: LineupAvailability): Lineup {
  const fit = squad.filter((p) => isSelectable(p, away));
  const starters: (string | null)[] = LINEUP_SLOTS.map(() => null);
  const used = new Set<string>();
  const pairs = fit.flatMap((p) => LINEUP_SLOTS.map((pos, slot) => ({ p, slot, eff: effectiveRating(p, pos) })));
  pairs.sort((a, b) => b.eff - a.eff || byOverall(a.p, b.p) || a.slot - b.slot);
  for (const { p, slot } of pairs) {
    if (starters[slot] !== null || used.has(p.id)) continue;
    starters[slot] = p.id;
    used.add(p.id);
  }
  const bench = fit.filter((p) => !used.has(p.id)).sort(byOverall).slice(0, BENCH.size).map((p) => p.id);
  return { starters, bench, rotation, tactics: { ...tactics }, kicker: null, captain: null, plays: [] };
}

/** Why a slot had to be filled on the day. */
export type FillReason = 'injured' | 'suspended' | 'away' | 'gone' | 'empty';

export interface Fill {
  slot: number;
  position: Position;
  /** The man who fills it. */
  player: Player;
  /** The man picked for it, when he still belongs to the club. */
  out: string | null;
  why: FillReason;
}

/** The side that runs out: players by slot (null only when the squad is short), the bench, and the rotation. */
export interface Selection {
  starters: (Player | null)[];
  bench: Player[];
  rotation: Rotation;
  /** The coach's presets (N11): what the side plays. */
  tactics?: TeamTactics;
  /** The goal-kicker and captain he picked (N11, player ids); the sheet takes the default when null or not in the nine. */
  kicker?: string | null;
  captain?: string | null;
  /** The set plays the side takes into the match (#326), already checked against the playbook (systems/playbook.ts validPlays); absent or empty = none. */
  plays?: import('../data/plays').PlayId[];
}

export interface Resolved extends Selection {
  /** Slots filled on the day, in slot order. */
  fills: Fill[];
  /** The saved lineup with men who have left the club replaced and the bench topped up; the same object when nothing needed cleaning. */
  lineup: Lineup;
  /** `lineup` differs from the one given: write it back. */
  changed: boolean;
}

interface CoverPlan {
  filled: number;
  rating: number;
  bench: number;
  overall: number;
  picks: (Player | null)[];
}

/** Fill the side, then maximise fit. Ties prefer bench count, total overall, then overall/id in slot order. */
function betterCover(a: CoverPlan, b: CoverPlan): boolean {
  const score = a.filled - b.filled || a.rating - b.rating || a.bench - b.bench || a.overall - b.overall;
  if (score) return score > 0;
  for (let i = 0; i < a.picks.length; i++) {
    const p = a.picks[i], q = b.picks[i];
    if (p === q) continue;
    if (!p || !q) return !!p; // Equal short sides fill the earlier slot.
    const order = byOverall(p, q);
    if (order) return order < 0;
  }
  return false;
}

/**
 * Best joint cover, with the available selected starters already removed.
 * Keep one best plan per filled-slot mask as each player is considered once.
 * At most nine vacancies means 512 states and O(pool × slots × 2^slots)
 * transitions, not permutations of the squad. Each plan holds at most nine picks.
 */
function bestCover(pool: readonly Player[], slots: readonly number[], bench: ReadonlySet<string>): (Player | null)[] {
  const empty: CoverPlan = { filled: 0, rating: 0, bench: 0, overall: 0, picks: slots.map(() => null) };
  const plans: (CoverPlan | undefined)[] = Array(1 << slots.length);
  plans[0] = empty;
  for (const p of [...pool].sort(byOverall)) {
    const ratings = slots.map(slot => effectiveRating(p, LINEUP_SLOTS[slot]!));
    const onBench = Number(bench.has(p.id));
    const overall = overallRating(p);
    // Adding a slot raises the mask: descending order prevents using this player twice.
    for (let mask = plans.length - 1; mask >= 0; mask--) {
      const plan = plans[mask];
      if (!plan) continue;
      for (let i = 0; i < slots.length; i++) {
        if (mask & (1 << i)) continue;
        const nextMask = mask | (1 << i);
        const next: CoverPlan = {
          filled: plan.filled + 1, rating: plan.rating + ratings[i]!,
          bench: plan.bench + onBench, overall: plan.overall + overall, picks: [...plan.picks],
        };
        next.picks[i] = p;
        if (!plans[nextMask] || betterCover(next, plans[nextMask]!)) plans[nextMask] = next;
      }
    }
  }
  let best = empty;
  for (const plan of plans) if (plan && betterCover(plan, best)) best = plan;
  return best.picks;
}

/**
 * The side for today from the saved lineup and the squad as it stands. A
 * starter who is temporarily unavailable is replaced for this match only;
 * one who has left the club is replaced in the saved lineup too. Cover is
 * picked for the highest combined effective rating across the open slots,
 * with the coach's bench winning tied totals. Available picked starters stay put.
 * The bench is the coach's men who are fit and not now starting,
 * topped up from the rest by overall.
 */
export function resolveLineup(lineup: Lineup, squad: readonly Player[], away?: LineupAvailability): Resolved {
  const byId = new Map(squad.map((p) => [p.id, p] as const));
  const used = new Set<string>();
  const free = (p: Player): boolean => !used.has(p.id) && isSelectable(p, away);
  const starters: (Player | null)[] = [];
  const empties: { slot: number; why: FillReason; out: string | null }[] = [];
  const clean: (string | null)[] = LINEUP_SLOTS.map((_, i) => lineup.starters[i] ?? null);
  LINEUP_SLOTS.forEach((_, slot) => {
    const id = clean[slot];
    const p = id ? byId.get(id) : undefined;
    if (p && free(p)) {
      starters[slot] = p;
      used.add(p.id);
      return;
    }
    starters[slot] = null;
    if (p && !used.has(p.id)) {
      // His slot is kept for him while unavailable.
      const why = away?.has(p.id) ? 'away' : p.injuredWeeks > 0 ? 'injured' : 'suspended';
      empties.push({ slot, why, out: p.name });
      used.add(p.id);
      return;
    }
    // Nobody picked, or a man who has left the club (or is listed twice): the slot is open.
    clean[slot] = null;
    empties.push({ slot, why: id === null ? 'empty' : 'gone', out: null });
  });
  // The coach's bench: men still at the club, listed once, never also a starter.
  let cleanBench: string[] = [];
  for (const id of lineup.bench) if (byId.has(id) && !clean.includes(id) && !cleanBench.includes(id)) cleanBench.push(id);
  const benchPool = cleanBench.map((id) => byId.get(id)!).filter(free);
  // Solve only the vacancies, then report fills in slot order.
  if (empties.length) {
    const cover = bestCover([...byId.values()].filter(free), empties.map(e => e.slot), new Set(cleanBench));
    cover.forEach((p, i) => {
      if (!p) return;
      starters[empties[i]!.slot] = p;
      used.add(p.id);
    });
  }
  const fills: Fill[] = [];
  for (const e of empties) {
    const pick = starters[e.slot];
    if (!pick) continue;
    fills.push({ slot: e.slot, position: LINEUP_SLOTS[e.slot]!, player: pick, out: e.out, why: e.why });
    if (e.why === 'gone' || e.why === 'empty') {
      clean[e.slot] = pick.id;
      cleanBench = cleanBench.filter((id) => id !== pick.id);
    }
  }
  const bench: Player[] = benchPool.filter((p) => !used.has(p.id)).slice(0, BENCH.size);
  for (const p of bench) used.add(p.id);
  for (const p of squad.filter(free).sort(byOverall)) {
    if (bench.length >= BENCH.size) break;
    bench.push(p);
    used.add(p.id);
  }
  // A short bench is topped up in the saved lineup too. Unavailable bench men keep their place.
  for (const p of bench) {
    if (cleanBench.length >= BENCH.size) break;
    if (!cleanBench.includes(p.id)) cleanBench.push(p.id);
  }
  const rotation = isRotation(lineup.rotation) ? lineup.rotation : DEFAULT_ROTATION;
  const tactics = validTactics(lineup.tactics);
  // The kicker and captain (N11) stay picked while they are at the club; a man who has left goes back to the default.
  const kicker = lineup.kicker && byId.has(lineup.kicker) ? lineup.kicker : null;
  const captain = lineup.captain && byId.has(lineup.captain) ? lineup.captain : null;
  const same =
    clean.every((id, i) => id === (lineup.starters[i] ?? null)) && lineup.starters.length === LINEUP_SLOTS.length && cleanBench.length === lineup.bench.length && cleanBench.every((id, i) => id === lineup.bench[i]) && rotation === lineup.rotation && tactics === lineup.tactics &&
    kicker === lineup.kicker && captain === lineup.captain;
  return {
    starters, bench, rotation, tactics, kicker, captain, fills,
    // The set plays (#326) ride along untouched: which of them the club owns is the playbook's to say (validPlays).
    lineup: same ? lineup : { starters: clean, bench: cleanBench, rotation, tactics, kicker, captain, plays: lineup.plays ?? [] },
    changed: !same,
  };
}

/** The lineup's presets if they are real ones, else Balanced / Slide (N11). */
export function validTactics(t: Partial<TeamTactics> | undefined): TeamTactics {
  if (t && isAttackPreset(t.attack) && isDefencePreset(t.defence)) return t as TeamTactics;
  return { ...DEFAULT_TACTICS };
}

/** The coach picks an attack or a defence preset (N11); the other half of the plan stays. */
export function setTactics(lineup: Lineup, pick: Partial<TeamTactics>): Lineup {
  const next = validTactics({ ...lineup.tactics, ...pick });
  return next.attack === lineup.tactics?.attack && next.defence === lineup.tactics?.defence ? lineup : { ...lineup, tactics: next };
}

/** The coach makes a man the goal-kicker or the captain (N11); picking the one already chosen goes back to the default. */
export function setKicker(lineup: Lineup, id: string, away?: LineupAvailability): Lineup {
  if (lineup.kicker !== id && away?.has(id)) return lineup;
  return { ...lineup, kicker: lineup.kicker === id ? null : id };
}
export function setCaptain(lineup: Lineup, id: string, away?: LineupAvailability): Lineup {
  if (lineup.captain !== id && away?.has(id)) return lineup;
  return { ...lineup, captain: lineup.captain === id ? null : id };
}

/** One line for the news: who filled in where, and why. */
export function describeFills(fills: readonly Fill[], omitted?: string): string {
  const parts = fills.map((f) => {
    const at = f.position;
    if (f.why === 'injured' && f.out) return `${f.player.name} fills in at ${at} for the injured ${f.out}`;
    if (f.why === 'suspended' && f.out) return `${f.player.name} fills in at ${at} for ${f.out}, who is suspended`;
    if (f.why === 'away' && omitted && f.out === omitted) return `${f.player.name} covers ${at} while ${omitted} sits out`;
    if (f.why === 'away' && f.out) return `${f.player.name} fills in at ${at} for ${f.out}, who is away`;
    return `${f.player.name} comes in at ${at}`;
  });
  return `Lineup: ${parts.join('; ')}.`;
}

/** Mean effective rating of the nine picked (0 with nobody picked). */
export function lineupAverage(lineup: Lineup, squad: readonly Player[]): number {
  const byId = new Map(squad.map((p) => [p.id, p] as const));
  const picked = LINEUP_SLOTS.flatMap((pos, i) => {
    const p = lineup.starters[i] ? byId.get(lineup.starters[i]!) : undefined;
    return p ? [effectiveRating(p, pos)] : [];
  });
  return picked.length ? Math.round(picked.reduce((a, b) => a + b, 0) / picked.length) : 0;
}

// ── The screen's taps ────────────────────────────────────────────────────────

/** A place in the lineup: a starting slot or a bench seat (0..BENCH.size−1). */
export type Spot = { kind: 'starter'; slot: number } | { kind: 'bench'; index: number };

export function sameSpot(a: Spot | null, b: Spot | null): boolean {
  if (a === null || b === null) return false;
  if (a.kind === 'starter' && b.kind === 'starter') return a.slot === b.slot;
  if (a.kind === 'bench' && b.kind === 'bench') return a.index === b.index;
  return false;
}

/** Where a player is in the lineup, or null when he is not in the thirteen. */
export function spotOf(lineup: Lineup, id: string): Spot | null {
  const slot = lineup.starters.indexOf(id);
  if (slot >= 0) return { kind: 'starter', slot };
  const index = lineup.bench.indexOf(id);
  return index >= 0 ? { kind: 'bench', index } : null;
}

/** Who is at a spot (null for an empty slot or seat). */
export function occupant(lineup: Lineup, spot: Spot): string | null {
  return spot.kind === 'starter' ? (lineup.starters[spot.slot] ?? null) : (lineup.bench[spot.index] ?? null);
}

/** The bench as BENCH.size seats, empty ones null. */
function seatsOf(lineup: Lineup): (string | null)[] {
  const seats: (string | null)[] = lineup.bench.slice(0, BENCH.size);
  while (seats.length < BENCH.size) seats.push(null);
  return seats;
}

function fromSeats(lineup: Lineup, starters: (string | null)[], seats: readonly (string | null)[]): Lineup {
  return { ...lineup, starters, bench: seats.filter((s): s is string => s !== null).slice(0, BENCH.size) };
}

/** Swap whoever is at two spots (a tap on a second slot or seat); into an empty one is a move. */
export function swapSpots(lineup: Lineup, a: Spot, b: Spot, away?: LineupAvailability): Lineup {
  if (sameSpot(a, b)) return lineup;
  const pa = occupant(lineup, a);
  const pb = occupant(lineup, b);
  if (pa === null && pb === null) return lineup;
  const aAway = pa !== null && away?.has(pa);
  const bAway = pb !== null && away?.has(pb);
  // A deliberate cover choice removes the away preference instead of moving
  // an unavailable player into another seat. Either tap order means the same edit.
  if (aAway || bAway) {
    if (aAway && pb !== null && !bAway) return placeAt(lineup, a, pb, away);
    if (bAway && pa !== null && !aAway) return placeAt(lineup, b, pa, away);
    return lineup;
  }
  const starters = LINEUP_SLOTS.map((_, i) => lineup.starters[i] ?? null);
  const seats = seatsOf(lineup);
  const set = (s: Spot, id: string | null): void => {
    if (s.kind === 'starter') starters[s.slot] = id;
    else seats[s.index] = id;
  };
  set(a, pb);
  set(b, pa);
  return fromSeats(lineup, starters, seats);
}

/**
 * Put `id` at `spot` (a tap on a player with a spot picked). A man already in
 * the thirteen swaps places with whoever is there. A newcomer takes the spot
 * and the starter he displaces goes to the bench if a seat is free. An away
 * occupant is removed from the saved thirteen when deliberately replaced.
 */
export function placeAt(lineup: Lineup, spot: Spot, id: string, away?: LineupAvailability): Lineup {
  if (away?.has(id)) return lineup;
  const from = spotOf(lineup, id);
  const out = occupant(lineup, spot);
  const outAway = out !== null && away?.has(out);
  if (from && !outAway) return swapSpots(lineup, from, spot, away);
  const starters = LINEUP_SLOTS.map((_, i) => lineup.starters[i] ?? null);
  const seats = seatsOf(lineup);
  if (from?.kind === 'starter') starters[from.slot] = null;
  else if (from?.kind === 'bench') seats[from.index] = null;
  if (spot.kind === 'starter') starters[spot.slot] = id;
  else seats[spot.index] = id;
  if (out !== null && spot.kind === 'starter' && !outAway) {
    const free = seats.indexOf(null);
    if (free >= 0) seats[free] = out;
  }
  return fromSeats(lineup, starters, seats);
}

// ── A new signing (#416) ─────────────────────────────────────────────────────

/** Where a signing went: into the nine (and whom he put on the bench), onto the bench, or neither. */
export interface SigningPlacement {
  /** The lineup with him in it; the same object when nothing changed. */
  lineup: Lineup;
  where: 'nine' | 'bench' | 'out';
  /** The slot he took in the nine. */
  slot?: number;
  /** The starter he moved to the bench (or out of the thirteen when no seat was his to take). */
  displaced?: string;
}

/**
 * Seat `p` on the bench (#416): a free seat, else that of a man who has left
 * the club, else that of the weakest man on it by overall when `p` out-rates
 * him. The same object back when there is no seat for him.
 */
function seatOnBench(lineup: Lineup, byId: ReadonlyMap<string, Player>, p: Player): Lineup {
  if (lineup.bench.length < BENCH.size) return { ...lineup, bench: [...lineup.bench, p.id] };
  let seat = lineup.bench.findIndex((id) => !byId.has(id));
  if (seat < 0) {
    const seated = lineup.bench.map((id, index) => ({ index, man: byId.get(id)! }));
    const weakest = seated.sort((a, b) => byOverall(b.man, a.man) || b.index - a.index)[0];
    if (weakest && byOverall(p, weakest.man) < 0) seat = weakest.index;
  }
  return seat < 0 ? lineup : { ...lineup, bench: lineup.bench.map((id, i) => (i === seat ? p.id : id)) };
}

/**
 * Where a man the coach has just signed goes (#416). He takes the slot he is
 * best suited to (his own position; a lock's nearest) when he out-rates the man
 * picked there by effective rating, the weakest such starter first, and that
 * man goes to the bench (seatOnBench). An open slot, or one whose man has left
 * the club, is his outright. Otherwise he takes a bench seat the same way, or
 * stays outside the thirteen. The coach's kicker and captain stay picked, as
 * after Auto pick: one moved to the bench hands over to the default while he is
 * off (sheets.ts kickerAndCaptain). Only for your club, only at a signing: Auto
 * pick, resolveLineup and the rivals never call it, so the sim's own path and
 * the pinned matches don't see it. `squad` is the squad with him in it.
 */
export function placeSigning(lineup: Lineup, squad: readonly Player[], signed: Player, away?: LineupAvailability): SigningPlacement {
  if (!isSelectable(signed, away) || spotOf(lineup, signed.id)) return { lineup, where: 'out' };
  const byId = new Map(squad.map((p) => [p.id, p] as const));
  const best = Math.max(...LINEUP_SLOTS.map((pos) => playerFit(signed, pos)));
  let take: { slot: number; margin: number; out: Player | undefined } | undefined;
  LINEUP_SLOTS.forEach((pos, slot) => {
    if (playerFit(signed, pos) !== best) return;
    const id = lineup.starters[slot] ?? null;
    const out = id ? byId.get(id) : undefined;
    const margin = effectiveRating(signed, pos) - (out ? effectiveRating(out, pos) : 0);
    if (margin > 0 && (!take || margin > take.margin)) take = { slot, margin, out };
  });
  if (take) {
    const { slot, out } = take;
    // placeAt seats the man he replaces only when a seat is free; seatOnBench also tries the weakest seat.
    let next = placeAt(lineup, { kind: 'starter', slot }, signed.id, away);
    if (out && !away?.has(out.id) && !next.bench.includes(out.id)) next = seatOnBench(next, byId, out);
    return { lineup: next, where: 'nine', slot, ...(out ? { displaced: out.id } : {}) };
  }
  const next = seatOnBench(lineup, byId, signed);
  return next === lineup ? { lineup, where: 'out' } : { lineup: next, where: 'bench' };
}

/** The signing toast's second half (#416): "goes straight into the nine at second-row", "starts on the bench". */
export function signingNote(placed: Pick<SigningPlacement, 'where' | 'slot'>): string {
  if (placed.where === 'nine' && placed.slot !== undefined) return `goes straight into the nine at ${LINEUP_SLOTS[placed.slot]}`;
  if (placed.where === 'bench') return 'starts on the bench';
  return 'is outside the thirteen for now: pick him in Lineup';
}

/** Keep a coach edit once, immediately; unchanged pure results do not save. No toast or Undo. */
export function commitLineup(next: Lineup, source: 'coach' | 'repair' = 'coach'): boolean {
  const state = getState();
  const previous = state.lineup;
  if (next === previous || awaitingCampReplay(state)) return false;
  for (const id of lineupAbsences(state)) {
    if ((next.kicker === id && previous.kicker !== id) || (next.captain === id && previous.captain !== id)
      || next.starters.some((p,slot) => p === id && previous.starters[slot] !== id)
      || (next.bench.includes(id) && !previous.bench.includes(id))) return false;
  }
  setState({ lineup: next });
  save(getState());
  if (source === 'coach' && next.starters.some((id, slot) => id !== previous.starters[slot])) {
    bus.emit('lineup:starters-edited', undefined);
  }
  return true;
}

/** Change bench rotation while keeping the rest of the coach's plan. */
export function setRotation(lineup: Lineup, rotation: Rotation): Lineup {
  return { ...lineup, rotation };
}

/** How many of the thirteen spots (the nine slots, the four seats) hold a different man in `b` than in `a`. */
export function lineupChanges(a: Lineup, b: Lineup): number {
  let n = 0;
  for (let i = 0; i < LINEUP_SLOTS.length; i++) if ((a.starters[i] ?? null) !== (b.starters[i] ?? null)) n++;
  for (let i = 0; i < BENCH.size; i++) if ((a.bench[i] ?? null) !== (b.bench[i] ?? null)) n++;
  return n;
}

/** Auto pick changes the thirteen while retaining the coach's roles and plays. */
export function autoPickKeepingPlan(squad: readonly Player[], lineup: Lineup, away?: LineupAvailability): Lineup {
  return { ...autoPick(squad, lineup.rotation, validTactics(lineup.tactics), away),
    kicker: lineup.kicker ?? null, captain: lineup.captain ?? null, plays: lineup.plays ?? [] };
}
