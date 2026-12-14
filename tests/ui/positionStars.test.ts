import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StubNode, stubDocument } from './stubDom';
import { createNewGame, getState } from '../../src/core/state';
import { SQUAD_VIEW_KEY } from '../../src/core/storageKeys';
import { initLeague } from '../../src/systems/fixtures';
import { bus } from '../../src/core/events';
import { ratingText, overallRating, playerStars, shownStats } from '../../src/data/player';
import { starsLabel } from '../../src/ui/parts';
import { openSquadScreen } from '../../src/ui/screens/squad';
import { openRecruitScreen } from '../../src/ui/screens/recruit';
import { openRivalSquad } from '../../src/ui/screens/rivalSquad';
import { openPlayerPage } from '../../src/ui/screens/player';

vi.mock('../../src/art/portrait', async original => ({ ...await original<typeof import('../../src/art/portrait')>(), portraitDataUrl: () => '' }));
const slot = vi.hoisted(() => ({ screen: null as unknown, modal: null as unknown, close: null as (() => void) | null }));
vi.mock('../../src/ui/dom', async original => ({
  ...await original<typeof import('../../src/ui/dom')>(),
  ensureStyles: () => {},
  screenKey: () => 'squad',
  openScreen: (screen: unknown, close: () => void) => { slot.close?.(); slot.screen = screen; slot.close = close; },
  openModal: (content: unknown) => { slot.modal = content; return content; },
}));
beforeEach(() => {
  bus.clear(); stubDocument(); createNewGame('Stars Test', 537); initLeague(getState());
  Object.assign(document, { createElementNS: (_ns: string, tag: string) => new StubNode(tag) });
});
afterEach(() => { slot.close?.(); slot.close = null; vi.unstubAllGlobals(); });

it('starts Squad in Cards and remembers only choices made on the switch', () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key, value) });
  const screen = () => slot.screen as StubNode;
  const view = (id: string) => screen().querySelector(`[data-squad-view="${id}"]`)!;

  openSquadScreen();
  expect(view('cards').attrs['aria-pressed']).toBe('true');
  expect(screen().querySelectorAll('[data-squad-card]')).toHaveLength(getState().squad.length);
  const fiveEighth = getState().squad.find(p => p.position === 'five-eighth')!;
  expect(screen().querySelector(`[data-squad-card="${fiveEighth.id}"]`)?.querySelector('.nrl-cardpart-position')?.textContent).toBe('5/8');
  expect(values.has(SQUAD_VIEW_KEY)).toBe(false);

  view('list').click();
  expect(values.get(SQUAD_VIEW_KEY)).toBe('list');
  openSquadScreen();
  expect(view('list').attrs['aria-pressed']).toBe('true');

  openSquadScreen('cards');
  expect(values.get(SQUAD_VIEW_KEY)).toBe('list');
  view('cards').click();
  expect(values.get(SQUAD_VIEW_KEY)).toBe('cards');
  openSquadScreen();
  expect(view('cards').attrs['aria-pressed']).toBe('true');
});

it('shows only the four skills for each position, with their own names and values', () => {
  const state = getState();
  const names = {
    handling: 'Handling', kicking: 'Kicking', speed: 'Speed', stamina: 'Stamina', strength: 'Strength', footyIQ: 'Footy IQ',
  };
  const seen = new Set<string>();
  for (const player of state.squad) {
    openPlayerPage(player, { kind: 'squad' });
    const tiles = (slot.modal as StubNode).querySelectorAll('.nrl-stat-tile');
    const keys = shownStats(player.position);
    expect(tiles.map(tile => tile.querySelector('[data-skill-icon]')?.attrs['data-skill-icon'])).toEqual(keys);
    tiles.forEach((tile, i) => {
      const key = keys[i]!;
      seen.add(key);
      expect(tile.querySelector('.nrl-stat-label')?.textContent?.replace(' · Training', '')).toBe(names[key]);
      expect(tile.querySelector('.nrl-stat-value')?.textContent).toBe(String(Math.round(player.stats[key])));
    });
  }
  expect(seen).toEqual(new Set(Object.keys(names)));
});

describe('temporary stars on existing screens (#537)', () => {
  it('renders stars beside existing overall on Squad', () => {
    openSquadScreen('list'); // SuperCOOKED 31: the list shows stars in place of the number
    const root = slot.screen as StubNode;
    const ratings = root.querySelectorAll('.nrl-row-ovr').map(n => n.attrs['aria-label']);
    expect(ratings).toHaveLength(getState().squad.length);
    for (const p of getState().squad) expect(ratings).toContain(starsLabel(playerStars(p)));
  });
  it('renders stars beside existing overall on Recruit', () => {
    openRecruitScreen();
    const root = slot.screen as StubNode;
    for (const row of root.querySelectorAll('[data-row-player]')) {
      const p = getState().freeAgents.find(p => p.id === row.attrs['data-row-player'])!;
      expect(row.querySelector('.nrl-row-ovr')!.attrs['aria-label']).toBe(starsLabel(playerStars(p))); // SuperCOOKED 34: stars, no number
    }
  });
  it('renders stars beside existing overall on the rival squad', () => {
    const club = getState().league.clubs.find(c => c.id !== getState().clubId)!;
    openRivalSquad(club);
    const root = slot.modal as StubNode;
    // SuperCOOKED Phase 6: the squad opens on the pitch (stars only); the list is the table with the numbers.
    root.querySelector('[data-rival-view="list"]')!.click();
    for (const p of club.squad!) expect(root.textContent).toContain(ratingText(overallRating(p)));
  });
  it('renders his rating as five stars, no number (SuperCOOKED §3.5), and his four stats on the player screen', () => {
    const p = getState().squad[0]!;
    openPlayerPage(p, { kind: 'squad' });
    const root = slot.modal as StubNode;
    expect(root.querySelector('[data-stars]')!.getAttribute('aria-label')).toBe(starsLabel(playerStars(p)));
    expect(root.textContent).not.toContain(ratingText(overallRating(p)));
    expect(root.querySelector('.nrl-player-stats')!.children).toHaveLength(4);
  });
});
