// src/match/hoops/view/stage.ts — where everyone and the ball are in the picture. Between
// the snapshot and the sprites: each body's floor point on screen, how high he is and which
// painted picture he shows (anim.ts chooses the action), and the ball, which is in the
// frame while someone has it and a sprite of its own in the air. The sim's flights start
// and end at chest height a pace from a body; here they start and end in the hands that
// are drawn, and a dunker is carried to the ring. Pure and Phaser-free, so the tests can
// follow the ball through a whole match. World px throughout, unsnapped.
//
// It only reads the match. Nothing it does reaches the sim.
import { TICK_S } from '../../core/engine';
import { ballPlace } from '../ball';
import { attackDir, hoopAt, hoopOf } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsSnapshot } from '../snapshot';
import { ANIM, cycleRate, easeLift, emptyMoments, faceToward, lookAt, newPick, passShown, pickAnim, shotShown, type AnimContext, type Facing, type Moments, type Motion } from './anim';
import { hooperAnchors, type Hooper } from './art/hooper/body';
import { GATHERED, holding, RELEASED, type HoopsAnim, type HooperPicture } from './art/hooper/picture';
import { courtToWorld, headingToScreen, LIFT_PX } from './layout';

/** Frames are painted at two pixels to a world px. */
export const HOOPER_SCALE = 0.5;
/** The slamming hand carries the ball this far over the ring, world px. */
const OVER_RIM = 4;
/** A ball within this of a hoop (world px) and above this height (metres) is drawn between the back and the front of its ring. */
const AT_RIM = { px: 9, lift: 2.2 } as const;
/** A man picking up a loose ball draws it in from this far, metres. */
const REACH_M = 1.3;
/** How fast the speed a body is drawn at follows the one he moves at, per second: a tick's stumble is not a stop. */
const SPEED_RATE = 12;

export interface StageBody {
  hooper: Hooper;
  motion: Motion;
  facing: Facing;
  picture: HooperPicture;
  /** The floor under him, and how high he is off it. */
  x: number;
  ground: number;
  up: number;
  /** The tick (with fraction) his gather began, or NaN. */
  gatherFrom: number;
}

export interface StageBall {
  x: number;
  /** The floor under it, and how high its middle is. */
  ground: number;
  height: number;
  /** Drawn on its own; otherwise it is painted into the frame of whoever has it. */
  loose: boolean;
  /** Who has it in the picture, or -1. */
  by: number;
  /** Where it sorts, by floor. */
  depth: number;
}

interface Spot {
  x: number;
  ground: number;
  height: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number): number => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const nobody = (): never => {
  throw new Error('a ball in flight has no holder');
};

export class Stage {
  readonly bodies: StageBody[];
  readonly ball: StageBall = { x: 0, ground: 0, height: 0, loose: true, by: -1, depth: 0 };
  readonly moments: Moments = emptyMoments();
  private readonly pick = newPick();
  /** What is going on in the picture: the snapshot its state comes from, and the time. */
  readonly ctx: AnimContext = { snap: null as unknown as HoopsSnapshot, time: 0, moments: this.moments };
  private readonly vec = { x: 0, y: 0 };
  private readonly pt = { x: 0, y: 0 };
  private readonly hand: Spot = { x: 0, ground: 0, height: 0 };
  /** A picture to ask about without showing it. */
  private readonly asked: HooperPicture = { anim: 'idle', frame: 0, view: 'front', left: false, moving: false, ball: true };

  constructor(hoopers: readonly Hooper[]) {
    this.bodies = hoopers.map((hooper, i) => ({
      hooper,
      motion: { speed: 0, cycle: i * 0.29, gather: -1, lift: 0, moving: false },
      facing: { view: hooper.strip.side === 'home' ? 'front' : 'back', left: hooper.strip.side === 'away' },
      picture: { anim: 'idle', frame: 0, view: 'front', left: false, moving: false, ball: false, blink: false },
      x: 0,
      ground: 0,
      up: 0,
      gatherFrom: NaN,
    }));
  }

  /**
   * The picture `alpha` of the way from `prev` to `cur`, `dt` seconds of play after the
   * last. `moments` must be read already. After a jump (a seek, a step) nothing eases.
   */
  update(prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, dt: number, jumped: boolean): void {
    // What is going on is the earlier snapshot's until the later one's tick arrives, so a flight is seen to its end.
    this.ctx.snap = alpha < 1 ? prev : cur;
    this.ctx.time = prev.tick + (cur.tick - prev.tick) * alpha;
    this.ball.by = -1;
    for (let i = 0; i < this.bodies.length; i++) this.body(i, prev, cur, alpha, dt, jumped);
    this.placeBall(prev, cur, alpha);
  }

