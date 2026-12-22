import { reducedMotionQuery } from '../../../match/view/impact';
import { shoulderAdvantage } from './collisions';
import { emptyTackle, fallenTackler, lowEscape, missFrame, type MissFrame } from './miss';
import { MISS_FOOT } from './missEffects';
import Phaser from 'phaser';
import { rollSource, turfRoll } from './heel';
import { BALL_CENTRE_Y } from '../../../match/view/aerialBall';
import { defaultHighCatchLift } from '../../../match/view/bombContest';
import { highlight } from './highlights';
import { ImpactTurf } from './impactTurf';
import { CornerView, finishPicture, tryDiveTravel } from './finish';
import { bootRelease, kickBeat } from './strike';
import { CONTACT_FOOT, CONTACT_H, CONTACT_W, CONTACT_X, offloadBallCentre } from '../../../art/prototype/contact';
import type { ContactAnimation } from '../../../match/view/contactAnimation';
import type { ContactLayout } from '../../../match/view/contactLayout';
import { CENTRE, FOOT, HEIGHT, WIDTH } from '../../../art/prototype/player';
import type { PlayerSnap, Side, Snapshot } from '../../../match/core/snapshot';
import { LiveView, type ActorView, type BallView } from '../../../match/view/liveView';
import type { PlayerPicture } from '../../../match/view/playerPicture';
import type { SidelineTexture } from '../../../scenes/matchOfficials';
import type { MatchScene } from '../../../scenes/MatchScene';
import type { MatchActor } from '../../../scenes/matchPlayers';
import type { TeamSheet } from '../../../sim/events';
import { hand, matchCast, type ClubCast, type Size, type Uniform } from './frame';
import { approachKick, chibiHighCatchLift, watchKick } from './aerial';
import { pairPose } from './duo';
import { hold } from './hold';
import { aim } from './passing';
import { movement, travelView } from './plant';
import { canPaint, passage, sharedContact } from './passage';
import { substep, type PitchPicture } from './pose';
import { standing } from './standing';
import type { Sight } from './sight';
import { DEFAULTS, Tiles, type TrialOptions } from './tiles';

export type Choice = 'game' | Size;

interface Request {
  actor: MatchActor;
  slot: string;
  original: string;
  requestedAt?: number;
  who?: Uniform;
  person?: PlayerSnap;
  picture?: PitchPicture;
  texture?: string;
  hidden?: boolean;
  miss?: MissFrame;
}

function restore(r: Request) {
  const sprite = r.actor.sprite;
  if (sprite.texture.key !== r.original) sprite.setTexture(r.original).setScale(1);
}

function show(r: Request, size: Size) {
  const p = r.picture!, s = r.actor.sprite;
  if (r.miss) {
    const m = r.miss;
    r.actor.place(m.x, m.y, m.ground ? -79_998 : m.y + 1);
    if (m.ground) r.actor.setAbsent(true);
    s.setTexture(r.texture!).setScale(.5).setOrigin(.5, MISS_FOOT).setFlipX(m.left).setY(m.y);
    return;
  }
  if (s.texture.key !== r.texture) s.setTexture(r.texture!).setScale(WIDTH / size);
  s.setOrigin((p.left ? WIDTH - CENTRE : CENTRE) / WIDTH, FOOT / HEIGHT)
    .setFlipX(p.left).setY(r.actor.groundY - (p.lift ?? 0));
}

/**
 * LiveView sends each actor one picture, then asks for the hand positions and draws the ball.
 * Buffer only those pictures. Decide once for everyone before the first pass anchor is read.
 * Each actor still owns its placement, depth, shirt changes, fade, visibility, shadow and ring.
 */
