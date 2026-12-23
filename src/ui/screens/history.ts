// src/ui/screens/history.ts — season-end feedback + past-seasons History screen
// (GitHub #3 / BAK-206 backlog S2; Broadcast Quiet 3l). A sheet with a one-line
// summary, a table of the seasons (finish, record, points, the player of the
// season, the net, and each one's review and books) and the club's Records &
// Leaders beside it on a segmented control. Pure helpers are exported for node
// tests; DOM open/init follow the fixtures.ts / hud.ts conventions (no Phaser).

import { gearIcon } from '../clubLoop';
import { gearDef } from '../../data/gear';
import { honourIcon } from '../honoursArt';
import { initCareerCelebration } from '../seasonCelebration';
import { retiredPlayerRecords } from '../playerHistory';
import { miniMissionHistory } from '../miniMission';
import { getState, type GameState, type SeasonRecord, type Player } from '../../core/state';
import { RAIL_QUERY, el, button, openScreen, closeScreen, screenHead, segmented, backButton } from '../dom';
import { seasonTabs } from '../dockTabs';
import { initSeasonReview, openSeasonReview } from './seasonReview';
import { FINANCE_LINE_LABELS, ensureFinanceStyles, fmtMoney, fmtMoneyCompact, fmtNetClosing, seasonBooks } from './finance';
import { CONVENTIONAL_FINALS_SIZE, FINALS_ROUNDS } from '../../systems/fixtures';
import { CHAMPIONS_SERIES_NAME, championsSeriesResult, isChampionsSeries } from '../../data/championsSeries';
import { competitionHonours } from '../../systems/competitionRewards';
import { LEAGUE_TITLE_REWARDS, leagueTitleRewards } from '../../systems/leagueTitleRewards';
import { clubMinorPremiership } from '../../systems/minorPremiership';
import { roundLabel } from '../../systems/matchday';
import { ordinal } from '../../utils/ordinal';

export type SeasonHistoryEntry = SeasonRecord;

/**
 * One-line season summary, e.g. "Season 1 — finished 4th · out in the
 * Qualifying Final" or "Season 2 — PREMIERS (ladder 2nd)".
 */
export function fmtSeasonSummary(entry: SeasonHistoryEntry): string {
  const pos = entry.ladderPosition > 0 ? ordinal(entry.ladderPosition) : 'unranked';
  if (entry.premiership) {
    return `Season ${entry.season} — PREMIERS (ladder ${pos})`;
  }
  const finals = fmtFinalsOutcome(entry);
  return `Season ${entry.season} — finished ${pos}${finals ? ` · ${finals}` : ''}`;
}

/**
 * How the season ended past the ladder (#351 E2): "out in the Qualifying Final",
 * "lost the Grand Final", "missed the finals". '' for a premiership (the summary
 * says it) and for seasons without a review (before v12), which kept no finals.
 */
export function fmtFinalsOutcome(entry: SeasonHistoryEntry): string {
  if (entry.league) {
    const league = entry.league;
    if (entry.premiership) return '';
    if (!league.finalsSize) return 'No finals this season';
    const last = league.lastPlayerFinal;
    if (last) {
      const decider = ['score', 'draw'].includes(last.result.decider) ? '' : ` (${last.result.decider.replace(/-/g, ' ')})`;
      if (last.result.winnerId !== 'player') return `${last.fixtureId === league.final?.fixtureId ? 'lost the final' : `out in ${last.stageName} · round ${last.round}`} · Week ${last.slot}${decider}`;
      return `Last completed final: ${last.stageName} · round ${last.round} · Week ${last.slot}${decider}`;
    }
    return entry.ladderPosition > league.finalsSize ? 'missed the finals' : 'No completed finals result recorded';
  }
  if (entry.premiership || !entry.review) return '';
  const f = entry.review.finals;
  if (f && !f.won) return f.round === FINALS_ROUNDS.GF ? 'lost the Grand Final' : `out in the ${roundLabel(f.round)}`;
  if (entry.ladderPosition > CONVENTIONAL_FINALS_SIZE) return 'missed the finals';
  return '';
}

/** Extra detail line for v4+ entries, e.g. "W12 L10 D2 · PF 480 PA 400 · Top try-scorer: X (9)". */
export function fmtSeasonDetail(e: SeasonRecord): string {
  if (e.wins === undefined) return '';
  const parts = [`W${e.wins} L${e.losses ?? 0} D${e.draws ?? 0}`, `PF ${e.pointsFor ?? 0} PA ${e.pointsAgainst ?? 0}`];
  if (e.topScorer) parts.push(`Top try-scorer: ${e.topScorer.name} (${e.topScorer.tries})`);
  return parts.join(' · ');
}

/** The History note on a season played before the Nines rules (#77). */
export const PRE_NINES_NOTE = 'Before Nines: 80-minute matches, no bonus tries';

