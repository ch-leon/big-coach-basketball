// src/match/hoops/phases/foul.ts — a foul (spec §2, §5.8). Every one comes out of a contest:
// a shot, a drive, a reach, a rebound, or a charge. It goes on the man and, when it is on
// the defence, on his side's count for the half. A foul away from a shot gives the ball
// back from the side with at least 7 s on the shot clock, or two free throws once the side
// is in the penalty.
import { called } from '../calls';
import { otherSide, type Side } from '../court';
import { dist } from '../../core/vec';
import { foulsLate } from '../endgame';
import { HOOPS } from '../knobs';
import { emit, markOf, offenceOf, onLast, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import type { FoulKind } from '../snapshot';
import { startFreeThrows } from './freeThrows';
import { keepsIt } from './possession';

const ORDINAL = ['', '1st', '2nd', '3rd'];
const nth = (n: number): string => ORDINAL[n] ?? `${n}th`;
const FOUL_WORDS: Readonly<Record<FoulKind, string>> = { shooting: 'fouls the shooter,', drive: 'blocks off', reach: 'reaches on', rebound: 'goes over the back of', charge: 'charges into', late: 'stops the clock on', post: 'pushes' };

/** Will `side`'s next defensive foul give the other side free throws? */
export const inPenalty = (st: HoopsState, side: Side): boolean => st.teamFouls[side] + 1 >= HOOPS.foul.bonusAt;

/** Put a foul on `by`, against `on`, that gives `shots` free throws, and say so. */
export function callFoul(st: HoopsState, by: HoopsPlayer, on: HoopsPlayer, kind: FoulKind, shots: number): void {
  const { man } = by;
  man.fouls++;
  // An offensive foul is his own, not one of his side's count (§5.8: it never gives free throws).
  if (kind !== 'charge') st.teamFouls[by.side]++;
  emit(st, 'foul', by.side, `Foul: ${tag(by)} ${FOUL_WORDS[kind]} ${tag(on)} (his ${nth(man.fouls)})`, {
    player: by.id,
    to: on.id,
    detail: kind,
    shots,
    personal: man.fouls,
    team: st.teamFouls[by.side],
  });
  // A charge is a turnover too, and says this after it (turnover.ts).
  if (kind !== 'charge') callOut(st, by);
}

/** Say so if that foul was `by`'s last. It is the last word over him on the tick: the scene keeps the newest. */
export function callOut(st: HoopsState, by: HoopsPlayer): void {
  if (by.man.fouls === Math.round(HOOPS.foul.out)) emit(st, 'foul-out', by.side, `${tag(by)} has fouled out`, { player: by.id });
}

/** A foul by a defender on `on`, who has the ball and is not shooting. */
export function floorFoul(st: HoopsState, by: HoopsPlayer, on: HoopsPlayer, kind: 'drive' | 'reach' | 'rebound' | 'late' | 'post'): void {
  const shots = inPenalty(st, by.side) ? Math.max(1, Math.round(HOOPS.foul.bonusShots)) : 0;
  callFoul(st, by, on, kind, shots);
  if (shots) startFreeThrows(st, on, shots);
  else keepsIt(st, on.body.pos);
}

/** Behind with the time going, the man on the ball fouls whoever has it (§5.10). True when he has. */
export function stopsClock(st: HoopsState, h: HoopsPlayer): boolean {
  const e = HOOPS.endgame;
  if (!foulsLate(st) || st.tick - Math.max(st.caught?.at ?? 0, st.phase.start) < ticks(e.foulAfter)) return false;
  // Told to foul, they go for the worst shooter from the line once a foul sends him there; otherwise it is whoever has it.
  const told = called(st, otherSide(st.offence), 'foul') && inPenalty(st, otherSide(st.offence));
  const on = told ? offenceOf(st).reduce((a, b) => (b.sheet.stats.shooting < a.sheet.stats.shooting ? b : a)) : h;
  const d = markOf(st, on);
  // A man on his last foul leaves it: it would cost them a player as well.
  if (onLast(d) || dist(d.body.pos, on.body.pos) > e.foulM) return false;
  floorFoul(st, d, on, 'late');
  return true;
}