class Drawing {
  private readonly cast: ReturnType<typeof matchCast>;
  private readonly corner = new CornerView();
  private readonly turf: ImpactTurf;
  private readonly requests = new Map<string, Request>();
  private readonly order: Request[] = [];
  private snapshot!: Snapshot;
  private previous!: Snapshot;
  private readonly screenDir: number;
  private visualTime = 0;
  private readonly motionQuery = reducedMotionQuery();
  reduced = !!this.motionQuery?.matches;
  private pending = 0;
  private failure = '';
  private candidate = false;
  get usingTrial(): boolean { return this.candidate; }
  get preparing(): boolean { return this.pending > 0; }
  private waiting = false;
  private readonly originalPair: string | undefined;
  private pairDraws = 0;
  private grip: Sight | undefined;
  private roll: ReturnType<typeof turfRoll>;
  private strike: ReturnType<typeof bootRelease>;
  private draws = 0;
  private trials = 0;
  private unavailable = 0;
  private reason = 'game';
  get renderReason(): string { return this.reason; }
  tiles: Tiles | null = null;
  readonly players: Record<Side, ActorView[]>;

  constructor(private readonly scene: MatchScene, sheets: Record<Side, TeamSheet>, club?: ClubCast) {
    this.cast = matchCast(sheets, club);
    this.turf = new ImpactTurf(scene);
    this.originalPair = scene.contact?.sprite.texture.key;
    this.screenDir = Math.sign(scene.fieldToWorld(60, 50).x - scene.fieldToWorld(40, 50).x) || 1;
    const wrap = (side: Side) => scene.players[side].map((actor, slot): ActorView => {
      const r: Request = { actor, slot: side + '-' + slot, original: actor.sprite.texture.key };
      this.requests.set(r.slot, r);
      return {
        place: (x, y, depth) => actor.place(x, y, depth),
        play: (anim, left, speed) => actor.play(anim, left, speed),
        wear: who => actor.wear(who),
        fade: alpha => actor.fade(alpha),
        setSpriteVisible: visible => actor.setSpriteVisible(visible),
        setAbsent: absent => actor.setAbsent(absent),
        get groundY() { return actor.groundY; },
        paint: picture => this.request(r, picture),
        ballAnchor: picture => this.anchor(r, picture),
      };
    });
    this.players = { home: wrap('home'), away: wrap('away') };
  }

  select(choice: Choice, options: TrialOptions = DEFAULTS) {
    this.dispose(false);
    if (choice !== 'game') this.tiles = new Tiles(this.scene, choice, options);
  }

  launch(s: Snapshot, prev = s, alpha = 1) {
    if (!this.tiles || this.failure || s.ball.flight?.via !== 'kick') return;
    return bootRelease(prev, s, alpha, this.screenDir, (x, y) => this.scene.fieldToWorld(x, y));
  }

  get strikeTip() {
    return this.candidate ? this.strike : undefined;
  }

  begin(prev: Snapshot, s: Snapshot, alpha: number) {
    this.reduced = !!this.motionQuery?.matches;
    this.corner.restore();
    this.turf.clear();
    this.previous = prev;
    this.visualTime = prev.tick + 1 === s.tick ? prev.tick + alpha : s.tick;
    this.draws++;
    this.candidate = false;
    this.snapshot = s;
    this.order.length = 0;
    this.pending = 0;
    this.waiting = false;
    this.grip = undefined;
    this.strike = this.launch(s, prev, alpha);
    this.roll = this.tiles && s.phase?.kind === 'ruck'
      ? turfRoll(prev, s, alpha, (x, y) => this.scene.fieldToWorld(x, y)) : undefined;
    this.reason = !this.tiles ? 'game' : this.failure ? 'unavailable' : passage(s) && (!s.contact || this.scene.contact) ? '' : 'scene';
    if (!this.reason) for (const p of s.players) {
      const r = this.requests.get(p.side + '-' + p.slot);
      if (!r || r.requestedAt === this.draws) {
        this.reason = 'identity';
        this.pending = 0;
        break;
      }
      r.person = p;
      r.requestedAt = this.draws;
      this.pending++;
    }
  }

