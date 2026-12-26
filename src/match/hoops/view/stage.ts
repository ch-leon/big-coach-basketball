// src/match/hoops/view/stage.ts — where everyone and the ball are in the picture. Between
// the snapshot and the sprites: each body's floor point on screen, how high he is and which
// painted picture he shows (anim.ts chooses the action), and the ball, which is in the
// frame while someone has it and a sprite of its own in the air. The sim's flights start
// and end at chest height a pace from a body; here they start and end in the hands that
// are drawn, and a dunker is carried to the ring. Pure and Phaser-free, so the tests can
// follow the ball through a whole match. World px throughout, unsnapped.
//
// It only reads the match. Nothing it does reaches the sim.
import { Dribble } from './dribble';
import { TICK_S } from '../../core/engine';
import { ballPlace } from '../ball';
import { attackDir, hoopAt, hoopOf } from '../court';
import { HOOPS } from '../knobs';
import { hooperMen, type LookFor } from './art/hooper/cast';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { ANIM, beaten, contester, crowdMood, cycleRate, isDunk, easeLift, emptyMoments, faceToward, gathersAtRim, lookAt, newPick, passShown, pickAnim, shotShown, type AnimContext, type AnimPick, type Facing, type Moments, type Motion } from './anim';
import { hooperAnchors, type Anchors, type Hooper } from './art/hooper/body';
import { FRAMES, GATHERED, holding, RELEASED, type HoopsAnim, type HooperPicture, type View } from './art/hooper/picture';
import { BENCH, BenchView, changeNo, offAt } from './bench';
import { courtToWorld, headingToScreen, LIFT_PX } from './layout';
import { SHOW, yawAt, type Show } from './show/choreo';
import { STYLES } from './show/styles';

/** Where a tipped man's feet go so that he turns about his middle: world px from where they would be. */
export function tipped(roll: number, out: { x: number; y: number }): void {
  const r = (roll * Math.PI) / 180;
  out.x = -MIDDLE * Math.sin(r);
  out.y = -MIDDLE * (1 - Math.cos(r));
}

/** Frames are painted at two pixels to a world px. */
export const HOOPER_SCALE = 0.5;
/** The slamming hand carries the ball this far over the ring, world px. */
const OVER_RIM = 4;
/** A man going head over heels turns about this point of him, world px over his feet. */
const MIDDLE = 19;
/** A ball within this of a hoop (world px) and above this height (metres) is drawn between the back and the front of its ring. */
const AT_RIM = { px: 9, lift: 2.2 } as const;
/** A man picking up a loose ball draws it in from this far, metres. */
const REACH_M = 1.3;
/** Where the ball's path is cut (it leaves a hand, is tipped, a man turns under it) the gap closes this fast, per second. */
const CLOSE_RATE = 14;
/** A gap wider than this, world px, is the ball being somewhere else, not a cut. */
const GAP_MOST = 60;
/** How fast the speed a body is drawn at follows the one he moves at, per second: a tick's stumble is not a stop. */
const SPEED_RATE = 12;

/** The picture he hangs from the ring in as he lets go. */
const RING_FRAME = 4;
/** And takes this long to swing onto it, seconds. */
const SWING_S = 0.14;
/** Turn a picture round by sixths of a circle, as a man spinning to his left is seen. */
const ROUND: readonly (readonly [View, boolean])[] = [['front', false], ['side', false], ['back', false], ['back', true], ['side', true], ['front', true]];
function spun(p: { view: View; left: boolean }, sixths: number): void {
  const at = ROUND.findIndex(([v, l]) => v === p.view && l === p.left);
  const [view, left] = ROUND[(((at + sixths) % 6) + 6) % 6]!;
  p.view = view;
  p.left = left;
}

/** No gather is seen for longer than this, ticks. */
const GATHER_MOST = (ANIM.gather + 0.15) / TICK_S;

