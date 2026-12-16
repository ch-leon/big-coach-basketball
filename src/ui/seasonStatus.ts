// src/ui/seasonStatus.ts — what the grounds' chips said, at its new home in SEASON (#1378,
// docs/specs/club-dock.md rule 1). Nothing is pinned to the grounds any more:
// - finals / minor premiers: the top of SEASON ▸ Fixtures (the fixtures column);
// - the board's worst objective and, in Roguelite, the academy goal: a status row at the
//   top of SEASON ▸ Ladder (the ladder column). This is the holding place until #1379's
//   "The board wants" block replaces it; a tap on the board line opens Staff & Board.
// - SEASON's dot: an event or mission on offer, a mini mission on the go, or finals on.
// The board chip's text (boardChip) lives here so the week summary and the ladder share it.
// No Phaser.

import { getState, type GameState, type Objective } from '../core/state';
import { bus } from '../core/events';
import { BOARD } from '../config';
import { RISK_WORD, ladderStanding, worstObjective, type ObjectiveRisk } from '../systems/board';
import { leagueFinalsRound, leagueSeasonView } from '../systems/leagueSeasonView';
import { clubMinorPremiership } from '../systems/minorPremiership';
import { completedRegularFixtures } from '../data/leagueCareer';
import { eventOpportunities } from '../systems/eventOpportunities';
import { openMissionOffers } from '../systems/missionOffers';
import { runwayWeeks } from '../systems/runway';
import { academyGoalPinned } from '../core/rogueliteProfile';
import { ACADEMY_GOAL } from '../data/roguelite';
import { academyProgress } from '../systems/academyClub';
import { fmtMoneyShort } from '../utils/money';
import { ordinal } from '../utils/ordinal';
import { el } from './dom';

/** The board chip's short form (#368): "top 8", "rival", "cash", "build". */
const BOARD_SHORT: Readonly<Record<Objective['kind'], (target: number) => string>> = {
  finals: (target) => `top ${target}`, beatRival: () => 'rival', solvent: () => 'cash', build: () => 'build',
};

/**
 * The board's worst objective (#368), at risk or worse, in two short lines ("Board: top 8"
 * over "You're 11th"); `short` is the one-word form ("top 8"). The objective in full is in
 * the label. Null when every objective is on track. `runwayWeeks` is the money readout's. Pure.
 */
export function boardChip(s: GameState, runwayWeeks: number | null): { title: string; detail: string; short: string; label: string; risk: ObjectiveRisk } | null {
  const worst = worstObjective(s, runwayWeeks);
  if (!worst) return null;
  const { objective: o, risk } = worst;
  let title: string;
  let detail: string;
  switch (o.kind) {
    case 'finals': {
      title = `Board: top ${o.target}`;
      detail = `You're ${ordinal(ladderStanding(s).rank)}`;
      break;
    }
    case 'beatRival': {
      // The rival by name in the label only.
      title = 'Board: rival';
      detail = `${ordinal(ladderStanding(s).rank)} v ${ordinal(ladderStanding(s, o.rivalId).rank)}`;
      break;
    }
    case 'solvent': {
      title = o.target === 0 ? 'Board: solvent' : `Board: ${fmtMoneyShort(o.target)}`;
      const weeks = runwayWeeks === null ? null : Math.floor(runwayWeeks);
      detail = s.money < o.target || weeks === null ? `You have ${fmtMoneyShort(s.money)}` : `Cash: ${weeks} wk${weeks === 1 ? '' : 's'}`;
      break;
    }
    case 'build': {
      title = `Board: ${o.target} built`;
      detail = `You have ${s.facilities.length}`;
      break;
    }
  }
  return { title, detail, short: BOARD_SHORT[o.kind](o.target), risk, label: `Board objective ${RISK_WORD[risk].toLowerCase()}: ${o.text}. ${detail}` };
}

/** The board line's class for each risk it shows (#368). */
export const BOARD_RISK_CLASS = { 'at-risk': 'nrl-hud-board-risk', 'off-track': 'nrl-hud-board-off' } as const;

