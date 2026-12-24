// The same speaker in the existing channels; presentation only, never saved.
import { coachFaceDataUrl, type CoachMood } from '../art/coachFace';
import { el } from './dom';
import { HOOPS_EVENT_COMMENTS, HOOPS_EVENT_MOODS } from './hoopsEventLines';
import type { WeekSummary } from './weekSummary';

export const COACH_NAME = 'Mick Dorney';
export const COACH_ROLE = 'Basketball manager';

export const SUMMARY_REMARKS = {
  loss: 'The books copped a hiding. Check the costs before you spend again.',
  injury: "We've got injuries. Check the lineup before the boys run out again.",
  worried: "The board wants to see progress. Start with the goal that's furthest off the mark.",
  watching: "The board's got an eye on us. Keep those season goals handy.",
  good: "We're ahead on the books. Don't shout the bar with it. Lean weeks are coming.",
  quiet: 'Quiet week. Keep the gym honest and the bills paid.',
} as const;

/** A heavy loss costs at least as much as all the week's income (minimum $5k). */
export function summaryRemarkKey(v: WeekSummary): keyof typeof SUMMARY_REMARKS {
  if (v.net <= -Math.max(5_000, v.moneyIn)) return 'loss';
  if (v.injuries.length) return 'injury';
  if (v.board.mood === 'worried') return 'worried';
  if (v.board.mood === 'watching') return 'watching';
  return v.net > 0 ? 'good' : 'quiet';
}

export function summaryRemark(v: WeekSummary): string {
  return SUMMARY_REMARKS[summaryRemarkKey(v)];
}

/** His face for each remark (#1726). */
export const SUMMARY_MOODS: Readonly<Record<keyof typeof SUMMARY_REMARKS, CoachMood>> = {
  loss: 'worried', injury: 'worried', worried: 'worried', watching: 'straight', good: 'pleased', quiet: 'straight',
};

/** His face for a News line: glad of a win, worried by a real problem. */
export function newsMood(kind: 'info' | 'success' | 'danger'): CoachMood {
  return kind === 'success' ? 'pleased' : kind === 'danger' ? 'worried' : 'straight';
}

export const EVENT_COMMENTS: Readonly<Record<string, string>> = {
  ...HOOPS_EVENT_COMMENTS,
  billboardSponsor: 'They reckon you can see the corner from the showroom.',
  starPayRise: 'He brought his highlights. They\'re all from the same game.',
  tvFeature: 'They\'ve asked me to do my serious face. I thought I already had.',
  fanDay: 'The big fellas asked if the barbecue was a buffet. We\'ve moved them to autographs.',
  charityGala: 'They\'ve asked for two minutes. He\'s got notes for both halves.',
  homesick: 'You can tell a kid to toughen up. He\'ll still go home to an empty flat.',
  veteranMentor: 'He says it\'ll only take twenty minutes. He used to say that about practice.',
  preseasonCamp: 'I asked about hill sprints. They showed me the lift.',
  radioGaffe: 'He got as far as “heavy on the bypass” before he brought up the shot clock.',
  merchDeal: 'If they send samples, get a second one. The first always disappears into the centres\' corner.',
  stormDamage: 'Put the new boy near the bucket. Tell him it\'s his first defensive assignment.',
  councilClinics: 'The under-eights asked if they could bring their own replay screen.',
  specialistCoach: 'He brought three stopwatches. One\'s for the walk back.',
  shortsSponsor: 'We get paid when we win. Either way, we\'ve still got pizza on our backsides.',
  unhappyTalk: 'He\'s still here. Usual bloke who\'s first out when it\'s his turn to lock up.',
  foodTruck: 'The canteen had a look at their menu. It\'s already crossed out the word fusion.',
  rivalUnsettled: 'Know where he fits in our side before you pay to get him out of theirs.',
  nightOut: 'One song each. Tell the captain a medley counts as three.',
  pressSpray: 'He\'s picked a fight with the only part of this club that\'s undefeated.',
  sponsorJitters: 'They asked for a short call. Leave the highlights reel in the drawer.',
  matchDayStorm: 'Good news. The roof\'s only leaking on the away bench.',
  captainFuming: 'The water bottle\'s declined to comment.',
  jetSki: 'He finally took a day off. We\'re about to put it on the club roster.',
  missedCurfew: 'Ask him who won the meat tray while he\'s here.',
  dodgyTattoo: 'He\'ll be wearing it a fair bit longer than the boys will be laughing.',
  baliTrip: 'I\'ve seen the shirt order. Has anybody booked the way home?',
  baliHangover: 'They asked if the receipt was itemised. I reckon they\'ve seen the video twice.',
};

