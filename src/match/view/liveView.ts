// src/match/view/liveView.ts — draws live-sim snapshots onto the match
// scene's sprites (BAK-207 §2 view/). Interpolates between the previous and
// current tick at `alpha`, so the 20 Hz sim looks smooth at any frame rate.
// Structural interfaces mirror MatchScene's public surface; no Phaser import,
// so it is unit-tested with fake actors.
import { toFieldPt } from '../core/field';
import { flightLift } from '../core/ball';
import type { PlayerSnap, Snapshot, Side } from '../core/snapshot';
import { lerp, type Vec } from '../core/vec';
import type { PlayerAnim } from '../../art/match/players';
import { PICKUP_BALL_X } from '../../art/match/moments';
import { pictureContext, playerPicture, strideFor, tiredLevel, type PlayerPicture } from './playerPicture';
import { tryScene, type TryScene } from './tryMob';
import { breakMan, breakScene } from './walkOff';
import { runOnScene, type RunOn } from './runOn';
import { screenFacing } from './screenFacing';
import { advanceContactAnimation, heldUpCarrier, type ContactAnimation } from './contactAnimation';
import { flightPlayer, passSpriteOffset } from './handling';
import { screenPlayerFacing } from './screenFacing';
import { contactLayout, type ContactLayout, type ContactPoint } from './contactLayout';
import { highCatch, type HighCatchLift } from './bombContest';
import { aerialBallPoint, BALL_CENTRE_Y, LIFT_PX_PER_M, plantWeight } from './aerialBall';

export interface ActorView {
  place(x: number, y: number, depth: number): void;
  play(anim: PlayerAnim, faceLeft: boolean, timeScale: number): void;
  /** Wear this player's look (an interchange put someone new in the slot). */
  wear?(who: string): void;
  paint?(picture: PlayerPicture): void;
  ballAnchor?(picture: PlayerPicture): { x: number; y: number };
  /** Ground line even when the body is off its feet. */
  readonly groundY?: number;
  /** Draw him this opaque (a substitute fades in), 1 once he has. */
  fade?(alpha: number): void;
  setSpriteVisible?(visible: boolean): void;
  setAbsent?(absent: boolean): void;
}

/** Where the ball is heading on screen, per tick (world px, the climb included), and the tick it is drawn at (fractional): the flying ball turns to its heading and spins by it. */
export interface BallMotion {
  /** Sprite centre correction at the hands. Ground coordinates stay on the pitch. */
  offsetX?: number;
  offsetY?: number;
  /** End-over-end rotation and continuous shadow fade for a grubber. */
  tumble?: { angle: number; shadowAlpha: number };
  dx: number;
  dy: number;
  t: number;
}

export interface BallView {
  place(x: number, y: number, lift: number, depth: number, motion?: BallMotion): void;
  setRendered?(visible: boolean): void;
}

export interface ViewSurface {
  players: Record<Side, readonly ActorView[]>;
  ball: BallView;
  /** Optional screen-space adjustment for the final approach of a kick into the hands. */
  approachKick?(point: Vec, aboveHands: Vec, progress: number): Vec;
  /** Height of the catch animation above the actor's ground position. */
  highCatchLift?: HighCatchLift;
  fieldToWorld(fx: number, fy: number): { x: number; y: number };
  /** Bodies were put somewhere new in one tick (a half's restart): the camera goes with them instead of panning. */
  cut?(): void;
  focus?: { carrier(t: { side: Side; x: number; y: number } | null): void };
  contact?: {
    paint(state: ContactAnimation | null, layout: ContactLayout | null, facing: 'front' | 'back'): void;
    offloadAnchor?(state: ContactAnimation, layout: ContactLayout): { x: number; y: number } | undefined;
  };
  /** Officials, benches and sin bin: drawn from the same ticks as the players. */
  officials?: { spot(p: PlayerSnap, s: Snapshot): { x: number; y: number } | null; draw(prev: Snapshot, cur: Snapshot, alpha: number, heldTicks: number): void };
}

export { LIFT_PX_PER_M } from './aerialBall';

