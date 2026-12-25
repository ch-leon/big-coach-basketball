// src/ui/screens/matchReport.ts — full time and the match report (N9.5; SuperCOOKED
// 43 and 44, docs/specs/ui-supercooked.md). Built from the MatchResult (the live
// sim's events as recorded), so it agrees with the overlay's tallies.
//
// At full time in the match (43) a card over the dimmed court: the round and the
// result pill, both clubs either side of the score, the summary's first line, what
// the match did to the club (ladder, gate, injuries) as pills, the Player of the
// Match, and REPORT / BACK TO CLUB. Back to Club is its one exit (#351 P2): no ✕,
// so the card stays until the club is back. REPORT opens the report (44), a full
// sheet over the pitch: a card per side with its tries, minutes and goals, the
// summary in the ticker's voice (N15.2, match/view/commentary.ts), the plan
// changes (#351 P0), and "The numbers": five rows, the rest a tap away. A match
// finished with no match screen up (the soak) opens the report on its own.
import { bus } from '../../core/events';
import { getState, type Fixture, type GameState } from '../../core/state';
import { lessonReport } from '../../systems/miniMissions/evidence';
import { leagueIntervalInProgress, leagueIntervalStart, matchLessonUses } from '../../core/time';
import type { MatchCashQuote } from '../../data/financeRules';
import { competitionRewardPromiseId } from '../../data/competitionRewards';
import { SPONSORS } from '../../data/sponsors';
import { sponsorMatchElectrolytes, type SponsorPayment } from '../../systems/sponsors';
import { CURRENCY_LABEL } from '../../data/facility';
import type { MatchResult, TeamBox, TeamSheet } from '../../sim/events';
import { SEASON_ROUNDS } from '../../config';
import { FINALS_ROUNDS, PLAYER_ID, isFinalsRound, knockoutWinner } from '../../systems/fixtures';
import { gateReceipts } from '../../systems/economy';
import { roundLabel } from '../../systems/matchday';
import { recordMatchAward, playerOfTheMatch, type PlayerOfMatch } from '../../systems/stats';
import { leagueFinalsRound, leagueFixtureView, type LeagueFixtureView } from '../../systems/leagueSeasonView';
import { hasStructuralCalendar, sameFixtureIdentity } from '../../systems/competitionCalendar';
import { readFullTimeLadder, showFullTimeLadder } from './fullTimeLadder';
import { CARD_MOTION } from '../tokens';
import { lossReasons, type LossReason, type ReasonScreen } from '../../systems/lossReasons';
import { el, button, mount, openModal, closeModal, getRoot } from '../dom';
import { fmtMoney, ordinal } from '../hud';
import { MATCH_ACTIVE_CLASS } from '../updatePrompt';
import { MATCH_PARTS_CSS, matchColours, statTable } from '../matchParts';
import { teamTags } from '../teamTag';
import { matchSummary } from '../matchSummary';
import { BOX_CSS, boxScoreEl, quarterTable } from './boxScore';
import { fmtPotmShort } from './potm';
import { ensurePartsStyles, infoPill, starsEl } from '../parts';
import { playerStars } from '../../data/player';
import { portraitDataUrl } from '../../art/portrait';
import type { HonourArt } from '../../art/honours';
import { matchKits } from '../../match/club/kits';
import { BACK_PAGE_CSS, backPageEl, type Printed } from '../../match/hoops/view/backPage';
import { SHOT_CHART_CSS, shotChartEl } from '../../match/hoops/view/shotChart';
import { kitFromColors } from '../../art/match/kit';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import { shortName } from '../../match/club/sheets';
import { clubNickname } from '../../match/hoops/words/clubName';
import { rivalClubStyle } from '../../data/rivalClubs';
import { giantKilling, leagueNameAt } from '../../systems/giantKilling';
import { frontPage } from '../frontPage';
import { mainRivalId, scoreBetween, scoreBetweenText } from '../../systems/rivalry';
import { supporterChangeText, supportersText } from '../../systems/supporters';
import { REP_MAX } from '../../systems/league';
import { honourIcon, honourStage, premiershipArtwork, type HonourCaptain } from '../honoursArt';
import { revealSeasonMoment } from '../seasonCelebration';
import { miniMissionFixture, miniMissionReport, type MissionFixture } from '../miniMissionReceipt';

export interface ReportSide {
  id: string;
  name: string;
  /** The club's nickname ("Twangers"), for the narrow stats columns. */
  short: string;
  score: number;
  /** The top scorers, best first, "Name 12". */
  scorers: { name: string; points: number }[];
  /** Who fouled out. */
  fouledOut: string[];
  /** "Name (3 weeks)" for each man hurt. */
  injuries: string[];
}

export interface ReportRow {
  label: string;
  home: string;
  away: string;
}

export interface MatchReport {
  miniMission?: MissionFixture;
  lessons?: string[];
  walls?: string[];
  /** Saved stage decides whether this result can move the regular ladder. */
  regularLeagueMatch?: boolean;
  finals?: { round: string; outcome: string; won: boolean; endsSeason: boolean };
  premiership?: { season: number; league: string; art: HonourArt; captain?: HonourCaptain };
  title: string;
  payments?: MatchReportIncome;
  /** "Round 3", "Grand Final": the full-time card's head. */
  round: string;
  /** Your result (#351 P2): "WIN by 12" or "LOSS by 4"; null for a match the player is not in. */
  headline: { text: string; kind: 'win' | 'loss' } | null;
  home: ReportSide;
  away: ReportSide;
  /** "Won in overtime", how a forfeit was decided, or empty. */
  note: string;
  /** The story of it, first lines first: the card shows as many as fit. */
  summary: string[];
  /** The Monday back page. Absent when the club's record is not the match as it was played. */
  page?: Printed;
  rows: ReportRow[];
  /** The match itself, for the score by quarter and the box score. */
  result: MatchResult;
  potm: { line: string; who: string; name: string; teamId: string; playerId?: string; short: string } | null;
  /** What the other coach had to say (#90), and the score with a main rival. */
  rival?: { coach: string; line: string };
  rivalry?: string;
  /** "Why did I lose?" (#368): on a loss only, most telling first. */
  reasons: LossReason[];
}

/** How many scorers a side's line names. */
const TOP_SCORERS = 3;

function side(result: MatchResult, id: string, name: string, score: number): ReportSide {
  const mine = result.players.filter((p) => p.teamId === id);
  return {
    id,
    name,
    short: clubNickname(name),
    score,
    scorers: mine.filter((p) => p.points > 0).sort((a, b) => b.points - a.points || b.score - a.score)
      .slice(0, TOP_SCORERS).map((p) => ({ name: shortName(p.name), points: p.points })),
    fouledOut: result.events.filter((e) => e.kind === 'foul-out' && e.teamId === id).map((e) => shortName(e.player ?? '—')),
    injuries: result.injuries.filter((i) => i.teamId === id).map((i) => `${i.playerName} (${i.weeks} week${i.weeks === 1 ? '' : 's'})`),
  };
}

/** A side's shooting, "39%". */
const shootingText = (made: number, taken: number): string => `${taken ? Math.round((100 * made) / taken) : 0}%`;

interface MatchReportIncome {
  ordinary?: MatchCashQuote;
  bootDeal?: number;
  /** Club loop: what each named sponsor paid on top of `ordinary`, in signing order. Absent when none paid. */
  sponsors?: SponsorPayment[];
  cup?: {
    matchBase: number;
    quotedCash: number;
    cash: number;
    reputation: number;
    advertisedReputation: number;
    title?: string;
  };
}

