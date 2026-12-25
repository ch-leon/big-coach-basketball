// src/match/hoops/view/show/choreo.ts — a dunk from take-off to strut: how high he is, how
// far over to the ring, which way round and which way up, picture by picture. The flight
// is told in shares of itself (0 as he leaves the floor, 1 as the sim scores it), what
// comes after in seconds since. `paceOf` says how slowly the match should be played
// through it, and `focusOf` how far the camera leans in. Pure, and it only moves the
// picture: the sim's shot takes as long as it ever did.
import { FRAMES, type HoopsAnim, type View } from '../art/hooper/picture';
import { STYLES, type DunkStyle } from './styles';

/** Seconds of match time after the basket, and metres. */
export const SHOW = {
  /** He hangs off the ring until `hang`, is on the floor at `land`, up at `up`, struts until `strut` and has caught up with the play by `back`. */
  hang: 0.5,
  land: 0.66,
  up: 0.82,
  strut: 1.75,
  back: 2.2,
  strutFps: 6,
  /** How high a man gets for a lob, and from where in the pass he is on his way up. */
  lob: 4.5,
  lobFrom: 0.45,
  /** The catch comes this far through a lob's flight, and he has come this far over to the ring by then. */
  lobCaught: 0.42,
  lobOver: 0.35,
  /** The arc of a lob over a straight line, metres. */
  lobArc: 1.6,
  /** He is at the top by `top` of the flight, over the ring by `over`, and comes down on it from `slam`. */
  top: 0.34,
  over: 0.92,
  slam: 0.74,
  /** Degrees he leans back on the way up, and into it on the way down. */
  leanBack: 14,
  leanIn: 12,
  /** The man underneath: in the air until `beaten` of the flight, then ducking; on his backside for `floored` s, and back with the play by `mended`. */
  beaten: 0.34,
  floored: 0.85,
  mended: 1.25,
  /** And pushed this far, metres. */
  shove: 0.7,
  /** A dunk that comes off the ring: he drops off it by `drop`, sits there until `sat`, is up with his hands on his knees until `rueful`, and gone by `slunk`. */
  drop: 0.34,
  sat: 1.15,
  rueful: 1.9,
  slunk: 2.2,
  /** The slowest the match is played as he hangs in the air, by how big a moment it is; through the catch of a lob; and on the ring. */
  slow: [0.42, 0.34, 0.28],
  slowLob: 0.5,
  slowRing: 0.55,
} as const;

/** Where a show has got to. */
export interface Show {
  /** Going up for a lob, gathering it in the air, on the way to the ring, after the basket, or after it came off the ring instead. */
  part: 'lob' | 'catch' | 'air' | 'after' | 'flop';
  who: number;
  style: DunkStyle;
  oop: boolean;
  /** Through the flight, 0..1 (1 once it is in), and seconds since the basket (negative before it). */
  a: number;
  s: number;
}

/** What the choreography sets of a picture. */
export interface Move {
  anim: HoopsAnim;
  frame: number;
  lift: number;
  toRim: number;
  /** How far down onto the ring he has come, 0..1. */
  slam: number;
  /** Sixths of a turn on his axis, and degrees head over heels. */
  yaw: number;
  roll: number;
  /** Turned this way whatever he is doing. */
  view: View | null;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number): number => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};

/** The way he has turned by `a` of the flight. */
export function yawAt(style: DunkStyle, a: number, oop = false): number {
  const spec = STYLES[style];
  return spec.yaw ? Math.round(spec.yaw * smooth(turned(style, a, oop))) : 0;
}
function turned(style: DunkStyle, a: number, oop: boolean): number {
  const [from, to] = STYLES[style].turn ?? [0, 1];
  // Off a lob there is no turning until he has it.
  const [f, t] = oop ? [Math.max(from, SHOW.lobCaught + 0.02), Math.max(to, 0.72)] : [from, to];
  return clamp01((a - f) / (t - f));
}

/** In the air with it, `a` of the way, having left the floor at `from` metres. */
export function inFlight(style: DunkStyle, a: number, from: number, oop: boolean, out: Move): void {
  const spec = STYLES[style];
  out.anim = spec.anim;
  out.frame = 0;
  for (const [at, frame] of spec.reel) if (a >= at) out.frame = frame;
  const start = oop ? SHOW.lob : from;
  const rise = oop ? smooth((a - SHOW.lobCaught) / 0.25) : 1 - (1 - clamp01(a / SHOW.top)) ** 2.4;
  // He never quite stops going up until he comes down.
  const still = smooth((a - 0.2) / (SHOW.slam - 0.2));
  out.lift = start + (spec.apex - start) * rise * (0.88 + 0.12 * still);
  out.toRim = oop ? SHOW.lobOver + (1 - SHOW.lobOver) * smooth((a - SHOW.lobCaught) / (SHOW.over - SHOW.lobCaught)) : smooth(a / SHOW.over);
  out.slam = clamp01((a - SHOW.slam) / (0.965 - SHOW.slam)) ** 1.8;
  out.yaw = yawAt(style, a, oop);
  // Head over heels, or only leaning back as he goes up and into it as he comes down.
  if (spec.roll) out.roll = (360 * spec.roll * smooth(turned(style, a, oop))) % 360;
  else out.roll = a > 0.95 ? 0 : -SHOW.leanBack * smooth(a / 0.3) + (SHOW.leanBack + SHOW.leanIn) * smooth((a - 0.3) / 0.5) - SHOW.leanIn * smooth((a - 0.86) / 0.09);
}

