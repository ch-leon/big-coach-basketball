import { crossedFatigueLines } from '../systems/fatiguePreview';
import { weeklyFatigueOf } from '../systems/weeklyFatigue';
import { captureCardSession, preferredCardOffer, strikeText } from '../systems/cardWeek';
import { cardFor } from '../data/rogueliteDeck';
import { sponsorProgressLine, sponsorResultLine } from '../systems/sponsorDeals';
// src/ui/weekSummary.ts — the weekly summary card (#368): what changed since the
// last card (player development, who got hurt or banned and who is back, the
// money in and out by line, and the board's mood), shown once the club is back
// on screen after each advance. A ▾ run gets one card for the whole run.
//
// The "before" snapshot lives here in memory, taken at load / new game and again
// as each card shows: nothing is written to GameState or the save, and the card
// listens to the bus rather than wrapping the advance (core/advance.ts,
// core/time.ts and ui/decisions.ts are untouched). It waits for a live match
// (Back to Club), a ▾ run, a dialog (a decision card, the season review), an open
// screen and the tutorial. The Settings popup can switch it off
// (settings.weekSummary; absent = on). No Phaser.

import { coachLine, summaryRemark, summaryRemarkKey, SUMMARY_MOODS } from './coachVoice';
import { coachSays, type CoachSuggestion } from './coachSays';
import { ROTATE_ON_CLASS } from './orientation';
import { pendingDecisionCount } from './decisions';
import { clubLoopOn, type ClubLoopPayment } from '../systems/clubLoop';
import { bus } from '../core/events';
import { getState, stateInstallation, FINANCE_LINES, type CardWeekState, type FinanceLine, type GameState, type PlayerStats } from '../core/state';
import { advanceInProgress } from '../core/advance';
import { weekHeld } from '../core/time';
import { BOARD, PROGRESSION, WEEKS_PER_SEASON } from '../config';
import { RISK_WORD, type ObjectiveRisk } from '../systems/board';
import { shownStats } from '../data/player';
import { awayPlayerIds } from '../systems/playerAvailability';
import { focusLabel, spendPointBlock } from '../systems/training';
import { el, button, hintScroll, openModal, closeModal, activeScreen, dialogOpen } from './dom';
import { boardChip, fmtMoney, fmtMoneyShort } from './hud';
import { infoPill, type Tone } from './parts';
import { MATCH_ACTIVE_CLASS } from './screens/matchOverlay';
import { FINANCE_LINE_LABELS } from './screens/finance';
import { isTutorialActive } from './tutorial';
import { leagueFinalsRound, leagueSeasonView } from '../systems/leagueSeasonView';
import { miniMissionWeekLine, miniMissionWeekUpdate, type MiniMissionUpdate } from './miniMissionReceipt';

// ── Snapshot and view-model (pure) ─────────────────────────────────────────────

const STAT_KEYS: readonly (keyof PlayerStats)[] = ['speed', 'strength', 'stamina', 'handling', 'kicking', 'footyIQ'];

/** What the card compares: the club as it stood at one moment. Plain data, kept in memory only. */
export interface WeekSnapshot {
  cardGrants?: number;
  rogueliteOffers?: number[];
  strikes?: CardWeekState['strikes'];
  sponsorProgress?: string;
  sponsorResult?: CardWeekState['sponsorResult'];
  season: number;
  week: number;
  preseason?: GameState['preseason'];
  elapsedIntervals?: number;
  squad: {
    id: string; name: string; age: number; xp: number; level: number; stats: PlayerStats;
    injuredWeeks: number; suspendedWeeks: number; unspentPoints: number; pointBlock: 'away' | 'at-ceiling' | null;
  }[];
  /** Each season's books on the snapshot, by line (GameState.finance). */
  finance: { season: number; lines: Record<FinanceLine, number> }[];
  boardPatience: number;
  /** The board objective most at risk (the hub chip's lines), or null when all are on track. */
  board: { risk: ObjectiveRisk; text: string } | null;
}

