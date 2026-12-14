import { inTrials, seasonWeekLabel } from '../core/season';
// src/ui/hud.ts — the dock's status block (money, week) and PLAY WEEK, and the
// club home's decisions chip. See ARCHITECTURE §4 (store), §5 (events), §7 (DOM
// persists across scenes), BAK-163 and docs/specs/ui-broadcast-quiet.md (the
// dock, 3a). No Phaser imports. The HUD lives independently of Phaser scenes;
// call destroy() to unsubscribe and remove it.

import { createResourceStrip, type ResourceStrip } from './resourceStrip';
import { clubLoopOn } from '../systems/clubLoop';
import { careerPath } from '../systems/careerPath';
import { bus } from '../core/events';
import { getState, stateInstallation, type GameState, type Objective } from '../core/state';
import type { AdvanceTarget } from '../core/advanceRules';
import { leagueIntervalInProgress, weekHeld } from '../core/time';
import { advanceInProgress, stopAdvance } from '../core/advance';
import { playerMatchPending, resumePlayerMatch } from '../systems/matchday';
import { leagueFinalsRound, leagueSeasonView, leagueChoiceRequired, nextSeasonFixture } from '../systems/leagueSeasonView';
import { clubMinorPremiership } from '../systems/minorPremiership';
import { completedRegularFixtures } from '../data/leagueCareer';
import { RISK_WORD, ladderStanding, worstObjective, type ObjectiveRisk } from '../systems/board';
import { BOARD, ECON, WEEKS_PER_SEASON } from '../config';
import { fmtMoney, fmtMoneyShort } from '../utils/money';
import { ordinal } from '../utils/ordinal';
import { el, button, mount, ensureStyles, dock, activeScreen, dialogOpen, onScreenChange } from './dom';
import { MATCH_ACTIVE_CLASS } from './screens/matchOverlay';
import { academyGoalPinned } from '../core/rogueliteProfile';
import { ACADEMY_GOAL } from '../data/roguelite';
import { academyProgress } from '../systems/academyClub';
import { eventOpportunities } from '../systems/eventOpportunities';
import { eventAvailable } from '../systems/events';
import { offerLastWeek, openMissionOffers } from '../systems/missionOffers';
import { MISSIONS } from '../data/missions';
import { challengeAdvanceProblem } from '../systems/individualChallengeCommit';
import { miniMissionHome, trackedMiniMissionView } from './miniMission';

/** Options for {@link createHud}. */
export interface HudOpts {
  onEvents?: () => void;
  /** Reopen the required initial/annual League choice. */
  onChooseLeague?: () => void;
  /** Called when the "Advance Week" button is clicked. Absent => button disabled. */
  onAdvanceWeek?: () => void;
  /** Browser timing and soak probes only. Ordinary play advances one week at a time. */
  onAdvanceUntil?: (target: AdvanceTarget) => unknown;
  /** Called from the next-match chip (#350 H1). Absent => the chip is a plain readout. */
  onNextMatch?: () => void;
  /** Called from the money tile (#351 H2). Absent => the tile is a plain readout. */
  onMoney?: () => void;
  /** Called from the board chip (#368). Absent => no chip. */
  onBoard?: () => void;
  /** The decisions chip's REVIEW (3a). Absent => no chip. */
  onDecisions?: () => void;
  /** The decisions waiting, soonest due first: the chip names the first. */
  decisions?: (s: GameState) => readonly { title: string; note: string }[];
  /** Weeks the balance lasts at this week's burn, null when the club is not losing money (#351 H2). */
  runwayWeeks?: (s: GameState) => number | null;
}

/** Entries in the "Advance Week" menu, in display order. */
export const ADVANCE_MENU: readonly { label: string; target: AdvanceTarget }[] = [
  { label: '×4 weeks', target: { kind: 'weeks', weeks: 4 } },
  { label: 'To finals', target: { kind: 'finals' } },
  { label: 'To season end', target: { kind: 'seasonEnd' } },
];

/** Handle to a mounted HUD. */
export interface Hud {
  el: HTMLElement;
  resources: ResourceStrip;
  finishPayout(): void;
  syncDeferredPayout(): void;
  destroy(): void;
}

// The money formatters live in utils/money.ts, where systems/ can reach them too
// (#615). Re-exported for the screens that take them from the dock.
export { fmtMoney, fmtMoneyShort };

// Likewise utils/ordinal.ts: the one ordinal, re-exported for the screens that take it from the dock.
export { ordinal };

/** The money tile below $0 (N12.5): its red class, and the tag beside the number. */
export const IN_DEBT_CLASS = 'nrl-money-negative';
export const IN_DEBT_TEXT = 'in debt';

