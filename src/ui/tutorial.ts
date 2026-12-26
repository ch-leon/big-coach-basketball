// src/ui/tutorial.ts — onboarding / tutorial flow. See BAK-202 (WU-15),
// ARCHITECTURE §4 (settings.tutorialDone), §5 (event bus), §6 (DOM overlay).
// No Phaser imports. A declarative ordered step list drives a pixel-styled
// speech-bubble panel rendered into #ui-root, with a gold frame anchored to a
// real UI element by CSS selector. Nothing is dimmed: the dim made the build
// menu look disabled and hid the grass the placement step asks for (#337 U2).
//
// Ownership: only the orchestrator (main.ts) decides *when* to auto-start — it
// calls startTutorial() after newGame; startTutorial() with no force is a no-op
// when settings.tutorialDone is already true. Replay is startTutorial(true),
// wired later from the settings popup (see REPLAY note at the bottom).
//
// #370: the first session is three guided taps in place of the 11-step tour. Since #101 the
// match comes first: play it, build an Outdoor Court, sign a player. What he has already
// done by himself is not asked for. There is one mode, the
// League career (#819): these taps never offer a Classic career. What the old steps
// explained about Lineup, News, Finance and Contracts is a one-line hint the
// first time each screen opens (HINTS, settings.hintsSeen). DECISION (Leon).

import { afterGuidance } from './whatsNew';
import { coachLine } from './coachVoice';
import { coachAddress } from './coachName';
import { bus, type Events } from '../core/events';
import { getState, setState, type GameState } from '../core/state';
import { save } from '../core/save';
import { FACILITY_CATALOG } from '../data/facility';
import { el, button, mount, ensureStyles, onScreenChange, SCREEN_KEY_ATTR } from './dom';
import { TOAST_LIFT_VAR } from './toasts';

// ── Declarative step model ─────────────────────────────────────────────────

/** How a step advances: the bubble's Next button, or a named bus event. */
export type AdvanceOn = 'next-button' | keyof Events;

/** A single onboarding step. Pure data — no DOM, safe to unit-test. */
export interface TutorialStep {
  /** Stable identifier (also used as a DOM hook + test key). */
  id: string;
  /** Bubble body copy: one short sentence (#370; two at most before it, #337). */
  text: string;
  /** CSS selector into #ui-root to highlight, or null for a centered bubble. */
  anchor: string | null;
  /** Advance trigger: 'next-button' or a bus event name. */
  advanceOn: AdvanceOn;
  /** The nav screen the step opens when it starts, so it explains what is on screen (#337 U3). */
  opens?: string;
  /** Already where the step wants to be: don't open `opens` again over this (CLUB's tiles under the Build screen). */
  openedAt?: string;
  /** Also advance once this selector is on screen (the placement bar, which has no bus event). */
  until?: string;
  /** Which of the three guided taps it belongs to (#370): the bubble reads "1 of 3". */
  tap: number;
  /** An Undo of this step's action (#370): the run comes back to this step (see tapUndone). */
  revertOn?: keyof Events;
  /** Another event that also ends the step (the demo stopping the first advance, #362). */
  alsoOn?: keyof Events;
}

/**
 * The onboarding steps, in order (BAK-202 spec; tied to their screens by #337;
 * three taps since #370, the match first since #101). Tap 2 is two steps: CLUB's tiles open with Build framed
 * (#1377: Build is CLUB's first tile), then Build with the paddock's row framed, and
 * once its placement bar is up the next step frames the bar and the grass. Anchor
 * selectors reference elements that really exist in the shipped UI:
 *   - the dock's tabs carry `data-screen="<id>"` (see ui/nav.ts registerScreen),
 *     CLUB's tiles too, in `#nrl-nav-sheet`; CLUB's tab is `[data-nav-more]`
 *   - open screens carry `data-screen-key="<id>"` (see ui/dom.ts openScreen)
 *   - PLAY WEEK is the first button inside `.nrl-hud-actions` (ui/hud.ts)
 * An anchor may list fallbacks: the first on screen wins, so a screen reached
 * through Squad's segments is highlighted on the SQUAD tab until it is open. When
 * only a fallback is on screen the bubble offers Next, so a closed screen never strands the player.
 *
 * What became of the 11-step tour (#370): welcome and wrap dropped (the first tap
 * is the welcome; the end is a toast, see endTutorial); squad dropped (the Guide's
 * Squad page covers it); lineup, news, finance and contracts are HINTS.
 */
/** A tab of the dock. */
const tab = (id: string): string => `.nrl-nav .nrl-btn[data-screen="${id}"]`;
/** A screen reached through Squad's segments (Recruit): its segment, else the SQUAD tab. */
const inSquad = (id: string): string => `[data-seg="${id}"], ${tab('squad')}`;
/** A tile on CLUB's sheet, else the CLUB tab. */
const inClub = (id: string): string => `#nrl-nav-sheet:not([hidden]) .nrl-btn[data-screen="${id}"], .nrl-nav .nrl-btn[data-nav-more]`;

/** The paddock's name as the catalog has it, so a rename follows (#361 owns the names). */
const PADDOCK = FACILITY_CATALOG.trainingPaddock.name;
const PLACE_PADDOCK = '[data-screen-key="build"] [data-place-facility="trainingPaddock"]';
const paddockSelected = (): boolean => typeof document !== 'undefined' && !!document.querySelector(PLACE_PADDOCK);
const buildOpen = (): boolean => typeof document !== 'undefined' && !!document.querySelector('[data-screen-key="build"]');
const RECRUIT_LIST = '[data-screen-key="recruit"] .nrl-screen-body';
/** In Cards, a picked card puts its sign bar where the dock was: the ring moves to its Sign. */
const RECRUIT_SIGN_BAR = '[data-screen-key="recruit"] .nrl-recruit-signbar:not([hidden])';
/** What he is promised, asked over any of them before he signs (#96). */
const ROLE_PICKER = '[data-role-picker]';
const rolePickerOpen = (): boolean => typeof document !== 'undefined' && !!document.querySelector(ROLE_PICKER);
const FREE_AGENT_PAGE = '.nrl-player-modal.nrl-player-free';

