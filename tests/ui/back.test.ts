import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeTopMost, installBack, setBackLayer, setMatchBack, setOfficeBack } from '../../src/ui/back';
import { activeScreen, closeModal, closeScreen, dialogOpen, el, openModal, openScreen } from '../../src/ui/dom';
import { stubDocument } from './stubDom';

vi.mock('../../src/platform', async (original) => ({
  ...await original<typeof import('../../src/platform')>(), APP_PLATFORM: 'android',
}));
const app = vi.hoisted(() => ({ addListener: vi.fn(), toggleBackButtonHandler: vi.fn() }));
vi.mock('@capacitor/app', () => ({ App: app }));

beforeEach(() => { stubDocument(); });
afterEach(() => {
  closeModal();
  closeScreen();
  setOfficeBack(null);
  setMatchBack(null);
  vi.unstubAllGlobals();
});

it('closes one layer per Back, from dialog to sheet to Office', () => {
  const office = vi.fn();
  setOfficeBack(office);
  const sheet = openScreen(el('div'));
  openModal(el('div'));
  expect(closeTopMost()).toBe(true);
  expect(dialogOpen()).toBe(false);
  expect(activeScreen()).toBe(sheet);
  expect(closeTopMost()).toBe(true);
  expect(activeScreen()).toBeNull();
  expect(office).not.toHaveBeenCalled();
  expect(closeTopMost()).toBe(true);
  expect(office).toHaveBeenCalledOnce();
});

it('closes a review nested in a dialog before the dialog itself', () => {
  const parent = el('div');
  openModal(parent);
  const review = el('section');
  parent.append(review);
  setBackLayer(review, () => review.remove());
  expect(closeTopMost()).toBe(true);
  expect(review.isConnected).toBe(false);
  expect(dialogOpen()).toBe(true);
  expect(closeTopMost()).toBe(true);
  expect(dialogOpen()).toBe(false);
});

it('leaves the Back action of a covered screen alone until its dialog closes', () => {
  const sheet = openScreen(el('div'));
  const sheetBack = vi.fn();
  setBackLayer(sheet, sheetBack);
  openModal(el('div'));
  expect(closeTopMost()).toBe(true);
  expect(dialogOpen()).toBe(false);
  expect(sheetBack).not.toHaveBeenCalled();
  expect(closeTopMost()).toBe(true);
  expect(sheetBack).toHaveBeenCalledOnce();
});

it('keeps a dialog that Back must not dismiss', () => {
  const backdrop = openModal(el('div'));
  setBackLayer(backdrop, () => {});
  expect(closeTopMost()).toBe(true);
  expect(dialogOpen()).toBe(true);
  expect(backdrop.isConnected).toBe(true);
});

it('skips a hidden overlay until it is shown again', () => {
  const shell = el('div');
  openModal(shell);
  const help = el('div');
  help.setAttribute('hidden', '');
  shell.append(help);
  const dismiss = vi.fn(() => help.setAttribute('hidden', ''));
  setBackLayer(help, dismiss);
  help.removeAttribute('hidden');
  expect(closeTopMost()).toBe(true);
  expect(dismiss).toHaveBeenCalledOnce();
  expect(dialogOpen()).toBe(true);
  expect(closeTopMost()).toBe(true);
  expect(dismiss).toHaveBeenCalledOnce();
  expect(dialogOpen()).toBe(false);
});

it('forgets a layer once its element leaves the page', () => {
  const backdrop = openModal(el('div'));
  setBackLayer(backdrop, () => {});
  closeModal();
  expect(closeTopMost()).toBe(false);
});

it('leaves Back to the system on the bare grounds', () => {
  expect(closeTopMost()).toBe(false);
});

it('consumes Back only when the visible rotation prompt covers an open layer', () => {
  const prompt = el('div', { class: 'nrl-rotate' });
  const rects = vi.fn().mockReturnValue([{}]);
  Object.assign(prompt, { getClientRects: rects });
  document.body.append(prompt);
  expect(closeTopMost()).toBe(false);
  expect(rects).not.toHaveBeenCalled();

  const squad = openScreen(el('div'));
  expect(closeTopMost()).toBe(true);
  expect(activeScreen()).toBe(squad);

  rects.mockReturnValue([]);
  expect(closeTopMost()).toBe(true);
  expect(activeScreen()).toBeNull();
});

it('pauses a live match only after dismissing the dialog above it', () => {
  const pause = vi.fn();
  setMatchBack(pause);
  openModal(el('div'));
  closeTopMost();
  expect(pause).not.toHaveBeenCalled();
  expect(closeTopMost()).toBe(true);
  expect(pause).toHaveBeenCalledOnce();
});

it('restores Android’s default Back action after the last layer closes', async () => {
  installBack();
  await vi.dynamicImportSettled();
  expect(app.addListener).toHaveBeenCalledWith('backButton', expect.any(Function));
  const back = app.addListener.mock.calls[0]![1];
  openScreen(el('div'));
  openModal(el('div'));
  await Promise.resolve();
  expect(app.toggleBackButtonHandler).toHaveBeenCalledWith({ enabled: true });
  back();
  await Promise.resolve();
  expect(app.toggleBackButtonHandler).toHaveBeenCalledTimes(1);
  back();
  await Promise.resolve();
  expect(app.toggleBackButtonHandler).toHaveBeenLastCalledWith({ enabled: false });
});
