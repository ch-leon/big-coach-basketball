import { bus } from '../core/events';
import { getActiveSlot, saveIfChanged } from '../core/save';
import { careerActionClock } from '../core/season';
import { getState, loadState, stateInstallation, type GameState } from '../core/state';
import { careerNamespace } from '../core/storage/local';
import { CAP_UPGRADE_TIERS } from '../data/economySinks';
import { capUpgradePrice, type FinanceLevel } from '../data/financeRules';
import { fmtMoney } from '../utils/money';
import { publishedCap } from './cap';
import { drillHeldProblem } from './drillCommit';
import { bookPlayerMovement } from './playerCareer';

interface CapUpgradePreview {
  season: number;
  nextLevel: FinanceLevel;
  cap: number;
  nextCap: number;
  price: number;
  cash: number;
  cashAfter: number;
}

type Refusal = { ok: false; message: string };
type Quote = { ok: true; preview: CapUpgradePreview } | Refusal;

export function previewCapUpgrade(state: GameState): Quote {
  const account = state.capAccount;
  const { tier, purchasedLevel } = account;
  if (!CAP_UPGRADE_TIERS.includes(tier)) return { ok: false, message: 'Opens in the Championship' };
  const price = capUpgradePrice(tier, purchasedLevel);
  const held = state.cardWeek?.hand.filter(card => card.offered.kind === 'capBoost').length ?? 0;
  if (price === null || purchasedLevel + held >= 3) return { ok: false, message: 'Cap at maximum' };
  const { season } = careerActionClock(state);
  if (account.lastPurchaseSeason === season) return { ok: false, message: 'Bought this season' };
  const cashAfter = state.money - price;
  if (cashAfter < 0) return { ok: false, message: `You need ${fmtMoney(-cashAfter)} more.` };
  const nextLevel = (purchasedLevel + 1) as FinanceLevel;
  return { ok: true, preview: {
    season, nextLevel, price, cash: state.money, cashAfter,
    cap: publishedCap(account), nextCap: publishedCap({ ...account, purchasedLevel: nextLevel }),
  } };
}

const owners = new WeakMap<CapUpgradePreview, { slot: number; namespace: string | null; installation: number }>();

export function captureCapUpgradePreview(): Quote {
  const quote = previewCapUpgrade(getState());
  if (quote.ok) owners.set(quote.preview, { slot: getActiveSlot(), namespace: careerNamespace(), installation: stateInstallation() });
  return quote;
}

export function confirmCapUpgrade(preview: CapUpgradePreview): { ok: true } | Refusal {
  const held = drillHeldProblem();
  if (held) return { ok: false, message: held.reason === 'held'
    ? 'Finish the current match and week before buying a cap upgrade.' : held.message };
  const state = getState();
  const fresh = previewCapUpgrade(state);
  if (!fresh.ok) return fresh;
  const owner = owners.get(preview);
  if (!owner || owner.installation !== stateInstallation() || owner.slot !== getActiveSlot() || owner.namespace !== careerNamespace()
    || JSON.stringify(fresh.preview) !== JSON.stringify(preview))
    return { ok: false, message: 'The offer changed. Check the price and cap again.' };

  const { season, nextLevel, price } = fresh.preview;
  const capAccount = { ...state.capAccount, purchasedLevel: nextLevel, lastPurchaseSeason: season };
  const stamp = careerActionClock(state);
  const candidate = bookPlayerMovement({ ...state, capAccount }, -price, 'other', stamp);
  if (!saveIfChanged(candidate, true))
    return { ok: false, message: 'The upgrade could not be saved. Nothing was spent.' };
  owners.delete(preview);
  loadState(candidate);
  bus.emit('money:changed', { delta: -price, reason: 'Salary cap upgrade', balance: candidate.money, booked: true, stamp });
  return { ok: true };
}
