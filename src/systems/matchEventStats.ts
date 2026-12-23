import type { StatTally } from '../core/state';
import type { MatchEvent } from '../sim/events';
import { matchActors, type MatchSide } from '../sim/matchActors';

export const emptyTally = (): StatTally => ({ games: 0, tries: 0, tackles: 0, lineBreaks: 0 });

/** Per-ID tallies for one team's events. Appearances are awarded separately. */
export function foldEvents(events: readonly MatchEvent[], sheet: MatchSide): Map<string, StatTally> {
  const actor = matchActors(sheet);
  const out = new Map<string, StatTally>();
  for (const e of events) {
    const id = actor(e)?.id;
    if (id === undefined) continue;
    const t = out.get(id) ?? emptyTally();
    if (e.kind === 'try') t.tries++;
    else if (e.kind === 'tackle' || e.kind === 'big-hit') t.tackles++;
    else if (e.kind === 'break') t.lineBreaks++;
    else if (e.kind === 'sin-bin') t.sinBins = (t.sinBins ?? 0) + 1; // #71
    else continue;
    out.set(id, t);
  }
  return out;
}
