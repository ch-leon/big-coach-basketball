// src/match/hoops/highlights/bar.ts — the panel's row for how to watch: Full match,
// Highlights or Result only, and which clip is on. Thin: the state is Watch's.
import { button, el } from '../../../ui/dom';
import type { Watch, WatchMode } from './watch';

const NAMES: Readonly<Record<WatchMode, string>> = { full: 'Full match', highlights: 'Highlights', result: 'Result only' };

export class WatchBar {
  readonly root: HTMLElement;
  private readonly buttons: [WatchMode, HTMLButtonElement][];
  private readonly clip = el('span', { class: 'hl-readout', attrs: { title: 'Clip' } });

  constructor(private readonly watch: Watch) {
    this.buttons = (Object.keys(NAMES) as WatchMode[]).map((mode) => [mode, button(NAMES[mode], () => {
      watch.choose(mode);
      this.sync();
    }, { class: 'hl-btn' })]);
    this.root = el('div', { class: 'hl-row', attrs: { role: 'group', 'aria-label': 'How to watch' } }, ...this.buttons.map(([, b]) => b), this.clip);
    this.sync();
  }

  sync(): void {
    const { mode, progress } = this.watch;
    for (const [m, b] of this.buttons) {
      b.toggleAttribute('data-active', m === mode);
      b.setAttribute('aria-pressed', String(m === mode));
    }
    if (this.clip.textContent !== progress) this.clip.textContent = progress;
  }
}
