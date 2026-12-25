// src/match/hoops/matchups.ts — who guards whom (spec §6.2). Left alone, each man guards the man in his
// own position. A coach may say otherwise before the match, at a break or in a timeout, and may keep a
// second man on one of theirs. It goes by position, so it holds when a substitute comes on. The rival's
// coach answers a man who is hurting him by putting his best stopper on him. Nothing here rolls.
import { otherSide, type Side } from './court';
import { HOOPS } from './knobs';
import { interiorDefence, overall, perimeterDefence, type HoopsPlayerSheet } from './sheets';
import { emit, inSlot, markOf, onLast, ownMark, sideOf, tag, type HoopsPlayer, type HoopsState } from './state';

/** `guards[i]` is the place of ours that takes their place `i`; `double` is the place of theirs who gets a second man whenever he has the ball. */
export interface MatchUps {
  guards: readonly number[];
  double?: number;
}

/** Everyone on his own man. */
export const OWN_MEN: readonly number[] = [0, 1, 2, 3, 4];
const isPlace = (n: unknown): n is number => typeof n === 'number' && OWN_MEN.includes(n);

/** Every one of their five has one man of ours, and nobody has two. */
export function validMatchUps(m: unknown): m is MatchUps {
  if (typeof m !== 'object' || m === null) return false;
  const { guards, double } = m as Partial<MatchUps>;
  return Array.isArray(guards) && guards.length === OWN_MEN.length && guards.every(isPlace) && new Set(guards).size === guards.length && (double === undefined || isPlace(double));
}
/** The matchups worth keeping: undefined when they are what the match does anyway. */
export const chosen = (m: MatchUps | undefined): MatchUps | undefined =>
  m && validMatchUps(m) && (m.double !== undefined || m.guards.some((g, i) => g !== i)) ? m : undefined;

/** `guards` with our place `by` on their place `on`; whoever had him takes the man `by` leaves. */
export function putOn(guards: readonly number[], by: number, on: number): number[] {
  const left = guards.indexOf(by);
  return guards.map((g, i) => (i === on ? by : i === left ? guards[on]! : g));
}

/** As text, for a Flag or an address: `g20134`, or `g01234x0` with their point guard doubled. */
export const matchUpsText = (m: MatchUps): string => `g${m.guards.join('')}${m.double === undefined ? '' : `x${m.double}`}`;
export function parseMatchUps(text: string): MatchUps | undefined {
  const at = /^g([0-4]{5})(?:x([0-4]))?$/.exec(text);
  const m = at ? { guards: [...at[1]!].map(Number), ...(at[2] ? { double: Number(at[2]) } : {}) } : undefined;
  return validMatchUps(m) ? m : undefined;
}

/** What `d` has against a man who plays in place `on`: Perimeter defence for the guards and the small forward, Interior for the big men. */
export const guarding = (d: HoopsPlayerSheet, on: number): number => (on >= HOOPS.screen.bigs ? interiorDefence(d.stats) : perimeterDefence(d.stats));
/** How well `d` stops him: that, and his height. */
export const stops = (d: HoopsPlayerSheet, on: number): number => guarding(d, on) + (d.heightCm / 5) * HOOPS.height.pointsPer5cm;

/**
 * Points of make % off a contested shot by `p` because their coach moved a better stopper on to him than the man he would have had,
 * and on to it for a worse one. It is the more the further `p` stands out from his own five: a stopper takes away what makes a star
 * one, and there is little to take from an ordinary man. Nothing when every man has his own.
 */
export function bite(st: HoopsState, p: HoopsPlayer): number {
  const side = otherSide(p.side);
  if (p.side !== st.offence || !st.matchUps[side]) return 0;
  const k = HOOPS.matchup;
  const five = sideOf(st, p.side);
  const star = Math.max(0, overall(p.sheet) - five.reduce((a, q) => a + overall(q.sheet), 0) / five.length);
  const better = guarding(markOf(st, p).sheet, p.slot) - guarding(ownMark(st, p).sheet, p.slot);
  return Math.max(-k.most, Math.min(k.most, k.bite * star * better));
}

/** A break or a timeout, for a coach the match plays for: their top scorer of the half so far gets the best stopper out there, if he is enough better than the man on him now. */
export function answer(st: HoopsState, side: Side): void {
  if (st.calls[side]?.allow.auto !== true) return;
  const k = HOOPS.matchup;
  const them = sideOf(st, otherSide(side));
  const top = them.reduce((a, b) => (st.points[b.man.id]! > st.points[a.man.id]! ? b : a));
  if (st.points[top.man.id]! < k.hot) return;
  const guards = st.matchUps[side]?.guards ?? OWN_MEN;
  const now = inSlot(st, side, guards[top.slot]!);
  const worth = (p: typeof now): number => stops(p.sheet, top.slot) - (onLast(p) ? k.better : 0);
  const best = sideOf(st, side).reduce((a, b) => (worth(b) > worth(a) ? b : a));
  if (best === now || worth(best) < worth(now) + k.better) return;
  st.matchUps[side] = { ...st.matchUps[side], guards: putOn(guards, best.slot, top.slot) };
  emit(st, 'call', side, `${st.teams[side].name}: ${tag(best)} goes on to ${tag(top)}`, { detail: 'matchup', player: best.id, to: top.id });
}
