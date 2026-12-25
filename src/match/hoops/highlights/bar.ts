// src/match/hoops/highlights/bar.ts — the panel's row for how to watch: Full match,
// Highlights or Result only. While the highlights are on, their button counts the clips,
// so the row stays one line on a phone either way up. Thin: the state is Watch's, or in a
// club match the scene's, which has a choice to show before the tip.
import { button, el } from '../../../ui/dom';
import type { Watch, WatchMode } from './watch';

const NAMES: Readonly<Record<WatchMode, string>> = { full: 'Full match', highlights: 'Highlights', result: 'Result only' };

/** Why the reel has stopped, on its button. */
const WAITING = { break: 'Your call?', run: 'Stop the run?' } as const;

/** Result only asks twice where it cannot be taken back: a second tap this soon does it, ms. */
const SURE_MS = 3000;

export interface WatchBarOptions {
  /** The buttons' class, and with it their look. */
  cls?: string;
  /** The match counts, so Result only takes two taps. */
  sure?: boolean;
}

export class WatchBar {
  readonly root: HTMLElement;
  private readonly buttons: [WatchMode, HTMLButtonElement][];
  private armed: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly watch: Pick<Watch, 'mode' | 'progress' | 'off' | 'waiting' | 'choose'>, { cls = 'hl-btn', sure = false }: WatchBarOptions = {}) {
    this.buttons = (Object.keys(NAMES) as WatchMode[]).map((mode) => [mode, button(NAMES[mode], () => {
      const ask = sure && mode === 'result' && this.armed === undefined;
      this.disarm();
      if (ask) this.armed = setTimeout(() => { this.disarm(); this.sync(); }, SURE_MS);
      else watch.choose(mode);
      this.sync();
    }, { class: cls })]);
    for (const [mode, b] of this.buttons) b.setAttribute('data-watch', mode);
    this.root = el('div', { class: 'hl-row', attrs: { role: 'group', 'aria-label': 'How to watch' } }, ...this.buttons.map(([, b]) => b));
    this.root.style.flexWrap = 'nowrap';
    // The club's panel dresses its own.
    if (cls === 'hl-btn') for (const [, b] of this.buttons) Object.assign(b.style, { flex: '1 1 auto', padding: '2px 4px', fontSize: '0.85em', letterSpacing: '0', textTransform: 'none', whiteSpace: 'nowrap' });
    this.sync();
  }

  private disarm(): void {
    clearTimeout(this.armed);
    this.armed = undefined;
  }

  destroy(): void {
    this.disarm();
    this.root.remove();
  }

  sync(): void {
    const { mode, progress, off, waiting } = this.watch;
    for (const [m, b] of this.buttons) {
      b.disabled = off;
      b.toggleAttribute('data-active', !off && m === mode);
      b.setAttribute('aria-pressed', String(!off && m === mode));
      const text = m === 'result' && this.armed !== undefined ? 'Tap again' : m === 'highlights' && waiting ? WAITING[waiting] : m === 'highlights' && progress ? `Clip ${progress}` : NAMES[m];
      if (b.textContent === text) continue;
      b.textContent = text;
      b.setAttribute('aria-label', text === NAMES[m] ? text : `${NAMES[m]}: ${text}`);
    }
  }
}