/** The club now, for the card to compare against later. `runwayWeeks` is the money tile's. */
export function weekSnapshot(s: GameState, runwayWeeks: number | null = null): WeekSnapshot {
  const chip = boardChip(s, runwayWeeks);
  const sponsorProgress = sponsorProgressLine(s);
  const away = awayPlayerIds(s);
  return {
    ...(s.cardWeek ? { cardGrants: s.cardWeek.grants, strikes: s.cardWeek.strikes } : {}),
    ...(s.roguelite && s.cardWeek ? { rogueliteOffers: s.cardWeek.offers.map(offer => offer.grant ?? 0) } : {}),
    ...(sponsorProgress ? { sponsorProgress } : {}),
    ...(s.cardWeek?.sponsorResult && cardFor(s, s.cardWeek.sponsorResult.cardId) ? { sponsorResult: s.cardWeek.sponsorResult } : {}),
    season: s.season,
    week: s.week,
    ...(s.competitions?.leagueCareer ? { elapsedIntervals: s.competitions.calendar!.elapsedIntervals } : {}),
    ...(s.preseason === undefined ? {} : { preseason: s.preseason }),
    squad: s.squad.map((p) => ({
      id: p.id, name: p.name, age: p.age, xp: p.xp ?? 0, level: p.level ?? 1,
      stats: { ...p.stats }, injuredWeeks: p.injuredWeeks, suspendedWeeks: p.suspendedWeeks ?? 0,
      unspentPoints: p.unspentPoints ?? 0,
      pointBlock: away.has(p.id) ? 'away'
        : shownStats(p.position).every((key) => spendPointBlock(p, key) === 'at-ceiling') ? 'at-ceiling' : null,
    })),
    finance: s.finance.map((f) => ({ season: f.season, lines: Object.fromEntries(FINANCE_LINES.map((l) => [l, f[l]])) as Record<FinanceLine, number> })),
    boardPatience: s.boardPatience,
    board: chip ? { risk: chip.risk, text: `${chip.title.replace(/^Board: /, '')}, ${chip.detail.charAt(0).toLowerCase()}${chip.detail.slice(1)}` } : null,
  };
}

/** Development rows visible before the rest are expanded. */
const DEVELOPMENT_PREVIEW = 3;
/** Board patience at or under these reads "worried" / "watching" (of BOARD.MAX_PATIENCE). */
export const WORRIED_PATIENCE = 2;
export const WATCHING_PATIENCE = 3;

export type BoardMood = 'happy' | 'watching' | 'worried';

export interface WeekSummary {
  miniMission?: MiniMissionUpdate;
  newCardPicks?: number;
  rogueliteGrant?: number;
  strikes?: string[];
  sponsor?: string;
  fatigueCrossings?: readonly string[];
  /** Advances the card covers: 1 for a week, more for a ▾ run. */
  weeks: number;
  title: string;
  /** The player who earned the most XP, with his progress within each level. */
  topXp?: { name: string; earned: number; before: number; after: number };
  /** One line per player with a level-up, new banked points or rating gains. */
  development: string[];
  /** "Smith out 3 wks" for each man hurt since the last card and still out. */
  injuries: string[];
  /** "Smith banned 2 wks". */
  bans: string[];
  /** Names of the men fit again. */
  back: string[];
  /** Each line with money on it, money in first, biggest first. */
  money: { line: FinanceLine; label: string; amount: number }[];
  moneyIn: number;
  moneyOut: number;
  net: number;
  board: { mood: BoardMood; text: string };
}

