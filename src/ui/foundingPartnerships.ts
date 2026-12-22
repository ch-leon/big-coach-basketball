import type { FoundingPartnership } from '../systems/foundingPartnerships';
import './foundingPartnerships.css';
import { el } from './dom';

/** Keep one hint at the point of choice. Open it for the order, payouts and other routes. */
export function partnershipHint(routes: FoundingPartnership[], cardId?: string): HTMLElement[] {
  const shown = cardId ? routes.filter(route => route.steps.some(step => step.cardId === cardId)) : routes;
  if (!shown.length) return [];
  const more = shown.length > 1 ? ` (+${shown.length - 1})` : '';
  return [el('details', { class: 'nrl-founding-pairs', attrs: { 'data-founding-pairs': '' } },
    el('summary', { text: shown[0]!.line + more }),
    ...shown.flatMap((route, index) => [
      ...(index ? [el('strong', { text: route.line })] : []),
      el('p', { text: route.detail }),
    ]))];
}
