// src/match/hoops/highlights/moments.ts — which parts of a finished match are worth
// watching. A pure function of its record: it scores every basket, and in a close last
// minute every play, then fills about a minute and a half with the best of them. What it
// must show goes in first, then the best of each quarter, so the story isn't all one
// spell, then whatever is left by how good it was. Nothing here reaches the sim.
import { TICK_S } from '../../core/engine';
import { otherSide, type Side } from '../court';
import type { HoopsEvent } from '../snapshot';
import type { Mark, MatchRecord } from './record';

/** The numbers of the edit. Seconds, unless it says otherwise. None is a match knob. */
export const REEL = {
  /** The whole reel at ×1 is filled up to this. */
  target: 97,
  /** Seen before a basket, at most (less when the possession is younger), and after it. */
  lead: 5.5,
  after: 1.6,
  /** Seen before the steal that led to it, or a rebound that set off a break. */
  turn: 1.2,
  /** A steal leads to a score when it comes at most this long after. */
  stealToScore: 9,
  /** Seen before a free throw. */
  freeLead: 2.4,
  /** Two clips closer than this play as one: a cut would save nothing. */
  join: 2,
  /** The end of the last quarter, or of the last overtime, is `closing` when it starts with the sides within `close` points; its plays may take this much of the reel. */
  closing: 60,
  close: 6,
  closingShare: 48,
  /** With this long left, a miss that could have drawn level or gone ahead is a play too. */
  lastShots: 15,
  /** Up to the horn and the crowd after it. */
  finish: 2.5,
  /** Points without reply that make a run. */
  run: 8,
  /** A basket this near the end of a quarter beat the buzzer. */
  buzzer: 1.2,
} as const;

/** What each thing about a basket is worth in the edit; `quarter` is added for each quarter gone. */
export const WORTH = { basket: 1, run: 4, inRun: 1.5, lead: 3, level: 1.5, steal: 2.5, oop: 4, dunk: 2, andOne: 1.5, three: 1.2, fast: 0.8, buzzer: 3.5, quarter: 0.35 } as const;

export type Reason = 'run' | 'lead' | 'level' | 'steal' | 'alley-oop' | 'dunk' | 'and-one' | 'three' | 'fast-break' | 'buzzer' | 'closing' | 'overtime' | 'last-basket' | 'winner' | 'full-time' | 'basket' | 'call';

/** Ticks `from` up to and including `to`, and why it is in. */
export interface Clip {
  from: number;
  to: number;
  why: Reason[];
}

/** A clip that might go in. */
interface Take extends Clip {
  worth: number;
  quarter: number;
}

/** What there is to show of a period with no points in it. */
const PLAYS: ReadonlySet<string> = new Set(['miss', 'steal', 'block', 'turnover']);

const ticks = (s: number): number => Math.round(s / TICK_S);

/** Clips in order, those that touch or nearly touch made one. */
export function joinClips(clips: readonly Clip[]): Clip[] {
  const out: Clip[] = [];
  for (const c of [...clips].sort((a, b) => a.from - b.from || a.to - b.to)) {
    const last = out[out.length - 1];
    if (last && c.from - last.to <= ticks(REEL.join)) {
      last.to = Math.max(last.to, c.to);
      for (const w of c.why) if (!last.why.includes(w)) last.why.push(w);
    } else out.push({ from: c.from, to: c.to, why: [...c.why] });
  }
  return out;
}

/** How long a reel takes to watch at ×1, seconds. */
export const reelSeconds = (clips: readonly Clip[]): number => clips.reduce((a, c) => a + (c.to - c.from), 0) * TICK_S;

/** A dunk, as the picture has it (view/anim.ts): the finish of a lob, or a basket at the rim by a big man, or by anyone on a break. */
const isDunk = (e: HoopsEvent, m: MatchRecord): boolean => e.zone === 'rim' && (e.dunk ?? (e.oop === true || e.fast === true || (e.man !== undefined && (m.pos[e.man] === 'C' || m.pos[e.man] === 'PF'))));

const leader = (s: Record<Side, number>): Side | null => (s.home === s.away ? null : s.home > s.away ? 'home' : 'away');

