// GitHub #46: the Player of the Match line. Shown at full time on the full-time
// card and in the match report (matchReport.ts, N9.5), which took over the award's own card.
import type { PlayerOfMatch } from '../../systems/stats';

const n = (v: number, one: string): string => `${v} ${one}${v === 1 ? '' : 's'}`;
type Line = Pick<PlayerOfMatch, 'points' | 'rebounds' | 'assists'>;

/** One-line stat summary, e.g. "14 points · 6 rebounds · 1 assist". */
export function fmtPotmLine(p: Line): string {
  return [n(p.points, 'point'), n(p.rebounds, 'rebound'), n(p.assists, 'assist')].join(' · ');
}

/** The full-time card's shorter line (3s): what he did, the noughts left out ("14 points, 6 rebounds"). */
export function fmtPotmShort(p: Line): string {
  const parts = [p.points ? n(p.points, 'point') : '', p.rebounds ? n(p.rebounds, 'rebound') : '', p.assists ? n(p.assists, 'assist') : ''].filter(Boolean);
  return parts.length ? parts.join(', ') : n(0, 'point');
}
