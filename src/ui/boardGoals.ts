// src/ui/boardGoals.ts — "The board wants" (#1379, docs/specs/club-dock.md rule 3): every
// board objective with how it stands and, on a tap, its detail; then board patience, Card
// Week strikes and, in Roguelite, the academy goal. One block, two homes: the top of
// SEASON ▸ Ladder (open from round 1) and CLUB ▸ Staff & Board's Board segment. Also the
// Staff & Board tile's status line, which names the worst goal.
// Each goal's state is objectiveRisk's, the read boardChip takes its worst from, and its
// words are boardObjectiveLine's, so the block, the tile and the week summary agree. No Phaser.

import { bus } from '../core/events';
import type { GameState, Objective } from '../core/state';
import { BOARD } from '../config';
import { FINALS_OBJECTIVE_CLAUSE, RISK_WORD, ladderStanding, objectiveRisk, type ObjectiveRisk } from '../systems/board';
import { runwayWeeks } from '../systems/runway';
import { strikeText } from '../systems/cardWeek';
import { academyGoalPinned } from '../core/rogueliteProfile';
import { ACADEMY_GOAL } from '../data/roguelite';
import { academyProgress } from '../systems/academyClub';
import { OPENING_GAMES, openingRecord, openingRecordText } from '../systems/perfectStart';
import { uiScreenLockReason } from '../labs/screenOverride';
import { fmtMoneyShort } from '../utils/money';
import { ordinal } from '../utils/ordinal';
import { boardChip, boardObjectiveLine, BOARD_SHORT, type BoardLine } from './seasonStatus';
import { el, ensureStyles } from './dom';
import type { NavStatus } from './nav';

/** A goal's state: its risk while the season runs, met or missed once the board has judged it. */
export type BoardGoalState = ObjectiveRisk | 'met' | 'missed';

/** The words on each state's chip. */
export const BOARD_GOAL_WORD: Readonly<Record<BoardGoalState, string>> = { ...RISK_WORD, met: 'Met', missed: 'Missed' };

/** One goal as the block shows it. */
export interface BoardGoal {
  objective: Objective;
  /** objectiveRisk's read: the one boardChip picks its worst from. */
  risk: ObjectiveRisk;
  state: BoardGoalState;
  /** The goal in a few words: the objective without its bracket ("Finish in the top 8"). */
  name: string;
  /** boardObjectiveLine's: the short detail ("You're 11th") and the spoken label. */
  line: BoardLine;
  /** The detail on a tap: where the club stands, in a sentence or two. */
  more: string;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "4 rounds left.", "1 round left.", "No rounds left." */
const roundsLeftText = (n: number): string => n ? `${plural(n, 'round')} left.` : 'No rounds left.';

/** The tap's detail: the facts behind the state, never a second risk read. */
function goalMore(state: GameState, o: Objective, runway: number | null): string {
  if (o.status === 'met') return 'Met. The board ticked this one off.';
  if (o.status === 'missed') return 'Missed. The board marked this one down.';
  switch (o.kind) {
    case 'finals': {
      const me = ladderStanding(state);
      const counts = `${FINALS_OBJECTIVE_CLAUSE.charAt(0).toUpperCase()}${FINALS_OBJECTIVE_CLAUSE.slice(1)} too.`;
      if (!me.rank) return `${roundsLeftText(me.roundsLeft)} ${counts}`;
      const line = me.rank <= o.target
        ? `You're ${ordinal(me.rank)} on ${plural(me.points, 'pt')}, inside the top ${o.target}.`
        : `You're ${ordinal(me.rank)} on ${plural(me.points, 'pt')}; ${ordinal(o.target)} has ${me.pointsAt(o.target)}.`;
      return `${line} ${roundsLeftText(me.roundsLeft)} ${counts}`;
    }
    case 'beatRival': {
      const rival = state.league.clubs.find((c) => c.id === o.rivalId)?.name ?? 'The rival';
      const me = ladderStanding(state);
      const them = o.rivalId ? ladderStanding(state, o.rivalId) : null;
      if (!me.rank || !them?.rank) return `${roundsLeftText(me.roundsLeft)} You need to finish above ${rival}.`;
      return `You're ${ordinal(me.rank)} on ${plural(me.points, 'pt')}; ${rival} ${them.rank === 1 ? 'top' : ordinal(them.rank)} on ${them.points}. ${roundsLeftText(me.roundsLeft)}`;
    }
    case 'solvent': {
      const want = o.target === 0 ? 'out of the red' : `on at least ${fmtMoneyShort(o.target)}`;
      const cash = runway === null ? "The money isn't going backwards." : `At this rate the cash lasts ${plural(Math.floor(runway), 'week')}.`;
      return `You have ${fmtMoneyShort(state.money)}; the board wants you ${want} at season's end. ${cash}`;
    }
    case 'build':
      return `You have ${state.facilities.length} of ${o.target} built. Build them from Club ▸ Build.`;
  }
}

/** The objective without its bracket: "Finish in the top 8 (the grand final…)" → "Finish in the top 8". */
function goalName(o: Objective): string {
  return o.text.replace(/\s*\([^)]*\)\s*$/, '') || o.text;
}