/** His face for a card (#1726). He says the rest of them with a straight one. */
export const EVENT_MOODS: Readonly<Record<string, CoachMood>> = {
  ...HOOPS_EVENT_MOODS,
  billboardSponsor: 'pleased', fanDay: 'pleased', veteranMentor: 'pleased', merchDeal: 'pleased',
  councilClinics: 'pleased', shortsSponsor: 'pleased', foodTruck: 'pleased',
  homesick: 'worried', radioGaffe: 'worried', stormDamage: 'worried', unhappyTalk: 'worried', pressSpray: 'worried',
  sponsorJitters: 'worried', captainFuming: 'worried', missedCurfew: 'worried', baliTrip: 'worried', baliHangover: 'worried',
};

/** Compact enough for a tutorial bar, with the role available to assistive tools. */
export function coachLine(text: string, opts: { class?: string; mood?: CoachMood | undefined } = {}): HTMLElement {
  ensureCoachStyles();
  return el('div', { class: `nrl-coach-line${opts.class ? ` ${opts.class}` : ''}`, attrs: { 'data-coach-line': '' } },
    el('img', { class: 'nrl-coach-face', attrs: { src: coachFaceDataUrl(opts.mood), alt: '', width: '36', height: '39', 'data-mood': opts.mood ?? 'straight' } }),
    el('div', { class: 'nrl-coach-copy' },
      el('b', { class: 'nrl-coach-name', text: COACH_NAME, attrs: { title: COACH_ROLE } }),
      el('span', { class: 'nrl-coach-text', text })));
}

function ensureCoachStyles(): void {
  if (document.getElementById('nrl-coach-styles')) return;
  const style = document.createElement('style');
  style.id = 'nrl-coach-styles';
  style.textContent = `
.nrl-coach-line { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 0.8125rem; line-height: 1.3; }
/* Smoothed when it shrinks, as the players' faces are in a list. */
.nrl-coach-face { width: 36px; height: 39px; flex: 0 0 36px; border-radius: 6px; image-rendering: auto; }
@media (max-height: 340px) { .nrl-coach-face { width: 32px; height: 35px; flex-basis: 32px; } }
.nrl-coach-copy { min-width: 0; overflow-wrap: anywhere; }
.nrl-coach-name { color: var(--nrl-accent, #ff6b1a); margin-right: 0.5em; }
.nrl-coach-text { color: var(--nrl-text-2, #c8cdd8); }
.nrl-event-story > .nrl-coach-line { margin: 6px 0; }
/* The existing summary body scrolls; its two actions stay outside that scroll. */
.nrl-summary-modal .nrl-modal-scroll:has(.nrl-summary) { display: flex; flex-direction: column; overflow: hidden; }
.nrl-summary { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.nrl-summary > .nrl-summary-head, .nrl-summary > .nrl-decisions-actions { flex-shrink: 0; }
.nrl-summary > .nrl-coach-line { margin-bottom: 4px; }
.nrl-summary-cols { min-height: 0; overflow-y: auto; }
/* 956×330 (#610): the title and his line share a row, clear of the ✕. The 36px that frees is what an
   ordinary week's lists were short by: "INJURIES & BANS" and "BOARD: HAPPY" showed with their lines hidden.
   Not on a narrow phone (568px), where his line beside the title wraps to more than it saves. */
@media (max-height: 340px) and (min-width: 640px) {
  .nrl-summary { display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; column-gap: 12px; }
  .nrl-modal-has-x > .nrl-modal-scroll > .nrl-summary > h2:first-child { padding-right: 0; }
  .nrl-summary > .nrl-coach-line { padding-right: 44px; }
  .nrl-summary > .nrl-summary-cols, .nrl-summary > .nrl-decisions-actions { grid-column: 1 / -1; }
}
`;
  document.head.appendChild(style);
}
