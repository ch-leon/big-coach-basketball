// src/ui/matchParts.ts — what the full-time card and the match report share: the two sides'
// colours in the match just shown, and the split-bar stats table.
import { el } from './dom';

/** The colours the two sides wore in the match on screen, for the report's stripes and bars. */
let lastColours: { homeId: string; awayId: string; home: string; away: string } | null = null;

export function setMatchColours(c: { homeId: string; awayId: string; home: string; away: string }): void {
  lastColours = c;
}

/** The colours `homeId` and `awayId` wore in the match just shown, or the design's home/away colours. */
export function matchColours(homeId: string, awayId: string): { home: string; away: string } {
  const c = lastColours;
  return c && c.homeId === homeId && c.awayId === awayId ? { home: c.home, away: c.away } : { home: 'var(--nrl-home)', away: 'var(--nrl-away)' };
}

/** Readable text colour (black or white) on a team colour background. */
export function inkFor(hex: string): '#000' | '#fff' {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#fff';
  let h = m[1]!;
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
  const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.4 ? '#000' : '#fff';
}

/** The home share (0–100) of a stat row's split bar: the leading numbers of "54%", "312", "4/6"; 50 when both are nothing. */
export function statSplit(home: string, away: string): number {
  const n = (s: string): number => {
    const m = /\d+(\.\d+)?/.exec(s);
    return m ? Number(m[0]) : 0;
  };
  const h = n(home);
  const a = n(away);
  return h + a > 0 ? Math.round((h / (h + a)) * 100) : 50;
}

/** One stat line, home value · label · away value (the report's rows have this shape). */
export interface StatRow {
  label: string;
  home: string;
  away: string;
}

/**
 * The stats column (3t, and the score bug's stats in 3m): a head row with both
 * codes, then a 34px row per stat with a 4px split bar in the sides' colours.
 */
export function statTable(rows: readonly StatRow[], heads: readonly [string, string], colours: { home: string; away: string }): HTMLElement {
  const table = el('div', { class: 'nrl-mo-stattable' }, el('div', { class: 'nrl-mo-stathead' }, el('span', { text: heads[0] }), el('span', { text: 'Match stats' }), el('span', { text: heads[1] })));
  for (const r of rows) {
    const h = el('i');
    h.style.width = `${statSplit(r.home, r.away)}%`;
    h.style.background = colours.home;
    const a = el('i');
    a.style.background = colours.away;
    table.append(
      el('div', { class: 'nrl-mo-statrow' },
        el('span', { class: 'nrl-mo-stat-h', text: r.home }),
        el('span', { class: 'nrl-mo-stat-mid' }, el('span', { class: 'nrl-mo-stat-label', text: r.label }), el('span', { class: 'nrl-mo-stat-bar' }, h, a)),
        el('span', { class: 'nrl-mo-stat-a', text: r.away })),
    );
  }
  return table;
}

export const MATCH_PARTS_CSS = `
.nrl-mo-stattable { display: flex; flex-direction: column; }
.nrl-mo-stathead, .nrl-mo-statrow { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; align-items: center; gap: 8px; }
.nrl-mo-stathead { height: 22px; font-family: var(--nrl-f-label); font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-mo-stathead > :nth-child(2) { text-align: center; }
.nrl-mo-stathead > :last-child, .nrl-mo-stat-a { text-align: right; }
.nrl-mo-statrow { height: 34px; border-top: 1px solid var(--nrl-button); font-family: var(--nrl-f-num); font-size: 0.8125rem; font-variant-numeric: tabular-nums; }
.nrl-mo-stat-h { font-weight: 600; }
.nrl-mo-stat-mid { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.nrl-mo-stat-label { font-family: var(--nrl-f-body); font-size: 0.75rem; color: var(--nrl-text-2); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-mo-stat-bar { display: flex; height: 4px; border-radius: 2px; overflow: hidden; background: var(--nrl-line); }
.nrl-mo-stat-bar > i { display: block; height: 100%; }
.nrl-mo-stat-bar > i:last-child { flex: 1 1 auto; }
`;
