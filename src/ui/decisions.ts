// src/ui/decisions.ts — event cards (GitHub #75) answered in a popup of their own,
// and the advance asking first (UI cleanup chunk 2).
//
// #345: News stays a plain feed. Pending decisions are answered here, one card at
// a time with its choices as big buttons; News and the HUD's Advance Week badge
// open it. #346: a choice shows what is sure and each risk on its own line.
// #338: Advance Week, and the ▾ runs, never take a default unasked: with a card
// waiting they list what is pending and let the player answer or take the
// defaults. #350 (N4): a long advance that stops on a new card opens it here,
// with Keep advancing once it is answered. #362: at the demo's end neither asks;
// the advance goes straight to the gate, which says the demo is over.
//
// The cards live in GameState (systems/events.ts); this module renders them and
// passes the tapped choice back through chooseEvent(). No Phaser.

import { coachLine, EVENT_COMMENTS, EVENT_MOODS } from './coachVoice';
import { bus } from '../core/events';
import { retryPendingAdvanceSave } from '../core/save';
import { getState, type GameState, type PendingEvent } from '../core/state';
import type { AdvanceRun } from '../core/advance';
import { remainingTarget, targetSpan, type AdvanceTarget } from '../core/advanceRules';
import { cardById } from '../data/events';
import { chooseEvent, deckWaitsForLeagueChoice, describeChoice, eventAvailable, eventChoiceProblem, eventTextVars, fillText, stormMatch } from '../systems/events';
import { elapsedInterval } from '../core/season';
import { hasStaff } from '../systems/staff';
import { contractActionView } from '../systems/cap';
import { fmtMoney } from '../utils/money';
import { recruitFit } from './recruitShortlist';
import { el, button, openModal, closeModal, activeScreen, dialogOpen } from './dom';
import { cardFace, ensureCardPartStyles, type CardFact, type CardPrice } from './cards';
import { confirmDialog } from './parts';
import { ADVANCE_FAILED_TEXT } from './hud';
import { demoBlocked } from '../commercial/demo';
import { derbyDecisionDue, dueIndividualChallenge } from '../systems/individualChallenges';
import { challengeAdvanceProblem } from '../systems/individualChallengeCommit';
import { CHALLENGE_EDITIONS } from '../data/individualChallengeRules';
import { openIndividualChallenge } from './screens/individualChallenges';
import { weekHeld } from '../core/time';
import { closingEventOpportunities } from '../systems/eventOpportunities';
import { openEvents, remindClosingEvents } from './eventOpportunities';
import { choiceSpendWarning } from '../systems/miniMissions/headroom';
import { miniMissionRisk, type MiniMissionRisk } from '../systems/miniMissions/advance';
import { missionHeldProblem } from '../systems/missionCommit';
import { openLineupScreen } from './screens/lineup';
import { selectMiniMissionMentor } from '../systems/miniMissionCommit';
import { loadMiniMission, miniMissionOwner, openMiniMission } from './miniMission';

// ── View-model (pure) ─────────────────────────────────────────────────────────

export interface DecisionChoiceView {
  index: number;
  label: string;
  /** What surely happens ('' when the choice is only a gamble). */
  sure: string;
  spendWarning?: string;
  /** Each chance, e.g. "25% risk: a 2-3 week ban, −$2,500" (#346). */
  risks: string[];
  price: CardPrice;
  isDefault: boolean;
  conditional?: boolean;
  problem?: string;
}

export interface DecisionView {
  id: string;
  title: string;
  text: string;
  /** "S1 · Week 5" when it was drawn. */
  stamp: string;
  /** Advances until the default is taken: 1 means the next one takes it. */
  advancesLeft: number;
  /** Kickoff comes before the card's usual deadline. */
  kickoffDeadline?: true;
  defaultLabel: string;
  /** A closed League season: the card waits until next season's league is confirmed (#837). */
  waiting?: boolean;
  choices: DecisionChoiceView[];
}

