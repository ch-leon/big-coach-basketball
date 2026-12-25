// Shared player tables, trait chips and the Squad/Recruit sheet styling.
import { bus } from '../core/events';
import type { Player, TraitInstance } from '../core/state';
import { POSITION_SHORT, positionLabel } from '../data/player';
import { IMPORT_SPOTS } from '../data/imports';
import { TRAITS, traitLabel, traitTier, traitTierLabel } from '../data/traits';
import { tierFrameImage } from './cards/tierFrames';
import { el, ensureStyles } from './dom';

const STYLE_ID = 'nrl-player-table-styles';

export function ensurePlayerTableStyles(): HTMLElement {
  ensureStyles();
  const existing = document.getElementById(STYLE_ID);
  if (existing) return existing;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = PLAYER_TABLE_CSS;
  document.head.appendChild(style);
  return style;
}

const PLAYER_TABLE_CSS = `
/* The header row (3d, 3e, 3g): Squad's segments, a summary line, the tools on the right. */
.nrl-sq .nrl-screen-head { gap: 10px; margin-bottom: 6px; }
/* The summary gives way (ellipsis, or two lines on a narrow phone); the segments and the tools never do. */
.nrl-sq .nrl-screen-titles { align-items: center; flex: 1 1 auto; }
.nrl-sq .nrl-screen-tools { flex: 0 0 auto; max-width: 60%; }
@media (max-width: 760px) {
  .nrl-sq .nrl-screen-sub { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: 0.75rem; line-height: 1.3; }
  .nrl-sq-tabs > .nrl-btn { padding: 0 10px; font-size: 0.9375rem; }
  .nrl-sq .nrl-screen-tools > .nrl-btn { padding: 0 10px; font-size: 0.875rem; }
}
.nrl-sq-tabs > .nrl-btn { padding: 0 14px; }
.nrl-sq .nrl-screen-tools > .nrl-btn { min-height: 38px; padding: 0 12px; border-radius: 8px; font-size: 0.9375rem; }
@media (pointer: coarse) { .nrl-sq .nrl-screen-tools > .nrl-btn { min-height: 44px; } }
/* A table in a sheet: a column-head row that holds still, and rows that scroll. */
.nrl-grid-head {
  flex: 0 0 auto;
  display: grid;
  align-items: center;
  height: 22px;
  font-family: var(--nrl-f-label);
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--nrl-muted);
  white-space: nowrap;
}
.nrl-grid-head > *, .nrl-row > * { min-width: 0; }
.nrl-grid-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 0; padding-bottom: 0; }
.nrl-row {
  pointer-events: auto;
  display: grid;
  align-items: center;
  min-height: 30px;
  border-top: 1px solid var(--nrl-button);
  font-size: 0.8125rem;
  color: var(--nrl-text);
  white-space: nowrap;
}
/* 956×330: the segments' track hugs its 44px buttons, the gaps close up and the column heads are 20, so four rows show (dom.ts). */
@media (max-height: 340px) {
  .nrl-sq .nrl-screen-head { margin-bottom: 4px; }
  .nrl-seg.nrl-sq-tabs { padding: 0; }
  .nrl-grid-head { height: 20px; }
}
.nrl-row.nrl-card-open { cursor: pointer; }
@media (hover: hover) and (pointer: fine) { .nrl-row.nrl-card-open:hover { background: rgba(255, 255, 255, 0.04); } }
.nrl-row.nrl-card-open:active { background: rgba(255, 255, 255, 0.04); }
.nrl-card-open:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: -2px; }
/* Tappable rows are a finger tall on a touch screen. */
@media (pointer: coarse) { .nrl-row.nrl-card-open { min-height: 44px; } }
/* The name, then a knock or a ban in red, then the traits as chips. The name keeps its width (#614: the
   list is where players are told apart); the chips give way, folding into "+n" (traitChips, fitChips). */
.nrl-row-who { display: flex; align-items: center; gap: 6px; overflow: hidden; padding-right: 6px; }
.nrl-row-name { flex: 0 0 auto; max-width: 100%; font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
/* A name too long for its dot, its note and the "+n" beside it gives them the room. */
.nrl-row-who[data-tight] > .nrl-row-name { flex-shrink: 1; min-width: 3em; }
.nrl-row-note { flex: 0 0 auto; font-size: 0.6875rem; color: var(--nrl-neg); }
.nrl-row-dot { flex: 0 0 auto; width: 8px; height: 8px; border-radius: 4px; background: var(--nrl-alert); }
.nrl-chip {
  flex: 0 0 auto;
  font-family: var(--nrl-f-label);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 16px;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--nrl-button);
  color: var(--nrl-text-2);
  cursor: help;
}
.nrl-chip-bad { color: var(--nrl-neg); }
/* A trait chip wears its tier's frame (specials.md, Tiers): Common, Rare or Gold, the card design's tiers. */
.nrl-chip[data-tier] { border: 1px solid transparent; line-height: 14px; padding: 0 4px;
  background: linear-gradient(var(--nrl-button), var(--nrl-button)) padding-box, var(--nrl-chip-frame) border-box; }
${(['common', 'rare', 'gold'] as const).map((tier) =>
    `.nrl-chip[data-tier="${tier}"] { --nrl-chip-frame: ${tierFrameImage(tier)}; }`).join('\n')}
.nrl-chip[data-tier="gold"]:not(.nrl-chip-bad) { color: #f2c14e; }
.nrl-chip-import { background: #1f5f8b; color: #fff; }
.nrl-row-pos { font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 600; }
.nrl-row .nrl-num { font-weight: 500; }
.nrl-row .nrl-row-ovr { font-weight: 600; }
/* #600: the rating ("4½★ 76") ends on one line down its column, a clear gap before the next; so does its head. */
.nrl-grid-head > .nrl-col-ovr, .nrl-row > .nrl-row-ovr { text-align: right; padding-right: 0.625rem; }
.nrl-row-dim { color: var(--nrl-text-2); font-size: 0.75rem; }
.nrl-row-attn { color: var(--nrl-accent); }
.nrl-row-bad { color: var(--nrl-neg); }
/* The ▾ menus (sort, training): a tray under their button, over the table. */
.nrl-pop {
  position: absolute;
  overflow-y: auto;
  overscroll-behavior: contain;
  z-index: 5;
  display: grid;
  gap: 4px;
  padding: 6px;
  background: var(--nrl-raised);
  border-radius: 12px;
  box-shadow: var(--nrl-shadow-tray);
  max-width: calc(100% - 28px);
  box-sizing: border-box;
}
.nrl-pop > .nrl-btn { min-height: 40px; border-radius: 8px; font-size: 0.9375rem; padding: 0 12px; text-align: left; }
@media (pointer: coarse) { .nrl-pop > .nrl-btn { min-height: 44px; } }
.nrl-pop-note { grid-column: 1 / -1; font-size: 0.75rem; line-height: 1.35; color: var(--nrl-text-2); padding: 2px 4px 0; white-space: normal; }
`;

