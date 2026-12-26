// src/match/hoops/calls.ts — what a coach does during the match (spec §8): timeouts, and eight live
// calls. A call leans on choices the match already makes, for the next trip or a few; the plans
// (tactics.ts), the end of the match (endgame.ts) and the handler's choice (halfCourt.ts) ask here
// whether one is on. A call is an input on a tick, so a match is its seed, sheets and calls. Nothing here
// rolls, and a side whose sheet allows no calls has none: the match is the one it always was.
import { TICK_S } from '../core/engine';
import { lastPeriod } from './clock';
import { otherSide, type Side } from './court';
import { HOOPS } from './knobs';
import { PLAY_IDS, type PlayId } from './plays/book';
import { matchUpsText, parseMatchUps } from './matchups';
import { overall, ROTATIONS, type PlanChange } from './sheets';
import type { HoopsSnapshot } from './snapshot';
import { DEFENCES, OFFENCES } from './tactics';
import { emit, sideOf, ticks, type HoopsPlayer, type HoopsState } from './state';

export const LIVE_CALLS = ['inside', 'three', 'pace', 'press', 'double', 'clear', 'hold', 'foul'] as const;
export type LiveCall = (typeof LIVE_CALLS)[number];
export const CALL_NAMES: Readonly<Record<LiveCall, string>> = {
  inside: 'Go inside', three: 'Let it fly', pace: 'Push the pace', press: 'Press now',
  double: 'Double him', clear: 'Clear out', hold: 'Hold for the last shot', foul: 'Foul to stop the clock',
};

/** What a sheet lets its coach do each half; `auto` when the match makes his calls for him, or one call to make at every chance (the balance harness). */
export interface CallAllowance {
  timeouts: number;
  /** Live calls altogether, and of any one kind. */
  live: number;
  each: number;
  auto?: boolean | LiveCall;
}

/** A full board: spec §8's limits. */
export const COACH: CallAllowance = { timeouts: 2, live: 8, each: 2 };

/** One call as it is made. `man` (of the twenty) for Double him and Clear out; a timeout may bring a change of plan, who comes back on, by position, and a set play for their next trip. */
export interface CallInput {
  tick: number;
  side: Side;
  call: LiveCall | 'timeout';
  man?: number;
  plan?: PlanChange;
  five?: readonly number[];
  play?: PlayId;
}

export interface ActiveCall {
  call: LiveCall;
  /** The man it is about, or null. */
  man: number | null;
  /** Its first trip, as `HoopsState.possession` counts them, and how many it has left. */
  from: number;
  trips: number;
}

/** Where a side stands with its calls this half. */
export interface SideCalls {
  allow: CallAllowance;
  timeouts: number;
  live: number;
  used: Record<LiveCall, number>;
  active: ActiveCall | null;
  /** A timeout asked for, taken as soon as play allows. */
  asked: CallInput | null;
}

const unused = (): Record<LiveCall, number> => ({ inside: 0, three: 0, pace: 0, press: 0, double: 0, clear: 0, hold: 0, foul: 0 });
export const makeCalls = (allow: CallAllowance | undefined): SideCalls | null =>
  allow ? { allow, timeouts: allow.timeouts, live: allow.live, used: unused(), active: null, asked: null } : null;

/** Calls for when they have the ball; the others are for when they do not. */
const WITH_BALL: ReadonlySet<LiveCall> = new Set(['inside', 'three', 'pace', 'clear', 'hold']);

const lead = (st: HoopsState, side: Side): number => st.score[side] - st.score[otherSide(side)];
const onFloor = (st: HoopsState, man: number | null | undefined): HoopsPlayer | undefined => st.players.find((p) => p.man.id === man);

/** `side`'s call, if it is on for this trip. */
export function called(st: HoopsState, side: Side, call: LiveCall): ActiveCall | null {
  const a = st.calls[side]?.active;
  return a?.call === call && st.possession >= a.from ? a : null;
}
/** The man a call is about, while it is on. */
export function calledMan(st: HoopsState, side: Side, call: 'double' | 'clear'): HoopsPlayer | null {
  return onFloor(st, called(st, side, call)?.man) ?? null;
}

/** What says whether a call can be made: the match as its state or its snapshot has it. Seconds. */
export interface CallLook {
  calls: Readonly<Record<Side, SideCalls | null>>;
  finished: boolean;
  offence: Side;
  score: Readonly<Record<Side, number>>;
  clock: { quarter: number; quarters: number; game: number };
  /** The side `man` is on the floor for, if he is out there. */
  sideOn(man: number | undefined): Side | undefined;
}
const lookOf = (st: HoopsState): CallLook => ({
  calls: st.calls, finished: st.finished, offence: st.offence, score: st.score,
  clock: { quarter: st.clock.quarter, quarters: st.clock.quarters, game: st.clock.game * TICK_S }, sideOn: (man) => onFloor(st, man)?.side,
});
/** The same from the picture, for the buttons. */
export const lookAt = (s: Pick<HoopsSnapshot, 'calls' | 'finished' | 'offence' | 'score' | 'clock' | 'players'>): CallLook =>
  ({ calls: s.calls, finished: s.finished, offence: s.offence, score: s.score, clock: s.clock, sideOn: (man) => s.players.find((p) => p.man === man)?.side });