export interface StageBody {
  /** Who is in this place in the picture: a substitution changes him. */
  hooper: Hooper;
  motion: Motion;
  facing: Facing;
  picture: HooperPicture;
  /** The floor under him, and how high he is off it. */
  x: number;
  ground: number;
  up: number;
  /** Degrees he is tipped over, about his middle: head over heels in a dunk. */
  roll: number;
  /** Drawn away from where the sim has him: at the ring, or knocked back from it. */
  away: boolean;
  /** Going up for a dunk, on it or coming down from it. */
  airborne: boolean;
  /** How far he still is from the sim's spot, once whatever had him elsewhere is over: it closes quickly. */
  slip: { x: number; ground: number };
  slipping: boolean;
  /** How far a man just on still is behind the match, world px: he runs on from where he was waiting. */
  late: { x: number; ground: number };
  /** Where a dunk put him: the floor under a man knocked down by it, or where the dunker was as it went in, and the tick it did. */
  fell: { x: number; ground: number; up: number; tick: number };
  /** The tick (with fraction) his gather began, or NaN. */
  gatherFrom: number;
  /** The tick the miss he is going for came off the rim, or NaN. */
  boardFrom: number;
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
/** A way of facing as a number, 0 to 5. */
const turn = (f: Facing): number => (f.view === 'front' ? 0 : f.view === 'side' ? 2 : 4) + (f.left ? 1 : 0);
const nobody = (): never => {
  throw new Error('a ball in flight has no holder');
};

export class Stage {
  /** The twenty, by id. */
  readonly men: readonly Hooper[];
  /** Everyone who isn't. */
  readonly bench: BenchView;
  /** The ten places on the floor. */
  readonly bodies: StageBody[];
  private readonly dribbles: Dribble[];
  readonly ball: StageBall = { x: 0, ground: 0, height: 0, loose: true, by: -1, depth: 0 };
  readonly moments: Moments = emptyMoments();
  /** The dunk being watched, or null. */
  show: Show | null = null;
  private readonly pick = newPick();
  /** What is going on in the picture: the snapshot its state comes from, and the time. */
  readonly ctx: AnimContext = { snap: null as unknown as HoopsSnapshot, time: 0, moments: this.moments };
  private readonly vec = { x: 0, y: 0 };
  private readonly pt = { x: 0, y: 0 };
  private readonly hand: Spot = { x: 0, ground: 0, height: 0 };
  private readonly turned: Facing = { view: 'front', left: false };
  /** The gap still closing between where the ball was and the path it is on, and which path that is. */
  private readonly gap: Spot = { x: 0, ground: 0, height: 0 };
  private path = NaN;
  /** The tick the dunk in the air took off, or NaN. */
  private flight = NaN;
  /** The snapshot last shown. */
  private lastTick = -1;
  /** Where the ball was in the last picture. */
  private readonly was: Spot = { x: 0, ground: 0, height: 0 };
  /** A picture to ask about without showing it. */
  private readonly asked: HooperPicture = { anim: 'idle', frame: 0, view: 'front', left: false, moving: false, ball: true };

  /** For the match `s` is from, at whatever tick. */
  constructor(s: HoopsSnapshot, lookFor?: LookFor) {
    this.men = hooperMen(s.men, lookFor);
    this.bench = new BenchView(s);
    this.dribbles = s.players.map(() => new Dribble());
    this.bodies = s.players.map((p) => this.men[p.man]!).map((hooper, i) => ({
      hooper,
      motion: { speed: 0, cycle: i * 0.29, gather: -1, atRim: false, boarding: false, lift: 0, moving: false, floored: NaN },
      facing: { view: hooper.strip.side === 'home' ? 'front' : 'back', left: hooper.strip.side === 'away' },
      picture: { anim: 'idle', frame: 0, view: 'front', left: false, moving: false, ball: false, blink: false },
      x: 0,
      ground: 0,
      up: 0,
      roll: 0,
      away: false,
      airborne: false,
      slip: { x: 0, ground: 0 },
      slipping: false,
      late: { x: 0, ground: 0 },
      fell: { x: 0, ground: 0, up: 0, tick: NaN },
      gatherFrom: NaN,
      boardFrom: NaN,
    }));
  }

