// src/ui/clubLoop.ts — the club loop's currencies on screen (#965,
// docs/specs/club-loop-stage-1.md): each one's label and icon, a balance, and a
// price. Drills spend Protein and Electrolytes, so the bank beside them shows those
// two; Stage 2's Supporters screen shows Snags (#987). The icons are drawn in code
// like the rest of the art.
import { drawGearIcon } from '../art/gearIcons';
import { encodeCanvas } from '../art/portrait';
import { gearDef, type GearId } from '../data/gear';
import { CURRENCY_LABEL, type ClubCurrency } from '../data/facility';
import { el } from './dom';

/** The currencies drills spend, shown in the bank beside them. Snags show on the Supporters screen. */
export const SHOWN_CURRENCIES = ['electrolytes', 'smarts'] as const satisfies readonly ClubCurrency[];
export type ShownCurrency = typeof SHOWN_CURRENCIES[number];
/** Every club loop currency, each with its icon. */
export const LOOP_CURRENCIES = ['electrolytes', 'smarts', 'snags'] as const satisfies readonly ClubCurrency[];

export type Resource = ClubCurrency | 'cash';

// 8×10 pixel grids, including the protein tub and coin from the motion reference.
const ICON_GRID: Readonly<Record<Resource, readonly string[]>> = {
  cash: ['..aaaa..', '.abccba.', 'abcddcba', 'abdbbdba', 'abbdbbba', 'abbbdbba', 'abdbbdba', 'abbddbba', '.abbbba.', '..aaaa..'],
  electrolytes: ['..aaaa..', '.abbbba.', '.acccca.', 'adddddda', 'adeeeeda', 'affffffa', 'afeffefa', 'agggggga', 'adddddda', '.aaaaaa.'],
  smarts: [
    '..oooo..',
    '.ohhhho.',
    '.obbbbo.',
    '.obbsbo.',
    '.obssbo.',
    '.osssso.',
    '.obssbo.',
    '.obsbbo.',
    '.obbbbo.',
    '..oooo..',
  ],
  // A sausage in a folded slice of white bread, mustard across it.
  snags: [
    '........',
    '........',
    '.oooooo.',
    'obhhhhbo',
    'osssssso',
    'osmsmsso',
    'osssssso',
    'obbbbbbo',
    '.oooooo.',
    '........',
  ],
};
const ICON_FILL: Readonly<Record<Resource, Readonly<Record<string, string>>>> = {
  cash: { a: '#0b1220', b: '#ffd23f', c: '#fff6c8', d: '#c99a1e' },
  electrolytes: { a: '#0b1220', b: '#8a5a3b', c: '#6b4228', d: '#fff4f0', e: '#ffffff', f: '#ff5a4f', g: '#c23a33' },
  smarts: { o: '#0b1220', b: '#14c38e', h: '#c8f7e6', s: '#ffd23f' },
  snags: { o: '#0b1220', b: '#f1d9a8', h: '#fff4dc', s: '#b5532f', m: '#ffd23f' },
};

function pixelIcon(grid: readonly string[], fill: Readonly<Record<string, string>>): string {
  return `<svg viewBox="0 0 ${grid[0]!.length} ${grid.length}" shape-rendering="crispEdges" aria-hidden="true">${grid.flatMap((row, y) => [...row].flatMap((cell, x) =>
    fill[cell] ? [`<rect x="${x}" y="${y}" width="1" height="1" fill="${fill[cell]}"/>`] : [])).join('')}</svg>`;
}

/** The currency's pixel icon as inline SVG markup, built once from its grid. */
const ICON_SVG: Record<Resource, string> = {
  cash: pixelIcon(ICON_GRID.cash, ICON_FILL.cash),
  electrolytes: pixelIcon(ICON_GRID.electrolytes, ICON_FILL.electrolytes),
  smarts: pixelIcon(ICON_GRID.smarts, ICON_FILL.smarts),
  snags: pixelIcon(ICON_GRID.snags, ICON_FILL.snags),
};

const gearImages = new Map<string, string>();

