// src/ui/orientation.ts — a phone held upright is blocked outside supported card screens.
//
// On a touch device in portrait the rotate prompt covers the title, club menus,
// grounds and live match. Supported card screens can stay open while the Phaser
// loop sleeps. The card asks the coach to rotate on iOS Safari. Installed apps
// can also request a landscape lock where the browser allows it. The guard
// requires a coarse pointer, so narrow desktop windows can still play.

import { BRAND, type Brand } from '../brand';
import { COLOR_TOKENS as C } from './tokens';
import { fillWordmark } from './wordmark';

/** Media query for a touch device held upright. */
export const PORTRAIT_QUERY = '(orientation: portrait) and (pointer: coarse)';

/**
 * Whether a touch device held upright uses the portrait guard ('rotate').
 */
export function orientationGate(g: { portrait: boolean; coarse: boolean }): 'play' | 'rotate' {
  return g.portrait && g.coarse ? 'rotate' : 'play';
}

/** The rotate card's title. */
export const ROTATE_TITLE = 'Turn your phone sideways';

/** The rotate card's line, with the game's name from the brand (#363). */
export function rotateText(brand: Brand = BRAND): string {
  return `In ${brand.name}, the game plays in landscape. Turn your phone sideways to carry on.`;
}

/** <html> carries this while the portrait guard is active. */
export const ROTATE_ON_CLASS = 'nrl-rotate-on';

type MatchMediaFn = (query: string) => Pick<MediaQueryList, 'matches' | 'addEventListener'>;

export interface LandscapeGuardHooks {
  /** Called when the phone is turned upright: the loop must sleep. */
  onBlock: () => void;
  /** Called when it is turned sideways again: the loop may wake. */
  onUnblock: () => void;
}

/**
 * Watch orientation and fire onBlock / onUnblock on every change (and once at
 * start if already upright). Returns whether the phone is upright right now.
 * `matchMedia` is injectable so tests run without a DOM.
 */
export function watchOrientation(hooks: LandscapeGuardHooks, matchMedia: MatchMediaFn): boolean {
  const mq = matchMedia(PORTRAIT_QUERY);
  let blocked = mq.matches;
  if (blocked) hooks.onBlock();
  mq.addEventListener('change', (e) => {
    const next = (e as MediaQueryListEvent).matches;
    if (next === blocked) return;
    blocked = next;
    if (blocked) hooks.onBlock();
    else hooks.onUnblock();
  });
  return blocked;
}

const STYLE_ID = 'nrl-rotate-styles';
const ROOT = `html.${ROTATE_ON_CLASS} body`;
const PORTRAIT_MODAL = ':is(.nrl-card-pick, .nrl-opening, .nrl-impact, .nrl-impact-report)';
const IN_PLAY = '.nrl-in-play-screen';
const CARD_MOTION = '.nrl-card-motion-layer[inert][aria-hidden="true"]';
const MODAL_OPEN = `:has(#ui-root > ${PORTRAIT_MODAL})`;
const IN_PLAY_OPEN = `:not(.nrl-match-active):has(#ui-root > ${IN_PLAY})`;
const PROMPT_OPEN = `${ROOT}:not(${MODAL_OPEN}, ${IN_PLAY_OPEN})`;

function ensureRotateStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.nrl-rotate { display: none; }
${PROMPT_OPEN} > .nrl-rotate {
  display: flex; position: fixed; inset: 0; z-index: 10000;
  align-items: center; justify-content: center; padding: 1.5rem;
  background: ${C.ink}; font-family: "Inter", system-ui, sans-serif;
}
/* Visibility removes covered UI from pointer hit testing, focus and the accessibility tree.
   Use the same selectors for the prompt and the existing portrait card exceptions so the
   exposed screen can receive focus as soon as it mounts. Modal-owned inert stays independent. */
