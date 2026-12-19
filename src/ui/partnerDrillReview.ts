import { drillChangeLine, type DrillPair, type DrillPartner } from '../systems/partnerDrills';
import { el } from './dom';

/** Keep a valid first pick visible while narrowing to his legal partners. Either
 * role can go first. The two selected rows are the final, reversible preview. */
export function partnerDrillReview(
  pairs: DrillPair[], effect: string, select: (key: string | undefined, prompt: string) => void,
): HTMLElement {
  const list = el('div', { class: 'nrl-card-choices', attrs: { role: 'group', 'aria-label': 'Drill partners' } });
  const root = el('div', {}, el('p', { class: 'nrl-card-review-note', text: effect }), list);
  let picked: DrillPartner[] = [];
  const render = (): void => {
    const [first, second] = picked;
    const matches = first ? pairs.filter(pair => pair.players.some(p => p.playerId === first.playerId)) : pairs;
    const complete = second ? matches.find(pair => pair.players.some(p => p.playerId === second.playerId)) : undefined;
    const players = new Map(picked.map(player => [player.playerId, player]));
    if (!complete) for (const pair of matches) for (const p of pair.players) players.set(p.playerId, p);
    const left = players.size - picked.length;
    select(complete?.key, complete ? 'Check both players. Tap either to change.' : first
      ? `Choose a partner · ${left} available` : 'Pick either player first. Each gain is permanent.');
    list.replaceChildren();
    for (const p of players.values()) {
      const chosen = picked.some(item => item.playerId === p.playerId);
      const row = el('button', {
        class: 'nrl-card-choice', attrs: { type: 'button', 'data-drill-player': p.playerId, 'aria-pressed': String(chosen) },
        onClick: () => {
          picked = chosen ? picked.filter(item => item.playerId !== p.playerId) : [...picked, p];
          render();
          list.querySelector<HTMLElement>('[data-drill-player]')?.focus();
        },
      }, el('strong', {}, el('bdi', { text: p.name }), ` · ${p.role}`),
      ...p.changes.map(change => el('span', { text: drillChangeLine(change), class: change.stat === 'fatigue' ? 'nrl-card-cost' : '' })));
      list.append(row);
    }
  };
  render();
  return root;
}
