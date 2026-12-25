// src/systems/lineup.ts — the coach's team selection: five starters by position, a bench of
// five, and how much the bench plays. A man out of position plays below his rating: his own
// position keeps all of it, the next one along ×0.92, anything else (a centre at point guard)
// ×0.8. The saved lineup is the coach's intent; `resolveLineup` turns it into the side that
// actually runs out on the day, filling a place whose man is unavailable or has left the club.
// Calculations are pure and dice-free; commitLineup owns the coach edits' store write and save.
import { getState, setState, type Fixture, type GameState, type Lineup, type Player, type PlayerStats, type Position } from '../core/state';
import { bus } from '../core/events';
import { save } from '../core/save';
import { overallRating, POSITIONS, positionWord } from '../data/player';
import { lineupAbsences } from './playerAvailability';
import { awaitingCampReplay } from './parkedLeagueFixture';
import { BENCH, DEFAULT_ROTATION, DEFAULT_TACTICS, isDefence, isOffence, isPlayBook, isRotation, chosen, MOST_PLAYS, STARTER_PLAYS, type MatchUps, type PlayId, type Rotation, type TeamTactics } from '../match/club/plans';
import { validMinutes } from '../match/club/minutes';

/** The five places in order. A match sheet uses the same order. */
export const LINEUP_SLOTS: readonly Position[] = POSITIONS;

export { POSITION_SHORT } from '../data/player';

/** Positional fit (#69, tuning reference §21): the share of his rating a man keeps in a slot. */
export const FIT = {
  same: 1,
  related: 0.92,
  unrelated: 0.8,
};

/** Positions near enough that a man moves between them at the small cost: the neighbours. */
const RELATED: readonly (readonly [Position, Position])[] = [['PG', 'SG'], ['SG', 'SF'], ['SF', 'PF'], ['PF', 'C']];

/** How much of his rating a `natural` player keeps playing `slot`. */
export function positionFit(natural: Position, slot: Position): number {
  if (natural === slot) return FIT.same;
  return RELATED.some(([a, b]) => (a === natural && b === slot) || (a === slot && b === natural)) ? FIT.related : FIT.unrelated;
}

type PlayerRole = Pick<Player, 'position' | 'learnedCentre'>;

/** Learning centre removes only that slot's penalty. The player's natural role
 * still determines his displayed stats, potential and every other fit. */
export function playerFit(p: PlayerRole, slot: Position): number {
  return slot === 'C' && p.learnedCentre ? FIT.same : positionFit(p.position, slot);
}

/** His rating as he plays `slot`: overall × fit, never below 1. */
export function effectiveRating(p: PlayerRole & Pick<Player, 'stats'>, slot: Position): number {
  return Math.max(1, Math.round(overallRating(p) * playerFit(p, slot)));
}

export function learningCentre(s: Pick<GameState,'miniMissions'>) {
  const t = s.miniMissions?.active?.terms;
  return t?.kind === 'rivalUnsettled' ? t.people[0].id : undefined;
}