/**
 * The club's finals once the regular season is done: "Finals · Grand Final · Week 30",
 * "Minor premiers · First on the ladder", "Finished 9th · Missed finals". `live` while a final
 * is still to come for the club. Undefined before then, or without a League calendar.
 */
export function clubFinalsStatus(state: GameState): { title: string; detail: string; live: boolean } | undefined {
  const view = leagueSeasonView(state);
  if (!view || view.choiceRequired) return;
  const regular = completedRegularFixtures(view.instance);
  if (!regular || regular.some(f => (f.slot ?? Infinity) >= state.week)) return;
  const minor = clubMinorPremiership(state);
  const title = minor ? 'Minor premiers' : 'Finals';
  if (!view.finalsSize) return minor ? { title, detail: 'First on the ladder', live: false } : undefined;
  const position = view.ladder.findIndex(r => r.clubId === state.clubId) + 1;
  if (position > view.finalsSize) return { title, detail: `Finished ${ordinal(position)} · Missed finals`, live: false };
  const ties = view.fixtures.filter(f => f.instance.id === view.instance.id && f.stageKind === 'knockout'
    && (f.fixture.homeId === state.clubId || f.fixture.awayId === state.clubId));
  const loss = ties.find(f => (f.slot ?? Infinity) < state.week && f.status === 'completed' && f.winnerId && f.winnerId !== state.clubId);
  if (loss) return { title, detail: `Eliminated in the ${leagueFinalsRound(loss.instance, loss.fixture)?.name ?? loss.stageLabel}`, live: false };
  const next = ties.find(f => f.status === 'scheduled' && (f.slot ?? 0) >= state.week);
  const round = next && leagueFinalsRound(next.instance, next.fixture);
  return { title, detail: next && round ? `${round.name} · ${next.dateLabel}` : 'Qualified for finals', live: !!next };
}

/**
 * SEASON's dot (club-dock.md: "SEASON when an event or mission is on offer or finals start"):
 * what it reads out, or null for no dot. `miniMission` says a mini mission is on the go
 * (the HUD's tracked one; the caller knows, this stays pure). Pure.
 */
export function seasonDotLabel(state: GameState, miniMission = false): string | null {
  if (state.sacked) return null;
  const parts: string[] = [];
  const events = eventOpportunities(state).length;
  const missions = openMissionOffers(state).length;
  if (events) parts.push(events === 1 ? '1 event open' : `${events} events open`);
  if (missions) parts.push(missions === 1 ? '1 mission on offer' : `${missions} missions on offer`);
  if (miniMission) parts.push('a mini mission on the go');
  const finals = clubFinalsStatus(state);
  if (finals?.live) parts.push(`${finals.title}: ${finals.detail}`);
  return parts.length ? `Season, ${parts.join(', ')}` : null;
}

/** The finals line at the top of SEASON ▸ Fixtures, or null before the finals. */
export function finalsStatusRow(state: GameState): HTMLElement | null {
  if (state.sacked) return null;
  const finals = clubFinalsStatus(state);
  if (!finals) return null;
  return el('div', { class: 'nrl-season-status', attrs: { role: 'status', 'data-fixtures-finals': '' } },
    el('span', { class: 'nrl-season-status-title', text: finals.title }),
    el('span', { class: 'nrl-season-status-detail', text: finals.detail }));
}

/**
 * The board's worst objective as a line at the top of SEASON ▸ Ladder (a tap opens Staff &
 * Board, unlocked or not, as the chip did), with Card Week strikes; null when every objective
 * is on track and there are no strikes. The holding place until #1379's goals block.
 */