/** A named badge when it stands alone on a wearer, silent next to the item name. */
export function gearIcon(id: GearId, opts: { locked?: boolean; label?: boolean; size?: 16 | 48 } = {}): HTMLElement {
  ensureLoopStyles();
  const size = opts.size ?? 16;
  const key = `${id}:${size}:${!!opts.locked}`;
  let src = gearImages.get(key);
  if (src === undefined) {
    src = encodeCanvas(drawGearIcon(id, size, opts.locked));
    gearImages.set(key, src);
  }
  const name = gearDef(id).name;
  return el('img', {
    class: 'nrl-gear-icon',
    attrs: {
      src, width: String(size), height: String(size), draggable: 'false', 'data-gear-icon': id,
      ...(opts.label
        ? { alt: `Wearing ${name}`, title: name, 'data-worn-gear': id }
        : { alt: '', 'aria-hidden': 'true' }),
    },
  });
}

/** The currency's pixel icon, decorative (its label always sits beside it). */
export function currencyIcon(currency: Resource): HTMLElement {
  ensureLoopStyles();
  return el('span', { class: `nrl-loop-icon nrl-loop-icon-${currency}`, html: ICON_SVG[currency], attrs: { 'aria-hidden': 'true' } });
}

/** "12 Protein" with its icon, for a balance, a price or a week's production. */
export function currencyAmount(currency: ClubCurrency, amount: number, opts: { suffix?: string; attr?: string; was?: number | null } = {}): HTMLElement {
  const was = opts.was ?? null;
  return el('span', { class: 'nrl-loop-amount', attrs: { 'data-currency': currency, ...(opts.attr ? { [opts.attr]: '' } : {}), ...(was === null ? {} : { 'data-loop-was': String(was) }) } },
    currencyIcon(currency),
    // A sponsor's perk changed the figure (#1021): the usual one struck through, then the new one.
    ...(was === null ? [] : [el('s', { class: 'nrl-loop-was', text: String(was), attrs: { 'aria-label': `Usually ${was}` } }), ' ']),
    el('span', { class: 'nrl-num', text: String(amount) }),
    el('span', { class: 'nrl-loop-label', text: ` ${CURRENCY_LABEL[currency]}${opts.suffix ?? ''}` }));
}

/** The two balances side by side. */
export function balanceRow(balance: Readonly<Record<ClubCurrency, number>>): HTMLElement {
  return el('span', { class: 'nrl-loop-balance', attrs: { 'data-loop-balance': '' } },
    ...SHOWN_CURRENCIES.map(c => currencyAmount(c, balance[c])));
}

const LOOP_STYLE_ID = 'nrl-loop-styles';
export function ensureLoopStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(LOOP_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = LOOP_STYLE_ID;
  style.textContent = LOOP_CSS;
  document.head.appendChild(style);
}

export const LOOP_CSS = `
.nrl-loop-icon { display: inline-flex; width: 0.8em; height: 1em; flex: 0 0 auto; vertical-align: -0.15em; }
.nrl-gear-icon { image-rendering: pixelated; flex: none; vertical-align: middle; }
.nrl-gear-icon[width="16"] { width: max(16px, 1.15em); height: auto; margin-inline-end: .25em; }
.nrl-row-who > .nrl-gear-icon { margin-inline-end: 0; }
.nrl-loop-icon svg { width: 100%; height: 100%; display: block; }
.nrl-loop-amount { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
/* The usual figure, where a sponsor's perk changed it (#1021). */
.nrl-loop-was { font-family: var(--nrl-f-num); font-variant-numeric: tabular-nums; font-weight: 400; color: var(--nrl-muted, inherit); opacity: 0.7; text-decoration: line-through; }
.nrl-loop-balance { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
/* Squad's ⋯: Drills across the tray, the bank beside it. */
.nrl-squad-more-tray > .nrl-btn.nrl-squad-drills { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 10px; white-space: normal; }
.nrl-squad-more-tray > [data-squad-kit-bag] { grid-column: 1 / -1; }
.nrl-squad-drills .nrl-loop-balance, .nrl-squad-drills .nrl-squad-missions-note { font-family: var(--nrl-f-body); font-size: 0.75rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--nrl-text-2); }
`;
