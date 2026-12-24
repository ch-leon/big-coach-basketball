// src/match/hoops/highlights/watch.ts — how the match is watched: all of it, its
// highlights, or just the result. DOM-free. The Runner still plays every tick, in order,
// from the same seed: between two clips it is run ahead unseen, so the score, the fouls
// and the legs are right wherever it cuts to, and full time is the same full time.
import type { Runner } from '../../core/engine';
import type { HoopsSnapshot } from '../snapshot';
import { clipAt, cutFrom, pickMoments, type Clip } from './moments';
import type { MatchRecord } from './record';

export type WatchMode = 'full' | 'highlights' | 'result';

/** What it needs of the lab: the match on screen, and the same match played out. */
export interface Watched {
  runner: Runner<HoopsSnapshot>;
  record(): MatchRecord;
}

export class Watch {
  private _mode: WatchMode = 'full';
  private on: Watched | null = null;
  private clips: Clip[] | null = null;
  private _skipping = false;

  /** `onCut` is called as the picture jumps from one clip to another, `onResult` each time only the result is asked for. */
  constructor(private readonly onCut: () => void = () => {}, private readonly onResult: () => void = () => {}) {}

  /** The tick being played is one nobody sees: whatever talks over the match reads it and says nothing. */
  get skipping(): boolean {
    return this._skipping;
  }

  get mode(): WatchMode {
    return this._mode;
  }

  /** `3 of 12` while a reel is on; empty otherwise. */
  get progress(): string {
    if (this._mode !== 'highlights' || !this.clips || !this.on) return '';
    return `${Math.max(1, clipAt(this.clips, this.on.runner.tick))} of ${this.clips.length}`;
  }

  /** What is on screen is no match, so there is one way to watch it. */
  get off(): boolean {
    return !this.on;
  }

  /**
   * A new match on screen, or null for the dunk reel, which has no moments to pick and no
   * end. The way of watching carries over, except to a moment someone asked to see.
   */
  open(on: Watched | null): void {
    this.on = on;
    this.clips = null;
    if (!on) return;
    if (on.runner.tick > 0) this._mode = 'full';
    else if (this._mode !== 'full') this.choose(this._mode);
  }

  /** Watch it this way from here, or from the tip if it is already over. */
  choose(mode: WatchMode): void {
    const r = this.on?.runner;
    if (!r) return;
    this._mode = mode;
    if (mode === 'result') {
      this.runTo(Infinity);
      this.onResult();
      return;
    }
    if (r.finished) {
      r.seek(0);
      r.play();
    }
    if (mode === 'highlights') {
      this.clips ??= pickMoments(this.on!.record());
      r.play();
      this.frame();
    }
  }

  /** Once a frame, after it is drawn and heard: past the end of a clip, cut to the next. */
  frame(): void {
    const r = this.on?.runner;
    if (!r?.playing) return;
    // Play at full time has nothing to play: the choice stands.
    if (r.finished) {
      r.pause();
      return;
    }
    // Wound back and set going after the result: it is being watched after all.
    if (this._mode === 'result') this._mode = 'full';
    if (this._mode !== 'highlights' || !this.clips) return;
    const to = cutFrom(this.clips, r.tick);
    if (to === null) return;
    this.runTo(to);
    r.play();
    this.onCut();
  }

  /** Forward to `tick` unseen: no pop-ups, no sound, and no slow motion left over. */
  private runTo(tick: number): void {
    const r = this.on!.runner;
    this._skipping = true;
    if (!r.finished && r.tick < tick) r.skipUntil((s) => s.tick >= tick);
    this._skipping = false;
    r.endBeat();
  }
}
