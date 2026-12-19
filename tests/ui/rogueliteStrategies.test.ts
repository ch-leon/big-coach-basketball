import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, setActiveSlot } from '../../src/core/save';
import { getState, loadState } from '../../src/core/state';
import { openCardPick } from '../../src/ui/cardWeek';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { openInPlaySheet } from '../../src/ui/screens/cards';
import { stubLocalStorage } from '../commercial/memStorage';
import { eligibleSide, offeredDecree } from '../helpers/rogueliteSheet';
import { StubNode, stubDocument } from './stubDom';

const body = () => document.body as unknown as StubNode;
const find = (key: string) => body().querySelector(`[data-${key}]`)!;

beforeEach(() => {
  stubDocument();
  const storage = stubLocalStorage();
  vi.stubGlobal('localStorage', storage);
  __setStorage(storage); __unlockSaves(); setActiveSlot(1);
});

afterEach(() => {
  closeModal(); closeScreen(); bus.clear(); vi.unstubAllGlobals(); __setStorage(null);
});

it('names the only eligible veteran and the season cost before adopting', async () => {
  const { state, index } = offeredDecree(await eligibleSide('academy'), 'oneLastDance');
  const target = state.lineup.starters[3]!;
  loadState(state);
  openCardPick();
  find(`card-select="${index}"`).click();
  find('card-choice').click();
  expect(find('card-confirm').disabled).toBe(true);
  expect(find('card-pick').words()).toContain('5 extra fatigue');
  expect(body().querySelectorAll('[data-card-target]')).toHaveLength(1);
  find(`card-target="${target}"`).click();
  expect(find('card-confirm').words()).toContain('Nominate');
  find('card-confirm').click();
  expect(getState().cardWeek!.decree).toEqual({ id: 'oneLastDance', season: 1, playerId: target });
  openInPlaySheet();
  expect(find('cards-active').words()).toContain(state.squad.find(p => p.id === target)!.name);
});

it('cannot confirm a nominee from an earlier slot', async () => {
  const { state, index } = offeredDecree(await eligibleSide(), 'superSub');
  loadState(state);
  openCardPick();
  find(`card-select="${index}"`).click();
  find('card-choice').click();
  find(`card-target="${state.lineup.bench[0]}"`).click();
  const confirm = find('card-confirm');
  const { roguelite: _excluded, ...other } = state;
  setActiveSlot(2);
  loadState(other);
  confirm.click();
  expect(getState()).toBe(other);
  expect(getState().cardWeek!.decree).toBeNull();
  expect(confirm.disabled).toBe(true);
});
