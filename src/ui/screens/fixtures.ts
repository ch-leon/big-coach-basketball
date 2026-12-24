import { previewWeeklyFatigue } from '../../systems/fatiguePreview';
import { fatigueBonusMatchNote } from '../weeklyFatigue';
import { matchupRead, counterRead, fitRead } from '../matchupRead';
import { validTactics } from '../../systems/lineup';
// src/ui/screens/fixtures.ts — the League sheet: ladder + fixtures (BAK-184, WU-7;
// Broadcast Quiet 3h). Built from the src/ui/dom.ts helper kit (no Phaser).
// One sheet, two columns: the ladder on the left (the club's row starred, a
// dashed line under the last finals place, a rival's name opens its squad), the
// club's fixtures on the right (results, NEXT, the weeks to come) with a toggle
// to every game of every round. The NEXT row opens the next-match preview
// (N7, #183) as a dialog over the sheet. The dock stays usable with the sheet
// up, so it draws itself again when the week moves on under it (#603).
//
// Pure formatting helpers (fmtFixtureLine, ladderView, myFixtureRows, …) are
// exported so they can be unit-tested without a DOM (the vitest env is 'node',
// no jsdom — see vite.config.ts, matching the hud.ts / nav.ts convention).
//
// No nav registration here — the orchestrator wires openFixturesScreen /
// openLadderScreen into the nav bar (main.ts).

import { el, button, hintScroll, openModal, openScreen, ensureStyles, screenHead, RAIL_QUERY } from '../dom';
import { seasonTabs } from '../dockTabs';
import { getState, type GameState, type Fixture, type LadderRow, type RivalClub, type WeatherKind } from '../../core/state';
import { bus } from '../../core/events';
import { currentRound } from '../../core/season';
import { weekHeld } from '../../core/time';
import { playerMatchPending } from '../../systems/matchday';
import { leagueSeasonView, leagueFixtureActivity, remainingLeagueFixtures, leagueChoiceRequired, nextSeasonFixture, type LeagueFixtureView, type LeagueSeasonView } from '../../systems/leagueSeasonView';
import { CONVENTIONAL_FINALS_SIZE, PLAYER_ID } from '../../systems/fixtures';
import { seasonFormGuide, matchStage, nextFixture, nextMatchPreview, type ClubResult, type FormResult, type PreviewSide } from '../../systems/league';
import { SEASON_ROUNDS } from '../../config';
import { openRivalSquad } from './rivalSquad';
import { kickoffRoster, playerRivalContext, rivalSheet, rivalStyle } from '../../systems/rivalRound';
import { hasStaff } from '../../systems/staff';
import { styleLine, whenBehindLine } from '../tacticsBlurbs';
import { shortName } from '../../match/view/commentary';
import { buildOpenCupCard } from './openCupEntry';
import { starsForOverall } from '../../data/player';
import { ensurePartsStyles, starsEl } from '../parts';
import { buildIndividualChallengeCards } from './individualChallenges';
import { buildSkillsCampCard } from './playerAssignments';
import { ordinal } from '../../utils/ordinal';
import { fmtMoney } from '../../utils/money';
import { careerPath } from '../../systems/careerPath';
import { leagueTitleRewardPreview } from '../../systems/leagueTitleRewards';
import { openHistoryScreen } from './history';
import { finalsStatusRow, SEASON_STATUS_CSS } from '../seasonStatus';
import { boardWantsBlock, boardSummary } from '../boardGoals';

// ── Pure view helpers (unit-tested) ───────────────────────────────────────────

/** Map of clubId → display name for the current league. */
export function clubNameMap(clubs: readonly RivalClub[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const c of clubs) m[c.id] = c.name;
  return m;
}

/**
 * One-line summary of a fixture, e.g. "R7 · Reapers 18–12 Wolves" when played or
 * "R7 · Reapers v Wolves" when upcoming. `names` maps ids to display names;
 * unknown ids fall back to the raw id.
 */
export function fmtFixtureLine(f: Fixture, names: Record<string, string>): string {
  const home = names[f.homeId] ?? f.homeId;
  const away = names[f.awayId] ?? f.awayId;
  if (f.result) {
    return `${roundShort(f.round)} · ${home} ${f.result.homeScore}–${f.result.awayScore} ${away}`;
  }
  return `${roundShort(f.round)} · ${home} v ${away}`;
}

/** A ladder row projected for display, including 1-based position and diff. */
export interface LadderViewRow {
  pos: number;
  clubId: string;
  name: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  diff: number;
  points: number;
  isPlayer: boolean;
}

/**
 * Project the (already-sorted) ladder into display rows. Assumes the ladder is
 * in the order applyResult keeps it (position = array index + 1).
 */
export function ladderView(
  ladder: readonly LadderRow[],
  names: Record<string, string>,
  playerId: string = PLAYER_ID,
): LadderViewRow[] {
  return ladder.map((r, i) => ({
    pos: i + 1,
    clubId: r.clubId,
    name: names[r.clubId] ?? r.clubId,
    played: r.played,
    wins: r.wins,
    draws: r.draws,
    losses: r.losses,
    pointsFor: r.pointsFor,
    pointsAgainst: r.pointsAgainst,
    diff: r.pointsFor - r.pointsAgainst,
    points: r.points,
    isPlayer: r.clubId === playerId,
  }));
}

/** "R3: won 18–12 at home · R14: drew 10–10 away", or the first meeting. */
export function fmtHeadToHead(results: readonly ClubResult[]): string {
  if (results.length === 0) return 'First meeting this season';
  const verb = { W: 'won', D: 'drew', L: 'lost' } as const;
  return results
    .map((r) => `${r.label ?? `R${r.round}`}: ${verb[r.result]} ${r.pointsFor}–${r.pointsAgainst} ${r.home ? 'at home' : 'away'}${r.decider ? ` (${r.decider.replace(/-/g, ' ')})` : ''}`)
    .join(' · ');
}

/** The line under a side's name: "3rd · strength 70" (no place before the ladder exists). */
export function fmtSideLine(side: Pick<PreviewSide, 'ladderPos' | 'strength'>): string {
  const place = side.ladderPos > 0 ? `${ordinal(side.ladderPos)} · ` : '';
  return `${place}strength ${side.strength}`;
}

/** The conditions line: 'clear' → "Fine", 'rain' → "Rain", 'wind' → "Windy". */
export function fmtWeather(w: WeatherKind): string {
  return { clear: 'Fine', rain: 'Rain', wind: 'Windy' }[w];
}

/** Group fixtures by round number, ascending. */
export function fixturesByRound(fixtures: readonly Fixture[]): Array<{ round: number; fixtures: Fixture[] }> {
  const byRound = new Map<number, Fixture[]>();
  for (const f of fixtures) {
    const arr = byRound.get(f.round) ?? [];
    arr.push(f);
    byRound.set(f.round, arr);
  }
  return [...byRound.keys()]
    .sort((a, b) => a - b)
    .map((round) => ({ round, fixtures: byRound.get(round) as Fixture[] }));
}

/**
 * The ladder's heading (3h): "LADDER · AFTER R2" once a round is in, "LADDER ·
 * FINAL" in the finals, plain "LADDER" before a ball is kicked.
 */
export function ladderHeading(state: Pick<GameState, 'week' | 'league'> & Partial<Pick<GameState, 'clubId' | 'season' | 'competitions'>>): string {
  const view = leagueSeasonView(state);
  const played = (view?.ladder ?? state.league.ladder).reduce((m, r) => Math.max(m, r.played), 0);
  if (played === 0) return 'Ladder';
  if (view ? remainingLeagueFixtures(view).length === 0 : state.week > SEASON_ROUNDS) return 'Ladder · final';
  return `Ladder · after R${played}`;
}

/** The ladder's form column and its draws column show only when they say something (3h). */
export function ladderHasDraws(rows: readonly Pick<LadderViewRow, 'draws'>[]): boolean {
  return rows.some((r) => r.draws > 0);
}

/** A round's short label for a 24px column: R7, QF, SF, GF. */
export function roundShort(round: number): string {
  if (round <= 0) return `T${round + 2}`;
  if (round <= SEASON_ROUNDS) return `R${round}`;
  return { 'Quarter final': 'QF', 'Semi final': 'SF', 'Grand final': 'GF' }[matchStage(round) as string] ?? `R${round}`;
}