/** Whole world pixels: sub-pixel positions make pixel art shimmer as it moves. */
function snap(p: { x: number; y: number }): { x: number; y: number } {
  return { x: Math.round(p.x), y: Math.round(p.y) };
}
/** Ticks over which the ball's ±4 px hand offset fades out after a release (the loose ball starts in the hand). */
const HAND_BLEND_TICKS = 2;
/** Ticks a substitute takes to fade in (about a quarter of a second at ×1). */
const FADE_TICKS = 5;
/** A body that moves further than this (metres) in one tick has been placed, not run: it snaps (a run is under 0.5 m a tick). */
const SNAP_M = 4;
/** A restart puts most of both sides somewhere new; one man sent to the bin or a swap is not a cut. */
const CUT_BODIES = 6;
/** The same for the ball (a kick or pass is under 2.5 m a tick). */
const BALL_SNAP_M = 6;
/** A mob member drawn moving more than this (m) in a tick runs; less, he cheers on the spot. */
const MOB_STEP_M = 0.12;
/** Run-cycle rate is 1 at this ground speed (m/s). */
const CADENCE_SPEED = 7;
/** The feet blend back to the collector's normal travel during the rise. */
const PICKUP_RISE_TICKS = 5;

export class LiveView {
  private readonly s: ViewSurface;
  /** +1 when increasing x moves right on screen. */
  private readonly screenDir: number;
  /** Larger players need space around catches and below clamped event labels. */
  get largePlayers(): boolean { return false; }

  /** The visible end of a high kick's trail between simulation ticks. */
  kickTip: (Vec & { tick: number }) | undefined;
  private contactState: ContactAnimation | null = null;
  /** The last few ticks drawn: which hand held the ball (0 when nobody did), to fade the offset after a release. */
  private readonly held = new Map<number, number>();
  /** Substitutes fading in: the tick each came on, by side and slot. */
  private readonly came = new Map<string, number>();
  /** A break picture (#675) faded someone on the last frame drawn: put everyone back to opaque once it is over. */
  private faded = false;

  constructor(surface: ViewSurface) {
    this.s = surface;
    this.screenDir = Math.sign(surface.fieldToWorld(60, 50).x - surface.fieldToWorld(40, 50).x) || 1;
  }

  /** A replay can supply a release it stepped through without drawing. */
  protected rememberHand(s: Snapshot, previous: Snapshot = s) {
    const h = s.ball.holder;
    const player = h && s.players.find(q => q.side === h.side && q.slot === h.slot);
    this.held.set(s.tick, player ? (screenFacing(player, previous === s ? player : this.before(previous, player), this.screenDir).left ? -4 : 4) : 0);
  }

  /** Where the watch should end its trail on this tick, including the possession award. */
  kickPoint(s: Snapshot, previous = s): Vec | undefined {
    return aerialBallPoint(this.s, this.screenDir, s, previous);
  }

