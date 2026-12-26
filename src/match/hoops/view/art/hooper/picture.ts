// src/match/hoops/view/art/hooper/picture.ts — what one drawn frame of a basketball
// player shows: his action, the frame of it, which way he is turned, whether his feet
// are moving and whether the ball is in his hands. The scene chooses it (anim.ts), the
// store keys on it and the pose is built from it.
export type ScreenAnim = 'brace' | 'roll' | 'protect' | 'trail' | 'drop' | 'switch' | 'hedge';
export type HoopsAnim = ScreenAnim | 'idle' | 'defend' | 'run' | 'dribble' | 'hold' | 'pass' | 'jumpShot' | 'layup' | 'dunk' | 'rebound' | 'contest' | 'steal' | 'celebrate'
  // The show (view/show/): dunks in the air, on the ring after, going up for a lob, what it does to the man underneath, and strutting.
  | 'dunkOne' | 'dunkTwo' | 'dunkMill' | 'dunkLegs' | 'dunkBack' | 'dunkHang' | 'lob' | 'cower' | 'floored' | 'swagger'
  // Tired legs, standing and running; along the lane for a free throw; and on the bench.
  | 'spent' | 'trudge' | 'lane' | 'seat';

const SCREEN_ACTIONS = new Set<HoopsAnim>(['brace', 'roll', 'protect', 'trail', 'drop', 'switch', 'hedge']);
export const screenAction = (anim: HoopsAnim): anim is ScreenAnim => SCREEN_ACTIONS.has(anim);

/** Is he dunking: on his way up with it, throwing it down or hanging off the ring? */
export const dunking = (anim: HoopsAnim): boolean => anim.startsWith('dunk');

/** Toward the camera (three-quarter), in profile, and away from it (three-quarter). */
export type View = 'front' | 'side' | 'back';
export const VIEWS: readonly View[] = ['front', 'side', 'back'];

export interface HooperPicture {
  anim: HoopsAnim;
  frame: number;
  view: View;
  /** Drawn facing left: mirrored, with the number lettered to read forwards. */
  left: boolean;
  /** Running legs under a dribble, sliding feet under a defensive stance. */
  moving: boolean;
  /** The ball is in his hands: painted between them, never on top of the fingers. */
  ball: boolean;
  /** Eyes shut for a moment. */
  blink?: boolean;
}

/**
 * Frames in each action. Loops wrap; the rest play through once and hold their last.
 * The run and the dribble take the rugby stride's twelve beats: a dribble bounces once
 * in the twelve, so the hand, the ball and the feet keep time.
 */
export const FRAMES: Readonly<Record<HoopsAnim, number>> = {
  brace: 8, roll: 8, protect: 8, trail: 8, drop: 8, switch: 8, hedge: 8,
  idle: 4, defend: 8, run: 12, dribble: 12, hold: 4, pass: 6, jumpShot: 8, layup: 8, dunk: 9, rebound: 7, contest: 6, steal: 6, celebrate: 8,
  dunkOne: 5, dunkTwo: 5, dunkMill: 9, dunkLegs: 8, dunkBack: 5, dunkHang: 8, lob: 4, cower: 2, floored: 4, swagger: 8,
  spent: 4, trudge: 12, lane: 4, seat: 4,
};
export const LOOPS: ReadonlySet<HoopsAnim> = new Set([...SCREEN_ACTIONS, 'idle', 'defend', 'run', 'dribble', 'hold', 'celebrate', 'cower', 'spent', 'trudge']);

/** The first frame with the ball gone from the hands (none: he keeps it, or never has it). */
export const RELEASED: Readonly<Partial<Record<HoopsAnim, number>>> = { pass: 3, jumpShot: 5, layup: 5, dunk: 6 };
/** The first frame a rebounder, or a man going up for a lob, has his hands on the ball. */
export const GATHERED: Readonly<Partial<Record<HoopsAnim, number>>> = { rebound: 3, lob: 2 };

/** A frame number on the action's own reel. */
export function reel(anim: HoopsAnim, frame: number): number {
  const n = FRAMES[anim];
  const f = Math.floor(frame);
  return LOOPS.has(anim) ? ((f % n) + n) % n : Math.max(0, Math.min(n - 1, f));
}

/** The actions that never have the ball in them. */
const EMPTY: ReadonlySet<HoopsAnim> = new Set(['brace', 'roll', 'trail', 'drop', 'switch', 'hedge', 'idle', 'defend', 'run', 'contest', 'steal', 'celebrate', 'dunkHang', 'cower', 'floored', 'swagger', 'spent', 'trudge', 'lane', 'seat']);

/** Is the ball drawn in his hands in this frame? */
export function holding(p: HooperPicture): boolean {
  if (!p.ball || EMPTY.has(p.anim)) return false;
  const f = reel(p.anim, p.frame);
  return f < (RELEASED[p.anim] ?? Infinity) && f >= (GATHERED[p.anim] ?? 0);
}