/** One row of "Your fixtures" (3h): round, opponent, H/A, and the result, NEXT or the week to come. */
export interface MyFixtureRow {
  label?: string;
  neutral?: boolean;
  slot?: number;
  fixtureId?: string;
  round: number;
  rd: string;
  opponentId: string;
  opponent: string;
  home: boolean;
  /** W/L/D once played, 'next' for the coming match, 'later' for the rest. */
  tone: FormResult | 'next' | 'later';
  /** "W 22–16", "NEXT", "Wk 4". */
  res: string;
}

/** The club's season one row a round, oldest first (fmtMyFixture's result, your score first). Pure. */
export function myFixtureRows(state: Pick<GameState, 'league' | 'week'> & Partial<Pick<GameState, 'clubId' | 'season' | 'competitions'>>, names: Record<string, string>, playerId: string = PLAYER_ID): MyFixtureRow[] {
  const view = leagueSeasonView(state);
  if (view) return view.fixtures.filter(f => f.fixture.homeId === playerId || f.fixture.awayId === playerId)
    .map(f => calendarFixtureRow(f, view, names, playerId));
  const next = nextFixture(state.league.fixtures, state.week, playerId);
  const out: MyFixtureRow[] = [];
  for (const { fixtures } of fixturesByRound(state.league.fixtures)) {
    const f = fixtures.find((x) => x.homeId === playerId || x.awayId === playerId);
    if (!f) continue;
    const home = f.homeId === playerId;
    const opponentId = home ? f.awayId : f.homeId;
    const m = fmtMyFixture(f, names, playerId);
    const tone: MyFixtureRow['tone'] = m.result ?? (f === next ? 'next' : 'later');
    const res = m.result ? `${m.result} ${m.score}` : tone === 'next' ? 'NEXT' : f.round <= 0 ? `Trial ${f.round + 2}` : `Wk ${f.round}`;
    out.push({ round: f.round, rd: roundShort(f.round), opponentId, opponent: names[opponentId] ?? opponentId, home, tone, res });
  }
  return out;
}

function calendarStageLabel(f: LeagueFixtureView, view: LeagueSeasonView): string {
  const provisional = f.instance === view.series && f.fixture.round === 3
    && f.status === 'scheduled' && f.fixture.id !== view.next?.fixture.id;
  return provisional ? `${f.stageLabel} if needed` : f.stageLabel;
}

/** Preserve actual scores and official deciders without turning a tied final into a draw. */
function calendarFixtureRow(f: LeagueFixtureView, view: LeagueSeasonView, names: Record<string, string>, playerId: string): MyFixtureRow {
  const home = f.fixture.homeId === playerId;
  const opponentId = home ? f.fixture.awayId : f.fixture.homeId;
  const score = f.fixture.result;
  const us = score ? home ? score.homeScore : score.awayScore : 0;
  const them = score ? home ? score.awayScore : score.homeScore : 0;
  const result: FormResult | undefined = f.status === 'completed' && score
    ? f.winnerId ? f.winnerId === playerId ? 'W' : 'L' : us > them ? 'W' : us < them ? 'L' : 'D' : undefined;
  const tone = result ?? (view.next?.fixture.id === f.fixture.id ? 'next' : 'later');
  const decider = f.decider && !['score', 'draw'].includes(f.decider) ? ` · ${f.decider.replace(/-/g, ' ')}` : '';
  const res = result ? `${result} ${us}–${them}${decider}` : f.status === 'cancelled' ? 'Cancelled'
    : f.instance.status === 'withdrawn' ? 'Withdrawn' : tone === 'next' ? 'NEXT' : f.status === 'pending' ? 'Pending' : f.dateLabel;
  return { round: f.fixture.round, rd: f.slot === null ? '—' : `W${f.slot}`, ...(f.slot === null ? {} : { slot: f.slot }), fixtureId: f.fixture.id,
    label: `${f.dateLabel} · ${calendarStageLabel(f, view)}`, opponentId, opponent: names[opponentId] ?? opponentId,
    home, neutral: f.fixture.neutral, tone, res };
}

function buildCalendarFixtures(state: GameState, view: LeagueSeasonView): LeagueColumn {
  const col = el('div', { class: 'nrl-league-col nrl-league-fixtures nrl-league-calendar-fixtures' });
  const label = el('span', { class: 'nrl-label nrl-league-label' });
  const list = el('div', { class: 'nrl-fixtures-list' });
  const names = clubLabels(state.league.clubs);
  let current: HTMLElement | null = null;
  const toggle = button('', () => { fixturesView = fixturesView === 'mine' ? 'all' : 'mine'; render(); scroll.reveal(); }, { class: 'nrl-fixtures-toggle' });
  const render = (): void => {
    current = null; list.replaceChildren();
    label.textContent = fixturesView === 'mine' ? 'Your fixtures' : 'League games';
    toggle.textContent = fixturesView === 'mine' ? 'All games ▸' : '◂ Yours';
    toggle.setAttribute('data-fixtures-view', fixturesView === 'mine' ? 'all' : 'mine');
    if (fixturesView === 'mine') {
      for (const f of view.fixtures.filter(f => f.fixture.homeId === view.clubId || f.fixture.awayId === view.clubId)) {
        const r = calendarFixtureRow(f, view, names, view.clubId);
        const attrs = { 'data-fixture-id': f.fixture.id, 'data-slot': f.slot === null ? 'undated' : String(f.slot), 'data-player': 'true',
          'aria-label': `${r.label} · ${r.opponent} · ${r.neutral ? 'Neutral' : r.home ? 'Home' : 'Away'} · ${r.res}` };
        const row = r.tone === 'next'
          ? el('button', { class: 'nrl-fixture-row nrl-fixture-mine', attrs: { ...attrs, type: 'button', 'data-next-row': '' }, onClick: () => openNextMatch() }, ...myFixtureParts(r))
          : el('div', { class: 'nrl-fixture-row nrl-fixture-mine', attrs }, ...myFixtureParts(r));
        const item = el('div', { class: 'nrl-calendar-fixture' },
          el('div', { class: 'nrl-label nrl-fixtures-round', text: r.label ?? '' }), row);
        if (r.tone === 'next') current = item;
        list.append(item);
      }
    } else {
      let dateGroup = '';
      let header: HTMLElement | undefined;
      for (const f of view.fixtures) {
        const group = `${f.dateLabel} · ${calendarStageLabel(f, view)}`;
        if (group !== dateGroup) {
          dateGroup = group;
          header = el('div', { class: 'nrl-label nrl-fixtures-round', text: group });
          list.append(header);
        }
        if (f.slot === state.week && leagueFixtureActivity(f) && header) {
          header.setAttribute('data-current', 'true'); current = header;
        }
        const fixture = f.fixture;
        const result = fixture.result;
        const score = result ? `${result.homeScore}–${result.awayScore}` : 'v';
        const status = f.status === 'cancelled' ? ' · Cancelled' : f.instance.status === 'withdrawn' && !result ? ' · Withdrawn' : f.status === 'pending' ? ' · Pending' : '';
        const decider = result && f.decider && !['score', 'draw'].includes(f.decider)
          ? ` · ${names[f.winnerId ?? ''] ?? f.winnerId} won by ${f.decider.replace(/-/g, ' ')}` : '';
        const line = el('div', { class: 'nrl-fixture', attrs: { 'data-fixture-id': fixture.id },
          text: `${names[fixture.homeId] ?? fixture.homeId} ${score} ${names[fixture.awayId] ?? fixture.awayId}${status}${decider}${fixture.neutral ? ' · Neutral' : ''}` });
        if (fixture.homeId === view.clubId || fixture.awayId === view.clubId) line.setAttribute('data-player', 'true');
        list.append(line);
      }
    }
    if (!list.children.length) list.append(el('p', { text: 'No scheduled fixtures.' }));
  };
  const scroll = columnScroll(list, () => centreIn(list, current));
  render();
  const currentText = view.choiceRequired ? 'League selection required' : `Week ${state.week} · ${view.currentLabel}`;
  const next = view.choiceRequired ? null : nextOpponentCard(state);
  // The next card already says which week and stage it is; the line repeats it only without one.
  col.append(...(next ? [next] : []), el('div', { class: 'nrl-fixtures-head' }, label, toggle),
    ...(next ? [] : [el('p', { class: 'nrl-league-foot', text: currentText })]), list);
  return { el: col, ...scroll };
}

// ── DOM screens ────────────────────────────────────────────────────────────────