/**
 * How many advances a card survives unanswered: the tick of week `expiresAt`
 * takes its default, so 1 means the next Advance Week does. A season-end card
 * (the season-end trip) expires in the week it is offered: 1 from the start.
 */
export function advancesLeft(
  ev: Pick<PendingEvent, 'expiresAt'>,
  state: Pick<GameState, 'season' | 'week'> & Partial<Pick<GameState, 'competitions'>>,
): number {
  // The same clock that stamps expiresAt: Classic weeks, or a League career's elapsed intervals.
  return Math.max(1, ev.expiresAt - elapsedInterval(state) + 1);
}

/** Pending event cards as plain view data, oldest first. Cards no longer in the deck are skipped. */
export function decisionViews(state: GameState): DecisionView[] {
  const out: DecisionView[] = [];
  const welfare = hasStaff(state, 'welfare');
  const waiting = deckWaitsForLeagueChoice(state);
  for (const ev of state.eventDeck.pending) {
    const card = cardById(ev.cardId);
    if (!card || !eventAvailable(state, ev)) continue;
    const ctx = { subjectName: ev.subjectName, clubName: state.clubName, vars: eventTextVars(state, ev) };
    const rival = state.league.clubs.find(club => club.id === ev.rivalId)?.squad?.find(player => player.id === ev.subjectId);
    const subject = state.squad.find(player => player.id === ev.subjectId);
    const invitation = state.miniMissions?.invitation?.terms;
    const discovery = invitation?.kind === 'unhappyTalk' && invitation.eventId === ev.id;
    const deal = rival && contractActionView(state, rival).deal;
    const fit = rival ? recruitFit(state, rival).text : undefined;
    const contract = deal ? [fit, `${fmtMoney(deal.salary)}/season through S${deal.endSeason}`,
      deal.renewal && `Renewal ${fmtMoney(deal.renewal.salary)}/season S${deal.renewal.startSeason}–${deal.renewal.endSeason}`]
      .filter(Boolean).join(' · ') : undefined;
    const match = stormMatch(state, ev);
    const untilKickoff = match ? match.slot - state.week + 1 : Infinity;
    const untilExpiry = advancesLeft(ev, state);
    out.push({
      id: ev.id,
      title: card.title,
      text: discovery
        ? `${subject?.name ?? ev.subjectName} has spent two games on the bench. “Give me three starts, coach.” Either ordinary answer closes his offer.`
        : invitation?.kind === 'veteranMentor' && invitation.eventId === ev.id
          ? `${subject?.name ?? ev.subjectName} can take the young group, give the team talk or teach one youngster a match skill.`
          : fillText(card.text, ctx),
      stamp: `S${ev.season} · Week ${ev.week}`,
      advancesLeft: Math.min(untilExpiry, untilKickoff),
      ...(untilKickoff <= untilExpiry ? { kickoffDeadline: true } : {}),
      defaultLabel: card.choices[card.defaultChoice]?.label ?? '',
      ...(waiting ? { waiting } : {}),
      choices: card.choices.map((c, index) => {
        const signs = c.effects.some(e => e.kind === 'signSubject');
        const fee = signs ? ev.fee : undefined;
        const { sure, risks, cash, cashRate } = describeChoice(c.effects, { welfare, cashBadge: true, subject, state });
        const cashRisk = c.effects.some(e => e.kind === 'chance' && e.hit.some(hit => hit.kind === 'money' && hit.amount < 0));
        const amount = fee === undefined ? cash : -fee;
        const price: CardPrice = amount !== undefined && amount !== 0
          ? { kind: amount > 0 ? 'gain' : 'cash', amount }
          : cashRate
            ? { kind: 'cash', ...cashRate }
            : { kind: cashRisk ? 'noUpfront' : 'free' };
        const problem = eventChoiceProblem(state, ev, c.effects);
        const spendWarning = !problem && !waiting && choiceSpendWarning(state,c.effects);
        const conditional = c.effects.length > 0 && c.effects.every(e => e.kind === 'modifier' && e.trigger !== 'weekly');
        return {
          index, label: c.label, sure: signs ? contract ?? 'Transfer the existing deal' : sure,
          risks, price, isDefault: index === card.defaultChoice,
          ...(spendWarning ? { spendWarning } : {}),
          ...(conditional ? { conditional } : {}), ...(problem ? { problem } : {}),
        };
      }),
    });
  }
  return out;
}

