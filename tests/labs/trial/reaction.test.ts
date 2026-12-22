import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { playerPicture, type PictureContext, type PlayerPicture } from '../../../src/match/view/playerPicture';
import { FT_REACT, breakScene } from '../../../src/match/view/walkOff';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose } from '../../../src/labs/art/trial/pose';
import { momentPose } from '../../../src/labs/art/trial/moments';

const kit = buildKit(0x19304d, 0xef3146, 'v');
const look = appearanceFor('teammate', 'halfback');
const person = uniform('home', 'teammate', kit, look);
const picture = (action: PlayerPicture['action'], frame = 0, possession = false): PlayerPicture => ({
  who: 'teammate', action, frame, facing: 'front', left: false, possession,
});
const pixels = (action: PlayerPicture['action'], frame: number, size: 44 | 88, possession = false) =>
  drawFrame(person, picture(action, frame, possession), 0, size).data;
const changed = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) n++;
  }
  return n;
};

describe('non-scorer reactions in the trial', () => {
  it('gives team cheers distinct silhouettes without inventing a partner', () => {
    for (const size of [44, 88] as const) {
      const cheer = pixels('celebrate', 3, size);
      const pump = pixels('fistPump', 3, size);
      const chest = pixels('chestBump', 3, size);
      const entry = pixels('fistPump', 0, size);
      expect(changed(cheer, pump)).toBeGreaterThan(size === 44 ? 12 : 40);
      expect(changed(chest, pump)).toBeGreaterThan(size === 44 ? 12 : 40);
      expect(changed(chest, cheer)).toBeGreaterThan(size === 44 ? 12 : 40);
      expect(changed(entry, pump)).toBeGreaterThan(size === 44 ? 12 : 40);
    }
    const openCheer = momentPose(look, picture('celebrate', 3))!;
    const closedPump = momentPose(look, picture('fistPump', 3))!;
    const ownChest = momentPose(look, picture('chestBump', 3))!;
    expect(openCheer.nearHand).toBe('palm');
    expect(openCheer.farHand).toBe('palm');
    expect(closedPump.nearHand).toBe('fist');
    expect(ownChest.nearHand).toBe('fist');
    expect(ownChest.farHand).toBe('fist');
    expect(Math.hypot(ownChest.carry.wrist[0] - ownChest.neck[0], ownChest.carry.wrist[1] - ownChest.neck[1]))
      .toBeLessThan(60);
    expect(Math.hypot(ownChest.free.wrist[0] - ownChest.neck[0], ownChest.free.wrist[1] - ownChest.neck[1]))
      .toBeLessThan(60);
  });

  it('keeps the losing reactions separate and animated at both sizes', () => {
    const poses = ['handsOnHead', 'handsOnHips', 'armsFolded'] as const;
    const pictures = poses.map(action => matchPose(look, picture(action, 0), 0));
    expect(pictures[0]!.carry.wrist[1]).toBeLessThan(pictures[1]!.carry.wrist[1]);
    expect(pictures[2]!.carry.wrist[0]).toBeGreaterThan(pictures[2]!.free.wrist[0]);
    for (const size of [44, 88] as const) {
      const frames = poses.map(action => pixels(action, 0, size));
      for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
        expect(changed(frames[i]!, frames[j]!)).toBeGreaterThan(size === 44 ? 12 : 40);
      }
      expect(changed(pixels('handsOnHead', 0, size), pixels('handsOnHead', 1, size))).toBeGreaterThan(0);
    }
  });

  it('uses the recorded full-time losing reaction, then the same shortened trudge stride', () => {
    const loser: PlayerSnap = { side: 'away', slot: 2, who: 'teammate', x: 50, y: 25, pose: 'idle', speed: 0, headX: 0 };
    const at = (tick: number): Snapshot => ({
      tick, phase: { kind: 'full-time', since: 100 }, players: [loser], label: '', events: [],
      score: { home: 14, away: 10 }, ball: { x: 50, y: 25, lift: 0, holder: null },
    });
    const sample = (tick: number) => {
      const s = at(tick), man = breakScene(s, tick - 100)!.men[0]!;
      const ctx: PictureContext = { walkOff: new Map([[`${loser.side}/${loser.slot}`, man]]) };
      return { man, picture: playerPicture(loser, loser, tick, null, 1, ctx) };
    };
    const before = sample(100 + FT_REACT - 1);
    const walking = sample(100 + FT_REACT);
    expect(['handsOnHead', 'handsOnHips']).toContain(before.man.action);
    expect(before.picture.action).toBe(before.man.action);
    expect(walking.man).toMatchObject({ action: 'run', slump: true });
    expect(walking.picture).toMatchObject({ action: 'run', tired: 2, strideFrame: walking.man.gait });
    for (const size of [44, 88] as const) {
      expect(changed(
        drawFrame(person, before.picture, 0, size).data,
        drawFrame(person, walking.picture, 0, size).data,
      )).toBeGreaterThan(size === 44 ? 12 : 40);
    }
  });
});