// ── Formatting helpers ──────────────────────────────────────────────────────

/**
 * Badge label + tooltip for a levelled trait (BAK-208 §3): its full name (#349 S3) and its tier
 * (specials.md, Tiers: "Jets III · Gold"). Traits with a downside render in a warning tint.
 */
export function traitBadge(t: TraitInstance): { label: string; tip: string; bad: boolean; tier: 'common' | 'rare' | 'gold' } {
  const def = TRAITS[t.id];
  return { label: traitLabel(t), tip: `${traitLabel(t)} · ${traitTierLabel(t.level)}: ${def.blurb}`, bad: def.bad ?? false, tier: traitTier(t.level) };
}

/** The most trait chips a row shows (#614); the rest fold into a "+n" chip. */
export const CHIPS_SHOWN = 2;

/** A row's traits in two: the first `room` to show as chips, and the rest for the "+n" chip (#614). Pure. */
export function foldTraits<T>(traits: readonly T[], room: number = CHIPS_SHOWN): { shown: T[]; folded: T[] } {
  const n = Math.max(0, Math.min(room, traits.length));
  return { shown: traits.slice(0, n), folded: traits.slice(n) };
}

/**
 * The "+n" chip (#614): "+2", and the folded traits by name for its tip, its toast and a screen
 * reader ("2 more traits: …"; with no chip showing beside it, "4 traits: …"). Pure.
 */
export function moreTraits(folded: readonly string[], shown: number): { label: string; tip: string } {
  const n = folded.length;
  return { label: `+${n}`, tip: `${n} ${shown > 0 ? 'more ' : ''}trait${n === 1 ? '' : 's'}: ${folded.join(', ')}` };
}

/** Show the first `room` of a row's trait chips and fold the rest into `more`, red when one folded has a downside. */
function foldChips(chips: readonly HTMLElement[], more: HTMLElement, room: number): void {
  const { shown, folded } = foldTraits(chips, room);
  for (const c of shown) c.hidden = false;
  for (const c of folded) c.hidden = true;
  const { label, tip } = moreTraits(folded.map((c) => c.textContent ?? ''), shown.length);
  more.hidden = folded.length === 0;
  more.textContent = label;
  more.setAttribute('title', tip);
  more.setAttribute('aria-label', tip);
  more.classList.toggle('nrl-chip-bad', folded.some((c) => c.classList.contains('nrl-chip-bad')));
}

/**
 * A player's traits as chips; a tap on one says what it does (see {@link tableRow}).
 * {@link CHIPS_SHOWN} show; the rest are folded into the "+n" chip after them (#614),
 * so four traits do not squeeze the name out of its cell.
 */
export function traitChips(p: Player): HTMLElement[] {
  const chips = p.traits.filter((t) => t.id in TRAITS).map((t) => {
    const b = traitBadge(t);
    // Not a button: Chrome on Android snaps a tap near a button onto it, so a tap on
    // the name would read out the trait. The row's click handler tells them apart.
    return el('span', { class: `nrl-chip${b.bad ? ' nrl-chip-bad' : ''}`, text: b.label, attrs: { title: b.tip, 'data-trait': t.id, 'data-tier': b.tier } });
  });
  if (chips.length === 0) return chips;
  const more = el('span', { class: 'nrl-chip', attrs: { 'data-trait-more': '' } });
  foldChips(chips, more, CHIPS_SHOWN);
  return [...chips, more];
}