  /**
   * The picture `alpha` of the way from `prev` to `cur`, `dt` seconds of play after the
   * last. `moments` must be read already, and `history` is every event so far. After a jump (a seek, a step) nothing eases.
   */
  update(prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, dt: number, jumped: boolean, history: readonly HoopsEvent[] = []): void {
    // What is going on is the earlier snapshot's until the later one's tick arrives, so a flight is seen to its end.
    // (No tick follows full time, so the play stops part of the way to it.)
    this.ctx.snap = alpha < 1 && cur.phase !== 'over' ? prev : cur;
    this.ctx.time = prev.tick + (cur.tick - prev.tick) * alpha;
    this.ball.by = -1;
    this.show = null;
    this.settle(jumped);
    // Play picks up from the snapshot before the one a seek or a step stopped on: a tick back is a jump to the bench.
    const again = jumped || this.ctx.snap.tick < this.lastTick;
    // The lab's single-tick button has zero elapsed play time. Keep the dribble
    // across consecutive steps, but discard any unfinished transfer on a seek.
    const step = jumped && dt === 0 && this.lastTick >= 0 && this.ctx.snap.tick === this.lastTick + 1;
    this.lastTick = this.ctx.snap.tick;
    this.changeOver(again);
    const { mood, beat } = crowdMood(this.ctx.snap, this.moments, this.ctx.time);
    this.bench.update(this.ctx.snap, this.ctx.time, history, dt, again, mood, beat, (place) => ({ x: this.bodies[place]!.x, y: this.bodies[place]!.ground }));
    for (let i = 0; i < this.bodies.length; i++) this.body(i, prev, cur, alpha, dt, jumped, step);
    this.placeBall(prev, cur, alpha, dt, jumped);
  }

  /** Who a dunk is over is settled as it goes up: whoever else comes near while he hangs there, it is still that man. */
  private settle(jumped: boolean): void {
    const now = this.ctx.snap;
    const dunk = now.ball.kind === 'shot' && isDunk(now);
    const t0 = now.ball.kind === 'shot' ? now.ball.t0 : NaN;
    if (!dunk) this.ctx.under = undefined;
    else if (this.ctx.under === undefined || t0 !== this.flight || jumped) this.ctx.under = contester(now);
    this.flight = dunk ? t0 : NaN;
  }

  /** Whoever has just taken a place runs on from where he was waiting for it. */
  private changeOver(jumped: boolean): void {
    this.bodies.forEach((b, i) => {
      const man = this.ctx.snap.players[i]!.man;
      if (jumped) b.late.x = b.late.ground = 0;
      else if (this.men[man] !== b.hooper) {
        const from = this.bench.where(man, this.pt);
        // (Against the sim's own spot, which `body` puts him on.)
        const at = courtToWorld(this.ctx.snap.players[i]!.at.x, this.ctx.snap.players[i]!.at.y, 0, this.vec);
        b.late.x = from ? from.x - at.x : 0;
        b.late.ground = from ? from.y - at.y : 0;
        b.away = b.slipping = false;
      }
    });
  }

  /** Coming off, he makes for his own spot at the table, clear of the next man; just on, he runs in from his. */
  private atTable(i: number, now: HoopsSnapshot, dt: number): boolean {
    const b = this.bodies[i]!;
    const c = now.changes.find((q) => q.player === i);
    if (c) {
      const p = now.players[i]!;
      const to = offAt(p.side, changeNo(c));
      const w = smooth(1 - (Math.hypot(p.at.x - c.at.x, p.at.y - c.at.y) - HOOPS.subs.reach) / BENCH.ease);
      courtToWorld((to.x - c.at.x) * w, (to.y - c.at.y) * w, 0, this.pt);
      b.x += this.pt.x;
      b.ground += this.pt.y;
      return w > 0;
    }
    const far = Math.hypot(b.late.x, b.late.ground);
    if (far === 0) return false;
    // A metre is the same number of px along the court as across it.
    courtToWorld(BENCH.catchUp * dt, 0, 0, this.pt);
    const left = Math.max(0, 1 - Math.hypot(this.pt.x, this.pt.y) / far);
    b.late.x *= left;
    b.late.ground *= left;
    b.x += b.late.x;
    b.ground += b.late.ground;
    return left > 0;
  }