export const STEPS: readonly TutorialStep[] = [
  {
    id: 'advance',
    get text() { return `${coachAddress(getState())}, tap Play Week for your first match.`; },
    anchor: '.nrl-hud-actions .nrl-btn',
    advanceOn: 'week:advanced',
    tap: 1,
    alsoOn: 'commercial:demoEnded',
  },
  {
    id: 'build',
    get text() {
      if (paddockSelected()) return `Tap Place it to take the ${PADDOCK} onto the grounds.`;
      return buildOpen()
        ? `Tap ${PADDOCK} to build one.`
        : `Now give them somewhere to train: tap Build for an ${PADDOCK}.`;
    },
    get anchor() {
      const start = `[data-screen-key="build"] [data-facility="trainingPaddock"], ${inClub('build')}`;
      return paddockSelected() ? `${PLACE_PADDOCK}, ${start}` : start;
    },
    advanceOn: 'facility:placed',
    opens: 'office',
    openedAt: '[data-screen-key="build"]',
    until: '.nrl-placebar:not([hidden])',
    tap: 2,
    revertOn: 'facility:removed',
  },
  {
    id: 'place',
    text: 'Pick a green spot, then Build here.',
    anchor: `.nrl-placebar:not([hidden]), ${inClub('build')}`,
    advanceOn: 'facility:placed',
    tap: 2,
  },
  {
    id: 'recruit',
    // Who to sign is the coach's choice, so the ring takes the whole list, not one row; a
    // picked card's sign bar takes it next; a free agent's page opened over them is rung
    // whole in its place (Sign is on its Deal tab). The promise asked before he signs is rung over them all.
    // A squad man's page has no Sign (Renew, Sell, Release), so it gets no ring.
    get text() {
      return rolePickerOpen() ? 'Pick how much he plays, then tap Sign him.' : 'Sign a player you can afford, and leave enough for the bills.';
    },
    anchor: `${ROLE_PICKER}, ${RECRUIT_SIGN_BAR}, ${RECRUIT_LIST}, ${FREE_AGENT_PAGE}, ${inSquad('recruit')}`,
    advanceOn: 'player:signed',
    opens: 'recruit',
    tap: 3,
  },
] as const;

/** How many guided taps there are (the "of 3"). */
export const TAP_COUNT = Math.max(...STEPS.map((s) => s.tap));

/**
 * The one-line hints shown the first time each screen opens (#370), by the
 * screen's nav key. They carry what the old tour's steps for these screens said.
 */
export const HINTS: Readonly<Record<string, string>> = {
  lineup: 'Pick your five on the Court and open Roles to appoint your captain.',
  news: 'Your inbox: decisions on top (one due this week turns Play Week red), then results and warnings.',
  finance: "See where every dollar comes and goes here, and find the board's season goals in Staff & Board.",
  contracts: 'Keep an eye on expiry dates so you can re-sign a bloke before he walks or sell him for a fee.',
};

/** The end of a completed run (#370): what the old wrap step said, as a club toast. */
export const TUTORIAL_END_TEXT = "Play, build, sign: that's the job. The Guide under ⚙ has the rest when you want it.";

// ── Pure logic (unit-tested; no DOM) ───────────────────────────────────────

/**
 * Whether an auto-start (startTutorial() without force) should proceed for the
 * given settings. It should only run for a fresh game that hasn't completed the
 * tutorial. Extracted so tutorialDone gating is testable without the DOM.
 */
export function shouldAutoStart(settings: { tutorialDone: boolean }): boolean {
  return settings.tutorialDone === false;
}

/**
 * Whether a step advances on a bus event (vs. the Next button). When true, the
 * `advanceOn` value is a valid `keyof Events` and a per-step listener is bound.
 */
export function isEventStep(
  step: TutorialStep,
): step is TutorialStep & { advanceOn: keyof Events } {
  return step.advanceOn !== 'next-button';
}

/** Sentences in a step's copy (#337: two at most). */
export function sentenceCount(text: string): number {
  return text.split(/[.!?](?:\s|$)/).filter((t) => t.trim().length > 0).length;
}

/** Milliseconds between looks for a step's anchor while it is not on screen. */
export const ANCHOR_RETRY_MS = 500;

type Settings = GameState['settings'];

/** A Outdoor Court already stands. */
function hasPaddock(s: Pick<GameState, 'facilities'>): boolean {
  return s.facilities.some((f) => f.defId === 'trainingPaddock');
}

/** Whether the coach has done what `step` asks without being told: a match played, a paddock up, a man signed. */
export function stepDone(step: TutorialStep, s: Pick<GameState, 'facilities' | 'week' | 'season' | 'squad'>): boolean {
  if (step.id === 'advance') return s.season > 1 || s.week > 1;
  if (step.id === 'recruit') return s.season > 1 || s.squad.some((p) => p.clubHistory?.spells.some((spell) => spell.arrival === 'signing' || spell.arrival === 'transfer'));
  return hasPaddock(s);
}

/** The first step from `index` still to do; STEPS.length when he has done the lot. */
export function nextToDo(index: number, s: Parameters<typeof stepDone>[1]): number {
  let i = index;
  while (i < STEPS.length && stepDone(STEPS[i]!, s)) i++;
  return i;
}

/**
 * Whether the Undo that fired `step.revertOn` took the step's work back, so the
 * run returns to it (#370): an undone build only when no paddock stands now (an
 * undone Weights Room leaves the tap done). Signing is the last tap, so the run has ended by its Undo.
 */
export function tapUndone(step: TutorialStep, s: Pick<GameState, 'facilities'>): boolean {
  if (step.id === 'build') return !hasPaddock(s);
  return step.revertOn !== undefined;
}

/**
 * Whether first-visit hints are on for this save (#370). `hintsSeen` absent is a
 * save from before the three taps (or one that never ran them): no hints, so an
 * existing save sees nothing new. `[]` is armed, none seen yet.
 */