/** The waiting decisions for the inbox's Needs you (#1378; once the grounds' chip): soonest due first, each with when it is due. Pure. */
export function decisionChipItems(state: GameState): { title: string; note: string }[] {
  const challenge = dueIndividualChallenge(state);
  if (!weekHeld() && derbyDecisionDue(state)) return [{title: 'Big Mick’s derby offer', note: challengeAdvanceProblem(state)!},
    ...decisionViews(state).map(v => ({title:v.title,note:deadlineText(v)}))];
  const challengeProblem = challenge && !weekHeld() ? challengeAdvanceProblem(state) : null;
  const event = challenge && challengeProblem
    ? [{ title: CHALLENGE_EDITIONS[challenge.editionId].name, note: challengeProblem }] : [];
  return [...event, ...decisionViews(state)
    .slice()
    .sort((a, b) => a.advancesLeft - b.advancesLeft)
    .map((v) => ({ title: v.title, note: v.waiting ? 'after the league choice' : v.advancesLeft === 1 ? 'due now' : `${v.advancesLeft} wks left` }))];
}

/** Number of cards waiting for a choice (the News and Advance Week badges). */
export function pendingDecisionCount(state: GameState): number {
  return state.eventDeck.pending.filter(event => eventAvailable(state, event)).length
    + Number(!weekHeld() && (derbyDecisionDue(state) || !!dueIndividualChallenge(state)) && !!challengeAdvanceProblem(state));
}

/** A contest never supplies a default coaching decision to an advance. */
function openRequiredChallenge(): HTMLElement | null {
  const state = getState();
  const challenge = dueIndividualChallenge(state);
  if (!weekHeld() && derbyDecisionDue(state)) return openIndividualChallenge('showground');
  return !weekHeld() && challenge && challengeAdvanceProblem(state)
    ? openIndividualChallenge(challenge.editionId) : null;
}

/** The card's deadline, in advances rather than calendar weeks. */
export function deadlineText(v: Pick<DecisionView, 'advancesLeft' | 'defaultLabel' | 'kickoffDeadline' | 'waiting'>): string {
  if (v.waiting) return `Confirm next season's league, then answer before you advance, or it's "${v.defaultLabel}".`;
  const when = v.kickoffDeadline ? 'Answer before kickoff' : v.advancesLeft === 1 ? 'Answer before you advance' : `${v.advancesLeft} weeks to answer`;
  return `${when}, or it's "${v.defaultLabel}".`;
}

/** What Advance Week asks before a run of `span` weeks, or null when nothing is pending. */
export interface AdvanceAsk {
  rows: { id: string; title: string; note: string; due: boolean }[];
  /** Cards whose default this run would take. */
  due: number;
  /** The button that goes ahead without answering. */
  proceed: string;
  /** A run longer than ×4 weeks says how long it is here too (#350 H3), since the ask stands in for its confirm. */
  question: string | null;
}

export function advanceAsk(state: GameState, span: number): AdvanceAsk | null {
  const views = decisionViews(state);
  if (views.length === 0) return null;
  const rows = views.map((v) => {
    const due = v.advancesLeft <= span;
    return { id: v.id, title: v.title, due, note: due ? `no answer means "${v.defaultLabel}"` : `${v.advancesLeft} weeks left to answer` };
  });
  const due = rows.filter((r) => r.due).length;
  const proceed = due === 0 ? 'Advance, answer later' : due === 1 ? 'Take the default and advance' : 'Take the defaults and advance';
  return { rows, due, proceed, question: longAdvanceQuestion(span) };
}

