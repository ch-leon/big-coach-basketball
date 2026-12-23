import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { acquireSlotWriterSession } from '../../src/core/storage/writerSession';
import { installLocks } from '../helpers/writerLocks';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, loadSlot, setActiveSlot } from '../../src/core/save';
import { getState, loadState, type GameState } from '../../src/core/state';
import { cardHandView, plantCard, takeCard } from '../../src/systems/cardWeek';
import { drillChangeLine } from '../../src/systems/partnerDrills';
import { closeModal } from '../../src/ui/dom';
import { openCardHand } from '../../src/ui/screens/cardHand';
import { stubLocalStorage } from '../commercial/memStorage';
import { allowed, weeklyRoguelite } from '../helpers/weeklyRoguelite';
import { StubNode, stubDocument } from './stubDom';

const body = () => document.body as unknown as StubNode;
const tap = (id: string) => body().querySelector(`[data-drill-player="${id}"]`)!.click();
const play = () => body().querySelector('[data-hand-play="0"]')!.click();
const confirm = () => body().querySelector('[data-card-confirm]')!;
let held: GameState;

beforeAll(async () => {
  held = allowed(takeCard(allowed(plantCard(await weeklyRoguelite(10, 575), 'mentorSession')), 0));
});

beforeEach(async () => {
  bus.clear();
  installLocks();
  await acquireSlotWriterSession(1, null);
  stubDocument();
  __setStorage(stubLocalStorage());
  __unlockSaves();
  setActiveSlot(1);
  loadState(held);
  openCardHand();
});

afterEach(() => {
  closeModal();
  setActiveSlot(1);
  vi.unstubAllGlobals();
  __setStorage(null);
  bus.clear();
});

it('lets either player go first, shows legal partners and exact changes, and cancels without paying', () => {
  const pairs = cardHandView(held)[0]!.drillPairs!;
  const [mentor, junior] = pairs[0]!.players;
  play();
  expect(confirm().disabled).toBe(true);
  tap(junior.playerId);
  expect(confirm().disabled).toBe(true);
  const valid = pairs.filter(pair => pair.players[1].playerId === junior.playerId);
  expect(body().querySelectorAll('[data-drill-player]')).toHaveLength(valid.length + 1);
  tap(mentor.playerId);
  expect(confirm().disabled).toBe(false);
  const preview = body().querySelector('.nrl-card-choices')!;
  for (const person of [mentor, junior]) {
    expect(preview.textContent).toContain(person.name);
    expect(preview.textContent).toContain(person.role);
    for (const change of person.changes) expect(preview.textContent).toContain(drillChangeLine(change));
  }
  tap(mentor.playerId);
  expect(confirm().disabled).toBe(true);
  body().querySelector('[data-card-back]')!.click();
  expect(getState()).toBe(held);
  expect(loadSlot(1).status).toBe('empty');
  play();
  tap(mentor.playerId);
  tap(junior.playerId);
  confirm().click();
  expect(getState().cardWeek!.hand).toHaveLength(0);
  expect(getState().cardWeek!.weeklyFatigue[mentor.playerId]).toBe(5);
  const saved = loadSlot(1);
  expect(saved.status).toBe('ok');
  if (saved.status === 'ok') expect(saved.state.squad).toEqual(getState().squad);
});

it('requires a new review after switching slots even if the original state is still in memory', () => {
  play();
  for (const p of cardHandView(held)[0]!.drillPairs![0]!.players) tap(p.playerId);
  setActiveSlot(2);
  confirm().click();
  expect(confirm().disabled).toBe(true);
  expect(getState()).toBe(held);
  expect(loadSlot(2).status).toBe('empty');
});