/** Snapshot the club's stored payments for the exact accepted fixture. */
export function readMatchReportIncome(state: GameState, saved: LeagueFixtureView): MatchReportIncome | undefined {
  const { bridge, instance, fixture } = saved;
  if (saved.status !== 'completed' || (bridge.homeId !== state.clubId && bridge.awayId !== state.clubId)) return undefined;
  const receipt = state.matchIncome.find(r => r.season === instance.season && sameFixtureIdentity(r.fixture, bridge))?.receipt;
  const ordinary = bridge.homeId === state.clubId ? receipt?.home : receipt?.away;
  const id = competitionRewardPromiseId(instance.season, instance.id, fixture.id);
  const reward = state.competitionRewards.find(r => r.id === id && r.status === 'settled');
  const extra = reward?.status === 'settled' && reward.resolution.kind === 'result' ? reward : undefined;
  if (!ordinary && !extra) return undefined;
  const mine = extra?.receipts.filter(r => r.clubId === state.clubId) ?? [];
  const sponsors = receipt?.sponsors;
  return {
    ...(ordinary ? { ordinary: { ...ordinary } } : {}),
    ...(receipt?.bootDeal ? { bootDeal: receipt.bootDeal } : {}),
    ...(ordinary && sponsors?.length ? { sponsors: sponsors.map(p => ({ ...p })) } : {}),
    ...(extra ? { cup: {
      matchBase: extra.matchBase,
      quotedCash: extra.policies.reduce((sum, p) => sum + (p.cash ?? 0), 0),
      cash: mine.reduce((sum, r) => sum + (r.kind === 'cash' ? r.delta : 0), 0),
      reputation: mine.reduce((sum, r) => sum + (r.kind === 'reputation' ? r.delta : 0), 0),
      advertisedReputation: mine.reduce((sum, r) => sum + (r.kind === 'reputation' ? r.advertisedDelta : 0), 0),
      ...mine.flatMap(r => r.kind === 'honour' ? [{ title: r.title }] : [])[0],
    } } : {}),
  };
}

function regularLeagueResult(saved: LeagueFixtureView): boolean {
  return saved.stageKind === 'league' && saved.status === 'completed';
}

/** The report for a finished match. `names` maps club ids to display names. */
export function buildMatchReport(
  result: MatchResult,
  fixture: Pick<Fixture, 'round' | 'homeId' | 'awayId' | 'competitionId'>,
  names: Record<string, string>,
  potm: PlayerOfMatch | null,
  reasons: readonly LossReason[] = [],
  saved?: LeagueFixtureView,
  payments?: MatchReportIncome,
): MatchReport {
  const official = saved?.status === 'completed' ? saved.fixture.result : undefined;
  const home = side(result, fixture.homeId, names[fixture.homeId] ?? fixture.homeId, official?.homeScore ?? result.homeScore);
  const away = side(result, fixture.awayId, names[fixture.awayId] ?? fixture.awayId, official?.awayScore ?? result.awayScore);
  // Two clubs with the same nickname ("Brisbane Twangers" v "Tamworth Twangers"): full names.
  if (home.short === away.short) {
    home.short = home.name;
    away.short = away.name;
  }
  const row = (label: string, of: (t: TeamBox) => string | number): ReportRow =>
    ({ label, home: String(of(result.stats.home)), away: String(of(result.stats.away)) });
  const rows = [
    row('Shooting', (t) => shootingText(t.shotsMade, t.shotsTaken)),
    row('Threes', (t) => `${t.threesMade}/${t.threesTaken}`),
    row('Free throws', (t) => `${t.freeMade}/${t.freeTaken}`),
    row('Rebounds', (t) => t.rebounds),
    row('Assists', (t) => t.assists),
    row('Turnovers', (t) => t.turnovers),
    row('Offensive rebounds', (t) => t.offensiveRebounds),
    row('Steals', (t) => t.steals),
    row('Blocks', (t) => t.blocks),
    row('Fouls', (t) => t.fouls),
  ];
  const overtime = result.periods.home.length > 4;
  const classicFinal = !fixture.competitionId && isFinalsRound(fixture.round);
  const played = overtime ? 'Won in overtime' : '';
  const note = saved ? saved.status === 'cancelled' ? 'Cancelled'
    : saved.status !== 'completed' ? 'Result pending'
    : saved.decider && saved.decider !== 'score'
      ? `${names[saved.winnerId ?? ''] ?? saved.winnerId} won by ${saved.decider.replace(/-/g, ' ')}`
      : played : played;
  let headline = resultHeadline(home, away);
  const winner = official?.winnerId ?? (classicFinal ? knockoutWinner({ ...fixture, result }) : undefined);
  if (saved && saved.status !== 'completed') headline = null;
  const bracket = saved ? leagueFinalsRound(saved.instance, saved.fixture) : classicFinal
    ? { name: roundLabel(fixture.round), next: fixture.round < FINALS_ROUNDS.GF ? roundLabel(fixture.round + 1) : undefined } : undefined;
  const won = winner === PLAYER_ID;
  const finals = bracket && headline && winner ? {
    round: bracket.name, won,
    outcome: won
      ? bracket.next ? `Through to the ${bracket.next}` : 'Title won!'
      : bracket.next ? 'Eliminated from finals' : 'Grand Final runners-up',
    endsSeason: !bracket.next && (!saved || saved.slot === saved.instance.definition.slotCount),
  } : undefined;
  const label = saved ? `${saved.dateLabel} · ${saved.stageLabel}` : roundLabel(fixture.round);
  const potmShort = potm ? (potm.teamId === home.id ? home.short : potm.teamId === away.id ? away.short : names[potm.teamId] ?? potm.teamId) : '';
  return {
    title: `${label} · Full time`,
    round: label,
    ...(payments ? { payments } : {}),
    ...(saved ? { regularLeagueMatch: regularLeagueResult(saved) } : {}),
    ...(finals ? { finals } : {}),
    headline,
    home,
    away,
    note,
    summary: matchSummary(result, home, away),
    ...(result.page && (!saved || saved.status === 'completed') && home.score === result.homeScore && away.score === result.awayScore ? { page: result.page } : {}),
    rows,
    result,
    potm: potm ? { line: fmtPotmShort(potm), who: `${potm.name} (${names[potm.teamId] ?? potm.teamId})`, name: potm.name, teamId: potm.teamId, ...(potm.playerId === undefined ? {} : { playerId: potm.playerId }), short: potmShort } : null,
    reasons: [...reasons],
  };
}

/** The player's result in a word and the margin. */
export function resultHeadline(home: Pick<ReportSide, 'id' | 'score'>, away: Pick<ReportSide, 'id' | 'score'>): MatchReport['headline'] {
  const mine = home.id === PLAYER_ID ? home : away.id === PLAYER_ID ? away : null;
  if (!mine) return null;
  const theirs = mine === home ? away : home;
  const margin = mine.score - theirs.score;
  if (margin === 0) return null; // only a match that was never played
  return margin > 0 ? { text: `WIN by ${margin}`, kind: 'win' } : { text: `LOSS by ${-margin}`, kind: 'loss' };
}

/** Two letters for the Player of the Match badge: "Brayden Naden" → BN. */
export function initials(name: string): string {
  // By code point, letters and digits only (#616): "🦊 Fox" read "�F" when it took UTF-16 units.
  const words = name.trim().split(/\s+/).map((w) => w.match(/\p{L}|\p{N}/gu) ?? []).filter((w) => w.length > 0);
  if (words.length === 0) return '?';
  const first = words[0]![0]!;
  const last = words.length > 1 ? words[words.length - 1]![0]! : words[0]![1] ?? '';
  return `${first}${last}`.toUpperCase();
}

