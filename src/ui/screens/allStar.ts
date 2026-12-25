// src/ui/screens/allStar.ts — SEASON ▸ Events ▸ All-Star weekend: who of ours may go to which
// contest, what it costs the club, and what came of it (docs/specs/basketball-all-star.md).
import { ALL_STAR } from '../../config';
import { bus } from '../../core/events';
import { getState, type GameState } from '../../core/state';
import { STAR_EVENTS } from '../../data/allStar';
import { EVENT_NAMES, ordinal, type StarEvent } from '../../match/hoops/allstar/words';
import { allStarCandidates, allStarClash, allStarEntry } from '../../systems/allStar';
import { enterAllStar } from '../../systems/allStarCommit';
import { signedSupporters, supporterChangeText } from '../../systems/supporters';
import { button, el, openModal } from '../dom';

const BLURB: Readonly<Record<StarEvent, string>> = {
  dunk: 'Four men, two dunks each. You pick every dunk: the big ones score more and miss more.',
  threes: 'Four men, five racks of five, one clock. You pick where the money rack goes and how fast he shoots.',
};
const PICKED_ON: Readonly<Record<StarEvent, string>> = { dunk: 'dunking (Strength and Speed)', threes: 'Shooting' };

function eventPanel(state: GameState, event: StarEvent, failed: (why: string) => void): HTMLElement {
  const go = (): void => bus.emit('allStar:started', { event });
  const act = (text: string, onClick: () => void, attrs: Record<string, string>): HTMLButtonElement => {
    const b = button(text, onClick, { class: 'nrl-btn-primary' });
    for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
    return b;
  };
  const entry = allStarEntry(state, event);
  const candidates = allStarCandidates(state, event);
  const body = entry
    ? entry.place === undefined
      ? [el('p', { text: `${entry.field[0]!.name} is out there now.` }), act('Back to the contest', go, { 'data-all-star-resume': event })]
      : [el('p', { attrs: { 'data-all-star-place': String(entry.place) }, text: `${entry.field[0]!.name} ${entry.place === 0 ? 'won it.' : `came ${ordinal(entry.place)}.`}` })]
    : candidates.length
      ? candidates.map(({ player, rank }) => el('div', { class: 'nrl-star-man' },
        el('span', {}, el('b', { text: player.name }), el('small', { text: `${rank === 0 ? 'Best' : ordinal(rank)} in the league for ${PICKED_ON[event]}` })),
        act('Send him', () => {
          const why = enterAllStar(event, player.id);
          if (why) failed(why);
          else go();
        }, { 'data-all-star-send': event, 'data-player': player.id, 'aria-label': `Send ${player.name} to the ${EVENT_NAMES[event].toLowerCase()}` })))
      : [el('p', { text: `Nobody fit is in the league’s top ${ALL_STAR.TOP} for ${PICKED_ON[event]}.` })];
  return el('section', { class: 'nrl-star-event', attrs: { 'data-all-star-event': event } },
    el('h3', { text: EVENT_NAMES[event] }), el('p', { text: BLURB[event] }), ...body);
}

export function openAllStarEntry(): HTMLElement {
  ensureStyles();
  const status = el('p', { class: 'nrl-star-status', attrs: { role: 'status' } });
  const events = el('div', { class: 'nrl-star-events' });
  const [win, second] = ALL_STAR.REP;
  const content = el('div', { class: 'nrl-star-dialog', attrs: { role: 'dialog', 'aria-label': 'All-Star weekend', 'data-all-star-entry': '' } },
    el('h2', { text: 'All-Star weekend' }),
    el('p', { class: 'nrl-star-cost', attrs: { 'data-all-star-clash': '' } }), events,
    el('p', { class: 'nrl-star-prizes', text: `A win brings ${supporterChangeText(win)}, a lift in his morale and a line on his record. Second brings ${signedSupporters(second)}. There’s no cash in it, and nothing he does here counts in his season figures.` }),
    status);
  const render = (): void => {
    const state = getState();
    const clash = allStarClash(state);
    content.querySelector('.nrl-star-cost')!.textContent = clash
      ? `You play ${clash} this week. A man you send misses that game, and there’s no calling him back.`
      : 'You have no game this week, so a man you send misses nothing but a lie-in.';
    events.replaceChildren(...STAR_EVENTS.map((e) => eventPanel(state, e, (why) => { render(); status.textContent = why; })));
  };
  render();
  const off = bus.on('state:changed', render);
  openModal(content, { class: 'nrl-star-modal', region: true, closeButton: true, onRemove: off });
  return content;
}

function ensureStyles(): void {
  const id = 'nrl-all-star-style';
  if (document.getElementById(id)) return;
  const style = el('style', { text: CSS });
  style.id = id;
  document.head.append(style);
}
const CSS = `
.nrl-modal.nrl-star-modal { width: min(680px, calc(100vw - 24px - var(--nrl-safe-l, 0px) - var(--nrl-safe-r, 0px))); max-width: none; }
.nrl-star-dialog h2, .nrl-star-dialog h3, .nrl-star-dialog p { margin: 0; }
.nrl-star-dialog { display: flex; flex-direction: column; gap: 8px; }
.nrl-star-events { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; }
.nrl-star-event { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid var(--nrl-line); border-radius: 10px; background: var(--nrl-raised); }
.nrl-star-event p, .nrl-star-prizes { font-size: 0.8125rem; color: var(--nrl-text-2); }
.nrl-star-man { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.nrl-star-man small { display: block; font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-star-dialog .nrl-btn { min-height: 44px; white-space: normal; flex: none; }
.nrl-star-status:empty { display: none; }
`;
