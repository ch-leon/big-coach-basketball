// src/match/hoops/plays/show.ts — a set play as the picture and the lab see it (spec §7: it is shown
// on court): its name, the step it is on and where its men are headed.
import { dist } from '../../core/vec';
import type { HoopsEvent, PlayView } from '../snapshot';
import type { HoopsState } from '../state';
import type { Side } from '../court';
import { PLAYS, ROLES, type PlayId } from './book';
import { playOn, playVec, spotFor } from './where';

/** A man this close to his spot is there, m. */
const THERE = 0.7;

export function playView(st: HoopsState): PlayView | null {
  const run = playOn(st);
  if (!run?.started || st.phase.kind !== 'half-court') return null;
  const { name, steps } = PLAYS[run.id];
  const free = st.ball.kind === 'pass' ? st.ball.receiver : st.phase.drive || st.phase.post ? (st.ball.kind === 'held' ? st.ball.by : -1) : -1;
  const runs = ROLES.filter((r) => run.cast[r] !== free)
    .map((r) => {
      const here = playVec(st, run, spotFor(run, r).spot);
      const later = steps.slice(run.step + 1).flatMap((s) => (s.to?.[r] ? [playVec(st, run, s.to[r])] : []));
      return { player: run.cast[r], path: dist(st.players[run.cast[r]]!.body.pos, here) > THERE ? [here, ...later] : later };
    })
    .filter((m) => m.path.length > 0);
  // A man on his way to the rim off a screen is not on a spot of the play's.
  const cut = st.phase.cut?.id;
  return { id: run.id, name, side: st.offence, step: (steps[run.step] ?? steps[steps.length - 1]!).name, on: run.on, runs: runs.filter((m) => m.player !== cut) };
}

export interface PlayTally {
  run: number;
  on: number;
  /** Points on the trips it was run on. */
  points: number;
}

/** How each side's plays have gone, from the events so far. */
export function playTallies(events: readonly HoopsEvent[]): Record<Side, Partial<Record<PlayId, PlayTally>>> {
  const out: Record<Side, Partial<Record<PlayId, PlayTally>>> = { home: {}, away: {} };
  let now: { side: Side; t: PlayTally } | null = null;
  for (const e of events) {
    if (e.kind === 'possession') now = null;
    else if (e.kind === 'play' && e.play) {
      const t = (out[e.side][e.play] ??= { run: 0, on: 0, points: 0 });
      if (e.detail === 'start') {
        t.run++;
        now = { side: e.side, t };
      } else if (e.detail === 'on') t.on++;
    } else if (e.kind === 'make' && now?.side === e.side) now.t.points += e.points ?? 0;
  }
  return out;
}