/** Why `side` cannot make this call now, or null when it can. With `man` left to choose, whether it could be made at all. */
export function cannotCall(m: CallLook, side: Side, call: LiveCall | 'timeout', man?: number | 'any'): string | null {
  const c = m.calls[side];
  if (!c) return 'No calls in this match';
  if (m.finished) return 'The match is over';
  if (call === 'timeout') return c.asked ? 'It is coming' : c.timeouts > 0 ? null : 'No timeouts left this half';
  if (c.live <= 0) return 'No calls left this half';
  if (c.used[call] >= c.allow.each) return 'You have used that this half';
  if (c.active) return `${CALL_NAMES[c.active.call]} is on`;
  // At a break the clock has run out, and there is no trip to make it for.
  const later = (s: number): boolean => m.clock.game > s + 1e-9 || m.clock.game <= 0;
  if (call === 'hold' && (m.offence !== side || later(HOOPS.call.hold.from))) return 'For your ball, late in a quarter';
  if (call === 'foul' && (!lastPeriod(m.clock) || later(HOOPS.call.foul.from) || m.score[side] >= m.score[otherSide(side)])) return 'For when you are behind, late in the match';
  if (man === 'any') return null;
  if (call === 'double' && m.sideOn(man) !== otherSide(side)) return 'Pick one of their five';
  if (call === 'clear' && m.sideOn(man) !== side) return 'Pick one of your five';
  return null;
}
export const cannot = (st: HoopsState, side: Side, call: LiveCall | 'timeout', man?: number): string | null => cannotCall(lookOf(st), side, call, man);

/** Calls as text, for a Flag or an address: `120h.pace,3000h.double.m17,4100h.timeout.pinside-zone-.f0-1-2-8-9.rfeed`. */
export const callsText = (calls: readonly CallInput[]): string => calls.map((c) => [
  `${c.tick}${c.side[0]}`, c.call, ...(c.man === undefined ? [] : [`m${c.man}`]),
  ...(c.plan && (c.plan.offence || c.plan.defence || c.plan.rotation) ? [`p${c.plan.offence ?? ''}-${c.plan.defence ?? ''}-${c.plan.rotation ?? ''}`] : []), ...(c.plan?.matchUps ? [matchUpsText(c.plan.matchUps)] : []), ...(c.five ? [`f${c.five.join('-')}`] : []), ...(c.play ? [`r${c.play}`] : []),
].join('.')).join(',');

const pick = <T extends string>(of: readonly T[], x: string | undefined): T | undefined => of.find((o) => o === x);
/** The calls written in `text`; one that makes no sense is dropped. */
export function parseCalls(text: string | null | undefined): CallInput[] {
  return (text ?? '').split(',').flatMap((part): CallInput[] => {
    const [when = '', name, ...more] = part.split('.');
    const at = /^(\d{1,7})([ha])$/.exec(when);
    const call = pick([...LIVE_CALLS, 'timeout'] as const, name);
    if (!at || !call) return [];
    const out: CallInput = { tick: Number(at[1]), side: at[2] === 'h' ? 'home' : 'away', call };
    for (const m of more) {
      const rest = m.slice(1);
      if (/^m\d{1,2}$/.test(m)) out.man = Number(rest);
      else if (/^f\d{1,2}(-\d{1,2}){4}$/.test(m)) out.five = rest.split('-').map(Number);
      else if (parseMatchUps(m)) out.plan = { ...out.plan, matchUps: parseMatchUps(m)! };
      else if (m[0] === 'r') {
        const play = pick(PLAY_IDS, rest);
        if (play) out.play = play;
      } else if (m[0] === 'p') {
        const [o, d, r] = rest.split('-');
        const plan = { offence: pick(OFFENCES, o), defence: pick(DEFENCES, d), rotation: pick(ROTATIONS, r) };
        out.plan = { ...out.plan, ...Object.fromEntries(Object.entries(plan).filter(([, v]) => v)) } as PlanChange;
      }
    }
    return [out];
  });
}

