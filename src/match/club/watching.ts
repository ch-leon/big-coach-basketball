// src/match/club/watching.ts — how the coach watches a club match, from the tip or from where he
// left it. DOM-free. Watch (hoops/highlights/watch.ts) does the watching; this adds what a match that
// counts needs: a choice made before the tip, one way off from it, and no way back once it is over.
import { TICK_S } from '../core/engine';
import type { Watch, Watched, WatchMode } from '../hoops/highlights/watch';

/** How a match opens until the coach picks another way. */
export const WATCH_FIRST: WatchMode = 'highlights';
/** Left within this of a stop, he comes back to it, ticks: a fast frame runs a little past one. */
const STOP_AGAIN = Math.round(2 / TICK_S);

export class ClubWatch {
  /** `chosen` hears each choice, to keep it. */
  constructor(private readonly watch: Watch, private readonly on: Watched, private want: WatchMode, private readonly chosen: (mode: WatchMode) => void) {
    watch.open(on);
  }

  /** The way he wants, though before the tip nothing is being watched yet. */
  get mode(): WatchMode { return this.want; }
  get progress(): string { return this.watch.progress; }
  get off(): boolean { return this.watch.off; }
  get waiting(): Watch['waiting'] { return this.watch.waiting; }

  /** Nothing has been played: the scout report is up, or he has put it away. */
  get atTip(): boolean {
    return this.on.runner.tick === 0 && !this.on.runner.playing;
  }

  /** What play does now, on its button. */
  get go(): 'Play' | 'Play on' | 'Result' {
    return this.waiting ? 'Play on' : this.atTip && this.want === 'result' ? 'Result' : 'Play';
  }

  /** The panel's row. Before the tip a tap is only a choice, but for the result, which needs no tip. */
  choose(mode: WatchMode): void {
    if (this.on.runner.finished && mode !== 'result') return;
    const tip = this.atTip;
    this.want = mode;
    this.chosen(mode);
    if (!tip || mode === 'result') this.start();
  }

  /** Off it goes, watched the way he wants. */
  start(): void {
    const { runner } = this.on;
    if (runner.finished && this.want !== 'result') return;
    this.watch.choose(this.want);
    if (this.want === 'full') runner.play();
  }

  /** The play button. */
  toggle(): void {
    if (this.atTip) this.start();
    else this.on.runner.toggle();
  }

  /** On from a call. Made at the tip by a coach who only wants the result, it waits for him to ask for that. */
  playOn(): void {
    if (!this.atTip) this.on.runner.play();
    else if (this.want !== 'result') this.start();
  }

  /** Picked up where he left it, at the stop he left it on. Over, it stays over; part played, it is not finished unseen. */
  resume(): void {
    const { runner } = this.on;
    if (runner.finished) return;
    if (this.want === 'result') this.want = WATCH_FIRST;
    if (this.want === 'highlights') this.watch.choose('highlights', STOP_AGAIN);
    else this.start();
  }
}
