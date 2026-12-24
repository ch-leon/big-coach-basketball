// src/ui/screens/boxScore.ts — the match report's score by quarter, and its box score: a tab for
// each side, the starters above the bench. What goes in the cells is a pure function of the result.
import type { MatchResult, PlayerBox } from '../../sim/events';
import { PLAYER_ID } from '../../systems/fixtures';
import { el, segmented } from '../dom';

type Line = Omit<PlayerBox, 'teamId' | 'playerId' | 'name' | 'position' | 'num' | 'starter' | 'seconds' | 'score' | 'best'>;

/** The columns after the minutes: the head, what it stands for, and a player's cell. */
export const BOX_COLUMNS: readonly { head: string; name: string; of: (l: Line) => string }[] = [
  { head: 'PTS', name: 'Points', of: (l) => String(l.points) },
  { head: 'REB', name: 'Rebounds', of: (l) => String(l.rebounds) },
  { head: 'AST', name: 'Assists', of: (l) => String(l.assists) },
  { head: 'FG', name: 'Shots made and taken', of: (l) => `${l.shotsMade}/${l.shotsTaken}` },
  { head: '3PT', name: 'Threes made and taken', of: (l) => `${l.threesMade}/${l.threesTaken}` },
  { head: 'FT', name: 'Free throws made and taken', of: (l) => `${l.freeMade}/${l.freeTaken}` },
  { head: 'STL', name: 'Steals', of: (l) => String(l.steals) },
  { head: 'BLK', name: 'Blocks', of: (l) => String(l.blocks) },
  { head: 'TO', name: 'Turnovers', of: (l) => String(l.turnovers) },
  { head: 'PF', name: 'Fouls', of: (l) => String(l.fouls) },
];