/**
 * What turns PLAY WEEK red (club-dock.md rule 2, #1378): the decisions whose default the next
 * advance would take, and the first one's title; null with none due (a decision with weeks left
 * doesn't count), or at the demo's end, where the advance asks nothing.
 */
export function playWeekDue(state: GameState): { due: number; title: string } | null {
  if (demoBlocked(state)) return null;
  const ask = advanceAsk(state, 1);
  const first = ask?.rows.find((r) => r.due);
  return ask && first ? { due: ask.due, title: first.title } : null;
}

/** The decisions popup's way on from the red PLAY WEEK, once every card is answered. */
export const PLAY_WEEK_THEN = 'Play week ▸';

/** Runs longer than this confirm first (#350 H3); ×4 weeks never does. */
export const CONFIRM_SPAN = 4;

/** The confirm's question for a long run, or null when the run is short enough to go at once. */
export function longAdvanceQuestion(span: number): string | null {
  return span > CONFIRM_SPAN ? `Play ${span} weeks? It stops for decisions.` : null;
}

/** Keep advancing's label for what is left of a run. */
export function keepAdvancingLabel(rest: AdvanceTarget): string {
  switch (rest.kind) {
    case 'weeks': return `Keep advancing (${rest.weeks === 1 ? '1 week' : `${rest.weeks} weeks`})`;
    case 'finals': return 'Keep advancing to finals';
    case 'seasonEnd': return 'Keep advancing to season end';
  }
}

// ── DOM ───────────────────────────────────────────────────────────────────────

/** The one line on a choice card while next season's league is still to be confirmed. */
export const LOCKED_REASON = 'Choose a league first';

