import { CURRENCY_LABEL, type ClubCurrency } from '../../data/facility';
import { fmtMoney, fmtMoneyShort } from '../../utils/money';
import { currencyAmount } from '../clubLoop';
import { el } from '../dom';

export type CardCurrencyAmount = { kind: 'currency'; currency: ClubCurrency; amount: number; was?: number };

type CardPricePart =
  | { kind: 'free' }
  | { kind: 'noUpfront' }
  | { kind: 'cash'; amount: number; was?: number; from?: boolean; rate?: 'week' | 'win' | 'once' }
  | { kind: 'pays' | 'gain' | 'short'; amount: number }
  | CardCurrencyAmount;

/** Omit the price for an owned item or one that only has a source or unlock. */
export type CardPrice = CardPricePart | readonly CardPricePart[];

function priceParts(price: CardPrice): readonly CardPricePart[] {
  return 'kind' in price ? [price] : price;
}

function priceText(part: CardPricePart, long: boolean): string {
  if (part.kind === 'free') return 'Free';
  if (part.kind === 'noUpfront') return 'No upfront cost';
  if (part.kind === 'currency') return `${part.amount} ${CURRENCY_LABEL[part.currency]}`;
  if (part.kind === 'cash' && part.amount === 0 && !part.was && !part.rate) return 'Free';

  const amount = long ? fmtMoney(part.amount) : fmtMoneyShort(part.amount, {
    places: 1, roundUp: part.kind === 'short',
  });
  switch (part.kind) {
    case 'pays': return `Pays ${amount}`;
    case 'gain': return long ? `Pays ${amount}` : `+${amount}`;
    case 'short': return `Need ${amount}`;
    case 'cash':
      if (part.from) return `From ${amount}`;
      if (part.rate === 'week') return `${amount}${long ? ' per week' : '/wk'}`;
      if (part.rate === 'win') return `${amount}${long ? ' per win' : '/win'}`;
      return part.rate === 'once' ? `${amount} once` : amount;
  }
}

/** Full price wording for an accessible name or for a bottom bar without a badge. */
export function formatCardPrice(price: CardPrice): string {
  return priceParts(price).map(part => priceText(part, true)).join(' and ');
}

/** Use the default short form on a face and the long form in a bottom bar. */
export function priceBadge(price: CardPrice, form: 'short' | 'long' = 'short'): HTMLElement {
  const long = form === 'long';
  return el('span', { class: 'nrl-cardpart-prices', attrs: { 'data-price-form': form } },
    ...priceParts(price).map(part => {
      const text = priceText(part, long);
      const tone = text === 'Free' || part.kind === 'noUpfront' ? 'free' : part.kind === 'gain' ? 'pays' : part.kind;
      const badge = el('span', { class: 'nrl-cardpart-price', attrs: { 'data-price-tone': tone } });
      if (part.kind === 'currency') {
        badge.append(currencyAmount(part.currency, part.amount, { was: part.was ?? null }));
        return badge;
      }
      if (part.kind === 'cash' && part.was !== undefined && tone !== 'free') {
        const was = long ? fmtMoney(part.was) : fmtMoneyShort(part.was, { places: 1 });
        badge.append(el('s', { class: 'nrl-loop-was', text: was, attrs: { 'aria-label': `Usually ${fmtMoney(part.was)}` } }));
      }
      badge.append(el('span', { text, ...(long ? {} : { attrs: { role: 'img', 'aria-label': priceText(part, true) } }) }));
      return badge;
    }));
}
