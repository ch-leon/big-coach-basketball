// src/ui/screens/classic.ts — the Concrete Classic's entry card and its report
// (docs/specs/basketball-3x3.md §4). One dialog: four men and a style, then the three scores.
import { getState, type GameState, type Player } from '../../core/state';
import { PROGRESSION } from '../../config';
import { CLASSIC, CLASSIC_STYLES, classicOf, wonGame, type ClassicRun, type ClassicStyle } from '../../data/classic';
import { overallRating } from '../../data/player';
import { classicBlock, classicOpen, styleFit } from '../../systems/classic';
import { classicOwner, confirmClassic } from '../../systems/classicCommit';
import { supporterChangeText } from '../../systems/supporters';
import { ordinal } from '../../utils/ordinal';
import { classicStory, STYLE_NAME } from '../classicStory';
import { button, closeModal, el, openModal, segmented } from '../dom';
import { ensureCampStyles } from './playerAssignments';
import { playerChoices } from './playerChoices';

/** How well a style suits the four, in a word. A side with one clear strength reads Good there. */
export function fitWord(fit: number): 'Good' | 'Fair' | 'Poor' {
  return fit >= 2 ? 'Good' : fit > -2 ? 'Fair' : 'Poor';
}

const weeks = (n: number): string => `${n} ${n === 1 ? 'week' : 'weeks'}`;

/** The day as the coach reads it: anyone hurt first, the scores, the story, then the XP. */
export function classicReport(run: ClassicRun): HTMLElement {
  const hurt = run.men.filter(m => m.hurt > 0);
  const champions = run.place === 1;
  return el('section', { class: 'nrl-camp-panel nrl-classic-report', attrs: { 'data-classic-report': String(run.season) } },
    el('h3', { text: champions ? `Winners of the ${CLASSIC.name}` : `Finished ${ordinal(run.place)} of ${CLASSIC.clubs}` }),
    ...hurt.map(m => el('p', { class: 'nrl-camp-risk', attrs: { 'data-classic-hurt': m.id }, text: `${m.name} got hurt. Out for ${weeks(m.hurt)}.` })),
    el('ol', { class: 'nrl-classic-games' }, ...run.games.map(g => el('li', { attrs: { 'data-classic-game': wonGame(g) ? 'win' : 'loss' } },
      el('span', { text: wonGame(g) ? 'Won' : 'Lost', class: wonGame(g) ? 'nrl-pos' : 'nrl-neg' }),
      el('strong', { class: 'nrl-num', text: `${g.us}–${g.them}` }), el('span', { text: `v ${g.rivalName}` })))),
    ...classicStory(run).map(line => el('p', { class: 'nrl-classic-story', text: line })),
    el('p', { text: `Played ${STYLE_NAME[run.style]}. ${run.men.map(m => `${m.name} +${Math.round(m.xp)} XP`).join(', ')}.` }),
    ...(champions ? [el('p', { class: 'nrl-pos', text: `${supporterChangeText(CLASSIC.titleReputation)} for the title.` })] : []));
}