  private request(r: Request, p: PlayerPicture) {
    r.picture = p;
    if (!this.pending) {
      restore(r);
      r.actor.paint(p);
      return;
    }
    this.order.push(r);
    if (--this.pending === 0) {
      // LiveView supplies the true participants after it has positioned the actors.
      if (this.scene.contact) this.waiting = true;
      else this.finish();
    }
  }

  private earlier({ side, slot, who }: PlayerSnap) {
    return this.previous.players.find(p => p.side === side && p.slot === slot && p.who === who);
  }

  private restorePair() {
    const s = this.scene.contact?.sprite;
    if (s && this.originalPair && s.texture.key !== this.originalPair) s.setTexture(this.originalPair).setScale(1);
  }

  contact(state: ContactAnimation | null, layout: ContactLayout | null, facing: 'front' | 'back') {
    const layer = this.scene.contact!;
    if (this.waiting) {
      this.waiting = false;
      if (layout && state && sharedContact(this.snapshot, state, layout)) {
        this.finish(layout, facing, state);
        if (this.candidate) return;
      } else if (!layout) {
        this.finish();
      } else {
        this.reason = 'contact';
        this.ordinary();
      }
    }
    this.restorePair();
    layer.paint(state, layout, facing);
  }

  /** Wait until both pictures exist. A previous defender can still be getting up
   * while the same carrier steps another man. Only pair the current contest. */
  private pairEscapes() {
    for (const r of this.order) {
      const miss = r.person!.miss;
      if (!r.miss || !miss || !lowEscape(r.miss.reaction)) continue;
      const runner = this.requests.get(miss.carrier.side + '-' + miss.carrier.slot);
      const p = runner?.picture;
      if (!runner || !p?.possession || p.who !== miss.carrier.who || runner.hidden) continue;
      const current = miss.move === 'step'
        ? p.jink !== undefined && runner.person?.step?.startedTick === miss.tick
        : p.action === 'fend' && runner.person?.poseUntil === miss.tick + 6;
      if (current) runner.picture = { ...p, lowEscape: true };
    }
  }

