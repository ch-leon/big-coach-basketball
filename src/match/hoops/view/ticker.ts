// src/match/hoops/view/ticker.ts — the commentary strip: one line along the foot of the court
// window. What it says is words/commentary.ts's; which of it is up at the speed being played
// is tickerModel, pure; the rest is the DOM. It sits under the full-time card and takes no taps.
import { el, mount } from '../../../ui/dom';
import type { Call } from '../words/commentary';
import type { HoopsLayout } from './layout';

export interface TickerModel {
  text: string;
  big: boolean;
}

/** From this speed up only the baskets and bigger are shown: the rest would go by unread. */
const SKIM_SPEED = 2;
const BIG = 3;

/** The line to show at `speed`, or null before anything has been said. */
export function tickerModel(calls: readonly Call[], speed: number): TickerModel | null {
  const least = speed >= SKIM_SPEED ? 2 : 0;
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i]!;
    if (c.weight >= least) return { text: c.text, big: c.weight >= BIG };
  }
  return null;
}

/** The strip's height, CSS px. It is always one row. */
export const TICKER_H = 30;

/** The layout with the court window ending at the top of the strip: for whatever else is laid along the foot of it. */
export const aboveTicker = (l: HoopsLayout): HoopsLayout => ({ ...l, court: { ...l.court, h: l.court.h - TICKER_H } });

const STYLE_ID = 'hoops-ticker-styles';

export class Ticker {
  private readonly root = el('div', { class: 'ht-strip', attrs: { role: 'status', 'aria-label': 'Commentary' } });
  private last: string | null = null;

  constructor() {
    ensureStyles();
    this.root.hidden = true;
    mount(this.root);
  }

  /** Along the bottom of the court window. */
  place(l: HoopsLayout): void {
    const s = this.root.style;
    s.left = `${l.court.x}px`;
    s.width = `${l.court.w}px`;
    s.bottom = `${l.vp.h - l.court.y - l.court.h}px`;
    // Upright, the longest line only just fits across: the small print's size.
    s.fontSize = `${l.orientation === 'portrait' ? l.hintPx : l.panelPx}px`;
  }

  sync(calls: readonly Call[], speed: number): void {
    const m = tickerModel(calls, speed);
    const text = m?.text ?? '';
    if (text === this.last) return;
    this.last = text;
    this.root.hidden = !m;
    this.root.textContent = text;
    this.root.toggleAttribute('data-big', !!m?.big);
  }

  destroy(): void {
    this.root.remove();
  }
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.ht-strip {
  position: fixed; box-sizing: border-box; z-index: 31; pointer-events: none; padding: 5px 6px; height: ${TICKER_H}px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  background: rgba(13, 18, 34, 0.88); color: #fff; font: 600 13px/18px sans-serif; text-align: center; border-top: 2px solid #2c3a66;
}
.ht-strip[hidden] { display: none; }
.ht-strip[data-big] { color: #ffe14d; border-top-color: #ffe14d; }`;
  document.head.appendChild(style);
}