/** The mark an import wears wherever he is listed (docs/specs/basketball-recruiting.md §2). None for a local. The Squad list has no room for it beside a name: its summary line names them. */
export function importChip(p: Pick<Player, 'import'>): HTMLElement[] {
  return p.import ? [el('span', { class: 'nrl-chip nrl-chip-import', text: 'Import', attrs: { 'data-import': '', title: `An import: he takes one of a squad's ${IMPORT_SPOTS} import spots, and signs a season at a time` } })] : [];
}

/**
 * Fold the chips a row has no room for (#614). The name keeps its width, so beside a long name
 * or at a larger text size fewer than {@link CHIPS_SHOWN} fit: the last one showing joins the
 * "+n" rather than be cut off at the cell's edge (Squad) or wrap onto the next row (Recruit,
 * whose cell wraps). Every row is read, then the tight ones are written, so a pass costs one
 * layout; a row needs a pass for each chip it gives up. Call it once the rows are on the page.
 */
export function fitChips(list: HTMLElement): void {
  const cells = Array.from(list.querySelectorAll<HTMLElement>('.nrl-row-who'));
  if (cells.length === 0 || typeof getComputedStyle !== 'function') return; // no layout (the tests' DOM)
  const pad = parseFloat(getComputedStyle(cells[0]!).paddingRight) || 0;
  // Tight: what it shows runs past the cell's edge, or out of the foot of its row.
  const tight = (who: HTMLElement): boolean => {
    const right = who.getBoundingClientRect().right - pad + 0.5;
    const foot = who.parentElement!.getBoundingClientRect().bottom + 0.5;
    return Array.from(who.children).some((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 0 && (r.right > right || r.bottom > foot);
    });
  };
  for (let pass = 0; pass <= CHIPS_SHOWN; pass++) {
    const over = cells.filter(tight);
    if (over.length === 0) return;
    for (const who of over) {
      const chips = Array.from(who.querySelectorAll<HTMLElement>('[data-trait]'));
      const more = who.querySelector<HTMLElement>('[data-trait-more]');
      const showing = chips.filter((c) => !c.hidden).length;
      if (more && showing > 0) foldChips(chips, more, showing - 1);
      // Nothing left to fold: the name gives its dot, its note and the "+n" the room (the stylesheet).
      else who.setAttribute('data-tight', '');
    }
  }
}

/** The short position code a table shows: "FB", "SR". */
export function posShort(pos: string): string {
  return POSITION_SHORT[pos as keyof typeof POSITION_SHORT] ?? positionLabel(pos);
}

// ── Table rows ──────────────────────────────────────────────────────────────

/** A table's column heads (the grid columns come from the screen's CSS). */
export function gridHead(cols: readonly (string | [string, string])[]): HTMLElement {
  return el('div', { class: 'nrl-grid-head', attrs: { 'aria-hidden': 'true' } },
    ...cols.map((c) => (typeof c === 'string' ? el('span', { text: c }) : el('span', { class: c[1], text: c[0] }))));
}

/**
 * One player in a table row: the cells the screen passes in. Tapping the row
 * opens his page (N7, #185); a tap on a trait chip says what the trait does
 * (the "+n" chip: which traits it stands for), in the toast lane, instead. The
 * name cell carries .nrl-row-name.
 */
export function tableRow(p: Player, cells: Node[], onOpen: () => void): HTMLElement {
  const row = el('div', {
    class: 'nrl-row nrl-card-open',
    attrs: { 'data-row-player': p.id, 'data-player-open': p.id, role: 'button', tabindex: '0', 'aria-label': `${p.name}: player page` },
  }, ...cells);
  row.addEventListener('click', (e) => {
    const trait = e.target instanceof Element ? e.target.closest('[data-trait], [data-trait-more]') : null;
    if (trait) bus.emit('ui:notify', { text: trait.getAttribute('title') ?? '', kind: 'info' });
    else onOpen();
  });
  row.addEventListener('keydown', (e) => {
    if (e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(); }
  });
  return row;
}

/**
 * The name cell: name, an optional alert dot (#369: a contract ending, the
 * dock's dot leads here; `alert` is what it reads out), an optional note in red
 * (a knock, a ban), then chips.
 */
export function whoCell(name: string, note: string | null, chips: HTMLElement[], alert?: string): HTMLElement {
  return el('span', { class: 'nrl-row-who' },
    el('span', { class: 'nrl-row-name', text: name }),
    ...(alert ? [el('span', { class: 'nrl-row-dot', attrs: { title: alert, 'aria-label': alert, role: 'img', 'data-row-alert': '' } })] : []),
    ...(note ? [el('span', { class: 'nrl-row-note', text: note })] : []),
    ...chips);
}