/** The coach calls it. False when he cannot. */
export function makeCall(st: HoopsState, input: Omit<CallInput, 'tick'>): boolean {
  const { side, call, man } = input;
  const c = st.calls[side];
  if (!c || cannot(st, side, call, man) !== null) return false;
  if (call === 'timeout') {
    c.asked = { ...input, tick: st.tick };
    return true;
  }
  // It is for the trip going on if there is still something to change in it.
  const kind = st.phase.kind;
  const mine = WITH_BALL.has(call) === (st.offence === side);
  const now = mine && (kind === 'inbound' || kind === 'bring-up' || kind === 'half-court');
  c.live--;
  c.used[call]++;
  c.active = { call, man: man ?? null, from: now ? st.possession : st.possession + 1, trips: Math.round(HOOPS.call[call].trips) };
  const who = onFloor(st, man);
  emit(st, 'call', side, `${st.teams[side].name}: ${CALL_NAMES[call]}${who ? ` (#${who.sheet.num} ${who.sheet.name})` : ''}`, { detail: call, ...(who ? { player: who.id } : {}) });
  return true;
}

/** The ball is about to change hands: a trip's worth of the calls that were on is used. */
export function tripOver(st: HoopsState): void {
  for (const side of ['home', 'away'] as const) {
    const c = st.calls[side];
    const a = c?.active;
    if (!a || st.possession < a.from || WITH_BALL.has(a.call) !== (st.offence === side)) continue;
    if (--a.trips <= 0) c.active = null;
  }
}

/** `man` has gone off: a call about him is over. */
export function callsWithout(st: HoopsState, man: number): void {
  for (const c of [st.calls.home, st.calls.away]) if (c?.active?.man === man) c.active = null;
}

/** A new half, or an overtime: the calls start again, and an overtime has a timeout of its own. What was on ends with the quarter, and so does a last shot or a foul still to come. */
export function callsAtBreak(st: HoopsState, quarter: number): void {
  const { quarters } = st.clock;
  if (quarter === quarters / 2 + 1) st.points.fill(0);
  for (const c of [st.calls.home, st.calls.away]) {
    if (!c) continue;
    if (c.active && (st.possession >= c.active.from || c.active.call === 'hold' || c.active.call === 'foul')) c.active = null;
    if (quarter > quarters) c.timeouts += Math.round(HOOPS.call.timeout.overtime);
    else if (quarters % 2 === 0 && quarter === quarters / 2 + 1) Object.assign(c, { timeouts: c.allow.timeouts, live: c.allow.live, used: unused() });
  }
}

/** Once a tick, after play: the points in a row are counted, and a coach the match plays for looks at his board. */
export function stepCalls(st: HoopsState): void {
  if (!st.calls.home && !st.calls.away) return;
  let looks = false;
  for (const e of st.events) {
    if (e.kind === 'make') st.points[e.man!]! += e.points!;
    if (e.kind === 'make') st.run = st.run.side === e.side ? { side: e.side, points: st.run.points + e.points! } : { side: e.side, points: e.points! };
    if (e.kind === 'possession') looks = true;
  }
  if (looks) for (const side of ['home', 'away'] as const) if (st.calls[side]?.allow.auto) bench(st, side);
}

/** The rival coach's rules, read from the state alone at each change of the ball: the first that fits. */
function bench(st: HoopsState, side: Side): void {
  const r = HOOPS.call.coach;
  const them = otherSide(side);
  const ours = st.offence === side;
  const up = lead(st, side);
  const left = st.clock.game;
  const late = lastPeriod(st.clock);
  const call = (c: LiveCall | 'timeout', man?: number): boolean => makeCall(st, { side, call: c, ...(man === undefined ? {} : { man }) });
  const { auto } = st.calls[side]!.allow;
  if (typeof auto === 'string') {
    const best = sideOf(st, auto === 'double' ? them : side).reduce((a, b) => (overall(b.sheet) > overall(a.sheet) ? b : a));
    call(auto, auto === 'double' || auto === 'clear' ? best.man.id : undefined);
    return;
  }
  const run = st.run.side === them ? st.run.points : 0;
  if (ours && run >= r.run && call('timeout')) return;
  if (ours && late && left <= ticks(r.lastTimeout) && up < 0 && up >= -r.reach && call('timeout')) return;
  if (!ours && late && left <= ticks(r.foulFrom) && up < 0 && up >= -r.foulReach && call('foul')) return;
  if (ours && left <= ticks(r.holdFrom) && (!late || up >= -r.holdBehind) && call('hold')) return;
  if (late && up <= -r.chase) {
    if (ours ? call('pace') : call('press')) return;
  }
  // A man who is carrying them gets a second defender; ours who is hot gets the floor to himself.
  const hot = (s: Side): HoopsPlayer | undefined => sideOf(st, s).filter((p) => st.points[p.man.id]! >= r.hot).sort((a, b) => st.points[b.man.id]! - st.points[a.man.id]! || a.id - b.id)[0];
  if (!ours && hot(them) && call('double', hot(them)!.man.id)) return;
  if (ours && hot(side) && call('clear', hot(side)!.man.id)) return;
  if (ours && run >= r.answer) call(st.plan[them].defence === 'zone' ? 'three' : 'inside');
}
