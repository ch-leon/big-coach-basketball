import Phaser from 'phaser';
import { drawText } from '../art/match/font';
import { drawSpectator } from '../art/match/crowd';
import { FAN_PX, FANS } from '../art/match/fans';
import { resolveKits } from '../art/match/kitClash';
import { drawPlayerShadow } from '../art/match/props';
import { CONTACT_FOOT, CONTACT_H, CONTACT_W, CONTACT_X } from '../art/prototype/contact';
import { CENTRE, FOOT, HEIGHT, WIDTH, appearanceFor } from '../art/prototype/player';
import { mix, noise2 } from '../art/pixel';
import { initAudio, type SfxName } from '../fx/audio';
import { uniform, type Uniform } from '../labs/art/trial/frame';
import { DEFAULTS, Tiles } from '../labs/art/trial/tiles';
import { requestedPlayerArt } from '../labs/playerArt';
import type { Side } from '../match/core/snapshot';
import { contactLayout, type ContactLayout } from '../match/view/contactLayout';
import { reducedMotion } from '../match/view/impact';
import { bindChallengeLane, type ChallengeLane } from '../ui/challengeLane';
import { CLASH_DURATION, LANE_MARKER, clashFrame, waitingFrame, type LaneBurst, type LaneFrame } from './individualChallengePresentation';
import { MatchArtRegistry } from './matchArt';
import { MatchActor, MatchContactLayer, PlayerFrameCache } from './matchPlayers';

const KEY = 'IndividualChallenge';
const MOVE_REVEAL_MS = 650;
const SCORE_LINE_WIDTH = 4;
interface Playback { lane: ChallengeLane; paused: boolean; revealed: boolean; finished: boolean }
interface Fan { sprite: Phaser.GameObjects.Image; y: number; idle: string; cheer: string }
const SOUNDS: Record<LaneBurst['kind'], SfxName> = { step: 'whoosh', wrap: 'tackle', hit: 'tackleBig' };

/** The lane shares the match's player and tackle tiles and keeps its own choreography. */
function laneArt(scene: Phaser.Scene, pair: MatchContactLayer, actors: readonly [MatchActor, MatchActor], cast: Record<Side, Uniform>, role: ChallengeLane['role']) {
  const size = requestedPlayerArt(location.search, false);
  if (size !== 44 && size !== 88) return;
  const tiles = new Tiles(scene, size, DEFAULTS);
  const sides = role === 'carry' ? ['home', 'away'] as const : ['away', 'home'] as const;
  const sprites = [pair.sprite, ...actors.map(actor => actor.sprite)].map(sprite => ({ sprite, original: sprite.texture.key }));
  const scale = WIDTH / size;
  let failed = false;
  return {
    close() { tiles.close(true); },
    paint({ carrier, defender }: LaneFrame, layout: ContactLayout | null): boolean {
      if (failed) return false;
      try {
        if (layout) {
          const sprite = pair.sprite;
          const key = tiles.pair(layout, player => cast[player.side], 'front');
          if (sprite.texture.key !== key) sprite.setTexture(key).setScale(scale);
          sprite.setOrigin((layout.left ? CONTACT_W - CONTACT_X : CONTACT_X) / CONTACT_W, CONTACT_FOOT / CONTACT_H)
            .setFlipX(layout.left).setPosition(layout.x, layout.y)
            .setDepth(Math.max(...layout.feet.map(point => point.y)) + 1.02).setVisible(true);
        } else {
          pair.sprite.setVisible(false);
          for (const [index, { picture }] of [carrier, defender].entries()) {
            const actor = actors[index]!;
            const side = sides[index]!;
            const key = tiles.prepare(side, cast[side], picture, 0);
            const sprite = actor.sprite;
            if (sprite.texture.key !== key) sprite.setTexture(key).setScale(scale);
            sprite.setOrigin((picture.left ? WIDTH - CENTRE : CENTRE) / WIDTH, FOOT / HEIGHT)
              .setFlipX(picture.left).setY(actor.groundY - (picture.lift ?? 0));
          }
        }
        return true;
      } catch {
        failed = true;
        for (const { sprite, original } of sprites) sprite.setTexture(original).setScale(1);
        tiles.close(true);
        return false;
      }
    },
  };
}

/** A mounted dialog owns one scene. Closing it, including during a queued Phaser
 * start, revokes that ownership before any completion can reach the next screen. */
export function bindIndividualChallengeGame(game: Phaser.Game): void {
  let owner: Playback | null = null;
  bindChallengeLane(lane => {
    const playback: Playback = { lane, paused: false, revealed: false, finished: false };
    owner = playback;
    game.scene.start(KEY, { playback, current: () => owner === playback });
    game.scene.bringToTop(KEY);
    return {
      pause(paused) { playback.paused = paused; },
      close() {
        if (owner !== playback) return;
        owner = null;
        game.scene.stop(KEY);
      },
    };
  });
}

