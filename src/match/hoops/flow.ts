// src/match/hoops/flow.ts — how a match went, from its event log alone: the lead after every
// score, who took it off whom, and the biggest run. The full-time chart draws it
// (view/flowChart.ts), and anything that tells the story of a match reads it here.
import { otherSide, type Side } from './court';
import type { HoopsEvent } from './snapshot';

/** One score, and how things stood after it. */
export interface FlowPoint {
  tick: number;
  /** The quarter, from 1, and how far through the match it came: 0 to the number of quarters, each as long as the next. */
  quarter: number;
  at: number;
  side: Side;
  points: number;
  score: Record<Side, number>;
  /** Home's lead; below 0, away's. */
  lead: number;
}

/** Points by one side with none in between by the other. */
export interface Run {
  side: Side;
  points: number;
  /** Its first score and its last. */
  from: FlowPoint;
  to: FlowPoint;
}

export interface MatchFlow {
  quarters: number;
  points: FlowPoint[];
  /** Every score that put a side ahead when the other had led last, whether or not it was level in between. The first lead of the match is not one. */
  leadChanges: FlowPoint[];
  /** Every score that made it level. The start, at 0–0, is not one. */
  level: FlowPoint[];
  /** The most each side led by, and the score that first got it there; null for a side that never led. */
  biggestLead: Record<Side, FlowPoint | null>;
  /** The most points in a row; of two the same, the first. Null when nobody scored. */
  biggestRun: Run | null;
}

/** The side ahead at a point, or null when level. */
export const ahead = (p: { lead: number }): Side | null => (p.lead === 0 ? null : p.lead > 0 ? 'home' : 'away');

/** Each quarter's first and last tick. A quarter not finished ends at the last event. */
function quarterSpans(events: readonly HoopsEvent[]): { from: number; to: number }[] {
  const spans: { from: number; to: number }[] = [];
  const last = events[events.length - 1]?.tick ?? 0;
  for (const e of events) {
    if (e.kind === 'tip-off' || e.kind === 'quarter-start') spans.push({ from: e.tick, to: last });
    else if (e.kind === 'quarter-end' && spans.length) spans[spans.length - 1]!.to = e.tick;
  }
  return spans;
}

/**
 * The flow of a match. Events carry no game clock, so a score is placed by how far through
 * its quarter's ticks it came, stoppages and all: near enough for a picture, not a time to quote.
 */
export function matchFlow(events: readonly HoopsEvent[]): MatchFlow {
  const spans = quarterSpans(events);
  const flow: MatchFlow = { quarters: spans.length, points: [], leadChanges: [], level: [], biggestLead: { home: null, away: null }, biggestRun: null };
  const score = { home: 0, away: 0 };
  let ledLast: Side | null = null;
  let run = null as Run | null;
  let quarter = 0;
  for (const e of events) {
    if (e.kind === 'tip-off' || e.kind === 'quarter-start') quarter++;
    if (e.kind !== 'make') continue;
    score[e.side] += e.points!;
    const span = spans[quarter - 1]!;
    const p: FlowPoint = {
      tick: e.tick,
      quarter,
      at: quarter - 1 + (e.tick - span.from) / Math.max(1, span.to - span.from),
      side: e.side,
      points: e.points!,
      score: { ...score },
      lead: score.home - score.away,
    };
    flow.points.push(p);
    const front = ahead(p);
    if (!front) flow.level.push(p);
    else {
      if (ledLast === otherSide(front)) flow.leadChanges.push(p);
      ledLast = front;
      if (Math.abs(p.lead) > Math.abs(flow.biggestLead[front]?.lead ?? 0)) flow.biggestLead[front] = p;
    }
    run = run?.side === e.side ? { ...run, points: run.points + p.points, to: p } : { side: e.side, points: p.points, from: p, to: p };
    if (run.points > (flow.biggestRun?.points ?? 0)) flow.biggestRun = run;
  }
  return flow;
}