${ROOT} > :not(.nrl-rotate, #ui-root),
${PROMPT_OPEN} > #ui-root,
${PROMPT_OPEN} > #ui-root > *,
${ROOT}${MODAL_OPEN} > #ui-root > :not(${PORTRAIT_MODAL}, ${CARD_MOTION}),
${ROOT}${IN_PLAY_OPEN}:not(${MODAL_OPEN}) > #ui-root > :not(${IN_PLAY}, ${CARD_MOTION}) { visibility: hidden !important; }
/* SuperCOOKED's rotate card (01-more-shared-parts): ink, a 1px edge, the phone outline in white,
   the title in Oswald, the line, and the wordmark at its foot. */
.nrl-rotate-card {
  background: ${C.ink}; color: ${C.text}; border-radius: 16px; border: 1px solid ${C.line};
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45); padding: 20px 22px; max-width: 18rem;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  text-align: center; line-height: 1.45;
}
.nrl-rotate-phone {
  width: 1.75rem; height: 2.75rem; margin: 0 auto 0.5rem; border: 2px solid ${C.text};
  border-radius: 6px; box-sizing: border-box;
  animation: nrl-rotate-turn 2.4s ease-in-out infinite;
}
.nrl-rotate-title { font-family: "Oswald", "Arial Narrow", sans-serif; font-weight: 700; font-size: 0.9375rem;
  letter-spacing: 0.06em; text-transform: uppercase; margin: 0; }
.nrl-rotate-text { margin: 0; font-size: 0.8125rem; color: ${C.text2}; }
.nrl-rotate-mark { margin: 4px 0 0; font-family: "Archivo Black", "Arial Black", sans-serif; font-size: 0.75rem;
  letter-spacing: -0.02em; text-transform: uppercase; }