/** The ticks of baskets in a run of `REEL.run` or more without reply, and of the last one in each. */
export function runsOf(events: readonly HoopsEvent[]): { inRun: Set<number>; top: Set<number> } {
  const inRun = new Set<number>();
  const top = new Set<number>();
  let side: Side | null = null;
  let points = 0;
  let baskets: number[] = [];
  const close = (): void => {
    if (points < REEL.run || !baskets.length) return;
    for (const t of baskets) inRun.add(t);
    top.add(baskets[baskets.length - 1]!);
  };
  for (const e of events) {
    if (e.kind !== 'make') continue;
    if (e.side !== side) {
      close();
      side = e.side;
      points = 0;
      baskets = [];
    }
    points += e.points ?? 0;
    if (!e.free) baskets.push(e.tick);
  }
  close();
  return { inRun, top };
}

/** Every play that might go in, and which of them must. */
function takes(m: MatchRecord): { must: Take[]; closing: Take[]; rest: Take[] } {
  const marks = new Map(m.marks.map((k) => [k.tick, k]));
  const { inRun, top } = runsOf(m.events);
  const closing: Take[] = [];
  const rest: Take[] = [];
  /** The points each overtime was forced by: the last of the period before it. */
  const forced = new Map<number, Take>();
  let lastBasket: Take | null = null;
  /** The last play of each overtime, for one with no points in it, and the points that put a side ahead for good. */
  const lastPlay = new Map<number, Take>();
  let winner: Take | null = null;
  /** Where what is on now began: the possession, the quarter, the last steal. */
  let trip = 0;
  let start = 0;
  let steal: HoopsEvent | null = null;
  let held: Side | null = null;
  let score: Record<Side, number> = { home: 0, away: 0 };
  // Close as its last minute began: judged once, so a late gap doesn't cut the finish off.
  const before = m.marks.filter((k) => k.quarter < m.periods || k.game > REEL.closing).pop();
  const tight = !before || Math.abs(before.score.home - before.score.away) <= REEL.close;
  const isClosing = (k: Mark): boolean => tight && k.quarter === m.periods && k.game <= REEL.closing;

  for (const e of m.events) {
    const k = marks.get(e.tick)!;
    if (e.kind === 'quarter-start') start = e.tick;
    if (e.kind === 'steal') steal = e;
    if (e.kind === 'possession') {
      trip = e.tick;
      if (steal && steal.tick !== e.tick) steal = null;
    }
    const take = (lead: number, why: Reason[], worth: number, from = trip): Take => ({
      from: Math.max(start, from, e.tick - ticks(lead)),
      to: Math.min(m.ticks, e.tick + ticks(REEL.after)),
      why,
      worth: worth + WORTH.quarter * (k.quarter - 1),
      quarter: k.quarter,
    });
    if (e.kind === 'make') {
      const was = score;
      score = { ...was, [e.side]: was[e.side] + (e.points ?? 0) };
      const led = held;
      held = leader(score) ?? held;
      /** Level or behind before it, and in front after. */
      const inFront = leader(score) === e.side && leader(was) !== e.side;
      if (e.free) {
        const t = take(REEL.freeLead, ['closing'], 0, 0);
        if (inFront) winner = t;
        if (isClosing(k)) closing.push(t);
        forced.set(k.quarter, t);
        continue;
      }
      const why: Reason[] = [];
      let worth: number = WORTH.basket;
      const also = (is: boolean, name: Reason, more: number): void => {
        if (!is) return;
        why.push(name);
        worth += more;
      };
      const stole = steal !== null && steal.side === e.side && e.tick - steal.tick <= ticks(REEL.stealToScore);
      also(top.has(e.tick), 'run', WORTH.run);
      also(inRun.has(e.tick) && !top.has(e.tick), 'run', WORTH.inRun);
      also(led === otherSide(e.side) && held === e.side, 'lead', WORTH.lead);
      also(score.home === score.away, 'level', WORTH.level);
      also(stole, 'steal', WORTH.steal);
      also(e.oop === true, 'alley-oop', WORTH.oop);
      also(isDunk(e, m), 'dunk', WORTH.dunk);
      also(e.fouled === true, 'and-one', WORTH.andOne);
      also(e.points === 3, 'three', WORTH.three);
      also(e.fast === true, 'fast-break', WORTH.fast);
      also(k.game <= REEL.buzzer, 'buzzer', WORTH.buzzer);
      if (!why.length) why.push('basket');
      // A steal, or the rebound that set off a break, is part of the basket: seen from just before it.
      const t = stole
        ? take(REEL.stealToScore + REEL.turn, why, worth, steal!.tick - ticks(REEL.turn))
        : take(REEL.lead, why, worth, e.fast ? trip - ticks(REEL.turn) : trip);
      rest.push(t);
      lastBasket = t;
      if (inFront) winner = t;
      forced.set(k.quarter, t);
      if (isClosing(k)) closing.push({ ...t, why: [...why, 'closing'] });
    } else {
      if (PLAYS.has(e.kind)) lastPlay.set(k.quarter, take(REEL.lead, ['overtime'], 0));
      if (!isClosing(k)) continue;
      const behind = score[otherSide(e.side)] - score[e.side];
      if (e.kind === 'steal') closing.push(take(REEL.lead, ['closing'], 0, 0));
      else if (e.kind === 'miss' && !e.free && !e.fouled && k.game <= REEL.lastShots && behind >= 0 && behind <= 3) closing.push(take(REEL.lead, ['closing'], 0));
    }
  }
  const must: Take[] = [{ from: Math.max(0, m.ticks - ticks(REEL.finish)), to: m.ticks, why: ['full-time'], worth: 0, quarter: m.periods }];
  if (lastBasket) must.push({ ...lastBasket, why: [...lastBasket.why, 'last-basket'] });
  for (const [q, t] of forced) if (q >= m.quarters && q < m.periods) must.push({ ...t, why: [...t.why.filter((w) => w !== 'closing'), 'overtime'] });
  // An overtime is won by whoever goes ahead in it to stay; the plays of its last minute may leave no room for that.
  if (m.periods > m.quarters && winner) must.push({ ...winner, why: [...winner.why.filter((w) => w !== 'closing'), 'winner'] });
  // Nobody scored in it: how it went, all the same.
  for (let q = m.quarters + 1; q < m.periods; q++) if (!forced.has(q) && lastPlay.has(q)) must.push(lastPlay.get(q)!);
  return { must, closing, rest };
}

