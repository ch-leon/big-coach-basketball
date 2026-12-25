// src/ui/recruitNeedsView.ts — how Recruit and a free agent's page show recruit by need
// (docs/specs/basketball-recruiting.md §4): the strip that says what the side lacks, and what signing one man changes.
import { NEEDS, effectLines, isLacking, needName, needText, type Need, type SigningEffect } from '../systems/recruitNeeds';
import { ordinal } from '../utils/ordinal';
import { el } from './dom';

export const RECRUIT_NEEDS_CSS = `
.nrl-need-strip { font-size: 0.75rem; line-height: 1.35; color: var(--nrl-text-2); }
.nrl-need-strip > b { font-weight: 700; color: var(--nrl-text); }
.nrl-effect { display: flex; flex-wrap: wrap; gap: 0 8px; min-width: 0; font-size: 0.75rem; line-height: 1.35; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-row > .nrl-effect { grid-column: 2 / -2; margin-top: -4px; padding-bottom: 3px; font-size: 0.6875rem; line-height: 1.25; white-space: normal; }
.nrl-effect > [data-effect="fix"] { font-weight: 600; color: var(--nrl-pos); }
.nrl-effect > [data-effect="promise"] { font-weight: 600; color: #ffcf4a; }
`;

/** The strip's words, a need at a time: "You lack size: 191 cm, 8th of 8 (average 196)". */
export function needsText(needs: readonly Need[]): string {
  const say = (n: Need): string => `${NEEDS[n.id].name}: ${needText(n, ordinal)}`;
  const [worst, next] = needs;
  if (!worst || !next) return '';
  if (!isLacking(worst) && !isLacking(next)) return `Your side is short of nothing. Lowest in the league order: ${say(worst)}. And ${say(next)}`;
  // A side can sit low in the order and still be on the average: the one it is short of comes first.
  const [lack, other] = isLacking(worst) ? [worst, next] : [next, worst];
  return `You lack ${say(lack)}. ${isLacking(other) ? 'And' : 'Next,'} ${say(other)}`;
}

/** The strip above the list, or null with no other club to compare against. */
export function needsStrip(needs: readonly Need[]): HTMLElement | null {
  if (!needs.length || needs[0]!.clubs < 2) return null;
  return el('div', { class: 'nrl-need-strip', text: needsText(needs), attrs: {
    'data-recruit-needs': needs.map((n) => n.id).join(' '),
    title: needs.map((n) => `${needName(n.id)}: ${NEEDS[n.id].from}.`).join(' '),
  } });
}

/** What signing him changes, a line at a time. */
export function effectView(effect: SigningEffect): HTMLElement {
  return el('div', { class: 'nrl-effect', attrs: { 'data-signing-effect': '' } },
    ...effectLines(effect).map(({ kind, text }) => el('span', { text, attrs: { 'data-effect': kind } })));
}