/** Weeks from one snapshot to the next, across a season's end. */
function weeksBetween(a: Pick<WeekSnapshot, 'season' | 'week' | 'preseason' | 'elapsedIntervals'>, b: Pick<WeekSnapshot, 'season' | 'week' | 'preseason' | 'elapsedIntervals'>): number {
  if (a.elapsedIntervals !== undefined && b.elapsedIntervals !== undefined) return b.elapsedIntervals - a.elapsedIntervals;
  const offset = (s: typeof a): number => s.preseason === undefined ? s.week
    : s.week === 1 && s.preseason ? s.preseason - 2 : s.week;
  return (b.season - a.season) * (WEEKS_PER_SEASON + (a.preseason === undefined ? 0 : 2)) + offset(b) - offset(a);
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

const fmtXp = (n: number): string => String(Math.round(n * 100) / 100);

function developmentLine(old: WeekSnapshot['squad'][number], p: WeekSnapshot['squad'][number]) {
  const changes: string[] = [];
  const levelUp = p.level > old.level;
  if (levelUp) changes.push(`Reached Level ${p.level}`);

  let biggestGain = 0;
  for (const stat of STAT_KEYS) {
    const by = p.stats[stat] - old.stats[stat];
    const from = Math.round(old.stats[stat]);
    const to = Math.round(p.stats[stat]);
    const partialGain = Math.round(by * 10) / 10;
    if (to > from) changes.push(`${focusLabel(stat)} ${from} → ${to}`);
    else if (partialGain > 0) changes.push(`${focusLabel(stat)} +${partialGain}`);
    else continue;
    biggestGain = Math.max(biggestGain, by);
  }

  const hasPoints = p.unspentPoints > 0 && (levelUp || p.unspentPoints > old.unspentPoints);
  if (hasPoints) {
    const points = plural(p.unspentPoints, 'stat point');
    if (p.pointBlock === 'away') changes.push(`${points} banked until return`);
    else if (p.pointBlock === 'at-ceiling') changes.push(`${points} banked · All stats at ceiling`);
    else changes.push(`${points} ready to spend`);
  }
  return changes.length ? { name: p.name, changes, biggestGain, ready: hasPoints && p.pointBlock === null } : null;
}

/** The board in a word: worried when an objective is off track or patience is thin, watching when one is at risk. */
export function boardMood(patience: number, risk: ObjectiveRisk | null): BoardMood {
  if (risk === 'off-track' || patience <= WORRIED_PATIENCE) return 'worried';
  if (risk === 'at-risk' || patience <= WATCHING_PATIENCE) return 'watching';
  return 'happy';
}

/** What changed from `before` to `after` (#368). Pure. */
export function weekSummary(before: WeekSnapshot, after: WeekSnapshot): WeekSummary {
  const weeks = weeksBetween(before, after);
  const lastWeek = before.elapsedIntervals === undefined ? after.week - 1 : before.week + weeks - 1;
  const trialStart = before.elapsedIntervals === undefined && before.week === 1 && before.preseason;
  const title = trialStart ? (weeks <= 1 ? `Pre-season trial ${before.preseason}` : `Last ${weeks} weeks`)
    : weeks <= 1 ? `Week ${before.week}` : before.season === after.season && lastWeek >= before.week
    ? `Weeks ${before.week}–${lastWeek}` : `Last ${weeks} weeks`;

  const was = new Map(before.squad.map((p) => [p.id, p] as const));
  let topXp: { old: WeekSnapshot['squad'][number]; player: WeekSnapshot['squad'][number]; earned: number } | undefined;
  const development: NonNullable<ReturnType<typeof developmentLine>>[] = [];
  const injuries: string[] = [];
  const bans: string[] = [];
  const back: string[] = [];
  for (const p of after.squad) {
    const old = was.get(p.id);
    if (!old) continue; // signed since: nothing to compare
    // Level-ups spend XP. Include the amount that rolled over, as in the Skills Camp receipt.
    const earned = (p.level - old.level) * PROGRESSION.XP_PER_LEVEL + p.xp - old.xp;
    // Equal awards can differ by floating-point noise when starting XP differs.
    const difference = earned - (topXp?.earned ?? 0);
    if (earned > 0 && (difference > 1e-9 || (topXp && Math.abs(difference) <= 1e-9 && p.age < topXp.player.age))) {
      topXp = { old, player: p, earned };
    }
    const change = developmentLine(old, p);
    if (change) development.push(change);
    if (p.injuredWeeks > 0 && old.injuredWeeks <= 0) injuries.push(`${p.name} out ${plural(p.injuredWeeks, 'wk')}`);
    if (p.suspendedWeeks > 0 && old.suspendedWeeks <= 0) bans.push(`${p.name} banned ${plural(p.suspendedWeeks, 'wk')}`);
    if (p.injuredWeeks <= 0 && p.suspendedWeeks <= 0 && (old.injuredWeeks > 0 || old.suspendedWeeks > 0)) back.push(p.name);
  }
  development.sort((a, b) => Number(b.ready) - Number(a.ready) || b.biggestGain - a.biggestGain || a.name.localeCompare(b.name));
  let xpGain: WeekSummary['topXp'];
  if (topXp) {
    const { old, player, earned } = topXp;
    xpGain = { name: player.name, earned, before: old.xp, after: player.xp };
  }

  // Each season's lines less what they held on the last card; a season opened since counts from 0.
  const totals = Object.fromEntries(FINANCE_LINES.map((l) => [l, 0])) as Record<FinanceLine, number>;
  const had = new Map(before.finance.map((f) => [f.season, f.lines] as const));
  for (const f of after.finance) {
    const old = had.get(f.season);
    for (const l of FINANCE_LINES) totals[l] += f.lines[l] - (old?.[l] ?? 0);
  }
  const money = FINANCE_LINES
    .map((line) => ({ line, label: line === 'wages' && after.cardGrants !== undefined && totals.wages > 0 ? 'Wage saving' : FINANCE_LINE_LABELS[line],
      amount: Math.round(totals[line]) }))
    .filter((m) => m.amount !== 0)
    .sort((a, b) => Number(b.amount > 0) - Number(a.amount > 0) || Math.abs(b.amount) - Math.abs(a.amount));
  const moneyIn = money.reduce((n, m) => n + Math.max(0, m.amount), 0);
  const moneyOut = money.reduce((n, m) => n + Math.min(0, m.amount), 0);

  const mood = boardMood(after.boardPatience, after.board?.risk ?? null);
  const patience = after.boardPatience === before.boardPatience
    ? `patience ${after.boardPatience}/${BOARD.MAX_PATIENCE}`
    : `patience ${before.boardPatience} → ${after.boardPatience}/${BOARD.MAX_PATIENCE}`;
  const why = after.board ? `${after.board.text} (${RISK_WORD[after.board.risk].toLowerCase()})` : 'every objective on track';
  // A coach can spend a pick from the result screen while this summary waits.
  // Count the surviving offers earned in this interval, including half-used ones.
  const previous = before.cardGrants ?? 0;
  const waiting = after.rogueliteOffers?.filter(grant => grant > previous);
  const newCardPicks = waiting?.length ?? (after.cardGrants ?? 0) - previous;
  const strikes = after.strikes?.log.slice(before.strikes?.season === after.strikes.season ? before.strikes.count : 0).map(strike => strikeText(strike)) ?? [];
  const result = after.sponsorResult;
  const sponsor = result && result !== before.sponsorResult ? sponsorResultLine(result)
    : after.sponsorProgress !== before.sponsorProgress ? after.sponsorProgress : undefined;
  return {
    ...(strikes.length ? { strikes } : {}),
    ...(sponsor ? { sponsor } : {}),
    ...(newCardPicks > 0 ? { newCardPicks } : {}),
    ...(waiting?.length ? { rogueliteGrant: waiting[waiting.length - 1]! } : {}),
    ...(xpGain ? { topXp: xpGain } : {}),
    weeks,
    title,
    development: development.map(({ name, changes }) => [name, ...changes].join(' · ')),
    injuries,
    bans,
    back,
    money,
    moneyIn,
    moneyOut,
    net: moneyIn + moneyOut,
    board: { mood, text: `${why} · ${patience}` },
  };
}

/** Items a list shows before folding the rest into "+n more". */
export const LIST_MAX = 3;

/** Up to `max` items, then "+n more". */
export function capList(items: readonly string[], max: number = LIST_MAX): string[] {
  return items.length <= max ? [...items] : [...items.slice(0, max - 1), `+${items.length - max + 1} more`];
}

/** Lines the injuries-and-bans section shows in all (#610). */
export const SIDELINE_MAX = 4;

/**
 * The injuries-and-bans section's lines (#610): the men out (hurt, then banned) and
 * one "Back: …" line, capped together. Each list was capped on its own, so a week
 * with three hurt, two banned and two back ran to seven lines and off the card's
 * foot. The men out fold into "+n more"; the Back line keeps its place.
 */
export function sidelineLines(v: Pick<WeekSummary, 'injuries' | 'bans' | 'back'>, max: number = SIDELINE_MAX): string[] {
  const back = v.back.length ? [`Back: ${capList(v.back).join(', ')}`] : [];
  return [...capList([...v.injuries, ...v.bans], max - back.length), ...back];
}

/** "+$1,234" / "-$1,234". */
export const fmtSigned = (n: number): string => `${n > 0 ? '+' : ''}${fmtMoney(n)}`;

export interface WeekStart {
  miniMission?: MiniMissionUpdate;
  title: string;
  finals?: boolean;
  net: number;
  payments: readonly ClubLoopPayment[];
  levelUps: WeekSnapshot['squad'];
}

export function weekLevelUps(before: WeekSnapshot, after: WeekSnapshot): WeekStart['levelUps'] {
  const oldLevels = new Map(before.squad.map(p => [p.id, p.level]));
  return after.squad.filter(p => p.level > (oldLevels.get(p.id) ?? p.level));
}

// ── DOM ───────────────────────────────────────────────────────────────────────

/** Should the card show now? Pure over what the page reports, for unit tests. */
export function summaryCanShow(p: {
  due: boolean; enabled: boolean; sacked: boolean; advancing: boolean; held: boolean;
  matchOnScreen: boolean; dialog: boolean; screen: boolean; tutorial: boolean;
}): boolean {
  return p.due && p.enabled && !p.sacked && !p.advancing && !p.held && !p.matchOnScreen && !p.dialog && !p.screen && !p.tutorial;
}

const MOOD_WORD: Readonly<Record<BoardMood, string>> = { happy: 'happy', watching: 'watching', worried: 'worried' };
const MOOD_TONE: Readonly<Record<BoardMood, Tone>> = { happy: 'pos', watching: 'neg', worried: 'alert' };

/** One line of a block: the name on the left, what happened to him on the right (a plain line when it has no right-hand side). */
function row(left: string, right: string, tone = ''): HTMLParagraphElement {
  if (!right) return el('p', { text: left });
  return el('p', { class: 'nrl-summary-ln' }, el('span', { text: left }), ' ', el('span', { class: `nrl-summary-val ${tone}`.trim(), text: right }));
}

/** "Smith out 3 wks" / "Smith banned 2 wks" / "Back: A, B" → name | what; "+n more" stays whole. */
function sidelineRow(t: string): HTMLElement {
  const back = /^(Back:) (.*)$/.exec(t);
  if (back) return row(back[1], back[2], 'nrl-summary-up');
  const m = /^(.*?) ((?:out|banned) \d+ wks?)$/.exec(t);
  return m ? row(m[1], m[2], m[2].startsWith('out') ? 'nrl-summary-out' : 'nrl-summary-down') : row(t, '');
}

function section(title: string, lines: readonly HTMLElement[], empty: string): HTMLElement {
  return el('div', { class: 'nrl-summary-sec' },
    el('h3', { text: title }),
    ...(lines.length ? lines : [el('p', { class: 'nrl-summary-none', text: empty })]));
}

/** The card (SuperCOOKED 60): four blocks (Development, Money, Injuries & bans, Board) over Close and Play week. */
export function openWeekSummary(v: WeekSummary, opts: { onAdvance: () => void; coach?: CoachSuggestion; onPick?: () => void }): HTMLElement {
  const currentPick = v.rogueliteGrant === undefined ? undefined : captureCardSession();
  const squad = sidelineLines(v);
  const moneyIn = v.money.filter((m) => m.amount > 0).map((m) => `${m.label} ${fmtMoneyShort(m.amount)}`);
  const moneyOut = v.money.filter((m) => m.amount < 0).map((m) => `${m.label} ${fmtMoneyShort(-m.amount)}`);
  const money = el('div', { class: 'nrl-summary-sec' },
    el('h3', { text: 'Money' }),
    el('span', { class: `nrl-summary-net ${v.net < 0 ? 'nrl-summary-down' : 'nrl-summary-up'}`, text: `${fmtSigned(v.net)} net` }),
    el('p', { text: `In ${fmtMoneyShort(v.moneyIn)}${moneyIn.length ? `: ${capList(moneyIn).join(' · ')}` : ''}` }),
    el('p', { text: `Out ${fmtMoneyShort(-v.moneyOut)}${moneyOut.length ? `: ${capList(moneyOut).join(' · ')}` : ''}` }),
    ...(v.sponsor ? [el('p', { text: v.sponsor, attrs: { 'data-summary-sponsor': '' } })] : []),
  );
  // The board's line is "why · patience a/b": the why reads first, the patience under it, muted.
  const cut = v.board.text.lastIndexOf(' · patience ');
  const why = cut < 0 ? v.board.text : v.board.text.slice(0, cut);
  const patience = cut < 0 ? '' : v.board.text.slice(cut + 3);
  const board = el('div', { class: `nrl-summary-sec nrl-summary-board nrl-summary-${v.board.mood}`, attrs: { 'data-mood': v.board.mood } },
    el('h3', {}, 'Board', infoPill(MOOD_TONE[v.board.mood], el('span', { class: 'nrl-summary-mood', text: MOOD_WORD[v.board.mood] }))),
    el('p', { text: why }),
    ...(v.strikes ?? []).map(text => el('p', { text })),
    ...(patience ? [el('p', { class: 'nrl-summary-patience', text: patience })] : []));

  const advance = button('Play week ▸', () => { closeModal(); opts.onAdvance(); }, { class: 'nrl-summary-advance nrl-btn-primary' });
  advance.setAttribute('data-summary-advance', '');
  const close = button('Close', () => closeModal(), { class: 'nrl-btn-outline' });
  close.setAttribute('data-summary-close', '');
  const sidelines = section('Injuries & bans', squad.map(sidelineRow), 'Nobody new on the sidelines.');
  if (v.fatigueCrossings?.length) sidelines.append(el('h3', { text: 'Weekly fatigue' }),
    ...v.fatigueCrossings.map(text => el('p', { text, attrs: { 'data-fatigue-crossing': '' } })));
  const developmentRows = v.development.slice(0, DEVELOPMENT_PREVIEW).map(text => el('p', { text }));
  if (v.topXp) {
    const { name, earned, before, after } = v.topXp;
    developmentRows.unshift(row(name, `+${fmtXp(earned)} XP · ${fmtXp(before)} → ${fmtXp(after)}/${PROGRESSION.XP_PER_LEVEL}`, 'nrl-summary-up'));
  }
  const development = section('Development', developmentRows, 'No gains to speak of.');
  const more = v.development.slice(DEVELOPMENT_PREVIEW);
  if (more.length) development.append(el('details', { class: 'nrl-summary-more' },
    el('summary', { text: plural(more.length, 'more player') }),
    ...more.map(text => el('p', { text }))));
  const cols = el('div', { class: 'nrl-summary-cols' },
    ...miniMissionWeekLine(v.miniMission),
    development,
    money,
    sidelines,
    board);
  // What a short phone or a larger text still cuts off fades at the foot (#610): a line was cut through its letters with no cue.
  hintScroll(cols);
  const content = el('div', { class: 'nrl-summary', attrs: { 'data-week-summary': '', 'aria-label': `${v.title} summary` } },
    el('div', { class: 'nrl-summary-head' },
      el('h2', { text: v.title }),
      opts.coach?.screen ? coachLine(opts.coach.text, { mood: opts.coach.mood }) : coachLine(summaryRemark(v), { mood: SUMMARY_MOODS[summaryRemarkKey(v)] })),
    cols,
    ...(v.newCardPicks && opts.onPick ? [el('div', { class: 'nrl-summary-pick' },
      el('p', { text: v.newCardPicks === 1 ? 'New card pick' : `${v.newCardPicks} new card picks` }),
      button('Pick', () => {
        if (currentPick && (!currentPick() || preferredCardOffer(getState())?.grant !== v.rogueliteGrant)) return;
        opts.onPick?.();
      }, { class: 'nrl-btn-outline' }))] : []),
    el('div', { class: 'nrl-decisions-actions' }, close, advance));
  return openModal(content, { class: 'nrl-summary-modal', region: true, closeButton: true });
}

export function fatigueCrossingLines(before: GameState, after: GameState): string[] {
  if (!before.cardWeek || !after.cardWeek || before.cardWeek.weeklyFatigue === after.cardWeek.weeklyFatigue) return [];
  const owned = new Set(before.squad.map(p => p.id));
  return after.squad.flatMap(p => {
    if (!owned.has(p.id)) return [];
    const was = weeklyFatigueOf(before, p.id);
    const now = weeklyFatigueOf(after, p.id);
    const crossed = crossedFatigueLines(was, now);
    if (!crossed.length) return [];
    const action = now > was ? 'rose above' : 'recovered to or below';
    return [`${p.name} ${action} ${crossed.join(' and ')} fatigue`];
  });
}

/**
 * Wire the card (#368): call once the game is loaded or started, so the first
 * snapshot is the club as the player found it. Every week:advanced marks a card
 * as due; it opens as soon as nothing is in its way, and the snapshot moves on
 * then. With the setting off a due card is dropped and the snapshot moves on, so
 * switching it back on never shows weeks it was off for. `onAdvance` is the
 * HUD's Advance Week (pending decisions still ask first). Returns unsubscribe.
 */
export function initWeekSummary(opts: {
  onAdvance: () => void;
  runwayWeeks: (s: GameState) => number | null;
  onPick?: () => void;
  onClubWeek?: (week: WeekStart) => void;
  onClubWeekDeferred?: () => void;
  holdClubNotices?: (hold: boolean) => void;
}): { pending: () => boolean; destroy: () => void } {
  const snap = (): WeekSnapshot => weekSnapshot(getState(), opts.runwayWeeks(getState()));
  let before = snap();
  let payments: ClubLoopPayment[] = [];
  let fatigueState = getState();
  let installation = stateInstallation();
  const pendingFatigue = new Set<string>();
  const settledFatigue = new Set<string>();
  let due = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;

  const clearPayments = (): void => {
    payments = [];
    opts.holdClubNotices?.(false);
  };
  const tryShow = (): void => {
    if (!due) return;
    const s = getState();
    if (s.settings.weekSummary === false || s.sacked) {
      due = false;
      before = snap();
      settledFatigue.clear();
      clearPayments();
      if (poll) clearInterval(poll);
      poll = undefined;
      return;
    }
    const clubLoop = clubLoopOn(s);
    if (clubLoop && document.documentElement.classList.contains(ROTATE_ON_CLASS)) return;
    const matchOnScreen = typeof document !== 'undefined' && !!document.body?.classList.contains(MATCH_ACTIVE_CLASS);
    const can = summaryCanShow({
      due,
      enabled: true,
      sacked: !!s.sacked,
      advancing: advanceInProgress(),
      held: weekHeld(),
      matchOnScreen,
      dialog: dialogOpen(),
      screen: activeScreen() !== null || (clubLoop && !!document.querySelector('.nrl-placebar:not([hidden]), .nrl-hud-menu:not([hidden]), [data-nav-more][aria-expanded="true"]')),
      tutorial: isTutorialActive(),
    });
    if (!can) {
      // Keep the balances current if the visible grounds have to wait for the receipt.
      if (clubLoop && !matchOnScreen) opts.onClubWeekDeferred?.();
      return;
    }
    const after = snap();
    due = false;
    if (poll) clearInterval(poll);
    poll = undefined;
    if (weeksBetween(before, after) <= 0 && !payments.length) {
      clearPayments();
      before = after;
      return;
    }
    const summary = weekSummary(before, after);
    const miniMission = miniMissionWeekUpdate(s, before.elapsedIntervals);
    if (miniMission) summary.miniMission = miniMission;
    if (clubLoop) {
      const view = leagueSeasonView(s);
      const tie = view?.fixtures.find(f => f.status === 'completed' && f.slot === before.week
        && f.instance.season === before.season && f.instance.id === view.instance.id
        && f.stageKind === 'knockout' && (f.fixture.homeId === s.clubId || f.fixture.awayId === s.clubId));
      const finals = tie && leagueFinalsRound(tie.instance, tie.fixture);
      try {
        opts.onClubWeek?.({ title: finals ? `${finals.name} payout` : `Week ${after.week}`,
          ...(finals ? { finals: true } : {}), ...(miniMission ? { miniMission } : {}),
          net: summary.net, payments, levelUps: weekLevelUps(before, after) });
      } finally {
        clearPayments();
        before = after;
      }
      return;
    }
    clearPayments();
    if (settledFatigue.size) summary.fatigueCrossings = [...settledFatigue];
    settledFatigue.clear();
    openWeekSummary(summary, {
      onAdvance: opts.onAdvance,
      ...(opts.onPick ? { onPick: opts.onPick } : {}),
      coach: coachSays(s, { decisions: pendingDecisionCount(s), runwayWeeks: opts.runwayWeeks(s) }),
    });
    before = after;
  };
  // A task later, so whatever the advance opens on its way out (a decision card,
  // the season review) is up first and the card waits behind it.
  const soon = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(tryShow, 0);
  };
  const offPaid = bus.on('clubLoop:paid', payment => {
    const s = getState();
    if (!opts.onClubWeek || !clubLoopOn(s) || s.settings.weekSummary === false || s.sacked) return;
    payments.push(payment);
    // Settlement notices arrive before the receipt can take over the grounds.
    opts.holdClubNotices?.(true);
    // Settlement publishes week:advanced in this turn, unless it loses ownership.
    queueMicrotask(() => { if (!due && payments.includes(payment)) clearPayments(); });
  });
  const offWeek = bus.on('week:advanced', () => {
    for (const line of pendingFatigue) settledFatigue.add(line);
    pendingFatigue.clear();
    due = true;
    soon();
    // Nothing announces a dialog closing, Back to Club or the tutorial's end: look again now and then.
    if (!poll) poll = setInterval(tryShow, 400);
  });
  // Remember both sides of the week's recovery and appearance loads. A player
  // can cross a line twice in one week, or during a run that ends where it began.
  const offState = bus.on('state:changed', state => {
    if (installation !== stateInstallation()) {
      installation = stateInstallation();
      due = false;
      clearPayments();
      before = snap();
      if (poll) clearInterval(poll);
      poll = undefined;
      pendingFatigue.clear();
      settledFatigue.clear();
    } else if (state.cardWeek) {
      for (const line of fatigueCrossingLines(fatigueState, state)) pendingFatigue.add(line);
    }
    fatigueState = state;
    if (due) soon();
  });
  const offBlocked = bus.on('week:blocked', () => pendingFatigue.clear());
  return {
    pending: () => due && !clubLoopOn(getState()) && getState().settings.weekSummary !== false,
    destroy: () => {
      clearPayments();
      offPaid();
      offWeek();
      offState();
      offBlocked();
      if (timer) clearTimeout(timer);
      if (poll) clearInterval(poll);
    },
  };
}