/**
 * Was this season played before the Nines rules (#77)? Derived, not stored: the
 * old engine's 80-minute matches gave way to the Nines sim (#162) after the season
 * review arrived (save v12, #190), and every season recorded since carries a review,
 * so a season without one was played on the old rules.
 */
export function playedBeforeNines(e: SeasonRecord): boolean {
  return e.review === undefined && e.league === undefined;
}

/** The season's rules note for History, or '' for a Nines season. */
export function fmtRulesNote(e: SeasonRecord): string {
  return playedBeforeNines(e) ? PRE_NINES_NOTE : '';
}

export interface ClubRecords {
  premierships: number;
  bestFinish: number | null;
  mostPoints: { season: number; points: number } | null;
  mostTries: { name: string; tries: number; season: number } | null;
  careerTries: { name: string; value: number } | null;
  careerTackles: { name: string; value: number } | null;
  careerLineBreaks: { name: string; value: number } | null;
  seasonTries: { name: string; value: number } | null;
}

function leader(squad: readonly Player[], pick: (p: Player) => number): { name: string; value: number } | null {
  let best: { name: string; value: number } | null = null;
  for (const p of squad) {
    const v = pick(p);
    if (v > 0 && (!best || v > best.value || (v === best.value && p.name < best.name))) best = { name: p.name, value: v };
  }
  return best;
}

/** Club records + leaders from history and player tallies (pure). */
export function computeRecords(state: Pick<GameState, 'history' | 'squad' | 'season'>): ClubRecords {
  const h = state.history;
  const ranked = h.filter((e) => e.ladderPosition > 0);
  let mostPoints: ClubRecords['mostPoints'] = null;
  let mostTries: ClubRecords['mostTries'] = null;
  for (const e of h) {
    if (e.pointsFor !== undefined && (!mostPoints || e.pointsFor > mostPoints.points)) mostPoints = { season: e.season, points: e.pointsFor };
    if (e.topScorer && (!mostTries || e.topScorer.tries > mostTries.tries)) mostTries = { ...e.topScorer, season: e.season };
  }
  return {
    premierships: h.filter((e) => e.premiership).length,
    bestFinish: ranked.length ? Math.min(...ranked.map((e) => e.ladderPosition)) : null,
    mostPoints, mostTries,
    careerTries: leader(state.squad, (p) => p.career?.tries ?? 0),
    careerTackles: leader(state.squad, (p) => p.career?.tackles ?? 0),
    careerLineBreaks: leader(state.squad, (p) => p.career?.lineBreaks ?? 0),
    seasonTries: leader(state.squad, (p) => (p.seasonStats?.season === state.season ? p.seasonStats.tries : 0)),
  };
}

/** Toast copy for the season:ended event. */
export function fmtSeasonEndToast(entry: SeasonHistoryEntry): string {
  if (entry.premiership) {
    return `Season ${entry.season} complete — PREMIERS! (ladder ${ordinal(entry.ladderPosition)})`;
  }
  if (entry.ladderPosition > 0) {
    return `Season ${entry.season} complete — finished ${ordinal(entry.ladderPosition)} on the ladder.`;
  }
  return `Season ${entry.season} complete.`;
}

/** Kind for the season-end toast. */
export function seasonEndToastKind(
  entry: SeasonHistoryEntry,
): 'info' | 'success' | 'danger' {
  if (entry.premiership) return 'success';
  if (entry.ladderPosition > 0 && entry.ladderPosition <= 8) return 'info';
  return 'info';
}

/** History entries newest-first for display. */
export function historyNewestFirst(
  history: readonly SeasonHistoryEntry[],
): SeasonHistoryEntry[] {
  return history.slice().reverse();
}

/** The head's summary (3l): "3 seasons · 0 premierships · best finish 3rd". */
export function fmtHistorySummary(history: readonly SeasonHistoryEntry[]): string {
  const r = computeRecords({ history: [...history], squad: [], season: 0 });
  const n = history.length;
  const best = r.bestFinish ? ` · best finish ${ordinal(r.bestFinish)}` : '';
  return `${n} season${n === 1 ? '' : 's'} · ${r.premierships} premiership${r.premierships === 1 ? '' : 's'}${best}`;
}

/** One row of the History table (3l), every column as text. Pure. */
export interface HistoryRowView {
  season: string;
  finish: string;
  /** The club's best finish (yellow), or a premiership. */
  best: boolean;
  premiers: boolean;
  /** "15–8", or "12–1–10" (W–D–L) when any season had a draw. */
  wl: string;
  /** "480–400": points for and against. */
  pfpa: string;
  /** Ladder points: two a win, one a draw. */
  pts: string;
  /** The player of the season: most player-of-the-match awards, else the top try-scorer. */
  player: string;
  /** The rest of the season in a line: how it ended past the ladder, the top try-scorer, the rules it was played under. */
  note: string;
  /** The season's net from its books, or null where none were kept. */
  net: number | null;
}