/** Time on the floor, "6:24". */
export function minutesText(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A side's lines added up. */
export function sideTotals(players: readonly PlayerBox[]): Line {
  const keys = ['points', 'shotsMade', 'shotsTaken', 'threesMade', 'threesTaken', 'freeMade', 'freeTaken', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fouls'] as const;
  return Object.fromEntries(keys.map((k) => [k, players.reduce((a, p) => a + p[k], 0)])) as unknown as Line;
}

/** "Q1" to "Q4", then "OT", or "OT1" and on when there was more than one. */
export function periodLabels(n: number): string[] {
  const overtimes = n - 4;
  return Array.from({ length: n }, (_, i) => (i < 4 ? `Q${i + 1}` : overtimes > 1 ? `OT${i - 3}` : 'OT'));
}

/** The score by quarter, both sides, with the total. */
export function quarterTable(result: Pick<MatchResult, 'periods' | 'homeScore' | 'awayScore'>, codes: readonly [string, string]): HTMLElement {
  const { home, away } = result.periods;
  const row = (code: string, points: readonly number[], total: number): HTMLElement =>
    el('tr', {}, el('th', { text: code, attrs: { scope: 'row' } }), ...points.map((p) => el('td', { text: String(p) })), el('td', { class: 'nrl-box-total', text: String(total) }));
  return el('table', { class: 'nrl-box nrl-box-quarters', attrs: { 'data-quarters': '', 'aria-label': 'Score by quarter' } },
    el('thead', {}, el('tr', {}, el('th', {}), ...periodLabels(home.length).map((text) => el('th', { text, attrs: { scope: 'col' } })), el('th', { text: 'Total', attrs: { scope: 'col' } }))),
    el('tbody', {}, row(codes[0], home, result.homeScore), row(codes[1], away, result.awayScore)));
}

function sideTable(players: readonly PlayerBox[], label: string): HTMLElement {
  const player = (p: PlayerBox, i: number): HTMLElement => {
    const name = el('th', { attrs: { scope: 'row' } }, el('span', { class: 'nrl-box-num', text: `${p.num}` }), el('bdi', { text: p.name }), el('span', { class: 'nrl-box-pos', text: p.position }),
      ...(p.best ? [el('span', { class: 'nrl-box-best', text: '★', attrs: { title: 'Player of the match', 'aria-label': 'Player of the match' } })] : []));
    const cells = p.seconds > 0 ? [minutesText(p.seconds), ...BOX_COLUMNS.map((c) => c.of(p))].map((text) => el('td', { text }))
      : [el('td', { class: 'nrl-box-dnp', text: 'Did not play', attrs: { colspan: String(BOX_COLUMNS.length + 1) } })];
    return el('tr', { ...(i > 0 && !p.starter && players[i - 1]!.starter ? { class: 'nrl-box-bench' } : {}) }, name, ...cells);
  };
  const all = sideTotals(players);
  return el('table', { class: 'nrl-box', attrs: { 'data-box-score': '', 'aria-label': `${label} box score` } },
    el('thead', {}, el('tr', {}, el('th', { text: 'Player', attrs: { scope: 'col' } }), el('th', { text: 'MIN', attrs: { scope: 'col', title: 'Minutes' } }),
      ...BOX_COLUMNS.map((c) => el('th', { text: c.head, attrs: { scope: 'col', title: c.name } })))),
    el('tbody', {}, ...players.map(player)),
    el('tfoot', {}, el('tr', {}, el('th', { text: 'Team', attrs: { scope: 'row' } }), el('td', {}), ...BOX_COLUMNS.map((c) => el('td', { text: c.of(all) })))));
}

/** The box score, opening on the player's own side. */
export function boxScoreEl(players: readonly PlayerBox[], home: { id: string; short: string }, away: { id: string; short: string }): HTMLElement {
  const sides = [home, away];
  const table = (id: string): HTMLElement => sideTable(players.filter((p) => p.teamId === id), sides.find((s) => s.id === id)!.short);
  const first = away.id === PLAYER_ID ? away.id : home.id;
  const holder = el('div', { class: 'nrl-box-scroll', attrs: { tabindex: '0' } }, table(first));
  const pick = segmented(sides.map((s) => ({ id: s.id, label: s.short })), first, (id) => {
    pick.set(id);
    holder.replaceChildren(table(id));
  }, { class: 'nrl-box-sides', label: 'Box score side' });
  return el('section', { class: 'nrl-box-wrap' }, el('div', { class: 'nrl-box-head' }, el('span', { class: 'nrl-rp-stats-title', text: 'Box score' }), pick.el), holder);
}

export const BOX_CSS = `
.nrl-box { width: 100%; border-collapse: collapse; font-family: var(--nrl-f-num); font-size: 0.75rem; font-variant-numeric: tabular-nums; color: var(--nrl-text-2); }
.nrl-box th, .nrl-box td { padding: 5px 6px; text-align: right; white-space: nowrap; }
.nrl-box thead th { font-size: 0.75rem; font-weight: 700; color: var(--nrl-muted); }
.nrl-box th:first-child { text-align: left; font-weight: 600; color: var(--nrl-text); }
.nrl-box tbody tr, .nrl-box tfoot tr { border-top: 1px solid var(--nrl-line); }
.nrl-box tbody tr.nrl-box-bench { border-top: 2px solid var(--nrl-muted); }
.nrl-box tfoot td, .nrl-box-total { font-weight: 700; color: var(--nrl-text); }
.nrl-box-num { display: inline-block; min-width: 1.6em; margin-right: 6px; text-align: right; color: var(--nrl-muted); }
.nrl-box-pos { margin-left: 6px; font-weight: 400; color: var(--nrl-muted); }
.nrl-box-best { margin-left: 6px; color: var(--nrl-star); }
.nrl-box td.nrl-box-dnp { text-align: center; color: var(--nrl-muted); }
.nrl-box-wrap { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.nrl-box-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
/* A narrow phone scrolls the columns sideways under the fixed names. */
.nrl-box-scroll { overflow-x: auto; overscroll-behavior-x: contain; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); }
.nrl-box-scroll th:first-child { position: sticky; left: 0; background: var(--nrl-panel); }
.nrl-box-quarters { flex: 0 0 auto; }
`;
