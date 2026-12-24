// src/match/hoops/highlights/bar.ts — the panel's row for how to watch: Full match,
// Highlights or Result only. While the highlights are on, their button counts the clips,
// so the row stays one line on a phone either way up. Thin: the state is Watch's.
import { button, el } from '../../../ui/dom';
import type { Watch, WatchMode } from './watch';

const NAMES: Readonly<Record<WatchMode, string>> = { full: 'Full match', highlights: 'Highlights', result: 'Result only' };

/** Why the reel has stopped, on its button. */
const WAITING = { break: 'Your call?', run: 'Stop the run?' } as const;

export class WatchBar {
  readonly root: HTMLElement;
  private readonly buttons: [WatchMode, HTMLButtonElement][];

  constructor(private readonly watch: Watch) {
    this.buttons = (Object.keys(NAMES) as WatchMode[]).map((mode) => [mode, button(NAMES[mode], () => {
      watch.choose(mode);
      this.sync();
    }, { class: 'hl-btn' })]);
    this.root = el('div', { class: 'hl-row', attrs: { role: 'group', 'aria-label': 'How to watch' } }, ...this.buttons.map(([, b]) => b));
    this.root.style.flexWrap = 'nowrap';
    for (const [, b] of this.buttons) Object.assign(b.style, { flex: '1 1 auto', padding: '2px 4px', fontSize: '0.85em', letterSpacing: '0', textTransform: 'none', whiteSpace: 'nowrap' });
    this.sync();
  }

  sync(): void {
    const { mode, progress, off, waiting } = this.watch;
    for (const [m, b] of this.buttons) {
      b.disabled = off;
      b.toggleAttribute('data-active', !off && m === mode);
      b.setAttribute('aria-pressed', String(!off && m === mode));
      const text = m === 'highlights' && waiting ? WAITING[waiting] : m === 'highlights' && progress ? `Clip ${progress}` : NAMES[m];
      if (b.textContent === text) continue;
      b.textContent = text;
      b.setAttribute('aria-label', text === NAMES[m] ? text : `${NAMES[m]}: ${text}`);
    }
  }
}