export function boardStatusRow(state: GameState, runway: number | null = runwayWeeks(state)): HTMLElement | null {
  if (state.sacked) return null;
  const strikeCount = state.cardWeek?.strikes.count ?? 0;
  const strikes = strikeCount > 0 ? `${strikeCount} ${strikeCount === 1 ? 'strike' : 'strikes'}` : '';
  const board = boardChip(state, runway) ?? (strikes ? { title: 'Board', detail: '', label: 'Board', risk: 'on-track' as ObjectiveRisk } : null);
  if (!board) return null;
  const row = el('button', { class: 'nrl-season-status nrl-season-board', attrs: { type: 'button', 'data-ladder-board': '' },
    onClick: () => bus.emit('ui:openScreen', { id: 'staff' }) },
  el('span', { class: 'nrl-season-status-title', text: board.title.toUpperCase() }),
  el('span', { class: 'nrl-season-status-detail', text: [board.detail, strikes].filter(Boolean).join(' · ') }));
  row.classList.toggle(BOARD_RISK_CLASS['at-risk'], board.risk === 'at-risk');
  row.classList.toggle(BOARD_RISK_CLASS['off-track'], board.risk === 'off-track');
  const strikeLabel = strikes ? `. ${strikes}, patience ${state.boardPatience}/${BOARD.MAX_PATIENCE}` : '';
  const label = `${board.label}${strikeLabel}. Tap for Staff & Board`;
  row.setAttribute('aria-label', label);
  row.title = label;
  return row;
}

/** The Roguelite academy goal (pinned), under the board line on SEASON ▸ Ladder; null otherwise. */
export function academyStatusRow(state: GameState): HTMLElement | null {
  const goal = !state.sacked && state.roguelite && academyGoalPinned() ? academyProgress(state) : null;
  if (!goal) return null;
  const details: HTMLElement[] = [];
  if (goal.status === 'tracking') {
    const finals = goal.finalsQualified === undefined ? `${ordinal(goal.position)} of ${goal.fieldSize} · Top ${goal.finalsCut} qualify`
      : goal.finalsQualified ? 'Qualified for finals' : 'Missed finals';
    const count = goal.juniors.filter(player => player.starts >= ACADEMY_GOAL.starts).length;
    details.push(el('span', { class: 'nrl-season-status-detail', text: finals }),
      el('span', { class: 'nrl-season-status-detail', text: `${count}/${ACADEMY_GOAL.players} juniors at ${ACADEMY_GOAL.starts} starts` }));
    for (const junior of goal.juniors) details.push(el('span', { class: 'nrl-season-status-detail' },
      el('bdi', { text: junior.name }), ` · ${junior.starts}/${ACADEMY_GOAL.starts} starts`));
  } else {
    details.push(el('span', { class: 'nrl-season-status-detail', text: goal.status === 'outside-local'
      ? 'Play in Local League to work on this goal.' : 'Progress starts in your next Local season.' }));
  }
  return el('div', { class: 'nrl-season-status nrl-season-academy', attrs: { 'data-academy-progress': '', role: 'status' } },
    el('span', { class: 'nrl-season-status-title', text: 'Academy Club goal' }), ...details);
}

/** The ladder column's head rows: the board line, then the academy goal. */
export function ladderStatusRows(state: GameState = getState()): HTMLElement[] {
  return [boardStatusRow(state), academyStatusRow(state)].filter((n): n is HTMLElement => n !== null);
}

/** The status rows' look: a quiet panel, the title in the accent (red off track). */
export const SEASON_STATUS_CSS = `
.nrl-season-status {
  flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; width: 100%; box-sizing: border-box;
  margin: 0 0 6px; padding: 6px 10px; min-height: 36px; border: 1px solid var(--nrl-line); border-radius: 10px;
  background: var(--nrl-panel); color: var(--nrl-text); font: inherit; text-align: left; overflow-wrap: anywhere;
}
button.nrl-season-status { cursor: pointer; min-height: 44px; align-items: center; }
button.nrl-season-status:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 2px; }
.nrl-season-status-title { font-family: var(--nrl-f-label); font-size: .875rem; font-weight: 700; letter-spacing: .06em; color: var(--nrl-accent); }
.nrl-season-status-detail { font-size: .8125rem; color: var(--nrl-text-2); }
.nrl-season-board.nrl-hud-board-off .nrl-season-status-title { color: var(--nrl-neg); }
.nrl-season-academy { flex-direction: column; align-items: flex-start; }
`;
