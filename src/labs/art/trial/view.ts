import Phaser from 'phaser';
import { rollSource } from './heel';
import { CONTACT_FOOT, CONTACT_H, CONTACT_W, CONTACT_X, offloadBallCentre, standContact } from '../../../art/prototype/contact';
import type { ContactAnimation } from '../../../match/view/contactAnimation';
import type { ContactLayout } from '../../../match/view/contactLayout';
import { CENTRE, FOOT, HEIGHT, WIDTH } from '../../../art/prototype/player';
import type { PlayerSnap, Side, Snapshot } from '../../../match/core/snapshot';
import { LiveView, type ActorView } from '../../../match/view/liveView';
import type { PlayerPicture } from '../../../match/view/playerPicture';
import type { MatchScene } from '../../../scenes/MatchScene';
import type { MatchActor } from '../../../scenes/matchPlayers';
import type { TeamSheet } from '../../../sim/events';
import { hand, matchCast, type ClubCast, type Size, type Uniform } from './frame';
import { aim } from './passing';
import { movement } from './plant';
import { canPaint, passage, sharedContact } from './passage';
import { substep, type PitchPicture } from './pose';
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
}

function restore(r: Request) {
  const sprite = r.actor.sprite;
  if (sprite.texture.key !== r.original) sprite.setTexture(r.original).setScale(1);
}

function show(r: Request, size: Size) {
  const p = r.picture!, s = r.actor.sprite;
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
  private readonly requests = new Map<string, Request>();
  private readonly order: Request[] = [];
  private snapshot!: Snapshot;
  private previous!: Snapshot;
  private readonly screenDir: number;
  private pending = 0;
  private failure = '';
  private candidate = false;
  private waiting = false;
  private readonly originalPair: string | undefined;
  private pairDraws = 0;
  private grip: Sight | undefined;
  private draws = 0;
  private trials = 0;
  private unavailable = 0;
  private reason = 'game';
  tiles: Tiles | null = null;
  readonly players: Record<Side, ActorView[]>;

  constructor(private readonly scene: MatchScene, sheets: Record<Side, TeamSheet>, club?: ClubCast) {
    this.cast = matchCast(sheets, club);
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

  begin(prev: Snapshot, s: Snapshot) {
    this.previous = prev;
    this.draws++;
    this.candidate = false;
    this.snapshot = s;
    this.order.length = 0;
    this.pending = 0;
    this.waiting = false;
    this.grip = undefined;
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

  private restorePair() {
    const s = this.scene.contact?.sprite;
    if (s && this.originalPair && s.texture.key !== this.originalPair) s.setTexture(this.originalPair).setScale(1);
  }

  contact(state: ContactAnimation | null, layout: ContactLayout | null, facing: 'front' | 'back') {
    const layer = this.scene.contact!;
    if (this.waiting) {
      this.waiting = false;
      if (layout && state && sharedContact(this.snapshot, state, layout)) {
        this.finish(layout, facing);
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

  private finish(layout?: ContactLayout, facing: 'front' | 'back' = 'front') {
    const tiles = this.tiles!;
    for (const r of this.order) {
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
      const handling = aim(picture, who, this.previous, this.snapshot, this.screenDir);
      r.picture = movement(handling, player, this.snapshot.tick,
        { x: r.actor.sprite.x, y: r.actor.groundY }, (fx, fy) => this.scene.fieldToWorld(fx, fy));
      r.hidden = !!layout?.feet.some(f => f.player.side === player.side && f.player.slot === player.slot);
      r.who = who;
    }
    if (!this.reason) {
      try {
        for (const r of this.order) {
          if (!r.hidden) r.texture = tiles.prepare(r.slot, r.who!, r.picture!, substep(r.person!, r.picture!));
        }
        const pair = layout && tiles.pair(layout, p => this.cast[p.side].get(p.who)!, facing);
        for (const r of this.order) {
          if (!r.hidden) show(r, tiles.size);
        }
        if (pair && layout) {
          const s = this.scene.contact!.sprite;
          if (s.texture.key !== pair) s.setTexture(pair).setScale(WIDTH / tiles.size);
          s.setOrigin((layout.left ? CONTACT_W - CONTACT_X : CONTACT_X) / CONTACT_W, CONTACT_FOOT / CONTACT_H)
            .setFlipX(layout.left).setPosition(layout.x, layout.y)
            .setDepth(Math.max(...layout.feet.map(p => p.y)) + 1.02).setVisible(true);
          const { ball } = standContact(layout.pose, p => this.cast[p.side].get(p.who)!.look);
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
    const step = p.action === 'carry' && source?.player.who === p.who
      ? { odometer: source.odometer, slot: source.player.slot } : r.person;
    const sample = aim(p, r.who, this.previous, this.snapshot, this.screenDir);
    return hand(r.who, sample, substep(step, p));
  }

  protect(): boolean {
    if (!this.candidate || !this.tiles) return true;
    try {
      const loose = this.scene.ball.sprite;
      let point = this.grip;
      if (loose.visible) point = loose;
      else if (!point) {
        const r = this.order.find(entry => entry.picture?.possession);
        if (!r) throw new Error('Missing ball owner');
        const p = r.picture!, s = r.actor.sprite;
        const at = hand(r.who!, p, substep(r.person!, p));
        point = { x: s.x + at.x, y: s.y + at.y, depth: s.depth };
      }
      for (const r of this.order) {
        if (!r.hidden) this.tiles.protect(r.slot, r.actor.sprite, point);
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
      for (const r of this.requests.values()) restore(r);
      this.restorePair();
    }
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
    super({
      players: drawing.players, ball: scene.ball, focus: scene.focus,
      fieldToWorld: (x, y) => scene.fieldToWorld(x, y), cut: () => scene.cut(),
      ...(scene.contact ? { contact: {
        paint: (state, layout, facing) => drawing.contact(state, layout, facing),
        offloadAnchor: (state, layout) => drawing.offload(state, layout),
      } } : {}),
      ...(scene.officials ? { officials: scene.officials } : {}),
    });
    this.drawing = drawing;
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => drawing.dispose(true));
  }

  override draw(...args: Parameters<LiveView['draw']>) {
    const release = rollSource(args[1]);
    if (release) this.rememberHand(release);
    this.drawing.begin(args[0], args[1]);
    super.draw(...args);
    // Only now are both the independent flight and the shared grip positioned.
    if (!this.drawing.protect()) {
      this.drawing.begin(args[0], args[1]);
      super.draw(...args);
    }
  }
}