/** His stats as he plays `slot`, each scaled by his fit there, so the sim sees the lesser player he is out of position. */
export function statsAt(p: PlayerRole & Pick<Player, 'stats'> & {id?:string}, slot: Position, traineeId?: string): PlayerStats {
  const f = playerFit(p, slot);
  if (f === 1) return { ...p.stats };
  // Preserve 92% for the trainee. Independently rounding four bars can
  // turn his 38 into a 39. Keep ordinary and parked games unchanged (#1360).
  const relatedCentre = slot === 'C' && f === FIT.related && traineeId && p.id === traineeId;
  const scale = (n: number): number => Math.max(1, relatedCentre ? n * f : Math.round(n * f));
  return { speed: scale(p.stats.speed), strength: scale(p.stats.strength), stamina: scale(p.stats.stamina), handling: scale(p.stats.handling), shooting: scale(p.stats.shooting), hoopsIQ: scale(p.stats.hoopsIQ) };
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
 * are taken best effective rating first until the five are filled, so a
 * natural point guard gets his slot before a centre is moved there. The bench is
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
  return { starters, bench, rotation, tactics: { ...tactics }, captain: null };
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
  /** The set plays in his book. */
  plays?: readonly PlayId[];
  /** The captain he picked (a player id); the sheet takes the default when null or not starting. */
  captain?: string | null;
  /** The starters' minutes when he has set them, and who covers each position (`Lineup`). */
  minutes?: number[];
  backups?: (string | null)[];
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
 * At most five vacancies means 32 states and O(pool × slots × 2^slots)
 * transitions, not permutations of the squad. Each plan holds at most five picks.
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
  // The captain stays picked while he is at the club.
  const captain = lineup.captain && byId.has(lineup.captain) ? lineup.captain : null;
  const same =
    clean.every((id, i) => id === (lineup.starters[i] ?? null)) && lineup.starters.length === LINEUP_SLOTS.length && cleanBench.length === lineup.bench.length && cleanBench.every((id, i) => id === lineup.bench[i]) && rotation === lineup.rotation && tactics === lineup.tactics &&
    captain === lineup.captain;
  return {
    starters, bench, rotation, tactics, plays: playBook(lineup), captain, fills,
    ...(validMinutes(lineup.minutes) ? { minutes: lineup.minutes } : {}),
    ...(lineup.backups ? { backups: lineup.backups } : {}),
    lineup: same ? lineup : { ...lineup, starters: clean, bench: cleanBench, rotation, tactics, captain },
    changed: !same,
  };
}

/** The lineup's presets if they are real ones, else Balanced and Man. */
export function validTactics(t: Partial<TeamTactics> | undefined): TeamTactics {
  if (t && isOffence(t.offence) && isDefence(t.defence)) return t as TeamTactics;
  return { ...DEFAULT_TACTICS };
}

/** The coach picks an offence or a defence (N11); the other half of the plan stays. */
export function setTactics(lineup: Lineup, pick: Partial<TeamTactics>): Lineup {
  const next = validTactics({ ...lineup.tactics, ...pick });
  return next.offence === lineup.tactics?.offence && next.defence === lineup.tactics?.defence ? lineup : { ...lineup, tactics: next };
}

/** The set plays he takes into a match: his own book, or the one a club starts with. */
export const playBook = (lineup: Pick<Lineup, 'plays'>): readonly PlayId[] => (isPlayBook(lineup.plays) ? lineup.plays : STARTER_PLAYS);

/** Put a play in the book, or take it out. A full book stays as it is. */
export function togglePlay(lineup: Lineup, id: PlayId): Lineup {
  const book = playBook(lineup);
  if (book.includes(id)) return { ...lineup, plays: book.filter((p) => p !== id) };
  return book.length >= MOST_PLAYS ? lineup : { ...lineup, plays: [...book, id] };
}

/** One fixture, told apart from every other of the career: the return match with the same club is another. */
export const matchKey = (season: number, f: Pick<Fixture, 'id' | 'round' | 'homeId' | 'awayId'>): string => `${season}:${f.id ?? f.round}:${f.homeId}:${f.awayId}`;

/** Who he has guarding whom in `match`; undefined when every man has his own. */
export function matchUpsFor(lineup: Lineup, match: string): MatchUps | undefined {
  const kept = chosen(lineup.matchUps);
  if (!kept || lineup.matchUps!.match !== match) return undefined;
  return { guards: kept.guards, ...(kept.double === undefined ? {} : { double: kept.double }) };
}

/** The coach says who guards whom in `match`, in place of what he had said for any other. */
export function setMatchUps(lineup: Lineup, match: string, matchUps: MatchUps): Lineup {
  const { matchUps: was, ...rest } = lineup;
  const next = chosen(matchUps);
  if (!next) return was ? rest : lineup;
  return { ...rest, matchUps: { ...next, match } };
}

