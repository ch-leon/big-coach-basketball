// src/match/hoops/sound/cues.ts — what the match sounds like, decided without making a
// sound. Each frame the booth takes down what the picture shows (`hear`), and `cuesBetween`
// says which sounds fall due between one frame and the next: from the picture for what is
// drawn (the ball meeting the floor, reaching a hand, shoes), from the event history and
// the clock for the rest. `crowdLevel` says how loud the stands are. Pure: no audio, no
// Phaser, no dice, so whole matches are tested in node.
//
// It only reads the match. An event kind it doesn't know makes no sound.
import { TICK_S } from '../../core/engine';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { ANIM, type Moments } from '../view/anim';
import { dunking, type HoopsAnim } from '../view/art/hooper/picture';
import type { Stage } from '../view/stage';

export type SoundName = 'bounce' | 'land' | 'pass' | 'catch' | 'slap' | 'net' | 'rim' | 'board' | 'dunk' | 'squeak' | 'whistle' | 'shotBuzzer' | 'buzzer';

/** One sound due now. */
export interface Cue {
  name: SoundName;
  /** Multiplies the sound's own level. */
  gain: number;
  /** Seconds to wait before it starts, in real time (a whistle after the buzzer). */
  delay: number;
}

/**
 * The events the officials blow a whistle for as they happen. A new kind of stoppage goes
 * here (a timeout). A turnover is its own case below: a steal is played on.
 */
export const WHISTLED: ReadonlySet<string> = new Set(['quarter-start', 'foul', 'timeout']);

/** What decides when a sound is made and how loud. The sounds themselves are in presets.ts. */
export const SOUND = {
  /** A dribble meets the floor half way through its cycle (`bounce` in art/hooper/poses.ts). */
  floorAt: 0.5,
  /** A dribble's level standing, and on the move. */
  bounce: { still: 0.65, moving: 0.95 },
  /** Shoes: over this speed, m/s, a man who loses or turns `cut` m/s against his pace of `lag` seconds ago squeaks, and not again for `rest` seconds. About one every two and a half seconds of a match. */
  squeak: { from: 3.4, cut: 2.4, lag: 0.2, rest: 1.2 },
  /** No body moves faster than this, m/s: one who seems to was put somewhere else. */
  fastest: 12,
  /** The whistle follows the shot-clock buzzer by this long. */
  whistleAfter: 0.4,
  /** At this speed and over, the small sounds go: the match is being skimmed. */
  skim: { squeak: 2, pass: 2, catch: 4, land: 4 } as Readonly<Partial<Record<SoundName, number>>>,
  /** The stands, 0 to 1. */
  crowd: {
    calm: 0.2,
    interval: 0.14,
    /** A shot in the air. */
    shot: 0.05,
    /** A basket or a steal, by whose it is: this is the home side's court. */
    make: { home: 0.55, away: 0.3 },
    steal: { home: 0.36, away: 0.18 },
    /** More for a three, and for a basket on a fast break. */
    three: 0.1,
    /** A free throw going in is this much of a basket. */
    free: 0.4,
    fast: 0.1,
    /** A close finish: within `margin` points in the last `last` seconds of the match, up to this much more as the time goes. */
    close: 0.3,
    margin: 5,
    last: 45,
    /** Full time: the winner's roar, or a tie's, held then gone, in seconds. */
    end: { home: 1, away: 0.6, tie: 0.5, hold: 3, fade: 4 },
  },
} as const;

/** One man as heard. */
interface Feet {
  anim: HoopsAnim;
  /** His cycle: the dribble's, when he is dribbling. */
  cycle: number;
  /** Where he is, metres, his velocity, and the velocity he had a moment ago. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  lx: number;
  ly: number;
  /** When his shoes last squeaked, ticks. */
  squeaked: number;
}

/** What one frame of the picture has in it to hear. */
export interface Heard {
  /** The time on screen, in ticks. */
  time: number;
  /** What is going on in the picture. */
  snap: HoopsSnapshot;
  /** Who has the ball in the picture, or -1. */
  by: number;
  feet: Feet[];
}

