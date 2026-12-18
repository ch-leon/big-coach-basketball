import type { TeamSheet } from '../../../src/sim/events';
import type { Side } from '../../../src/match/core/snapshot';
import type { MatchScene } from '../../../src/scenes/MatchScene';
import type { ActorView, BallMotion } from '../../../src/match/view/liveView';
import { BALL_CENTRE_Y } from '../../../src/match/view/aerialBall';
import { PlayerFrameCache } from '../../../src/scenes/matchPlayers';
import { buildKit } from '../../../src/art/match/kit';
import { fieldOffsetX, fieldToWorldPoint } from '../../../src/scenes/matchField';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';

const POSITIONS = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'] as const;
export function sheet(id: string): TeamSheet {
  return {
    clubId: id, name: id, attack: 62, defense: 60, kicking: 60, fitness: 60, colors: ['#111', '#eee'],
    roster: POSITIONS.map((position, i) => ({ name: `${id} ${i}`, position,
      stats: { speed: 62, strength: 62, stamina: 60, handling: 62, kicking: 60, footyIQ: 60 } })),
  };
}

interface Sprite {
  texture: { key: string };
  x: number; y: number; depth: number; visible: boolean;
  width: number; height: number; originX: number; originY: number; scaleX: number; scaleY: number; flipX: boolean;
  setTexture(key: string): this; setScale(v: number): this; setOrigin(x: number, y: number): this;
  setFlipX(v: boolean): this; setY(v: number): this; setPosition(x: number, y: number): this;
  setDepth(v: number): this; setVisible(v: boolean): this;
}

function sprite(key = 'live-player'): Sprite {
  const s: Sprite = {
    texture: { key }, x: 0, y: 0, depth: 0, visible: true,
    width: 44, height: 40, originX: 0, originY: 0, scaleX: 1, scaleY: 1, flipX: false,
    setTexture(k) { s.texture.key = k; return s; }, setScale(v) { s.scaleX = s.scaleY = v; return s; },
    setOrigin(x, y) { s.originX = x; s.originY = y; return s; }, setFlipX(v) { s.flipX = v; return s; },
    setY(v) { s.y = v; return s; }, setPosition(x, y) { s.x = x; s.y = y; return s; },
    setDepth(v) { s.depth = v; return s; }, setVisible(v) { s.visible = v; return s; },
  };
  return s;
}

/** Small Phaser surface for TrialView playback; no renderer or browser is started. */
export function scene(options: { contact?: boolean } = {}) {
  const textures = new Map<string, unknown>();
  const manager = {
    exists: (key: string) => textures.has(key),
    remove: (key: string) => void textures.delete(key),
    get: (key: string) => textures.get(key),
    createCanvas: (key: string) => {
      const context = {
        createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
        putImageData: () => {},
      };
      const texture = { getContext: () => context, refresh: () => {} };
      textures.set(key, texture);
      return texture;
    },
  };
  const actors = new Map<string, { sprite: Sprite }>();
  const makeSide = (side: Side): (ActorView & { sprite: Sprite })[] => Array.from({ length: 9 }, (_, slot) => {
    const body = sprite(`${side}-${slot}`);
    const entry = { sprite: body, ground: 0 };
    const actor: ActorView & { sprite: Sprite } = {
      sprite: body,
      place(x: number, y: number, depth: number) { entry.ground = y; body.setPosition(x, y).setDepth(depth); },
      play() {}, paint() {}, wear() {}, fade() {}, setSpriteVisible(visible: boolean) { body.setVisible(visible); }, setAbsent() {},
      ballAnchor(p: PlayerPicture) { return cache.ballAnchor(p); },
      get groundY() { return entry.ground; },
    };
    actors.set(`${side}/${slot}`, entry);
    return actor;
  });
  const kit = buildKit(0x165b91, 0xf2c230, 'v');
  const cache = new PlayerFrameCache({ home: kit, away: kit });
  const ballSprite = sprite('ball');
  const ball = {
    sprite: ballSprite,
    place(x: number, y: number, lift: number, depth: number, motion?: BallMotion) {
      ballSprite.setPosition(x + (motion?.offsetX ?? 0), y - lift + BALL_CENTRE_Y + (motion?.offsetY ?? 0)).setDepth(depth);
    },
    setRendered(visible: boolean) { ballSprite.setVisible(visible); },
  };
  const fieldToWorld = (x: number, y: number) => fieldToWorldPoint(x, y, fieldOffsetX());
  const pairSprite = sprite('match-contact');
  const surface = {
    players: { home: makeSide('home'), away: makeSide('away') }, ball,
    fieldToWorld, cut() {}, focus: { carrier() {} }, textures: manager,
    events: { once() {} },
    add: { graphics: () => Object.assign(sprite(), {
      clear() { return this; }, fillStyle() { return this; }, fillRect() { return this; }, destroy() {},
    }) },
    ...(options.contact ? {
      contact: { sprite: pairSprite, paint(_state: unknown, layout: unknown) { pairSprite.setVisible(!!layout); }, offloadAnchor: () => ({ x: 0, y: 0 }) },
    } : {}),
  };
  return { surface: surface as unknown as MatchScene, actors, ballSprite, pairSprite };
}