/** One decision: the story and deadline beside the choice cards. */
export function decisionCard(view: DecisionView, onChoose: (id: string, index: number) => void, count = 'Decision',
  reviewOffer?: () => void, refresh?: () => void): HTMLElement {
  ensureCardPartStyles();
  const card = el('div', { class: 'nrl-event-card', attrs: { 'data-event-id': view.id } });
  const description = el('p', { class: 'nrl-event-text', text: view.text });
  const story = el('div', { class: 'nrl-event-story' },
    el('p', { class: 'nrl-decisions-count', text: count }),
    el('div', { class: 'nrl-event-head' },
      el('div', { class: 'nrl-event-title', text: view.title }),
      el('div', { class: 'nrl-event-meta', text: `${view.stamp} · ${deadlineText(view)}` })),
    description,
  );
  const cardId = getState().eventDeck.pending.find((ev) => ev.id === view.id)?.cardId;
  const comment = cardId ? EVENT_COMMENTS[cardId] : undefined;
  if (comment) story.append(coachLine(comment, { mood: EVENT_MOODS[cardId!] }));
  story.append(button('Later', closeModal, { class: 'nrl-event-later nrl-btn-outline' }));
  const choices = el('div', { class: 'nrl-event-choices' });
  if (reviewOffer && !view.waiting && getState().miniMissions?.invitation?.terms.eventId === view.id) {
    const owns = miniMissionOwner();
    const offer = button('View mini mission', () => {
      if (owns() && offer.isConnected) reviewOffer();
    }, { class:'nrl-btn-primary' });
    offer.setAttribute('data-mini-offer','');
    choices.append(offer);
    const others = getState().miniMissions.invitation?.otherMentors;
    if (others && refresh) {
      const notice = el('p',{class:'nrl-mini-alert',attrs:{role:'status'}});
      for (const id of new Set(others.map(t => t.people[0].id))) {
        const player = getState().squad.find(p => p.id === id);
        if (!player) continue;
        const change = button(`Switch mentor to ${player.name}`, () => {
          if (!owns() || !change.isConnected) return;
          const problem = selectMiniMissionMentor(view.id,id);
          if (problem) notice.textContent = problem;
          else refresh();
        },{class:'nrl-btn-outline'});
        change.setAttribute('data-mini-mentor',id);
        story.insertBefore(change,description);
      }
      story.insertBefore(notice,description);
    }
  }
  for (const c of view.choices) {
    const facts: CardFact[][] = [];
    if (c.spendWarning) facts.push([{kind:'pill',text:c.spendWarning,tone:'caution'}]);
    const effect = c.sure && (c.conditional ? c.sure : c.sure === 'no effect' ? 'No change' : `Sure: ${c.sure}`);
    if (effect) facts.push([{
      kind: 'pill', text: effect, tone: c.risks.length ? 'positive' : 'plain',
    }]);
    for (const risk of c.risks) facts.push([{ kind: 'pill', text: risk, tone: 'caution' }]);
    const b = cardFace({
      family: 'Special', type: 'Choice', title: c.label, facts, price: c.price,
      iconPath: c.isDefault
        ? 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2'
        : 'M12 3v18M6 6h12M6 6l-4 8h8L6 6M18 6l-4 8h8l-4-8M8 21h8',
      ...(c.isDefault ? { bandWord: 'Default' } : {}),
      // Locked until next season's league is confirmed (#1644): greyed, with the reason on the card.
      ...(view.waiting ? { availability: { kind: 'locked', reason: LOCKED_REASON } }
        : c.problem ? { availability: { kind: 'refused', reason: c.problem } } : {}),
      description: [
        c.isDefault ? 'Default' : '',
        c.spendWarning,
        effect,
        ...c.risks,
        view.waiting ? deadlineText(view) : '',
      ].filter(Boolean).join('. '),
    }, { onSelect: () => {
      if (view.waiting || c.problem) return;
      if (refresh && (c.spendWarning || getState().miniMissions?.active?.terms.kind === 'rivalUnsettled')) {
        const fresh = decisionViews(getState()).find(v => v.id === view.id)?.choices[c.index];
        if (fresh?.spendWarning !== c.spendWarning) { refresh(); return; }
      }
      onChoose(view.id, c.index);
    } });
    if (c.spendWarning) b.setAttribute('data-mini-decision-spend','');
    b.classList.add('nrl-event-choice');
    b.setAttribute('data-event-choice', String(c.index));
    b.removeAttribute('aria-pressed');
    // The closed season's review is frozen: the choices open in the new season (#837).
    // The card stays focusable (aria-disabled, from the card part) so its reason is read out.
    choices.append(b);
  }
  card.append(story, choices);
  return card;
}

/**
 * Open the decisions popup on the oldest pending card. Each answer shows the
 * next; with none left it closes, or, given `then` (an advance waiting on the
 * answers), offers its button. Given `proceed` (the red PLAY WEEK, #1378), each
 * card's Later becomes the advance's own way on ("Take the default and advance"),
 * which takes the defaults still waiting. A region dialog: the HUD and nav stay usable.
 */
