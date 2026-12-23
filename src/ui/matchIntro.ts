// src/ui/matchIntro.ts — the match intros on screen (docs/specs/match-intros.md): the cards before
// kick-off and the slab before the second half. MatchScene runs them; matchIntroView.ts writes the
// words. A tap anywhere, Skip, Back, Escape, Enter or Space ends them early. DOM only, no Phaser.
import { colorsContrast } from '../config';
import { MATCH_INTRO_KEY } from '../core/storageKeys';
import type { TeamSheet } from '../sim/events';
import { sheetPortrait } from '../match/view/specialCard';
import { setBackLayer } from './back';
import { coachLine } from './coachVoice';
import { button, el, mount } from './dom';
import { INTRO_MS, type IntroMan, type IntroSide, type IntroView } from './matchIntroView';

/** The tap that started the match (or the half) may be a double: nothing skips this soon. */
export const INTRO_GUARD_MS = 350;

export interface IntroHandle {
  /** Take it down without calling `onDone` (the scene is going, or has taken over). */
  close(): void;
}

/**
 * Off in a browser driven by automation, whose walks go straight to the pitch, unless the walk asks for
 * them (storageKeys.ts). The same reasoning as musicAllowed.
 */
export function introsOn(nav: { webdriver?: boolean } | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (typeof document === 'undefined') return false;
  if (nav?.webdriver !== true) return true;
  try {
    return localStorage.getItem(MATCH_INTRO_KEY) === 'on';
  } catch {
    return false;
  }
}

/** How long the cards of this intro run before the teams come out. */
export function introMs(view: Pick<IntroView, 'full' | 'keyMen'>): number {
  if (!view.full) return INTRO_MS.short;
  return INTRO_MS.matchup + (view.keyMen ? INTRO_MS.keyMen : 0) + INTRO_MS.keys;
}

/** Shows `cards` one after another, then calls `onDone(false)`; a skip calls `onDone(true)`. The last card stays up until `close`. */
function run(root: HTMLElement, cards: { node: HTMLElement; ms: number }[], onDone: (skipped: boolean) => void): IntroHandle {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let over = false;
  const opened = performance.now();
  const stop = (): void => { if (timer) clearTimeout(timer); timer = null; };
  const finish = (skipped: boolean): void => {
    if (over) return;
    over = true;
    stop();
    onDone(skipped);
  };
  const show = (i: number): void => {
    cards.forEach((c, j) => { c.node.hidden = j !== i; });
    timer = setTimeout(() => (i + 1 < cards.length ? show(i + 1) : finish(false)), cards[i]!.ms);
  };
  const skip = (): void => { if (performance.now() - opened >= INTRO_GUARD_MS) finish(true); };
  const skipBtn = button('Skip ▸', skip, { class: 'nrl-intro-skip' });
  skipBtn.setAttribute('data-intro-skip', '');
  root.append(...cards.map((c) => c.node), skipBtn);
  root.addEventListener('click', skip);
  const key = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    skip();
  };
  document.addEventListener('keydown', key, true);
  ensureIntroStyles();
  mount(root);
  root.tabIndex = -1;
  root.focus({ preventScroll: true }); // so a screen reader says who is playing
  setBackLayer(root, skip);
  show(0);
  return {
    close: () => {
      over = true;
      stop();
      document.removeEventListener('keydown', key, true);
      root.remove();
    },
  };
}

function face(sheet: TeamSheet, man: IntroMan): HTMLElement {
  const img = el('img', { class: 'nrl-intro-face', attrs: { alt: '' } });
  // Painted in a task of its own, not in the tap that starts the match (#627); his card is seconds away.
  setTimeout(() => {
    const src = sheetPortrait(sheet, man.key, man.name);
    if (src) img.setAttribute('src', src);
  }, 0);
  return img;
}

