import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { drawFrame, uniform, type HeadStore } from '../../../src/labs/art/trial/frame';
import { FrameStore } from '../../../src/labs/art/trial/store';
import { DEFAULTS, Tiles } from '../../../src/labs/art/trial/tiles';
import { scene } from './scene';

const look = appearanceFor('profile-art-v1:v1-local-170', 'winger');
const player = uniform('home', 'wing', buildKit(0xffbb40, 0x162a47, 'v'), look);
const run = { who: 'wing', action: 'run', strideFrame: 1, frame: 1, left: false, facing: 'front', possession: false } as const;

describe('optional trial head reuse', () => {
  it('matches direct pixels across changes of pose, gaze, blink, club and identity', () => {
    const heads: HeadStore = new FrameStore(20, 500_000);
    const otherKit = uniform('home', 'wing', buildKit(0x184121, 0xfffafa, 'plain'), look);
    const otherFace = uniform('home', 'wing', player.kit, appearanceFor('profile-art-v1:v1-local-022'));
    for (const person of [player, otherKit, otherFace]) for (const facing of ['front', 'side', 'back'] as const) {
      for (const blink of [false, true]) {
        const p = { ...run, facing, ...(blink ? { blink: true as const } : {}) };
        for (const pose of [p, { ...p, action: 'ptb' as const, frame: 2, possession: true }]) {
          const direct = drawFrame(person, pose, 0, 88);
          const reused = drawFrame(person, pose, 0, 88, heads);
          expect(reused.data.every((v, i) => v === direct.data[i])).toBe(true);
        }
      }
    }
    expect(heads.stats()).toMatchObject({ hits: 18, misses: 18, size: 18 });
  });

  it('shares the budget, evicts and releases both stores on teardown', () => {
    const options = { ...DEFAULTS, reuseHeads: true, items: 8, bytes: 8 * 60 * 64 * 4 };
    const tiles = new Tiles(scene().surface, 88, options);
    for (let i = 0; i < 12; i++) {
      tiles.prepare('wing', player, { ...run, strideFrame: Math.floor(i / 2), ...(i % 2 ? { blink: true } : {}) }, i % 2);
    }
    const { heads, cache } = tiles.report();
    expect(heads!.evictions).toBeGreaterThan(0);
    expect(cache.evictions).toBeGreaterThan(0);
    expect(heads!.peakBytes + cache.peakBytes).toBeLessThanOrEqual(options.bytes);
    expect(heads!.peakItems + cache.peakItems).toBeLessThanOrEqual(options.items);
    tiles.close(false);
    expect(tiles.report()).toMatchObject({ heads: { bytes: 0 }, cache: { bytes: 0 }, textures: 0 });
    for (const [size, setting] of [
      [44, options], [88, DEFAULTS], [88, { ...options, direct: true }], [88, { ...options, bytes: options.bytes - 1 }],
    ] as const) {
      const plain = new Tiles(scene().surface, size, setting);
      expect(plain.report().heads).toBeUndefined();
      plain.close(false);
    }
  });
});