  private body(i: number, prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, dt: number, jumped: boolean, step: boolean): void {
    const { pick, ctx, vec } = this;
    const b = this.bodies[i]!;
    const now = ctx.snap;
    // Men who change places in a timeout do it where they stand: each is followed, not his place.
    const { man } = now.players[i]!;
    const swapped = prev.players[i]!.man !== cur.players[i]!.man;
    const spot = (s: HoopsSnapshot): HoopsSnapshot['players'][number] => (swapped && s.players.find((x) => x.man === man)) || s.players[i]!;
    const p = spot(cur);
    const q = spot(prev);
    // The new man is seen from the tick he takes the place, where the old one left it.
    b.hooper = this.men[now.players[i]!.man]!;
    const span = (cur.tick - prev.tick) * TICK_S;
    const speed = span > 0 ? Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y) / span : 0;
    b.motion.speed = jumped ? speed : b.motion.speed + (speed - b.motion.speed) * (1 - Math.exp(-dt * SPEED_RATE));
    // A shooter's gather, timed from when it was first seen.
    const gathering = now.phase === 'shot' && now.ball.kind === 'held' && now.ball.by === i;
    if (!gathering) b.gatherFrom = NaN;
    // (Stepping through one is the same gather; a seek to another isn't.)
    if (gathering && !(ctx.time >= b.gatherFrom && (!jumped || ctx.time - b.gatherFrom <= GATHER_MOST))) {
      b.gatherFrom = ctx.time;
      b.motion.atRim = gathersAtRim(now.players[i]!, b.motion.speed);
    }
    b.motion.gather = gathering ? (ctx.time - b.gatherFrom) * TICK_S : -1;
    this.board(i, now, jumped);
    // A seek starts him from rest or from a run, not from what he was doing before it.
    if (jumped) {
      b.motion.moving = false;
      b.motion.floored = NaN;
    }
    if (step && b.picture.anim === 'dribble') b.motion.cycle += TICK_S * cycleRate('dribble', b.motion.speed);
    pickAnim(i, b.motion, ctx, pick);
    // A dribble starts in the hand (after a jump there is no telling when it started).
    if (pick.anim === 'dribble' && ((jumped && !step) || b.picture.anim !== 'dribble')) {
      b.motion.cycle = 0;
      pick.frame = 0;
    }
    b.motion.moving = pick.moving || pick.anim === 'run' || pick.anim === 'trudge';
    b.motion.cycle += dt * cycleRate(pick.anim, b.motion.speed);
    // (Time stops at full time, so nobody is left on his way down.)
    b.motion.lift = jumped || now.phase === 'over' || pick.show ? pick.lift : easeLift(b.motion.lift, pick.lift, dt);
    // In the air he is turned the way he took off.
    const airborne = (!!pick.show && pick.show.s < SHOW.land) || beaten(now, ctx.moments, i, ctx.time);
    if (!(airborne && b.airborne && !jumped) && lookAt(now, i, pick, vec)) {
      headingToScreen(vec.x, vec.y, vec);
      faceToward(vec.x, vec.y, b.facing);
    }
    b.airborne = airborne;
    const f = b.picture;
    f.anim = pick.anim;
    f.frame = pick.frame;
    f.view = pick.view ?? b.facing.view;
    f.left = b.facing.left;
    if (pick.yaw) spun(f, pick.yaw);
    f.moving = pick.moving;
    f.ball = pick.ball;
    f.blink = pick.blink;
    const dribble = this.dribbles[i]!;
    if (jumped && !step) dribble.reset();
    f.handle = f.anim === 'dribble' ? dribble.pick(now, i, f) : dribble.collect(man, f, ctx.time, this.ball.x - b.x);
    courtToWorld(mix(q.at.x, p.at.x, alpha), mix(q.at.y, p.at.y, alpha), 0, this.pt);
    const [wasX, wasGround, wasAway] = [b.x, b.ground, b.away];
    b.x = this.pt.x;
    b.ground = this.pt.y;
    b.up = b.motion.lift * LIFT_PX;
    // Forwards, whichever way that is on the screen.
    b.roll = b.facing.left ? -pick.roll : pick.roll;
    b.away = pick.toRim > 0;
    if (pick.show) this.show = pick.show;
    // Down off the ring and wanted: he drops the act and gets there.
    if (pick.show && pick.show.s > SHOW.up) pick.toRim *= mix(1, this.idle(i, prev, cur, alpha), smooth((pick.show.s - SHOW.up) / 0.25));
    if (pick.toRim > 0) this.toRim(i, now, pick);
    else this.under(i, prev, cur, alpha);
    if (this.atTable(i, now, dt)) {
      b.away = true;
      b.slip.x = b.slip.ground = 0;
      b.slipping = false;
      if (pick.ball) this.ball.by = i;
      return;
    }
    // Let go of early (his free throw, a quick inbound), he slides back to his spot rather than jumping there.
    if (jumped || b.away) b.slip.x = b.slip.ground = 0;
    else if (wasAway) {
      if (!b.slipping) {
        b.slip.x = wasX - b.x;
        b.slip.ground = wasGround - b.ground;
      }
      const left = Math.exp(-dt * CLOSE_RATE);
      b.slip.x *= left;
      b.slip.ground *= left;
      b.away = Math.hypot(b.slip.x, b.slip.ground) > 0.05;
      if (b.away) {
        b.x += b.slip.x;
        b.ground += b.slip.ground;
      }
      b.slipping = b.away;
      if (pick.ball) this.ball.by = i;
      return;
    }
    b.slipping = false;
    if (pick.ball) this.ball.by = i;
  }