  /** `heldTicks`: ticks a break has stood still on screen (the full-time whistle, the half-time card; BreakClock), for the walk-off. `run`: the sides are running out for the half (runOn.ts), the match held on its kick-off. */
  draw(prev: Snapshot, cur: Snapshot, alpha: number, timeScale = 1, heldTicks = 0, run?: RunOn | null): void {
    const a = Math.max(0, Math.min(1, alpha));
    const points: ContactPoint[] = [];
    let placed = 0;
    const heldUp = this.s.contact && heldUpCarrier(cur, heldTicks);
    if (heldUp) cur = { ...cur, ball: { x: heldUp.x, y: heldUp.y, lift: 0, holder: cur.contact!.carrier } };
    const ctx = pictureContext(cur, prev, this.s.highCatchLift);
    const beforeCatch = prev === cur ? ctx.highCatch : highCatch(prev, this.s.highCatchLift);
    const consecutive = prev.tick + 1 === cur.tick;
    const toHand = aerialBallPoint(this.s, this.screenDir, cur, prev, ctx.highCatch, ctx);
    const fromHand = consecutive && !prev.ball.holder ? aerialBallPoint(this.s, this.screenDir, prev, prev, beforeCatch) : undefined;
    let frontReach: { actor: ActorView; feet: Vec; hand: Vec } | undefined;
    this.kickTip = undefined;
    // After a try (#668): mates drawn gathered round the scorer, interpolated like any position.
    const mobNow = tryScene(cur); const mobBefore = tryScene(prev);
    const offset = (scene: TryScene | null, c: PlayerSnap) => scene?.offsets.find(o => o.side === c.side && o.slot === c.slot) ?? { dx: 0, dy: 0 };
    if (mobNow) {
      ctx.tryScene = { side: mobNow.side, age: mobNow.age, mob: new Map() };
      for (const o of mobNow.offsets) ctx.tryScene.mob.set(`${o.side}/${o.slot}`, { moving: false, left: false });
    }
    // The whistle (#675): the walk-off, the huddle before golden point and the kick-off after a break.
    const drawn = prev.tick + (cur.tick - prev.tick) * a;
    if (ctx.quickTap) ctx.drawnTick = drawn;
    const pickup = cur.groundPickup;
    const age = pickup ? drawn - pickup.tick : 0;
    const incoming = prev.ball.flight;
    const pickupFrom = incoming?.grubber && incoming.arrivesTick === cur.tick ? incoming.to
      : !incoming && prev.ball.lift === 0 ? prev.ball : undefined;
    const reaching = !!pickup && age < 0 && cur.tick === pickup.tick && prev.tick === pickup.tick - 1 && !prev.ball.holder
      && pickupFrom?.x === pickup.at.x && pickupFrom.y === pickup.at.y;
    const project = (pos: Vec) => {
      const f = toFieldPt(pos);
      return this.s.fieldToWorld(f.fx, f.fy);
    };
    const world = (pos: Vec) => snap(project(pos));
    const pickupSpot = pickup && world(pickup.at);
    let reachingForBall = false;
    const phaseAge = Math.max(0, drawn - (cur.phase?.since ?? drawn));
    const brk = run ? runOnScene(cur, run) : heldUp ? null : breakScene(cur, phaseAge + heldTicks, phaseAge);
    if (brk) ctx.walkOff = new Map();
    for (let i = 0; i < cur.players.length; i++) {
      const c = cur.players[i]!;
      let p = this.before(prev, c);
      // Put somewhere new in a tick (the restart of a half): snap rather than streak across the pitch.
      let jumped = false;
      if (Math.hypot(c.x - p.x, c.y - p.y) > SNAP_M) {
        p = c;
        placed++;
        jumped = true;
      }
      const actor = this.s.players[c.side][c.slot];
      if (!actor) continue;
      if (c.who !== undefined) actor.wear?.(c.who);
      if (this.faded && !brk) actor.fade?.(1);
      this.fadeIn(actor, prev, cur, c, a);
      const bm = breakMan(brk, c);
      if (bm) actor.fade?.(bm.alpha);
      const on = offset(mobNow, c); const was = jumped ? on : offset(mobBefore, c);
      const member = ctx.tryScene?.mob.get(`${c.side}/${c.slot}`);
      if (member) {
        // Drawn on the move while the gather or the ease back carries him; facing the way he goes on screen.
        const step = Math.hypot(on.dx - was.dx + c.x - p.x, on.dy - was.dy + c.y - p.y);
        member.moving = step > MOB_STEP_M;
        const from = toFieldPt({ x: p.x + was.dx, y: p.y + was.dy }); const to = toFieldPt({ x: c.x + on.dx, y: c.y + on.dy });
        member.left = this.s.fieldToWorld(to.fx, to.fy).x < this.s.fieldToWorld(from.fx, from.fy).x;
      }
      if (bm && ctx.walkOff) {
        // Before his picture is made: it is what tells him to celebrate, slump or walk.
        const at = { x: c.x + bm.dx, y: c.y + bm.dy };
        ctx.walkOff.set(`${c.side}/${c.slot}`, { ...bm, ...(bm.toward ? { left: project({ x: at.x + bm.toward.x, y: at.y + bm.toward.y }).x < project(at).x } : {}) });
      }
      // A sin-binned man sits in his side's bin (#642); everyone else is where the sim (and a try's mob) has him.
      const picture = actor.paint ? playerPicture(c, p, cur.tick, cur.ball.holder, this.screenDir, ctx) : undefined;
      const ground = this.s.officials?.spot(c, cur) ?? { x: p.x + was.dx + (c.x + on.dx - p.x - was.dx) * a + (bm?.dx ?? 0), y: p.y + was.dy + (c.y + on.dy - p.y - was.dy) * a + (bm?.dy ?? 0) };
      const cue = ctx.highCatch;
      const plant = cue && (picture?.action === 'highReach' || picture?.action === 'airCatch')
        ? cue.contenders.find(v => v.side === c.side && v.slot === c.slot && v.who === c.who) : undefined;
      if (cue && plant && picture) {
        // The last step finishes at the plant. Feet rejoin the runner's path as he takes the ball.
        const weight = drawn < cue.plantTick ? a : plantWeight(cue, drawn);
        ground.x += (plant.x - ground.x) * weight;
        ground.y += (plant.y - ground.y) * weight;
        const beforeLift = beforeCatch?.arrivesTick === cue.arrivesTick ? beforeCatch.lift : 0;
        picture.lift = Math.round(beforeLift + ((picture.lift ?? 0) - beforeLift) * a);
      }
      if (cue && toHand && a < 1 && consecutive && prev.ball.flight?.via === 'kick'
        && cur.tick === cue.arrivesTick && picture?.possession && (picture.action === 'airCatch' || picture.action === 'catch')) {
        picture.possession = false;
        reachingForBall = true;
      }
      const f = toFieldPt(ground);
      const w = snap(this.s.fieldToWorld(f.fx, f.fy));
      if (pickup && pickupSpot && ((reaching && p !== c) || age >= 0) && !jumped && !brk && !mobNow && ctx.motionLive !== false
        && picture?.possession && (picture.action === 'catch' || picture.action === 'carry')
        && pickup.player.side === c.side && pickup.player.slot === c.slot && pickup.player.who === c.who
        && !ctx.contactPlayers?.has(`${c.side}/${c.slot}/${c.who}`)) {
        picture.action = 'groundPickup';
        picture.possession = !reaching;
        picture.frame = reaching ? (age < -.5 ? 0 : 1) : Math.min(5, 2 + Math.floor(age * 3 / PICKUP_RISE_TICKS));
        reachingForBall = reaching;
        if (picture.frame < 5) {
          delete picture.strideFrame;
          delete picture.movement;
          delete picture.tired;
          // The near hand meets the grounded sprite at its last real position. The feet and
          // shadow take the same small adjustment while the collector's run continues underneath.
          const feet = world(pickup.feet);
          const dx = pickupSpot.x - feet.x, dy = pickupSpot.y - feet.y;
          picture.left = dx === 0 ? picture.left : dx < 0;
          picture.facing = dy === 0 && picture.facing !== 'side' ? picture.facing : dy < 0 ? 'back' : 'front';
          const weight = reaching ? 1 + age : 1 - age / PICKUP_RISE_TICKS;
          w.x = Math.round(w.x + (dx - (picture.left ? -PICKUP_BALL_X : PICKUP_BALL_X)) * weight);
          w.y = Math.round(w.y + dy * weight);
        }
      }
      if (cue && cue.contenders.length > 1 && cue.releasedTick === undefined
        && cue.primary.side === c.side && cue.primary.slot === c.slot && cue.primary.who === c.who
        && (picture?.action === 'highReach' || picture?.action === 'airCatch' || picture?.action === 'catch')) {
        const hand = actor.ballAnchor?.(picture);
        if (hand) frontReach = { actor, feet: w, hand: { x: w.x + hand.x, y: w.y + hand.y - (picture.lift ?? 0) } };
      }
      // Feet y is the iso sort key; a tiny per-slot bias stops z-fighting flicker.
      actor.place(w.x, w.y, w.y + 1 + c.slot * 0.001 + (c.side === 'away' ? 0.0005 : 0));
      actor.setSpriteVisible?.(!c.absent);
      actor.setAbsent?.(!!c.absent);
      points.push({ player: { side: c.side, slot: c.slot, who: c.who ?? `${c.side}/${c.slot}` }, ...w });
      const faceLeft = screenFacing(c, p, this.screenDir).left;
      const cadence = c.pose === 'run' ? Math.max(0.45, Math.min(1.7, c.speed / CADENCE_SPEED)) : 1;
      if (actor.paint && picture) actor.paint(picture);
      else actor.play(c.pose as PlayerAnim, faceLeft, timeScale * cadence);
    }
    // In a tight aerial contest a nearer jersey can cover the oval for the whole landing.
    // Keep the primary reach visible from the plant through the tuck. The actual result can name a different fielder.
    let catchDepth = -Infinity;
    if (frontReach) {
      for (const other of points) {
        const dy = other.y - frontReach.feet.y;
        if (dy >= 0 && dy <= 12 && Math.abs(other.x - frontReach.hand.x) <= 14
          && other.y - frontReach.hand.y <= 40) catchDepth = Math.max(catchDepth, other.y + 1.04);
      }
      if (catchDepth > frontReach.feet.y + 1) frontReach.actor.place(frontReach.feet.x, frontReach.feet.y, catchDepth);
    }
    let layout: ContactLayout | null = null;
    let contactFacing: 'front' | 'back' = 'front';
    let offloadFrom: PlayerSnap | undefined;
    if (this.s.contact) {
      // A retained tackle picture belongs to live play. Whistle scenes move
      // the players independently, so clear the shared pile before laying
      // them out for the break (and reconstruct it normally after a seek back).
      this.contactState = brk ? null : advanceContactAnimation(this.contactState, cur);
      if (this.contactState) {
        if (heldUp) this.contactState.tick += Math.floor(heldTicks);
        const carrier = cur.players.find(p => p.side === this.contactState!.contact.carrier.side && p.slot === this.contactState!.contact.carrier.slot)!;
        const facing = screenFacing(carrier, this.before(prev, carrier), this.screenDir);
        contactFacing = facing.facing;
        const facts = this.contactState.contact;
        let throwAt: { x: number; y: number; gather: number } | undefined;
        if (facts.offload) {
          const from = toFieldPt(carrier), to = toFieldPt(facts.offload.to);
          const p0 = this.s.fieldToWorld(from.fx, from.fy), p1 = this.s.fieldToWorld(to.fx, to.fy);
          if (prev.tick + 1 === cur.tick && cur.tick === facts.startedTick
            && prev.ball.holder?.side === carrier.side && prev.ball.holder.slot === carrier.slot) offloadFrom = flightPlayer(prev, facts.carrier);
          throwAt = { x: p1.x - p0.x, y: p1.y - p0.y, gather: offloadFrom ? a : 1 };
        }
        layout = contactLayout(this.contactState, points, facing.left, throwAt);
        if (layout) for (const p of layout.feet) {
          const actor = this.s.players[p.player.side][p.player.slot];
          actor?.place(p.x, p.y, p.y + 1); actor?.setSpriteVisible?.(false);
        }
      }
      this.s.contact.paint(this.contactState, layout, contactFacing);
    }
    const pb = prev.ball;
    const cb = cur.ball;
    // The ball put on a mark (a set piece's restart) snaps the same way.
    const ballPlaced = Math.hypot(cb.x - pb.x, cb.y - pb.y) > BALL_SNAP_M;
    const ba = ballPlaced ? 1 : a;
    // A man walking off or huddling with the ball (#675) takes it with him.
    const carried = cb.holder ? breakMan(brk, cb.holder) : undefined;
    const bf = toFieldPt({ x: pb.x + (cb.x - pb.x) * ba + (carried?.dx ?? 0), y: pb.y + (cb.y - pb.y) * ba + (carried?.dy ?? 0) });
    const bw = snap(this.s.fieldToWorld(bf.fx, bf.fy));
    const beforeLift = pb.lift, currentLift = cb.lift;
    const lift = Math.round((beforeLift + (currentLift - beforeLift) * ba) * LIFT_PX_PER_M);
    // Heading and flight time for the ball's turn and spin: its screen step this tick, the climb included.
    const w0 = project(pb);
    const w1 = project(cb);
    const motion: BallMotion = ballPlaced
      ? { dx: 0, dy: 0, t: prev.tick + a }
      : { dx: w1.x - w0.x, dy: w1.y - w0.y - (currentLift - beforeLift) * LIFT_PX_PER_M, t: prev.tick + a };
    if ((fromHand || toHand) && (!cb.holder || reachingForBall || (toHand && cur.tick === ctx.highCatch?.arrivesTick))) {
      const centre = (w: Vec, h: number) => ({ x: Math.round(w.x), y: Math.round(w.y) - Math.round(h * LIFT_PX_PER_M) + BALL_CENTRE_Y });
      const tip = lerp(fromHand ?? centre(w0, beforeLift), toHand ?? centre(w1, currentLift), consecutive ? a : 1);
      this.kickTip = { ...tip, tick: cur.tick };
      motion.offsetX = tip.x - bw.x;
      motion.offsetY = tip.y - (bw.y - lift + BALL_CENTRE_Y);
    }
    // Which hand holds it, remembered per tick: a release hands the offset back over HAND_BLEND_TICKS.
    this.rememberHand(prev);
    this.rememberHand(cur, prev);
    for (const k of this.held.keys()) if (k < cur.tick - 8 || k > cur.tick + 1) this.held.delete(k);
    // The arrival snapshot has already resolved possession or set the ball down.
    // Use the previous flight for the last skip up to that tick.
    const flight = cb.flight ?? (cur.tick === prev.tick + 1 && cur.tick === pb.flight?.arrivesTick ? pb.flight : undefined);
    const grubber = flight?.grubber;
    const finishesOnTurf = !!flight && !cb.flight && cb.lift === 0 && cb.x === flight.to.x && cb.y === flight.to.y;
    if (reachingForBall && pickupSpot && !grubber) {
      this.s.ball.place(pickupSpot.x, pickupSpot.y, 0, pickupSpot.y + 2);
      this.s.focus?.carrier(null);
    } else if (cb.holder && !reachingForBall) {
      const h = cur.players.find((q) => q.side === cb.holder!.side && q.slot === cb.holder!.slot);
      const hand = h && screenFacing(h, this.before(prev, h), this.screenDir).left ? -4 : 4;
      this.s.ball.place(bw.x + hand, bw.y, lift, bw.y + 1.01 + cb.holder.slot * 0.001, motion);
      const drawn = (layout?.feet ?? (pickup ? points : undefined))?.find(p => p.player.side === cb.holder!.side && p.player.slot === cb.holder!.slot);
      this.s.focus?.carrier(brk ? null : { side: cb.holder.side, x: drawn?.x ?? bw.x, y: drawn?.y ?? bw.y });
    } else if (flight && grubber && drawn >= flight.startedTick && (drawn < flight.arrivesTick || finishesOnTurf)) {
      const u = (drawn - flight.startedTick) / (flight.arrivesTick - flight.startedTick);
      const skips = u * grubber.bounces;
      const remaining = grubber.bounces - skips;
      const from = project(flight.from), to = project(flight.to);
      const dir = Math.sign(to.x - from.x) || Math.sign(to.y - from.y) || 1;
      const spot = world(lerp(flight.from, flight.to, u));
      const height = Math.round(flightLift(flight.fromLift, grubber.peak, u, grubber.bounces) * LIFT_PX_PER_M);
      // Half a turn per skip lands on alternating tips. The last skip slows to rest on its side.
      const angle = dir * Math.PI * (skips + Math.min(0.5, remaining / 2));
      const shadowAlpha = Math.min(1, 2 * skips, 2 * remaining);
      this.s.ball.place(spot.x, spot.y, height, spot.y + 2, { ...motion, tumble: { angle, shadowAlpha } });
      this.s.focus?.carrier(null);
    } else if (this.kickTip) {
      // Sort the last few inches in front of the reaching hands, even across the iso depth axis.
      const reaches = points.filter(p => ctx.highCatch?.contenders.some(c => c.side === p.player.side && c.slot === p.player.slot));
      this.s.ball.place(bw.x, bw.y, lift, Math.max(catchDepth, bw.y, ...reaches.map(p => p.y)) + 2, motion);
      this.s.focus?.carrier(null);
    } else {
      const contact = this.contactState;
      const offload = contact?.kind === 'offload' && layout ? this.s.contact?.offloadAnchor?.(contact, layout) : undefined;
      const flightTick = offload ? (cur.tick - prev.tick <= 1 ? drawn : cur.tick) : motion.t;
      const offset = passSpriteOffset(cur, flightTick, (ref, endpoint, flight) => {
        const player = flightPlayer(cur, ref)!;
        const actor = this.s.players[ref.side]?.[ref.slot];
        if (endpoint === 'release' && offload) {
          const carried = offloadFrom && actor?.ballAnchor?.(playerPicture(offloadFrom, offloadFrom, prev.tick, prev.ball.holder, this.screenDir));
          return carried ? { x: carried.x + (offload.x - carried.x) * a, y: carried.y + (offload.y - carried.y) * a } : offload;
        }
        if (!actor?.ballAnchor) return undefined;
        if (endpoint === 'release') {
          const heading = flight.source!;
          const face = screenPlayerFacing(heading, heading, this.screenDir);
          const launchPlayer: PlayerSnap = { ...ref, x: flight.from.x, y: flight.from.y, pose: 'run', headX: heading.headX, headY: heading.headY, speed: heading.speed, odometer: heading.odometer, legs: heading.legs, blown: heading.blown };
          const tired = tiredLevel(launchPlayer);
          return actor.ballAnchor({ who: ref.who, action: 'carry', frame: 0, strideFrame: strideFor(launchPlayer, launchPlayer, flight.startedTick), ...(tired ? { tired } : {}), possession: true, ...face });
        }
        const picture = playerPicture(player, this.before(prev, player), cur.tick, null, this.screenDir, ctx);
        if (!['idle', 'run', 'receive'].includes(picture.action) || ctx.contactPlayers?.has(`${ref.side}/${ref.slot}/${ref.who}`)) return undefined;
        const anchor = actor.ballAnchor({ ...picture, action: 'catch', frame: 0, possession: true });
        const actual = points.find(p => p.player.side === ref.side && p.player.slot === ref.slot && p.player.who === ref.who);
        if (!actual) return undefined;
        const target = toFieldPt(flight.to), aimed = this.s.fieldToWorld(target.fx, target.fy);
        return { x: anchor.x + actual.x - aimed.x, y: anchor.y + actual.y - aimed.y };
      }, LIFT_PX_PER_M);
      if (offset) {
        // The release is in front of the shared bodies even when the defender's feet sort lower.
        const depth = offload && flightTick < contact!.contact.startedTick + 2
          ? Math.max(bw.y + 2, ...layout!.feet.map(p => p.y + 1.03)) : bw.y + 2;
        this.s.ball.place(bw.x, bw.y, lift, depth, { ...motion, offsetX: offset.x, offsetY: offset.y });
      }
      else {
        const hand = this.handAt(prev.tick) * (1 - a) + (cb.flight?.grubber ? 0 : this.handAt(cur.tick) * a);
        this.s.ball.place(bw.x + hand, bw.y, lift, bw.y + 2, motion);
      }
      this.s.focus?.carrier(null);
    }
    this.s.officials?.draw(prev, cur, a, heldTicks);
    if (placed >= CUT_BODIES) this.s.cut?.();
    this.faded = !!brk;
    // Held balls are painted once in the player's hands (or the shared tackle).
    const embedded = !reachingForBall && !!cb.holder && !!this.s.players[cb.holder.side][cb.holder.slot]?.paint;
    this.s.ball.setRendered?.(!embedded);
  }