/** This scene only draws an acknowledged clash, or its two athletes waiting. */
export class IndividualChallengeScene extends Phaser.Scene {
  private active: {
    playback: Playback;
    current: () => boolean;
    carrier: MatchActor;
    defender: MatchActor;
    contact: MatchContactLayer;
    artwork: ReturnType<typeof laneArt>;
    fans: Fan[];
    dust: Phaser.GameObjects.Graphics;
    line: Phaser.GameObjects.Graphics;
    reduced: boolean;
    lastBurst: LaneBurst['kind'] | null;
  } | null = null;
  private elapsed = 0;

  constructor() { super(KEY); }

  create({ playback, current }: { playback: Playback; current: () => boolean }): void {
    // Phaser retains settings.data between starts. Only the live session should
    // hold a dialog, its callbacks, or its scene textures.
    this.sys.settings.data = {};
    if (!current()) return;
    this.cameras.main.setBackgroundColor('#26392f');
    const { lane } = playback;
    // Let the saved picks register on the scoreboard while the athletes wait.
    this.elapsed = lane.clash ? -MOVE_REVEAL_MS : 0;
    const art = new MatchArtRegistry(this);
    const kits = resolveKits({clubId: lane.clubId, colors: lane.colors}, {clubId: 'showground-crew', colors:['#b83e36', '#fff2be']});
    const look = (who: string) => who === lane.playerId
      ? appearanceFor(lane.appearanceKey ?? who, lane.position)
      : appearanceFor(who, who === 'danny' ? 'winger' : 'prop');
    const cache = new PlayerFrameCache(kits, look, 80);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.active?.artwork?.close();
      this.active = null;
      cache.clear();
      // MatchScene's registry also outlives display-list shutdown by a tick.
      setTimeout(() => art.destroy(), 0);
    });
    const late = lane.editionId === 'invitational';
    const fans = this.paintShowground(art, kits.home.jersey, late);
    const shadow = art.texture('duel-shadow', drawPlayerShadow(late ? 'night' : 'day'));
    const club = new MatchActor(this, art, cache, 'home', 0, lane.playerId, shadow, kits.rings.home, 'solid');
    const rival = new MatchActor(this, art, cache, 'away', 0, lane.opponentId, shadow, kits.rings.away, 'dashed');
    const carrier = lane.role === 'carry' ? club : rival;
    const defender = lane.role === 'carry' ? rival : club;
    const contact = new MatchContactLayer(this, art, kits, look);
    const artwork = laneArt(this, contact, [carrier, defender], {
      home: uniform('home', lane.playerId, kits.home, look(lane.playerId)),
      away: uniform('away', lane.opponentId, kits.away, look(lane.opponentId)),
    }, lane.role);
    this.active = {
      playback, current, carrier, defender, contact, artwork,
      fans, dust: this.add.graphics().setDepth(115),
      line: this.add.graphics().setDepth(-99_000).fillStyle(0xffffc8, .46)
        .fillRect(LANE_MARKER - SCORE_LINE_WIDTH / 2, 56, SCORE_LINE_WIDTH, 53).setVisible(false),
      reduced: reducedMotion(), lastBurst: null,
    };
    this.update(0, 0);
  }

  private paintShowground(art: MatchArtRegistry, homeColor: number, late: boolean): Fan[] {
    const g = this.add.graphics().setDepth(-100000);
    const rect = (color: number, x: number, y: number, w: number, h: number) => g.fillStyle(color).fillRect(x, y, w, h);
    const sky = late ? 0x28364e : 0x92c7c3;
    const horizon = late ? 0xb77f72 : 0xf9dfab;
    const grass = late ? 0x5a875c : 0x759850;
    rect(sky, -1200, -600, 2600, 654);
    for (let y = 4; y < 44; y += 3) rect(mix(sky, horizon, (y - 3) / 43), -1200, y, 2600, 3);
    for (let x = -300; x < 510; x += 5) {
      const hill = 25 + Math.round(8 * Math.sin(x * .042) + 4 * Math.cos(x * .089));
      const ridge = 34 + Math.round(5 * Math.sin(x * .063));
      rect(late ? 0x545671 : 0x84a28a, x, hill, 5, 54 - hill);
      rect(late ? 0x354c55 : 0x56796a, x, ridge, 5, 54 - ridge);
    }
    // Canvas booths behind the rope rail, with warm lamps at the Invitational.
    for (let x = -260; x < 500; x += 70) {
      const roof = x % 3 === 0 ? 0x387481 : 0xa64a3d;
      rect(0x4b433b, x, 33, 41, 21);
      rect(0xb69e7d, x + 1, 36, 3, 18);
      rect(0xc2a782, x + 36, 36, 4, 18);
      g.fillStyle(roof).fillTriangle(x - 5, 35, x + 19, 18, x + 47, 35);
      g.fillStyle(0xeed2a1).fillTriangle(x + 4, 35, x + 19, 18, x + 14, 35)
        .fillTriangle(x + 23, 35, x + 19, 18, x + 35, 35);
      rect(roof, x - 5, 35, 52, 3);
      if (late) rect(0xffcd7b, x + 17, 38, 5, 3);
    }
    const shirts = [homeColor, 0xb96143, 0xd5aa55, 0x497c9c, 0xcbb89a];
    const fans = Array.from({ length: 30 }, (_, i) => {
      const x = i * 16 - 130 + (i % 4);
      const y = 52 - (i % 3);
      const shirt = shirts[i % shirts.length]!;
      const idle = art.texture('duel-fan-' + i, drawSpectator(shirt, i % FANS.length, 'front', i % 5 === 0 ? 2 : 0));
      const cheer = art.texture('duel-cheer-' + i, drawSpectator(shirt, i % FANS.length, 'front', i % 3 === 0 ? 5 : 1));
      return { sprite: this.add.image(x, y, idle).setOrigin(.5, 1).setScale(1 / FAN_PX).setDepth(-99_900), idle, cheer, y };
    });
    rect(mix(grass, 0x273d36, .45), -1200, 53, 2600, 650);
    rect(grass, -1200, 57, 2600, 51);
    rect(mix(grass, 0xd2bd62, .14), LANE_MARKER, 57, 1200, 51);
    for (let x = -300; x < 510; x += 24) {
      rect(mix(grass, 0xe3d690, .13), x, 57, 12, 51);
      rect(0xc7c68b, x, 59, 1, 3);
      rect(0xc7c68b, x, 104, 1, 3);
    }
    for (let i = 0; i < 1400; i++) {
      const x = -300 + Math.floor(810 * noise2(i, 5));
      const y = 57 + Math.floor(51 * noise2(i, 9));
      rect(mix(grass, i % 2 ? 0x425938 : 0xd7c47d, .35), x, y, i % 4 + 1, 1);
    }
    rect(0xffe3a2, LANE_MARKER - 1, 56, 2, 53);
    rect(0xcfab67, LANE_MARKER + 1, 56, 1, 53);
    for (const y of [54, 110]) {
      rect(0x594238, -1200, y, 2600, 3);
      rect(0xe6ce9e, -1200, y, 2600, 1);
      for (let x = -300; x < 510; x += 31) {
        rect(0x634733, x, y - 4, 3, 10);
        rect(0xb89168, x, y - 5, 2, 8);
      }
    }
    const sign = this.add.graphics().setDepth(-99_800);
    sign.fillStyle(0x402c26).fillRect(LANE_MARKER - 13, 42, 27, 13);
    sign.fillStyle(0x9a6947).fillRect(LANE_MARKER - 12, 43, 25, 10);
    sign.fillStyle(0xffedbd);
    drawText('MARK', (x, y) => sign.fillRect(LANE_MARKER - 7 + x, 45 + y, 1, 1));
    for (let x = -300; x < 510; x += 12) {
      const y = 10 + Math.round(Math.sin(x * .037) * 3);
      rect(late ? 0x5d5654 : 0x766450, x, y, 13, 1);
      g.fillStyle([0xad413f, 0xe7b54c, 0x3f7a85][Math.abs(x / 12) % 3]!).fillTriangle(x + 1, y + 1, x + 10, y + 1, x + 6, y + 9);
    }
    return fans;
  }

  private paintEffects(frame: LaneFrame, active: NonNullable<IndividualChallengeScene['active']>): void {
    const burst = frame.burst;
    active.dust.clear();
    if (burst) {
      const { kind, x, y, age } = burst;
      const t = age / (kind === 'step' ? 220 : 300);
      const power = kind === 'hit' ? 1 : .65;
      const g = active.dust;
      if (!active.reduced) {
        // Grass and dirt peel out at boot level while two bright strokes pick out the shoulder.
        for (let i = 0; i < 18; i++) {
          const drift = (noise2(i, 6) - .5) * 76 * t * power - (kind === 'step' ? 14 * t : 0);
          const lift = 4 * t * (1 - t) * (3 + 15 * noise2(i, 8)) * power;
          g.fillStyle(i % 3 === 0 ? 0xe6cd8e : i % 3 === 1 ? 0xbba36e : 0xd3d89a, 1 - t);
          g.fillRect(Math.round(x + drift), Math.round(y - lift + (i % 4)), i % 3 + 1, i % 2 + 1);
        }
        if (kind === 'hit' && age < 125) {
          g.lineStyle(1, 0xffe7b0, 1 - age / 125);
          const height = 5 + age / 20;
          g.lineBetween(x + 4, y - 20, x + 10 + height, y - 21 - height);
          g.lineBetween(x + 7, y - 17, x + 14 + height, y - 16);
          g.lineBetween(x - 5, y - 22, x - 6 - height, y - 22 - height);
        }
      }
      if (active.lastBurst !== kind) {
        active.lastBurst = kind;
        initAudio().playSfx(SOUNDS[kind], { gain: kind === 'step' ? .55 : .85, vary: true });
      }
    }
    // The stands react in a wave through the hit, then settle for the result.
    const result = !!frame.settled && active.playback.lane.clash?.score !== 0;
    for (const [i, fan] of active.fans.entries()) {
      const cheer = (burst?.kind === 'hit' || result) && (i % 4 === 0 || i % 5 === 1);
      const lift = cheer && !active.reduced ? 2 + Math.round(1.5 * Math.sin(this.elapsed / 50 + i)) : 0;
      const key = cheer ? fan.cheer : fan.idle;
      if (fan.sprite.texture.key !== key) fan.sprite.setTexture(key);
      fan.sprite.setY(fan.y - lift);
    }
    active.line.setVisible(result);
  }

  update(_time: number, delta: number): void {
    const active = this.active;
    if (!active?.current()) return;
    const { playback } = active;
    const { lane } = playback;
    if (!lane.element.isConnected) return;
    // The camera fits the DOM lane in backing-store pixels, including after a
    // text-size change or rotation. Read the live bounds, never a stale phone size.
    const box = lane.element.getBoundingClientRect();
    const canvas = this.game.canvas;
    const bounds = canvas.getBoundingClientRect();
    if (!box.width || !box.height || !bounds.width || !bounds.height) return;
    const dx = canvas.width / bounds.width;
    const dy = canvas.height / bounds.height;
    const w = Math.round(box.width*dx), h = Math.round(box.height*dy);
    const cam = this.cameras.main;
    cam.setViewport(Math.round((box.left-bounds.left)*dx),Math.round((box.top-bounds.top)*dy),w,h);
    if (lane.clash && !playback.paused) this.elapsed += Math.min(delta,100);
    const frame = lane.clash ? clashFrame(lane.clash, this.elapsed, active.reduced)
      : waitingFrame(lane.role === 'carry' ? lane.playerId : lane.opponentId, lane.role === 'carry' ? lane.opponentId : lane.playerId, lane.defence);
    const { carrier, defender, contact, burst } = frame;
    const hit = burst?.kind === 'hit' && !active.reduced ? Math.max(0, 1 - burst.age / 145) : 0;
    const kick = hit ? Math.sin(burst!.age * .085) * hit * 2 : 0;
    const focus = lane.clash && !active.reduced ? Math.min(1, Math.max(0, this.elapsed) / 620) : 0;
    const center = (carrier.x + defender.x) / 2;
    cam.setZoom(Math.min(w / 208, h / 108) * (1 + .13 * focus + .04 * hit))
      .centerOn(104 + (center - 104) * .45 * focus + kick, 59 + 5 * focus + kick * .5);
    const layout = contact ? contactLayout(contact, [
      { player: contact.contact.carrier, x:carrier.x,y:carrier.y },
      { player: contact.contact.defenders[0]!, x:defender.x,y:defender.y },
    ],false) : null;
    const athletes = [[active.carrier, carrier], [active.defender, defender]] as const;
    for (const [i, [actor, pose]] of athletes.entries()) {
      const feet = layout?.feet[i] ?? pose;
      actor.place(Math.round(feet.x), Math.round(feet.y), feet.y);
      actor.setSpriteVisible(layout === null);
    }
    if (!active.artwork?.paint(frame, layout)) {
      active.contact.paint(contact, layout, 'side');
      if (!layout) for (const [actor, pose] of athletes) actor.paint(pose.picture);
    }
    if (lane.clash) this.paintEffects(frame, active);
    if (frame.settled && !playback.revealed) {
      playback.revealed = true;
      lane.onOutcome?.();
    }
    if (lane.clash && this.elapsed >= CLASH_DURATION && !playback.finished) {
      playback.finished = true;
      const owns = active.current;
      queueMicrotask(() => { if (owns()) lane.onFinish(); });
    }
  }
}