/**
 * The money tile: the balance, and whether the club is in debt (below
 * ECON.BANKRUPTCY_WARN, the line the economy warns at and the advance stops on,
 * the tile takes IN_DEBT_CLASS and says "in debt" beside the number, N12.5). Pure —
 * extracted for unit testing without the DOM.
 */
export function moneyTile(balance: number): { text: string; inDebt: boolean } {
  return { text: fmtMoney(balance), inDebt: balance < ECON.BANKRUPTCY_WARN };
}

/** The money tile turns amber below this many weeks of runway, red below the next (#351 H2). */
export const RUNWAY_LOW_WEEKS = 20;
export const RUNWAY_SHORT_WEEKS = 8;
export const RUNWAY_CLASS = { low: 'nrl-money-low', short: 'nrl-money-short' } as const;

/** How worried the money tile looks: the weeks the balance lasts at this week's burn. */
export function runwayLevel(weeks: number | null): 'ok' | 'low' | 'short' {
  if (weeks === null) return 'ok';
  return weeks < RUNWAY_SHORT_WEEKS ? 'short' : weeks < RUNWAY_LOW_WEEKS ? 'low' : 'ok';
}

/** The money tile's spoken label and tooltip: the balance, the runway when it is short, the tap. */
export function moneyTileLabel(balance: number, weeks: number | null, tappable: boolean): string {
  const tile = moneyTile(balance);
  const parts = [`Money ${tile.text}${tile.inDebt ? `, ${IN_DEBT_TEXT}` : ''}`];
  if (!tile.inDebt && weeks !== null && runwayLevel(weeks) !== 'ok') {
    const n = Math.floor(weeks);
    parts.push(`Enough for ${n === 1 ? 'about 1 week' : `about ${n} weeks`} at this week's spending`);
  }
  if (tappable) parts.push('Tap for Finance');
  return parts.join('. ');
}

/** A club's place name, its name less the nickname: "Broken Hill Brollys" → "Broken Hill". */
export function placeName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? words.slice(0, -1).join(' ') : name;
}

/**
 * The hub's next-match chip (#350 H1), two short lines that fit beside Advance
 * Week at 667px: "v Darwin" over "Away · 5th", the ladder place once a round is
 * in. The full name is in the label. Null with no match left this season. Pure —
 * extracted for unit testing without the DOM.
 */
export function nextMatchChip(s: Pick<GameState, 'league' | 'week'> & Partial<Pick<GameState, 'clubId' | 'season' | 'competitions'>>): { opponent: string; detail: string; label: string } | null {
  const view = leagueSeasonView(s);
  const clubId = s.clubId ?? 'player';
  const f = nextSeasonFixture(s, clubId);
  if (!f) return null;
  const home = f.homeId === clubId;
  const opp = s.league.clubs.find((c) => c.id === (home ? f.awayId : f.homeId));
  if (!opp) return null;
  const ladder = view?.ladder ?? s.league.ladder;
  const i = ladder.findIndex((r) => r.clubId === clubId);
  const row = i < 0 ? undefined : ladder[i];
  const place = row && row.played > 0 ? ordinal(i + 1) : '';
  const dated = view?.fixtures.find(row => row.fixture.id === f.id);
  const venue = dated?.fixture.neutral ? 'Neutral' : home ? 'Home' : 'Away';
  const detail = `${venue}${place ? ` · ${place}` : ''}${dated ? ` · W${dated.slot}` : ''}`;
  const label = `Next match: ${opp.name}, ${venue.toLowerCase()}${place ? `. You are ${place} on the ladder` : ''}${dated ? `. Week ${dated.slot} · ${dated.stageLabel}` : ''}`;
  return { opponent: `v ${placeName(opp.name)}`, detail, label };
}

/** The board chip's short form (#368): "top 8", "rival", "cash", "build". */
const BOARD_SHORT: Readonly<Record<Objective['kind'], (target: number) => string>> = {
  finals: (target) => `top ${target}`, beatRival: () => 'rival', solvent: () => 'cash', build: () => 'build',
};

/**
 * The hub's board chip (#368): the single worst objective at risk or worse, in
 * two short lines ("Board: top 8" over "You're 11th"); `short` is the one-word
 * form ("top 8"). The objective in full is in the label. Null when every
 * objective is on track. `runwayWeeks` is the money readout's. Pure.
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

/** The board chip's class for each risk it shows (#368). */
export const BOARD_RISK_CLASS = { 'at-risk': 'nrl-hud-board-risk', 'off-track': 'nrl-hud-board-off' } as const;

/**
 * Play the week from the club: PLAY WEEK, and the weekly summary's button (#368).
 * A parked match resumes, a held week says so, otherwise `onAdvanceWeek` runs.
 */