  private finish(layout?: ContactLayout, facing: 'front' | 'back' = 'front', state?: ContactAnimation) {
    const tiles = this.tiles!;
    let hasMiss = false;
    // LiveView has grouped the bodies for contact. Give the falling tacklers
    // their own sprites and shadows all the way through their recovery.
    const separate = !!layout && !this.reduced && tiles.size === 88 && state?.kind === 'break' &&
      state.joined.every(({ player }) => this.requests.get(player.side + '-' + player.slot)?.person?.fall?.tick === state.resolvedTick);
    for (const r of this.order) {
      delete r.miss;
      const picture = r.picture!;
      const player = r.person!;
      // Short-handed teams have a real slot with no team-sheet entry. LiveView
      // has hidden its ring, shadow and sprite. No substitute should appear.
      if (player.absent && !picture.possession) {
        r.hidden = true;
        delete r.who;
        continue;
      }
      const who = this.cast[player.side].get(picture.who);
      if (!who || !canPaint(this.snapshot, player, picture, layout)) {
        this.reason = who ? 'pose-' + picture.action : 'identity';
        break;
      }
      // The holder has already changed in the snapshot. Leave the hands open
      // until the interpolated ball has actually reached the receiving boot.
      if (this.roll?.pickup && picture.possession && picture.action !== 'dummyHalf') this.roll = undefined;
      const catching = this.roll?.pickup && picture.possession;
      const handling = aim(catching ? { ...picture, possession: false } : picture, who, this.previous, this.snapshot, this.screenDir);
      const watching = watchKick(handling, player, this.snapshot, this.screenDir, !this.reduced);
      r.picture = movement(watching, player, this.snapshot.tick,
        { x: r.actor.sprite.x, y: r.actor.groundY }, (fx, fy) => this.scene.fieldToWorld(fx, fy));
      r.picture = standing(r.picture, player, this.earlier(player), this.snapshot, this.screenDir, this.reduced);
      r.picture = finishPicture(kickBeat(r.picture, player, this.snapshot.tick, this.screenDir), player, this.snapshot, this.screenDir, this.reduced, this.visualTime);
      r.hidden = !!layout?.feet.some(f => f.player.side === player.side && f.player.slot === player.slot);
      r.who = who;
      const dummy = this.snapshot.dummyPass;
      if (!this.reduced && dummy && picture.action === 'dummyPass' && picture.frame % 3 === 1) {
        const age = this.snapshot.tick - dummy.startedTick;
        r.picture = { ...r.picture, showBall: age === 2 ? 2 : 1 };
      }
      if (player.fall && player.pose === 'down' && !this.reduced && tiles.size === 88 && (!r.hidden || separate) && !picture.possession) {
        const f = player.fall;
        const runner = this.cast[f.carrier.side].get(f.carrier.who);
        r.hidden = false;
        r.miss = fallenTackler(f, this.visualTime, this.screenDir,
          { x: r.actor.sprite.x, y: r.actor.groundY }, (x, y) => this.scene.fieldToWorld(x, y),
          runner ? shoulderAdvantage(runner.look, who.look) : 0);
      } else if (player.dummyBite && !this.reduced && !r.hidden && !picture.possession &&
          ['guard', 'run', 'idle', 'handsOnHips'].includes(picture.action)) {
        const m = emptyTackle(player.dummyBite, this.visualTime, this.screenDir, { x: r.actor.sprite.x, y: r.actor.groundY });
        if (m) r.miss = { ...m, highlight: highlight('dummy', player.dummyBite.startedTick, player) };
      } else if (player.miss && !this.reduced && !r.hidden && !picture.possession &&
          ['wrongFoot', 'tackled', 'down', 'idle', 'run', 'guard', 'handsOnHips'].includes(picture.action)) {
        const m = missFrame(player.miss, Math.max(this.visualTime, player.miss.tick), this.screenDir,
          { x: r.actor.sprite.x, y: r.actor.groundY }, (fx, fy) => this.scene.fieldToWorld(fx, fy));
        if (m) {
          r.miss = m;
          hasMiss = true;
        }
      }
    }
    if (!this.reason) {
      try {
        if (hasMiss) this.pairEscapes();
        let misses = 0;
        for (const r of this.order) {
          if (!r.hidden) r.texture = r.miss ? tiles.miss(misses++, r.who!, r.miss)
            : tiles.prepare(r.slot, r.who!, r.picture!, substep(r.person!, r.picture!));
        }
        if (layout && state) layout = hold(layout, state, p => {
          const entry = this.requests.get(p.side + '-' + p.slot)!;
          return { player: entry.person!, person: entry.who!, picture: entry.picture! };
        }, this.screenDir, this.reduced);
        if (separate && layout) {
          layout = { ...layout, feet: layout.feet.slice(0, 1), pose: { ...layout.pose, defenders: [] } };
        }
        const pair = layout && tiles.pair(layout, p => this.cast[p.side].get(p.who)!, facing);
        for (const r of this.order) {
          if (r.hidden) continue;
          const age = r.picture!.scoreAge;
          if (age !== undefined && !this.reduced) {
            const dir = r.picture!.left ? -1 : 1;
            const travel = tryDiveTravel(age);
            const x = r.actor.sprite.x + dir * travel;
            const y = r.actor.groundY + dir * this.screenDir * travel * .5;
            r.actor.place(x, y, y + 1);
            if (age < 19 && tiles.size === 88 && highlight('dive', r.person!.tryTick!, r.person!)) {
              const lift = (r.picture!.lift ?? 0) * 2;
              r.picture = { ...r.picture!, lift };
              this.turf.comet(x, y, dir, age, lift);
            }
            this.turf.slide(x, y, dir, age);
          }
          if (!this.reduced && tiles.size === 88 && r.picture!.jump) {
            const cue = this.snapshot.highCatch ?? this.snapshot.bombContest;
            const receiver = cue?.players[cue.players.length - 1];
            if (cue && receiver && receiver.who === r.picture!.who && receiver.side === r.person!.side &&
                receiver.slot === r.person!.slot && cue.releasedTick === undefined &&
                highlight(cue.players.length === 2 ? 'contest' : 'catch', cue.arrivesTick, receiver)) {
              this.turf.wings(r.actor.sprite.x, r.actor.groundY, this.visualTime - cue.arrivesTick, r.picture!.lift ?? 0);
            }
          }
          if (separate && r.miss && r.person?.fall) r.actor.setSpriteVisible(true);
          show(r, tiles.size);
        }
        if (pair && layout) {
          if (state && !this.reduced) this.turf.contact(state, layout, this.visualTime);
          const s = this.scene.contact!.sprite;
          if (s.texture.key !== pair) s.setTexture(pair).setScale(WIDTH / tiles.size);
          s.setOrigin((layout.left ? CONTACT_W - CONTACT_X : CONTACT_X) / CONTACT_W, CONTACT_FOOT / CONTACT_H)
            .setFlipX(layout.left).setPosition(layout.x, layout.y)
            .setDepth(Math.max(...layout.feet.map(p => p.y)) + 1.02).setVisible(true);
          const { ball } = pairPose(layout.pose, p => this.cast[p.side].get(p.who)!, tiles.size);
          if (!layout.pose.offloadRelease) this.grip = {
            x: layout.x + (ball[0] + 4 - CONTACT_X) * (layout.left ? -1 : 1),
            y: layout.y + ball[1] + 3 - CONTACT_FOOT, depth: s.depth,
          };
          this.pairDraws++;
        }
        this.candidate = true;
        this.trials++;
        this.reason = 'trial';
        return;
      } catch (e) {
        // Fail closed for the rest of this selection. Choosing another size can retry.
        this.reason = 'unavailable';
        this.failure = String(e);
        this.unavailable++;
      }
    }
    this.ordinary();
  }

