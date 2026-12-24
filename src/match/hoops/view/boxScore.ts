// src/match/hoops/view/boxScore.ts — the box score (spec §13): a line for each of the
// twenty and a total for each side, as a pure model and a tab on the full-time card.
import { el } from '../../../ui/dom';
import type { Side } from '../court';
import type { PlayerLine } from '../totals';
import type { CardTab, FullTime } from './cardTab';
import { SIDE_CSS, SIDE_INK } from './scoreboard';

type Sums = Omit<PlayerLine, 'id' | 'side'>;

/** The columns after the minutes: the head, what it stands for, and how to read it off a line. */
const COLUMNS: readonly { head: string; words: string; of: (l: Sums) => string }[] = [
  { head: 'PTS', words: 'points', of: (l) => String(l.points) },
  { head: 'FG', words: 'shots made/taken', of: (l) => `${l.shotsMade}/${l.shotsTaken}` },
  { head: '3PT', words: 'threes', of: (l) => `${l.threesMade}/${l.threesTaken}` },
  { head: 'FT', words: 'free throws', of: (l) => `${l.freeMade}/${l.freeTaken}` },
  { head: 'REB', words: 'rebounds', of: (l) => String(l.rebounds) },
  { head: 'AST', words: 'assists', of: (l) => String(l.assists) },
  { head: 'STL', words: 'steals', of: (l) => String(l.steals) },
  { head: 'BLK', words: 'blocks', of: (l) => String(l.blocks) },
  { head: 'TO', words: 'turnovers', of: (l) => String(l.turnovers) },
  { head: 'PF', words: 'fouls', of: (l) => String(l.fouls) },
];
/** `MIN`, then the columns. */
export const BOX_HEADS: readonly string[] = ['MIN', ...COLUMNS.map((c) => c.head)];
const KEY = `MIN minutes, ${COLUMNS.map((c) => `${c.head} ${c.words}`).join(', ')}. ★ player of the match. Fouls in red: fouled out.`;

export interface BoxRow {
  num: number;
  name: string;
  starter: boolean;
  /** Player of the match; fouled out. */
  best: boolean;
  out: boolean;
  /** One for each of BOX_HEADS; none for a man who never got on. */
  cells: string[];
}
export interface BoxSide {
  side: Side;
  team: string;
  /** The five starters, then the bench. */
  rows: BoxRow[];
  /** The side's total under each head; no minutes. */
  total: string[];
}

/** Time on the floor, `6:24`. */
export function minutesText(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Lines added together: the side's row is its players' and nothing else. */
export function sumLines(lines: readonly PlayerLine[]): Sums {
  const out: Sums = { points: 0, shotsMade: 0, shotsTaken: 0, threesMade: 0, threesTaken: 0, freeMade: 0, freeTaken: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 };
  for (const l of lines) for (const k of Object.keys(out) as (keyof Sums)[]) out[k] += l[k];
  return out;
}

export function boxScore(ft: Pick<FullTime, 'snap' | 'lines' | 'best'>): BoxSide[] {
  return (['home', 'away'] as const).map((side) => ({
    side,
    team: ft.snap.teams[side],
    rows: ft.snap.men
      .filter((m) => m.side === side)
      .map((m, i) => ({
        num: m.num,
        name: m.name,
        starter: i < 5,
        best: m.id === ft.best.id,
        out: m.out,
        cells: m.played > 0 ? [minutesText(m.played), ...COLUMNS.map((c) => c.of(ft.lines[m.id]!))] : [],
      })),
    total: ['', ...COLUMNS.map((c) => c.of(sumLines(ft.lines.filter((l) => l.side === side))))],
  }));
}

function sideTable(b: BoxSide): HTMLElement {
  const cells = (list: readonly string[]): HTMLElement[] => list.map((text) => el('td', { text }));
  const row = (r: BoxRow): HTMLElement => {
    const name = el('th', { attrs: { scope: 'row' } }, el('span', { class: 'hx-num', text: String(r.num) }), ` ${r.best ? '★ ' : ''}${r.name}`);
    const tr = el('tr', {}, name, ...(r.cells.length ? cells(r.cells) : [el('td', { class: 'hx-dnp', text: 'did not play', attrs: { colspan: String(BOX_HEADS.length) } })]));
    tr.toggleAttribute('data-best', r.best);
    tr.toggleAttribute('data-out', r.out);
    tr.toggleAttribute('data-bench', !r.starter);
    return tr;
  };
  return el(
    'table',
    { class: `hx-box hx-${b.side}` },
    el('thead', {}, el('tr', {}, ...[b.team, ...BOX_HEADS].map((text) => el('th', { text, attrs: { scope: 'col' } })))),
    el('tbody', {}, ...b.rows.map(row)),
    el('tfoot', {}, el('tr', {}, el('th', { text: 'Team', attrs: { scope: 'row' } }), ...cells(b.total))),
  );
}

export const boxScoreTab: CardTab = {
  label: 'Players',
  draw: (ft) => el('div', {}, ...boxScore(ft).map(sideTable), el('div', { class: 'hx-key', text: KEY })),
  css: `
.hx-box { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px; margin-bottom: 6px; }
.hx-box th, .hx-box td { padding: 1px 2px; text-align: right; white-space: nowrap; font-weight: 400; }
.hx-box tr > :nth-child(4), .hx-box tr > :nth-child(5), .hx-box tr > :nth-child(6) { padding-left: 6px; }
.hx-box th:first-child { width: 100%; max-width: 0; overflow: hidden; text-overflow: ellipsis; text-align: left; }
.hx-box thead th { position: sticky; top: 0; background: #1a2340; color: #c9d1ea; }
.hx-box thead th:first-child { color: #fff; font-weight: 700; padding-left: 6px; }
.hx-home thead th:first-child { background: ${SIDE_CSS.home}; color: ${SIDE_INK.home}; }
.hx-away thead th:first-child { background: ${SIDE_CSS.away}; color: ${SIDE_INK.away}; }
.hx-box tbody th, .hx-box tbody td { border-top: 1px solid #26304f; }
.hx-box tr:not([data-bench]) + tr[data-bench] > * { border-top-color: #8a96b8; }
.hx-box td:nth-child(3), .hx-box tfoot th, .hx-box tfoot td { font-weight: 700; }
.hx-box tfoot th, .hx-box tfoot td { border-top: 2px solid #8a96b8; }
.hx-box tr[data-best] > * { color: #ffe14d; }
.hx-box tr[data-out] td:last-child { color: #ff8a80; font-weight: 700; }
.hx-num { display: inline-block; min-width: 1.2em; color: #aab4d0; text-align: right; }
.hx-box .hx-dnp { text-align: center; color: #aab4d0; }
.hx-key { color: #aab4d0; font-size: 12px; }`,
};
