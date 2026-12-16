// src/ui/seasonStatus.ts — what the grounds' chips said, at its new home in SEASON (#1378,
// docs/specs/club-dock.md rule 1). Nothing is pinned to the grounds any more:
// - finals / minor premiers: the top of SEASON ▸ Fixtures (the fixtures column);
// - the board's objectives and, in Roguelite, the academy goal: "The board wants" block
//   (boardGoals.ts, #1379) at the top of SEASON ▸ Ladder and in CLUB ▸ Staff & Board;
// - SEASON's dot: an event or mission on offer, a mini mission on the go, or finals on.
// The board chip's words (boardObjectiveLine, boardChip) live here so the week summary,
// the goals block and the Staff & Board tile share them.
// No Phaser.

import type { GameState, Objective } from '../core/state';
import { RISK_WORD, ladderStanding, worstObjective, type ObjectiveRisk } from '../systems/board';
import { leagueFinalsRound, leagueSeasonView } from '../systems/leagueSeasonView';
import { clubMinorPremiership } from '../systems/minorPremiership';
import { completedRegularFixtures } from '../data/leagueCareer';
import { eventOpportunities } from '../systems/eventOpportunities';
import { openMissionOffers } from '../systems/missionOffers';
import { fmtMoneyShort } from '../utils/money';
import { ordinal } from '../utils/ordinal';
import { el } from './dom';

/** The board chip's short form (#368): "top 8", "rival", "cash", "build". */
export const BOARD_SHORT: Readonly<Record<Objective['kind'], (target: number) => string>> = {
  finals: (target) => `top ${target}`, beatRival: () => 'rival', solvent: () => 'cash', build: () => 'build',
};

/** One board objective in the chip's words (#368): its title, a short detail, the one-word form and the spoken label. */
export interface BoardLine { title: string; detail: string; short: string; label: string; risk: ObjectiveRisk }

/**
 * One objective in two short lines ("Board: top 8" over "You're 11th"), at the risk given
 * (objectiveRisk's, so every reader agrees); `short` is the one-word form ("top 8"). The
 * objective in full is in the label. Before a round is in, a ladder goal reads "No games yet".
 * `runwayWeeks` is the money readout's. Pure.
 */
export function boardObjectiveLine(s: GameState, o: Objective, risk: ObjectiveRisk, runwayWeeks: number | null): BoardLine {
  let title: string;
  let detail: string;
  switch (o.kind) {
    case 'finals': {
      title = `Board: top ${o.target}`;
      const rank = ladderStanding(s).rank;
      detail = rank ? `You're ${ordinal(rank)}` : 'No games yet';
      break;
    }
    case 'beatRival': {
      // The rival by name in the label only.
      title = 'Board: rival';
      const me = ladderStanding(s).rank;
      const them = o.rivalId ? ladderStanding(s, o.rivalId).rank : 0;
      detail = me && them ? `${ordinal(me)} v ${ordinal(them)}` : 'No games yet';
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

/**
 * The board's worst objective (#368), at risk or worse, as boardObjectiveLine puts it.
 * Null when every objective is on track. `runwayWeeks` is the money readout's. Pure.
 */
export function boardChip(s: GameState, runwayWeeks: number | null): BoardLine | null {
  const worst = worstObjective(s, runwayWeeks);
  return worst ? boardObjectiveLine(s, worst.objective, worst.risk, runwayWeeks) : null;
}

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

/** The finals row's look: a quiet panel, the title in the accent. */
export const SEASON_STATUS_CSS = `
.nrl-season-status {
  flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; width: 100%; box-sizing: border-box;
  margin: 0 0 6px; padding: 6px 10px; min-height: 36px; border: 1px solid var(--nrl-line); border-radius: 10px;
  background: var(--nrl-panel); color: var(--nrl-text); font: inherit; text-align: left; overflow-wrap: anywhere;
}
.nrl-season-status-title { font-family: var(--nrl-f-label); font-size: .875rem; font-weight: 700; letter-spacing: .06em; color: var(--nrl-accent); }
.nrl-season-status-detail { font-size: .8125rem; color: var(--nrl-text-2); }
`;