.nrl-rotate-mark .nrl-wordmark-accent { color: ${C.accent}; }
@keyframes nrl-rotate-turn {
  0%, 20% { transform: rotate(0deg); }
  50%, 80% { transform: rotate(-90deg); }
  100% { transform: rotate(0deg); }
}
@media (prefers-reduced-motion: reduce) {
  .nrl-rotate-phone { animation: none; transform: rotate(-90deg); }
}`;
  document.head.appendChild(style);
}

/** Options for {@link initLandscapeGuard}. */
export type LandscapeGuardOpts = LandscapeGuardHooks;

/** Handle to the mounted guard. */
export interface LandscapeGuard {
  /** Re-read orientation and show or hide the card. */
  refresh(): void;
  /** Whether the phone is upright on a touch device now. */
  upright(): boolean;
}

let landscapeFocus: HTMLElement | null = null;
const landscapeDialogs = new Map<HTMLDialogElement, (() => void) | undefined>();

/** Keep a match dialog's contents and state while removing its native modal block in portrait. */
export function showLandscapeDialog(dialog: HTMLDialogElement, onSuspend?: () => void): () => void {
  const opener = document.activeElement;
  landscapeDialogs.set(dialog, onSuspend);
  if (!document.documentElement.classList.contains(ROTATE_ON_CLASS)) dialog.showModal();
  return () => {
    if (!landscapeDialogs.delete(dialog)) return;
    dialog.close();
    if (opener instanceof HTMLElement && opener.isConnected) restoreFocusWhenUncovered(opener);
  };
}

/** Return focus to an opener after closing its screen, waiting for landscape if covered. */
export function restoreFocusWhenUncovered(opener: HTMLElement): void {
  if (document.documentElement.classList.contains(ROTATE_ON_CLASS) && getComputedStyle(opener).visibility === 'hidden') {
    landscapeFocus = opener;
    return;
  }
  opener.focus({ preventScroll: true });
}

/**
 * Mount the rotate card and pause / resume through the hooks. The loop sleeps
 * whenever a touch device is held upright. Call once at boot, before the title
 * screen. The landscape lock on coarse-pointer devices is best effort.
 */
export function initLandscapeGuard(opts: LandscapeGuardOpts): LandscapeGuard {
  ensureRotateStyles();
  const card = document.createElement('div');
  card.className = 'nrl-rotate';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-label', ROTATE_TITLE);
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-describedby', 'nrl-rotate-description');
  card.tabIndex = -1;
  card.innerHTML =
    '<div class="nrl-rotate-card"><div class="nrl-rotate-phone" aria-hidden="true"></div>' +
    `<p class="nrl-rotate-title">${ROTATE_TITLE}</p></div>`;
  const text = document.createElement('p');
  text.className = 'nrl-rotate-text';
  text.id = 'nrl-rotate-description';
  text.textContent = rotateText();
  card.firstElementChild?.append(text);
  // The wordmark at the card's foot (SuperCOOKED §4); the card's label already names it.
  const mark = fillWordmark(document.createElement('p'), BRAND);
  mark.className = 'nrl-rotate-mark';
  mark.setAttribute('aria-hidden', 'true');
  card.firstElementChild?.append(mark);
  document.body.appendChild(card);

  const coarse = window.matchMedia('(pointer: coarse)');
  let upright = false;
  let locked = false;
  let promptVisible = false;
  const focusPromptOnShow = (): void => {
    const shown = card.getClientRects().length > 0;
    if (shown && !promptVisible && !card.contains(document.activeElement)) card.focus({ preventScroll: true });
    promptVisible = shown;
  };
  // Closing an upright card screen can expose the prompt without a rotation.
  new ResizeObserver(focusPromptOnShow).observe(card);

  // Global shortcuts (including Escape) must not reach a covered screen.
  // Keep the browser's normal Tab and button activation within the prompt.
  window.addEventListener('keydown', (event) => {
    if (!upright || !card.getClientRects().length) return;
    event.stopPropagation();
    if (event.key === 'Tab' || card.contains(document.activeElement)) return;
    event.preventDefault();
  }, true);

  const refresh = (): void => {
    const gate = orientationGate({ portrait: upright, coarse: coarse.matches });
    const blocked = gate === 'rotate';
    const html = document.documentElement;
    if (blocked !== html.classList.contains(ROTATE_ON_CLASS)) {
      const active = document.activeElement;
      if (blocked) landscapeFocus = active instanceof HTMLElement ? active : null;
      html.classList.toggle(ROTATE_ON_CLASS, blocked);
      for (const [dialog, onSuspend] of landscapeDialogs) {
        if (blocked) {
          // Hiding a native modal leaves the rest of the document inert until it closes.
          dialog.close();
          onSuspend?.();
        } else {
          dialog.showModal();
        }
      }
      if (!blocked) {
        if (landscapeFocus?.isConnected && (card.contains(active) || active === document.body)) {
          landscapeFocus.focus({ preventScroll: true });
        }
        landscapeFocus = null;
      }
      focusPromptOnShow();
    }
    // Best effort, touch only. Real locks work installed / fullscreen (mainly Android).
    if (!coarse.matches || locked) return;
    locked = true;
    const o = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined;
    try {
      void o?.lock?.('landscape')?.catch(() => undefined);
    } catch {
      /* iOS Safari throws instead of rejecting */
    }
  };

  upright = watchOrientation({
    onBlock: () => {
      upright = true;
      opts.onBlock();
      refresh();
    },
    onUnblock: () => {
      upright = false;
      opts.onUnblock();
      refresh();
    },
  }, (q) => window.matchMedia(q));
  refresh();

  return {
    refresh,
    upright: () => upright,
  };
}

/**
 * The bit of a Phaser game this pause needs. Kept narrow so the boot sites and
 * the unit test don't pull the whole engine in.
 */
export interface PortraitLoop {
  loop: { running: boolean; sleep: () => void };
  events: { once: (event: string, fn: () => void) => void };
}

/**
 * Sleep the loop when the phone is already upright (#315).
 *
 * Phaser emits `ready` and only then starts the loop. `TimeStep.sleep` does
 * nothing until `running` is true, so a listener that sleeps on `ready` never
 * pauses a game created in portrait. A microtask runs after `start` returns
 * and before the first frame. If the textures are not ready yet, `ready` is
 * still to come: sleep again on the microtask after it, once the loop is up.
 * `blocked` is read at sleep time, so a rotate to landscape in between is kept.
 */
export function sleepLoopIfPortrait(game: PortraitLoop, blocked: () => boolean): void {
  const sleep = (): void => {
    if (blocked() && game.loop.running) game.loop.sleep();
  };
  queueMicrotask(sleep);
  game.events.once('ready', () => queueMicrotask(sleep));
}