/** On the ring, off it, and what he has to say about it, `s` seconds after. `cycle` is his running, for the way back. */
export function afterwards(style: DunkStyle, oop: boolean, s: number, tick: number, cycle: number, out: Move): void {
  const spec = STYLES[style];
  out.toRim = 1;
  out.anim = 'dunkHang';
  if (s < SHOW.hang) {
    out.frame = s < 0.06 ? 0 : s < 0.2 ? 1 : s < 0.27 ? 2 : s < 0.42 ? 3 : 4;
    out.slam = 1;
    out.yaw = yawAt(style, 1, oop) % 6;
    // (A reverse comes round to the ring as he swings.)
    if (spec.yaw === 3 && s >= 0.2) out.yaw = 0;
    return;
  }
  out.slam = 1 - clamp01((s - SHOW.hang) / (SHOW.land - SHOW.hang)) ** 2;
  if (s < SHOW.up) {
    out.frame = s < SHOW.land ? 5 : s < (SHOW.land + SHOW.up) / 2 + 0.02 ? 6 : 7;
    return;
  }
  if (s < SHOW.strut) {
    // To the camera. Off a lob he points out the man who threw it.
    const act = oop ? 2 : [0, 1, 3][tick % 3]!;
    out.anim = 'swagger';
    out.frame = act * 2 + (Math.floor((s - SHOW.up) * SHOW.strutFps) % 2);
    out.view = 'front';
    return;
  }
  out.anim = 'run';
  out.frame = Math.floor((cycle - Math.floor(cycle)) * FRAMES.run) % FRAMES.run;
  out.toRim = 1 - smooth((s - SHOW.strut) / (SHOW.back - SHOW.strut));
}

/** Off the ring without it, `s` seconds after: down on his backside, up again, and nothing to say about it. */
export function flopped(s: number, out: Move): void {
  out.toRim = 1 - smooth((s - SHOW.rueful) / (SHOW.slunk - SHOW.rueful));
  out.slam = 1 - clamp01(s / SHOW.drop) ** 2;
  if (s < SHOW.sat) {
    out.anim = 'floored';
    out.frame = s < SHOW.drop ? 0 : s > SHOW.sat - 0.16 ? 3 : 1 + (Math.floor(s * 5) % 2);
    return;
  }
  out.anim = 'spent';
  out.frame = Math.floor(s * 2.6) % FRAMES.spent;
  out.view = 'front';
}

/** Up from 0 at `a` to 1 at `b`, held to `c`, and back to 0 at `d`. */
const hill = (v: number, a: number, b: number, c: number, d: number): number => smooth((v - a) / (b - a)) * (1 - smooth((v - c) / (d - c)));

/** How fast to play the match through a show, 0..1 of real time. */
export function paceOf(w: Show): number {
  const big = STYLES[w.style].big;
  if (w.part === 'flop') return 1;
  if (w.part === 'after') return SHOW.slowRing + (1 - SHOW.slowRing) * smooth((w.s - 0.25) / 0.25);
  if (w.part === 'catch') return SHOW.slowLob;
  if (w.part === 'lob') return 1 - (1 - SHOW.slowLob) * smooth((w.a - 0.7) / 0.3);
  const slow = SHOW.slow[big - 1]!;
  const h = w.oop ? 1 - smooth((w.a - 0.4) / 0.2) : hill(w.a, 0.2, 0.34, 0.66, 0.76);
  return 1 - (1 - slow) * h;
}

/** How far the camera leans in on it, 0..1. */
export function focusOf(w: Show): number {
  if (w.part === 'flop') return w.s < 0.2 ? 1 : 0;
  if (w.part === 'after') return w.s < SHOW.hang + 0.1 ? 1 : 0;
  if (w.part === 'lob') return w.a > 0.6 ? 0.6 : 0;
  return 1;
}

/** How far the ring is bent down, metres, `s` seconds after: under his weight, then springing. */
export function ringBend(s: number): number {
  if (s < 0 || s > 1.4) return 0;
  if (s < SHOW.hang) return 0.2 + 0.1 * Math.exp(-s * 14) * Math.cos(s * 60);
  const t = s - SHOW.hang;
  return 0.2 * Math.exp(-t * 6) * Math.cos(t * 38);
}
