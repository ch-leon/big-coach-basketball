import type Phaser from 'phaser';
import { GRID_H, GRID_W, TILE_H } from '../config';
import { CLUB_PITCH, type GroundCell } from '../data/grounds';
import type { StandCrowd } from '../art/grounds/clubPitch';
import {
  AWAY_BUS_ANCHOR, awayBusArt, CLUB_FLAG_ANCHOR, CLUB_FLAG_FRAMES, CLUB_LIGHT_ANCHOR, clubFlagArt, clubLightArt, kitBagArt,
} from '../art/grounds/matchWeek';
import { LEAF_FRAMES, leafArt } from '../art/grounds/wind';
import { CHAR_FOOT_Y, CHAR_H, CHAR_WALK_FRAMES, idleFigureFrame } from '../art/grounds/figure';
import { personFrameName, personLook, type PersonKind } from '../art/grounds/people';
import type { Kit } from '../art/match/kit';
import { PixelBuffer } from '../art/pixel';
import { paintGroundsTexture } from '../art/grounds/texture';
import { depth } from '../world/iso';
import type { GroundsMatchWeek } from '../world/groundsMatchWeek';
import type { Dir } from '../world/groundsLife';
import { expansionIntroOpen } from '../ui/expansionIntro';

const GATE_X = Math.floor(GRID_W / 2);
const ROAD_Y = GRID_H + 4;
const ENTRY_ROUTE = [
  { x: GATE_X, y: GRID_H }, { x: GATE_X, y: 12 }, { x: GRID_W - 1, y: 12 },
  { x: GRID_W - 1, y: 2 }, { x: CLUB_PITCH.x + CLUB_PITCH.w - 5, y: 2 },
];
const LEAF_GUSTS = [
  { x: GATE_X - 1.8, y: 12, interval: 9.2, offset: 7.8 },
  { x: GATE_X - 1, y: GRID_H - 0.8, interval: 11.3, offset: 5.1 },
  { x: CLUB_PITCH.x + CLUB_PITCH.w - 1.7, y: 11.8, interval: 12.7, offset: 10.5 },
];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };

interface Hooks {
  scene: Phaser.Scene;
  cellToWorld(x: number, y: number): GroundCell;
  atlas(look: ReturnType<typeof personLook>): string;
  crowd(crowd: StandCrowd | undefined): void;
  dusk(): Phaser.GameObjects.GameObject;
}

/** Travel at a constant pace through waypoints, including long paths beside the pitch. */
function route(points: readonly GroundCell[]): (progress: number) => { cell: GroundCell; face: Dir } {
  const legs = points.slice(1).map((to, i) => {
    const from = points[i]!;
    const dx = to.x - from.x, dy = to.y - from.y;
    const face: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : (dy > 0 ? 's' : 'n');
    return { from, dx, dy, face, length: Math.hypot(dx, dy) };
  });
  const length = legs.reduce((sum, leg) => sum + leg.length, 0);
  return progress => {
    let distance = clamp(progress) * length;
    for (const leg of legs) {
      if (distance <= leg.length) {
        const t = distance / leg.length;
        return { cell: { x: leg.from.x + leg.dx * t, y: leg.from.y + leg.dy * t }, face: leg.face };
      }
      distance -= leg.length;
    }
    return { cell: points[points.length - 1]!, face: legs[legs.length - 1]!.face };
  };
}
const enterGround = route(ENTRY_ROUTE);

/** The fixture's presentation cast. These actors and props have no gameplay effects. */
export class GroundsOccasion {
  private objects: Phaser.GameObjects.GameObject[] = [];
  private textures: string[] = [];
  private elapsed = 0;
  private lastTime: number | undefined;
  private animate: ((time: number) => void) | undefined;
  private motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;

  constructor(private h: Hooks) {}

  show(week: GroundsMatchWeek, home: Kit, visitor: Kit, travellers: readonly string[], visitors: readonly string[], restart: boolean): void {
    this.destroy();
    if (restart) {
      this.elapsed = 0;
      this.lastTime = undefined;
    }
    if (week.kind === 'away') this.departure(home, travellers);
    if (week.kind === 'home' || week.kind === 'final') this.homeGround(week, home, visitor, visitors);
    const animateWeek = this.animate;
    const animateWind = this.wind(week.kind === 'final', home, visitor);
    this.animate = time => {
      animateWeek?.(time);
      animateWind(time);
    };
    this.animate(this.motion?.matches ? 0 : this.elapsed);
  }

  update(timeMs: number): void {
    if (!this.animate) return;
    // Phaser smooths the frame delta. Use the frame timestamp so the departure
    // takes the same time at 30 and 60 fps, with no jump after a background tab.
    const deltaMs = Math.min(150, Math.max(0, timeMs - (this.lastTime ?? timeMs)));
    this.lastTime = timeMs;
    // A new club's squad waits by the gate until its coach can see it leave: the welcome
    // screen slows the grounds behind it but does not stop them.
    const waiting = () => this.elapsed < 1 && expansionIntroOpen();
    if (!this.motion?.matches && !waiting()) this.elapsed += deltaMs / 1000;
    this.animate(this.motion?.matches ? 0 : this.elapsed);
  }