export function historyRowView(entry: SeasonHistoryEntry, state: Pick<GameState, 'finance' | 'money' | 'history'>): HistoryRowView {
  const best = computeRecords({ history: state.history, squad: [], season: 0 }).bestFinish;
  const potm = entry.review?.potm?.best;
  const top = entry.topScorer;
  const player = potm ? potm.name : top ? top.name : '—';
  const notes: string[] = [];
  const out = fmtFinalsOutcome(entry);
  if (out) notes.push(out[0]!.toUpperCase() + out.slice(1));
  if (potm) notes.push(`${potm.count} player-of-the-match award${potm.count === 1 ? '' : 's'}`);
  if (top && (potm || top.tries > 0)) notes.push(`top try-scorer ${top.name} (${top.tries})`);
  const rules = fmtRulesNote(entry);
  if (rules) notes.push(rules);
  const w = entry.wins;
  const d = entry.draws ?? 0;
  // One shape down the column: W–D–L once any season had a draw.
  const draws = state.history.some((h) => (h.draws ?? 0) > 0);
  const l = entry.losses ?? 0;
  return {
    season: `S${entry.season}`,
    finish: entry.ladderPosition > 0 ? ordinal(entry.ladderPosition) : '—',
    best: entry.premiership || (best !== null && entry.ladderPosition === best),
    premiers: entry.premiership,
    wl: w === undefined ? '—' : draws ? `${w}–${d}–${l}` : `${w}–${l}`,
    pfpa: entry.pointsFor === undefined ? '' : `${entry.pointsFor}–${entry.pointsAgainst ?? 0}`,
    pts: w === undefined ? '—' : String(w * 2 + d),
    player,
    note: notes.join(' · '),
    net: seasonBooks(state, entry.season)?.net ?? null,
  };
}

/** Seasons, club records or retired players; the choice holds while the game is open. */
type HistoryView = 'seasons' | 'records' | 'players' | 'trophies';
let historyView: HistoryView = 'seasons';

/** The seasons table (3l): one row a season, newest first, with its review and books. */
function buildSeasonsTable(state: GameState): HTMLElement {
  if (state.history.length === 0) {
    return el('div', { class: 'nrl-screen-empty nrl-history-empty', text: 'No completed seasons yet — finish a season to see results here.' });
  }
  const draws = state.history.some((h) => (h.draws ?? 0) > 0);
  // The column heads hold still above the rows, which scroll.
  const rows = el('div', { class: 'nrl-history-rows', attrs: { role: 'rowgroup' } });
  const grid = el('div', { class: 'nrl-history-table', attrs: { role: 'table' } });
  grid.append(el('div', { class: 'nrl-history-row nrl-history-headrow', attrs: { role: 'row' } },
    ...['Year', 'Finish', draws ? 'W–D–L' : 'W–L', 'Pts', 'Player of the season', 'Net', ''].map((h) => el('span', { class: 'nrl-label', text: h, attrs: { role: 'columnheader' } }))));
  for (const entry of historyNewestFirst(state.history)) {
    const v = historyRowView(entry, state);
    // The season review (#190), for seasons that have one (v12+), and its books (N14, #262).
    const actions = el('span', { class: 'nrl-history-actions' });
    if (entry.review) actions.append(button('Review', () => openSeasonReview(entry, { back: () => { openHistoryScreen(); } }), { class: 'nrl-history-review' }));
    actions.append(button('Books', () => openSeasonBooks(entry, { back: () => { openHistoryScreen(); } }), { class: 'nrl-history-books' }));
    const net = v.net === null ? '—' : `${v.net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(v.net))}`;
    const league = entry.league;
    const leagueName = league && (
      state.competitions?.instances.find(instance => instance.id === league.instanceId)?.definition.name
      ?? state.competitions?.world?.divisions.find(division => division.id === league.leagueId)?.name
    );
    const prize = league?.titlePrize;
    const leagueDetails = leagueName || prize ? el('div', { class: 'nrl-history-league' },
      ...(leagueName ? [el('span', { text: leagueName })] : []),
      ...(prize ? [el('span', { text: `Title prize ${fmtMoney(prize.amount)}` })] : []),
    ) : null;
    rows.append(el('div', { class: `nrl-history-row${v.premiers ? ' nrl-history-premiers' : ''}`, attrs: { role: 'row', 'data-history-season': String(entry.season) } },
      el('span', { class: 'nrl-num nrl-history-season', text: v.season }),
      el('span', { class: `nrl-history-finish${v.best ? ' nrl-history-best' : ''}` }, v.finish, ...(v.premiers ? [el('small', { text: '★ Premiers' })] : [])),
      el('span', { class: 'nrl-num nrl-history-wl', attrs: v.pfpa ? { title: `Points for–against ${v.pfpa}` } : {} }, v.wl, ...(v.pfpa ? [el('small', { text: v.pfpa })] : [])),
      el('span', { class: 'nrl-num', text: v.pts }),
      el('span', { class: 'nrl-history-player', attrs: v.note ? { title: v.note } : {} }, v.player, ...(v.note ? [el('small', { text: v.note })] : [])),
      el('span', { class: `nrl-num nrl-history-net${v.net === null ? '' : v.net < 0 ? ' nrl-neg' : ' nrl-pos'}`, text: net }),
      actions,
      ...(leagueDetails ? [leagueDetails] : []),
    ));
  }
  grid.append(rows);
  return grid;
}

