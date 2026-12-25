// src/match/hoops/highlights/watch.ts — how the match is watched: all of it, its
// highlights, or just the result. DOM-free. The Runner still plays every tick, in order,
// from the same seed: between two clips it is run ahead unseen, so the score, the fouls
// and the legs are right wherever it cuts to, and full time is the same full time. Where there is a
// coach to make calls the reel stops for him, and a call he makes cuts the rest of it again.
import type { Runner } from '../../core/engine';
import type { HoopsSnapshot } from '../snapshot';
import type { Side } from '../court';
import { clipAt, cutFrom, followCall, pickMoments, stopsOf, type Clip, type Stop } from './moments';
import type { MatchRecord } from './record';

export type WatchMode = 'full' | 'highlights' | 'result';

/** What it needs of the lab: the match on screen, and the same match played out. */
export interface Watched {
  runner: Runner<HoopsSnapshot>;
  record(): MatchRecord;
  /** The side whose coach is watching, if he can make calls. */
  side?: Side | undefined;
}

export class Watch {
  private _mode: WatchMode = 'full';
  private on: Watched | null = null;
  private clips: Clip[] | null = null;
  private stops: Stop[] = [];
  /** The last stop made, or where the reel was picked up: those up to here are behind it. */
  private stopped = 0;
  /** When he made the calls the reel has not been cut for yet. */
  private calledAt: number | null = null;
  private held: Stop['why'] | null = null;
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

  /** Why the reel is waiting for the coach, or null while it runs. */
  get waiting(): Stop['why'] | null {
    return this._mode === 'highlights' && this.on && !this.on.runner.playing ? this.held : null;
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
    this.calledAt = null;
    this.held = null;
    if (!on) return;
    if (on.runner.tick > 0) this._mode = 'full';
    else if (this._mode !== 'full') this.choose(this._mode);
  }

  /** Watch it this way from here, or from the tip if it is already over. A stop up to `again` ticks back is made again. */
  choose(mode: WatchMode, again = 0): void {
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
      if (!this.clips) this.cut();
      else if (this.calledAt !== null) this.cut(this.calledAt);
      this.stopped = r.tick - again;
      r.play();
      this.frame();
    }
  }

  /**
   * The coach has made a call: what is left of the match is a new one, so the reel is cut again from
   * here, his call first. It is cut as the match goes on, since that plays the match out: a second
   * change while it stands still costs nothing more.
   */
  called(): void {
    if (this._mode === 'highlights' && this.clips && this.on) this.calledAt = this.on.runner.tick;
    else this.clips = null;
  }

  private cut(from?: number): void {
    this.calledAt = null;
    const m = this.on!.record();
    this.clips = pickMoments(m, from === undefined ? [] : [followCall(m, from)]);
    this.stops = this.on!.side ? stopsOf(m, this.on!.side) : [];
  }

  /** Once a frame, after it is drawn and heard: past the end of a clip, cut to the next; at a stop, wait for the coach. */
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
    if (this.calledAt !== null) this.cut(this.calledAt);
    const to = cutFrom(this.clips, r.tick);
    // Wound back: what was behind it is ahead again.
    this.stopped = Math.min(this.stopped, r.tick);
    this.held = null;
    const stop = this.stops.find((s) => s.tick > this.stopped);
    const cut = to !== null && (!stop || stop.tick > r.tick);
    const unseen = cut && stop !== undefined && stop.tick < to;
    if (cut) {
      this.runTo(unseen ? stop.tick : to);
      this.onCut();
    }
    if (stop && (unseen || stop.tick <= r.tick)) {
      this.stopped = stop.tick;
      this.held = stop.why;
      r.pause();
    } else if (cut) r.play();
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
