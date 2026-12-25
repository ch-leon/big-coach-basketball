import { careerActionClock } from '../core/season';
import { discoveredFreeAgents } from '../systems/playerCareer';
// UI-only recruitment advice (docs/specs/recruit-redesign.md): who would make the side
// better, and who the club can sign now. No pool changes, state writes or dice.
import type { GameState, Player, Position } from '../core/state';
import { SQUAD_CAP } from '../config';
import { importRoom } from '../data/imports';
import { overallRating, playerStars, positionLabel } from '../data/player';
import { signingFee } from '../systems/freeagency';
import { capRoomFor, leastSalaryDemand } from '../systems/cap';
import { potentialStars } from '../systems/potential';
import { LINEUP_SLOTS, POSITION_SHORT, playerFit, effectiveRating, resolveLineup, placeSigning } from '../systems/lineup';
import { lineupAbsences } from '../systems/playerAvailability';
import { ordinal } from '../utils/ordinal';

/** Cash for the fee and room under this season's cap in some role, with a squad place free, and an import spot if he needs one. */
export function recruitAffordable(state: GameState, p: Player): boolean {
  return state.squad.length < SQUAD_CAP && importRoom(state.squad, p)
    && signingFee(state, p) <= state.money
    && capRoomFor(state.squad, state.capAccount, careerActionClock(state).season, leastSalaryDemand(p));
}

/**
 * What a young man's line says he grows to (SuperCOOKED 34): "Grows to ★★★★½" when his
 * ceilings are at least a star above where he is now and he is 23 or under; else null. Pure.
 */
export function growsToText(p: Player): string | null {
  if (p.age > 23 || !p.ceilings) return null;
  const to = potentialStars(p);
  if (to < playerStars(p) + 1) return null;
  return `Grows to ${'★'.repeat(Math.floor(to))}${Number.isInteger(to) ? '' : '½'}`;
}

/** Today's starting side, worked out once for a whole list of fit lines. */
export interface FitContext {
  squad: readonly Player[];
  starters: readonly (Player | null)[];
  away: ReadonlySet<string>;
}

export function recruitFitContext(state: GameState): FitContext {
  const away = lineupAbsences(state);
  return { squad: state.squad, starters: resolveLineup(state.lineup, state.squad, away).starters, away };
}

/**
 * A free agent's place in your side (the card's fit line):
 * - `starts`: he beats today's starter at his best-fit slot (green).
 * - `grows`: 23 or under with a star to grow, and would not start (gold).
 * - `depth`: would not start, and ranks ahead of someone at his position (plain).
 * - `bench`: unavailable today or ranks last at his position (muted).
 */
export interface RecruitFit {
  kind: 'starts' | 'grows' | 'depth' | 'bench';
  /** "Starts: +7 on Brady at C", "Grows to ★★★★ · depth now", "Depth: 4th centre", "Wouldn't start: 3rd small forward". */
  text: string;
  /** Rating difference at the relevant slot. Only a 'starts' fit promises an immediate start. */
  gain: number;
  /** Original best-fit gain, kept for Coach's Pick ordering when the projected slot changes. */
  rankingGain: number;
  slot: Position;
  /** The starter he would beat there (null for an empty slot). */
  over: Player | null;
  /** His effective rating at the slot, and the starter's (0 for an empty slot). */
  his: number;
  theirs: number;
}

const surname = (p: Player): string => p.name.split(' ').pop() ?? p.name;
/** "centre", "point guard": a position as a sentence says it. */
export const positionWord = (pos: Position): string => positionLabel(pos).toLowerCase();

/**
 * The fit line (docs/specs/recruit-redesign.md §3), from the same gain the Coach's pick
 * has always used: his rating at his best-fit starting slot (`playerFit`, `effectiveRating`)
 * against today's starter there (`resolveLineup`). A tie is no gain.
 * His rank at his position counts the squad as it is: a squad man rated the same stays ahead. Pure.
 */