/** The cards before kick-off. */
export function showMatchIntro(view: IntroView, sheets: { home: TeamSheet; away: TeamSheet }, onDone: (skipped: boolean) => void): IntroHandle {
  // Two clubs in much the same colour: the visitors take their second.
  const colour = { home: view.home.colors[0], away: colorsContrast(view.home.colors[0], view.away.colors[0]) ? view.away.colors[0] : view.away.colors[1] };
  const split = `--intro-home:${colour.home};--intro-away:${colour.away}`;
  const half = (side: 'home' | 'away', s: IntroSide): HTMLElement => el('div', { class: 'nrl-intro-half', attrs: { 'data-side': side, style: `background:${colour[side]}` } },
    el('div', { class: 'nrl-intro-plate' },
      el('b', { class: 'nrl-intro-club', text: s.name }),
      el('span', { class: 'nrl-intro-place', text: s.place }),
      ...(s.form.length ? [el('span', { class: 'nrl-intro-form', attrs: { 'aria-label': `Form: ${s.form.join(' ')}` } }, ...s.form.map((r) => el('i', { text: r, attrs: { 'data-r': r } })))] : [])));
  const matchup = el('section', { class: 'nrl-intro-card', attrs: { 'data-intro-card': 'matchup' } },
    half('home', view.home), half('away', view.away),
    el('span', { class: 'nrl-intro-occasion', text: view.occasion }), el('span', { class: 'nrl-intro-v', text: 'v' }));
  const cards: { node: HTMLElement; ms: number }[] = [{ node: matchup, ms: view.full ? INTRO_MS.matchup : INTRO_MS.short }];
  if (view.full) {
    if (view.keyMen) {
      const men = view.keyMen;
      const man = (side: 'home' | 'away'): HTMLElement => el('div', { class: 'nrl-intro-man', attrs: { 'data-side': side } },
        face(sheets[side], men[side]),
        el('div', { class: 'nrl-intro-man-text' },
          el('small', { text: view[side].name }),
          el('b', { text: men[side].surname }),
          el('span', { text: [men[side].position, String(men[side].rating)].join(' · ') }),
          ...(men[side].trait ? [el('span', { text: men[side].trait })] : [])));
      cards.push({ node: el('section', { class: 'nrl-intro-card nrl-intro-split', attrs: { 'data-intro-card': 'key-men', style: split } },
        el('h2', { text: 'Key men' }), el('div', { class: 'nrl-intro-men' }, man('home'), man('away'))), ms: INTRO_MS.keyMen });
    }
    cards.push({ node: el('section', { class: 'nrl-intro-card nrl-intro-split', attrs: { 'data-intro-card': 'keys', style: split } },
      el('div', { class: 'nrl-intro-board' }, el('h2', { text: 'Keys to the game' }), el('ul', {}, ...view.keys.map((k) => el('li', { text: k }))),
        coachLine(view.mick, { mood: 'straight' }))), ms: INTRO_MS.keys });
  }
  const root = el('div', { class: 'nrl-intro', attrs: { 'data-match-intro': view.full ? 'full' : 'short', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${view.home.name} v ${view.away.name}` } });
  return run(root, cards, onDone);
}

/** The slab before the second half: the score, and one thing to say. The empty field shows round it. */
export function showHalfIntro(v: { home: string; away: string; score: { home: number; away: number }; line: string }, onDone: (skipped: boolean) => void): IntroHandle {
  const root = el('div', { class: 'nrl-intro nrl-intro-over', attrs: { 'data-match-intro': 'half', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Second half' } });
  const slab = el('section', { class: 'nrl-intro-slab', attrs: { 'data-intro-card': 'half' } },
    el('h2', { text: 'Second half' }),
    el('div', { class: 'nrl-intro-score' }, el('span', { text: v.home }), el('b', { text: `${v.score.home}–${v.score.away}` }), el('span', { text: v.away })),
    el('p', { text: v.line }));
  return run(root, [{ node: slab, ms: INTRO_MS.half }], onDone);
}

const STYLE_ID = 'nrl-intro-styles';
function ensureIntroStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = INTRO_CSS;
  document.head.appendChild(style);
}

const INTRO_CSS = `
.nrl-intro { position: fixed; inset: 0; z-index: 70; overflow: hidden; pointer-events: auto; cursor: pointer; background: var(--nrl-ink); color: var(--nrl-text); font-family: var(--nrl-f-body, sans-serif); }
.nrl-intro:focus { outline: none; }
.nrl-intro-over { background: rgba(5, 7, 13, 0.45); }
/* One Skip on screen: the match's own controls wait until the slab is gone. */
body:has(.nrl-intro-over) .nrl-mo-bar { visibility: hidden; }
.nrl-intro [hidden] { display: none !important; }
.nrl-intro h2 { margin: 0; font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: var(--nrl-accent); }
.nrl-intro-card { position: absolute; inset: 0; box-sizing: border-box; }
.nrl-intro-half { position: absolute; top: 0; bottom: 0; width: 50%; display: flex; align-items: center; box-sizing: border-box; }
.nrl-intro-half[data-side="home"] { left: 0; padding: 0 44px 0 calc(16px + var(--nrl-safe-l, 0px)); }
.nrl-intro-half[data-side="away"] { right: 0; padding: 0 calc(16px + var(--nrl-safe-r, 0px)) 0 44px; justify-content: flex-end; text-align: right; }
/* The words sit on navy, so they read on any club's colour. */
.nrl-intro-plate { display: flex; flex-direction: column; gap: 6px; min-width: 0; max-width: 100%; box-sizing: border-box; padding: 12px 16px; border-radius: 12px; background: var(--nrl-navy); }
.nrl-intro-half[data-side="away"] .nrl-intro-plate { align-items: flex-end; }
.nrl-intro-club { font-family: var(--nrl-f-display); font-weight: 400; font-size: clamp(1.125rem, 3.4vw, 2.25rem); line-height: 1.05; text-transform: uppercase; letter-spacing: -0.02em; overflow-wrap: anywhere; }
.nrl-intro-place { font-size: 0.875rem; color: var(--nrl-text-2); }
.nrl-intro-form { display: flex; gap: 4px; }
.nrl-intro-form i { width: 1.375rem; height: 1.375rem; display: grid; place-items: center; border-radius: 5px; font: 700 0.75rem/1 var(--nrl-f-num); background: var(--nrl-raised); color: var(--nrl-text); }
.nrl-intro-form i[data-r="W"] { background: var(--nrl-win); color: var(--nrl-on-accent); }
.nrl-intro-form i[data-r="L"] { background: var(--nrl-out); }
.nrl-intro-occasion { position: absolute; top: calc(14px + var(--nrl-safe-t, 0px)); left: 50%; translate: -50% 0; max-width: 90%; padding: 6px 14px; border-radius: 8px; background: var(--nrl-ink); font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.06em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-sizing: border-box; }
.nrl-intro-v { position: absolute; top: 50%; left: 50%; translate: -50% -50%; width: 56px; height: 56px; display: grid; place-items: center; border-radius: 50%; background: var(--nrl-accent); color: var(--nrl-on-accent); font-family: var(--nrl-f-display); font-size: 1.5rem; }
.nrl-intro-split { display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 14px; padding: calc(14px + var(--nrl-safe-t, 0px)) calc(20px + var(--nrl-safe-r, 0px)) calc(14px + var(--nrl-safe-b, 0px)) calc(20px + var(--nrl-safe-l, 0px)); background: linear-gradient(105deg, var(--intro-home) 0 calc(50% - 5px), var(--nrl-ink) 0 calc(50% + 5px), var(--intro-away) 0); }
.nrl-intro-split > h2 { padding: 6px 14px; border-radius: 8px; background: var(--nrl-ink); }
.nrl-intro-men { width: 100%; max-width: 880px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 48px; }
.nrl-intro-man { display: flex; align-items: flex-end; min-width: 0; }
.nrl-intro-man[data-side="away"] { flex-direction: row-reverse; text-align: right; }
.nrl-intro-face { flex: 0 0 auto; width: 144px; height: 156px; border-radius: 12px; image-rendering: pixelated; background: var(--nrl-navy); box-shadow: 0 0 0 4px var(--nrl-ink); }
.nrl-intro-man-text { flex: 1 1 0; display: flex; flex-direction: column; gap: 2px; min-width: 0; margin-bottom: 14px; padding: 10px 14px; background: var(--nrl-ink); font-size: 0.875rem; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-intro-man[data-side="home"] .nrl-intro-man-text { border-radius: 0 12px 12px 0; } .nrl-intro-man[data-side="away"] .nrl-intro-man-text { border-radius: 12px 0 0 12px; }
.nrl-intro-man-text b { font-family: var(--nrl-f-display); font-weight: 400; font-size: clamp(1rem, 2.6vw, 1.75rem); line-height: 1.1; text-transform: uppercase; color: var(--nrl-text); }
.nrl-intro-board { display: flex; flex-direction: column; gap: 14px; width: min(100%, 620px); box-sizing: border-box; padding: 18px 22px; border-radius: 14px; background: var(--nrl-ink); }
.nrl-intro ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px; font-size: 1.0625rem; line-height: 1.35; }
.nrl-intro li { padding-left: 14px; border-left: 3px solid var(--nrl-accent); }
.nrl-intro-skip { position: absolute; right: calc(16px + var(--nrl-safe-r, 0px)); bottom: calc(12px + var(--nrl-safe-b, 0px)); min-height: 44px; }
.nrl-intro-slab { position: absolute; left: 0; right: 0; top: 50%; translate: 0 -50%; padding: 16px calc(24px + var(--nrl-safe-r, 0px)) 16px calc(24px + var(--nrl-safe-l, 0px)); background: var(--nrl-ink); text-align: center; }
.nrl-intro-score { display: flex; justify-content: center; align-items: baseline; gap: 16px; margin: 6px 0; font-family: var(--nrl-f-display); font-size: clamp(1rem, 3vw, 1.75rem); text-transform: uppercase; }
.nrl-intro-score span { flex: 1 1 0; min-width: 0; overflow-wrap: anywhere; }
.nrl-intro-score span:first-child { text-align: right; } .nrl-intro-score span:last-child { text-align: left; }
.nrl-intro-score b { font-weight: 400; font-size: 1.3em; color: var(--nrl-accent); white-space: nowrap; }
.nrl-intro p { margin: 0; font-size: 1rem; color: var(--nrl-text-2); }
@media (max-height: 340px) { .nrl-intro-board { gap: 10px; padding: 12px 18px; } .nrl-intro ul { gap: 6px; font-size: 0.9375rem; } }
@media (max-width: 720px) { .nrl-intro-men { gap: 28px; } .nrl-intro-face { width: 108px; height: 117px; } }
/* The tokens take the travel out under reduced motion; the fades stay. */
.nrl-intro-half[data-side="home"], .nrl-intro-man[data-side="home"], .nrl-intro li, .nrl-intro-slab { animation: nrl-intro-in-left var(--nrl-dur-sheet) var(--nrl-ease-out) both; }
.nrl-intro-half[data-side="away"], .nrl-intro-man[data-side="away"] { animation: nrl-intro-in-right var(--nrl-dur-sheet) var(--nrl-ease-out) both; }
.nrl-intro-v { animation: nrl-intro-pop var(--nrl-dur-sheet) var(--nrl-ease-out) both; animation-delay: var(--nrl-dur-sheet); }
.nrl-intro li:nth-child(2) { animation-delay: var(--nrl-dur-sheet); } .nrl-intro li:nth-child(3) { animation-delay: calc(var(--nrl-dur-sheet) * 2); }
@keyframes nrl-intro-in-left { from { transform: translateX(calc(var(--nrl-rise) * -8)); opacity: 0; } }
@keyframes nrl-intro-in-right { from { transform: translateX(calc(var(--nrl-rise) * 8)); opacity: 0; } }
@keyframes nrl-intro-pop { from { transform: scale(var(--nrl-pop)); opacity: 0; } }
`;
