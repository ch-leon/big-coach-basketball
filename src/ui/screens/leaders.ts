// src/ui/screens/leaders.ts — SEASON ▸ Leaders (#111): who leads the coach's league in points,
// rebounds, assists, steals and blocks a game, the rivals' men beside his own. A name opens the
// man's page. The order is systems/awards.ts's.
import { bus } from '../../core/events';
import { getState, type GameState } from '../../core/state';
import { leaders, leagueMen, LEADER_KINDS, type LeaderKind, type LeagueMan } from '../../systems/awards';
import { leagueSeasonView } from '../../systems/leagueSeasonView';
import { el, openScreen, screenHead } from '../dom';
import { seasonTabs } from '../dockTabs';
import { ordinal } from '../hud';
import { clubLabels } from './fixtures';
import { openPlayerPage } from './player';
import './leaders.css';

const TITLES: Readonly<Record<LeaderKind, string>> = { points: 'Points', rebounds: 'Rebounds', assists: 'Assists', steals: 'Steals', blocks: 'Blocks' };
/** Names shown in each category. */
export const LEADERS_SHOWN = 5;

export interface LeaderRow { man: LeagueMan; place: number; value: string; ours: boolean }
export interface LeaderBoard { kind: LeaderKind; rows: LeaderRow[] }

/** The five categories: the leaders, then the club's own best man when he is further down. */
export function leaderBoards(state: Pick<GameState, 'squad' | 'clubId' | 'season' | 'league'>, clubIds: readonly string[]): LeaderBoard[] {
  const men = leagueMen(state, clubIds);
  return LEADER_KINDS.map((kind) => {
    const rows = leaders(men, kind).map((man, i): LeaderRow => ({ man, place: i + 1, value: man.averages[kind].toFixed(1), ours: man.clubId === state.clubId }));
    const top = rows.slice(0, LEADERS_SHOWN);
    const own = top.some((r) => r.ours) ? undefined : rows.find((r) => r.ours);
    return { kind, rows: own ? [...top, own] : top };
  });
}

function build(state: GameState): HTMLElement {
  const view = leagueSeasonView(state);
  const clubIds = view?.instance.entrantIds ?? state.league.clubs.map((c) => c.id);
  const boards = leaderBoards(state, clubIds);
  if (boards.every((b) => b.rows.length === 0)) return el('p', { class: 'nrl-screen-empty', text: 'No games yet this season. The leaders show here once a round has been played.' });
  const labels = clubLabels(state.league.clubs);
  const row = (r: LeaderRow): HTMLElement => {
    const { player, clubId } = r.man;
    const club = state.league.clubs.find((c) => c.id === clubId);
    return el('li', {}, el('button', { class: 'nrl-leader', attrs: { type: 'button', 'data-leader': player.id, ...(r.ours ? { 'data-ours': '' } : {}), 'aria-label': `${ordinal(r.place)}, ${player.name}, ${labels[clubId] ?? ''}, ${r.value} a game` },
      onClick: () => { openPlayerPage(player, r.ours || !club ? { kind: 'squad' } : { kind: 'rival', club }); } },
    el('span', { class: 'nrl-leader-place', text: String(r.place) }),
    el('span', { class: 'nrl-leader-who' }, el('bdi', { text: player.name }), el('small', {}, el('bdi', { text: labels[clubId] ?? '' }))),
    el('span', { class: 'nrl-leader-value', text: r.value })));
  };
  return el('div', { class: 'nrl-leaders-body' },
    el('p', { class: 'nrl-leaders-note', text: `${view?.division.name ?? 'The league'}, a game this season, trials and cups included. You need half the games of whoever has played most.` }),
    el('div', { class: 'nrl-leaders-grid' }, ...boards.map((b) => el('section', { class: 'nrl-leader-board', attrs: { 'data-leaders': b.kind, 'aria-label': TITLES[b.kind] } },
      el('h3', { text: TITLES[b.kind] }), b.rows.length ? el('ol', {}, ...b.rows.map(row)) : el('p', { class: 'nrl-leaders-note', text: 'None yet.' })))));
}

export function openLeadersScreen(): HTMLElement {
  const sheet = el('div', { class: 'nrl-screen nrl-leaders' });
  const head = screenHead('', { lead: [seasonTabs('leaders')] });
  const draw = (): void => {
    const top = sheet.querySelector('.nrl-leaders-body')?.scrollTop ?? 0;
    sheet.replaceChildren(head, build(getState()));
    const body = sheet.querySelector('.nrl-leaders-body');
    if (body) body.scrollTop = top;
  };
  draw();
  // A week played from the dock changes the numbers; other changes to the club do not.
  let played = getState().league;
  const off = bus.on('state:changed', (s) => {
    if (s.league === played || !sheet.isConnected) return;
    played = s.league;
    draw();
  });
  return openScreen(sheet, off, 'leaders');
}