/**
 * Every board objective, in the board's order, with its state, words and detail. The risk is
 * objectiveRisk's at the money readout's runway, as boardChip reads it. Pure.
 */
export function boardGoals(state: GameState, runway: number | null = runwayWeeks(state)): BoardGoal[] {
  return state.objectives.map((o) => {
    const risk = objectiveRisk(o, state, runway);
    const judged: BoardGoalState | null = o.status === 'met' ? 'met' : o.status === 'missed' ? 'missed' : null;
    return { objective: o, risk, state: judged ?? risk, name: goalName(o), line: boardObjectiveLine(state, o, risk, runway), more: goalMore(state, o, runway) };
  });
}

/**
 * The Staff & Board tile's status line (club-dock.md rule 3): the worst goal and how it stands
 * ("Top 4 · at risk", in the attention style at risk or off track), from boardChip. All on track:
 * the one goal, or "All goals on track". No goals yet: board patience, as the tile said before.
 */
export function staffTileStatus(state: GameState, runway: number | null = runwayWeeks(state)): NavStatus {
  const chip = boardChip(state, runway);
  const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
  if (chip) return { text: `${cap(chip.short)} · ${RISK_WORD[chip.risk].toLowerCase()}`, attn: true };
  const goals = state.objectives;
  if (goals.length === 1) return { text: `${cap(BOARD_SHORT[goals[0]!.kind](goals[0]!.target))} · on track` };
  if (goals.length > 1) return { text: 'All goals on track' };
  const p = state.boardPatience;
  return { text: `Board patience ${p}/${BOARD.MAX_PATIENCE}`, attn: p <= 2 };
}

/**
 * The board in a few words for the League sheet's strip: the worst goal's state ("On track",
 * "1 at risk", "1 off track"), patience as a count for its pips, and the tone of the worst of the two.
 */
export function boardSummary(state: GameState, runway: number | null = runwayWeeks(state)): { text: string; tone: 'pos' | 'warn' | 'neg' | 'quiet'; patience: number; max: number } {
  const goals = boardGoals(state, runway);
  const p = state.boardPatience;
  const base = { patience: p, max: BOARD.MAX_PATIENCE };
  const count = (...s: BoardGoalState[]): number => goals.filter((g) => s.includes(g.state)).length;
  const bad = count('off-track', 'missed');
  const risky = count('at-risk');
  const low = p <= 2;
  if (bad) return { ...base, text: `${bad} off track`, tone: 'neg' };
  if (risky) return { ...base, text: `${risky} at risk`, tone: low ? 'neg' : 'warn' };
  if (goals.length) return { ...base, text: 'On track', tone: low ? 'neg' : 'pos' };
  return { ...base, text: 'No goals yet', tone: low ? 'neg' : 'quiet' };
}