  /** The dive draws the scorer ahead of his simulated spot. The carrier's ring stays
   * with his own under his feet, from the grounding until the conversion. */
  ringAt(t: { side: Side; x: number; y: number } | null) {
    const scorer = t && this.candidate && this.order.find(r => !r.hidden && r.picture?.scoreAge !== undefined);
    return scorer ? { side: scorer.person!.side, x: scorer.actor.sprite.x, y: scorer.actor.groundY } : t;
  }

  /** Keep the original ground anchor and velocity for the match camera. */
  readonly ball: BallView = {
    place: (x, y, lift, depth, motion) => {
      const tip = this.strikeTip;
      if (tip && motion) {
        return this.scene.ball.place(x, y, lift, depth, {
          ...motion, offsetX: tip.x - x, offsetY: tip.y - (y - lift + BALL_CENTRE_Y),
        });
      }
      const roll = this.candidate && this.roll;
      if (!roll || !motion) return this.scene.ball.place(x, y, lift, depth, motion);
      // Dummy half can be moving across the original target. Follow that
      // last step into the palms, then let the held picture take over.
      const r = roll.receiver && this.requests.get(roll.receiver.side + '-' + roll.receiver.slot);
      const hands = r?.picture?.action === 'dummyHalf' && !r.hidden ? r.actor.sprite : undefined;
      const dx = hands ? (hands.x - roll.to.x) * roll.follow : 0;
      const dy = hands ? (hands.y - roll.to.y) * roll.follow : 0;
      const offsetX = (roll.pickup?.x ?? x) + dx - x;
      const offsetY = (roll.pickup?.y ?? y) + dy - y;
      const front = hands && roll.follow > 0 ? Math.max(depth, hands.depth + .01) : depth;
      this.scene.ball.place(x, y, 0, front, {
        ...motion, offsetX, offsetY, tumble: { angle: roll.angle, shadowAlpha: 0 },
      });
    },
    setRendered: visible => this.scene.ball.setRendered(visible || (this.candidate && this.roll?.pickup !== undefined)),
  };