export function advanceFromClub(onAdvanceWeek?: () => void, onChooseLeague?: () => void): void {
  const choice = clubAdvanceChoice(playerMatchPending(), weekHeld());
  if (choice === 'resume') {
    resumePlayerMatch();
    return;
  }
  if (choice === 'wait') {
    weekStillFinishing();
    return;
  }
  const state = getState();
  if (state.sacked) return;
  if (leagueChoiceRequired(state)) { onChooseLeague?.(); return; }
  onAdvanceWeek?.();
}

/** PLAY WEEK's sub-line: "v Darwin · away", empty with no match left this season. Pure. */
export function playWeekSub(s: Pick<GameState, 'league' | 'week'> & Partial<Pick<GameState, 'clubId' | 'season' | 'competitions'>>): string {
  if (leagueChoiceRequired(s)) return 'Choose a league before playing';
  const view = leagueSeasonView(s);
  const clubId = s.clubId ?? 'player';
  const f = nextSeasonFixture(s, clubId);
  if (!f) return view ? view.currentLabel : '';
  const home = f.homeId === clubId;
  const opp = s.league.clubs.find((c) => c.id === (home ? f.awayId : f.homeId));
  const dated = view?.fixtures.find(row => row.fixture.id === f.id);
  const venue = dated?.fixture.neutral ? 'neutral' : home ? 'home' : 'away';
  const date = dated && dated.slot !== s.week ? `${view!.currentLabel} · Week ${dated.slot}: ` : '';
  const final = dated && leagueFinalsRound(dated.instance, dated.fixture);
  return opp ? `${date}${final ? `${final.name} · ` : ''}v ${placeName(opp.name)} · ${venue}` : '';
}

/** The PLAY WEEK button's label: the week, a parked match to resume, or the run's progress. */
export const PLAY_WEEK_LABEL = 'Play week ▸';

export function clubFinalsStatus(state: GameState) {
  const view = leagueSeasonView(state);
  if (!view || view.choiceRequired) return;
  const regular = completedRegularFixtures(view.instance);
  if (!regular || regular.some(f => (f.slot ?? Infinity) >= state.week)) return;
  const minor = clubMinorPremiership(state);
  const title = minor ? 'Minor premiers' : 'Finals';
  if (!view.finalsSize) return minor ? { title, detail: 'First on the ladder' } : undefined;
  const position = view.ladder.findIndex(r => r.clubId === state.clubId) + 1;
  if (position > view.finalsSize) return { title, detail: `Finished ${ordinal(position)} · Missed finals` };
  const ties = view.fixtures.filter(f => f.instance.id === view.instance.id && f.stageKind === 'knockout'
    && (f.fixture.homeId === state.clubId || f.fixture.awayId === state.clubId));
  const loss = ties.find(f => (f.slot ?? Infinity) < state.week && f.status === 'completed' && f.winnerId && f.winnerId !== state.clubId);
  if (loss) return { title, detail: `Eliminated in the ${leagueFinalsRound(loss.instance, loss.fixture)?.name ?? loss.stageLabel}` };
  const next = ties.find(f => f.status === 'scheduled' && (f.slot ?? 0) >= state.week);
  const round = next && leagueFinalsRound(next.instance, next.fixture);
  return { title, detail: next && round ? `${round.name} · ${next.dateLabel}` : 'Qualified for finals' };
}

/** The decisions chip's count line: "2 DECISIONS". */
export function decisionsChipCount(n: number): string {
  return `${n} ${n === 1 ? 'decision' : 'decisions'}`.toUpperCase();
}

/** The Advance Week badge's spoken label (#350 H1). */
export function decisionsBadgeLabel(n: number): string {
  return n === 1 ? '1 decision waiting' : `${n} decisions waiting`;
}

const FLASH_MS = 450;

/** What the HUD says when a multi-week advance throws mid-run (N10.2). */
export const ADVANCE_FAILED_TEXT = 'The advance hit a problem and stopped.';

/** What a tap on Advance Week (or its menu) says while the week is still finishing. */
export const HELD_WEEK_TEXT = 'The other matches are still being played; the week ends when they are in.';

/** Advance Week's label while the player's own match is parked (Save & exit). */
export const RESUME_MATCH_LABEL = 'Resume match';

/** What Save & exit tells the player on the way back to the club. */
export const MATCH_SAVED_TEXT = 'Match saved. Tap Resume match to carry on.';

/** Save & exit when the record could not be written: stay in the match. */
export const MATCH_NOT_SAVED_TEXT = "Couldn't save the match. It is still going.";

/** Save & exit while Skip is waiting on the rest of the match. */
export const SKIPPING_EXIT_TEXT = 'Skipping to full time.';

/** What the ▾ menu says while that match is still on: it must not skip the week. */
export const MATCH_STILL_ON_TEXT = 'Your match is still on. Tap Resume match to carry on.';