/** The goals opened by a tap, by objective id: kept while the block is drawn again (a week, a hire). */
const opened = new Set<string>();

/** Where the block sits: the ladder links to Staff & Board once it is open; Staff & Board doesn't. */
export type BoardWantsHome = 'ladder' | 'staff';

/** One goal: a 44px row (name, short detail, state, ▸) that opens its detail in place. */
function goalRow(goal: BoardGoal, home: BoardWantsHome): HTMLElement {
  const o = goal.objective;
  const id = `nrl-board-goal-${home}-${o.id}`;
  const isOpen = opened.has(o.id);
  const detail = el('p', { class: 'nrl-board-goal-more', text: goal.more, attrs: { id, 'data-board-goal-more': '' } });
  detail.hidden = !isOpen;
  const go = el('span', { class: 'nrl-board-goal-go', text: isOpen ? '▾' : '▸', attrs: { 'aria-hidden': 'true' } });
  const row = el('button', { class: 'nrl-board-goal-row', attrs: {
    type: 'button', 'aria-expanded': String(isOpen), 'aria-controls': id,
    'aria-label': `${o.text}. ${BOARD_GOAL_WORD[goal.state]}. ${goal.line.detail}`,
  } },
  el('span', { class: 'nrl-board-goal-text' },
    el('span', { class: 'nrl-board-goal-name', text: goal.name }),
    el('span', { class: 'nrl-board-goal-detail', text: goal.line.detail })),
  el('span', { class: `nrl-board-status nrl-board-status-${goal.state}`, text: BOARD_GOAL_WORD[goal.state] }),
  go);
  row.addEventListener('click', () => {
    const now = !opened.has(o.id);
    if (now) opened.add(o.id); else opened.delete(o.id);
    row.setAttribute('aria-expanded', String(now));
    detail.hidden = !now;
    go.textContent = now ? '▾' : '▸';
  });
  return el('div', { class: 'nrl-board-goal', attrs: { 'data-board-goal': o.kind, 'data-objective': o.kind, 'data-status': goal.state } }, row, detail);
}

/** Board patience as pips (SuperCOOKED 52), red at two or less; Card Week's strikes beside it. */
function patienceRow(state: GameState): HTMLElement {
  const p = state.boardPatience;
  const pips = Array.from({ length: BOARD.MAX_PATIENCE }, (_, i) => el('i', { class: i < p ? 'nrl-board-pip-on' : '' }));
  return el('div', { class: 'nrl-board-patience', attrs: { 'data-board-patience': '', 'aria-label': `Board patience ${p} of ${BOARD.MAX_PATIENCE}` } },
    el('span', { class: 'nrl-label', text: 'Patience' }),
    el('span', { class: `nrl-board-pips${p <= 2 ? ' nrl-board-pips-low' : ''}`, attrs: { 'aria-hidden': 'true' } }, ...pips),
    el('span', { class: 'nrl-num', text: `${p}/${BOARD.MAX_PATIENCE}` }));
}

/** Card Week's strikes this season, with the last one's reason; null outside Card Week. */
function strikesRow(state: GameState): HTMLElement | null {
  const cw = state.cardWeek;
  if (!cw) return null;
  const strikes = cw.strikes.season === state.season ? cw.strikes : { count: 0, log: [] };
  const last = strikes.log[strikes.log.length - 1];
  const text = strikes.count === 0 ? 'No strikes this season'
    : `${plural(strikes.count, 'strike')} this season · last: ${strikeText(last!, false).replace(/^Strike: /, '')}${last!.absorbed ? ' (absorbed)' : ''}`;
  return el('p', { class: 'nrl-board-strikes', text, attrs: { 'data-board-strikes': '' } });
}

