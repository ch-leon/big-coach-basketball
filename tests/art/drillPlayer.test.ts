import { describe, expect, it } from 'vitest';
import { drawDrillPlayer, drillPlayerAppearance, type DrillPlayerPose } from '../../src/art/drillPlayer';
import { buildKit } from '../../src/art/match/kit';
import { PLAYER_ANIMS } from '../../src/art/match/players';
import { appearanceFor } from '../../src/art/prototype/player';
import { OPENING_CATALOGUE } from '../../src/content/career/playerCatalogue';
import { profileAppearanceKey } from '../../src/data/playerAppearance';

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
    const poses = ['idle', 'run', 'kick', 'pass', 'catch', 'dummyHalf'] as const satisfies readonly DrillPlayerPose[];
    for (const profile of profiles) {
      for (const pose of poses) {
        for (let index = 0; index < PLAYER_ANIMS[pose].frames; index++) {
          const first = drawDrillPlayer(drillLook(profile, '41'), kit, pose, index);
          const second = drawDrillPlayer(drillLook(profile, '42'), kit, pose, index);
          expect(first.pixels.data).toEqual(second.pixels.data);
        }
      }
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