/** The runner's two snapshots and the stage that shows them. */
export interface Picture {
  prev: HoopsSnapshot;
  cur: HoopsSnapshot;
  stage: Stage;
}

/** Take down this frame. `was` is the one before it, or null at the start and after a jump. */
export function hear(p: Picture, was: Heard | null): Heard {
  const { prev, cur, stage } = p;
  // No tick follows full time, so the picture stops short of the last one; it is heard to its end.
  const time = cur.finished ? cur.tick : stage.ctx.time;
  const u = cur.tick > prev.tick ? (time - prev.tick) / (cur.tick - prev.tick) : 1;
  const dt = was ? (time - was.time) * TICK_S : 0;
  const keep = Math.exp(-dt / SOUND.squeak.lag);
  const feet = stage.bodies.map((b, i): Feet => {
    const a = prev.players[i]!.at;
    const c = cur.players[i]!.at;
    const x = a.x + (c.x - a.x) * u;
    const y = a.y + (c.y - a.y) * u;
    const f = was?.feet[i];
    const man: Feet = { anim: b.picture.anim, cycle: b.motion.cycle, x, y, vx: 0, vy: 0, lx: 0, ly: 0, squeaked: f?.squeaked ?? -Infinity };
    if (!f) return man;
    // While the time stands still (a pause) he keeps the pace he had.
    const vx = dt > 0 ? (x - f.x) / dt : f.vx;
    const vy = dt > 0 ? (y - f.y) / dt : f.vy;
    if (dt < 0 || Math.hypot(vx, vy) > SOUND.fastest) return man;
    man.vx = vx;
    man.vy = vy;
    man.lx = vx + (f.lx - vx) * keep;
    man.ly = vy + (f.ly - vy) * keep;
    return man;
  });
  return { time, snap: cur.finished ? cur : stage.ctx.snap, by: stage.ball.by, feet };
}

/**
 * The sounds due after `was` and up to `now`, into `out`. `history` is every event so far,
 * oldest first; one counts when the picture reaches its tick, as the net's swish does.
 * It marks the shoes that squeaked in `now`.
 */
export function cuesBetween(was: Heard, now: Heard, history: readonly HoopsEvent[], out: Cue[] = []): Cue[] {
  out.length = 0;
  if (now.time <= was.time) return out;
  const add = (name: SoundName, gain = 1, delay = 0): void => {
    // One blast a frame: a charge is a foul and a turnover on the same tick.
    if (name !== 'whistle' || !out.some((c) => c.name === 'whistle')) out.push({ name, gain, delay });
  };

  let first = history.length;
  while (first > 0 && history[first - 1]!.tick > was.time) first--;
  let stolen = false;
  for (let k = first; k < history.length; k++) {
    const e = history[k]!;
    if (e.tick > now.time) break;
    if (e.kind === 'steal') stolen = true;
    eventCues(e, was, now, history, add);
  }

  // The horn goes when the time does, not when a shot in the air has come down.
  if (was.snap.clock.game > 0 && now.snap.clock.game <= 0) add('buzzer');

  hands(was, now, stolen, add);

  now.feet.forEach((f, i) => {
    const o = was.feet[i];
    if (!o) return;
    if (f.anim === 'dribble' && o.anim === 'dribble' && Math.floor(f.cycle - SOUND.floorAt) > Math.floor(o.cycle - SOUND.floorAt)) {
      add('bounce', Math.hypot(f.vx, f.vy) > ANIM.runSpeed ? SOUND.bounce.moving : SOUND.bounce.still);
    }
    const hard = cutOf(f);
    if (hard > 0 && (now.time - f.squeaked) * TICK_S >= SOUND.squeak.rest) {
      f.squeaked = now.time;
      add('squeak', Math.min(1, 0.5 + hard / 2));
    }
  });
  return out;
}

type Add = (name: SoundName, gain?: number, delay?: number) => void;