/** The first five League games of a fresh Roguelite career (#1278), under the board's goals; null otherwise. */
function openingRecordBlock(state: GameState): HTMLElement | null {
  const record = openingRecord(state);
  if (!record) return null;
  const perfect = record.wins === OPENING_GAMES;
  const title = perfect ? 'Perfect start · 5–0' : `League start · ${record.played}/${OPENING_GAMES}`;
  const detail = perfect ? 'Won the first 5 League games' : record.played ? openingRecordText(record) : 'Win your first 5 League games';
  return el('div', { class: 'nrl-board-academy', attrs: { 'data-opening-record': '', role: 'status' } },
    el('span', { class: 'nrl-board-academy-title', text: title }),
    el('span', { class: 'nrl-board-academy-line', text: detail }));
}

/** The Roguelite academy goal (pinned), under the board's goals; null otherwise. */
function academyGoal(state: GameState): HTMLElement | null {
  const goal = state.roguelite && academyGoalPinned() ? academyProgress(state) : null;
  if (!goal) return null;
  const lines: (string | HTMLElement)[] = [];
  if (goal.status === 'tracking') {
    lines.push(goal.finalsQualified === undefined ? `${ordinal(goal.position)} of ${goal.fieldSize} · Top ${goal.finalsCut} qualify`
      : goal.finalsQualified ? 'Qualified for finals' : 'Missed finals');
    const count = goal.juniors.filter((player) => player.starts >= ACADEMY_GOAL.starts).length;
    lines.push(`${count}/${ACADEMY_GOAL.players} juniors at ${ACADEMY_GOAL.starts} starts`);
    for (const junior of goal.juniors) lines.push(el('span', {}, el('bdi', { text: junior.name }), ` · ${junior.starts}/${ACADEMY_GOAL.starts} starts`));
  } else {
    lines.push(goal.status === 'outside-local' ? 'Play in Local League to work on this goal.' : 'Progress starts in your next Local season.');
  }
  return el('div', { class: 'nrl-board-academy', attrs: { 'data-academy-progress': '' } },
    el('span', { class: 'nrl-board-academy-title', text: 'Academy Club goal' }),
    ...lines.map((line) => typeof line === 'string' ? el('span', { class: 'nrl-board-academy-line', text: line }) : (line.classList.add('nrl-board-academy-line'), line)));
}

/**
 * "The board wants" (club-dock.md rule 3): each objective with its state, its detail on a tap,
 * then patience, Card Week strikes and the Roguelite academy goal. On the ladder it links to
 * Staff & Board once that is open. Null once sacked.
 */
export function boardWantsBlock(state: GameState, home: BoardWantsHome, runway: number | null = runwayWeeks(state)): HTMLElement | null {
  if (state.sacked) return null;
  ensureBoardWantsStyles();
  const goals = boardGoals(state, runway);
  const head = el('div', { class: 'nrl-board-wants-head' }, el('h3', { class: 'nrl-board-wants-title', text: 'The board wants' }));
  if (home === 'ladder' && uiScreenLockReason(state, 'staff') === null) {
    const link = el('button', { class: 'nrl-board-wants-link', text: 'Staff & Board ▸', attrs: { type: 'button', 'data-board-wants-staff': '' },
      onClick: () => bus.emit('ui:openScreen', { id: 'staff' }) });
    head.append(link);
  }
  const box = el('section', { class: 'nrl-board-wants', attrs: { 'data-board-wants': home, 'aria-label': 'The board wants' } }, head);
  if (goals.length) box.append(el('div', { class: 'nrl-board-goals' }, ...goals.map((g) => goalRow(g, home))));
  else box.append(el('p', { class: 'nrl-board-empty', text: 'The board will set goals once the season is under way.' }));
  box.append(patienceRow(state));
  const strikes = strikesRow(state);
  if (strikes) box.append(strikes);
  const opening = openingRecordBlock(state);
  if (opening) box.append(opening);
  const academy = academyGoal(state);
  if (academy) box.append(academy);
  return box;
}

// ── Styles ───────────────────────────────────────────────────────────────────

const STYLE_ID = 'nrl-board-wants-styles';