export function openClassic(findOpener: () => HTMLElement | null): HTMLElement {
  ensureCampStyles();
  ensureClassicStyles();
  const originalOpener = document.activeElement;
  const owner = classicOwner();
  const dismiss = button('Close', closeModal);
  const title = el('h2', { text: CLASSIC.name, attrs: { id: 'nrl-classic-title' } });
  const detail = el('div', { class: 'nrl-camp-body', attrs: { tabindex: '0', role: 'region', 'aria-label': `${CLASSIC.name} details` } });
  const status = el('p', { attrs: { role: 'status', 'data-classic-status': '' } });
  const actions = el('div', { class: 'nrl-camp-actions' });
  const footer = el('div', { class: 'nrl-camp-footer' }, status, actions);
  const content = el('div', { class: 'nrl-camp-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': title.id, 'data-classic-dialog': '' } },
    el('div', { class: 'nrl-camp-head' }, title, dismiss), detail, footer);
  let men: string[] = [];
  let style: ClassicStyle | null = null;

  function answer(choice: Parameters<typeof confirmClassic>[1]): void {
    const result = confirmClassic(owner, choice);
    if (result.ok && result.record.choice === 'home') { closeModal(); return; }
    render(result.ok ? '' : result.message);
    detail.focus();
  }

  function control(label: string, attr: string, action: () => void, primary = false): HTMLButtonElement {
    const b = button(label, action, primary ? { class: 'nrl-btn-primary' } : {});
    b.setAttribute(attr, '');
    return b;
  }

  const place = (i: number): string => (i < CLASSIC.men - 1 ? `Starter ${i + 1}` : 'Sub');

  function offer(state: GameState): void {
    const able = state.squad.filter(p => !classicBlock(state, p)).sort((a, b) => overallRating(b) - overallRating(a) || a.name.localeCompare(b.name));
    const picked = men.map(id => able.find(p => p.id === id)).filter((p): p is Player => !!p);
    detail.append(el('div', { class: 'nrl-camp-panel' },
      el('h3', { text: `3x3 on the concrete · Week ${CLASSIC.week}` }),
      el('p', { text: `Eight clubs, three quick games, free entry. The others send their bench. Your four skip training this week, start the next match on ${100 - CLASSIC.legs}% legs, and a man can get hurt.` }),
      el('p', { text: `+${CLASSIC.baseXp} XP each and +${CLASSIC.winXp} a win, before age and traits, in place of the usual ${PROGRESSION.WEEKLY_XP}. Win it for ${supporterChangeText(CLASSIC.titleReputation)}.` })));
    detail.append(el('ol', { class: 'nrl-classic-four', attrs: { 'aria-label': 'Your four' } }, ...Array.from({ length: CLASSIC.men }, (_, i) =>
      el('li', { attrs: { 'data-classic-place': String(i) } }, el('small', { text: place(i) }), el('strong', { text: picked[i]?.name ?? 'Nobody yet' })))));
    const full = picked.length === CLASSIC.men;
    const picker = segmented(CLASSIC_STYLES.map(id => ({ id, label: full ? `${STYLE_NAME[id]} · ${fitWord(styleFit(picked, id))}` : STYLE_NAME[id] })), style, id => {
      style = id;
      render();
      content.querySelector<HTMLElement>(`[data-seg="${id}"]`)?.focus();
    }, { label: 'How they play' });
    detail.append(el('div', { class: 'nrl-camp-choice', attrs: { 'data-classic-style': '' } },
      el('span', { text: full ? 'How they play, and how it suits these four' : 'How they play. Pick four to see what suits them' }), picker.el));
    if (able.length < CLASSIC.men) {
      detail.append(el('p', { text: `You need ${CLASSIC.men} fit men to enter.` }));
    } else {
      detail.append(el('strong', { text: 'Pick four. The first three start.' }), playerChoices(state, able, 'Pick four', men, id => {
        const full = men.length === CLASSIC.men && !men.includes(id);
        if (men.includes(id)) men = men.filter(m => m !== id);
        else if (!full) men = [...men, id];
        const top = detail.scrollTop;
        render(full ? 'That is four already. Tap one of them to leave him out.' : '');
        detail.scrollTop = top;
        content.querySelector<HTMLElement>(`[data-player-choice="${id}"]`)?.focus({ preventScroll: true });
      }));
    }
    const enter = control('Enter', 'data-classic-enter', () => { if (style) answer({ kind: 'enter', men, style }); }, true);
    enter.disabled = !full || !style;
    actions.append(control('Stay home', 'data-classic-home', () => answer({ kind: 'home' })), enter);
  }

  function render(message = ''): void {
    const state = getState();
    status.textContent = message;
    status.hidden = !message;
    actions.replaceChildren();
    const top = detail.scrollTop;
    detail.replaceChildren();
    const record = classicOf(state);
    if (record?.choice === 'entered') detail.append(classicReport(record));
    else if (classicOpen(state)) offer(state);
    else detail.append(el('p', { text: record ? 'We stayed home this season.' : `Entry is in Week ${CLASSIC.week}. The next one is next season.` }));
    if (message) detail.scrollTop = top;
    footer.hidden = !message && !actions.children.length;
  }

  content.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeModal(); }
    if (event.key !== 'Tab') return;
    const controls = Array.from(content.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]'));
    const last = controls[controls.length - 1] ?? dismiss;
    if (event.shiftKey && document.activeElement === dismiss) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); dismiss.focus(); }
  });
  render();
  const modal = openModal(content, { class: 'nrl-camp-modal', restoreFocus: false, onRemove: () => {
    const current = findOpener();
    const opener = current?.isConnected ? current : originalOpener;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  } });
  dismiss.focus();
  return modal;
}

function ensureClassicStyles(): void {
  const id = 'nrl-classic-styles';
  if (document.getElementById(id)) return;
  const style = el('style', { text: CSS });
  style.id = id;
  document.head.append(style);
}

const CSS = `
.nrl-classic-four, .nrl-classic-games { margin: 0 0 8px; padding: 0; list-style: none; }
.nrl-classic-four { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(8rem, 45%), 1fr)); gap: 4px; }
.nrl-classic-four li { display: grid; gap: 2px; padding: 6px 8px; border-radius: 6px; background: var(--nrl-raised); }
.nrl-classic-four small { color: var(--nrl-text-2); font-size: 0.75rem; }
.nrl-classic-games { margin-top: 8px; }
.nrl-classic-games li { display: grid; grid-template-columns: 3rem 4rem 1fr; gap: 6px; padding: 5px 0; border-bottom: 1px solid var(--nrl-line); }
`;