  destroy(): void {
    for (const object of this.objects) object.destroy();
    for (const key of this.textures) this.h.scene.textures.remove(key);
    this.objects = [];
    this.textures = [];
    this.animate = undefined;
    this.h.crowd(undefined);
  }

  private image(key: string, make: () => PixelBuffer): Phaser.GameObjects.Image {
    if (!this.h.scene.textures.exists(key)) {
      paintGroundsTexture(this.h.scene, key, make());
      this.textures.push(key);
    }
    const image = this.h.scene.add.image(0, 0, key);
    this.objects.push(image);
    return image;
  }

  private animatedImage(key: string, frames: number, make: (frame: number) => PixelBuffer): Phaser.GameObjects.Image {
    const textures = this.h.scene.textures;
    if (!textures.exists(key)) {
      const first = make(0);
      const strip = new PixelBuffer(first.w * frames, first.h);
      strip.blit(first);
      for (let i = 1; i < frames; i++) strip.blit(make(i), i * first.w);
      const texture = paintGroundsTexture(this.h.scene, key, strip);
      this.textures.push(key);
      for (let i = 0; i < frames; i++) texture.add(String(i), 0, i * first.w, 0, first.w, first.h);
    }
    const image = this.h.scene.add.image(0, 0, key, '0');
    this.objects.push(image);
    return image;
  }

  private wind(final: boolean, home: Kit, visitor: Kit): (time: number) => void {
    const flagY = CLUB_PITCH.y - 0.1;
    const standMid = CLUB_PITCH.x + CLUB_PITCH.w / 2;
    const flags = (final ? [10, 14, 19, 26] : [10, 26]).map(x => {
      const away = final && x === 26;
      const kit = away ? visitor : home;
      const p = this.h.cellToWorld(x, flagY);
      const flag = this.animatedImage(`club-flag-${away ? 'away' : 'home'}`, CLUB_FLAG_FRAMES,
        frame => clubFlagArt([kit.jersey, kit.trim], frame));
      // The poles sit in front of the stand, including the one left of its depth anchor.
      return flag.setOrigin(CLUB_FLAG_ANCHOR.x / flag.width, CLUB_FLAG_ANCHOR.y / flag.height)
        .setPosition(Math.round(p.x), Math.round(p.y)).setDepth(final ? 9001 : depth(Math.max(x, standMid), flagY, 2));
    });
    const gusts = LEAF_GUSTS.map(gust => ({
      ...gust,
      world: this.h.cellToWorld(gust.x, gust.y),
      leaves: Array.from({ length: 2 }, () => this.animatedImage('club-wind-leaf', LEAF_FRAMES, leafArt)
        .setScale(1.5).setDepth(depth(gust.x, gust.y, 1)).setVisible(false)),
    }));

    return time => {
      const reduced = this.motion?.matches;
      for (const [i, flag] of flags.entries()) {
        const frame = String(reduced ? 0 : Math.floor(time * (6.8 + i * 0.45) + i * 3) % CLUB_FLAG_FRAMES);
        if (flag.frame.name !== frame) flag.setFrame(frame);
      }
      for (const { interval, offset, world, leaves } of gusts) {
        for (const [i, leaf] of leaves.entries()) {
          const age = (time + offset - i * 0.35) % interval;
          const progress = age / (2.6 + i * 0.35);
          const visible = !reduced && progress < 1;
          leaf.setVisible(visible);
          if (!visible) continue;
          const frame = String(Math.floor(age * 6 + i * 2) % LEAF_FRAMES);
          if (leaf.frame.name !== frame) leaf.setFrame(frame);
          const x = world.x + progress * (115 + i * 19) - i * 13;
          const flutter = Math.sin(progress * Math.PI * 4 + i) * 5;
          const y = world.y + 4 - i * 10 + progress * 23 + flutter;
          leaf.setPosition(Math.round(x), Math.round(y)).setAlpha(ease(progress / 0.1) * ease((1 - progress) / 0.18));
        }
      }
    };
  }

  private person(role: PersonKind, id: string, kit: Kit): Phaser.GameObjects.Sprite {
    const atlas = this.h.atlas(personLook(role, id, kit));
    const sprite = this.h.scene.add.sprite(0, 0, atlas, personFrameName('s', null)).setOrigin(0.5, (CHAR_FOOT_Y + 1) / CHAR_H);
    this.objects.push(sprite);
    return sprite;
  }

  private place(p: Phaser.GameObjects.Sprite, { x, y }: GroundCell, face: Dir, time: number, walking: boolean, cheering = false): void {
    const world = this.h.cellToWorld(x, y);
    const reduced = !!this.motion?.matches;
    const frame = walking && !reduced ? Math.floor(time * 8) % CHAR_WALK_FRAMES : idleFigureFrame(time * 1000, cheering, reduced);
    p.setPosition(world.x, world.y + TILE_H / 2).setDepth(depth(x, y, 2)).setFrame(personFrameName(face, frame));
  }