function ensureBoardWantsStyles(): void {
  if (typeof document === 'undefined') return;
  ensureStyles();
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = BOARD_WANTS_CSS;
  document.head.appendChild(style);
}

/** The block: a quiet panel, one 44px row a goal, the state as a ringed chip (green, amber, red). rem so it grows with the text size. */
export const BOARD_WANTS_CSS = `
.nrl-board-wants { flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px; width: 100%; box-sizing: border-box; margin: 0 0 6px;
  padding: 4px 8px 6px; border: 1px solid var(--nrl-line); border-radius: 10px; background: var(--nrl-panel); color: var(--nrl-text); }
.nrl-board-wants-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 24px; }
.nrl-board-wants-title { margin: 0; font-family: var(--nrl-f-label); font-size: .75rem; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--nrl-accent); }
.nrl-board-wants-link { flex: 0 0 auto; min-height: 44px; margin: -10px -4px -10px 0; padding: 0 6px; border: 0; background: none; color: var(--nrl-text-2);
  font: inherit; font-size: .8125rem; cursor: pointer; white-space: nowrap; }
.nrl-board-wants-link:focus-visible, .nrl-board-goal-row:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 1px; }
.nrl-board-goals { display: flex; flex-direction: column; }
.nrl-board-goal + .nrl-board-goal { border-top: 1px solid var(--nrl-line); }
.nrl-board-goal-row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 44px; padding: 2px 0; border: 0; background: none;
  color: inherit; font: inherit; text-align: left; cursor: pointer; }
.nrl-board-goal-text { flex: 1 1 auto; display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
.nrl-board-goal-name { font-size: .875rem; font-weight: 600; overflow-wrap: anywhere; }
.nrl-board-goal-detail { font-size: .75rem; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-board-goal-go { flex: 0 0 auto; width: 1em; color: var(--nrl-muted); text-align: center; }
.nrl-board-goal-more { margin: 0 0 6px; font-size: .8125rem; line-height: 1.35; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-board-goal-more[hidden] { display: none; }
.nrl-board-status { flex: 0 0 auto; display: inline-flex; align-items: center; min-height: 22px; padding: 0 8px; border-radius: 11px; border: 1px solid currentColor;
  font-size: .6875rem; font-weight: 700; white-space: nowrap; background: color-mix(in srgb, currentColor 12%, transparent); }
.nrl-board-status-on-track, .nrl-board-status-met { color: var(--nrl-pos); }
.nrl-board-status-at-risk { color: var(--nrl-accent); }
.nrl-board-status-off-track, .nrl-board-status-missed { color: var(--nrl-neg); }
.nrl-board-empty { margin: 4px 0; color: var(--nrl-muted); font-size: .8125rem; }
.nrl-board-patience { display: flex; align-items: center; gap: 8px; min-height: 20px; }
.nrl-board-patience .nrl-num { font-size: .8125rem; font-weight: 500; }
.nrl-board-patience .nrl-label { font-family: var(--nrl-f-num); font-size: .625rem; letter-spacing: .16em; }
/* SuperCOOKED 52: patience as pips, one a point. */
.nrl-board-pips { flex: 1 1 auto; display: flex; gap: 3px; max-width: 130px; }
.nrl-board-pips i { flex: 0 1 22px; height: 8px; border-radius: 4px; background: var(--nrl-line); }
.nrl-board-pips i.nrl-board-pip-on { background: var(--nrl-text); }
.nrl-board-pips.nrl-board-pips-low i.nrl-board-pip-on { background: var(--nrl-neg); }
.nrl-board-strikes { margin: 0; font-size: .8125rem; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-board-academy { display: flex; flex-direction: column; gap: 1px; padding-top: 4px; border-top: 1px solid var(--nrl-line); }
.nrl-board-academy-title { font-family: var(--nrl-f-label); font-size: .75rem; font-weight: 700; letter-spacing: .06em; color: var(--nrl-accent); }
.nrl-board-academy-line { font-size: .8125rem; color: var(--nrl-text-2); overflow-wrap: anywhere; }
`;
