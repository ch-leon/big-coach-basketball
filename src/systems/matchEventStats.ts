import type { StatTally } from '../core/state';
import type { MatchEvent } from '../sim/events';

export const emptyTally = (): StatTally => ({ games: 0, tries: 0, tackles: 0, lineBreaks: 0 });

/** Per-name tallies for one team's events (games left at 0; callers add them). */
export function foldEvents(events: readonly MatchEvent[], teamId: string): Map<string, StatTally> {
  const out = new Map<string, StatTally>();
  for (const e of events) {
    if (e.teamId !== teamId || !e.player) continue;
    const t = out.get(e.player) ?? emptyTally();
    if (e.kind === 'try') t.tries++;
    else if (e.kind === 'tackle' || e.kind === 'big-hit') t.tackles++;
    else if (e.kind === 'break') t.lineBreaks++;
    else if (e.kind === 'sin-bin') t.sinBins = (t.sinBins ?? 0) + 1; // #71
    else continue;
    out.set(e.player, t);
  }
  return out;
}