/** Records & Leaders: the club's bests and the squad's leaders, label and value a row. */
function buildRecords(state: GameState): HTMLElement {
  const r = computeRecords(state);
  const fmt = (x: { name: string; value: number } | null): string => (x ? `${x.name} (${x.value})` : '—');
  const rows: [string, string][] = [
    ['Premierships', String(r.premierships)],
    ['Best finish', r.bestFinish ? ordinal(r.bestFinish) : '—'],
    ['Most points in a season', r.mostPoints ? `${r.mostPoints.points} (Season ${r.mostPoints.season})` : '—'],
    ['Most tries in a season', r.mostTries ? `${r.mostTries.name} (${r.mostTries.tries}, Season ${r.mostTries.season})` : '—'],
    ['This season\'s try leader', fmt(r.seasonTries)],
    ['Career tries', fmt(r.careerTries)],
    ['Career tackles', fmt(r.careerTackles)],
    ['Career line breaks', fmt(r.careerLineBreaks)],
  ];
  return el('div', { class: 'nrl-history-records' },
    ...rows.map(([label, value]) => el('div', { class: 'nrl-history-record' }, el('span', { class: 'nrl-label', text: label }), el('span', { class: 'nrl-name-wrap', text: value }))));
}

function buildTrophies(state: GameState): HTMLElement {
  const honours = [...competitionHonours(state, state.clubId)].sort((a, b) => b.season - a.season);
  const { trophySeason } = leagueTitleRewards(state);
  const laces = state.clubLoop.gear.owned.find(gear => gear.gearId === 'goldLaces' && gear.source === 'minorPremiership');
  const minorSeasons = new Set(state.history.filter(entry => entry.league?.minorPremierId === state.clubId).map(entry => entry.season));
  if (clubMinorPremiership(state)) minorSeasons.add(state.season);
  const seriesTitles = state.history.flatMap(h => h.league?.championsSeries?.wins === 2
    ? [{ season: h.season, result: h.league.championsSeries }] : []);
  const current = championsSeriesResult(state.competitions?.instances.find(i => i.season === state.season && isChampionsSeries(i)), state.clubId);
  if (current?.wins === 2 && !seriesTitles.some(s => s.season === state.season)) seriesTitles.push({ season: state.season, result: current });
  if (!honours.length && trophySeason === undefined && !minorSeasons.size && !seriesTitles.length) return el('p', { class: 'nrl-screen-empty nrl-history-empty', text: 'No trophies yet.' });
  const title = (kind: Parameters<typeof honourIcon>[0], name: string, detail: string, score?: string): HTMLElement =>
    el('div', { class: 'nrl-history-trophy-title' }, honourIcon(kind),
      el('div', {}, el('h2', { text: name }), el('p', { text: detail }), ...(score ? [el('strong', { text: score })] : [])));

  return el('div', { class: 'nrl-history-trophies' },
    ...seriesTitles.reverse().map(({ season, result }) => {
      const rival = state.league.clubs.find(c => c.id === result.rivalId)?.name ?? result.rivalId;
      return el('article', { class: 'nrl-history-trophy', attrs: { 'data-champions-series-banner': String(season) } },
        title('series', `${CHAMPIONS_SERIES_NAME} winners`, `Season ${season} · Won ${result.wins}–${result.losses} against ${rival}`,
          state.careerCompletion?.season === season ? `Career score ${state.careerCompletion.score.toLocaleString('en-AU')} · Week ${state.careerCompletion.week}` : undefined));
    }),
    ...(trophySeason === undefined ? [] : [el('article', { class: 'nrl-history-trophy', attrs: { 'data-premier-trophy': '' } },
      title('lid', LEAGUE_TITLE_REWARDS[2].name, `Season ${trophySeason} · Premier League champions`))]),
    ...[...minorSeasons].sort((a, b) => b - a).map(season =>
      el('article', { class: 'nrl-history-trophy', attrs: { 'data-minor-premiership-shield': String(season) } },
        title('shield', 'Minor Premiership Shield', `Season ${season} · First on the regular-season ladder`),
        ...(laces?.season === season ? [el('p', { class: 'nrl-history-title-reward' }, gearIcon(laces.gearId),
          `${gearDef(laces.gearId).name} unlocked`)] : []))),
    ...honours.map(honour =>
    el('article', { class: 'nrl-history-trophy', attrs: { 'data-competition-honour': honour.id } },
      title('cup', honour.title, `Season ${honour.season} · Champion: ${honour.clubName}`),
      el('h3', { text: 'Registered squad at the final' }),
      el('ul', { class: 'nrl-history-trophy-squad' }, ...honour.players.map(player => el('li', {
        text: player.name, attrs: { 'data-trophy-player-id': player.id },
      }))),
    )));
}

