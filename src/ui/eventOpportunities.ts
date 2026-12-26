// src/ui/eventOpportunities.ts — SEASON ▸ Events (#1377, docs/specs/club-dock.md): the event
// list (the Concrete Classic, skills camp, the Open Cup) at the top in every mode, then, with
// the club loop on, the Missions screen's sections (who's away, the offers, the receipts).
// It was a pop-up from the grounds' Events chip; the chip is gone (#1378) and SEASON's dot says
// when something is on. A mini mission on the go heads the list. The existing dialogs own
// entry. Also the reminder an advance shows when entries close.

import { bus } from '../core/events';
import { getState, stateInstallation, type GameState } from '../core/state';
import type { MissionId } from '../data/missions';
import { clubLoopOn } from '../systems/clubLoop';
import { eventOpportunities, type ClosingOpportunity, type OpportunityId } from '../systems/eventOpportunities';
import { backButton, button, closeModal, el, openModal, openScreen, screenHead } from './dom';
import { seasonTabs } from './dockTabs';
import { CLASSIC, classicOf } from '../data/classic';
import { ordinal } from '../utils/ordinal';
import { openClassic } from './screens/classic';
import { openSkillsCamp } from './screens/playerAssignments';
import { openOpenCupEntry } from './screens/openCupEntry';
import { openAllStarEntry } from './screens/allStar';
import { openMissionsScreen } from './screens/missions';
import { miniMissionHistory, miniMissionRows, onMiniMissionSettled } from './miniMission';

/** Where focus goes back when an entry dialog closes away from its row: SEASON's tab (#1378), else PLAY WEEK. */
function eventsOpener(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-screen="events"]') ?? document.querySelector('[data-hud="advance"]');
}

function openEvent(id: OpportunityId): void {
  const opener = (): HTMLElement | null => document.querySelector<HTMLElement>(`[data-open-opportunity="${id}"]`) ?? eventsOpener();
  if (id === 'skills-camp') openSkillsCamp(opener);
  else if (id === 'classic') openClassic(opener);
  else if (id === 'all-star') openAllStarEntry();
  else openOpenCupEntry(opener);
}

/** The event list's rows: each with its entry dialog. */
function eventRows(state: GameState): HTMLElement[] {
  const rows = eventOpportunities(state).map(event => {
    const action = button(event.status === 'available' ? 'Entry details' : 'View details', () => openEvent(event.id));
    action.setAttribute('data-open-opportunity', event.id);
    action.setAttribute('aria-label', `${action.textContent}: ${event.name}`);
    action.setAttribute('aria-haspopup', 'dialog');
    return el('section', {class:'nrl-opportunity', attrs:{'data-opportunity':event.id}},
      el('h3', {text:event.name}), el('p', {text:event.detail}), action);
  });
  // This season's Classic, once played, keeps its report here. It is not an entry, so the reminder and SEASON's dot leave it out.
  const run = classicOf(state);
  if (run?.choice === 'entered') {
    const report = button('View report', () => openEvent('classic'));
    report.setAttribute('data-open-opportunity', 'classic');
    report.setAttribute('aria-label', `View report: ${CLASSIC.name}`);
    report.setAttribute('aria-haspopup', 'dialog');
    rows.push(el('section', {class:'nrl-opportunity', attrs:{'data-classic-played':''}},
      el('h3', {text:CLASSIC.name}), el('p', {text: run.place === 1 ? 'Won it' : `Finished ${ordinal(run.place)}`}), report));
  }
  return rows;
}

/** Where SEASON ▸ Events opens: a mission picked (a mission in News), and a way back to where it came from. */
export interface EventsOptions { offer?: MissionId; back?: () => void; backLabel?: string }

/** Open SEASON ▸ Events, keyed 'events', in any career. */
export function openEvents(opts: EventsOptions = {}): HTMLElement {
  const installation = stateInstallation();
  const lead = (): Node[] => [...(opts.back ? [backButton(opts.backLabel ?? 'Back', opts.back)] : []), seasonTabs('events')];
  if (clubLoopOn(getState())) {
    const screen = openMissionsScreen(opts.back, opts.offer ? { label: opts.backLabel ?? 'Back', offer: opts.offer } : undefined, {
      key: 'events', label: 'Events', lead: () => [seasonTabs('events')],
      top: (state) => {
        const rows = eventRows(state);
        return [el('section', {class:'nrl-missions-section nrl-events-list', attrs:{'data-events-list':'', 'aria-label':'Events'}},
          el('h3', {class:'nrl-missions-h', text:'Events'}),
          ...(rows.length ? rows : [el('p', {class:'nrl-missions-empty', text:'No entries open or bookings underway.'})]))];
      },
    });
    if (screen) return screen;
  }
  const from = { label: 'Events', back: () => openEvents() };
  const list = el('div', {class:'nrl-opportunities-list nrl-events-body', attrs:{'data-events-list':''}});
  const screen = el('div', {class:'nrl-screen nrl-events', attrs:{'data-events-screen':''}},
    screenHead('', {lead: lead(), sub: el('span', {class:'nrl-screen-sub', text:'Optional entries for your club and players.'})}), list);
  const render = (): void => {
    if (stateInstallation() !== installation || !screen.isConnected) return;
    const state = getState();
    list.replaceChildren(...miniMissionRows(state, from), ...eventRows(state), ...miniMissionHistory(state, from));
    if (!list.children.length) list.append(el('p', {class:'nrl-events-empty', text:'No entries open or bookings underway.'}));
  };
  const offs = [bus.on('state:changed', render), onMiniMissionSettled(render)];
  openScreen(screen, () => offs.forEach(off => off()), 'events');
  render();
  return screen;
}

/** No preference is persisted: continuing acknowledges only this advance's rows. */
export function remindClosingEvents(events: readonly ClosingOpportunity[], proceed: () => void): void {
  const installation = stateInstallation();
  const { week, season } = getState();
  const current = (): boolean => stateInstallation() === installation && getState().week === week && getState().season === season;
  const review = button('Review events', () => { closeModal(); if (current()) openEvents(); }, {class:'nrl-btn-primary'});
  review.setAttribute('data-review-events', '');
  const skip = button('Continue without entering', () => {
    closeModal();
    if (current()) proceed();
  });
  skip.setAttribute('data-skip-events', '');
  const content = el('div', {class:'nrl-opportunities', attrs:{'data-event-reminder':'', role:'dialog', 'aria-label':'Event entry reminder', tabindex:'-1'}},
    el('h2', {text:'Entries close before this advance finishes'}),
    el('p', {text:'Review these optional events now, or continue without entering.'}),
    el('ul', {}, ...events.map(event => el('li', {},
      el('strong', {text:event.name}), el('span', {text:` · ${event.detail}`})))),
    el('div', {class:'nrl-decisions-actions'}, review, skip));
  const keydown = (e: KeyboardEvent): void => { if (e.key === 'Escape') closeModal(); };
  openModal(content, {class:'nrl-opportunities-modal', region:true, closeButton:true, onRemove:()=>{
    document.removeEventListener('keydown', keydown);
    document.querySelector<HTMLElement>('[data-hud="advance"]')?.focus();
  }});
  document.addEventListener('keydown', keydown);
  content.focus();
}
