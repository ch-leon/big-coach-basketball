import { describe, it, expect } from 'vitest';
import { kitFromColors } from '../../src/art/match/kit';
import { MatchActor, PlayerFrameCache, FRAME_CACHE_SIZE } from '../../src/scenes/matchPlayers';
import type { PlayerPicture } from '../../src/match/view/playerPicture';

const kit = kitFromColors(['#f4d03f', '#1a1a2e'], 'player');
const kits = { home: kit, away: kitFromColors(['#8e1c1c', '#f2c14e'], 'rival-reapers') };
const pic = (frame: number, over: Partial<PlayerPicture> = {}): PlayerPicture =>
  ({ who: 'p/1', action: 'run', frame, facing: 'front', left: false, possession: false, ...over });

describe('PlayerFrameCache', () => {
  it('hands back the same frame for the same picture and counts hits and misses', () => {
    const cache = new PlayerFrameCache(kits);
    const a = cache.get('home', pic(2));
    expect(cache.get('home', pic(2))).toBe(a);
    expect(cache.get('away', pic(2))).not.toBe(a);
    expect(cache.stats()).toMatchObject({ hits: 1, misses: 2, evictions: 0, peak: 2 });
  });

  it('is bounded and drops the frame used least recently', () => {
    const cache = new PlayerFrameCache(kits, undefined, 3);
    const first = cache.get('home', pic(0));
    cache.get('home', pic(1));
    cache.get('home', pic(2));
    cache.get('home', pic(0)); // 0 is now the newest; 1 is the oldest
    cache.get('home', pic(3)); // evicts 1
    expect(cache.size).toBe(3);
    expect(cache.stats().evictions).toBe(1);
    expect(cache.get('home', pic(0))).toBe(first);
    const misses = cache.stats().misses;
    cache.get('home', pic(1));
    expect(cache.stats().misses).toBe(misses + 1);
    expect(cache.size).toBe(3);
  });

  it('draws the same pixels whatever the cache has seen', () => {
    const warm = new PlayerFrameCache(kits, undefined, 2);
    for (let f = 0; f < 6; f++) warm.get('home', pic(f));
    const cold = new PlayerFrameCache(kits);
    expect(Array.from(warm.get('home', pic(4)).data)).toEqual(Array.from(cold.get('home', pic(4)).data));
  });

  it('caches turn/profile frames separately and reproduces a side frame after eviction', () => {
    const cache = new PlayerFrameCache(kits, undefined, 2);
    const front = cache.get('home', pic(0));
    const side = cache.get('home', pic(0, { facing: 'side' }));
    expect(side.data).not.toEqual(front.data);
    expect(cache.get('home', pic(0, { facing: 'side', left: true }))).toBe(side);
    cache.get('home', pic(0, { facing: 'back' }));
    cache.get('home', pic(1));
    expect(cache.size).toBe(2);
    expect(cache.get('home', pic(0, { facing: 'side' })).data).toEqual(side.data);
  });
  it('keys bounded movement independently and reproduces it after eviction', () => {
    const cache = new PlayerFrameCache(kits, undefined, 2);
    const drive = pic(0, { strideFrame: 0, movement: 'drive' });
    const a = cache.get('home', drive);
    const brake = cache.get('home', { ...drive, movement: 'brake' });
    expect(brake.data).not.toEqual(a.data);
    expect(cache.get('home', { ...drive, left: true })).toBe(a);
    cache.get('home', pic(3, { movement: 'cutBack', strideFrame: 3 }));
    cache.get('away', drive);
    expect(cache.size).toBe(2);
    expect(cache.get('home', drive).data).toEqual(a.data);
  });
  it('keeps a default capacity that holds the busiest passage', () => {
    expect(new PlayerFrameCache(kits).capacity).toBe(FRAME_CACHE_SIZE);
    expect(FRAME_CACHE_SIZE).toBeGreaterThan(465);
  });
});

it('allocates the fallback once, even after the fixture restores the blank sprite', () => {
  const frames = new PlayerFrameCache(kits);
  let uploads = 0;
  const texture = {
    getContext: () => ({
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() { uploads++; },
    }),
    refresh() {},
  };
  const stub = {
    textures: { get: () => texture },
    add: {
      sprite: (_x: number, _y: number, key: string) => ({
        scene: stub, texture: { key }, setTexture(name: string) { this.texture.key = name; return this; },
        setOrigin() { return this; }, setScale() { return this; }, setFlipX() {}, setY() {},
      }),
      image: () => ({ setDepth() { return this; }, setScale() { return this; }, y: 0 }),
    },
  };
  const art = { texture: () => 'ring', canvas: () => 'fallback' };
  const actor = new MatchActor(stub as unknown as Phaser.Scene, art as unknown as ConstructorParameters<typeof MatchActor>[1],
    frames, 'home', 0, 'p/1', 'shadow', 0, 'solid', true);
  expect(uploads).toBe(0);
  expect(frames.size).toBe(0);
  actor.paint(pic(2));
  expect(actor.sprite.texture.key).toBe('fallback');
  actor.sprite.setTexture('__DEFAULT');
  actor.paint(pic(2));
  expect(actor.sprite.texture.key).toBe('fallback');
  expect(uploads).toBe(1);
});