function eventCues(e: HoopsEvent, was: Heard, now: Heard, history: readonly HoopsEvent[], add: Add): void {
  if (WHISTLED.has(e.kind)) return add('whistle');
  switch (e.kind) {
    case 'make':
      // Slammed, or off the glass from close in, or nothing but net.
      // (Full time puts everyone in his last pose at once, so a dunk at the horn is seen on the frame before.)
      if (e.zone === 'rim') {
        const i = e.player ?? -1;
        add(dunking(now.feet[i]?.anim ?? 'idle') || dunking(was.feet[i]?.anim ?? 'idle') ? 'dunk' : 'board', e.fast ? 1 : 0.7);
      }
      return add('net', e.points === 3 ? 1 : 0.85);
    case 'miss':
      if (e.zone === 'rim' || e.zone === 'heave') add('board');
      return add('rim');
    case 'turnover':
      // Picked off or stripped, and they play on; anything else is a dead ball.
      if (history.some((o) => o.kind === 'steal' && o.tick === e.tick)) return;
      if (e.detail === 'shot-clock') add('shotBuzzer');
      return add('whistle', 1, e.detail === 'shot-clock' ? SOUND.whistleAfter : 0);
    default:
      return;
  }
}

/** The ball leaving a hand for a pass, reaching one, knocked away, or left to hit the floor. */
function hands(was: Heard, now: Heard, stolen: boolean, add: Add): void {
  const a = was.snap.ball;
  const b = now.snap.ball;
  if (stolen) add('slap');
  else if (now.by >= 0 && now.by !== was.by) add('catch');
  else if (a.kind === 'pass' && b.kind === 'loose' && now.snap.phase === 'loose') add('slap', 0.8);
  if (was.by >= 0 && now.by < 0 && b.kind === 'pass') add('pass');
  if (b.kind === 'loose' && now.by < 0) {
    const down = b.t0 + b.ticks;
    if (was.time < down && now.time >= down) add('land');
  }
}

/** How much harder than a squeak needs a man is braking or turning, m/s; 0 when he isn't. Setting off is quiet. */
function cutOf(f: Feet): number {
  const pace = Math.hypot(f.lx, f.ly);
  if (pace < SOUND.squeak.from) return 0;
  const dx = f.vx - f.lx;
  const dy = f.vy - f.ly;
  const along = (dx * f.lx + dy * f.ly) / pace;
  const across = Math.abs(dx * f.ly - dy * f.lx) / pace;
  return Math.max(0, Math.hypot(Math.min(0, along), across) - SOUND.squeak.cut);
}

/** Whether a sound is still worth making with the match at `speed`. */
export const audibleAt = (name: SoundName, speed: number): boolean => speed < (SOUND.skim[name] ?? Infinity);

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** How loud the stands are, 0 to 1, at `time` ticks. */
export function crowdLevel(s: HoopsSnapshot, m: Moments, time: number): number {
  const c = SOUND.crowd;
  let level: number = s.phase === 'interval' || s.phase === 'timeout' ? c.interval : c.calm;
  const { quarter, quarters, game } = s.clock;
  if (quarter >= quarters && game < c.last && Math.abs(s.score.home - s.score.away) <= c.margin) level += c.close * (1 - game / c.last);
  if (s.ball.kind === 'shot') level += c.shot;
  // Up at once, then down to the murmur over as long as the picture's fans are on their feet.
  const cheer = (tick: number, s: number, up: number): number => {
    const t = (time - tick) * TICK_S;
    return t >= 0 && t < s ? up * (1 - (t / s) ** 2) : 0;
  };
  const make = m.makePoints === 1 ? c.make[m.makeSide] * c.free : c.make[m.makeSide] + (m.makePoints === 3 ? c.three : 0) + (m.makeFast ? c.fast : 0);
  level += Math.max(cheer(m.makeTick, ANIM.cheerMake, make), cheer(m.stealTick, ANIM.cheerSteal, c.steal[m.stealSide]));
  return clamp01(level);
}

/** The stands `s` seconds after full time: the winners' roar, then they go home. */
export function crowdAtEnd(score: HoopsSnapshot['score'], s: number): number {
  const e = SOUND.crowd.end;
  const won = score.home === score.away ? 'tie' : score.home > score.away ? 'home' : 'away';
  return e[won] * (1 - clamp01((s - e.hold) / e.fade));
}