  /** Whether he goes up for the miss coming down to him. */
  private board(i: number, now: HoopsSnapshot, jumped: boolean): void {
    const b = this.bodies[i]!;
    const f = now.ball;
    // (Neither end of a block goes up again for it.)
    const m = this.moments;
    if (f.kind !== 'loose' || f.chaser !== i || now.phase !== 'rebound' || (m.blockTick === f.t0 && (i === m.blockOn || i === m.blockPlayer))) {
      b.motion.boarding = false;
      b.boardFrom = NaN;
      return;
    }
    // (Each step of a miss he has been seen going for is play, not a seek into it.)
    const fresh = b.boardFrom !== f.t0;
    if (fresh) b.motion.boarding = false;
    b.boardFrom = f.t0;
    if (b.motion.boarding) return;
    const at = now.players[i]!.at;
    const early = (this.ctx.time - f.t0) / f.ticks < ANIM.reboundBy;
    b.motion.boarding = (early || (jumped && fresh)) && Math.hypot(f.to.x - at.x, f.to.y - at.y) < ANIM.reboundM;
  }

  /** The man a dunk is thrown down on: knocked back off his feet as it goes in, then up and after the play. */
  private under(i: number, prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number): void {
    const b = this.bodies[i]!;
    const now = this.ctx.snap;
    const shot = now.ball;
    if (shot.kind === 'shot' && isDunk(now) && this.ctx.under === i) {
      b.motion.floored = shot.t0 + shot.ticks;
      b.fell.x = b.x;
      b.fell.ground = b.ground;
      return;
    }
    const s = (this.ctx.time - (b.motion.floored ?? NaN)) * TICK_S;
    if (!(s >= 0 && s < SHOW.mended) || this.pick.ball) return;
    const p = now.players[i]!;
    const hoop = hoopOf(p.side === 'home' ? 'away' : 'home');
    // Away from the ring he was guarding.
    const [dx, dy] = [p.at.x - hoop.x, p.at.y - hoop.y];
    const far = Math.max(0.3, Math.hypot(dx, dy));
    const push = (SHOW.shove * (1 - (1 - clamp01(s / 0.25)) ** 2)) / far;
    courtToWorld(dx * push, dy * push, 0, this.pt);
    const w = (1 - smooth((s - SHOW.floored) / (SHOW.mended - SHOW.floored))) * this.idle(i, prev, cur, alpha);
    b.x = mix(b.x, b.fell.x + this.pt.x, w);
    b.ground = mix(b.ground, b.fell.ground + this.pt.y, w);
    b.away = true;
  }