/** The coach names his captain; picking the one already chosen goes back to the default. */
export function setCaptain(lineup: Lineup, id: string, away?: LineupAvailability): Lineup {
  if (lineup.captain !== id && away?.has(id)) return lineup;
  return { ...lineup, captain: lineup.captain === id ? null : id };
}

/** One line for the news: who filled in where, and why. */
export function describeFills(fills: readonly Fill[], omitted?: string): string {
  const parts = fills.map((f) => {
    const at = positionWord(f.position);
    if (f.why === 'injured' && f.out) return `${f.player.name} fills in at ${at} for the injured ${f.out}`;
    if (f.why === 'suspended' && f.out) return `${f.player.name} fills in at ${at} for ${f.out}, who is suspended`;
    if (f.why === 'away' && omitted && f.out === omitted) return `${f.player.name} covers ${at} while ${omitted} sits out`;
    if (f.why === 'away' && f.out) return `${f.player.name} fills in at ${at} for ${f.out}, who is away`;
    return `${f.player.name} comes in at ${at}`;
  });
  return `Lineup: ${parts.join('; ')}.`;
}

/** Mean effective rating of the five picked (0 with nobody picked). */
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

/** Where a player is in the lineup, or null when he is not in the ten. */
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
 * the ten swaps places with whoever is there. A newcomer takes the spot
 * and the starter he displaces goes to the bench if a seat is free. An away
 * occupant is removed from the saved ten when deliberately replaced.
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

/** Where a signing went: into the five (and whom he put on the bench), onto the bench, or neither. */
export interface SigningPlacement {
  /** The lineup with him in it; the same object when nothing changed. */
  lineup: Lineup;
  where: 'five' | 'bench' | 'out';
  /** The slot he took in the five. */
  slot?: number;
  /** The starter he moved to the bench (or out of the ten when no seat was his to take). */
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
 * best suited to when he out-rates the man
 * picked there by effective rating, the weakest such starter first, and that
 * man goes to the bench (seatOnBench). An open slot, or one whose man has left
 * the club, is his outright. Otherwise he takes a bench seat the same way, or
 * stays outside the ten. The coach's captain stays picked. Only for your club, only at a signing: Auto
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
    return { lineup: next, where: 'five', slot, ...(out ? { displaced: out.id } : {}) };
  }
  const next = seatOnBench(lineup, byId, signed);
  return next === lineup ? { lineup, where: 'out' } : { lineup: next, where: 'bench' };
}

/** The signing toast's second half (#416): "goes straight into the five at power forward", "starts on the bench". */
export function signingNote(placed: Pick<SigningPlacement, 'where' | 'slot'>): string {
  if (placed.where === 'five' && placed.slot !== undefined) return `goes straight into the five at ${positionWord(LINEUP_SLOTS[placed.slot]!)}`;
  if (placed.where === 'bench') return 'starts on the bench';
  return 'is outside the ten for now: pick him in Lineup';
}