  private body(i: number, prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, dt: number, jumped: boolean): void {
    const { pick, ctx, vec } = this;
    const b = this.bodies[i]!;
    const p = cur.players[i]!;
    const q = prev.players[i]!;
    const now = ctx.snap;
    const span = (cur.tick - prev.tick) * TICK_S;
    const speed = span > 0 ? Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y) / span : 0;
    b.motion.speed = jumped ? speed : b.motion.speed + (speed - b.motion.speed) * (1 - Math.exp(-dt * SPEED_RATE));
    // A shooter's gather, timed from when it was first seen.
    const gathering = now.phase === 'shot' && now.ball.kind === 'held' && now.ball.by === i;
    if (!gathering || jumped) b.gatherFrom = NaN;
    if (gathering && (Number.isNaN(b.gatherFrom) || ctx.time < b.gatherFrom)) b.gatherFrom = ctx.time;
    b.motion.gather = gathering ? (ctx.time - b.gatherFrom) * TICK_S : -1;
    pickAnim(i, b.motion, ctx, pick);
    // A dribble starts in the hand (after a jump there is no telling when it started).
    if (!jumped && pick.anim === 'dribble' && b.picture.anim !== 'dribble') {
      b.motion.cycle = 0;
      pick.frame = 0;
    }
    b.motion.moving = pick.moving || pick.anim === 'run';
    b.motion.cycle += dt * cycleRate(pick.anim, b.motion.speed);
    b.motion.lift = jumped ? pick.lift : easeLift(b.motion.lift, pick.lift, dt);
    if (lookAt(now, i, pick, vec)) {
      headingToScreen(vec.x, vec.y, vec);
      faceToward(vec.x, vec.y, b.facing);
    }
    const f = b.picture;
    f.anim = pick.anim;
    f.frame = pick.frame;
    f.view = b.facing.view;
    f.left = b.facing.left;
    f.moving = pick.moving;
    f.ball = pick.ball;
    f.blink = pick.blink;
    courtToWorld(mix(q.at.x, p.at.x, alpha), mix(q.at.y, p.at.y, alpha), 0, this.pt);
    b.x = this.pt.x;
    b.ground = this.pt.y;
    b.up = b.motion.lift * LIFT_PX;
    if (pick.toRim > 0) this.toRim(i, cur, pick.toRim);
    if (pick.ball) this.ball.by = i;
  }

  /** Carry a dunker so that his hand brings the ball down through the ring. */
  private toRim(i: number, cur: HoopsSnapshot, w: number): void {
    const b = this.bodies[i]!;
    const side = cur.players[i]!.side;
    const hoop = hoopOf(side);
    courtToWorld(hoop.x, hoop.y, 0, this.pt);
    const at = this.anchors(i, 'dunk', RELEASED.dunk! - 1).ball;
    const reach = at.x * HOOPER_SCALE;
    // He comes at it from his own end: up the screen of the near hoop, down the screen of the far one.
    const ground = this.pt.y - attackDir(side) * Math.abs(reach) * 0.5;
    const up = ground - this.pt.y + HOOPS.court.rimHeight * LIFT_PX + OVER_RIM + at.y * HOOPER_SCALE;
    b.up *= mix(1, up / (ANIM.dunk * LIFT_PX), w);
    b.x = mix(b.x, this.pt.x - reach, w);
    b.ground = mix(b.ground, ground, w);
  }

  /** Where the points of a picture of player `i` are, turned the way he is now. */
  private anchors(i: number, anim: HoopsAnim, frame: number): ReturnType<typeof hooperAnchors> {
    const b = this.bodies[i]!;
    const a = this.asked;
    a.anim = anim;
    a.frame = frame;
    a.view = b.facing.view;
    a.left = b.facing.left;
    return hooperAnchors(b.hooper.look, a);
  }

  /** The ball in player `i`'s hands in a picture of him, `up` off the floor. */
  private inHands(i: number, anim: HoopsAnim, frame: number, up: number): Spot {
    const b = this.bodies[i]!;
    const a = this.anchors(i, anim, frame);
    const at = anim === 'steal' ? a.farHand : a.ball;
    this.hand.x = b.x + at.x * HOOPER_SCALE;
    this.hand.ground = b.ground;
    this.hand.height = up - at.y * HOOPER_SCALE;
    return this.hand;
  }

  private placeBall(prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number): void {
    const o = this.ball;
    const time = this.ctx.time;
    if (o.by >= 0) {
      const b = this.bodies[o.by]!;
      const a = hooperAnchors(b.hooper.look, b.picture);
      // Not every action draws it: a stealer comes away with it on his fingers.
      o.loose = !holding(b.picture);
      const at = o.loose ? a.farHand : a.ball;
      o.x = b.x + at.x * HOOPER_SCALE;
      o.ground = b.ground;
      o.height = b.up - at.y * HOOPER_SCALE;
      o.depth = b.ground + 0.01;
      return;
    }
    o.loose = true;
    const now = this.ctx.snap;
    const flight = now.ball;
    if (flight.kind === 'pass') {
      const u = passShown(flight, time);
      this.fly(now, u);
      this.pull(now, 0, this.inHands(flight.passer, 'pass', RELEASED.pass! - 1, 0), (1 - u) ** 2);
      const to = flight.fate === 'complete' ? flight.receiver : flight.fate === 'intercepted' ? flight.by : null;
      if (to !== null) this.pull(now, 1, flight.fate === 'complete' ? this.inHands(to, 'hold', 0, 0) : this.inHands(to, 'steal', 2, 0), smooth((u - 0.55) / 0.45));
    } else if (flight.kind === 'shot') {
      const u = shotShown(now, time);
      this.fly(now, u);
      const rim = flight.zone === 'rim';
      const from = rim ? this.inHands(flight.shooter, 'layup', RELEASED.layup! - 1, ANIM.layup * 0.5 * LIFT_PX) : this.inHands(flight.shooter, 'jumpShot', RELEASED.jumpShot! - 1, ANIM.jumpShot * LIFT_PX);
      this.pull(now, 0, from, (1 - u) ** 2);
    } else {
      courtToWorld(mix(prev.ballAt.x, cur.ballAt.x, alpha), mix(prev.ballAt.y, cur.ballAt.y, alpha), 0, this.pt);
      o.x = this.pt.x;
      o.ground = this.pt.y;
      o.height = mix(prev.ballLift, cur.ballLift, alpha) * LIFT_PX;
      if (flight.kind === 'loose') {
        // Into the hands going up for it, or down to it on the floor.
        const c = this.bodies[flight.chaser]!;
        const u = (time - flight.t0) / flight.ticks;
        const p = now.players[flight.chaser]!.at;
        const up = c.picture.anim === 'rebound';
        const near = up ? smooth(u / ANIM.reboundTake) : u < 0.5 ? 0 : smooth((1 - Math.hypot(now.ballAt.x - p.x, now.ballAt.y - p.y) / REACH_M) * 1.6) * smooth((u - 0.5) * 2);
        const h = up ? this.inHands(flight.chaser, 'rebound', GATHERED.rebound! - 1, c.up) : this.inHands(flight.chaser, 'hold', 0, c.up);
        o.x = mix(o.x, h.x, near);
        o.ground = mix(o.ground, h.ground, near);
        o.height = mix(o.height, h.height, near);
      }
    }
    o.depth = o.ground + 0.5;
    // At a ring, between its back and its front (through the net on a make).
    if (o.height > AT_RIM.lift * LIFT_PX)
      for (const dir of [1, -1] as const) {
        const h = hoopAt(dir);
        courtToWorld(h.x, h.y, 0, this.pt);
        if (Math.hypot(o.x - this.pt.x, o.ground - this.pt.y) < AT_RIM.px) o.depth = this.pt.y;
      }
  }

  /** The sim's own flight, `u` of the way along. */
  private fly(now: HoopsSnapshot, u: number): void {
    const f = now.ball;
    if (f.kind !== 'pass' && f.kind !== 'shot') return;
    const at = ballPlace(f, f.t0 + u * f.ticks, nobody);
    courtToWorld(at.at.x, at.at.y, 0, this.pt);
    this.ball.x = this.pt.x;
    this.ball.ground = this.pt.y;
    this.ball.height = at.lift * LIFT_PX;
  }

  /** Bend the flight so that its end `end` (0 the start, 1 the finish) is at `to`, by `w`. */
  private pull(now: HoopsSnapshot, end: 0 | 1, to: Spot, w: number): void {
    const f = now.ball;
    if (w <= 0 || (f.kind !== 'pass' && f.kind !== 'shot')) return;
    const at = ballPlace(f, f.t0 + end * f.ticks, nobody);
    courtToWorld(at.at.x, at.at.y, 0, this.pt);
    this.ball.x += (to.x - this.pt.x) * w;
    this.ball.ground += (to.ground - this.pt.y) * w;
    this.ball.height += (to.height - at.lift * LIFT_PX) * w;
  }
}
