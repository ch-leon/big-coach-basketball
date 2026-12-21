// src/ui/screens/whatWonIt.ts — "What won it" on the match report (#1585, docs/specs/specials.md,
// Full time). Up to three rows, each a small card, a verdict and a line from Mick, in this order:
//   1. a special that came off (the coach's own call first),
//   2. the trait credited with the most events,
//   3. a lent trait shown with its gear — waits for #1583 (gear reaches the match); nothing here fakes it.
// A rival's special that came off is "What cost it", the same shape. With nothing to show there is no
// section at all. View only: the rows are read off `MatchResult.whatWon` (match/league/whatWon.ts),
// so a match resumed mid-way gives the rows an uninterrupted one does.
import { SPECIALS_BY_ID, TRAIT_LINES, specialLine } from '../../data/specials';
import { TRAITS, ROMAN, traitOfLabel, type TraitLevel } from '../../data/traits';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import type { MatchResult, RosterEntry, SpecialRecord, TeamSheet, TraitCredit, WhatWon } from '../../sim/events';
import { matchActors, matchSideActors } from '../../sim/matchActors';
import { sheetPortrait } from '../../match/view/specialCard';
import { surnameOf } from '../../match/view/popups';
import { cyrb53 } from '../../utils/hash';
import { PLAYER_ID } from '../../systems/fixtures';
import { el } from '../dom';

type Side = 'home' | 'away';

/** The most rows a section shows (the spec's three: special, trait, lent gear). */
export const WON_ROWS_MAX = 3;

export interface WonRow {
  kind: 'special' | 'trait';
  side: Side;
  /** The player's name as the sheet has it. */
  name: string;
  playerId?: string;
  /** "Posts charge", for a special. */
  move?: string;
  /** The trait and its level as the sim announced it: "Wrecking Ball II". */
  trait: string;
  level: TraitLevel;
  /** "Came off · your call", "Fired 9 times". */
  verdict: string;
  /** One line from Mick. */
  line: string;
  /** His club's colours, for the card's frame. */
  colors: readonly [string, string];
  /** His face in his club's kit, or '' where the art can't be drawn. */
  face: string;
}

export interface WhatWonIt {
  /** "What won it": the player's side. */
  won: WonRow[];
  /** "What cost it": a rival's special that came off. */
  cost: WonRow[];
}

export interface WonItContext {
  ids: { home: string; away: string };
  /** The kick-off sheets, when the report has them: levels, colours and faces come from here. */
  sheets?: { home: TeamSheet; away: TeamSheet };
}

type Source = (w: WhatWon, mine: Side, ctx: WonItContext, shown: readonly WonRow[]) => WonRow | null;

const NEUTRAL: readonly [string, string] = ['#3a4660', '#1d2538'];

/** A stable number for choosing Mick's line: the same record picks the same line on every build of the report. */
const pickOf = (...parts: string[]): number => parseInt(cyrb53(parts.join('|')).slice(0, 8), 16);

function look(ctx: WonItContext, side: Side, mine: Side, actor: RosterEntry | undefined): Pick<WonRow, 'colors' | 'face'> {
  const sheet = ctx.sheets?.[side];
  return {
    colors: sheet?.colors ?? (side === mine ? DEFAULT_PLAYER_COLORS : NEUTRAL),
    face: sheet && actor ? sheetPortrait(sheet, actor.id, actor.name) : '',
  };
}

function sheetActor(ctx: WonItContext, side: Side, event: Pick<SpecialRecord, 'player' | 'playerId'>): RosterEntry | undefined {
  const sheet = ctx.sheets?.[side];
  return sheet && matchActors(sheet)({ ...event, teamId: ctx.ids[side] });
}

/** One special that came off for `side`: the coach's call first, then whichever fired first. One row, not one per firing. */
function specialRow(w: WhatWon, side: Side, mine: Side, ctx: WonItContext, cost: boolean): WonRow | null {
  const off = w.specials.filter((s) => s.side === side && s.cameOff);
  const s: SpecialRecord | undefined = off.find((x) => x.byCoach) ?? off[0];
  if (!s) return null;
  const def = SPECIALS_BY_ID[s.special];
  const actor = sheetActor(ctx, side, s);
  const playerId = s.playerId ?? actor?.id;
  const level = actor?.traits?.find((t) => t.id === def.trait)?.level ?? def.minLevel;
  const who = cost ? 'Came off' : s.byCoach ? 'Came off · your call' : 'Came off · called it himself';
  return {
    kind: 'special', side, name: s.player, ...(playerId === undefined ? {} : { playerId }), move: def.name,
    trait: `${TRAITS[def.trait].name} ${ROMAN[level as TraitLevel]}`, level: level as TraitLevel,
    verdict: who,
    line: specialLine(cost ? def.lines.cost : def.lines.cameOff, surnameOf(s.player), pickOf(side, s.player, s.special)),
    ...look(ctx, side, mine, actor),
  };
}

