// src/match/hoops/matchups.ts — who guards whom (spec §6.2). Left alone, each man guards the man in his
// own position. A coach may say otherwise before the match, at a break or in a timeout, and may keep a
// second man on one of theirs. It goes by position, so it holds when a substitute comes on. The rival's
// coach answers a man who is hurting him by putting his best stopper on him. Nothing here rolls.
import { otherSide, type Side } from './court';
import { HOOPS } from './knobs';
import { interiorDefence, overall, perimeterDefence, type HoopsPlayerSheet } from './sheets';
import { emit, inSlot, markOf, sideOf, type HoopsPlayer, type HoopsState, type Man } from './state';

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
/**
 * Points of make % off a contested shot by `p` because their coach moved a better stopper on to him than the man in his own position,
 * and on to it for a worse one. It counts in full on a star, `starAt` points better than his own five on average, and the less the nearer
 * he is to them: a stopper takes away what makes a star one. Nothing while the man sent has been switched off him on a screen, and
 * nothing when every man has his own.
 */
export function bite(st: HoopsState, p: HoopsPlayer): number {
  const side = otherSide(p.side);
  const guards = st.matchUps[side]?.guards;
  if (p.side !== st.offence || !guards) return 0;
  const sent = inSlot(st, side, guards[p.slot]!);
  if (markOf(st, p) !== sent) return 0;
  const k = HOOPS.matchup;
  const five = sideOf(st, p.side);
  const above = overall(p.sheet) - five.reduce((a, q) => a + overall(q.sheet), 0) / five.length;
  const star = Math.max(0, Math.min(1, above / k.starAt));
  const better = guarding(sent.sheet, p.slot) - guarding(inSlot(st, side, p.slot).sheet, p.slot);
  return Math.max(-k.most, Math.min(k.most, k.bite * star * better));
}

/** The five who play on from a whistle: whoever is coming on counts, and not the man he is on for. */
const playingOn = (st: HoopsState, side: Side): Man[] => sideOf(st, side).map((p) => {
  const sub = st.subs.find((s) => s.player === p.id);
  return sub ? st.men[sub.on]! : p.man;
});

/** How well `d` stops `a`, who plays in place `on`: his defence there, and what he has on him in height. */
const stops = (d: Man, a: Man, on: number): number => guarding(d.sheet, on) + ((d.sheet.heightCm - a.sheet.heightCm) / 5) * HOOPS.height.pointsPer5cm;

/**
 * A break or a timeout, for a coach the match plays for: their top scorer of the half so far gets the man who will stop him best,
 * when that is worth more than what is lost on the man that one leaves. He thinks it out again each time, from how he set out,
 * and at a break goes back to that when nobody is hot. A timeout alone never takes a stopper off: early in a half everyone's count is low.
 */
export function answer(st: HoopsState, side: Side, at: 'break' | 'timeout'): void {
  if (st.calls[side]?.allow.auto !== true) return;
  const k = HOOPS.matchup;
  const [ours, theirs] = [playingOn(st, side), playingOn(st, otherSide(side))];
  const top = theirs.reduce((best, m, i) => (st.points[m.id]! > st.points[theirs[best]!.id]! ? i : best), 0);
  const first = st.teams[side].matchUps;
  if (st.points[theirs[top]!.id]! < k.hot) {
    if (at === 'break') st.matchUps[side] = first ?? null;
    return;
  }
  const guards = first?.guards ?? OWN_MEN;
  const now = guards[top]!;
  /** What `by` going on to him gains, less a share of what `now` gives away on the man `by` had. */
  const gain = (by: number): number => {
    const left = guards.indexOf(by);
    const on = (d: number, i: number): number => stops(ours[d]!, theirs[i]!, i);
    return on(by, top) - on(now, top) + k.left * (on(now, left) - on(by, left));
  };
  const best = OWN_MEN.filter((i) => i !== now && ours[i]!.fouls < HOOPS.foul.out - 1).reduce((b, i) => (b < 0 || gain(i) > gain(b) ? i : b), -1);
  const to = best >= 0 && gain(best) >= k.better ? putOn(guards, best, top) : guards;
  const was = st.matchUps[side]?.guards ?? OWN_MEN;
  st.matchUps[side] = chosen({ ...first, guards: to }) ?? null;
  if (to[top] === was[top]) return;
  const [d, a] = [ours[to[top]!]!, theirs[top]!].map((m) => `#${m.sheet.num} ${m.sheet.name}`);
  emit(st, 'call', side, `${st.teams[side].name}: ${d} goes on to ${a}`, { detail: 'matchup' });
}
