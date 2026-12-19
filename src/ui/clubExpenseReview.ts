import type { ExpenseOption } from '../systems/clubExpenses';
import { fmtMoney } from '../utils/money';
import { el } from './dom';

/** A target tap never spends money. It narrows a long list to the selected
 * receipt, which can be changed until the separate confirmation. */
export function clubExpenseReview(
  options: ExpenseOption[], cash: number, effect: string, select: (option?: ExpenseOption) => void,
): HTMLElement {
  const list = el('div', { class: 'nrl-card-choices', attrs: { role: 'group', 'aria-label': 'Eligible expenses' } });
  const render = (chosen?: ExpenseOption): void => {
    select(chosen);
    list.replaceChildren();
    for (const option of chosen ? [chosen] : options) {
      const { targetId, label, detail, normal, otherDiscount, saving, limit, due } = option;
      const pending = option.status === 'pending';
      list.append(el('button', {
        class: 'nrl-card-choice', attrs: { type: 'button', 'data-expense-target': targetId, 'aria-pressed': String(!!chosen) },
        onClick: () => {
          render(chosen ? undefined : option);
          list.querySelector<HTMLElement>('[data-expense-target]')?.focus();
        },
      }, el('strong', { text: label }), el('span', { text: detail }),
      el('span', { text: `${pending ? 'Weekly wages' : 'Normal cost'} ${fmtMoney(normal)} · Other discounts ${fmtMoney(otherDiscount)}` }),
      el('span', { text: `${pending ? 'Estimated grant' : 'Save'} ${fmtMoney(saving)} · Max ${fmtMoney(limit)}` }),
      el('b', { text: pending ? 'No charge today' : `Due ${fmtMoney(due)} · Cash ${fmtMoney(cash)} → ${fmtMoney(cash - due)}` })));
    }
  };
  render();
  return el('div', {}, el('p', { class: 'nrl-card-review-note', text: effect }), list);
}
