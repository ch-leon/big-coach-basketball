import type { GameState } from '../core/state';
import { CURRENCY_LABEL, CURRENCY_ROLE } from '../data/facility';
import { fmtMoney } from '../utils/money';
import { currencyIcon, LOOP_CURRENCIES, type Resource } from './clubLoop';
import { el, HUD_INSET_VAR, mount, trackChromeInset } from './dom';
import { WEEK_START_MOTION } from './tokens';
import './weekStart.css';

const RESOURCES = ['cash', ...LOOP_CURRENCIES] as const;

export interface ResourceStrip {
  slots: Record<Resource, HTMLElement>;
  setMode(cardWeek: boolean): void;
  set(resource: Resource, value: number, instant?: boolean): void;
  syncCurrencies(state: GameState, instant?: boolean): void;
  playing(): boolean;
  stage(state: GameState, earned: Readonly<Record<Resource, number>>): void;
  add(resource: Resource, amount: number): void;
  finish(state: GameState): void;
  destroy(): void;
}

export function createResourceStrip(onMoney?: () => void): ResourceStrip {
  const slots = {} as ResourceStrip['slots'];
  const counters = new Map<Resource, { text: HTMLElement; shown?: number; target?: number; frame?: number | undefined }>();
  const strip = el('div', { class: 'nrl-resource-strip', attrs: { role: 'group', 'aria-label': 'Club resources' } });
  for (const resource of RESOURCES) {
    const cash = resource === 'cash';
    const text = el('span', { class: 'nrl-resource-number' });
    const slot = el(cash && onMoney ? 'button' : 'span', {
      class: `nrl-resource-slot${cash ? ' nrl-dock-money' : ''}`,
      attrs: { 'data-resource': resource, ...(cash ? { 'data-hud': 'money', ...(onMoney ? { type: 'button' } : {}) } : { title: `${CURRENCY_LABEL[resource]}. ${CURRENCY_ROLE[resource]}` }) },
      ...(cash && onMoney ? { onClick: onMoney } : {}),
    }, currencyIcon(resource), text, ...(cash ? [] : [el('span', { class: 'nrl-resource-label', text: CURRENCY_LABEL[resource] })]));
    slots[resource] = slot;
    counters.set(resource, { text });
    strip.append(slot);
  }
  mount(strip);
  const untrack = trackChromeInset(strip, HUD_INSET_VAR, { observeFirst: true });
  let settlement: Record<Resource, number> | undefined;

  function write(resource: Resource, value: number): void {
    const counter = counters.get(resource)!;
    counter.shown = value;
    counter.text.textContent = resource === 'cash' ? fmtMoney(value) : String(value);
    if (resource === 'cash' && value < 0) counter.text.append(' ', el('span', { class: 'nrl-hud-debt', text: 'in debt' }));
  }

  function count(resource: Resource, to: number, instant: boolean): void {
    const counter = counters.get(resource)!;
    if (to === counter.target && !instant) return;
    if (counter.frame !== undefined) cancelAnimationFrame(counter.frame);
    counter.frame = undefined;
    counter.target = to;
    const from = counter.shown;
    if (instant || from === undefined || from === to || typeof requestAnimationFrame !== 'function'
        || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      write(resource, to);
      return;
    }
    const start = performance.now();
    const step = (now: number): void => {
      const progress = Math.min(1, Math.max(0, (now - start) / WEEK_START_MOTION.count));
      write(resource, Math.round(from + (to - from) * progress));
      counter.frame = progress < 1 ? requestAnimationFrame(step) : undefined;
    };
    counter.frame = requestAnimationFrame(step);
  }

  const balance = (s: GameState, key: Resource): number => key === 'cash' ? s.money : s.clubLoop[key];

  return {
    slots,
    setMode(cardWeek) { for (const key of LOOP_CURRENCIES) slots[key].hidden = cardWeek; },
    set(resource, value, instant = false) { if (instant || !settlement) count(resource, value, instant); },
    syncCurrencies(state, instant = false) {
      if (instant || !settlement) for (const key of LOOP_CURRENCIES) count(key, state.clubLoop[key], instant);
    },
    playing: () => settlement !== undefined,
    stage(state, earned) {
      const final = {} as Record<Resource, number>;
      for (const key of RESOURCES) {
        const end = final[key] = balance(state, key);
        const before = end - earned[key];
        const visible = counters.get(key)!.target ?? end;
        // A sheet can delay the receipt. If it already showed the credit, or
        // the coach spent it, keep that displayed balance through the flights.
        const start = Math.min(Math.max(visible, Math.min(before, end)), Math.max(before, end));
        count(key, key === 'cash' ? start : Math.max(0, start), true);
      }
      settlement = final;
    },
    add(resource, amount) {
      if (!settlement) return;
      const end = settlement[resource];
      const next = counters.get(resource)!.target! + amount;
      count(resource, amount < 0 ? Math.max(end, next) : Math.min(end, next), false);
    },
    finish(state) {
      settlement = undefined;
      for (const key of RESOURCES) count(key, balance(state, key), true);
    },
    destroy() {
      for (const { frame } of counters.values()) if (frame !== undefined) cancelAnimationFrame(frame);
      untrack();
      strip.remove();
    },
  };
}