/**
 * What a tap on Advance Week does. A parked live match resumes; a week held for
 * the rival round waits; otherwise the week advances.
 */
export function clubAdvanceChoice(matchPending: boolean, weekStillHeld: boolean): 'resume' | 'wait' | 'advance' {
  if (matchPending) return 'resume';
  if (weekStillHeld) return 'wait';
  return 'advance';
}

/** What a ▾ pick does. The menu never skips a match that is still on. */
export function clubMenuChoice(matchPending: boolean, weekStillHeld: boolean): 'match' | 'wait' | 'advance' {
  if (matchPending) return 'match';
  if (weekStillHeld) return 'wait';
  return 'advance';
}

/**
 * True when the week is held (coach calls #73; the rival round played off the
 * main thread, N9.2), after saying so: back at the club the HUD is live again
 * while the rivals finish, and a tap would otherwise do nothing, or report
 * weeks advanced that never were (#216).
 */
export function weekStillFinishing(): boolean {
  if (!weekHeld()) return false;
  bus.emit('ui:notify', { text: HELD_WEEK_TEXT, kind: 'info' });
  return true;
}

/**
 * The Advance button's label while a multi-week advance runs (N10.2): the
 * season's current week. Pure — extracted for unit testing without the DOM.
 */
export function advanceProgressLabel(week: number): string {
  return `Week ${week} of ${WEEKS_PER_SEASON}…`;
}

/**
 * Fill the dock's status block and PLAY WEEK, mount the decisions chip,
 * subscribe them to the bus and render the current getState() immediately.
 * Returns a handle whose destroy() removes the bus listeners and the DOM (no
 * leaks across scene/context switches).
 */