/** Open the History sheet (3l): past seasons from GameState.history, and the club's records. */
export function openHistoryScreen(seriesSeason?: number): HTMLElement {
  ensureHistoryStyles();
  const state = getState();
  if (seriesSeason !== undefined) historyView = 'trophies';
  const body = el('div', { class: 'nrl-history-body' });
  const views = { seasons: buildSeasonsTable, records: buildRecords, players: retiredPlayerRecords, trophies: buildTrophies };
  let tools: HTMLElement | null = null;
  const render = (): void => { body.replaceChildren(...(tools ? [tools] : []), views[historyView](state)); };
  const seg = segmented<HistoryView>(
    [{ id: 'seasons', label: 'Seasons' }, { id: 'records', label: 'Records' },
      { id: 'players', label: 'Retired players' }, { id: 'trophies', label: 'Trophies' }],
    historyView,
    (id) => { historyView = id; seg.set(id); render(); },
    { label: 'History view' },
  );
  // SEASON's segments fill the head (#1377): the summary and History's own views go under it, at the
  // top of the body, so on a short screen they scroll away with the seasons.
  tools = el('div', { class: 'nrl-history-tools' }, el('span', { class: 'nrl-screen-sub', text: fmtHistorySummary(state.history) }), seg.el);
  render();
  const sheet = el('div', { class: 'nrl-screen nrl-history' },
    screenHead('', { lead: [seasonTabs('history')] }),
    ...miniMissionHistory(state, {label:'History', back:openHistoryScreen}),
    body);
  const opened = openScreen(sheet, undefined, 'history');
  if (seriesSeason !== undefined) {
    sheet.querySelector<HTMLElement>(`[data-champions-series-banner="${seriesSeason}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }
  return opened;
}

/** The line at the top of a season's books: "Season 2 — finished 4th · W12 L10 D2 · PF 480 PA 400". */
export function fmtBooksHeading(entry: SeasonHistoryEntry): string {
  const detail = fmtSeasonDetail(entry).split(' · Top try-scorer')[0];
  return detail ? `${fmtSeasonSummary(entry)} · ${detail}` : fmtSeasonSummary(entry);
}

/**
 * A past season's books (N14, #262): every line of its P&L, the net and the
 * balance it closed on, under the season's one-line summary. Seasons from before
 * the books were kept (save v10) say so. The header row holds the way back to
 * History; the frame's ✕ closes.
 */
export function openSeasonBooks(entry: SeasonHistoryEntry, opts: { back?: () => void } = {}): HTMLElement {
  ensureHistoryStyles();
  const books = seasonBooks(getState(), entry.season);
  const back = backButton('History', () => { closeScreen(); (opts.back ?? openHistoryScreen)(); });
  back.classList.add('nrl-books-back');
  const sheet = el('div', { class: 'nrl-screen nrl-season-books', attrs: { 'data-season-books': String(entry.season) } },
    screenHead(`Season ${entry.season} books`, { lead: [back], sub: el('span', { class: 'nrl-screen-sub nrl-books-heading', text: fmtBooksHeading(entry) }) }));
  if (!books) {
    sheet.append(el('div', { class: 'nrl-screen-empty', text: 'No books kept for this season: the club started keeping them in a later version of the game.' }));
  } else {
    const table = el('table', { class: 'nrl-table nrl-finance-table nrl-books-table' });
    table.append(el('thead', {}, el('tr', {}, el('th', { text: 'Line' }), el('th', { class: 'nrl-num', text: `S${entry.season}` }))));
    const tbody = el('tbody');
    const cell = (v: number): HTMLElement => {
      const td = el('td', { class: 'nrl-num', text: v === 0 ? '—' : fmtMoneyCompact(v) });
      if (v < 0) td.classList.add('nrl-neg');
      return td;
    };
    for (const r of books.rows) tbody.append(el('tr', {}, el('td', { text: FINANCE_LINE_LABELS[r.line] }), cell(r.amount)));
    tbody.append(el('tr', { class: 'nrl-finance-pnl-net' }, el('td', { text: 'Net' }), cell(books.net)));
    tbody.append(el('tr', { class: 'nrl-books-closing' }, el('td', { text: 'Closing balance' }), el('td', { text: fmtMoney(books.closing), class: `nrl-num${books.closing < 0 ? ' nrl-neg' : ''}` })));
    table.append(tbody);
    // The two numbers that matter beside the table, which scrolls.
    const tile = (label: string, value: string, cls: string): HTMLElement =>
      el('div', { class: 'nrl-finance-tile' }, el('span', { class: 'nrl-label', text: label }), el('span', { class: `nrl-finance-big nrl-num ${cls}`, text: value }));
    const net = Math.round(books.net);
    sheet.append(el('div', { class: 'nrl-books-body' },
      el('div', { class: 'nrl-books-scroll' }, table),
      el('div', { class: 'nrl-books-keys' },
        tile('Net', `${net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(net))}`, net < 0 ? 'nrl-neg' : 'nrl-pos'),
        tile('Closing balance', fmtMoney(books.closing), books.closing < 0 ? 'nrl-neg' : ''),
        el('p', { class: 'nrl-books-summary', text: fmtNetClosing(books) }))));
  }
  return openScreen(sheet, undefined, 'history');
}

/**
 * Season's end: the review modal (#190) in a browser, after any match on
 * screen; the toast with ladder position / premiership where there is no
 * document (headless). Called once from main.ts. Returns unsubscribe.
 */
export function initSeasonEndFeedback(opts: { onChooseLeague?: (invitationLeagueId?: string) => HTMLElement } = {}): () => void {
  const offReview = initSeasonReview(opts);
  const offCompletion = initCareerCelebration();
  return () => { offReview(); offCompletion(); };
}

// ── Styles (History, a season's books and the season review) ─────────────────

const HISTORY_STYLE_ID = 'nrl-history-styles';

/** Inject History's stylesheet once (with Finance's, whose tiles and tables the books use). */
export function ensureHistoryStyles(): void {
  if (typeof document === 'undefined') return;
  ensureFinanceStyles();
  if (document.getElementById(HISTORY_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = HISTORY_STYLE_ID;
  style.textContent = HISTORY_CSS;
  document.head.appendChild(style);
}

export const HISTORY_CSS = `
/* 3l: one row a season, newest first; only the rows scroll. */
.nrl-history-tools { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; min-width: 0; }
/* One line: the summary gives way (its seasons are the rows below), then the views scroll sideways. */
.nrl-history-tools > .nrl-screen-sub { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nrl-history-tools > .nrl-seg { flex: 0 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.nrl-history-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; }
.nrl-history-table { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.nrl-history-rows { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 6px; }
/* SuperCOOKED 54: each season a ringed card; the best finish ringed and lettered green. */
.nrl-history-row {
  display: grid;
  grid-template-columns: 52px 80px 70px 44px minmax(0, 1fr) 104px 150px;
  align-items: center;
  column-gap: 8px;
  min-height: 52px;
  padding: 4px 8px;
  background: var(--nrl-panel);
  border: 1px solid var(--nrl-line);
  border-radius: 12px;
  font-size: 0.8125rem;
  box-sizing: border-box;
}
.nrl-history-row.nrl-history-headrow { min-height: 22px; padding: 0 9px; background: none; border: 0; border-radius: 0; flex: 0 0 auto; }
.nrl-history-headrow .nrl-label { font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.12em; }
.nrl-history-row:has(.nrl-history-best) { border-color: color-mix(in srgb, var(--nrl-pos) 45%, transparent); }
.nrl-history-row > span { min-width: 0; }
.nrl-history-row .nrl-num { font-weight: 500; }
.nrl-history-row .nrl-history-season { font-family: var(--nrl-f-display); font-size: 1rem; font-weight: 400; letter-spacing: -0.02em; }
.nrl-history-row small { display: block; font-family: var(--nrl-f-body); font-size: 0.6875rem; font-weight: 400; color: var(--nrl-muted); line-height: 1.3; letter-spacing: 0; text-transform: none; }
.nrl-history-finish { font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
.nrl-history-finish.nrl-history-best { color: var(--nrl-pos); }
.nrl-history-finish small { color: var(--nrl-accent); font-family: var(--nrl-f-label); font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.nrl-history-player { overflow-wrap: anywhere; }
.nrl-history-row:has(.nrl-history-league) { flex-shrink: 0; }
.nrl-history-league { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 2px; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-history-actions { display: flex; gap: 6px; justify-content: flex-end; }
.nrl-history-actions .nrl-btn { min-height: 34px; padding: 0 12px; font-size: 0.75rem; border-radius: 10px; background: transparent; border: 1px solid color-mix(in srgb, var(--nrl-text) 30%, transparent); font-family: var(--nrl-f-label); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
@media (pointer: coarse) { .nrl-history-actions .nrl-btn { min-height: 44px; } }
.nrl-history-empty { padding: 32px 16px; }
/* A narrow phone (667px): slimmer columns, and the season's note to two lines (the whole of it in its tooltip). */
@media (max-width: 700px) {
  .nrl-history-row { grid-template-columns: 48px 58px 62px 30px minmax(0, 1fr) 92px 128px; column-gap: 6px; }
  .nrl-history-player small { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .nrl-history-actions { gap: 4px; }
  .nrl-history-actions .nrl-btn { padding: 0 8px; font-size: 0.75rem; }
}
@media ${RAIL_QUERY} and (min-width: 601px) and (max-width: 740px) {
  .nrl-history-row { grid-template-columns: 34px 50px 50px 20px minmax(0, 1fr) 68px 116px; column-gap: 4px; }
  .nrl-history-actions .nrl-btn { min-width: 44px; padding-inline: 5px; }
}
@media (max-width: 600px) {
  .nrl-history .nrl-screen-head > .nrl-screen-titles { min-width: 0; max-width: 100%; }
  .nrl-history .nrl-season-tabs { min-width: 0; overflow-x: auto; }
  .nrl-history .nrl-season-tabs > .nrl-btn { flex: 0 0 auto; }
  .nrl-history-tools { gap: 4px; }
  .nrl-history-tools > .nrl-seg { flex-shrink: 1; max-width: 100%; }
  .nrl-history-row { grid-template-columns: minmax(34px, 0.6fr) minmax(56px, 1fr) minmax(54px, 1fr) minmax(26px, 0.5fr) minmax(0, 1.4fr); row-gap: 4px; }
  .nrl-history-row > :nth-child(5) { grid-column: 1 / -1; grid-row: 2; }
  .nrl-history-row > :nth-child(6) { grid-column: 5; grid-row: 1; text-align: right; }
  .nrl-history-row > :nth-child(7) { grid-column: 1 / -1; grid-row: 3; }
  .nrl-history-headrow > :nth-child(n+5):not(:nth-child(6)) { display: none; }
}
/* A short screen (568×320, or a toast under the sheet): the body scrolls as one, the views with the seasons. */
@media (max-height: 400px) {
  .nrl-history-body > .nrl-history-table, .nrl-history-body .nrl-history-rows { flex: none; min-height: auto; overflow: visible; }
}
@media (max-height: 340px) {
  .nrl-screen-region .nrl-history { padding-block: 2px; }
  .nrl-history :is(.nrl-screen-head, .nrl-history-tools) { margin-bottom: 0; }
  .nrl-history .nrl-history-headrow { min-height: 16px; }
}
.nrl-history-records { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); column-gap: 24px; align-content: start; }
/* SuperCOOKED 51 (THIS WEEK's rows): 28px label / value lines, the label in the muted body face, the value in Mono. */
.nrl-history-record { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 28px; border-top: 1px solid var(--nrl-button); font-size: 0.8125rem; }
.nrl-history-record > .nrl-label { font-family: var(--nrl-f-body); font-size: 0.8125rem; font-weight: 400; letter-spacing: 0; text-transform: none; color: var(--nrl-text-2); line-height: 1.3; min-width: 0; }
.nrl-history-record > span:last-child { text-align: right; font-family: var(--nrl-f-num); font-weight: 500; font-variant-numeric: tabular-nums; }
/* Retired players: each a ringed card like a season's row, his lines under his name. */
.nrl-history-records[data-retired-records] { gap: 8px 12px; }
.nrl-history-retired { padding: 8px 12px; background: var(--nrl-panel); border: 1px solid var(--nrl-line); border-radius: 12px; overflow-wrap: anywhere; font-size: 0.8125rem; color: var(--nrl-text-2); }
.nrl-history-retired h3 { margin: 0 0 2px; font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.06em; color: var(--nrl-text); }
.nrl-history-retired p { margin: 0; line-height: 1.4; }
.nrl-history-retired section { margin-top: 4px; }
.nrl-history-retired section h3 { font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.12em; color: var(--nrl-muted); }

.nrl-history-trophies { display: grid; gap: 8px; padding: 4px 0; }
.nrl-history-trophy { padding: 10px 14px; border-radius: 12px; background: var(--nrl-panel); border: 1px solid var(--nrl-line); overflow-wrap: anywhere; }
.nrl-history-trophy-title { display: flex; gap: 12px; align-items: center; }
.nrl-history-trophy-title > .nrl-honour-icon { flex: 0 0 auto; width: 48px; height: 51px; }
.nrl-history-trophy-title + h3 { margin-top: 10px; }
.nrl-history-trophy .nrl-history-title-reward { margin: 7px 0 0 60px; color: #ffe1a0; }
.nrl-history-trophy h2 { margin: 0; color: var(--nrl-accent); font-family: var(--nrl-f-display); font-size: 1.125rem; font-weight: 400; letter-spacing: -0.02em; text-transform: uppercase; line-height: 1.15; }
.nrl-history-trophy p { margin: 3px 0 0; font-size: 0.8125rem; color: var(--nrl-text-2); }
.nrl-history-trophy h3 { margin: 0 0 4px; font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-history-trophy-squad { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); gap: 0 12px; margin: 0; padding: 0; list-style: none; font-size: 0.8125rem; }
.nrl-history-trophy-squad li { min-height: 28px; display: flex; align-items: center; border-top: 1px solid var(--nrl-button); }

/* A season's books: the table scrolls, the net and the closing balance beside it. */
.nrl-books-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 460px) minmax(180px, 240px); gap: 16px; }
.nrl-books-scroll { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-books-keys { display: flex; flex-direction: column; gap: 6px; }
.nrl-books-summary { font-size: 0.75rem; color: var(--nrl-muted); margin: 0; }
/* The closing balance under the net's 2px rule: a label / value row like THIS WEEK's, the figure in Mono. */
.nrl-books-closing td { border-top: 1px solid var(--nrl-button); font-weight: 600; }
.nrl-books-closing td:first-child { color: var(--nrl-text); font-family: var(--nrl-f-label); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }

/* The season review (N7, #190; SuperCOOKED 61): the finish banner, then the season in labelled lines, two columns. */
.nrl-season-review { --nrl-toast-lift: 0px; }
.nrl-review-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-review-head { display: flex; align-items: center; gap: 16px; flex: 0 0 auto; padding: 10px 14px; margin-bottom: 8px; border-radius: 14px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); }
.nrl-review-head.nrl-review-premiers { box-shadow: inset 0 0 0 2px var(--nrl-accent); }
.nrl-review-what { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.nrl-review-kicker { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.18em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-review-finish { font-family: var(--nrl-f-label); font-size: 1.35rem; font-weight: 700; line-height: 1.14; overflow-wrap: anywhere; }
.nrl-review-place { font-size: .82rem; color: var(--nrl-text-2); }
.nrl-review-head [data-season-honour] { color: #ffe1a0; }
.nrl-review-medals { display: flex; gap: 2px; flex: none; }
.nrl-review-reward { display: flex; align-items: center; gap: 6px; }
.nrl-review-reward > img { flex: none; }
.nrl-review-reward > .nrl-honour-icon { width: 24px; height: auto; }
.nrl-review-note { font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-review-tools { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; }
.nrl-review-lines { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); column-gap: 24px; align-items: start; }
.nrl-review-col { display: flex; flex-direction: column; }
[data-library-review] { font-size: .8125rem; line-height: 1.4; padding: 10px 12px 0; overflow-wrap: anywhere; border: 1px solid var(--nrl-line); border-radius: 12px; background: var(--nrl-panel); }
[data-library-review] .nrl-label { color: var(--nrl-accent); margin-bottom: 4px; }
[data-library-review] summary { box-sizing: border-box; color: var(--nrl-text); min-height: 44px; padding: 12px 0; cursor: pointer; font-weight: 700; }
[data-library-review] ul { padding: 0 0 0 1rem; margin: 0 0 12px; }
[data-library-review] li { margin-bottom: 4px; }
[data-library-review] button { display: block; margin-top: 8px; }
[data-library-review] button[hidden] { display: none; }
.nrl-review-lines:has([data-library-review]) { grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); }
.nrl-review-line { display: grid; grid-template-columns: 6.25rem minmax(0, 1fr); gap: 10px; align-items: baseline; padding: 6px 0; border-bottom: 1px solid var(--nrl-button); font-size: 0.8125rem; color: var(--nrl-text); overflow-wrap: anywhere; }
.nrl-review-col > .nrl-review-line:last-child { border-bottom: 0; }
.nrl-review-line > .nrl-label { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.1em; color: var(--nrl-muted); overflow-wrap: normal; }
.nrl-review-why { margin: 4px 0 4px calc(6.25rem + 10px); font-size: 0.8125rem; line-height: 1.4; color: var(--nrl-text); overflow-wrap: anywhere; }
.nrl-review-objectives { list-style: none; margin: 0 0 4px calc(6.25rem + 10px); padding: 0; font-size: 0.75rem; }
.nrl-review-objectives li { padding: 1px 0; }
.nrl-review-good, .nrl-review-line.nrl-review-good > span:last-child { color: var(--nrl-pos); }
.nrl-review-bad, .nrl-review-line.nrl-review-bad > span:last-child { color: var(--nrl-neg); }
@media (max-height: 500px) {
  .nrl-review-head { padding: 6px 12px; gap: 12px; margin-bottom: 4px; }
}
@media (max-width: 700px) {
  .nrl-review-head { flex-wrap: wrap; }
  .nrl-review-what { flex-basis: calc(100% - 82px); }
  .nrl-review-tools { flex-wrap: wrap; }
}
@media (max-width: 620px) {
  .nrl-review-head .nrl-review-finish { font-size: 1.15rem; }
  .nrl-season-review:has([data-library-review]) .nrl-review-what { flex-basis: 200px; }
  .nrl-review-col:has([data-library-review]) { display: contents; }
  [data-library-review] { order: -1; }
}
`;
