import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, loadSlot, setActiveSlot } from '../../src/core/save';
import { getState, loadState, type GameState } from '../../src/core/state';
import { acquireSlotWriterSession } from '../../src/core/storage/writerSession';
import { CLUB_EXPENSES } from '../../src/data/clubExpenses';
import { cardHandView, cardOfferView, plantCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { newStaffMember } from '../../src/systems/staff';
import { openCardPick } from '../../src/ui/cardWeek';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { openCardHand } from '../../src/ui/screens/cardHand';
import { openInPlaySheet } from '../../src/ui/screens/cards';
import { fmtMoney } from '../../src/utils/money';
import { stubLocalStorage } from '../commercial/memStorage';
import { allowed, weeklyRoguelite } from '../helpers/weeklyRoguelite';
import { installLocks } from '../helpers/writerLocks';
import { StubNode, stubDocument } from './stubDom';

const body = () => document.body as unknown as StubNode;
const confirm = () => body().querySelector('[data-card-confirm]')!;
let local: GameState;
beforeAll(async () => { local = await weeklyRoguelite(12); });

beforeEach(async () => {
  bus.clear();
  installLocks();
  await acquireSlotWriterSession(1, null);
  stubDocument();
  __setStorage(stubLocalStorage());
  __unlockSaves();
  setActiveSlot(1);
});

afterEach(() => {
  closeModal();
  closeScreen();
  setActiveSlot(1);
  vi.unstubAllGlobals();
  __setStorage(null);
  bus.clear();
});

function review(id: string) {
  let state = local;
  if (id === 'localTradies') {
    const pick = allowed(plantCard(state, 'workingBee'));
    state = allowed(playPickCard(pick, 0, cardOfferView(pick).cards[0]!.expenses![0]!.key)).state;
  }
  if (id === 'coachingClinic') state = { ...state, staff: [newStaffMember(state, { attackCoach: 'direct' }, 'Pat')] };
  const held = allowed(takeCard(allowed(plantCard(state, id)), 0));
  const face = cardHandView(held)[0]!;
  loadState(held);
  openCardHand();
  expect(body().querySelector('.nrl-cardpart-price')!.textContent).not.toBe('Free');
  const play = () => body().querySelector('[data-hand-play="0"]')!.click();
  play();
  expect(confirm().disabled).toBe(true);
  const option = face.expenses![0]!;
  const tap = () => body().querySelector('[data-expense-target]')!.click();
  tap();
  return { held, option, tap, play };
}

it.each(CLUB_EXPENSES)('reviews the exact $title quote, cancels, then confirms and saves it', ({ id }) => {
  const { held, option, tap, play } = review(id);
  const choices = body().querySelector('.nrl-card-choices')!;
  expect(choices.querySelectorAll('[data-expense-target]')).toHaveLength(1);
  expect(choices.textContent).toContain(option.label);
  expect(choices.textContent).toContain(option.detail);
  expect(choices.textContent).toContain(fmtMoney(option.normal));
  expect(choices.textContent).toContain(fmtMoney(option.otherDiscount));
  expect(choices.textContent).toContain(fmtMoney(option.saving));
  expect(choices.textContent).toContain(fmtMoney(option.limit));
  if (option.due) {
    expect(choices.textContent).toContain(fmtMoney(held.money - option.due));
    expect(confirm().textContent).toContain(fmtMoney(option.due));
  } else {
    expect(choices.textContent).toContain('No charge today');
    expect(choices.textContent).toContain('Expires');
  }
  expect(confirm().textContent).toContain(option.action);
  expect(confirm().disabled).toBe(false);
  tap();
  expect(confirm().disabled).toBe(true);
  body().querySelector('[data-card-back]')!.click();
  expect(getState()).toBe(held);
  expect(loadSlot(1).status).toBe('empty');
  play();
  tap();
  confirm().click();
  expect(getState().cardWeek!.hand).toHaveLength(0);
  const saved = loadSlot(1);
  if (saved.status !== 'ok') throw new Error(saved.status);
  expect(saved.state.money).toBe(held.money - option.due);
  expect(saved.state.finance).toEqual(getState().finance);
  expect(saved.state.facilities).toEqual(getState().facilities);
  expect(saved.state.cardWeek).toEqual(getState().cardWeek);
  closeModal();
  openInPlaySheet();
  const history = body().querySelector('.nrl-in-play-side')!.children.find(n => n.tagName === 'DETAILS')!;
  expect(history.textContent).toContain(option.label);
  expect(history.textContent).toContain(fmtMoney(option.normal));
  if (id === 'oldBoysDay') expect(body().querySelector('[data-active-old-boys]')!.textContent).toContain(option.label);
  else expect(history.textContent).toContain(fmtMoney(option.saving));
});

it('also confirms a named transaction from a pick without first taking it', () => {
  const pick = allowed(plantCard(local, 'workingBee'));
  loadState(pick);
  openCardPick();
  body().querySelector('[data-card-select="0"]')!.click();
  body().querySelector('[data-card-play-now="0"]')!.click();
  expect(confirm().disabled).toBe(true);
  body().querySelector('[data-expense-target]')!.click();
  expect(getState().facilities).toHaveLength(0);
  confirm().click();
  expect(getState().facilities).toHaveLength(1);
  expect(getState().cardWeek!.offers).toHaveLength(0);
  expect(loadSlot(1).status).toBe('ok');
});

it('rejects a slot switch without releasing a player', () => {
  const { held } = review('farewellFund');
  setActiveSlot(2);
  confirm().click();
  expect(confirm().disabled).toBe(true);
  expect(getState()).toBe(held);
  expect(loadSlot(2).status).toBe('empty');
});

it('publishes no events, expenditure or construction when the save fails', () => {
  const { held } = review('workingBee');
  const placed = vi.fn(), charged = vi.fn();
  bus.on('facility:placed', placed);
  bus.on('money:changed', charged);
  const blocked = stubLocalStorage();
  blocked.setItem = () => { throw new Error('full'); };
  __setStorage(blocked);
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    confirm().click();
    expect(warning).toHaveBeenCalledWith('nrl-sim: save failed', expect.any(Error));
  } finally { warning.mockRestore(); }
  expect(body().textContent).toContain('could not be saved');
  expect(getState()).toBe(held);
  expect(charged).not.toHaveBeenCalled();
  expect(placed).not.toHaveBeenCalled();
  expect(loadSlot(1).status).toBe('empty');
});