export function openDecisions(opts: {
  then?: { label: string; run: () => void };
  proceed?: { label: (state: GameState) => string; run: () => void };
} = {}): HTMLElement | null {
  const challenge = openRequiredChallenge();
  if (challenge) return challenge;
  const content = el('div', { class: 'nrl-decisions', attrs: { 'data-decisions': '' } });
  const render = (): void => {
    // From the red PLAY WEEK, the cards this week would default come first (the button named the first).
    const views = opts.proceed ? decisionViews(getState()).slice().sort((a, b) => a.advancesLeft - b.advancesLeft) : decisionViews(getState());
    content.replaceChildren();
    if (views.length === 0) {
      if (!opts.then) {
        closeModal();
        return;
      }
      const then = opts.then;
      const go = button(then.label, () => { closeModal(); then.run(); }, { class: 'nrl-decisions-go nrl-btn-primary' });
      go.setAttribute('data-keep-advancing', '');
      content.append(
        el('h2', { text: 'All answered' }),
        el('p', { class: 'nrl-decisions-note', text: 'Nothing else is waiting on you.' }),
        el('div', { class: 'nrl-decisions-actions' }, go),
      );
      return;
    }
    const v = views[0]!;
    const card = decisionCard(v, (id, index) => {
      chooseEvent(id, index);
      render();
    }, views.length > 1 ? `Decision · 1 of ${views.length}` : 'Decision', () => {
      void loadMiniMission(module => {
        if (content.isConnected && content.querySelector('[data-event-id]')?.getAttribute('data-event-id') === v.id
          && getState().miniMissions.invitation?.terms.eventId === v.id) module.showMiniMissionOffer(content, v.id, render);
      });
    }, render);
    if (opts.proceed) {
      const proceed = opts.proceed;
      const go = button(proceed.label(getState()), () => { if (go.isConnected) proceed.run(); }, { class: 'nrl-event-later nrl-event-proceed nrl-btn-outline' });
      go.setAttribute('data-ask-proceed', '');
      const later = card.querySelector('.nrl-event-later');
      if (later?.parentNode) { later.parentNode.insertBefore(go, later); later.remove(); }
    }
    content.append(card);
  };
  if (pendingDecisionCount(getState()) === 0 && !opts.then) return null;
  const node = openModal(content, { class: 'nrl-decisions-modal nrl-choice-modal', region: true, closeButton: true });
  render();
  return node;
}

/**
 * Advance only once the pending cards have been seen (#338). With none, `proceed`
 * runs at once. Otherwise a dialog lists them, with what this run of `span`
 * weeks would take by default, and offers Answer now (the decisions popup, then
 * Keep advancing) or going ahead, which takes the defaults that fall due.
 */