export function createHud(opts: HudOpts = {}): Hud {
  ensureStyles();
  const parts = dock();

  const resources = createResourceStrip(opts.onMoney);
  const moneyEl = resources.slots.cash;
  const weekEl = el('span', { class: 'nrl-dock-week', attrs: { 'data-hud': 'week' } });
  const statusBox = el('div', { class: 'nrl-dock-statusbox' }, weekEl);
  let runway: number | null = null;
  parts.status.replaceChildren(statusBox, el('span', { class: 'nrl-dock-divider', attrs: { 'aria-hidden': 'true' } }));

  // PLAY WEEK ▸ over who is next (#350 H1: "v Darwin · away").
  const advanceLabel = el('span', { class: 'nrl-dock-advance-label' });
  const advanceSub = el('span', { class: 'nrl-dock-advance-sub', attrs: { 'data-hud': 'next' } });
  const advanceBtn = button('', () => advanceFromClub(opts.onAdvanceWeek, opts.onChooseLeague), { class: 'nrl-dock-advance' });
  advanceBtn.setAttribute('data-hud', 'advance');
  advanceBtn.append(advanceLabel, advanceSub);
  if (!opts.onAdvanceWeek) advanceBtn.disabled = true;

  // #44: the ▾ split: multi-week advances in a menu over the dock's right end,
  // closed by a pick, Escape or an outside tap.
  const menuToggle = button('▾', () => setMenuOpen(menu.hidden), { class: 'nrl-hud-menu-toggle' });
  menuToggle.setAttribute('aria-label', 'More advance options');
  menuToggle.setAttribute('aria-haspopup', 'menu');
  menuToggle.setAttribute('aria-expanded', 'false');
  if (!opts.onAdvanceUntil) menuToggle.disabled = true;

  const menu = el('div', { class: 'nrl-hud-menu', attrs: { role: 'menu', hidden: '' } },
    ...ADVANCE_MENU.map(({ label, target }) => {
      const item = button(label, () => {
        setMenuOpen(false);
        const choice = clubMenuChoice(playerMatchPending(), weekHeld());
        if (choice === 'match') {
          bus.emit('ui:notify', { text: MATCH_STILL_ON_TEXT, kind: 'info' });
          return;
        }
        if (choice === 'wait') {
          weekStillFinishing();
          return;
        }
        const state = getState();
        if (state.sacked) return;
        if (leagueChoiceRequired(state)) { opts.onChooseLeague?.(); return; }
        runAdvance(target);
      }, { class: 'nrl-hud-menu-item' });
      item.setAttribute('role', 'menuitem');
      if (!opts.onAdvanceUntil) item.disabled = true;
      return item;
    }),
  );

  /** Start a multi-week advance; one that throws mid-run says so instead of failing silently. */
  function runAdvance(target: AdvanceTarget): void {
    void Promise.resolve()
      .then(() => opts.onAdvanceUntil?.(target))
      .catch((err: unknown) => {
        console.error(err);
        bus.emit('ui:notify', { text: ADVANCE_FAILED_TEXT, kind: 'danger' });
      });
  }

  function setMenuOpen(open: boolean): void {
    menu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      document.addEventListener('pointerdown', onOutsidePointer, true);
      document.addEventListener('keydown', onMenuKey, true);
    } else {
      document.removeEventListener('pointerdown', onOutsidePointer, true);
      document.removeEventListener('keydown', onMenuKey, true);
    }
  }
  function onOutsidePointer(e: Event): void {
    // The menu sits beside the button group in the dock, not inside it: a tap on an item must reach it.
    const t = e.target as Node;
    if (!actions.contains(t) && !menu.contains(t)) setMenuOpen(false);
  }
  function onMenuKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') setMenuOpen(false);
  }

  // N10.2: while a multi-week advance runs, Stop takes the ▾'s place; the run
  // finishes the week in hand and toasts "Stopped after n weeks".
  const stopBtn = button('Stop', () => {
    stopAdvance();
    stopBtn.disabled = true;
  }, { class: 'nrl-hud-stop' });
  stopBtn.hidden = true;

  const actions = el('div', { class: 'nrl-dock-play-group nrl-hud-actions' }, advanceBtn,
    ...(opts.onAdvanceUntil ? [menuToggle, stopBtn] : []));
  parts.play.replaceChildren(actions, ...(opts.onAdvanceUntil ? [menu] : []));
  const root = parts.dock;

  // 3a, SuperCOOKED 20: the decisions card, top-left of the grounds: the count in an orange disc,
  // "2 DECISIONS" over the first one waiting, REVIEW.
  const chipN = el('span', { class: 'nrl-decisions-chip-n', attrs: { 'aria-hidden': 'true' } });
  const chipCount = el('span', { class: 'nrl-decisions-chip-count' });
  const chipTop = el('span', { class: 'nrl-decisions-chip-top' });
  const chip = el('div', { class: 'nrl-decisions-chip nrl-decisions-card', attrs: { role: 'status', 'data-decisions-chip': '' } },
    chipN, el('span', { class: 'nrl-decisions-chip-text' }, chipCount, chipTop), button('Review', () => opts.onDecisions?.(), { class: 'nrl-decisions-review' }));
  chip.hidden = true;

  // #368: the board objective most at risk, in the decisions chip's style under it; a tap opens Staff & Board.
  const boardTitle = el('span', { class: 'nrl-decisions-chip-count' });
  const boardDetail = el('span', { class: 'nrl-decisions-chip-top' });
  const boardEl = el('button', { class: 'nrl-decisions-chip nrl-board-chip', attrs: { type: 'button', 'data-hud': 'board' }, onClick: () => opts.onBoard?.() },
    boardTitle, boardDetail);
  boardEl.hidden = true;
  const eventsDetail = el('span', {class:'nrl-home-events-detail'});
  const eventsNames = el('span', {class:'nrl-home-events-names'});
  const missionDeadlines = el('span', {class:'nrl-home-events-detail'});
  const events = button('', () => opts.onEvents?.(), {class:'nrl-home-events'});
  events.setAttribute('data-home-events', '');
  events.setAttribute('data-open-events', '');
  events.setAttribute('aria-haspopup', 'dialog');
  const miniHub = el('div', {class:'nrl-mini-hub'});
  events.append(el('span', {class:'nrl-home-events-title', text:'Events · View all'}),
    missionDeadlines, eventsNames, eventsDetail);
  const academy = el('div', { class: 'nrl-home-events', attrs: { 'data-academy-progress': '', role: 'status' } });
  const finalsCard = button('', () => opts.onNextMatch?.(), { class: 'nrl-home-events' });
  const chips = el('div', { class: 'nrl-hub-chips', attrs: {tabindex:'0', role:'region', 'aria-label':'Club updates'} }, finalsCard, chip, academy, events, boardEl);
  if (opts.onDecisions || opts.onBoard || opts.onEvents || opts.onNextMatch) mount(chips);

  let lastMoney: number | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  // The balance from before the flash now showing (#599). A week's ledger lines
  // land as a burst (costs, then income): the colour is the burst's net, not its last line's.
  let flashFrom: number | null = null;

  /** Colour the balance for a move from `from` to `to`; one that nets to nothing shows no flash. */
  function flashMoney(from: number, to: number): void {
    moneyEl.classList.remove('nrl-flash-up', 'nrl-flash-down');
    if (flashTimer) clearTimeout(flashTimer);
    flashFrom = null;
    if (to === from) return;
    flashFrom = from;
    moneyEl.classList.add(to > from ? 'nrl-flash-up' : 'nrl-flash-down');
    flashTimer = setTimeout(() => {
      moneyEl.classList.remove('nrl-flash-up', 'nrl-flash-down');
      flashFrom = null;
    }, FLASH_MS);
  }

  let installation = stateInstallation();
  let pendingPayout = false;
  function deferBalances(s: GameState): boolean {
    return clubLoopOn(s) && s.settings.weekSummary !== false && !s.sacked
      && (leagueIntervalInProgress() || advanceInProgress() || (pendingPayout && !activeScreen() && !dialogOpen()));
  }

  function renderMoney(balance: number, instant = false): void {
    if (deferBalances(getState()) && !instant) return;
    const tile = moneyTile(balance);
    resources.set('cash', balance, instant);
    moneyEl.classList.toggle(IN_DEBT_CLASS, tile.inDebt);
    const level = tile.inDebt ? 'ok' : runwayLevel(runway);
    moneyEl.classList.toggle(RUNWAY_CLASS.low, level === 'low');
    moneyEl.classList.toggle(RUNWAY_CLASS.short, level === 'short');
    const label = moneyTileLabel(balance, runway, !!opts.onMoney);
    moneyEl.setAttribute('aria-label', label);
    moneyEl.title = label;

    if (!instant && !resources.playing() && lastMoney !== null && balance !== lastMoney) flashMoney(flashFrom ?? lastMoney, balance);
    lastMoney = balance;
  }

  function render(s: GameState): void {
    runway = opts.runwayWeeks?.(s) ?? null;
    const installed = installation !== stateInstallation();
    installation = stateInstallation();
    if (installed || s.sacked || s.settings.weekSummary === false) pendingPayout = false;
    resources.setMode(!!s.cardWeek);
    renderMoney(s.money, installed || lastMoney === null);
    if (installed || !deferBalances(s)) resources.syncCurrencies(s, installed);
    // "/total" is a separate span so a narrow dock can drop it.
    const calendar = s.competitions?.leagueCareer ? s.competitions.calendar : undefined;
    // SuperCOOKED 20: the week as "WK 2/27", then the season.
    weekEl.replaceChildren(
      document.createTextNode(inTrials(s) ? `TRIAL ${s.preseason}` : `WK ${s.week}`),
      el('span', { class: 'nrl-dock-week-total', text: inTrials(s) ? '/2' : `/${calendar?.slots.length ?? WEEKS_PER_SEASON}` }),
      document.createTextNode(` · S${s.season}`),
    );
    weekEl.setAttribute('aria-label', seasonWeekLabel(s));
    renderAdvancing(s);
    renderChip(s);
  }

  /** The chips show on the bare grounds only: a sheet over them hides them (3a: one place to look). */
  function renderChip(s: GameState): void {
    const showEvents = opts.onEvents && !advanceInProgress() && !activeScreen();
    const showPath = opts.onNextMatch && !s.sacked && !advanceInProgress() && !activeScreen();
    const path = showPath ? careerPath(s) : undefined;
    const finals = showPath ? clubFinalsStatus(s) : undefined;
    finalsCard.hidden = !path && !finals;
    finalsCard.toggleAttribute('data-home-finals', !!finals);
    finalsCard.toggleAttribute('data-home-career-path', !!path);
    if (path || finals) finalsCard.replaceChildren(
      el('span', { class: 'nrl-home-events-title', text: 'Career path ›' }),
      ...(finals ? [el('span', { class: 'nrl-home-events-detail', text: `${finals.title} · ${finals.detail}` })] : []),
      ...(path ? [el('span', { class: 'nrl-home-career-next', text: path.next })] : []),
    );
    const opportunities = showEvents ? eventOpportunities(s) : [];
    const missions = showEvents ? openMissionOffers(s) : [];
    const mission = advanceInProgress() ? undefined : trackedMiniMissionView(s);
    const risk = mission?.irreversible ? 'Mission ends' : mission?.spendsSpare ? 'Uses last spare' : '';
    advanceSub.textContent = risk || playWeekSub(s);
    advanceSub.toggleAttribute('data-mini-risk',!!risk);
    advanceBtn.title = [nextMatchChip(s)?.label, risk && mission?.title, risk].filter(Boolean).join(' · ');
    const task = showEvents && mission && miniMissionHome(mission);
    // Finals and the Champions Series keep their live prompt. The ordinary
    // long-term goal can fold down to its shortcut on the shortest phones.
    const compactPath = !!task && path && !finals && !path.seriesInPlay && s.competitions?.leagueCareer?.phase === 'active';
    finalsCard.toggleAttribute('data-mini-compact-path',!!compactPath);
    if (compactPath && path) finalsCard.setAttribute('aria-label',`Career path · ${path.next}`);
    else finalsCard.removeAttribute('aria-label');
    events.hidden = !task && opportunities.length === 0 && missions.length === 0;
    if (task) {
      if (!miniHub.isConnected) chips.insertBefore(miniHub, events);
      miniHub.replaceChildren(task, events);
    } else if (miniHub.isConnected) {
      chips.insertBefore(events, miniHub);
      miniHub.remove();
    }
    missionDeadlines.hidden = missions.length === 0;
    missionDeadlines.replaceChildren(...missions.map(offer => el('span', {
      class: 'nrl-home-mission-deadline',
      text: `${MISSIONS[offer.missionId].name} · Take it by Week ${offerLastWeek(s, offer)}`,
    })));
    eventsNames.textContent = opportunities.map(event => event.id === 'showground' ? 'Big Mick' : event.name).join(' · ');
    const first = opportunities[0];
    eventsDetail.textContent = first ? `${first.name} · ${first.detail}` : '';
    const strikeCount = s.cardWeek?.strikes.count ?? 0;
    const strikes = strikeCount > 0 ? `${strikeCount} ${strikeCount === 1 ? 'strike' : 'strikes'}` : '';
    const board = opts.onBoard && !advanceInProgress() && !activeScreen() ? boardChip(s, runway)
      ?? (strikes ? { title: 'Board', detail: '', label: 'Board', risk: 'on-track' } : null) : null;
    boardEl.hidden = !board;
    if (board) {
      boardTitle.textContent = board.title.toUpperCase();
      boardDetail.textContent = [board.detail, strikes].filter(Boolean).join(' · ');
      boardEl.classList.toggle(BOARD_RISK_CLASS['at-risk'], board.risk === 'at-risk');
      boardEl.classList.toggle(BOARD_RISK_CLASS['off-track'], board.risk === 'off-track');
      const strikeLabel = strikes ? `. ${strikes}, patience ${s.boardPatience}/${BOARD.MAX_PATIENCE}` : '';
      const label = `${board.label}${strikeLabel}. Tap for Staff & Board`;
      boardEl.setAttribute('aria-label', label);
      boardEl.title = label;
    }
    const goal = !s.sacked && !advanceInProgress() && !activeScreen() && s.roguelite && academyGoalPinned() ? academyProgress(s) : null;
    academy.hidden = !goal;
    if (goal) {
      const details: HTMLElement[] = [];
      if (goal.status === 'tracking') {
        const finals = goal.finalsQualified === undefined ? `${ordinal(goal.position)} of ${goal.fieldSize} · Top ${goal.finalsCut} qualify`
          : goal.finalsQualified ? 'Qualified for finals' : 'Missed finals';
        const count = goal.juniors.filter(player => player.starts >= ACADEMY_GOAL.starts).length;
        details.push(el('span', { class: 'nrl-home-events-names', text: finals }),
          el('span', { class: 'nrl-home-events-detail', text: `${count}/${ACADEMY_GOAL.players} juniors at ${ACADEMY_GOAL.starts} starts` }));
        for (const junior of goal.juniors) details.push(el('span', { class: 'nrl-home-events-detail' },
          el('bdi', { text: junior.name }), ` · ${junior.starts}/${ACADEMY_GOAL.starts} starts`));
      } else {
        details.push(el('span', { class: 'nrl-home-events-detail', text: goal.status === 'outside-local'
          ? 'Play in Local League to work on this goal.' : 'Progress starts in your next Local season.' }));
      }
      academy.replaceChildren(el('span', { class: 'nrl-home-events-title', text: 'Academy Club goal' }), ...details);
    }
    const list = opts.decisions?.(s) ?? [];
    const on = !advanceInProgress() && list.length > 0 && !activeScreen();
    chip.hidden = !on;
    chips.hidden = !on && !board && events.hidden && academy.hidden && finalsCard.hidden;
    if (!on) return;
    chipN.textContent = String(list.length);
    chipCount.textContent = decisionsChipCount(list.length);
    const decision = list[0];
    if (task && decision?.note) {
      chipTop.replaceChildren(el('span', { text:decision.title }),
        el('span', { class:'nrl-mini-deadline', text:` · ${decision.note}` }));
    } else chipTop.textContent = decision ? `${decision.title}${decision.note ? ` · ${decision.note}` : ''}` : '';
  }

  /** Progress and Stop while a multi-week advance runs; the usual controls after it. */
  function renderAdvancing(s: GameState): void {
    const on = advanceInProgress();
    actions.toggleAttribute('data-advancing', on);
    root.toggleAttribute('data-advancing', on);
    if (on) setMenuOpen(false);
    const challenge = !weekHeld() && challengeAdvanceProblem(s);
    advanceLabel.textContent = (on ? (s.competitions?.leagueCareer ? `Week ${s.week} of ${s.competitions.calendar!.slots.length}…` : advanceProgressLabel(s.week)) : playerMatchPending() ? `${RESUME_MATCH_LABEL} ▸` : leagueChoiceRequired(s) && !weekHeld() ? 'Choose league ▸' : challenge ? 'Contest ▸' : PLAY_WEEK_LABEL).toUpperCase();
    advanceSub.hidden = on;
    // #350 H1: a decision waiting shows on the button that would take its default.
    advanceLabel.querySelector('.nrl-hud-alert')?.remove();
    const waiting = on ? 0 : s.eventDeck.pending.filter(event => eventAvailable(s, event)).length + Number(!!challenge);
    if (waiting > 0) {
      advanceLabel.append(el('span', {
        class: 'nrl-hud-alert', text: String(waiting), attrs: { 'aria-label': decisionsBadgeLabel(waiting), 'data-hud': 'decisions' },
      }));
    }
    advanceBtn.disabled = on || !!s.sacked || (leagueChoiceRequired(s) && !playerMatchPending() && !weekHeld() ? !opts.onChooseLeague : !opts.onAdvanceWeek);
    menuToggle.disabled = !!s.sacked || leagueChoiceRequired(s) || !opts.onAdvanceUntil;
    advanceBtn.classList.toggle('nrl-hud-progress', on);
    menuToggle.hidden = on;
    if (on && stopBtn.hidden) stopBtn.disabled = false;
    stopBtn.hidden = !on;
  }

  // Initial paint from the store.
  render(getState());

  // A fast-forwarded week publishes several changes before the browser can paint.
  // Draw the latest snapshot once per frame. The last notification is synchronous
  // so Stop and the normal controls swap back as soon as the run ends.
  let advanceFrame: number | null = null;
  const cancelAdvanceRender = (): void => {
    if (advanceFrame !== null) cancelAnimationFrame(advanceFrame);
    advanceFrame = null;
  };
  const offState = bus.on('state:changed', (s) => {
    if (advanceInProgress() && typeof requestAnimationFrame === 'function') {
      if (!root.hasAttribute('data-advancing')) renderAdvancing(s);
      advanceFrame ??= requestAnimationFrame(() => {
        advanceFrame = null;
        render(getState());
      });
      return;
    }
    cancelAdvanceRender();
    render(s);
  });
  // Booked money still updates the balance and flash between full renders.
  const offMoney = bus.on('money:changed', ({ balance }) => renderMoney(balance));
  // Save & exit shows the club again without a state change; full time clears the
  // record in the same turn as match:finished, so the label updates after that.
  const offParked = bus.on('match:parked', () => render(getState()));
  const offSettled = bus.on('league:fixtures-settled', ({before}) => {
    const {active,results} = before.miniMissions;
    if ((active || results.length) && !advanceInProgress()) renderChip(getState());
  });
  const offFinished = bus.on('match:finished', () => queueMicrotask(() => render(getState())));
  const offBlocked = bus.on('week:blocked', () => queueMicrotask(() => render(getState())));
  const offPaid = bus.on('clubLoop:paid', () => { pendingPayout = getState().settings.weekSummary !== false; });
  const offScreen = onScreenChange(() => {
    if (pendingPayout && activeScreen()) render(getState());
    else renderChip(getState());
  });

  // #599: a played week's flash starts at the tap and the match hides the dock
  // about 250ms later, so it is shown again when the dock is next on screen: Back
  // to Club, or Save & exit. Full time is too early (the dock is still hidden) and
  // nothing on the bus says the club is back; the body class does (as matchReport.ts).
  let matchFrom: number | null = null;
  let matchOn = false;
  const offStarted = bus.on('match:started', () => { matchFrom = flashFrom ?? lastMoney; });
  const matchWatch = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
    const on = document.body.classList.contains(MATCH_ACTIVE_CLASS);
    if (on === matchOn) return;
    matchOn = on;
    if (on || matchFrom === null || lastMoney === null) return;
    if (clubLoopOn(getState()) && getState().settings.weekSummary !== false) { matchFrom = null; return; }
    flashMoney(matchFrom, lastMoney);
    matchFrom = null;
  });
  matchWatch?.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  return {
    el: root,
    resources,
    finishPayout() {
      pendingPayout = false;
      lastMoney = getState().money;
      render(getState());
    },
    syncDeferredPayout() {
      if (!pendingPayout || leagueIntervalInProgress() || advanceInProgress()) return;
      pendingPayout = false;
      render(getState());
    },
    destroy() {
      cancelAdvanceRender();
      offState();
      offMoney();
      offParked();
      offSettled();
      offFinished();
      offBlocked();
      offPaid();
      resources.destroy();
      offScreen();
      offStarted();
      matchWatch?.disconnect();
      setMenuOpen(false);
      if (flashTimer) clearTimeout(flashTimer);
      parts.status.replaceChildren();
      parts.play.replaceChildren();
      chips.remove();
    },
  };
}