export function hintsArmed(settings: Pick<Settings, 'hintsSeen'>): boolean {
  return Array.isArray(settings.hintsSeen);
}

/** The hint to show on screen `key` now, or null (not a hint screen, not armed, or already seen). */
export function hintFor(settings: Pick<Settings, 'hintsSeen'>, key: string | null): string | null {
  if (key === null || !Object.prototype.hasOwnProperty.call(HINTS, key)) return null;
  if (!hintsArmed(settings) || settings.hintsSeen!.includes(key)) return null;
  return HINTS[key]!;
}

/** `settings` with screen `key`'s hint marked seen (it shows once). */
export function markHintSeen(settings: Settings, key: string): Settings {
  const seen = settings.hintsSeen ?? [];
  return seen.includes(key) ? settings : { ...settings, hintsSeen: [...seen, key] };
}

// ── Runtime state (module singleton) ───────────────────────────────────────

interface ActiveTutorial {
  index: number;
  /** Root overlay node (holds bubble + optional cutout). */
  overlay: HTMLElement;
  /** Unsubscribe for the current step's bus listeners (its advance, its alsoOn, earlier steps' revertOn). */
  offEvent: (() => void) | null;
  /** The anchor poll (an interval), while the step's anchor is not on screen. */
  retryTimer: ReturnType<typeof setTimeout> | null;
  /** Unsubscribe for the match hold (see holdForMatch). */
  offMatch: () => void;
  /** A replay from Settings or the Guide: every tap also offers Next, as a step may not be doable in this save (#370). */
  replay: boolean;
  /** Stops watching the toast lane for an Undo toast to keep clear of (#412). */
  offToast: (() => void) | null;
  /** Stops waiting for the anchor's sheet to finish its entrance (#611). */
  offSheet: (() => void) | null;
  /** Stops moving the ring with a scroll or a resize. */
  offScroll: (() => void) | null;
}

let active: ActiveTutorial | null = null;
let openScreenById: ((id: string) => void) | null = null;
const afterTutorial: (() => void)[] = [];

/** How a step opens its screen (main.ts passes the nav's opener). */
export function setTutorialScreens(open: (id: string) => void): void {
  openScreenById = open;
}

/** Run `fn` now, or once the tutorial ends (the iOS install hint, #337 U4). */
export function whenTutorialDone(fn: () => void): void {
  if (active) afterTutorial.push(fn);
  else fn();
}

/** Body class the match overlay sets from kick-off until Back to Club (ui/screens/matchOverlay.ts). */
const MATCH_BODY_CLASS = 'nrl-match-active';

/** True while a tutorial run is on-screen. Used to guard double-starts. */
export function isTutorialActive(): boolean {
  return active !== null;
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Start (or replay) the tutorial.
 *  - `force === false` (default): a no-op if the tutorial has already been
 *    completed (settings.tutorialDone) — the orchestrator calls this after a
 *    new game so a returning player isn't re-onboarded.
 *  - `force === true`: always runs from step 0 (settings replay), WITHOUT
 *    clearing tutorialDone until the run completes.
 * Guards against double-starts via isTutorialActive().
 */
export function startTutorial(force = false): void {
  if (isTutorialActive()) return;
  const s = getState();
  if (!force && !shouldAutoStart(s.settings)) return afterGuidance();
  // #370: arm the first-visit hints (a replay brings them back). Before the DOM
  // guard so the node tests see it.
  // Starting by itself it keeps what he has seen, since that may be a run picked up again. A replay
  // brings them back, but for the expansion intro, which was marked as the card opened.
  const all = s.settings.hintsSeen ?? [];
  const seen = force ? all.filter((key) => key === 'expansion-intro') : all;
  setState({ settings: { ...s.settings, hintsSeen: seen } });
  // DOM-less environments (node unit tests): nothing to render.
  if (typeof document === 'undefined') return;

  ensureStyles();
  ensureTutorialStyles();
  const overlay = el('div', {
    class: 'nrl-tutorial',
    attrs: { 'data-tutorial': 'overlay' },
  });
  mount(overlay);
  const index = force ? 0 : nextToDo(0, getState());
  active = { index, overlay, offEvent: null, retryTimer: null, offMatch: holdForMatch(overlay), replay: force, offToast: null, offSheet: null, offScroll: null };
  if (index >= STEPS.length) endTutorial();
  else renderStep();
}

/**
 * #337 U1: the tutorial stands aside for a match. It hides the moment the match
 * starts, before the match scene draws, and comes back once the club is on
 * screen again (the overlay's body class gone). CSS backs this up: nothing of
 * the tutorial shows under that class. Returns the teardown.
 */
function holdForMatch(overlay: HTMLElement): () => void {
  let seen = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const release = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
    overlay.hidden = false;
    if (active?.overlay !== overlay) return;
    clearStepBindings(active);
    renderStep();
  };
  const hold = (onScreen: boolean): void => {
    overlay.hidden = true;
    seen = onScreen;
    if (timer !== null) clearInterval(timer);
    timer = setInterval(() => {
      const on = document.body.classList.contains(MATCH_BODY_CLASS);
      if (on) seen = true;
      else if (seen) release();
    }, ANCHOR_RETRY_MS);
  };
  const off = bus.on('match:started', () => hold(false));
  // Started over one: his first match, picked up after he closed the game.
  if (document.body.classList?.contains(MATCH_BODY_CLASS)) hold(true);
  return () => {
    off();
    if (timer !== null) clearInterval(timer);
  };
}

/**
 * End the tutorial: mark it done, tear down DOM and any live bus listener /
 * timer. Idempotent — safe to call when no tutorial is active. `completed`: the
 * run reached its end (not Skip), so the closing line shows as a club toast (#370).
 */