  private ordinary() {
    for (const r of this.order) {
      restore(r);
      r.actor.paint(r.picture!);
    }
  }

  offload(state: ContactAnimation, layout: ContactLayout) {
    if (!this.candidate) return this.scene.contact!.offloadAnchor(state, layout);
    const carrier = state.contact.carrier;
    const at = offloadBallCentre(state, layout.pose, this.cast[carrier.side].get(carrier.who)!.look);
    if (at) return { x: (at[0] - CONTACT_X) * (layout.left ? -1 : 1), y: at[1] - CONTACT_FOOT };
    return undefined;
  }

  private anchor(r: Request, p: PlayerPicture) {
    // Aerial flight reads the landing hand before the first actor is placed.
    // The cast is already known, even on a seek or a substitution.
    if (!this.candidate && this.pending && r.person && r.person.who === p.who) {
      const early = this.cast[r.person.side].get(p.who);
      if (early) return hand(early, p, substep(r.person, p));
    }
    if (!this.candidate || !r.who || !r.person || p.who !== r.picture?.who) return r.actor.ballAnchor(p);
    const source = this.snapshot.ball.flight?.source;
    const launch = p.action === 'carry' && source?.player.who === p.who ? source : undefined;
    const step = launch ? { odometer: launch.odometer, slot: launch.player.slot } : r.person;
    const sample = aim(p, r.who, this.previous, this.snapshot, this.screenDir);
    return hand(r.who, travelView(sample, launch ?? r.person), substep(step, p));
  }

  readonly sideline: SidelineTexture = frame => {
    try {
      const tiles = this.tiles!;
      if (frame.role === 'bench') return tiles.bench(frame, this.cast[frame.side]);
      if (frame.role === 'exit') {
        const person = this.cast[frame.side].get(frame.who);
        if (!person) throw new Error('Missing outgoing player');
        return tiles.prepare(`exit-${frame.side}-${frame.seat}`, person, {
          who: frame.who, action: 'run', possession: false, facing: frame.facing, left: frame.left,
          frame: frame.stride % 6, strideFrame: frame.stride, ...(frame.tired && { tired: frame.tired }),
        }, 0);
      }
      return tiles.official(frame);
    } catch (e) {
      // Retry the entire picture with game art in the same draw.
      this.failure = String(e);
      return undefined;
    }
  };

  protect(): boolean {
    if (!this.candidate || !this.tiles) return true;
    try {
      if (this.failure) throw new Error(this.failure);
      const loose = this.scene.ball.sprite;
      let point = this.grip;
      if (loose.visible) point = this.roll ? { x: loose.x, y: loose.y, depth: loose.depth, gathering: true } : loose;
      else if (!point) {
        const r = this.order.find(entry => entry.picture?.possession);
        if (!r) throw new Error('Missing ball owner');
        const p = r.picture!, s = r.actor.sprite;
        const at = hand(r.who!, p, substep(r.person!, p));
        point = { x: s.x + at.x, y: s.y + at.y, depth: s.depth,
          ...(p.action === 'airCatch' && p.frame < 5 ? { gathering: true } : {}) };
      }
      // Keep the ruck player's outline visible as the markers peel away.
      // At release the stationary dummy half can still overlap the runner.
      const flight = this.snapshot.ball.flight;
      const atRuck = this.snapshot.phase?.kind === 'ruck';
      const passing = flight?.via === 'pass' && !flight.source?.speed && flight.source?.player;
      // Keep the scorer readable as the last defender crosses the line.
      const active = this.snapshot.phase?.kind === 'try'
        ? this.order.find(r => !r.hidden && r.picture?.scoreAge !== undefined)
        : (atRuck || passing) && this.order.find(r => !r.hidden && (atRuck
          ? r.picture?.action === 'ptb' || r.picture?.action === 'dummyHalf'
          : r.picture?.action === 'pass' && passing && r.picture.who === passing.who));
      const clear = active ? { slot: active.slot, sprite: active.actor.sprite,
        scoring: active.picture?.scoreAge !== undefined } : undefined;
      if (clear?.scoring && this.scene.officials) this.corner.show(clear.sprite, this.scene.officials.sideline);
      for (const r of this.order) {
        if (r.hidden) continue;
        const s = r.actor.sprite;
        if (!r.miss) this.tiles.protect(r.slot, s, point, clear);
        else if (s.depth >= point.depth && Math.abs(s.x - point.x) < 37 && Math.abs(s.y - point.y) < 42) {
          // Never let the wider dive or debris cover the ball.
          s.setDepth(point.depth - .01);
        }
      }
      return true;
    } catch (e) {
      this.failure = String(e);
      this.trials--;
      this.unavailable++;
      return false;
    }
  }

