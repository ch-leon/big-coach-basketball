import { beforeEach, expect, it } from 'vitest';
import { createNewGame, getState, newCardWeek, setState } from '../../src/core/state';
import { captureCapUpgradePreview, confirmCapUpgrade, previewCapUpgrade } from '../../src/systems/capUpgrade';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => {
  createNewGame('Cap', 7919);
  setState({ money: 500_000, capAccount: { ...getState().capAccount, tier: 'championship' } });
});

it.each([
  ['championship', 60_000, 22_500],
  ['premier', 90_000, 30_000],
] as const)('quotes three linear cap steps with doubling prices in %s', (tier, price, step) => {
  const s = getState();
  for (const purchasedLevel of [0, 1, 2] as const) {
    const quote = previewCapUpgrade({ ...s, capAccount: { ...s.capAccount, tier, purchasedLevel, earnedBasisPoints: 500 } });
    if (!quote.ok) throw Error(quote.message);
    expect(quote.preview.price).toBe(price * 2 ** purchasedLevel);
    expect(quote.preview.nextCap - quote.preview.cap).toBe(step);
  }
  expect(getState()).toBe(s);
});

it('reserves the remaining levels for held Cap boosts and refuses Local and full accounts', () => {
  const s = getState();
  expect(previewCapUpgrade({ ...s, capAccount: { ...s.capAccount, tier: 'local' } }))
    .toEqual({ ok: false, message: 'Opens in the Championship' });
  const cardWeek = newCardWeek(1);
  cardWeek.hand.push({ cardId: 'capBoost', level: 1, gotSeason: 1, gotWeek: 1, offered: { kind: 'capBoost', cardId: 'capBoost' } });
  setState({ capAccount: { ...s.capAccount, purchasedLevel: 2 } });
  const quote = captureCapUpgradePreview();
  if (!quote.ok) throw Error(quote.message);
  setState({ cardWeek });
  expect(confirmCapUpgrade(quote.preview)).toEqual({ ok: false, message: 'Cap at maximum' });
  expect(getState().money).toBe(s.money);
  expect(previewCapUpgrade({ ...s, capAccount: { ...s.capAccount, purchasedLevel: 3 } }))
    .toEqual({ ok: false, message: 'Cap at maximum' });
});

it('rechecks the cash shown on the sheet even when the new balance still covers the price', () => {
  const quote = captureCapUpgradePreview();
  if (!quote.ok) throw Error(quote.message);
  setState({ money: 60_000 });
  expect(confirmCapUpgrade(quote.preview).ok).toBe(false);
  expect(getState().money).toBe(60_000);
  expect(previewCapUpgrade(getState())).toMatchObject({ ok: true, preview: { cashAfter: 0 } });
  setState({ money: 58_999 });
  expect(confirmCapUpgrade(quote.preview)).toEqual({ ok: false, message: 'You need $1,001 more.' });
});