export function recruitFit(state: GameState, p: Player, ctx: FitContext = recruitFitContext(state)): RecruitFit {
  const best = Math.max(...LINEUP_SLOTS.map((pos) => playerFit(p, pos)));
  type At = { gain: number; slot: Position; over: Player | null; his: number; theirs: number };
  const atSlot = (i: number): At => {
    const pos = LINEUP_SLOTS[i]!;
    const over = ctx.starters[i] ?? null;
    const his = effectiveRating(p, pos);
    const theirs = over ? effectiveRating(over, pos) : 0;
    return { gain: his - theirs, slot: pos, over, his, theirs };
  };
  let at: At | undefined;
  for (const [i, pos] of LINEUP_SLOTS.entries()) {
    if (playerFit(p, pos) !== best) continue;
    const candidate = atSlot(i);
    if (!at || candidate.gain > at.gain) at = candidate;
  }
  if (!at) throw new Error('no lineup slot'); // a best fit always matches a slot
  const rankingGain = at.gain;
  const absence = p.injuredWeeks > 0 ? 'Injured' : (p.suspendedWeeks ?? 0) > 0 ? 'Suspended' : ctx.away.has(p.id) ? 'Away' : null;
  if (absence) return { kind: 'bench', text: `${absence} · unavailable now`, ...at, rankingGain };
  // Signing changes the saved lineup. Today's temporary replacement can be
  // in a different slot, so name the player at the projected slot only.
  const placement = at.gain > 0 ? placeSigning(state.lineup, [...ctx.squad, p], p, ctx.away) : undefined;
  if (placement?.where === 'five' && placement.slot !== undefined) at = atSlot(placement.slot);
  if (at.gain > 0 && placement?.where === 'five') {
    const text = at.over ? `Starts: +${at.gain} on ${surname(at.over)} at ${POSITION_SHORT[at.slot]}` : `Starts: fills ${POSITION_SHORT[at.slot]}`;
    return { kind: 'starts', text, ...at, rankingGain };
  }
  const grows = growsToText(p);
  if (grows) return { kind: 'grows', text: `${grows} · depth now`, ...at, rankingGain };
  const ovr = overallRating(p);
  const mates = ctx.squad.filter((m) => m.position === p.position);
  const rank = 1 + mates.filter((m) => overallRating(m) >= ovr).length;
  const place = `${ordinal(rank)} ${positionWord(p.position)}`;
  return mates.length === 0 || rank <= mates.length
    ? { kind: 'depth', text: `Depth: ${place}`, ...at, rankingGain }
    : { kind: 'bench', text: `Wouldn't start: ${place}`, ...at, rankingGain };
}

/** The sign bar's second line: "Starts ahead of Brady: 62 vs 55 at centre", or the fit line. */
export function fitBarText(fit: RecruitFit): string {
  if (fit.kind !== 'starts') return fit.text;
  return fit.over
    ? `Starts ahead of ${surname(fit.over)}: ${fit.his} vs ${fit.theirs} at ${positionWord(fit.slot)}`
    : `Starts at ${positionWord(fit.slot)}: nobody there now`;
}

/** Which players the Recruit screen lists (§2). */
export type RecruitView = 'upgrades' | 'canSign' | 'all';

export interface RecruitPools {
  /** Signable now and would start ahead of someone: biggest gain first. */
  upgrades: Player[];
  /** Everyone the club can sign now: biggest gain first. */
  canSign: Player[];
  /** The whole discovered pool, best first. */
  all: Player[];
  fits: ReadonlyMap<string, RecruitFit>;
  /** The Coach's pick: the biggest affordable gain (then the cheaper fee, then the id). Null when nobody would start. */
  pickId: string | null;
}

const cmpId = (a: Player, b: Player): number => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** The three lists and their fit lines. Deterministic; never writes the state. */
export function recruitPools(state: GameState): RecruitPools {
  const ctx = recruitFitContext(state);
  const all = discoveredFreeAgents(state).sort((a, b) => overallRating(b) - overallRating(a) || cmpId(a, b));
  const fits = new Map(all.map((p) => [p.id, recruitFit(state, p, ctx)] as const));
  const gain = (p: Player): number => fits.get(p.id)!.rankingGain;
  const fee = new Map(all.map((p) => [p.id, signingFee(state, p)] as const));
  const canSign = all.filter((p) => recruitAffordable(state, p))
    .sort((a, b) => gain(b) - gain(a) || fee.get(a.id)! - fee.get(b.id)! || cmpId(a, b));
  const upgrades = canSign.filter((p) => fits.get(p.id)!.kind === 'starts');
  return { upgrades, canSign, all, fits, pickId: upgrades[0]?.id ?? null };
}