export function endTutorial(completed = false): void {
  if (!active) return;
  clearStepBindings(active);
  active.offMatch();
  active.overlay.remove();
  active = null;
  for (const fn of afterTutorial.splice(0)) fn();
  afterGuidance();
  // Persist completion (replace the settings object wholesale — setState
  // shallow-merges top-level keys only, see state.ts).
  const s = getState();
  if (!s.settings.tutorialDone) {
    setState({ settings: { ...s.settings, tutorialDone: true } });
    // Saved now: the week's autosave ran before the last tap ended the run, so an app
    // killed before the next save brought the tutorial back.
    save(getState());
  }
  if (completed) bus.emit('ui:notify', { text: TUTORIAL_END_TEXT, kind: 'info', from: 'coach' });
}

// ── Step lifecycle (DOM) ───────────────────────────────────────────────────

/** Remove the current step's bus listener and any pending retry timer. */
function clearStepBindings(a: ActiveTutorial): void {
  if (a.offEvent) {
    a.offEvent();
    a.offEvent = null;
  }
  if (a.retryTimer !== null) {
    clearInterval(a.retryTimer as ReturnType<typeof setInterval>);
    a.retryTimer = null;
  }
  if (a.offToast) {
    a.offToast();
    a.offToast = null;
  }
  if (a.offSheet) {
    a.offSheet();
    a.offSheet = null;
  }
  if (a.offScroll) {
    a.offScroll();
    a.offScroll = null;
  }
}

/** Advance to the next step, or end the tutorial after the last one. */
function advance(fired: keyof Events | null = null): void {
  if (!active) return;
  clearStepBindings(active);
  const next = nextStepIndex(active.index, fired);
  // What he did ahead of being asked is not asked for. A replay shows every tap.
  const index = active.replay || STEPS[next]?.tap === STEPS[active.index]!.tap ? next : nextToDo(next, getState());
  if (index >= STEPS.length) {
    endTutorial(true);
    return;
  }
  active.index = index;
  renderStep();
}

/**
 * The step after `index`, once `fired` (null: Next, or the `until` poll) has ended
 * it. An event that also ends the next step of the same tap skips that step too:
 * the paddock placed before the build step's poll saw the placement bar finishes
 * all of tap 1 (#370). STEPS.length when the run is over.
 */
export function nextStepIndex(index: number, fired: keyof Events | null): number {
  let i = index + 1;
  while (fired !== null && i < STEPS.length && STEPS[i]!.tap === STEPS[index]!.tap && STEPS[i]!.advanceOn === fired) i++;
  return i;
}

/**
 * The current step's bus listeners: its advance event, its `alsoOn` (which ends
 * the run: the demo stopped the first advance, so the paywall owns the screen),
 * and every earlier step's `revertOn`, so an Undo of an earlier tap's action
 * brings the run back to that tap (#370). Returns their teardown.
 */
function bindStep(a: ActiveTutorial, step: TutorialStep): () => void {
  const offs: (() => void)[] = [];
  if (isEventStep(step)) offs.push(bus.on(step.advanceOn, () => advance(step.advanceOn as keyof Events)));
  if (step.alsoOn) offs.push(bus.on(step.alsoOn, () => endTutorial()));
  for (let i = 0; i < a.index; i++) {
    const earlier = STEPS[i]!;
    if (!earlier.revertOn) continue;
    offs.push(bus.on(earlier.revertOn, () => {
      if (active !== a || !tapUndone(earlier, getState())) return;
      clearStepBindings(a);
      a.index = i;
      renderStep();
    }));
  }
  return () => {
    for (const off of offs) off();
  };
}

/**
 * Render the current step: build the bubble, bind its advance trigger, and set
 * up the cutout highlight (with a 500ms retry → centered fallback + forced Next
 * so the user is never stuck on a missing anchor).
 */
function renderStep(): void {
  if (!active) return;
  const a = active;
  const step = STEPS[a.index]!;

  // Fresh overlay contents each step.
  a.overlay.replaceChildren();
  // Held for a match: the step draws when the club is back (holdForMatch).
  if (a.overlay.hidden) {
    a.offEvent = bindStep(a, step);
    return;
  }
  if (step.opens && !document.querySelector(`[data-screen-key="${step.opens}"]`) && !(step.openedAt && document.querySelector(step.openedAt))) {
    openScreenById?.(step.opens);
  }

  // Bind the advance trigger. Event steps get exactly one listener (the current
  // step's only) so acting "out of order" earlier does nothing.
  a.offEvent = bindStep(a, step);

  if (!step.anchor) {
    renderBubble(a, step, { centered: true, forceNext: false });
    return;
  }

  // Draw against the anchor on screen now, then keep looking every
  // ANCHOR_RETRY_MS: it may not be up yet (centered with a Next escape hatch), a
  // better one may appear (More's sheet opened, #344), or the step's `until` may
  // show. The poll stops with the step.
  const show = (found: { el: HTMLElement; fallback: boolean } | null): void => {
    a.overlay.replaceChildren();
    a.offSheet?.();
    a.offSheet = null;
    if (found) {
      scrollAnchorIntoView(found.el);
      renderCutout(a, found.el);
      dockClear(renderBubble(a, step, { centered: false, forceNext: found.fallback }), found.el);
      // #611: a sheet the step just opened is still rising, so that box is 12px low: measure again as it lands, not at the next poll.
      a.offSheet = onSheetIn(found.el, () => {
        if (active === a && STEPS[a.index] === step && !a.overlay.hidden) follow();
      });
    } else {
      renderBubble(a, step, { centered: true, forceNext: true });
    }
  };
  let found = findAnchor(step.anchor);
  let shown = found?.el ?? null;
  show(found);
  const follow = (): void => {
    found = findAnchor(step.anchor!);
    const now = found?.el ?? null;
    if (now !== shown) {
      shown = now;
      show(found);
    } else if (now) {
      // Same anchor: follow it if the layout moved it, without scrolling it back.
      renderCutout(a, now);
      dockClear(a.overlay.querySelector('.nrl-tutorial-bubble')!, now);
    }
  };
  // The ring moves with a scroll (the recruit list, the build grid) on the frame it scrolls, not on the next poll.
  a.offScroll = onScrollOrResize(() => {
    if (active === a && STEPS[a.index] === step && !a.overlay.hidden && shown) renderCutout(a, shown);
  });
  // #412: an Undo toast coming or going re-docks the bubble at once, not on the next poll.
  a.offToast = watchToasts(() => {
    if (active === a && STEPS[a.index] === step && !a.overlay.hidden) follow();
  });
  a.retryTimer = setInterval(() => {
    if (active !== a || STEPS[a.index] !== step || a.overlay.hidden) return;
    if (step.until && findAnchor(step.until)) {
      advance();
      return;
    }
    follow();
  }, ANCHOR_RETRY_MS);
}