/** One "Your fixtures" row's parts: round, opponent, H / A, result. */
export function myFixtureParts(r: MyFixtureRow): HTMLElement[] {
  return [
    el('span', { class: 'nrl-fixture-rd', text: r.rd }),
    // H / A beside the name, not in it (#616): a long opponent is cut, never the marker.
    el('span', { class: 'nrl-fixture-opp', text: `v ${r.opponent}` }),
    el('span', { class: 'nrl-fixture-ha', text: r.neutral ? 'N' : r.home ? 'H' : 'A', attrs: { title: r.neutral ? 'Neutral' : r.home ? 'Home' : 'Away' } }),
    el('span', { class: `nrl-fixture-res nrl-fixture-${r.tone}`, text: r.tone === 'next' ? 'NEXT ▸' : r.res }),
  ];
}

/**
 * The forecast for the player's next match: state.weather between weeks is the
 * coming week's (rolled at the end of the last), so it counts only when the next
 * fixture is this coming week's. Pure.
 */
export function forecastFor(state: Pick<GameState, 'league' | 'week' | 'weather' | 'preseason'> & Partial<Pick<GameState, 'clubId' | 'season' | 'competitions'>>): WeatherKind | undefined {
  const f = nextSeasonFixture(state);
  return f && (f.slot ?? f.round) === (state.competitions?.leagueCareer ? state.week : currentRound(state)) ? state.weather : undefined;
}

/** No club's name on the ladder is longer than this (QA finding 3: long names wrapped at 844px). */
export const LADDER_NAME_MAX = 16;

/**
 * What the ladder and the fixtures call each club (#351 X4): one rule for every
 * club, its short name ("Woolloomooloo Wolves" → "Wolves", as the match report
 * says it), unless two clubs share one: those keep their whole names.
 */
export function clubLabels(clubs: readonly { id: string; name: string }[]): Record<string, string> {
  const count = new Map<string, number>();
  for (const c of clubs) count.set(shortName(c.name), (count.get(shortName(c.name)) ?? 0) + 1);
  const m: Record<string, string> = {};
  for (const c of clubs) m[c.id] = (count.get(shortName(c.name)) ?? 0) > 1 ? c.name : shortName(c.name);
  return m;
}

/** Open SEASON ▸ Fixtures or Ladder (#1377: SEASON holds both keys; one sheet shows the two side by side). */
export interface LeagueScreenOptions { onChooseLeague?: () => void }

export function openFixturesScreen(opts: LeagueScreenOptions = {}): HTMLElement {
  return openLeagueScreen('fixtures', opts);
}

/** Open the League sheet from somewhere that asked for the ladder (the Guide). */
export function openLadderScreen(opts: LeagueScreenOptions = {}): HTMLElement {
  return openLeagueScreen('ladder', opts);
}

/**
 * The ladder and the fixtures, side by side (3h; they used to be two tabs). Both
 * are drawn again when the state changes under the open sheet (#603): a week
 * advanced from the dock, a rival renamed in the squad sheet over this one.
 */