/** Where the highlights stop for the coach (spec §8): each quarter break, and once a half when the other side is on a run. */
export interface Stop {
  tick: number;
  why: 'break' | 'run';
}
export function stopsOf(m: MatchRecord, side: Side): Stop[] {
  const marks = new Map(m.marks.map((k) => [k.tick, k]));
  const out: Stop[] = [];
  const halves = new Set<boolean>();
  let run = 0;
  for (const e of m.events) {
    const { quarter } = marks.get(e.tick)!;
    if (e.kind === 'quarter-end' && quarter < m.periods) out.push({ tick: e.tick, why: 'break' });
    else if (e.kind === 'timeout' && e.side === side) run = 0;
    else if (e.kind === 'make') {
      run = e.side === side ? 0 : run + (e.points ?? 0);
      const second = quarter > m.quarters / 2;
      if (run < REEL.run || halves.has(second)) continue;
      halves.add(second);
      out.push({ tick: e.tick, why: 'run' });
    }
  }
  return out;
}

/** What a call made at `tick` did: from there until the ball has changed hands twice. */
export function followCall(m: MatchRecord, tick: number): Clip {
  const trips = m.events.filter((e) => e.kind === 'possession' && e.tick > tick);
  return { from: tick, to: Math.min(m.ticks, (trips[1] ?? trips[0])?.tick ?? m.ticks), why: ['call'] };
}

/** The reel: clips in match order, none overlapping, the last one running to full time. `also` goes in whatever it is worth. */
export function pickMoments(m: MatchRecord, also: readonly Clip[] = []): Clip[] {
  const { must, closing, rest } = takes(m);
  let reel = joinClips([...must, ...also]);
  const add = (t: Take, most: number): boolean => {
    const next = joinClips([...reel, t]);
    if (reelSeconds(next) > most) return false;
    reel = next;
    return true;
  };
  // The finish, from the end back, in case there is more of it than there is room for.
  for (const t of [...closing].reverse()) add(t, REEL.closingShare);
  const best = [...rest].sort((a, b) => b.worth - a.worth || b.from - a.from);
  for (let q = 1; q <= m.periods; q++) {
    const t = best.find((x) => x.quarter === q);
    if (t) add(t, REEL.target);
  }
  for (const t of best) add(t, REEL.target);
  return reel;
}

/**
 * Playing from `tick`, where to cut to: null to play on, because it is inside a clip or
 * the next one is about to start (or there is none).
 */
export function cutFrom(clips: readonly Clip[], tick: number): number | null {
  const next = clips.find((c) => tick < c.to);
  return next && next.from - tick > ticks(REEL.join) ? next.from : null;
}

/** Which clip is on, from 1: the last one begun (0 before the first). */
export const clipAt = (clips: readonly Clip[], tick: number): number => clips.filter((c) => c.from <= tick).length;