/**
 * Look up an anchor within the UI overlay (falls back to whole document). A
 * comma-separated anchor is a list of choices, best first. An element that is
 * in the DOM but not on screen (the nav is display:none during a match, a
 * closed sheet) does not count: a cutout drawn around a zero-size box lands in
 * the corner, so the step keeps polling until the box is real.
 */
function findAnchor(selector: string): { el: HTMLElement; fallback: boolean } | null {
  const root: ParentNode = document.getElementById('ui-root') ?? document;
  const choices = selector.split(',');
  let firstCovered: HTMLElement | null = null;
  for (const [i, choice] of choices.entries()) {
    let found: HTMLElement | null;
    try {
      found =
        (root.querySelector(choice) as HTMLElement | null) ??
        (document.querySelector(choice) as HTMLElement | null);
    } catch {
      continue; // a selector this browser can't parse (:has before Safari 15.4)
    }
    if (!found) continue;
    const r = found.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // Under another screen (a player's page over the list): the next choice, if one is on top.
    if (covered(found)) {
      firstCovered ??= found;
      continue;
    }
    // On a nav tab when the step is about something on a screen: the screen was closed.
    return { el: found, fallback: i > 0 && !choices[0]!.trim().startsWith('.nrl-nav') && found.closest('.nrl-nav') !== null };
  }
  // Every choice covered: keep the first, unringed (renderCutout), rather than strand the bubble.
  return firstCovered ? { el: firstCovered, fallback: false } : null;
}

/**
 * Whether something else is on top of `node` where it is in sight: another screen or
 * sheet opened over it. The tutorial's own bubble and the toast lane don't count. A
 * node scrolled out of sight is not covered (its ring just waits for it).
 */
function covered(node: HTMLElement): boolean {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return false;
  const seen = visiblePart(node.getBoundingClientRect(), clipBoxes(node));
  if (!seen) return false;
  for (const hit of document.elementsFromPoint((seen.left + seen.right) / 2, (seen.top + seen.bottom) / 2)) {
    if (hit.closest('.nrl-tutorial, .nrl-toast-lane')) continue;
    return hit !== node && !node.contains(hit);
  }
  return false;
}

/** The sheets that rise as they open (nrl-sheet-up in ui/dom.ts): a screen, and Office's tiles. */
const RISING_SHEET = '.nrl-screen-region, .nrl-nav-sheet';

/**
 * Call `fn` once, when the sheet `anchorEl` sits in ends its entrance (#611). A
 * sheet that came in without one (swapped for the sheet before it) never calls:
 * nothing moved, so the box measured as it opened was right. Returns the teardown.
 */
export function onSheetIn(anchorEl: Pick<HTMLElement, 'closest'>, fn: () => void): () => void {
  const sheet = anchorEl.closest<HTMLElement>(RISING_SHEET);
  if (!sheet) return () => {};
  const landed = (e: Event): void => {
    if (e.target !== sheet) return; // something inside the sheet finished its own animation
    off();
    fn();
  };
  const off = (): void => {
    sheet.removeEventListener('animationend', landed);
    sheet.removeEventListener('animationcancel', landed);
  };
  sheet.addEventListener('animationend', landed);
  sheet.addEventListener('animationcancel', landed);
  return off;
}

/** Centre the anchor in view before highlighting (mobile-friendly). */
function scrollAnchorIntoView(anchorEl: HTMLElement): void {
  // A whole list taller than half the screen whose top is in sight (Recruit's cards) is rung
  // where it shows: centring it would scroll the header above it, and its Squad tab, away.
  const r = anchorEl.getBoundingClientRect();
  const h = window.innerHeight;
  if (r.height > h / 2 && r.top >= 0 && r.top < h) return;
  try {
    anchorEl.scrollIntoView({ block: 'center', inline: 'center' });
  } catch {
    // scrollIntoView options unsupported in some environments — ignore.
    anchorEl.scrollIntoView();
  }
}

/** Room between the anchor and its ring: inside the 6px gap between build cards and list rows, so the ring never crosses the next one. */
export const RING_PAD = 3;

/**
 * The part of `box` its clipping boxes (its scrolling ancestors and the screen)
 * leave in sight, or null when it is scrolled out of view. Pure.
 */