/** The player's side's trait with the most credited events; the earlier on a tie. Not one already shown as a special. */
const topTrait: Source = (w, mine, ctx, shown) => {
  const identify = matchSideActors(ctx.sheets?.[mine]);
  const taken = new Set(shown.flatMap(r => {
    const actor = identify({ player: r.name, playerId: r.playerId });
    return r.kind === 'special' && actor ? [JSON.stringify([actor.key, traitOfLabel(r.trait)?.id])] : [];
  }));
  let best: TraitCredit | null = null;
  for (const c of w.traits) {
    if (c.side !== mine) continue;
    const actor = identify(c);
    if (actor && taken.has(JSON.stringify([actor.key, traitOfLabel(c.trait)?.id]))) continue;
    if (!best || c.count > best.count) best = c;
  }
  const t = best && traitOfLabel(best.trait);
  if (!best || !t) return null;
  const pool = TRAIT_LINES[t.id];
  return {
    kind: 'trait', side: mine, name: best.player, trait: best.trait, level: t.level,
    verdict: best.count === 1 ? 'Fired once' : `Fired ${best.count} times`,
    line: pool?.length ? specialLine(pool, surnameOf(best.player), pickOf(mine, best.player, best.trait)) : '',
    ...look(ctx, mine, mine, sheetActor(ctx, mine, best)),
  };
};

/**
 * The player's side's rows, in order. Room for a third kind: a lent trait shown with its gear
 * is a source that goes on the end of this list once #1583 puts gear in the match.
 */
const WON_SOURCES: readonly Source[] = [
  (w, mine, ctx) => specialRow(w, mine, mine, ctx, false),
  topTrait,
];

/** The side the report is for: the player's club, else home. */
const mineSide = (ids: WonItContext['ids']): Side => (ids.home === PLAYER_ID ? 'home' : ids.away === PLAYER_ID ? 'away' : 'home');

/** What won it and what cost it, or undefined when there is nothing to show. */
export function buildWhatWonIt(whatWon: MatchResult['whatWon'], ctx: WonItContext): WhatWonIt | undefined {
  if (!whatWon) return undefined;
  const mine = mineSide(ctx.ids);
  const won: WonRow[] = [];
  for (const source of WON_SOURCES) {
    const row = source(whatWon, mine, ctx, won);
    if (row) won.push(row);
  }
  const rival: Side = mine === 'home' ? 'away' : 'home';
  const lost = specialRow(whatWon, rival, mine, ctx, true);
  const out = { won: won.slice(0, WON_ROWS_MAX), cost: lost ? [lost].slice(0, WON_ROWS_MAX) : [] };
  return out.won.length || out.cost.length ? out : undefined;
}

// ── On screen ───────────────────────────────────────────────────────────────────

function rowEl(r: WonRow): HTMLElement {
  const face = r.face
    ? el('img', { class: 'nrl-won-face', attrs: { src: r.face, alt: '' } })
    : el('span', { class: 'nrl-won-face nrl-won-face-blank', attrs: { 'aria-hidden': 'true' } });
  const row = el('div', { class: 'nrl-won-row', attrs: { 'data-won-kind': r.kind, 'data-won-side': r.side } },
    el('span', { class: 'nrl-won-card' }, face),
    el('span', { class: 'nrl-won-body' },
      // The name and his move share a line, so a row stays short on a phone held sideways.
      el('span', { class: 'nrl-won-head' },
        el('span', { class: 'nrl-won-name' }, el('bdi', { text: r.name })),
        el('span', { class: 'nrl-won-move', text: r.move ? `${r.move} · ${r.trait}` : r.trait })),
      el('span', { class: 'nrl-won-verdict', text: r.verdict }),
      ...(r.line ? [el('q', { class: 'nrl-won-line', text: r.line })] : [])));
  row.style.setProperty('--won-a', r.colors[0]);
  row.style.setProperty('--won-b', r.colors[1]);
  return row;
}

/** The section: "What won it" then "What cost it", each only when it has rows. Null when neither does. */
export function whatWonItEl(w: WhatWonIt | undefined): HTMLElement | null {
  if (!w || (!w.won.length && !w.cost.length)) return null;
  const block = (title: string, rows: WonRow[], attr: string): HTMLElement[] => rows.length
    ? [el('h3', { class: 'nrl-won-title', text: title, attrs: { [attr]: '' } }), ...rows.map(rowEl)] : [];
  return el('section', { class: 'nrl-won', attrs: { 'data-what-won-it': '' } },
    ...block('What won it', w.won, 'data-won-won'), ...block('What cost it', w.cost, 'data-won-cost'));
}

export const WON_IT_CSS = `
.nrl-won { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; }
.nrl-won-title { margin: 2px 0 0; font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-won-row {
  display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 10px; align-items: center; box-sizing: border-box;
  padding: 8px 10px 8px 8px; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); color: var(--nrl-text-2);
}
.nrl-won-card { display: flex; width: 40px; height: 44px; border-radius: 8px; overflow: hidden; background: var(--won-a, #3a4660); border: 2px solid var(--won-a, #3a4660); box-shadow: inset 0 -3px 0 var(--won-b, #1d2538); }
.nrl-won-face { width: 100%; height: 100%; object-fit: cover; image-rendering: pixelated; }
.nrl-won-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; overflow-wrap: anywhere; }
.nrl-won-head { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px; min-width: 0; }
.nrl-won-name { font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-won-move { font-size: 0.6875rem; color: var(--nrl-muted); }
.nrl-won-verdict { font-size: 0.75rem; font-weight: 700; color: var(--nrl-accent); }
.nrl-won-line { font-size: 0.75rem; font-style: italic; line-height: 1.3; color: var(--nrl-text); quotes: '“' '”'; }
.nrl-won-title[data-won-cost] ~ .nrl-won-row .nrl-won-verdict { color: var(--nrl-neg, #ff6b6b); }
`;