  /** A substitute (the slot's man changed since the tick before) fades in over FADE_TICKS; anyone else is opaque. */
  private fadeIn(actor: ActorView, prev: Snapshot, cur: Snapshot, c: PlayerSnap, a: number): void {
    if (!actor.fade) return;
    const key = `${c.side}/${c.slot}`;
    const old = prev.players.find((q) => q.side === c.side && q.slot === c.slot);
    if (old && old.who !== c.who) this.came.set(key, cur.tick);
    const tick = this.came.get(key);
    if (tick === undefined) return;
    // From the tick before he came on (nothing) to FADE_TICKS later (all of him).
    const f = (prev.tick + a - (tick - 1)) / FADE_TICKS;
    if (f >= 1 || f < 0) this.came.delete(key);
    actor.fade(f < 0 ? 1 : Math.min(1, f));
  }

  /** The same player a tick earlier, or himself when the slot changed hands. */
  private before(prev: Snapshot, c: PlayerSnap): PlayerSnap {
    const before = prev.players.find(p => p.side === c.side && p.slot === c.slot);
    return before && before.who === c.who ? before : c;
  }

  /** The hand offset still on the ball at `tick`: all of it while held and on the release, none HAND_BLEND_TICKS later. */
  private handAt(tick: number): number {
    const now = this.held.get(tick);
    if (now) return now;
    for (let n = 0; n < HAND_BLEND_TICKS; n++) {
      const hand = this.held.get(tick - n - 1);
      if (hand) return hand * (1 - n / HAND_BLEND_TICKS);
    }
    return 0;
  }
}