/** An injury chip on the full-time card: "Webb injured 2 wk". */
export function injuryChip(name: string, weeks: number): string {
  return `${shortName(name)} injured ${weeks} wk`;
}

/** The ladder chip: from and to ("5th", "4th"), or the place it held. */
export function ladderMove(before: number, after: number): { from: string; to: string } | { held: string } {
  return before === after ? { held: ordinal(after) } : { from: ordinal(before), to: ordinal(after) };
}

// ── Full time (3s) ─────────────────────────────────────────────────────────────

/** How long the full-time score takes to count up (#640), ms. */
export const COUNT_UP_MS = 800;

/** The score on screen `progress` (0..1) of the way through the count-up: eased out, whole points, the last frame exact. */
export function countUpValue(target: number, progress: number): number {
  if (!(progress < 1)) return target;
  if (!(progress > 0)) return 0;
  return Math.min(target, Math.round(target * (1 - (1 - progress) ** 3)));
}

const reducedMotion = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Count a score pair up from 0–0 on the card (#640). Reduced motion, or no animation frames (the soak): it is the final score at once. */
function countUpScore(pts: HTMLElement, first: number, second: number): void {
  // Each side's points, and the dash muted between them (SuperCOOKED 43); the text still reads "24–18".
  const a = el('span', { text: String(first) });
  const b = el('span', { text: String(second) });
  pts.replaceChildren(a, el('span', { class: 'nrl-ft-dash', text: '–' }), b);
  if (reducedMotion() || typeof requestAnimationFrame === 'undefined' || (first === 0 && second === 0)) return;
  const show = (p: number): void => {
    a.textContent = String(countUpValue(first, p));
    b.textContent = String(countUpValue(second, p));
  };
  show(0);
  const t0 = performance.now();
  const step = (now: number): void => {
    const p = (now - t0) / COUNT_UP_MS;
    show(p);
    if (p < 1 && pts.isConnected) requestAnimationFrame(step);
    else show(1);
  };
  requestAnimationFrame(step);
}

/** How Back to Club leaves the match (scenes/clubMatch.ts sets it; nothing in the soak). */
let fullTimeExit: (() => void) | null = null;

/** The match scene's way back to the club, for the full-time card and the report. Null when it goes. */
export function setFullTimeExit(fn: (() => void) | null): void {
  fullTimeExit = fn;
}

function backToClub(): void {
  if (fullTimeExit) {
    fullTimeExit();
    return;
  }
  // No match scene (defensive): put the cards away.
  closeModal();
  document.querySelector('.nrl-mo-ft')?.remove();
}

/** The line "Why did I lose?" folds under (#368). */
export const WHY_LOST_TEXT = 'Why did I lose?';

/**
 * Go back to the club (the match's own Back to Club), then run `then` once the
 * club is on screen (#368). Away from a match it closes the report and runs at once.
 */
export function backToClubThen(then: () => void): void {
  const body = typeof document === 'undefined' ? null : document.body;
  if (!body || !body.classList.contains(MATCH_ACTIVE_CLASS) || !fullTimeExit || typeof MutationObserver === 'undefined') {
    closeModal();
    then();
    return;
  }
  const watch = new MutationObserver(() => {
    if (body.classList.contains(MATCH_ACTIVE_CLASS)) return;
    watch.disconnect();
    then();
  });
  watch.observe(body, { attributes: true, attributeFilter: ['class'] });
  backToClub();
}

/** "Why did I lose?" (#368): each reason with the button that goes back to the club and opens its screen. */
function whyLost(reasons: readonly LossReason[], onReason?: (screen: ReasonScreen) => void): HTMLElement {
  return el('details', { class: 'nrl-report-changes nrl-report-why', attrs: { 'data-why-lost': '' } },
    el('summary', { text: WHY_LOST_TEXT }),
    ...reasons.map((why) => {
      const go = button(why.cta, () => backToClubThen(() => onReason?.(why.screen)), { class: 'nrl-report-why-go' });
      go.setAttribute('data-why-screen', why.screen);
      return el('div', { class: 'nrl-report-why-row' }, el('span', { text: why.text }), go);
    }));
}

/** The result pill (Win by 6 green; a loss neutral: losing is not an error). `also` follows it ("· Round 2"). */
function resultTag(h: NonNullable<MatchReport['headline']>, also = ''): HTMLElement {
  return el('span', { class: 'nrl-rp-tag', attrs: { 'data-kind': h.kind } },
    el('span', { class: 'nrl-rp-tag-word', text: h.text }), ...(also ? [el('span', { text: `\u00a0· ${also}` })] : []));
}

/** A pill on the full-time card (43): no dot; its class kept for the checks that look for one. */
function chip(tone: Parameters<typeof infoPill>[0], ...parts: (string | Node)[]): HTMLElement {
  const c = infoPill(tone, ...parts);
  c.classList.add('nrl-ft-chip');
  return c;
}

/** The ladder pill: up green, down amber, held plain. */
export function ladderPill(m: ReturnType<typeof ladderMove>): { tone: 'pos' | 'neg' | 'plain'; text: string; to?: string } {
  if ('held' in m) return { tone: 'plain', text: `Ladder: still ${m.held}` };
  const up = parseInt(m.to, 10) < parseInt(m.from, 10);
  return { tone: up ? 'pos' : 'neg', text: `${up ? '▲' : '▼'} Ladder ${m.from} → `, to: m.to };
}

/**
 * Your Player of the Match from the squad, for his face and stars. On an older
 * report a unique name on your side can still supply a portrait.
 */
function potmPlayer(potm: NonNullable<MatchReport['potm']>): { face: string; stars: number } | null {
  if (potm.teamId !== PLAYER_ID) return null;
  try {
    const s = getState();
    const men = s.squad.filter(p => potm.playerId === undefined ? p.name === potm.name : p.id === potm.playerId);
    if (men.length !== 1) return null;
    const kit = kitFromColors(s.league.clubs.find((c) => c.id === PLAYER_ID)?.colors ?? DEFAULT_PLAYER_COLORS, PLAYER_ID);
    return { face: portraitDataUrl(men[0]!, kit), stars: playerStars(men[0]!) };
  } catch {
    return null; // no game loaded
  }
}

/** Remove `node` once the match view goes (Back to Club), and run `also` then. */
function closeWithMatch(node: HTMLElement, also?: () => void): void {
  const body = typeof document === 'undefined' ? null : document.body;
  if (!body?.classList.contains(MATCH_ACTIVE_CLASS) || typeof MutationObserver === 'undefined') return;
  const watch = new MutationObserver(() => {
    if (!node.isConnected) {
      watch.disconnect();
      also?.();
      return;
    }
    if (!body.classList.contains(MATCH_ACTIVE_CLASS)) {
      watch.disconnect();
      also?.();
      if (node.classList.contains('nrl-modal-backdrop')) closeModal();
      node.remove();
    }
  });
  watch.observe(body, { attributes: true, attributeFilter: ['class'] });
  if (node.parentNode) watch.observe(node.parentNode, { childList: true });
}

/**
 * The full-time card over the dimmed court. Show the score first, then the
 * ladder once the rest of the round settles. The gate uses the booked receipt.
 */
export function showFullTime(r: MatchReport, result: MatchResult, fixture: Fixture, opts: ReportOpts = {},
  readIncome?: () => MatchReportIncome | undefined,
  ladderBefore?: ReturnType<typeof readFullTimeLadder>): HTMLElement {
  ensurePartsStyles();
  ensureReportStyles();
  document.querySelector('.nrl-mo-ft')?.remove();
  const mine = r.home.id === PLAYER_ID ? r.home : r.away.id === PLAYER_ID ? r.away : null;
  const theirs = mine === r.home ? r.away : r.home;
  const first = mine ?? r.home;
  const second = mine ? theirs : r.away;
  const fullTimeLabel = r.finals ? (fixture.slot ? `Full time · Week ${fixture.slot}` : 'Full time') : `Full time · ${r.round}`;
  const head = el('div', { class: 'nrl-ft-head' }, el('span', { class: 'nrl-ft-title', text: fullTimeLabel }), ...(r.headline ? [resultTag(r.headline)] : []));
  const pts = el('span', { class: 'nrl-ft-pts', attrs: { 'aria-label': `${first.score} to ${second.score}` } });
  // 43: your club (★) on the left, the score between, theirs on the right.
  const score = el('div', { class: 'nrl-ft-score' },
    el('span', { class: 'nrl-ft-club', text: mine ? `${first.name}\u00a0★` : first.name }),
    pts,
    el('span', { class: 'nrl-ft-club nrl-ft-vs', text: second.name }));
  // One line from the summary (the ticker's voice): no new words written for the card.
  const line = r.summary[0] ? el('p', { class: 'nrl-ft-line', text: r.summary[0] }) : null;

  // What the match did to the club: only what can be said for sure.
  const chips = el('div', { class: 'nrl-ft-chips' });
  if (r.note) chips.append(chip('plain', r.note));
  if (mine) {
    let gate = 0;
    let gateLabel = 'Gate';
    try {
      const state = getState();
      if (state.competitions?.leagueCareer) {
        const instance = state.competitions.instances.find(i => i.id === fixture.competitionId);
        const paid = instance && state.matchIncome.find(r => r.season === instance.season && sameFixtureIdentity(r.fixture, fixture));
        const quote = fixture.homeId === state.clubId ? paid?.receipt?.home : paid?.receipt?.away;
        gate = quote?.home ?? 0;
        if (paid?.neutral) gateLabel = 'Shared gate';
      } else if (fixture.homeId === PLAYER_ID) gate = gateReceipts(state);
    } catch {
      gate = 0; // no game loaded
    }
    if (gate > 0) chips.append(chip('plain', `${gateLabel} `, el('b', { text: `+${fmtMoney(gate)}` })));
  }
  const hurt = mine ? result.injuries.filter((i) => i.teamId === mine.id) : [];
  for (const i of hurt.slice(0, 2)) chips.append(chip('neg', injuryChip(i.playerName, i.weeks)));
  if (hurt.length > 2) chips.append(chip('neg', `+${hurt.length - 2} more injured`));
  for (const c of chips.querySelectorAll('[data-tone="neg"]')) c.classList.add('nrl-ft-chip-neg');
  chips.hidden = chips.childElementCount === 0;

  let potm: HTMLElement | null = null;
  if (r.potm) {
    const him = potmPlayer(r.potm);
    const face = him?.face
      ? el('img', { class: 'nrl-ft-face', attrs: { src: him.face, alt: '', width: '44', height: '50', 'aria-hidden': 'true' } })
      : el('span', { class: 'nrl-ft-badge', text: initials(r.potm.name), attrs: { 'aria-hidden': 'true' } });
    potm = el('div', { class: 'nrl-ft-potm' },
      face,
      el('span', { class: 'nrl-ft-potm-text' },
        el('span', { class: 'nrl-ft-potm-label', text: 'Player of the match' }),
        el('span', { class: 'nrl-ft-potm-who' },
          el('span', { class: 'nrl-ft-potm-name', text: `${r.potm.name}${r.potm.teamId === PLAYER_ID ? '' : ` (${r.potm.short})`}` }),
          ...(him ? [starsEl(him.stars, { size: 13 })] : [])),
        el('span', { class: 'nrl-ft-potm-line', text: r.potm.line })));
  }

  const exitLabel = (): string => r.finals?.endsSeason ? 'Season review ▸'
    : 'Back to club ▸';
  const leaveFullTime = (): void => {
    backToClub();
  };
  const navigation = { label: exitLabel, run: leaveFullTime };
  const report = button('Report', () => {
    wrap.hidden = true;
    const box = openMatchReport(r, opts, readIncome, navigation);
    // It takes this card's place over the same dim: a swap, with no dialog's entrance (#606).
    box.setAttribute('data-swap', '');
    // The report closes (its dimmed edge) back onto this card.
    const watch = new MutationObserver(() => {
      if (box.isConnected) return;
      watch.disconnect();
      wrap.hidden = false;
      revealLadderWhenReady();
    });
    watch.observe(getRoot(), { childList: true });
  }, { class: 'nrl-btn-outline' });
  report.setAttribute('data-report', '');
  const back = button(exitLabel(), leaveFullTime, { class: 'nrl-btn-primary' });
  back.setAttribute('data-back-to-club', '');
  const finals = r.finals ? finalsReceipt(r.finals, r.premiership) : undefined;
  const mission = miniMissionReport(r.miniMission, backToClubThen);
  const card = el('div', { class: 'nrl-ft-card nrl-potm-modal' }, head, score, ...(finals ? [finals] : []),
    ...(!finals && line ? [line] : []), chips, ...(mission ? [mission.row] : []), ...(potm ? [potm] : []), el('div', { class: 'nrl-ft-actions' }, report, back));
  const wrap = el('div', { class: 'nrl-mo-ft', attrs: { role: 'dialog', 'aria-label': `Full time, ${r.round}` } }, card);
  mount(wrap);

  let offWeek: (() => void) | undefined;
  let opened = false;
  let leadsLadder = false;
  let scoreLeadTimer: ReturnType<typeof setTimeout> | undefined;
  let revealLadder: (() => void) | undefined;
  let ladderPlayback: ReturnType<typeof showFullTimeLadder>;
  function revealLadderWhenReady(): void {
    if (!opened || scoreLeadTimer !== undefined || wrap.hidden || !wrap.isConnected) return;
    revealLadder?.();
    revealLadder = undefined;
  }
  if (mine && ladderBefore && ladderBefore.place > 0
    && (r.regularLeagueMatch ?? (fixture.round > 0 && fixture.round <= SEASON_ROUNDS))) {
    leadsLadder = true;
    // Capture the round as it settles, even if the reveal has to wait.
    offWeek = bus.on('week:advanced', () => {
      offWeek?.();
      offWeek = undefined;
      if (!wrap.isConnected) return;
      const after = readFullTimeLadder(getState());
      if (after.place <= 0) return;
      const l = ladderPill(ladderMove(ladderBefore.place, after.place));
      const names = clubNames();
      revealLadder = () => {
        ladderPlayback = showFullTimeLadder(wrap, ladderBefore.rows, after.rows, after.cut, fixture.round, names, () => {
          const pill = chip(l.tone, l.text, ...(l.to ? [el('b', { text: l.to })] : []));
          chips.prepend(pill);
          chips.hidden = false;
          return pill;
        });
      };
      revealLadderWhenReady();
    });
  }
  // The card's own entrance: its score counts up, a final's moment plays and the ladder follows.
  const open = (): void => {
    if (opened) return;
    opened = true;
    countUpScore(pts, first.score, second.score);
    if (finals) revealSeasonMoment(finals);
    if (!leadsLadder) return;
    scoreLeadTimer = setTimeout(() => {
      scoreLeadTimer = undefined;
      revealLadderWhenReady();
    }, CARD_MOTION.fullTimeLadder.scoreLead);
  };
  open();
  closeWithMatch(wrap, () => {
    opened = true;
    mission?.off();
    offWeek?.();
    clearTimeout(scoreLeadTimer);
    ladderPlayback?.dispose();
  });
  return wrap;
}

// ── The report (44) ────────────────────────────────────────────────────────────

/** "The numbers" shows these first (SuperCOOKED 44); All stats ▸ the rest. */
export const REPORT_FIRST_STATS: readonly string[] = ['Shooting', 'Threes', 'Free throws', 'Rebounds', 'Assists', 'Turnovers'];

function finalsReceipt(finals: NonNullable<MatchReport['finals']>, win?: MatchReport['premiership']): HTMLElement {
  const title = finals.won && finals.round === 'Grand Final';
  const captain = win?.captain;
  return el('section', { class: 'nrl-season-moment', attrs: { 'data-finals-result': '', ...(finals.won ? { 'data-won': '' } : {}) } },
    ...(finals.won && !title ? [el('div', { class: 'nrl-ft-confetti', attrs: { 'aria-hidden': 'true' } },
      el('div', { class: 'nrl-season-confetti', attrs: { 'data-season-confetti': '' } }))] : []),
    el('p', { class: 'nrl-season-moment-kicker', text: win ? `${win.league} · Season ${win.season}` : finals.round }),
    el('h2', { text: finals.outcome }),
    ...(title ? [honourStage(win?.art ?? 'cup', captain)] : []),
    ...(captain ? [el('p', { class: 'nrl-season-honour-caption' }, el('span', {}, 'Captain ', el('bdi', { text: captain.player.name })))] : []));
}

/** The report's rows in two: the first ones, in that order, and the rest in the report's order. Pure. */
export function splitReportRows(rows: readonly ReportRow[]): { first: ReportRow[]; rest: ReportRow[] } {
  const first = REPORT_FIRST_STATS.map((l) => rows.find((r) => r.label === l)).filter((r): r is ReportRow => !!r);
  return { first, rest: rows.filter((r) => !first.includes(r)) };
}

function sideBlock(s: ReportSide, colour: string, lead: boolean, mine: boolean): HTMLElement {
  const stripe = el('i', { class: 'nrl-rp-stripe', attrs: { 'aria-hidden': 'true' } });
  stripe.style.background = colour;
  const scoring: (Node | string)[] = [];
  for (const { name, points } of s.scorers) {
    // The RTL name keeps its own reading direction.
    scoring.push(scoring.length ? ' · ' : 'Top scorers: ', el('bdi', { text: name }), ` ${points}`);
  }
  const more = [
    ...(s.fouledOut.length ? [`Fouled out: ${s.fouledOut.join(', ')}`] : []),
    ...(s.injuries.length ? [`Injured: ${s.injuries.join(', ')}`] : []),
  ];
  return el('div', { class: lead ? 'nrl-rp-team nrl-rp-lead' : 'nrl-rp-team' },
    stripe,
    el('span', { class: 'nrl-rp-body' },
      el('span', { class: 'nrl-rp-name', text: mine ? `${s.name} ★` : s.name }),
      el('span', { class: 'nrl-rp-detail' }, ...scoring),
      ...more.map((text) => el('span', { class: 'nrl-rp-detail nrl-rp-detail-more', text }))),
    el('span', { class: 'nrl-rp-pts', text: String(s.score) }));
}

/** Beside its zone table wherever the report's column is this wide; the table drops below it on less. */
const SHOT_CHART_ROOM = { w: 420, h: 340 };

/** Every shot of the match on a half court (#32), opening on the player's own side. */
function shotChart(r: MatchReport): HTMLElement {
  return el('section', { class: 'nrl-box-wrap', attrs: { 'data-report-shots': '' } },
    el('span', { class: 'nrl-rp-stats-title', text: 'Shot chart' }),
    shotChartEl({
      marks: r.result.shots!, teams: { home: r.home.short, away: r.away.short }, first: r.away.id === PLAYER_ID ? 'away' : 'home',
      men: r.result.players.map((p, id) => ({ id, side: p.teamId === r.home.id ? 'home' : 'away', num: p.num, name: p.name })),
    }, SHOT_CHART_ROOM));
}

/** What the report's "Why did I lose?" buttons open, once the club is back (#368). */
export interface ReportOpts {
  onReason?: (screen: ReasonScreen) => void;
}

function paymentSections({ ordinary, bootDeal = 0, sponsors, cup }: MatchReportIncome): HTMLElement[] {
  const line = (label: string, value: string, art?: HTMLElement) => el('li', {},
    el('span', {}, ...(art ? [art, ' '] : []), label), el('strong', { class: 'nrl-num', text: value }));
  const section = (title: string, kind: string, ...rows: HTMLElement[]) =>
    el('section', { class: 'nrl-report-payments', attrs: { 'data-match-payment': kind } },
      el('h3', { text: title }), el('ul', {}, ...rows));
  const result: HTMLElement[] = [];
  if (ordinary) result.push(section('Ordinary match income', 'ordinary',
    line('Total received', fmtMoney(ordinary.total + bootDeal + (sponsors ?? []).reduce((sum, p) => sum + p.amount, 0))), line('Base payment', fmtMoney(ordinary.base)),
    ...(ordinary.home ? [line('Gate receipts', fmtMoney(ordinary.home))] : []),
    ...(ordinary.performance ? [line('Performance', fmtMoney(ordinary.performance))] : []),
    ...(ordinary.sponsor ? [line('Sponsor', fmtMoney(ordinary.sponsor))] : []),
    // The pizza shop's feed comes with its cash (#1021).
    ...(sponsors ?? []).map(p => { const feed = sponsorMatchElectrolytes([p]);
      return line(SPONSORS[p.id].name, feed ? `${fmtMoney(p.amount)} and ${feed} ${CURRENCY_LABEL.electrolytes}` : fmtMoney(p.amount)); }),
    ...(bootDeal ? [line('Shoe deal', fmtMoney(bootDeal))] : [])));
  if (cup) result.push(section('Extra Open Cup prize', 'cup',
    line('Cash received', fmtMoney(cup.cash)),
    ...(cup.advertisedReputation ? [line('Supporters gained', `${supporterChangeText(cup.reputation)}${cup.reputation < cup.advertisedReputation ? ` (capped at ${supportersText(REP_MAX)})` : ''}`)] : []),
    ...(cup.title ? [line('Trophy', cup.title, honourIcon('cup'))] : []),
    line('Base payment for this match', fmtMoney(cup.matchBase)),
    line('Win prize offered', fmtMoney(cup.quotedCash))));
  return result;
}

interface ReportNavigation {
  label: () => string;
  run: () => void;
}

export function openMatchReport(r: MatchReport, opts: ReportOpts = {},
  readIncome?: () => MatchReportIncome | undefined, navigation?: ReportNavigation): HTMLElement {
  ensureReportStyles();
  const colours = matchColours(r.home.id, r.away.id);
  const codes = teamTags(r.home.name, r.away.name);
  const payments = readIncome?.() ?? r.payments;
  const mission = miniMissionReport(r.miniMission, backToClubThen);
  const scroll = el(
    'div',
    { class: 'nrl-rp-scroll' },
    ...(r.lessons ?? []).map(text => el('p', { class: 'nrl-report-lesson', text, attrs: { 'data-lesson-report': '' } })),
    ...(r.walls ?? []).map(text => el('p', { class:'nrl-report-lesson', text, attrs:{'data-curfew-credit':''} })),
    ...(mission ? [mission.row] : []),
    // First, so its headline shows however short the screen: the score is beside it and in it.
    ...(r.page ? [backPageEl(r.page)] : []),
    sideBlock(r.home, colours.home, r.home.score >= r.away.score, r.home.id === PLAYER_ID),
    sideBlock(r.away, colours.away, r.away.score >= r.home.score, r.away.id === PLAYER_ID),
    ...(r.finals ? [finalsReceipt(r.finals, r.premiership)] : []),
    ...(r.note ? [el('p', { class: 'nrl-report-note', text: r.note })] : []),
    ...(!r.page && r.summary.length ? [el('p', { class: 'nrl-report-summary', text: r.summary.join(' ') })] : []),
    ...(r.rival ? [el('p', { class: 'nrl-report-summary', text: `${r.rival.coach}, ${clubNickname(r.home.id === PLAYER_ID ? r.away.name : r.home.name)} coach: “${r.rival.line}”`, attrs: { 'data-rival-coach': '' } })] : []),
    ...(r.rivalry ? [el('p', { class: 'nrl-report-summary', text: r.rivalry, attrs: { 'data-main-rival': '' } })] : []),
    boxScoreEl(r.result.players, r.home, r.away),
    ...(r.result.shots ? [shotChart(r)] : []),
    ...(payments ? paymentSections(payments) : []),
    // #368: on a loss, "Why did I lose?" folds at the foot, so the scorers stay above the fold.
    ...(r.reasons.length ? [whyLost(r.reasons, opts.onReason)] : []),
  );
  const back = button(navigation?.label() ?? 'Back to club ▸', navigation?.run ?? backToClub, { class: 'nrl-btn-primary nrl-rp-back' });
  const offState = navigation && bus.on('state:changed', () => { back.textContent = navigation.label(); });
  back.setAttribute('data-back-to-club', '');
  // The numbers (44): the main rows, home white and away green, under the score by quarter, then All stats ▸ shows the rest in place.
  const { first, rest } = splitReportRows(r.rows);
  const bars = { home: 'var(--nrl-text)', away: 'var(--nrl-pos)' };
  const numbers = el('div', { class: 'nrl-rp-stats' },
    el('div', { class: 'nrl-rp-stats-head' },
      el('span', { class: 'nrl-rp-stats-title', text: 'The numbers' }),
      el('span', { class: 'nrl-rp-stats-codes', text: `${codes[0]} · ${codes[1]}` })),
    quarterTable(r.result, codes),
    statTable(first, codes, bars));
  if (rest.length) {
    const all = button('All stats ▸', () => {
      numbers.querySelector('.nrl-mo-stattable')?.replaceWith(statTable([...first, ...rest], codes, bars));
      all.remove();
    }, { class: 'nrl-btn-outline nrl-rp-all' });
    all.setAttribute('data-all-stats', '');
    numbers.append(all);
  }
  const content = el(
    'div',
    { class: 'nrl-report' },
    // Changed match outcomes can add scorer/injury/reason rows (#465). Keep the
    // Player of the Match beside the fixed exit while those details scroll.
    el('div', { class: 'nrl-rp-left' },
      el('div', { class: 'nrl-rp-head' },
        el('span', { class: 'nrl-rp-title', text: 'Match report' }),
        r.headline ? resultTag(r.headline, r.round) : el('span', { class: 'nrl-rp-round', text: r.round })),
      scroll,
      ...(r.potm ? [el('p', { class: 'nrl-report-potm' }, el('span', { class: 'nrl-rp-potm-label', text: 'Player of the match ' }), `${r.potm.who} · ${r.potm.line}`)] : []),
      back),
    numbers,
  );
  const backdrop = openModal(content, { class: 'nrl-report-modal', region: true,
    onRemove: () => { mission?.off(); offState?.(); },
  });
  backdrop.classList.add('nrl-report-backdrop');
  // Full time can arrive before the other work in the slot has settled.
  const offWeek = readIncome && payments?.ordinary && leagueIntervalInProgress() ? bus.on('week:advanced', () => {
    offWeek?.();
    if (!backdrop.isConnected) return;
    const settled = readIncome();
    if (settled?.bootDeal && settled.bootDeal !== payments.bootDeal) {
      const updated = paymentSections(settled)[0]!;
      scroll.querySelector('[data-match-payment="ordinary"]')?.replaceChildren(...updated.children);
    }
  }) : undefined;
  closeWithMatch(backdrop, offWeek);
  return backdrop;
}

/** Club ids → names for a report: the player's club and the league's rivals. */
export function clubNames(): Record<string, string> {
  const s = getState();
  const out: Record<string, string> = { [PLAYER_ID]: s.clubName };
  for (const c of s.league.clubs) if (c.id !== PLAYER_ID) out[c.id] = c.name;
  return out;
}

/**
 * Every full time: the Player of the Match counted for the season review (#190),
 * then the full-time card over the match, or the report when no match is on
 * screen (the soak). Returns unsubscribe. Subscribed at boot, so it runs before
 * the week takes the result (matchday.ts) and the ladder moves.
 */
export function initMatchReport(opts: ReportOpts = {}): () => void {
  // The sheets from kick-off feed "Why did I lose?" (#368).
  let kickOff: { fixture: Fixture; home: TeamSheet; away: TeamSheet; ladder: ReturnType<typeof readFullTimeLadder> } | null = null;
  const offStarted = bus.on('match:started', ({ fixture, home, away, weekStartLadder }) => {
    // Rival results can land before kick-off. Use the last settled standings
    // for both calendar careers and the round-based match path.
    const ladder = readFullTimeLadder(leagueIntervalStart() ?? getState(), weekStartLadder);
    kickOff = { fixture, home, away, ladder };
  });
  const reportFinished = ({ fixture, result }: { fixture: Fixture; result: MatchResult }, structural: boolean): void => {
    const sheets = kickOff && sameFixtureIdentity(kickOff.fixture, fixture) ? kickOff : null;
    const p = structural ? playerOfTheMatch(result) : recordMatchAward(result);
    const reasons = sheets ? lossReasons(result, fixture, sheets, getState()) : [];
    // Committed fixtures are no longer returned by the scheduled-match query.
    const state = getState();
    const { competitions } = state;
    const instance = structural ? competitions?.instances.find(i => i.id === fixture.competitionId) : undefined;
    const actual = instance?.fixtures.find(f => f.id === fixture.id);
    const saved = instance && actual ? leagueFixtureView(instance, actual) : undefined;
    const matching = saved && sameFixtureIdentity(saved.bridge, fixture) ? saved : undefined;
    const accepted = competitions?.leagueCareer ? matching : undefined;
    const readIncome = accepted ? () => readMatchReportIncome(getState(), accepted) : undefined;
    const report = buildMatchReport(result, fixture, clubNames(), p, reasons, accepted,
      readIncome?.());
    const killing = accepted && giantKilling(accepted.instance, accepted.fixture);
    if (killing) {
      const leagueOf = (id: string): string => leagueNameAt(state, accepted.instance.leagueRanks![id]!) ?? 'league';
      report.page = frontPage(killing, clubNames(), { winners: leagueOf(killing.winnerId), losers: leagueOf(killing.loserId) }, fixture.id ?? '', report.page);
    }
    const theirs = fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId;
    const style = rivalClubStyle(theirs);
    if (style && report.headline) report.rival = { coach: style.coach, line: report.headline.kind === 'win' ? style.lost : style.won };
    const between = scoreBetween(state, theirs);
    if (between && mainRivalId(state) === theirs) report.rivalry = `Main rival. ${scoreBetweenText(between)}.`;
    if (accepted && actual?.status === 'completed' && actual.result && actual.result.decider !== 'forfeit') {
      const mission = miniMissionFixture(state, fixture);
      if (mission) report.miniMission = mission;
      const uses = matchLessonUses(state,fixture,accepted.instance.season);
      const lessons = uses.filter(l => 'pupil' in l);
      const walls = uses.filter(l => 'player' in l);
      if (lessons.length) report.lessons = lessons.map(lessonReport);
      if (walls.length) report.walls = walls.map(lessonReport);
    }
    // The isolated calendar keeps its existing report copy, but its Cup
    // rounds still have a saved stage and must never use the legacy round fallback.
    if (matching && !accepted) report.regularLeagueMatch = regularLeagueResult(matching);
    if (report.finals?.won && report.finals.round === 'Grand Final') {
      const league = competitions?.world?.divisions.find(division => division.instanceId === fixture.competitionId);
      let captain: HonourCaptain | undefined;
      if (sheets) {
        const which = sheets.home.clubId === state.clubId ? 'home' : 'away';
        const { roster, captain: captainId } = sheets[which];
        const starter = captainId && roster?.find(player => player.id === captainId);
        if (starter) {
          const player = state.squad.find(p => p.id === starter.id) ?? starter;
          const kit = matchKits(sheets.home, sheets.away)[which];
          captain = { player, kit };
        }
      }
      report.premiership = {
        season: accepted?.instance.season ?? state.season, league: league?.name ?? report.finals.round,
        art: premiershipArtwork(state, league?.id), ...(captain ? { captain } : {}),
      };
      bus.emit('match:premiership', { fixture });
    }
    if (typeof document !== 'undefined' && document.body?.classList.contains(MATCH_ACTIVE_CLASS)) {
      const intervalStart = structural && !sheets ? leagueIntervalStart() : undefined;
      const ladderBefore = sheets?.ladder ?? (intervalStart && intervalStart.week === fixture.slot
        ? readFullTimeLadder(intervalStart) : undefined);
      showFullTime(report, result, fixture, opts, readIncome, ladderBefore);
    } else openMatchReport(report, opts, readIncome);
  };
  const offFinished = bus.on('match:finished', value => {
    if (!hasStructuralCalendar(getState())) reportFinished(value, false);
  });
  const offCommitted = bus.on('match:committed', value => reportFinished(value, true));
  return () => {
    offStarted();
    offFinished();
    offCommitted();
  };
}

const REPORT_STYLE_ID = 'nrl-report-styles';

function ensureReportStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(REPORT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = REPORT_STYLE_ID;
  style.textContent = REPORT_CSS + MATCH_PARTS_CSS + BOX_CSS + SHOT_CHART_CSS + BACK_PAGE_CSS;
  document.head.appendChild(style);
}

// SuperCOOKED 43 / 44: the full-time card centred on the darkened court; the report a
// full sheet (inset 12) with "The numbers" on the right. Type to the mockups: Archivo
// for the score and the title, Oswald for names and buttons, JetBrains Mono for labels.
export const REPORT_CSS = `
.nrl-mo-ft {
  position: fixed; inset: 0; z-index: 62; display: flex; align-items: center; justify-content: center; pointer-events: auto;
  padding: calc(12px + var(--nrl-safe-t)) calc(12px + var(--nrl-safe-r)) calc(12px + var(--nrl-safe-b)) calc(12px + var(--nrl-safe-l));
  background: rgba(5, 7, 13, 0.62); box-sizing: border-box;
}
.nrl-mo-ft[hidden] { display: none; }
.nrl-ft-card {
  width: min(560px, 100%); max-height: 100%; overflow-y: auto; box-sizing: border-box; display: flex; flex-direction: column; gap: 12px;
  padding: 18px 22px; border-radius: 18px; background: var(--nrl-navy); box-shadow: inset 0 0 0 1px var(--nrl-line), 0 12px 40px rgba(0, 0, 0, 0.45);
  color: var(--nrl-text); font-family: var(--nrl-f-body); animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
.nrl-report-payments .nrl-honour-icon { width: 24px; height: auto; vertical-align: middle; }
/* Clip the moving confetti separately so the full-time result keeps its text bounds throughout the burst. */
.nrl-ft-confetti { position: absolute; inset: 0; overflow: hidden; z-index: -1; pointer-events: none; }
.nrl-ft-head, .nrl-rp-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.nrl-ft-title { font-family: var(--nrl-f-num); font-size: 0.6875rem; letter-spacing: 0.22em; text-transform: uppercase; color: var(--nrl-muted); }
/* The result pill: green for a win; a loss plain (losing is not an error). Written "Win by 6". */
.nrl-rp-tag {
  --nrl-tone-rgb: 143, 152, 171; display: inline-flex; align-items: center; min-height: 28px; padding: 0 11px; box-sizing: border-box; border-radius: 14px;
  background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); color: var(--nrl-text-2);
  font-family: var(--nrl-f-body); font-size: 0.8125rem; font-weight: 600; white-space: nowrap;
}
.nrl-rp-tag[data-kind="win"] { background: rgba(20, 195, 142, 0.14); box-shadow: inset 0 0 0 1px rgba(20, 195, 142, 0.5); color: var(--nrl-pos); }
.nrl-rp-tag-word { display: inline-block; text-transform: lowercase; }
.nrl-rp-tag-word::first-letter { text-transform: uppercase; }
/* #1713: the score in the middle, each club given half of what is left. A long name wraps
   (balanced, breaking inside a word only if it must) rather than end in an ellipsis. */
.nrl-ft-score { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 18px; min-width: 0; }
.nrl-ft-club { min-width: 0; font-family: var(--nrl-f-label); font-size: 1.25rem; font-weight: 700; line-height: 1.2; letter-spacing: 0.06em; text-transform: uppercase; text-align: right; overflow-wrap: anywhere; text-wrap: balance; }
.nrl-ft-vs { color: var(--nrl-text-2); text-align: left; }
.nrl-ft-pts { flex: 0 0 auto; font-family: var(--nrl-f-display); font-size: 3.375rem; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.nrl-ft-dash { margin: 0 0.25em; color: var(--nrl-star-empty); }
.nrl-ft-line { margin: 0; text-align: center; font-size: 0.9375rem; line-height: 1.35; color: #e6e9ef; }
.nrl-ft-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
.nrl-ft-chips[hidden] { display: none; }
.nrl-ft-potm { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); }
.nrl-ft-face { flex: 0 0 44px; width: 44px; height: 50px; border-radius: 8px; background: var(--nrl-raised); image-rendering: auto; }
.nrl-ft-badge {
  flex: 0 0 44px; width: 44px; height: 44px; border-radius: 10px; display: flex; align-items: center; justify-content: center;
  background: var(--nrl-accent); color: var(--nrl-on-accent); font-family: var(--nrl-f-label); font-size: 1.125rem; font-weight: 700;
}
.nrl-ft-potm-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.nrl-ft-potm-label { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.18em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-ft-potm-who { display: flex; align-items: center; gap: 10px; min-width: 0; }
.nrl-ft-potm-name { min-width: 0; font-family: var(--nrl-f-label); font-size: 1.125rem; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-ft-potm-line { font-size: 0.8125rem; color: var(--nrl-text-2); }
/* The Player of the Match comes in a beat after the card, on the motion tokens (#597): reduced motion keeps the fade and drops the travel. */
.nrl-ft-potm { animation: nrl-ft-slide var(--nrl-dur-sheet) var(--nrl-ease-out) calc(var(--nrl-dur-sheet) * 3) backwards; }
@keyframes nrl-ft-slide { from { opacity: 0; transform: translateX(var(--nrl-rise)); } to { opacity: 1; transform: none; } }
/* The actions stay in reach when a short screen makes the card scroll. */
.nrl-ft-actions { display: flex; justify-content: flex-end; gap: 8px; position: sticky; bottom: 0; background: var(--nrl-navy); }
.nrl-ft-actions .nrl-btn { height: 48px; font-size: 0.9375rem; padding: 0 20px; border-radius: 10px; }
.nrl-ft-actions .nrl-btn-primary { padding: 0 22px; font-size: 1.0625rem; }
@media (max-height: 400px) {
  .nrl-ft-card { gap: 10px; padding: 14px 20px; }
  .nrl-ft-pts { font-size: 3rem; }
  .nrl-ft-club { font-size: 1.0625rem; }
}
/* Under 360px tall (a phone in landscape with Safari's bars): tighter still, so the card fits unscrolled. */
@media (max-height: 360px) {
  .nrl-ft-card { gap: 7px; padding: 12px 18px; }
  .nrl-ft-pts { font-size: 2.5rem; }
  .nrl-ft-club { font-size: 0.9375rem; }
  .nrl-ft-line { font-size: 0.8125rem; }
  .nrl-ft-potm { padding: 6px 10px; }
  .nrl-ft-actions .nrl-btn { height: 44px; }
}
/* The report (44): a full sheet over the darkened court, The numbers on the right. */
.nrl-modal-backdrop.nrl-report-backdrop {
  top: 0; bottom: 0; background: rgba(5, 7, 13, 0.62);
  padding: calc(12px + var(--nrl-safe-t)) calc(12px + var(--nrl-safe-r)) calc(12px + var(--nrl-safe-b)) calc(12px + var(--nrl-safe-l));
}
.nrl-report-backdrop .nrl-modal.nrl-report-modal {
  width: 100%; height: 100%; max-width: 1000px; max-height: 560px; padding: 14px 18px; border-radius: 16px; background: var(--nrl-navy); box-shadow: inset 0 0 0 1px var(--nrl-line);
}
.nrl-report { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 320px; grid-template-rows: minmax(0, 1fr); gap: 20px; }
.nrl-rp-left { display: flex; flex-direction: column; gap: 10px; min-height: 0; min-width: 0; }
.nrl-rp-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 10px; }
.nrl-rp-title { font-family: var(--nrl-f-display); font-size: 1.375rem; letter-spacing: -0.02em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-rp-round { font-size: 0.8125rem; font-weight: 600; color: var(--nrl-text-2); }
.nrl-rp-team {
  flex: 0 0 auto; display: grid; grid-template-columns: 6px minmax(0, 1fr) auto; column-gap: 12px; align-items: center;
  padding: 10px 12px 10px 0; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); overflow: hidden; color: var(--nrl-text-2);
}
.nrl-rp-stripe { align-self: stretch; width: 6px; margin: -10px 0; }
.nrl-rp-body { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.nrl-rp-name { min-width: 0; font-family: var(--nrl-f-label); font-size: 1.0625rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-rp-pts { font-family: var(--nrl-f-display); font-size: 1.875rem; line-height: 1; font-variant-numeric: tabular-nums; }
.nrl-rp-lead { color: var(--nrl-text); }
.nrl-rp-detail { font-size: 0.75rem; line-height: 1.4; color: var(--nrl-text-2); }
.nrl-rp-team:not(.nrl-rp-lead) .nrl-rp-detail { color: var(--nrl-muted); }
/* What the match paid (#736): a ringed panel per kind of payment, the label left and the sum in JetBrains Mono right. */
.nrl-report-payments { flex: 0 0 auto; padding: 8px 12px; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-report-payments h3, .nrl-report-payments ul { margin: 0; }
.nrl-report-payments h3 { margin-bottom: 2px; font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-report-payments ul { padding: 0; list-style: none; }
.nrl-report-payments li { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0; }
.nrl-report-payments strong { text-align: right; color: var(--nrl-text); }
.nrl-report-note { margin: 0; font-size: 0.8125rem; color: var(--nrl-accent); }
.nrl-report-lesson { margin: 0; font-size: 0.875rem; line-height: 1.35; color: var(--nrl-accent); overflow-wrap: anywhere; }
/* Small enough that the headline and the score line show without a scroll. */
.nrl-report .hr-page { flex: none; margin: 0; padding: 5px 10px 8px; }
.nrl-report .hr-mast { font-size: 11px; }
.nrl-report .hr-page .hr-head { margin: 4px 0 3px; font-size: 18px; }
.nrl-report-summary { margin: 0; font-size: 0.875rem; line-height: 1.45; color: #e6e9ef; }
.nrl-report-changes { font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-report-changes summary { cursor: pointer; list-style: none; min-height: 28px; display: flex; align-items: center; }
.nrl-report-changes summary::-webkit-details-marker { display: none; }
.nrl-report-changes summary::before { content: '▸'; margin-right: 6px; }
.nrl-report-changes[open] summary::before { content: '▾'; }
.nrl-report-why summary { color: var(--nrl-accent); font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.nrl-report-why-row { display: flex; align-items: center; gap: 10px; padding: 4px 0; border-top: 1px solid var(--nrl-line); font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-report-why-row > span { flex: 1 1 auto; min-width: 0; line-height: 1.35; }
.nrl-btn.nrl-report-why-go { flex: 0 0 auto; min-height: 36px; padding: 0 10px; font-size: 0.875rem; border-radius: 8px; }
@media (pointer: coarse) { .nrl-btn.nrl-report-why-go { min-height: 44px; } }
.nrl-report-potm { margin: 0; font-size: 0.8125rem; color: var(--nrl-text-2); }
.nrl-rp-potm-label { font-family: var(--nrl-f-num); font-size: 0.6875rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-btn.nrl-rp-back { flex: 0 0 auto; align-self: flex-start; height: 48px; padding: 0 22px; border-radius: 10px; font-size: 1.0625rem; }
/* The numbers (44): a column of split bars beside the story, its own scroll on a short screen. */
.nrl-rp-stats { min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 12px; padding-left: 20px; box-shadow: inset 1px 0 0 var(--nrl-line); }
.nrl-rp-stats-head { display: flex; justify-content: space-between; align-items: center; }
.nrl-rp-stats-title { font-family: var(--nrl-f-label); font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-rp-stats-codes { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.12em; color: var(--nrl-muted); }
.nrl-rp-stats .nrl-mo-stathead { display: none; }
.nrl-rp-stats .nrl-mo-stattable { gap: 12px; }
.nrl-rp-stats .nrl-mo-statrow { height: auto; grid-template-columns: 52px minmax(0, 1fr) 52px; column-gap: 10px; border-top: 0; font-weight: 700; }
.nrl-rp-stats .nrl-mo-stat-a { color: var(--nrl-text-2); }
.nrl-rp-stats .nrl-mo-stat-bar { height: 5px; gap: 2px; }
.nrl-btn.nrl-rp-all { margin-top: auto; align-self: flex-start; min-height: 44px; padding: 0 14px; border-radius: 10px; font-size: 0.875rem; }
@media (max-height: 340px) { .nrl-rp-stats, .nrl-rp-stats .nrl-mo-stattable { gap: 8px; } }
@media (max-width: 720px) { .nrl-report { grid-template-columns: minmax(0, 1fr) 270px; gap: 14px; } .nrl-rp-stats { padding-left: 14px; } }
@media (max-width: 560px) {
  .nrl-impact-report .nrl-rp-head { flex-wrap: wrap; }
  .nrl-impact-report .nrl-btn.nrl-rp-back { max-width: 100%; height: auto; min-height: 44px; white-space: normal; }
}
@media (max-width: 560px) { .nrl-report { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; overflow-y: auto; } .nrl-rp-stats { padding-left: 0; box-shadow: none; } }
`;