/** Keep a coach edit once, immediately; unchanged pure results do not save. No toast or Undo. */
export function commitLineup(next: Lineup, source: 'coach' | 'repair' = 'coach'): boolean {
  const state = getState();
  const previous = state.lineup;
  if (next === previous || awaitingCampReplay(state)) return false;
  for (const id of lineupAbsences(state)) {
    if ((next.captain === id && previous.captain !== id)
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

/** Change bench rotation while keeping the rest of the coach's plan. A preset replaces minutes he set himself. */
export function setRotation(lineup: Lineup, rotation: Rotation): Lineup {
  const { minutes: _, ...rest } = lineup;
  return { ...rest, rotation };
}

// ── Who covers whom (docs/specs/basketball-players.md §1) ────────────────────

/** The bench by the position each man covers: the coach's own pairs first, then best fit, then bench order. */
export function coverSeats<T extends { id?: string; position: Position }>(bench: readonly T[], backups?: readonly (string | null)[]): (T | undefined)[] {
  const seats: (T | undefined)[] = LINEUP_SLOTS.map(() => undefined);
  const used = new Set<T>();
  LINEUP_SLOTS.forEach((_, seat) => {
    const id = backups?.[seat];
    const man = id ? bench.find((b) => b.id === id && !used.has(b)) : undefined;
    if (man) { seats[seat] = man; used.add(man); }
  });
  const pairs = bench.flatMap((man, i) => LINEUP_SLOTS.map((pos, seat) => ({ man, i, seat, fit: positionFit(man.position, pos) })));
  pairs.sort((a, b) => b.fit - a.fit || a.i - b.i || a.seat - b.seat);
  for (const { man, seat } of pairs) {
    if (seats[seat] || used.has(man)) continue;
    seats[seat] = man;
    used.add(man);
  }
  return seats;
}

/** A place on the rotation board: a position's starter or his backup. */
export interface BoardPlace {
  role: 'starter' | 'backup';
  slot: number;
}

/**
 * Swap two men on the rotation board. The minutes stay with the places. The other pairs are kept
 * as they stand today, so moving one backup never reshuffles the rest. With a starter out, a swap
 * can still change who fills in for him: resolveLineup picks the best cover again. The same object when either
 * man is only filling in today: his place belongs to someone else.
 */
export function swapOnBoard(lineup: Lineup, today: Pick<Resolved, 'starters' | 'bench'>, a: BoardPlace, b: BoardPlace, away?: LineupAvailability): Lineup {
  const seats = coverSeats(today.bench, lineup.backups);
  const at = (p: BoardPlace): string | undefined => (p.role === 'starter' ? today.starters[p.slot] : seats[p.slot])?.id;
  const ia = at(a), ib = at(b);
  if (!ia || !ib || ia === ib) return lineup;
  const sa = spotOf(lineup, ia), sb = spotOf(lineup, ib);
  const own = (p: BoardPlace, s: Spot | null): boolean => (p.role === 'starter' ? s?.kind === 'starter' && s.slot === p.slot : s?.kind === 'bench');
  if (!own(a, sa) || !own(b, sb)) return lineup;
  // A backup who is out today keeps the position he was given.
  const backups = seats.map((m, slot) => {
    const kept = lineup.backups?.[slot];
    return kept && lineup.bench.includes(kept) && !today.bench.some((p) => p.id === kept) ? kept : m?.id ?? null;
  });
  if (a.role === 'backup') backups[a.slot] = ib;
  if (b.role === 'backup') backups[b.slot] = ia;
  const next = a.role === 'backup' && b.role === 'backup' ? lineup : swapSpots(lineup, sa!, sb!, away);
  if (next === lineup && a.role !== b.role) return lineup;
  return a.role === 'starter' && b.role === 'starter' ? next : { ...next, backups };
}

/** How many of the ten spots (the five places, the five seats) hold a different man in `b` than in `a`. */
export function lineupChanges(a: Lineup, b: Lineup): number {
  let n = 0;
  for (let i = 0; i < LINEUP_SLOTS.length; i++) if ((a.starters[i] ?? null) !== (b.starters[i] ?? null)) n++;
  for (let i = 0; i < BENCH.size; i++) if ((a.bench[i] ?? null) !== (b.bench[i] ?? null)) n++;
  return n;
}

/** Auto pick changes the ten while retaining the coach's plan. */
export function autoPickKeepingPlan(squad: readonly Player[], lineup: Lineup, away?: LineupAvailability): Lineup {
  return {
    ...autoPick(squad, lineup.rotation, validTactics(lineup.tactics), away), captain: lineup.captain ?? null,
    ...(lineup.minutes ? { minutes: lineup.minutes } : {}), ...(lineup.backups ? { backups: lineup.backups } : {}),
    ...(lineup.plays ? { plays: lineup.plays } : {}),
    ...(lineup.matchUps ? { matchUps: lineup.matchUps } : {}),
  };
}