export function visiblePart(box: Box, clips: readonly Box[]): Box | null {
  let { left, top, right, bottom } = box;
  for (const c of clips) {
    left = Math.max(left, c.left);
    top = Math.max(top, c.top);
    right = Math.min(right, c.right);
    bottom = Math.min(bottom, c.bottom);
  }
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

/** The boxes that clip `node`: each ancestor that does not let it overflow, then the screen. */
function clipBoxes(node: HTMLElement): Box[] {
  const out: Box[] = [];
  if (typeof getComputedStyle === 'function') {
    // A fixed box (Recruit's sign bar) escapes its ancestors' overflow until one holds it.
    let escapes = getComputedStyle(node).position === 'fixed';
    for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (escapes && s.transform === 'none' && s.filter === 'none' && !/paint|layout|strict|content/.test(s.contain ?? '')) continue;
      escapes = false;
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') out.push(p.getBoundingClientRect());
    }
  }
  if (typeof window !== 'undefined') out.push({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
  return out;
}

/** Call `fn` once a frame while anything scrolls or the screen resizes; returns the teardown. */
function onScrollOrResize(fn: () => void): () => void {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => {};
  let queued = false;
  const frame = (cb: () => void): void => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(cb);
    else setTimeout(cb, 16);
  };
  const tick = (): void => {
    if (queued) return;
    queued = true;
    frame(() => { queued = false; fn(); });
  };
  // Capture: a scroll inside a sheet does not bubble to the document.
  document.addEventListener('scroll', tick, { capture: true, passive: true });
  window.addEventListener?.('resize', tick);
  return () => {
    document.removeEventListener('scroll', tick, { capture: true });
    window.removeEventListener?.('resize', tick);
  };
}

/**
 * Ring the part of the anchor that is in sight (pointer-events:none, so it stays
 * tappable). Scrolled out of view or under another screen, the ring goes and the
 * whole screen dims until it is back: the ring only ever marks something that can be
 * tapped now, never whatever took its place.
 */
function renderCutout(a: ActiveTutorial, anchorEl: HTMLElement): void {
  const seen = covered(anchorEl) ? null : visiblePart(anchorEl.getBoundingClientRect(), clipBoxes(anchorEl));
  const old = a.overlay.querySelector<HTMLElement>('.nrl-tutorial-cutout');
  if (!seen) {
    old?.remove();
    return;
  }
  const box = {
    top: `${seen.top - RING_PAD}px`,
    left: `${seen.left - RING_PAD}px`,
    width: `${seen.right - seen.left + RING_PAD * 2}px`,
    height: `${seen.bottom - seen.top + RING_PAD * 2}px`,
  };
  if (old && old.style.top === box.top && old.style.left === box.left && old.style.width === box.width && old.style.height === box.height) return;
  // A moved ring is a new ring: iOS WebKit kept painting the old one where it was first
  // measured (12px low, mid-rise of its sheet) after its top had changed, until a scroll.
  const cutout = el('div', { class: 'nrl-tutorial-cutout' });
  Object.assign(cutout.style, box);
  // First in the overlay, so the bubble paints over its dim.
  if (old) old.replaceWith(cutout);
  else a.overlay.insertBefore(cutout, a.overlay.firstChild);
}

/** Bubble docks, tried in order until one leaves the anchor uncovered (More's sheet fills the bottom-left dock, #344). */
const DOCKS = ['', ' nrl-tutorial-top', ' nrl-tutorial-top nrl-tutorial-right', ' nrl-tutorial-right'];

/** A box on screen, as getBoundingClientRect gives it. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** How much of `a` and `b` overlap, in px². Pure. */
export function overlapArea(a: Box, b: Box): number {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

/**
 * Which dock the bubble takes (#337 U2, #412), by index into `docks` (the
 * bubble's box at each DOCKS entry): the first clear of the anchor and of the
 * Undo toast on show (`toast`, null when none); else, of the docks clear of the
 * toast, the one that covers least of the anchor. When every dock covers the
 * toast, -1: the toast wins while its Undo counts down and the bubble stands
 * aside until it goes. Pure.
 */
export function pickDock(docks: readonly Box[], anchor: Box, toast: Box | null): number {
  let best = -1;
  let least = Infinity;
  for (const [i, b] of docks.entries()) {
    if (toast && overlapArea(b, toast) > 0) continue;
    const area = overlapArea(b, anchor);
    if (area === 0) return i;
    if (area < least) { best = i; least = area; }
  }
  return best;
}

/** Room kept round the Undo toast, so its 44px Undo and ✕ are whole (#412). */
const TOAST_PAD = 4;

/** The action toast on show (the 5-second Undo, #370) with TOAST_PAD round it, or null. */
function undoToastBox(): Box | null {
  const t = document.querySelector('.nrl-toast-lane:not([hidden]) .nrl-toast-action');
  const r = t?.getBoundingClientRect();
  if (!r || r.width === 0 || r.height === 0) return null;
  return { left: r.left - TOAST_PAD, top: r.top - TOAST_PAD, right: r.right + TOAST_PAD, bottom: r.bottom + TOAST_PAD };
}

/** Call `fn` when the toast lane changes (a toast comes, goes or moves); returns the teardown. */
function watchToasts(fn: () => void): () => void {
  const lane = document.querySelector('.nrl-toast-lane');
  if (!lane || typeof MutationObserver === 'undefined') return () => {};
  const obs = new MutationObserver(fn);
  obs.observe(lane, { childList: true, attributes: true, attributeFilter: ['hidden', 'style', 'data-lane'] });
  // A toast over a bottom bar (Recruit's Sign) lifts the whole screen: the ring goes up with it.
  const root = document.documentElement;
  const lift = (): string => root.style.getPropertyValue(TOAST_LIFT_VAR);
  let was = lift();
  const lifted = new MutationObserver(() => {
    const now = lift();
    if (now === was) return;
    was = now;
    fn();
  });
  lifted.observe(root, { attributes: true, attributeFilter: ['style'] });
  return () => { obs.disconnect(); lifted.disconnect(); };
}

/**
 * Dock the bubble clear of the anchor and its frame (#337 U2), and of an Undo
 * toast (#412): see pickDock. When every dock overlaps the anchor (a big row on
 * a short screen), take the one that covers least; when every dock covers the
 * toast, the bubble stands aside (data-aside) until the toast goes.
 */
function dockClear(bubble: HTMLElement, anchorEl: HTMLElement): void {
  const pad = 6;
  // The ring spans the Recruit list. Keep its bubble clear of the Squad / Recruit tabs
  // so the bottom dock is available again when the Undo toast expires.
  const tabs = anchorEl.matches(RECRUIT_LIST) ? anchorEl.closest('.nrl-recruit')?.querySelector('.nrl-sq-tabs') : null;
  const a = (tabs ?? anchorEl).getBoundingClientRect();
  const anchor = { left: a.left - pad, right: a.right + pad, top: a.top - pad, bottom: a.bottom + pad };
  const base = bubble.classList.contains('nrl-tutorial-bar') ? 'nrl-tutorial-bubble nrl-tutorial-bar' : 'nrl-tutorial-bubble';
  const toast = undoToastBox();
  const boxes: Box[] = [];
  for (const dock of DOCKS) {
    bubble.className = `${base}${dock}`;
    boxes.push(bubble.getBoundingClientRect());
    // Without a toast, the first dock clear of the anchor is the answer: stop measuring.
    if (!toast && overlapArea(boxes[boxes.length - 1]!, anchor) === 0) break;
  }
  const i = pickDock(boxes, anchor, toast);
  bubble.className = `${base}${DOCKS[Math.max(0, i)]!}`;
  bubble.toggleAttribute('data-aside', i < 0);
}

/**
 * Build the speech-bubble panel: body text, an always-present Skip button, and a
 * Next button when the step advances on the button (or when `forceNext` is set
 * for a stuck/missing anchor). `centered` toggles centered vs. bottom layout.
 */
function renderBubble(
  a: ActiveTutorial,
  step: TutorialStep,
  opts: { centered: boolean; forceNext: boolean },
): HTMLElement {
  const wantsNext = step.advanceOn === 'next-button' || opts.forceNext || a.replay;

  const body = coachLine(step.text, { class: 'nrl-tutorial-text' });

  // "1 of 3" (#370) at the start of the button row, so it costs the copy no room.
  const actions = el('div', { class: 'nrl-tutorial-actions' },
    el('span', { class: 'nrl-tutorial-count', text: `${step.tap} of ${TAP_COUNT}` }));
  actions.appendChild(button('Skip tutorial', () => endTutorial(), { class: 'nrl-tutorial-skip' }));
  if (wantsNext) {
    actions.appendChild(button('Next', () => advance(), { class: 'nrl-tutorial-next nrl-btn-primary' }));
  }

  // A step that opened its screen keeps to a bar on a landscape phone, so the screen shows under it.
  const bubbleClass = opts.centered
    ? 'nrl-tutorial-bubble nrl-tutorial-centered'
    : step.opens ? 'nrl-tutorial-bubble nrl-tutorial-bar' : 'nrl-tutorial-bubble';
  const bubble = el(
    'div',
    { class: bubbleClass, attrs: { 'data-step': step.id } },
    body,
    actions,
  );
  a.overlay.appendChild(bubble);
  return bubble;
}

// ── First-visit hints (#370) ─────────────────────────────────────────────

/** The hint line for screen `key`: the text and a 44px ✕. */
function hintLine(key: string, text: string): HTMLElement {
  const line = el('div', { class: 'nrl-hint', attrs: { 'data-hint': key, role: 'note' } }, coachLine(text, { class: 'nrl-hint-text' }));
  const x = button('✕', () => line.remove(), { class: 'nrl-hint-x' });
  x.setAttribute('aria-label', 'Dismiss hint');
  line.append(x);
  return line;
}

/**
 * Show each screen's one-line hint the first time it opens (#370): at the top of
 * the screen, under its header (inside a framed screen's scroll, which its own
 * re-renders leave alone). It is marked seen as it shows, so it shows once; not
 * while a guided tap is up (it shows on the next visit instead). Call once, after
 * the screens are registered. Returns the unsubscribe.
 */
export function initFirstVisitHints(): () => void {
  return onScreenChange((key) => {
    if (isTutorialActive()) return;
    const s = getState();
    const text = hintFor(s.settings, key);
    if (!text || !key) return;
    const node = document.querySelector<HTMLElement>(`[${SCREEN_KEY_ATTR}="${key}"]`);
    // A mission opens on a specific edit. Leave the general first-visit
    // hint unseen until the coach actually visits Squad or Lineup.
    if (!node || node.hasAttribute('data-mini-edit') || node.hasAttribute('data-mini-detail')) return;
    const line = hintLine(key, text);
    const scroll = node.querySelector('.nrl-modal-scroll');
    const head = node.querySelector('.nrl-screen-head');
    if (scroll) scroll.prepend(line);
    else if (head) head.after(line);
    else node.prepend(line);
    setState({ settings: markHintSeen(s.settings, key) });
  });
}

// ── Styles ───────────────────────────────────────────────────────────────
// Injected once, lazily, from startTutorial. Kept out of dom.ts (owned by WU-5)
// so this ticket edits only files it owns. Pixel-art styling to match the kit:
// SuperCOOKED 15: the screen dims, the one thing to tap keeps its place inside an orange ring and glow, and a navy card says what to do.

const TUTORIAL_STYLE_ID = 'nrl-tutorial-styles';

function ensureTutorialStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(TUTORIAL_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = TUTORIAL_STYLE_ID;
  style.textContent = TUTORIAL_CSS;
  document.head.appendChild(style);
}

export const TUTORIAL_CSS = `
.nrl-tutorial {
  position: fixed;
  inset: 0;
  pointer-events: none; /* only the bubble takes taps */
  z-index: 200;         /* above the dock (55) and modals (100) */
  font-family: var(--nrl-f-body, 'Inter', sans-serif);
}
.nrl-tutorial-cutout {
  position: fixed;
  box-sizing: border-box; /* its 2px border inside the box renderCutout sets, so the ring is even on every side */
  pointer-events: none;
  border: 2px solid var(--nrl-accent, #ff6b1a);
  border-radius: 12px;
  /* The ring, its glow, then the dim: a huge shadow darkens all but the target, which stays tappable (pointer-events: none). */
  box-shadow: 0 0 0 4px rgba(255, 107, 26, 0.25), 0 0 24px 2px rgba(255, 107, 26, 0.35), 0 0 0 100vmax rgba(5, 7, 13, 0.6);
  z-index: 200;
}
/* A step with nothing to ring (a centred one) dims the whole screen. */
.nrl-tutorial:not(:has(.nrl-tutorial-cutout)) { background: rgba(5, 7, 13, 0.6); }
/* #337 U1: never over a match, live or at full time. */
body.nrl-match-active .nrl-tutorial, .nrl-tutorial[hidden] { display: none; }
/* A blocking dialog the step did not ask for (the Concrete Classic) has the screen to itself:
   its background is inert, and a bubble over it would hide the buttons that take the tap. */
#ui-root:not(:has(${ROLE_PICKER}, ${FREE_AGENT_PAGE})) > .nrl-tutorial[inert] { visibility: hidden; }
/* Over one it did ask for, its words stay up but Skip cannot be tapped, so it is not shown. */
.nrl-tutorial[inert] .nrl-tutorial-skip { visibility: hidden; }
.nrl-tutorial-bubble {
  pointer-events: auto;
  position: fixed;
  left: 50%;
  bottom: calc(var(--nrl-nav-h, 5rem) + 12px); /* clear of the dock (its height includes the home bar) */
  transform: translateX(-50%);
  max-width: min(90vw, 320px);
  background: var(--nrl-navy, #0b1220);
  color: var(--nrl-text, #fff);
  border-radius: 16px;
  box-shadow: inset 0 0 0 1px var(--nrl-line, #222c45), 0 6px 20px rgba(0, 0, 0, 0.45);
  padding: 12px 14px;
  z-index: 201;
  /* #206: never taller than the room above its dock. The copy scrolls inside the
     bubble and Skip / Next stay pinned at its foot, so however big the text gets
     (iOS Safari's landscape text boost, a larger system font) they stay on screen.
     dvh follows Safari's toolbars; the vh line is the fallback. */
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - var(--nrl-nav-h, 5rem) - 24px - var(--nrl-safe-t, 0px));
  max-height: calc(100dvh - var(--nrl-nav-h, 5rem) - 24px - var(--nrl-safe-t, 0px));
}
.nrl-tutorial-centered {
  top: 50%;
  bottom: auto;
  transform: translate(-50%, -50%);
  max-height: calc(100vh - 1.5rem);
  max-height: calc(100dvh - 1.5rem);
}
.nrl-tutorial-text {
  font-size: 0.875rem;
  line-height: 1.45;
  margin-bottom: 10px;
  color: var(--nrl-text, #fff);
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.nrl-tutorial-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex: 0 0 auto;
}
.nrl-tutorial-actions .nrl-btn { min-height: 40px; }
/* Skip is the quiet one (text on the card); Next, when there is one, is the primary. */
.nrl-tutorial-actions .nrl-btn.nrl-tutorial-skip { background: transparent; color: var(--nrl-text-2, #c8cdd8); padding: 0 12px; }
@media (pointer: coarse) { .nrl-tutorial-actions .nrl-btn { min-height: 44px; } }
/* A landscape phone (#195): the bubble docks bottom-left, clear of the tile the
   player has to tap, the match's speed buttons and the home bar. */
@media (max-height: 500px) {
  .nrl-tutorial-bubble, .nrl-tutorial-centered {
    top: auto;
    bottom: calc(var(--nrl-nav-h, 4.5rem) + 12px);
    left: calc(12px + var(--nrl-safe-l, 0px) + var(--nrl-rail-w, 0px)); /* right of the rail (#1633) */
    right: auto;
    transform: none;
    /* 300px with border-box is ~265px of copy: every step fits unscrolled at
       750×340 and 956×330 (#208); the height cap below is the backstop. */
    max-width: min(60vw, 300px);
    /* From the dock's top (its height plus the 12px gap) to 12px under the top edge. */
    max-height: calc(100vh - var(--nrl-nav-h, 4.5rem) - 24px - var(--nrl-safe-t, 0px));
    max-height: calc(100dvh - var(--nrl-nav-h, 4.5rem) - 24px - var(--nrl-safe-t, 0px));
  }
}
/* The bar: one row above the nav, copy then Skip and Next, over about one row of
   the screen the step opened instead of half of it. */
@media (max-height: 500px) {
  .nrl-tutorial-bubble.nrl-tutorial-bar {
    flex-direction: row;
    align-items: center;
    gap: 0.6rem;
    left: calc(0.75rem + var(--nrl-safe-l, 0px) + var(--nrl-rail-w, 0px));
    right: calc(0.75rem + var(--nrl-safe-r, 0px));
    bottom: calc(var(--nrl-nav-h, 3.5rem) + 4px);
    max-width: 640px;
    padding: 6px 6px 6px 14px;
  }
  /* Capped in rem, which a text boost leaves alone: boosted copy scrolls (#206) instead of growing the bar over the screen. */
  .nrl-tutorial-bar .nrl-tutorial-text { margin: 0; font-size: 0.8125rem; line-height: 1.3; max-height: 5rem; }
}
.nrl-tutorial-bubble.nrl-tutorial-top { top: calc(var(--nrl-hud-h, 0px) + 0.25rem); bottom: auto; }
/* #370: which of the three taps this is. */
.nrl-tutorial-count {
  align-self: center;
  margin-right: auto;
  padding: 0 8px;
  border-radius: 10px;
  background: var(--nrl-raised, #1a2540);
  color: var(--nrl-text-2, #c8cdd8);
  font-family: var(--nrl-f-num, 'JetBrains Mono', monospace);
  font-size: 0.625rem;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  line-height: 24px;
  white-space: nowrap;
}
.nrl-tutorial-bubble.nrl-tutorial-right { left: auto; right: calc(0.75rem + var(--nrl-safe-r, 0px)); transform: none; }
/* #412: no dock clear of the Undo toast: the bubble stands aside (and takes no taps) until the toast goes. */
.nrl-tutorial-bubble[data-aside] { visibility: hidden; }
/* The free agent's page fills the space between HUD and dock. Stand the bubble
   aside as soon as the page opens so every page control stays tappable. */
#ui-root:has(> .nrl-dialog-region > ${FREE_AGENT_PAGE}) .nrl-tutorial-bubble[data-step="recruit"] { visibility: hidden; }
`;

// REPLAY (orchestrator wiring): the Guide's footer (ui/guide/guide.ts, under
// "?") has a "Replay tutorial" button whose onClick calls startTutorial(true):
//   import { startTutorial } from '../ui/tutorial';
// Auto-start (main.ts, after createNewGame/loadState): call `startTutorial();`
// (no force) — it self-guards on settings.tutorialDone.
