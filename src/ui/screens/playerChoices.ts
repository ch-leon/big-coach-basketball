import { kitFromColors } from '../../art/match/kit';
import { portraitDataUrl } from '../../art/portrait';
import { DEFAULT_PLAYER_COLORS } from '../../config';
import type { GameState, Player } from '../../core/state';
import { playerStars } from '../../data/player';
import { POSITION_SHORT } from '../../systems/lineup';
import { el } from '../dom';
import { fitnessTone, playerCard } from '../parts';
import { fitnessPct } from './player';

/** Cards to tap. `selected` is the one picked, or the several. */
export function playerChoices(state: GameState, players: Player[], label: string, selected: string | null | readonly string[],
  onPick: (id: string) => void): HTMLElement {
  const colors = state.league.clubs.find(c => c.id === state.clubId)?.colors ?? DEFAULT_PLAYER_COLORS;
  const kit = kitFromColors(colors, state.clubId);
  const grid = el('div', { class: 'nrl-player-choices', attrs: { role: 'group', 'aria-label': label } });
  for (const p of players) {
    const pct = fitnessPct(p);
    const card = playerCard({
      name: p.name, portrait: portraitDataUrl(p, kit), stars: playerStars(p), position: POSITION_SHORT[p.position],
      fitness: { tone: fitnessTone(pct), word: `Fit ${pct}%` },
      onClick: () => onPick(p.id),
    });
    card.setAttribute('data-player-choice', p.id);
    card.setAttribute('aria-pressed', String(typeof selected === 'string' ? selected === p.id : !!selected?.includes(p.id)));
    grid.append(card);
  }
  return grid;
}
