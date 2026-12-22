import { describe, expect, it } from 'vitest';
import { drawDrillPlayer, drillPlayerAppearance, drillPose, type DrillPlayerPose } from '../../src/art/drillPlayer';
import { buildKit } from '../../src/art/match/kit';
import { appearanceFor } from '../../src/art/prototype/player';
import { OPENING_CATALOGUE } from '../../src/content/career/playerCatalogue';
import { profileAppearanceKey } from '../../src/data/playerAppearance';

const frames: Record<DrillPlayerPose, number> = {
  idle: 2, run: 6, launch: 6, stair: 12, winded: 2, kick: 6,
  pass: 9, catch: 9, lift: 11, liftSetup: 9, watch: 9, point: 9, bath: 9,
};

const kit = buildKit(0x257657, 0xfaec94, 'v');
const profiles = [
  OPENING_CATALOGUE.find(p => p.id === 'v1-local-022')!,
  OPENING_CATALOGUE.find(p => p.id === 'v1-local-170')!,
] as const;
const drillLook = (profile: typeof profiles[number], career: string) =>
  drillPlayerAppearance(`opening:${career}:${profile.id}`, { appearanceKey: profileAppearanceKey(profile.id), position: profile.position });

describe('training drill player art', () => {
  it('draws the Week 5 pair with different faces in the same kit and stride', () => {
    const face = (profile: typeof profiles[number]) => {
      const frame = drawDrillPlayer(drillLook(profile, '41'), kit, 'run', 0).pixels;
      return frame.data.slice(0, frame.w * 20 * 4);
    };
    expect(face(profiles[0])).not.toEqual(face(profiles[1]));
  });

  it('keeps fixed-profile pixels across career IDs for all drill poses', () => {
    const poses = Object.keys(frames) as DrillPlayerPose[];
    for (const profile of profiles) {
      for (const pose of poses) {
        for (let index = 0; index < frames[pose]; index++) {
          const first = drawDrillPlayer(drillLook(profile, '41'), kit, pose, index);
          const second = drawDrillPlayer(drillLook(profile, '42'), kit, pose, index);
          expect(first.pixels.data).toEqual(second.pixels.data);
        }
      }
    }
  }, 30_000);

  it('uses the same prop contact point across held, thrown and kicked beats', () => {
    const look = drillLook(profiles[0], '41');
    const sample = (pose: DrillPlayerPose, stage: number) => drawDrillPlayer(look, kit, pose, stage);
    expect(sample('pass', 8).anchor).toEqual(sample('catch', 0).anchor);
    expect(sample('pass', 0).anchor).toEqual(sample('catch', 8).anchor);
    expect(sample('liftSetup', 8).anchor).toEqual(sample('lift', 0).anchor);
    expect(sample('lift', 8).anchor![1]).toBeLessThan(sample('lift', 0).anchor![1] - 15);
    expect(sample('kick', 2).anchor).toEqual(sample('kick', 1).anchor);
    expect(sample('kick', 2).anchor![1]).toBeLessThan(sample('kick', 3).anchor![1]);
    expect(sample('kick', 4).anchor).toEqual(sample('kick', 3).anchor);
    expect(sample('kick', 5).anchor).toEqual(sample('kick', 3).anchor);
  });

  it('watches the replay standing up and nods without shifting either boot', () => {
    const ready = drillPose('liftSetup', 0)!.body;
    for (let frame = 0; frame < frames.watch; frame++) {
      const { body } = drillPose('watch', frame)!;
      expect(body.hip).toEqual(ready.hip);
      expect(body.foot[0]).toBeGreaterThan(body.hip[0]);
      expect(body.farFoot[0]).toBeLessThan(body.hip[0]);
      expect(body.foot).toEqual(drillPose('watch', 0)!.body.foot);
      expect(body.farFoot).toEqual(drillPose('watch', 0)!.body.farFoot);
    }
    expect(drillPose('watch', 8)!.body.head[1]).toBeGreaterThan(drillPose('watch', 0)!.body.head[1]);
  });

  it('keeps both boots planted while the crate shakes in the hands', () => {
    const ready = drillPose('liftSetup', 0)!;
    for (const pose of ['liftSetup', 'lift'] as const) {
      for (let frame = 0; frame < frames[pose]; frame++) {
        const { body } = drillPose(pose, frame)!;
        expect(body.foot).toEqual(ready.body.foot);
        expect(body.farFoot).toEqual(ready.body.farFoot);
      }
    }
    const holds = [8, 9, 10].map(frame => drillPose('lift', frame)!);
    expect(new Set(holds.map(hold => hold.prop![0])).size).toBe(3);
    for (const hold of holds) {
      const [x, y] = hold.prop!;
      expect(hold.near).toEqual([x, y + 1]);
      expect(hold.far).toEqual([x - 5, y]);
    }
  });

  it('uses the legacy career ID and the natural position when the saved art key is absent', () => {
    const id = 'older-squad-player';
    const prop = drillPlayerAppearance(id, { position: 'prop' });
    const fullback = drillPlayerAppearance(id, { position: 'fullback' });
    expect(prop).toEqual(appearanceFor(id, 'prop'));
    expect(prop.build).toBe('stocky');
    expect(fullback.build).toBe('lean');
    expect(drillPlayerAppearance(id)).toEqual(appearanceFor(id));
  });
});