export function askBeforeAdvance(span: number, proceed: (acknowledged: ReadonlySet<string>, risk?: MiniMissionRisk) => void,
  acknowledged: ReadonlySet<string> = new Set(), bulk = span > 1): void {
  if (openRequiredChallenge()) return;
  const source = getState();
  const owns = miniMissionOwner();
  const blocked = demoBlocked();
  const risk = blocked ? undefined : miniMissionRisk(source,bulk);
  const closing = blocked ? [] : closingEventOpportunities(source,span,acknowledged);
  const confirmed = () => new Set([...acknowledged, ...closing.map(e => e.key)]);
  const recheck = () => askBeforeAdvance(span,proceed,acknowledged,bulk);
  // A failed settlement owns the previous match until its exact bytes are
  // durable. Use Advance's retry, including its stop at a first Series win.
  const ready = () => {
    const problem = missionHeldProblem();
    if (!problem) return true;
    if (problem.reason === 'held') return false;
    const stop = retryPendingAdvanceSave();
    if (!owns() || source !== getState() || stop?.kind === 'career-complete') return false;
    if (stop) {
      const retry = confirmDialog({title:'Save the completed week', line:stop.text, cancel:'Back', confirm:'Retry save',
        onConfirm:() => { if (owns() && source === getState()) recheck(); }});
      retry.setAttribute('data-mini-save-retry','');
      return false;
    }
    const remaining = missionHeldProblem();
    if (remaining?.reason === 'storage') bus.emit('ui:notify',{kind:'danger',text:remaining.message});
    return !remaining;
  };
  if (risk && !ready()) return;
  if (closing.length && !risk) {
    remindClosingEvents(closing, () => askBeforeAdvance(span,proceed,confirmed(),bulk));
    return;
  }
  const ask = blocked ? null : advanceAsk(source, span);
  if (!ask && !risk) {
    proceed(acknowledged);
    return;
  }
  // The red PLAY WEEK (club-dock.md rule 2, #1378): a decision this week would default opens
  // straight on the cards, with Play week ▸ once they're answered and the defaults still a
  // choice. A mini mission's warning keeps the review below, which lists both.
  if (ask && ask.due > 0 && !risk && !bulk) {
    openDecisions({
      then: { label: PLAY_WEEK_THEN, run: recheck },
      proceed: {
        label: (state) => advanceAsk(state, span)?.proceed ?? ask.proceed,
        run: () => {
          closeModal();
          if (!owns() || weekHeld() || getState().season !== source.season || getState().week !== source.week) return;
          // An answer can change what this advance risks: anything new is asked about first.
          if (miniMissionRisk(getState(), bulk)) { recheck(); return; }
          proceed(acknowledged);
        },
      },
    });
    return;
  }
  const list = el('ul', { class: 'nrl-ask-list' });
  if (risk) list.append(el('li',{class:'nrl-ask-row nrl-ask-due',attrs:{'data-mini-warning':risk.irreversible ? 'ends' : risk.lineup ? 'spare' : risk.choice ? 'choice' : 'spend'}},
    el('span',{class:'nrl-ask-title',text:risk.text}),el('span',{class:'nrl-ask-note',text:risk.fix})));
  for (const r of ask?.rows ?? []) {
    list.append(el('li', { class: `nrl-ask-row${r.due ? ' nrl-ask-due' : ''}`, attrs: { 'data-ask-row': r.id } },
      el('span', { class: 'nrl-ask-title', text: r.title }), el('span', { class: 'nrl-ask-note', text: r.note })));
  }
  for (const e of closing) list.append(el('li',{class:'nrl-ask-row nrl-ask-due', attrs:{'data-ask-row':e.key}},
    el('strong',{text:e.name}),el('span',{class:'nrl-ask-note',text:`${e.detail} · Continue without entering`})));
  const more: HTMLElement[] = [];
  if (ask) {
    const answer = button('Answer now', () => openDecisions({then:{label:'Keep advancing',run:recheck}}),
      {class:risk ? 'nrl-ask-answer nrl-btn-outline' : 'nrl-ask-answer nrl-btn-primary'});
    answer.setAttribute('data-ask-answer','');
    more.push(answer);
  }
  if (closing.length) {
    const events = button('Review events',() => { closeModal(); if (owns()) openEvents(); });
    events.setAttribute('data-review-events','');
    more.push(events);
  }
  const labels = risk ? [bulk ? 'Continue once' : risk.lineup ? 'Play anyway' : 'Advance anyway', ask?.due ? 'take defaults' : ''].filter(Boolean).join(' · ') : ask!.proceed;
  const reviewed = (action: HTMLElement) => {
    if (!action.isConnected) return false;
    closeModal();
    if (!owns() || weekHeld() || getState().season !== source.season || getState().week !== source.week) return false;
    const fresh = miniMissionRisk(getState(),bulk);
    if (source !== getState() || risk?.key !== fresh?.key) {
      if (fresh) recheck();
      return false;
    }
    return !risk || ready();
  };
  const go = button(labels, () => {
    if (!reviewed(go)) return;
    if (risk) proceed(confirmed(),risk);
    else proceed(acknowledged);
  }, {class:'nrl-ask-proceed nrl-btn-outline'});
  go.setAttribute('data-ask-proceed','');
  const actions = el('div',{class:'nrl-decisions-actions'},go,...more);
  if (risk) {
    go.setAttribute('data-mini-continue','');
    if (risk.choiceKey) {
      const key = risk.choiceKey;
      const review = button('Review traits', () => { if (reviewed(review)) openMiniMission(key); },{class:'nrl-btn-primary'});
      review.setAttribute('data-mini-review-traits','');
      actions.append(review);
    }
  }
  if (risk?.fix) {
    const fix = button(risk.lineup ? 'Fix line-up' : 'Settings', () => {
      if (!reviewed(fix)) return;
      if (risk.lineup) openLineupScreen({runKey:risk.runKey});
      else bus.emit('ui:openScreen',{id:'settings'});
    }, {class:'nrl-btn-primary'});
    fix.setAttribute(risk.lineup ? 'data-mini-fix' : 'data-mini-settings','');
    actions.append(fix);
  }
  const heading = risk?.title ?? (ask!.rows.length === 1 ? 'A decision is waiting' : `${ask!.rows.length} decisions are waiting`);
  const question = ask?.question ?? longAdvanceQuestion(span);
  if (risk && question) list.append(el('li',{class:'nrl-decisions-note',text:question, attrs:{'data-ask-question':''}}));
  const content = el('div', { class:'nrl-ask', attrs:{'data-advance-ask':''} }, el('h2',{text:heading}),list,
    ...(!risk && question ? [el('p',{class:'nrl-decisions-note', text:question, attrs:{'data-ask-question':''}})] : []), actions);
  openModal(content, { class:risk ? 'nrl-decisions-modal nrl-mini-review' : 'nrl-decisions-modal', region:true, closeButton:true });
}