  private homeGround(week: Extract<GroundsMatchWeek, { occupancy: number }>, home: Kit, visitor: Kit, visitors: readonly string[]): void {
    const final = week.kind === 'final';
    const occupancy = clamp(week.occupancy);
    const homeColours = [home.jersey, home.trim] as const;
    const awayColours = [visitor.jersey, visitor.trim] as const;
    const count = Math.ceil(occupancy * (final ? 18 : 8));
    const queue = Array.from({ length: count }, (_, i) => this.person('fan', `queue-${i}`, final && i % 5 === 4 ? visitor : home));
    const incoming = Array.from({ length: Math.ceil(count / 2) }, (_, i) => this.person('fan', `entry-${i}`, final && i % 5 === 4 ? visitor : home));
    const runners = final ? visitors.slice(0, 8).map(id => this.person('player', id, visitor)) : [];
    if (final) {
      this.objects.push(this.h.dusk());
      for (const x of [CLUB_PITCH.x + 1, CLUB_PITCH.x + CLUB_PITCH.w - 1]) {
        const p = this.h.cellToWorld(x, CLUB_PITCH.y - 1.4);
        this.image('club-final-light', clubLightArt)
          .setOrigin(0).setPosition(p.x - CLUB_LIGHT_ANCHOR.x, p.y - CLUB_LIGHT_ANCHOR.y).setDepth(9001);
      }
    }

    let shown = -1;
    this.animate = time => {
      const fill = this.motion?.matches ? 2 : Math.min(2, Math.floor(time / 2.8));
      if (fill !== shown) {
        shown = fill;
        this.h.crowd(occupancy > 0 ? { occupancy: occupancy * (0.7 + fill * 0.15), home: homeColours, away: awayColours } : undefined);
      }
      for (const [i, fan] of queue.entries()) {
        const flow = (i + count - (time * 0.65) % count) % count;
        const y = GRID_H - 0.15 + flow * (final ? 0.42 : 0.7);
        const x = GATE_X + (i % 2 ? 0.2 : -0.2);
        fan.setAlpha(clamp(flow + 0.25));
        this.place(fan, { x, y }, 'n', time + i * 0.12, true);
      }
      for (const [i, fan] of incoming.entries()) {
        const progress = (i / incoming.length + time / 33) % 1;
        const { cell, face } = enterGround(progress);
        fan.setAlpha(clamp(Math.min(progress, 1 - progress) * 16));
        this.place(fan, cell, face, time + i * 0.14, true);
      }
      for (const [i, player] of runners.entries()) {
        const phase = time * 1.55 + i * 0.8;
        const x = 23 + i % 3 * 3.15 + Math.sin(phase) * 1.3;
        const y = 4.5 + Math.floor(i / 3) * 2.3;
        this.place(player, { x, y }, Math.cos(phase) > 0 ? 'e' : 'w', time + i * 0.07, true);
      }
    };
  }

  private departure(kit: Kit, travellers: readonly string[]): void {
    const coach = this.image('club-away-bus', () => awayBusArt(kit)).setOrigin(0);
    const passengers = travellers.slice(0, 13).map((id, i) => ({
      sprite: this.person('player', id, kit),
      bag: this.image('club-kit-bag', kitBagArt),
      walk: route([
        { x: GATE_X - 6 + i * 0.5, y: GRID_H - 1 },
        { x: GATE_X + 0.25, y: GRID_H - 1 },
        { x: GATE_X + 0.52, y: ROAD_Y - 1 },
      ]),
    }));
    const sendOff = Array.from({ length: 4 }, (_, i) => this.person('fan', `send-off-${i}`, kit));
    this.animate = time => {
      const driving = ease((time - 6.4) / 3.4);
      const y = ROAD_Y + driving * 5.9;
      const p = this.h.cellToWorld(GATE_X, y);
      coach.setPosition(p.x - AWAY_BUS_ANCHOR.x, p.y + TILE_H / 2 - AWAY_BUS_ANCHOR.y)
        .setDepth(depth(GATE_X, y + 1, 1)).setAlpha(1 - ease((driving - 0.72) / 0.28)).setVisible(driving < 1);
      for (const [i, { sprite, bag, walk }] of passengers.entries()) {
        const boarded = 2.05 + i * 0.31;
        const progress = ease((time + 0.15) / boarded);
        const { cell, face } = walk(progress);
        this.place(sprite, cell, face, time + i * 0.13, true);
        const visibility = time < boarded;
        sprite.setVisible(visibility).setAlpha(1 - ease((time - boarded + 0.27) / 0.27));
        bag.setVisible(visibility).setAlpha(sprite.alpha).setPosition(sprite.x + 7, sprite.y - 8).setDepth(sprite.depth + 0.1);
      }
      for (const [i, fan] of sendOff.entries()) {
        this.place(fan, { x: GATE_X + 1, y: GRID_H + 0.6 + i * 0.62 }, 'w', time + i * 0.14, false, time > 6.4 && time < 9.5);
      }
    };
  }
}
