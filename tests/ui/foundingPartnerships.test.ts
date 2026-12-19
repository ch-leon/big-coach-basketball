import { afterEach, expect, it, vi } from 'vitest';
import * as saves from '../../src/core/save';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { closeModal } from '../../src/ui/dom';
import { openRogueliteOpening } from '../../src/ui/screens/rogueliteOpening';
import { foundingCards, HALF, WING } from '../helpers/foundingCards';
import { stubDocument, type StubNode } from './stubDom';

afterEach(() => {
  closeModal();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(state: GameState) {
  stubDocument();
  loadState(state);
  const screen = openRogueliteOpening(() => document.createElement('div')) as unknown as StubNode;
  const tap = (label: string) => screen.all().find(n => n.tagName === 'BUTTON' && n.textContent === label)!.click();
  const hints = () => screen.querySelectorAll('[data-founding-pairs]');
  return { screen, tap, hints };
}

it('shows no hidden recruits, reveals the pair at the second flip, recalculates and keeps Skip immediate', async () => {
  const state = await foundingCards();
  const write = vi.spyOn(saves, 'saveIfChanged');
  const { screen, tap, hints } = mount(state);
  const winger = state.roguelite!.opening.pack[1]!;
  if (winger.kind !== 'player') throw Error('Missing winger');
  expect(hints()).toHaveLength(0);
  tap('Reveal next card');
  expect(screen.words()).not.toContain(winger.player.name);
  expect(hints()).toHaveLength(0);
  tap('Reveal next card');
  expect(hints()[0]!.textContent).toContain(winger.player.name);
  setState({ money: 0 });
  expect(hints()).toHaveLength(0);
  setState({ money: state.money });
  tap('Reveal all');
  expect(hints()).toHaveLength(1);
  tap('Skip');
  expect(screen.querySelectorAll('[data-opening-pack-card]')).toHaveLength(8);
  expect(hints()).toHaveLength(2);
  expect(write).not.toHaveBeenCalled();
  expect(getState().roguelite!.opening).toEqual(state.roguelite!.opening);
  const stale = screen.querySelector('[data-opening-library]')!;
  const other = structuredClone(state);
  delete other.roguelite;
  loadState(other);
  expect(screen.isConnected).toBe(false);
  stale.click();
  expect(write).not.toHaveBeenCalled();
  expect(getState()).toBe(other);
});

it('shows only the inspected or picked library partner, never another option', async () => {
  const state = await foundingCards([HALF]);
  const { screen, tap, hints } = mount(state);
  tap('Skip');
  expect(hints()).toHaveLength(0);
  tap('Bring cards from your library');
  screen.querySelector('[data-opening-library-select="cashInjection"]')!.click();
  expect(hints()).toHaveLength(0);
  screen.querySelector(`[data-opening-library-select="${WING}"]`)!.click();
  expect(hints()[0]!.textContent).toContain('Cut-out');
  tap('Back');
  expect(hints()).toHaveLength(0);
  tap('Bring cards from your library');
  vi.spyOn(saves, 'saveIfChanged').mockReturnValue(true);
  tap('Bring card');
  tap('Back');
  expect(hints()).toHaveLength(1);
});