/**
 * A ▾ run that asks first (#338) and, when it stops on a new card with weeks of
 * it still to play (#350 N4), opens that card with Keep advancing to the same
 * end. Not over another screen or dialog (the season review at the rollover):
 * the badge and News say the card is there. Errors in the run are posted, as
 * the HUD does for its own runs.
 */
export function advanceUntilAsked(target: AdvanceTarget, run: (t: AdvanceTarget, acknowledged?: ReadonlySet<string>, risk?: MiniMissionRisk) => Promise<AdvanceRun>, opts: { confirmed?: boolean; acknowledged?: ReadonlySet<string> } = {}): void {
  if (openRequiredChallenge()) return;
  const span = targetSpan(target, getState().week, getState().preseason);
  // With a card waiting, the ask below puts this question instead (one dialog, not two).
  const question = pendingDecisionCount(getState()) === 0 && !opts.confirmed && !demoBlocked() && !miniMissionRisk(getState(),true) ? longAdvanceQuestion(span) : null;
  if (question) {
    confirmLongAdvance(question, () => advanceUntilAsked(target, run, { ...opts, confirmed: true }));
    return;
  }
  askBeforeAdvance(span, (acknowledged, risk) => {
    const startSeason = getState().season;
    run(target, acknowledged, risk).then((r) => {
      if (r.stop.kind === 'challenge-decision') { if (!dialogOpen()) openRequiredChallenge(); return; }
      if (r.stop.kind !== 'decision' && r.stop.kind !== 'event-deadline' && r.stop.kind !== 'mini-mission') return;
      const s = getState();
      const rest = remainingTarget(target, { weeksPlayed: r.weeksPlayed, week: s.week, startSeason, season: s.season,
        seasonClosed: s.competitions?.leagueCareer?.phase === 'next-season-choice' });
      if (!rest || activeScreen() || dialogOpen()) return;
      if (r.stop.kind !== 'decision' || miniMissionRisk(s,true)) {
        advanceUntilAsked(rest, run, { confirmed: true, acknowledged });
        return;
      }
      openDecisions({ then: { label: keepAdvancingLabel(rest), run: () => advanceUntilAsked(rest, run, { confirmed: true, acknowledged }) } });
    }).catch((err: unknown) => {
      console.error(err);
      bus.emit('ui:notify', { text: ADVANCE_FAILED_TEXT, kind: 'danger' });
    });
  }, opts.acknowledged, true);
}

/** #350 H3: one slip on the ▾ menu must not play out a season. The confirm dialog (01): the question's first sentence is the title, the rest its line. */
function confirmLongAdvance(question: string, go: () => void): void {
  const cut = question.indexOf('? ');
  const node = confirmDialog({
    title: cut < 0 ? question : question.slice(0, cut + 1),
    line: cut < 0 ? '' : question.slice(cut + 2),
    cancel: 'Cancel',
    confirm: 'Play',
    onConfirm: go,
  });
  node.querySelector('.nrl-confirm')?.setAttribute('data-advance-confirm', '');
  node.querySelector('[data-confirm="yes"]')?.setAttribute('data-confirm-advance', '');
}