function openLeagueScreen(key: 'fixtures' | 'ladder', opts: LeagueScreenOptions): HTMLElement {
  ensureLeagueStyles();
  const sheet = el('div', { class: 'nrl-screen nrl-league' });
  // SEASON's segments over the ladder's column (#1377).
  const head = screenHead('', { lead: [seasonTabs(key)] });
  let cols: LeagueColumn[] = [];
  const drop = (): void => { for (const c of cols) c.drop?.(); };
  const draw = (): void => {
    const state = getState();
    drop();
    cols = [buildLadder(state), buildFixtures(state)];
    const view = leagueSeasonView(state);
    sheet.classList.toggle('nrl-league-calendar', !!view);
    // The strip (#1651): the league's name and one chip each for the board,
    // the career path and the season's cups and camps; a tap opens that block under the strip.
    let choice: HTMLElement | null = null;
    let about: HTMLElement | null = null;
    let aboutLabel = 'About this league';
    const extras: HTMLElement[] = [];
    if (view) {
      const path = careerPath(state);
      const format = `Nines · ${view.fieldSize} clubs · ${view.regularRounds} regular rounds · ${view.finalsSize ? `Top ${view.finalsSize} finals` : 'No finals'} · ${view.calendar.slots.length} weeks`;
      about = path ? buildCareerPath(state, view.division.rank, path, format)
        : el('section', { class: 'nrl-league-path', attrs: { 'aria-label': 'This league' } },
          el('h3', { text: view.division.name }), el('p', { class: 'nrl-league-path-format', text: format }), el('p', { text: view.goal }));
      if (path) aboutLabel = 'Career path';
      const cup = buildOpenCupCard(state, () => sheet.querySelector('[data-open-cup-details]'));
      const camp = buildSkillsCampCard(state, () => sheet.querySelector('[data-camp-details]'));
      extras.push(...(camp ? [camp] : []), ...(cup ? [cup] : []), ...buildIndividualChallengeCards(state));
      // A league still to choose keeps its heading and the button: that is the one thing to do here.
      const heading = el('div', { class: 'nrl-league-calendar-heading' },
        el('h2', { text: view.division.name }), el('p', { text: format }));
      if (view.choiceRequired) {
        choice = heading;
        heading.append(el('p', { text: view.phase === 'initial-choice' ? 'Choose and confirm your league before playing. This is the proposed opening schedule.' : 'Season complete. Choose your next league before playing.' }));
        if (opts.onChooseLeague && !state.sacked) {
          const choose = button(view.phase === 'initial-choice' ? 'Choose league' : 'Choose next league', () => {
            const live = getState();
            if (!live.sacked && !weekHeld() && !playerMatchPending() && leagueChoiceRequired(live)) opts.onChooseLeague?.();
          }, { class: 'nrl-btn-primary' });
          choose.setAttribute('data-choose-league', '');
          heading.append(choose);
        }
      }
    }
    // "The board wants" (#1379) behind the strip's first chip; the finals atop the fixtures (#1378).
    const board = boardWantsBlock(state, 'ladder');
    const strip = leagueStrip(view?.division.name ?? null, [
      ...(board ? [{ id: 'board' as const, label: 'Board', sub: boardSummary(state), body: [board] }] : []),
      ...(about ? [{ id: 'about' as const, label: aboutLabel, body: [about] }] : []),
      ...(extras.length ? [{ id: 'extras' as const, label: 'Cups & camps', sub: { text: String(extras.length), tone: 'warn' as const }, body: extras }] : []),
    ]);
    cols[0]!.el.prepend(...(choice ? [choice] : []), ...(strip ? [strip] : []));
    const finals = finalsStatusRow(state);
    if (finals) cols[1]!.el.prepend(finals);
    sheet.replaceChildren(head, ...cols.map((c) => c.el));
  };
  // Each column goes back where it was, and the preview over the sheet is of the match now coming.
  const redraw = (): void => {
    const were = cols.map((c) => c.where());
    const top = sheet.scrollTop; // the sheet's own scroll, put back after the redraw
    draw();
    sheet.scrollTop = top;
    cols.forEach((c, i) => c.resume(were[i]));
    if (nextCard?.isConnected) nextMatchCard(getState(), nextCard);
  };
  // At most once a frame: a long advance emits a change a week, and more inside one.
  let frame: number | null = null;
  const soon = (): void => {
    // A match starting closes the sheet and the week's change comes after: nothing to draw.
    if (!sheet.isConnected) return;
    if (typeof requestAnimationFrame !== 'function') { redraw(); return; }
    frame ??= requestAnimationFrame(() => { frame = null; redraw(); });
  };
  draw();
  const off = bus.on('state:changed', soon);
  const opened = openScreen(sheet, () => {
    off();
    drop();
    if (frame !== null) cancelAnimationFrame(frame);
  }, key);
  // Once laid out: the club's row and the next match in view.
  const settle = (): void => { for (const c of cols) c.reveal(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(settle);
  else settle();
  return opened;
}

/** The strip's blocks (#1651): the board, the league and its career path, the season's cups and camps. */
type LeaguePanel = 'board' | 'about' | 'extras';
interface StripItem { id: LeaguePanel; label: string; sub?: { text: string; tone: 'pos' | 'warn' | 'neg' | 'quiet'; patience?: number; max?: number }; body: HTMLElement[] }

/** The block open under the strip: held while the sheet is drawn again (a week, a signing) and between visits. */
let leaguePanel: LeaguePanel | null = null;

/**
 * One line over the ladder (#1651): the league's name, then a chip a block, each with its state in
 * a few words. A tap opens that block under the line, another closes it; one is open at a time, so
 * the ladder is never more than one block down. The closed blocks stay in the page, hidden.
 */
function leagueStrip(name: string | null, items: StripItem[]): HTMLElement | null {
  if (!items.length && !name) return null;
  if (!items.some((i) => i.id === leaguePanel)) leaguePanel = null;
  const bodies = items.map((item) => el('div', { class: 'nrl-league-panel', attrs: { id: `nrl-league-panel-${item.id}`, 'data-league-panel': item.id } }, ...item.body));
  const chips = items.map((item) => {
    const chip = el('button', { class: 'nrl-league-chip', attrs: { type: 'button', 'aria-controls': `nrl-league-panel-${item.id}`, 'data-league-chip': item.id } },
      el('span', { class: 'nrl-league-chip-label', text: item.label }),
      ...(item.sub ? [el('span', { class: `nrl-league-chip-sub nrl-league-tone-${item.sub.tone}`, text: item.sub.text })] : []),
      // Board patience as the board block's pips, small: red at two or less.
      ...(item.sub?.max ? [el('span', { class: `nrl-league-chip-pips${(item.sub.patience ?? 0) <= 2 ? ' nrl-league-chip-pips-low' : ''}`,
        attrs: { 'aria-label': `Patience ${item.sub.patience} of ${item.sub.max}`, title: `Board patience ${item.sub.patience}/${item.sub.max}` } },
      ...Array.from({ length: item.sub.max }, (_, i) => el('i', { class: i < (item.sub!.patience ?? 0) ? 'on' : '' })))] : []),
      el('span', { class: 'nrl-league-chip-go', attrs: { 'aria-hidden': 'true' } }));
    chip.addEventListener('click', () => { leaguePanel = leaguePanel === item.id ? null : item.id; show(); });
    return chip;
  });
  const show = (): void => {
    items.forEach((item, i) => {
      chips[i]!.setAttribute('aria-expanded', String(leaguePanel === item.id));
      bodies[i]!.hidden = leaguePanel !== item.id;
    });
  };
  show();
  return el('div', { class: 'nrl-league-top', attrs: { 'data-league-strip': '' } },
    el('div', { class: 'nrl-league-strip', attrs: { role: 'group', 'aria-label': 'This season' } },
      ...(name ? [el('h2', { class: 'nrl-league-strip-name', text: name })] : []),
      el('div', { class: 'nrl-league-chips' }, ...chips)),
    ...bodies);
}

function buildCareerPath(state: GameState, rank: number, path: NonNullable<ReturnType<typeof careerPath>>, format: string): HTMLElement {
  const titleReward = path.prize && leagueTitleRewardPreview(state, rank);
  const winSeason = path.firstWinSeason;
  return el('section', { class: 'nrl-league-path', attrs: { 'aria-label': 'Career path', 'data-league-career-path': '' } },
    el('h3', { text: 'Career path' }),
    el('p', { class: 'nrl-league-path-format', text: format }),
    el('ol', { attrs: { role: 'list' } }, ...path.steps.map(step => el('li', {
      attrs: step.current ? { 'aria-current': 'step' } : {},
    }, el('strong', { text: step.name }), el('span', { text: step.detail })))),
    ...(!path.seriesInPlay || !path.seriesLine ? [el('p', { attrs: { 'data-career-path-next': '' }, text: path.next })] : []),
    ...(path.seriesLine ? [el('p', { attrs: { 'data-champions-series-score': '' }, text: path.seriesLine })] : []),
    ...(path.prize ? [el('p', { class: 'nrl-league-path-prize', text: `Title prize this season · ${fmtMoney(path.prize.amount)}` })] : []),
    ...(titleReward ? [el('p', { class: 'nrl-league-path-prize', text: titleReward })] : []),
    ...(winSeason === undefined ? [] : [button('View first Series win', () => openHistoryScreen(winSeason), { class: 'nrl-btn-outline' })]),
  );
}

/** Scroll `row` into the middle of `box` without moving anything outside it. */
function centreIn(box: HTMLElement, row: HTMLElement | null): void {
  if (!row || box.scrollHeight <= box.clientHeight) return;
  const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  box.scrollTop = Math.max(0, top - (box.clientHeight - row.offsetHeight) / 2);
}

/** Where a column's scroll box sits, and whether the player put it there. */
interface ScrollSpot { top: number; left: number; byHand: boolean }

/** One column of the sheet, and its scroll box through a redraw (#603). */
interface LeagueColumn {
  el: HTMLElement;
  /** Bring the column's row (the club's, the coming match) into view. */
  reveal(): void;
  /** Where its box sits now, read before the column is drawn again. */
  where(): ScrollSpot;
  /** Put this column, just drawn, where the one before it was. */
  resume(at: ScrollSpot): void;
  /** Let go of the box as the column is replaced or the sheet closes: the shared size observer would hold every old ladder. */
  drop?(): void;
}

/**
 * A column's scroll through a redraw (#603). reveal() notes where it left the
 * box: a box still there has not been scrolled by hand, so the column drawn in
 * its place follows its row again (the club moves on the ladder, NEXT moves down
 * a round); one the player scrolled goes back to where he put it.
 */
function columnScroll(box: HTMLElement | null | (() => HTMLElement), show: () => void): Omit<LeagueColumn, 'el'> {
  const currentBox = (): HTMLElement | null => typeof box === 'function' ? box() : box;
  let rest = 0;
  let held = false;
  const reveal = (): void => { show(); rest = currentBox()?.scrollTop ?? 0; held = false; };
  return {
    reveal,
    where: () => {
      const node = currentBox();
      return { top: node?.scrollTop ?? 0, left: node?.scrollLeft ?? 0, byHand: held || Math.abs((node?.scrollTop ?? 0) - rest) > 1 };
    },
    resume: (at) => {
      const node = currentBox();
      if (!node) return;
      node.scrollLeft = at.left;
      if (!at.byHand) { reveal(); return; }
      node.scrollTop = at.top;
      held = true;
    },
  };
}

// ── The ladder ─────────────────────────────────────────────────────────────────

/** The form guide as W/D/L pips (N7, #183), oldest first; a dash before any result. */
function formCells(form: readonly FormResult[]): HTMLElement {
  if (form.length === 0) return el('span', { class: 'nrl-form nrl-form-empty', text: '–', attrs: { 'aria-label': 'No results yet' } });
  const span = el('span', { class: 'nrl-form', attrs: { 'aria-label': `Form: ${form.join(' ')}`, title: `Last ${form.length}, oldest first` } });
  for (const r of form) span.append(el('i', { class: `nrl-form-${r}`, text: r }));
  return span;
}

/**
 * The ladder (3h): pos, club, P, W, (D only once a club has drawn), L, +/−,
 * PTS, and the last five where the sheet is wide enough. The club's row is
 * starred; a dashed line falls under the last finals place; a rival's row
 * opens its squad (#74).
 */
function buildLadder(state: GameState): LeagueColumn {
  const col = el('div', { class: 'nrl-league-col nrl-league-ladder' });
  const view = leagueSeasonView(state);
  const ladder = view?.ladder ?? state.league.ladder;
  const clubs = view?.clubs ?? state.league.clubs;
  if (ladder.length === 0) {
    col.append(el('div', { class: 'nrl-label nrl-league-label', text: 'Ladder' }), el('p', { class: 'nrl-league-empty', text: 'No ladder yet — season not started.' }));
    return { el: col, ...columnScroll(null, () => {}) };
  }
  const names = clubLabels(clubs);
  const full = clubNameMap(clubs);
  const rows = ladderView(ladder, names, state.clubId);
  const draws = ladderHasDraws(rows);
  const cut = Math.min(view?.finalsSize ?? CONVENTIONAL_FINALS_SIZE, rows.length);

  const table = el('table', { class: `nrl-table nrl-ladder-table${draws ? ' nrl-ladder-draws' : ''}` });
  const cols = ['pos', 'club', 'n', 'n', ...(draws ? ['n'] : []), 'n', 'diff', 'pts', 'form'];
  table.append(el('colgroup', {}, ...cols.map((c) => el('col', { class: `nrl-ladder-col-${c}` }))));
  const head = el('tr', {},
    el('th', { attrs: { 'aria-label': 'Position' } }),
    el('th', { class: 'nrl-ladder-club-head', text: 'Club' }),
    ...['P', 'W', ...(draws ? ['D'] : []), 'L', '+/−', 'Pts'].map((h) => el('th', { class: 'nrl-num', text: h })),
    el('th', { class: 'nrl-ladder-form', text: 'Form' }),
  );
  table.append(el('thead', {}, head));

  const tbody = el('tbody');
  let mine: HTMLElement | null = null;
  for (const r of rows) {
    const club = r.isPlayer ? undefined : state.league.clubs.find((x) => x.id === r.clubId);
    const name = r.isPlayer ? `★ ${r.name}` : r.name;
    // A rival's name opens its squad (#74); the whole row takes the tap.
    const nameCell = club?.squad
      ? el('td', { class: 'nrl-ladder-name' }, el('button', { class: 'nrl-ladder-club', text: name, attrs: { type: 'button', title: full[r.clubId] ?? r.name } }))
      : el('td', { class: 'nrl-ladder-name', text: name, attrs: { title: full[r.clubId] ?? r.name } });
    const diff = r.diff > 0 ? `+${r.diff}` : r.diff < 0 ? `−${-r.diff}` : '0';
    const tr = el('tr', {},
      el('td', { class: 'nrl-num nrl-ladder-pos', text: String(r.pos) }),
      nameCell,
      ...[r.played, r.wins, ...(draws ? [r.draws] : []), r.losses].map((v) => el('td', { class: 'nrl-num', text: String(v) })),
      el('td', { class: 'nrl-num nrl-ladder-diff', text: diff }),
      el('td', { class: 'nrl-num nrl-ladder-pts', text: String(r.points) }),
      // Last five, oldest first (N7, #183). How a side plays is on its squad page (#351 X4).
      el('td', { class: 'nrl-ladder-form' }, formCells(seasonFormGuide(state, r.clubId))),
    );
    if (r.isPlayer) { tr.setAttribute('data-player', 'true'); mine = tr; }
    if (r.pos === cut && cut < rows.length) tr.setAttribute('data-cut', '');
    if (club?.squad) {
      tr.classList.add('nrl-ladder-rival');
      tr.addEventListener('click', () => openRivalSquad(club));
    }
    tbody.append(tr);
  }
  table.append(tbody);
  const scroll = el('div', { class: 'nrl-ladder-scroll' }, table);
  // Short League screens scroll the heading and table together, avoiding a
  // second vertical scroll box with only a sliver left for the ladder.
  const scrollBox = (): HTMLElement => view && typeof getComputedStyle === 'function' && getComputedStyle(col).overflowY === 'auto' ? col : scroll;
  const drops = [hintScroll(scroll), ...(view ? [hintScroll(col)] : [])];
  const drop = (): void => { for (const off of drops) off(); };
  // SuperCOOKED 23: "LADDER" over the table, the round it stands after and the finals cut on the right.
  const [title, ...after] = ladderHeading(state).split(' · ');
  col.prepend(el('div', { class: 'nrl-ladder-top' },
    el('span', { class: 'nrl-ladder-heading' }, el('span', { class: 'nrl-ladder-title', text: title! }), ...(after.length ? [el('span', { class: 'nrl-ladder-after', text: ` · ${after.join(' · ')}` })] : [])),
    el('span', { class: 'nrl-ladder-note', text: cut ? `Top ${cut} play finals` : 'No finals' })));
  col.append(scroll, el('div', { class: 'nrl-league-foot', text: 'Tap a club for its squad' }));
  return { el: col, drop, ...columnScroll(scrollBox, () => {
    // Start at the goal on a short screen; the whole table is reached by scrolling.
    if (scrollBox() === scroll) centreIn(scroll, mine);
  }) };
}

// ── The fixtures ───────────────────────────────────────────────────────────────

/** "Your fixtures" or every game (#351 X2); the choice holds while the game is open. */
let fixturesView: 'mine' | 'all' = 'mine';

/** One round of the player's season: "R7 · v Wolves (H)", and the result once played, his score first. */
export function fmtMyFixture(f: Fixture, names: Record<string, string>, playerId: string = PLAYER_ID): { label: string; result: FormResult | null; score: string } {
  const home = f.homeId === playerId;
  const opp = names[home ? f.awayId : f.homeId] ?? (home ? f.awayId : f.homeId);
  const stage = f.round <= 0 ? `Trial ${f.round + 2}` : f.round > SEASON_ROUNDS ? matchStage(f.round) : `R${f.round}`;
  const label = `${stage} · ${home ? 'v' : 'at'} ${opp}`;
  if (!f.result) return { label, result: null, score: '' };
  const us = home ? f.result.homeScore : f.result.awayScore;
  const them = home ? f.result.awayScore : f.result.homeScore;
  return { label, result: us > them ? 'W' : us < them ? 'L' : 'D', score: `${us}–${them}` };
}

/**
 * The right column (3h): the club's fixtures, one 38px row a round (the NEXT
 * row opens the next-match preview), or every game of every round. Scrolled so
 * the coming round is in view.
 */
function buildFixtures(state: GameState): LeagueColumn {
  const view = leagueSeasonView(state);
  if (view) return buildCalendarFixtures(state, view);
  const col = el('div', { class: 'nrl-league-col nrl-league-fixtures' });
  const label = el('span', { class: 'nrl-label nrl-league-label' });
  const list = el('div', { class: 'nrl-fixtures-list' });
  if (state.league.fixtures.length === 0) {
    label.textContent = 'Your fixtures';
    col.append(el('div', { class: 'nrl-fixtures-head' }, label), el('p', { class: 'nrl-league-empty', text: 'No fixtures yet — season not started.' }));
    return { el: col, ...columnScroll(null, () => {}) };
  }
  const names = clubLabels(state.league.clubs);
  const toggle = button('', () => { fixturesView = fixturesView === 'mine' ? 'all' : 'mine'; render(); scroll.reveal(); }, { class: 'nrl-fixtures-toggle' });
  let current: HTMLElement | null = null;

  const render = (): void => {
    current = null;
    list.replaceChildren();
    toggle.setAttribute('data-fixtures-view', fixturesView === 'mine' ? 'all' : 'mine');
    if (fixturesView === 'mine') {
      label.textContent = 'Your fixtures';
      toggle.textContent = 'All games ▸';
      let lastPlayed: HTMLElement | null = null;
      for (const r of myFixtureRows(state, names)) {
        const parts = myFixtureParts(r);
        // The coming match opens its preview: who, form, how they play, their best, head to head.
        const row = r.tone === 'next'
          ? el('button', { class: 'nrl-fixture-row nrl-fixture-mine', attrs: { type: 'button', 'data-next-row': '', 'aria-label': `Next: ${r.round <= 0 ? `trial ${r.round + 2}` : `round ${r.round}`} v ${r.opponent}, preview` }, onClick: () => openNextMatch() }, ...parts)
          : el('div', { class: 'nrl-fixture-row nrl-fixture-mine' }, ...parts);
        row.setAttribute('data-player', 'true');
        row.setAttribute('data-round', String(r.round));
        if (r.tone === 'next') current = row;
        else if (r.tone !== 'later') lastPlayed = row;
        list.append(row);
      }
      current ??= lastPlayed;
      return;
    }
    label.textContent = 'All games';
    toggle.textContent = '◂ Yours';
    for (const { round, fixtures } of fixturesByRound(state.league.fixtures)) {
      const header = el('div', { class: 'nrl-label nrl-fixtures-round', text: round <= 0 ? `Pre-season trial ${round + 2}` : round > SEASON_ROUNDS ? `Finals · ${roundShort(round)}` : `Round ${round}` });
      if (round === currentRound(state)) { header.setAttribute('data-current', 'true'); current = header; }
      list.append(header);
      for (const f of fixtures) {
        const line = el('div', { class: 'nrl-fixture', text: fmtFixtureLine(f, names).replace(/^[RT]\d+ · /, '') });
        if (f.homeId === PLAYER_ID || f.awayId === PLAYER_ID) line.setAttribute('data-player', 'true');
        list.append(line);
      }
    }
  };
  const scroll = columnScroll(list, () => {
    if (!current) return;
    if (fixturesView === 'all') list.scrollTop = Math.max(0, current.offsetTop - list.offsetTop);
    else centreIn(list, current);
  });
  render();
  const next = nextOpponentCard(state);
  col.append(...(next ? [next] : []), el('div', { class: 'nrl-fixtures-head' }, label, toggle), list);
  return { el: col, ...scroll };
}

/**
 * The next opponent at the top of the club's fixtures (SuperCOOKED 23): the stage and where, their stars,
 * "v Them" or "@ Them" by a stripe in their colour, then their place, record and this season's meetings.
 * A tap opens the full preview, as the NEXT row does. Null with no match to come.
 */
export function nextOpponentCard(state: GameState): HTMLElement | null {
  const p = nextMatchPreview(state);
  if (!p) return null;
  ensurePartsStyles();
  const stage = p.label ?? (p.stage === 'Trial' ? `Trial ${p.round + 2}` : p.stage === 'Round' ? `Round ${p.round}` : p.stage);
  const where = p.neutral ? 'Neutral' : p.home ? 'Home' : 'Away';
  const view = leagueSeasonView(state);
  const row = (view?.ladder ?? state.league.ladder).find((r) => r.clubId === p.opponent.id);
  const record = row && row.played > 0 ? `won ${row.wins}, lost ${row.losses}${row.draws ? `, drew ${row.draws}` : ''}` : 'no games yet';
  // A place on a ladder nobody has played on yet says nothing.
  const place = p.opponent.ladderPos > 0 && row && row.played > 0 ? `${ordinal(p.opponent.ladderPos)} · ` : '';
  const stripe = el('span', { class: 'nrl-next-card-stripe', attrs: { 'aria-hidden': 'true' } });
  stripe.style.background = p.opponent.colors[0];
  const card = el('button', {
    class: 'nrl-next-card',
    attrs: { type: 'button', 'data-next-card': '', 'aria-label': `Next: ${stage}, ${where}, ${p.home || p.neutral ? 'v' : 'at'} ${p.opponent.name}. Preview` },
    onClick: () => openNextMatch(),
  },
  el('span', { class: 'nrl-next-card-top' },
    el('span', { class: 'nrl-next-card-when', text: `Next · ${stage} · ${where}` }),
    starsEl(starsForOverall(p.opponent.strength), { size: 12 })),
  // The name the ladder and the fixtures under it use ("Cutters"); the preview has the whole of it.
  el('span', { class: 'nrl-next-card-who' }, stripe, el('span', { class: 'nrl-next-card-name', attrs: { title: p.opponent.name },
    text: `${p.home || p.neutral ? 'v' : '@'} ${clubLabels(view?.clubs ?? state.league.clubs)[p.opponent.id] ?? p.opponent.name}` })),
  el('span', { class: 'nrl-next-card-line', text: `${place}${record} · ${fmtHeadToHead(p.headToHead)}` }));
  return card;
}

/** The preview last opened: the League sheet under it fills it again when the week moves on (#603). */
let nextCard: HTMLElement | null = null;

/**
 * The next-match preview (N7, #183), opened from the NEXT row as a dialog over
 * the sheet: who, where, both sides' place, strength and form, how they play
 * (and, with the Analyst, what they switch to behind), the opponent's best three,
 * this season's meetings, and the forecast: the fixtures system rolls next
 * week's weather at the end of this one (N14), so it shows when the match is
 * this coming week's.
 */
export function openNextMatch(state: GameState = getState()): HTMLElement {
  ensureLeagueStyles();
  nextCard = nextMatchCard(state);
  return openModal(nextCard, { class: 'nrl-next-modal', region: true, closeButton: true });
}

/** The preview's card, or `card` filled again from `state`. */
function nextMatchCard(state: GameState, card: HTMLElement = el('div', { class: 'nrl-next-match', attrs: { 'data-next-match': '' } })): HTMLElement {
  card.replaceChildren();
  const forecast = forecastFor(state);
  const p = nextMatchPreview(state, forecast ? { weather: forecast } : {});
  if (!p) {
    const view = leagueSeasonView(state);
    const text = view ? view.choiceRequired ? 'Choose a league before playing' : `${view.currentLabel} · no scheduled club match` : state.week > SEASON_ROUNDS ? 'No more matches this season' : 'No match this week';
    card.append(el('div', { class: 'nrl-next-head' }, el('span', { class: 'nrl-next-label', text: 'Next match' }), el('span', { class: 'nrl-next-where', text })));
    return card;
  }
  const stage = p.label ?? (p.stage === 'Trial' ? `Pre-season trial ${p.round + 2}` : p.stage === 'Round' ? `Round ${p.round}` : p.stage);
  card.append(el('div', { class: 'nrl-next-head' },
    el('span', { class: 'nrl-next-label', text: 'Next match' }),
    el('span', { class: 'nrl-next-where', text: `${stage} · ${p.neutral ? 'Neutral' : p.home ? 'Home' : 'Away'}` }),
  ));

  const oppClub = state.league.clubs.find((c) => c.id === p.opponent.id);
  // The opponent's name opens its squad, as on the ladder (#74).
  const oppName = oppClub?.squad
    ? el('button', { class: 'nrl-ladder-club nrl-next-name', text: p.opponent.name, attrs: { type: 'button' }, onClick: () => openRivalSquad(oppClub) })
    : el('span', { class: 'nrl-next-name', text: p.opponent.name });
  const sideRow = (side: PreviewSide, name: Node, attr: string): HTMLElement => el(
    'div', { class: 'nrl-next-side', attrs: { [attr]: '' } },
    el('span', { class: 'nrl-next-swatch', attrs: { style: `background:${side.colors[0]};border-color:${side.colors[1]}` } }),
    el('div', { class: 'nrl-next-side-text' }, el('div', {}, name), el('div', { class: 'nrl-next-meta', text: fmtSideLine(side) })),
    // The squares say what they are (#349 X5).
    el('span', { class: 'nrl-next-form' }, el('small', { class: 'nrl-label', text: 'Last 5' }), formCells(side.form)),
  );
  card.append(el('div', { class: 'nrl-next-sides' },
    sideRow(p.opponent, oppName, 'data-next-opponent'),
    sideRow(p.you, el('span', { class: 'nrl-next-name', text: `★ ${p.you.name}` }), 'data-next-you'),
  ));

  const lines = el('div', { class: 'nrl-next-lines' });
  const line = (label: string, text: string): void => {
    lines.append(el('div', { class: 'nrl-next-line', attrs: { 'data-preview-line': label } }, el('span', { class: 'nrl-label', text: label }), el('span', { text })));
  };
  // How they play (N11): the style of the nine they would field today; the Guide's Tactics page explains the words.
  if (oppClub) {
    const ours = kickoffRoster(state);
    const context = playerRivalContext(state, ours);
    const style = rivalStyle(oppClub, context);
    const theirs = rivalSheet(oppClub, context).roster ?? [];
    line('They play', `${styleLine(style)} · ${fitRead(theirs, style.attack).stars} / ${fitRead(theirs, style.defence).stars}`);
    line('Matchup', matchupRead(ours, theirs, validTactics(state.lineup.tactics), style));
    line('Counters', counterRead(ours, style.defence));
    // The Analyst (N14): what they step to when they go more open. Everyone else just sees how they play.
    if (hasStaff(state, 'analyst')) {
      const behind = whenBehindLine(style);
      if (behind) line('When behind', behind);
    }
  }
  if (p.bestThree.length > 0) {
    line('Their best', p.bestThree.map((b) => `${b.name} (${b.position} ${Math.round(b.overall)})`).join(' · '));
  }
  line('Head to head', fmtHeadToHead(p.headToHead));
  if (p.weather) line('Conditions', fmtWeather(p.weather));
  card.append(lines);
  const fatigue = fatigueBonusMatchNote(previewWeeklyFatigue(state, undefined, weekHeld()), state.squad);
  if (fatigue) card.append(fatigue);
  return card;
}

// ── Styles (the League's own; injected once beside the shared kit) ────────────

const LEAGUE_STYLE_ID = 'nrl-league-styles';

function ensureLeagueStyles(): void {
  if (typeof document === 'undefined') return;
  ensureStyles();
  if (document.getElementById(LEAGUE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = LEAGUE_STYLE_ID;
  style.textContent = LEAGUE_CSS + SEASON_STATUS_CSS;
  document.head.appendChild(style);
}

export const LEAGUE_CSS = `
/* 3h, SuperCOOKED 23: one sheet, the ladder and the fixtures side by side; each column scrolls inside itself. */
.nrl-ladder-top { flex: 0 0 auto; display: flex; align-items: baseline; justify-content: space-between; gap: 10px; min-height: 26px; }
.nrl-ladder-heading { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-ladder-title { font-family: var(--nrl-f-display); font-size: 1.125rem; letter-spacing: -0.02em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-ladder-after, .nrl-ladder-note { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-muted); white-space: nowrap; }
.nrl-ladder-table th.nrl-ladder-club-head { text-align: left; }
/* The next opponent (23): a ringed card over the club's fixtures; a tap opens the preview. */
.nrl-next-card {
  pointer-events: auto; flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px; margin: 0 0 8px; padding: 10px 12px; border: 0; border-radius: 14px;
  background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); color: var(--nrl-text); font: inherit; text-align: left; cursor: pointer;
}
.nrl-next-card:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 2px; }
@media (hover: hover) and (pointer: fine) { .nrl-next-card:hover { background: var(--nrl-raised-hover); } }
.nrl-next-card:active { background: var(--nrl-raised-hover); }
.nrl-next-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.nrl-next-card-when { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--nrl-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-next-card-who { display: flex; align-items: center; gap: 10px; min-width: 0; }
.nrl-next-card-stripe { flex: 0 0 auto; width: 6px; height: 26px; border-radius: 3px; }
.nrl-next-card-name { min-width: 0; font-family: var(--nrl-f-display); font-size: 1.5rem; line-height: 1.1; letter-spacing: -0.02em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-next-card-line { font-size: 0.8125rem; line-height: 1.3; color: var(--nrl-text-2); overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
/* A phone on its side: one line, their name and when, so four of the club's rounds still show under it;
   the preview a tap away has their stars, place, record and meetings. */
@media (max-height: 400px) {
  .nrl-next-card { flex-direction: row; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 10px; margin-bottom: 6px; }
  .nrl-next-card-who { order: 0; flex: 1 1 auto; }
  /* The name first: the "when" gives way long before it does. */
  .nrl-next-card-top { order: 1; flex: 0 1000 auto; min-width: 0; }
  .nrl-next-card-top .nrl-stars, .nrl-next-card-line { display: none; }
  .nrl-next-card-name { font-size: 1rem; }
  .nrl-next-card-stripe { height: 18px; }
}
/* #1651: the league's name and a chip a block over the ladder; the open block below. */
.nrl-league-top { flex: 0 0 auto; display: flex; flex-direction: column; gap: 6px; margin: 0 0 8px; }
/* One line on a phone on its side: the name gives way (to two lines, then "…") before a chip wraps. */
.nrl-league-strip { display: flex; align-items: center; gap: 6px; }
.nrl-league-strip-name { flex: 0 1000 auto; min-width: 3.5rem; margin: 0 4px 0 0; font-family: var(--nrl-f-label); font-size: 1rem; line-height: 1.1; font-weight: 700; letter-spacing: .02em; text-transform: uppercase;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.nrl-league-chips { flex: 0 0 auto; max-width: calc(100% - 3.5rem - 10px); display: flex; flex-wrap: wrap; gap: 6px; }
.nrl-league-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 10px 0 12px; border: 1px solid var(--nrl-line); border-radius: 22px;
  background: var(--nrl-panel); color: var(--nrl-text); font: inherit; font-size: .8125rem; cursor: pointer; white-space: nowrap; }
.nrl-league-chip[aria-expanded="true"] { border-color: var(--nrl-accent); background: var(--nrl-me); }
.nrl-league-chip:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 1px; }
.nrl-league-chip-label { font-weight: 600; }
.nrl-league-chip-sub { font-size: .75rem; }
.nrl-league-tone-pos { color: var(--nrl-pos); }
.nrl-league-tone-warn { color: var(--nrl-accent); }
.nrl-league-tone-neg { color: var(--nrl-neg); }
.nrl-league-tone-quiet { color: var(--nrl-text-2); }
.nrl-league-chip-pips { display: inline-flex; gap: 2px; }
.nrl-league-chip-pips i { width: 8px; height: 6px; border-radius: 3px; background: var(--nrl-line); }
.nrl-league-chip-pips i.on { background: var(--nrl-text); }
.nrl-league-chip-pips-low i.on { background: var(--nrl-neg); }
.nrl-league-chip-go::before { content: '▾'; color: var(--nrl-muted); }
.nrl-league-chip[aria-expanded="true"] .nrl-league-chip-go::before { content: '▴'; }
.nrl-league-panel[hidden] { display: none; }
.nrl-league-panel > * { margin-bottom: 0; }
.nrl-league-panel > * + * { margin-top: 6px; }
.nrl-league-path-format { color: var(--nrl-text-2); }
.nrl-league-calendar-heading h2 { margin: 0; font-size: 1rem; }
.nrl-league-calendar-heading p { font-size: 0.75rem; margin: 4px 0; }
.nrl-league-calendar-heading { margin-bottom: 8px; }
.nrl-league-path { flex: 0 0 auto; margin: 0 0 10px; padding: 9px; border: 1px solid var(--nrl-line); border-radius: 10px; }
.nrl-league-path h3 { margin: 0 0 5px; font-size: .875rem; }
.nrl-league-path ol { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; margin: 0; padding: 0; list-style: none; }
.nrl-league-path li { display: grid; align-content: start; gap: 2px; padding: 4px 6px; border-inline-start: 2px solid var(--nrl-line); overflow-wrap: anywhere; font-size: .75rem; }
.nrl-league-path li[aria-current] { border-color: var(--nrl-accent); background: var(--nrl-me); }
.nrl-league-path li span, .nrl-league-path-prize { color: var(--nrl-text-2); }
.nrl-league-path p { margin: 5px 0 0; font-size: .75rem; overflow-wrap: anywhere; }
.nrl-league-path .nrl-btn { min-height: 44px; margin-top: 4px; white-space: normal; }
.nrl-league-calendar-fixtures .nrl-fixtures-toggle.nrl-btn { min-height: 44px; height: auto; white-space: normal; }
.nrl-league-calendar-fixtures .nrl-fixtures-toggle.nrl-btn::after { inset: 0; }
.nrl-league-calendar-fixtures .nrl-fixture-res { white-space: normal; overflow-wrap: anywhere; text-align: right; max-width: 45%; }
.nrl-league-calendar-fixtures .nrl-fixture-row { min-height: 44px; height: auto; }
.nrl-league-calendar-fixtures .nrl-fixtures-round { white-space: normal; }
.nrl-screen.nrl-league { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); gap: 6px 18px; }
/* SEASON's segments head the ladder's column only (#1377): the fixtures keep the sheet's full height. */
.nrl-league > .nrl-screen-head { grid-column: 1; grid-row: 1; margin-bottom: 0; }
.nrl-league > .nrl-league-ladder { grid-column: 1; grid-row: 2; }
.nrl-league > .nrl-league-fixtures { grid-column: 2; grid-row: 1 / span 2; }
.nrl-league-col { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
/* On short screens the ladder's whole column scrolls, so "The board wants" (#1379) above it never squashes the table. */
@media (max-height: 420px) {
  .nrl-league .nrl-league-ladder { display: block; overflow-y: auto; overscroll-behavior: contain; }
  .nrl-league .nrl-ladder-scroll { overflow: visible; }
}
/* Safari's toolbars up (956×330): two of the ladder's 44px rows under the chip line (#1651). */
@media (max-height: 400px) {
  .nrl-league .nrl-league-top { margin-bottom: 2px; }
  .nrl-league .nrl-ladder-top { min-height: 22px; }
}
.nrl-league-label { display: flex; align-items: center; min-height: 24px; }
.nrl-league-empty { color: var(--nrl-muted); margin: 8px 0; }
.nrl-league-foot { flex: 0 0 auto; margin-top: 4px; font-size: 0.6875rem; color: var(--nrl-muted); }
.nrl-ladder-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-table.nrl-ladder-table { table-layout: fixed; border-collapse: separate; border-spacing: 0; }
/* rem, not px: 24px at Normal, and room for "10" at Large and Larger text, where it read "1…" (#410). */
.nrl-ladder-col-pos { width: 1.5rem; }
.nrl-ladder-col-n { width: 30px; }
.nrl-ladder-col-diff { width: 44px; }
.nrl-ladder-col-pts { width: 38px; }
/* Five 14px pips, four 2px gaps, 4px padding a side and 2px spare. The pips are px at every text
   size, so the column is too: at 84px the fifth ran 2px past the cell and showed cut (#426). A rem
   width would grow past the pips and cost the heading its room at Larger. */
.nrl-ladder-col-form { width: 88px; }
.nrl-ladder-table th { height: 24px; padding: 0 4px; }
/* A drawn game brings in the D column. The numbers close up to pay for it, or the names were cut
   short at Large and Larger on a phone. At Larger "22" is 20.3px, so 2px a side would read "2…". */
.nrl-ladder-draws .nrl-ladder-col-n { width: 24px; }
.nrl-ladder-draws .nrl-ladder-col-pts { width: 30px; }
.nrl-ladder-draws .nrl-num:not(.nrl-ladder-pos) { padding: 0 1px; }
.nrl-ladder-table th.nrl-ladder-heading { overflow: hidden; text-overflow: ellipsis; }
.nrl-ladder-table td { height: 25px; padding: 0 4px; border-top: 0; overflow: hidden; text-overflow: ellipsis; }
.nrl-ladder-table td.nrl-num { font-weight: 500; }
.nrl-ladder-table td.nrl-ladder-pos { text-align: left; color: var(--nrl-muted); }
.nrl-ladder-table td.nrl-ladder-diff { padding: 0 1px; color: var(--nrl-text-2); } /* "−288" is 40.6px at Larger */
.nrl-ladder-table td.nrl-ladder-pts { font-weight: 600; }
/* The club's row: starred, the --nrl-me fill, bold; rounded like the mock's highlight. */
.nrl-ladder-table tr[data-player] td { background: var(--nrl-me); font-weight: 700; }
.nrl-ladder-table tr[data-player] td:first-child { border-radius: 6px 0 0 6px; box-shadow: inset 3px 0 0 var(--nrl-accent); } /* your row's accent bar (SuperCOOKED §2) */
.nrl-ladder-table tr[data-player] td:last-child { border-radius: 0 6px 6px 0; }
/* The finals cut-off: a dashed line under the last place that makes it. */
.nrl-ladder-table tr[data-cut] td { border-bottom: 1px dashed var(--nrl-accent); }
.nrl-ladder-rival { cursor: pointer; }
@media (hover: hover) and (pointer: fine) { .nrl-ladder-rival:hover td { background: rgba(255, 255, 255, 0.04); } }
.nrl-ladder-rival:active td { background: rgba(255, 255, 255, 0.04); }
.nrl-ladder-club {
  pointer-events: auto;
  font: inherit;
  color: inherit;
  background: none;
  border: none;
  padding: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  cursor: pointer;
}
.nrl-ladder-club:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 1px; }
/* No room for the form column on a narrow phone; the next-match preview still shows both sides' form. */
@media (max-width: 760px) { .nrl-ladder-col-form, .nrl-ladder-table .nrl-ladder-form { display: none; } }
/* A touch screen: a rival's row is a 44px target (the mock's 25px rows are for a mouse). */
@media (pointer: coarse) { .nrl-ladder-table tbody td { height: 44px; } }
.nrl-form { display: inline-flex; gap: 2px; white-space: nowrap; vertical-align: middle; }
.nrl-form i {
  display: inline-block;
  width: 14px;
  height: 14px;
  line-height: 14px;
  border-radius: 3px;
  text-align: center;
  font-style: normal;
  font-family: var(--nrl-f-num);
  font-weight: 600;
  font-size: 0.625rem;
  color: #fff;
}
.nrl-form-W { background: var(--nrl-win); color: var(--nrl-on-accent); } /* navy on the green (SuperCOOKED §2) */
.nrl-form-D { background: var(--nrl-line); }
/* SuperCOOKED 23: a loss in amber (it is a watch, not an alarm), the letters on round dots. */
.nrl-form-L { background: var(--nrl-neg); color: var(--nrl-on-accent); }
.nrl-form i { border-radius: 50%; }
.nrl-form-empty { color: var(--nrl-muted); }

/* The club's fixtures: 38px rows on the panel fill, the result in Mono. */
.nrl-fixtures-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 24px; margin-bottom: 4px; flex: 0 0 auto; }
.nrl-btn.nrl-fixtures-toggle { min-height: 28px; padding: 0 10px; border-radius: 8px; font-size: 0.8125rem; letter-spacing: 0.06em; position: relative; }
.nrl-btn.nrl-fixtures-toggle::after { content: ''; position: absolute; inset: -8px 0; } /* a 44px hit area */
.nrl-fixtures-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 4px; }
.nrl-fixture-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
  height: 38px;
  padding: 0 10px;
  border-radius: 8px;
  background: var(--nrl-panel);
  color: var(--nrl-text);
  font-family: var(--nrl-f-body);
  font-size: 0.8125rem;
  text-align: left;
  border: 0;
  box-sizing: border-box;
}
button.nrl-fixture-row { pointer-events: auto; cursor: pointer; width: 100%; box-shadow: inset 0 0 0 1px rgba(255, 107, 26, 0.35); }
@media (hover: hover) and (pointer: fine) { button.nrl-fixture-row:hover { background: var(--nrl-raised-hover); } }
button.nrl-fixture-row:active { background: var(--nrl-raised-hover); }
button.nrl-fixture-row:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 1px; }
@media (pointer: coarse) { button.nrl-fixture-row { height: 44px; } }
/* Under 400px tall the rounds that aren't buttons are 32px, so four show under the next-opponent card. After the
   base rules above (equal specificity: placed before them, it never applied); NEXT keeps 44px on touch. */
@media (max-height: 400px) { .nrl-fixture-row:not(button) { height: 32px; } .nrl-fixtures-list { gap: 3px; } }
.nrl-fixture-rd { width: 24px; flex: 0 0 auto; font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 600; color: var(--nrl-muted); }
.nrl-fixture-opp { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-fixture-ha { flex: 0 0 auto; color: var(--nrl-muted); }
.nrl-fixture-res { flex: 0 0 auto; font-family: var(--nrl-f-num); font-size: 0.75rem; font-weight: 600; white-space: nowrap; }
.nrl-fixture-W { color: var(--nrl-pos); }
.nrl-fixture-L { color: var(--nrl-neg); }
.nrl-fixture-D { color: var(--nrl-text-2); }
.nrl-fixture-next { color: var(--nrl-accent); font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.06em; }
.nrl-fixture-later { color: var(--nrl-muted); }
/* Every game: a round's label, then its games. */
.nrl-fixtures-round { margin-top: 6px; flex: 0 0 auto; }
.nrl-fixtures-round[data-current] { color: var(--nrl-accent); }
.nrl-fixture { flex: 0 0 auto; font-size: 0.75rem; color: var(--nrl-text-2); padding: 3px 8px; border-radius: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-fixture[data-player] { background: var(--nrl-me); box-shadow: inset 3px 0 0 var(--nrl-accent); color: var(--nrl-text); font-weight: 600; }
/* A narrow phone: the ladder takes a little more of the width. */
@media (max-width: 700px) { .nrl-screen.nrl-league { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 6px 12px; } }
/* Beside the rail (#1633) the sheet is a narrow phone's width too: the ladder's names need the same room. */
@media ${RAIL_QUERY} { .nrl-screen.nrl-league { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 6px 12px; } }

/* The next-match preview: a dialog over the League sheet. */
.nrl-dialog-region .nrl-modal.nrl-next-modal { width: min(100%, 640px); background: var(--nrl-navy); }
.nrl-next-match { display: flex; flex-direction: column; gap: 8px; font-size: 0.8125rem; }
.nrl-next-head { display: flex; align-items: baseline; gap: 10px; padding-right: 44px; min-height: 36px; align-items: center; }
.nrl-next-label { font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-accent); }
.nrl-next-where { font-family: var(--nrl-f-label); font-size: 1.125rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.nrl-next-sides { display: flex; flex-wrap: wrap; gap: 6px; }
.nrl-next-side { display: flex; align-items: center; gap: 10px; flex: 1 1 15rem; min-width: 0; background: var(--nrl-raised); border-radius: 10px; padding: 8px 10px; }
.nrl-next-swatch { flex: 0 0 auto; width: 18px; height: 18px; border-radius: 4px; border: 3px solid; box-sizing: border-box; }
.nrl-next-side-text { flex: 1 1 auto; min-width: 0; }
.nrl-next-name { font-family: var(--nrl-f-label); font-size: 1.0625rem; font-weight: 700; letter-spacing: 0.03em; }
.nrl-next-meta { font-family: var(--nrl-f-num); font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-next-form { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; flex: 0 0 auto; }
.nrl-next-form small { font-size: 0.6875rem; }
.nrl-next-lines { display: flex; flex-direction: column; }
.nrl-next-line { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 8px; align-items: baseline; padding: 5px 0; border-top: 1px solid var(--nrl-button); color: var(--nrl-text-2); overflow-wrap: anywhere; }
@media (max-height: 440px) {
  .nrl-next-match { gap: 4px; }
  .nrl-next-side { padding: 4px 8px; }
  .nrl-next-line { padding: 2px 0; }
}
@media (max-height: 340px) {
  .nrl-next-match { gap: 2px; }
  .nrl-next-line { padding: 1px 0; }
}
/* The opponent's name: a text link with a 44px hit area (#194). */
.nrl-next-side .nrl-ladder-club { padding: 12px 0; margin: -12px 0; text-decoration: underline dotted; text-underline-offset: 3px; }
`;