  /** How free a man is to be somewhere the sim hasn't got him, 1 to 0: by the time the ball reaches him he is where it has. */
  private idle(i: number, prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number): number {
    const f = this.ctx.snap.ball;
    if (f.kind === 'pass') return f.receiver === i || f.by === i || f.passer === i ? 1 - smooth((this.ctx.time - f.t0) / f.ticks / 0.7) : 1;
    if (f.kind !== 'loose' || f.chaser !== i) return 1;
    const [p, q] = [prev.players[i]!.at, cur.players[i]!.at];
    const far = Math.hypot(mix(prev.ballAt.x - p.x, cur.ballAt.x - q.x, alpha), mix(prev.ballAt.y - p.y, cur.ballAt.y - q.y, alpha));
    return smooth((far - REACH_M) / REACH_M);
  }

  /** Carry a dunker over to the ring and bring him down on it, the ball (and then his hand) at the rim. */
  private toRim(i: number, now: HoopsSnapshot, pick: AnimPick): void {
    const b = this.bodies[i]!;
    const show = pick.show;
    const flop = show?.part === 'flop';
    const after = show?.part === 'after' || flop;
    const side = now.players[i]!.side;
    const hoop = hoopOf(side);
    courtToWorld(hoop.x, hoop.y, 0, this.pt);
    // In the air he is on his way to the slam; on the ring it is the picture he shows that hangs from it.
    const a = this.asked;
    a.view = b.facing.view;
    a.left = b.facing.left;
    if (after) {
      a.anim = 'dunkHang';
      a.frame = pick.anim === 'dunkHang' ? Math.min(pick.frame, RING_FRAME) : RING_FRAME;
      if (pick.anim === 'dunkHang' && pick.yaw) spun(a, pick.yaw);
    } else {
      const style = show?.style ?? 'tomahawk';
      a.anim = STYLES[style].anim;
      a.frame = FRAMES[a.anim] - 1;
      spun(a, yawAt(style, 1));
    }
    const points: Anchors = hooperAnchors(b.hooper.look, a);
    const at = after ? points.nearHand : points.ball;
    const reach = at.x * HOOPER_SCALE;
    // He comes at it from his own end: up the screen of the near hoop, down the screen of the far one.
    const ground = this.pt.y - attackDir(side) * Math.abs(reach) * 0.5;
    const up = Math.max(0, ground - this.pt.y + HOOPS.court.rimHeight * LIFT_PX + (after ? 0 : OVER_RIM) + at.y * HOOPER_SCALE);
    b.up = after ? up * pick.slam : mix(b.up, up, pick.slam);
    b.x = mix(b.x, this.pt.x - reach, pick.toRim);
    b.ground = mix(b.ground, ground, pick.toRim);
    if (now.ball.kind === 'shot') {
      b.fell.x = b.x;
      b.fell.ground = b.ground;
      b.fell.up = b.up;
      b.fell.tick = now.ball.t0 + now.ball.ticks;
    } else if (show && b.fell.tick === (flop ? this.moments.flopTick : this.moments.makeTick)) {
      // From the hand that put it in to the hand that hangs on: he swings across.
      const w = 1 - smooth(show.s / SWING_S);
      b.x = mix(b.x, b.fell.x, w);
      b.ground = mix(b.ground, b.fell.ground, w);
      b.up = mix(b.up, b.fell.up, w);
    }
  }

  /** Where the points of a picture of player `i` are, turned the way he is now unless told. */
  private anchors(i: number, anim: HoopsAnim, frame: number, facing: Facing = this.bodies[i]!.facing): ReturnType<typeof hooperAnchors> {
    const b = this.bodies[i]!;
    const a = this.asked;
    a.anim = anim;
    a.frame = frame;
    a.view = facing.view;
    a.left = facing.left;
    return hooperAnchors(b.hooper.look, a);
  }