  report() {
    return {
      pairs: this.pairDraws, reason: this.reason, failure: this.failure, draws: this.draws, trials: this.trials,
      unavailable: this.unavailable, size: this.tiles?.size ?? 0, ...this.tiles?.report(),
    };
  }

  dispose(shutdown: boolean) {
    if (!shutdown) {
      this.corner.restore();
      this.scene.officials?.restoreSideline();
      for (const r of this.requests.values()) restore(r);
      this.restorePair();
    }
    this.turf.destroy();
    this.tiles?.close(shutdown);
    this.tiles = null;
    this.failure = '';
    this.candidate = false;
  }
}

export class TrialView extends LiveView {
  readonly drawing: Drawing;

  constructor(scene: MatchScene, sheets: Record<Side, TeamSheet>, club?: ClubCast) {
    const drawing = new Drawing(scene, sheets, club);
    const officials = scene.officials;
    super({
      players: drawing.players, ball: drawing.ball, focus: { carrier: t => scene.focus.carrier(drawing.ringAt(t)) },
      // preparing is true exactly while this frame is being painted with the trial players (pending draws);
      // a frame that falls back to the ordinary players keeps the plain flight path.
      approachKick: (point, above, t) => drawing.preparing || drawing.usingTrial ? approachKick(point, above, t, !drawing.reduced) : point,
      highCatchLift: (action, frame, contested) => drawing.reduced || !(drawing.preparing || drawing.usingTrial)
        ? defaultHighCatchLift(action, frame, contested) : chibiHighCatchLift(action, frame, contested),
      fieldToWorld: (x, y) => scene.fieldToWorld(x, y), cut: () => scene.cut(),
      ...(scene.contact ? { contact: {
        paint: (state, layout, facing) => drawing.contact(state, layout, facing),
        offloadAnchor: (state, layout) => drawing.offload(state, layout),
      } } : {}),
      ...(officials ? { officials: {
        spot: (p, s) => officials.spot(p, s),
        draw: (prev, cur, a, held) => officials.draw(prev, cur, a, held, drawing.usingTrial ? drawing.sideline : undefined),
      } } : {}),
    });
    this.drawing = drawing;
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => drawing.dispose(true));
  }

  override get largePlayers(): boolean { return this.drawing.usingTrial; }

  override kickPoint(s: Snapshot, previous = s) {
    // Only a frame painted with the trial players starts the trail at the boot; a fallback frame keeps the ordinary spot.
    return (this.drawing.usingTrial ? this.drawing.launch(s) : undefined) ?? super.kickPoint(s, previous);
  }

  override draw(...args: Parameters<LiveView['draw']>) {
    const release = rollSource(args[1]);
    if (release) this.rememberHand(release);
    this.drawing.begin(args[0], args[1], args[2]);
    super.draw(...args);
    const tip = this.drawing.strikeTip;
    if (tip) this.kickTip = { ...tip, tick: args[1].tick };
    // Only now are both the independent flight and the shared grip positioned.
    if (!this.drawing.protect()) {
      this.drawing.begin(args[0], args[1], args[2]);
      super.draw(...args);
    }
  }
}
