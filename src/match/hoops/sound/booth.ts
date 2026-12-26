// src/match/hoops/sound/booth.ts — listens to the picture, frame by frame, and tells the
// player what to sound. It is on only while the match is played: a pause, a step, a seek
// or a scrub is silent, and what was sounding stops. Full time is let ring out.
import type { Runner } from '../../core/engine';
import type { HoopsSnapshot } from '../snapshot';
import { emptyMoments, readMoments } from '../view/anim';
import type { Stage } from '../view/stage';
import { audibleAt, crowdAtEnd, crowdLevel, cuesBetween, hear, type Cue, type Heard } from './cues';
import type { Speaker } from './player';

/** More ticks than this between two frames is a seek or a stall, not play (as the scene has it). */
const MOST_TICKS = 12;

export class SoundBooth {
  private was: Heard | null = null;
  /** The match was being played, and heard, last frame. */
  private live = false;
  /** Real seconds since full time was heard, or -1. */
  private ended = -1;
  private readonly moments = emptyMoments();
  private readonly cues: Cue[] = [];

  constructor(private readonly speaker: Speaker) {}

  /** A new match: nothing of the last one carries over. */
  reset(): void {
    this.quiet();
    this.was = null;
  }

  /** Once a frame, after the picture is made; `dt` real seconds after the last. */
  frame(runner: Runner<HoopsSnapshot>, stage: Stage | undefined, dt: number): void {
    const { prev, cur } = runner;
    // Not drawn yet, or still the picture of the match before.
    if (!stage?.ctx.snap || (stage.ctx.snap !== prev && stage.ctx.snap !== cur)) return this.reset();
    const was = this.was;
    const jumped = !was || cur.tick < Math.floor(was.time) || cur.tick - was.time > MOST_TICKS;
    const now = hear({ prev, cur, stage }, jumped ? null : was);
    this.was = now;
    if (jumped) return this.quiet();
    if (cur.finished) {
      if (this.live) this.ended = 0;
      else if (this.ended >= 0) this.ended += dt;
      if (this.live) this.sound(was, now, runner);
      this.live = false;
      if (this.ended < 0) return this.quiet();
      const level = crowdAtEnd(cur.score, this.ended);
      if (level > 0) this.speaker.crowd(level);
      else this.speaker.hush(); // Everyone has gone home.
      return;
    }
    if (!runner.playing) return this.quiet();
    this.sound(was, now, runner);
    this.live = true;
    readMoments(runner.history, now.time, this.moments, runner.cur.men, stage.dunks);
    this.speaker.crowd(crowdLevel(now.snap, this.moments, now.time));
  }

  private sound(was: Heard, now: Heard, runner: Runner<HoopsSnapshot>): void {
    for (const cue of cuesBetween(was, now, runner.history, this.cues)) if (audibleAt(cue.name, runner.speed)) this.speaker.play(cue);
  }

  private quiet(): void {
    this.live = false;
    this.ended = -1;
    this.speaker.hush();
  }
}