  /** The ball in player `i`'s hands in a picture of him, `up` off the floor. */
  private inHands(i: number, anim: HoopsAnim, frame: number, up: number, facing?: Facing): Spot {
    const b = this.bodies[i]!;
    const a = this.anchors(i, anim, frame, facing);
    const at = anim === 'steal' ? a.farHand : a.ball;
    this.hand.x = b.x + at.x * HOOPER_SCALE;
    this.hand.ground = b.ground;
    this.hand.height = up - at.y * HOOPER_SCALE;
    return this.hand;
  }

  /** How a man will be turned once he has the ball: to the hoop he attacks. */
  private onceHeld(i: number, now: HoopsSnapshot): Facing {
    const p = now.players[i]!;
    const hoop = hoopOf(p.side);
    const f = this.turned;
    f.view = this.bodies[i]!.facing.view;
    f.left = this.bodies[i]!.facing.left;
    headingToScreen(hoop.x - p.at.x, hoop.y - p.at.y, this.vec);
    return faceToward(this.vec.x, this.vec.y, f);
  }

  private placeBall(prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, dt: number, jumped: boolean): void {
    const o = this.ball;
    const was = this.was;
    was.x = o.x;
    was.ground = o.ground;
    was.height = o.height;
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
      if (b.roll) {
        // Round with him, about his middle.
        const r = (b.roll * Math.PI) / 180;
        const [dx, dy] = [at.x * HOOPER_SCALE, at.y * HOOPER_SCALE + MIDDLE];
        o.x = b.x + dx * Math.cos(r) - dy * Math.sin(r);
        o.height = b.up + MIDDLE - (dx * Math.sin(r) + dy * Math.cos(r));
      }
      o.depth = b.ground + 0.01;
      this.path = NaN;
      return;
    }
    o.loose = true;
    const now = this.ctx.snap;
    const flight = now.ball;
    // Which way the men at its ends are turned: the path bends to their hands.
    let ends = 0;
    if (flight.kind === 'pass') {
      const u = passShown(flight, time);
      this.fly(now, u);
      this.pull(now, 0, this.inHands(flight.passer, 'pass', RELEASED.pass! - 1, 0), (1 - u) ** 2);
      const to = flight.fate === 'complete' ? flight.receiver : flight.fate === 'intercepted' ? flight.by : null;
      ends = turn(this.bodies[flight.passer]!.facing);
      if (to !== null) {
        const near = flight.lob ? u * u : smooth((u - 0.55) / 0.45);
        if (flight.lob && flight.fate === 'complete') {
          // Up over everyone, to the hands of a man already in the air.
          const f = this.onceHeld(to, now);
          ends = ends * 6 + turn(f);
          this.pull(now, 1, this.inHands(to, 'lob', 1, SHOW.lob * LIFT_PX, f), near);
          this.ball.height += 4 * SHOW.lobArc * LIFT_PX * u * (1 - u);
        } else if (flight.fate === 'complete') {
          const f = this.onceHeld(to, now);
          ends = ends * 6 + turn(f);
          this.pull(now, 1, this.inHands(to, 'hold', 0, 0, f), near);
        } else {
          // Only a man who gets there has it; past his reach the sim leaves it on the floor.
          const at = now.players[to]!.at;
          const reach = HOOPS.loose.reach;
          ends = ends * 6 + turn(this.bodies[to]!.facing);
          this.pull(now, 1, this.inHands(to, 'steal', 2, 0), near * smooth((reach * 1.25 - Math.hypot(at.x - flight.to.x, at.y - flight.to.y)) / (reach * 0.5)));
        }
      }
    } else if (flight.kind === 'shot') {
      const u = shotShown(now, time);
      this.fly(now, u);
      const rim = flight.zone === 'rim';
      const from = rim ? this.inHands(flight.shooter, 'layup', RELEASED.layup! - 1, (flight.oop ? SHOW.lob : ANIM.layup * 0.5) * LIFT_PX) : this.inHands(flight.shooter, 'jumpShot', RELEASED.jumpShot! - 1, ANIM.jumpShot * LIFT_PX);
      this.pull(now, 0, from, (1 - u) ** 2);
      ends = turn(this.bodies[flight.shooter]!.facing);
    } else {
      courtToWorld(mix(prev.ballAt.x, cur.ballAt.x, alpha), mix(prev.ballAt.y, cur.ballAt.y, alpha), 0, this.pt);
      o.x = this.pt.x;
      o.ground = this.pt.y;
      o.height = mix(prev.ballLift, cur.ballLift, alpha) * LIFT_PX;
      const m = this.moments;
      if (flight.kind === 'loose' && m.blockTick === flight.t0 && m.blockOn >= 0) {
        // Blocked: away from the hands it was in as the blocker got to it.
        const hit = ANIM.blockHit / TICK_S;
        const w = (1 - clamp01((time - flight.t0 - hit) / (flight.ticks - hit))) ** 2;
        const h = m.blockOop
          ? this.inHands(m.blockOn, 'lob', 3, SHOW.lob * LIFT_PX)
          : m.blockRim
            ? this.inHands(m.blockOn, 'layup', RELEASED.layup! - 1, ANIM.layup * LIFT_PX)
            : this.inHands(m.blockOn, 'jumpShot', RELEASED.jumpShot! - 1, ANIM.jumpShot * LIFT_PX);
        o.x = mix(o.x, h.x, w);
        o.ground = mix(o.ground, h.ground, w);
        o.height = mix(o.height, h.height, w);
      }
      if (flight.kind === 'loose') {
        // Into the hands going up for it, or down to it on the floor.
        const c = this.bodies[flight.chaser]!;
        const u = (time - flight.t0) / flight.ticks;
        const p = now.players[flight.chaser]!.at;
        const up = c.motion.boarding;
        ends = turn(c.facing) * 2 + (up ? 1 : 0);
        const near = up ? smooth(u / ANIM.reboundTake) : u < 0.5 ? 0 : smooth((1 - Math.hypot(now.ballAt.x - p.x, now.ballAt.y - p.y) / REACH_M) * 1.6) * smooth((u - 0.5) * 2);
        const h = up ? this.inHands(flight.chaser, 'rebound', GATHERED.rebound! - 1, c.up) : this.inHands(flight.chaser, 'hold', 0, c.up);
        o.x = mix(o.x, h.x, near);
        o.ground = mix(o.ground, h.ground, near);
        o.height = mix(o.height, h.height, near);
      }
    }
    const path = flight.kind === 'held' ? NaN : (flight.t0 * 4 + (flight.kind === 'pass' ? 0 : flight.kind === 'shot' ? 1 : flight.kind === 'loose' ? 2 : 3)) * 36 + ends;
    this.close(was, path, dt, jumped);
    o.depth = o.ground + 0.5;
    // At a ring, between its back and its front (through the net on a make).
    if (o.height > AT_RIM.lift * LIFT_PX)
      for (const dir of [1, -1] as const) {
        const h = hoopAt(dir);
        courtToWorld(h.x, h.y, 0, this.pt);
        if (Math.hypot(o.x - this.pt.x, o.ground - this.pt.y) < AT_RIM.px) o.depth = this.pt.y;
      }
  }

  /** Carry the ball on from where it was when its path is cut, and close the gap over the next few frames. */
  private close(was: Spot, path: number, dt: number, jumped: boolean): void {
    const { ball: o, gap } = this;
    if (jumped) gap.x = gap.ground = gap.height = 0;
    else if (path !== this.path) {
      gap.x = was.x - o.x;
      gap.ground = was.ground - o.ground;
      gap.height = was.height - o.height;
      if (Math.hypot(gap.x, gap.ground - gap.height) > GAP_MOST) gap.x = gap.ground = gap.height = 0;
    }
    this.path = path;
    const left = Math.exp(-dt * CLOSE_RATE);
    gap.x *= left;
    gap.ground *= left;
    gap.height *= left;
    o.x += gap.x;
    o.ground += gap.ground;
    o.height = Math.max(0, o.height + gap.height);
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
