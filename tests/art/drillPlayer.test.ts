import { describe, expect, it } from 'vitest';
import { drawDrillPlayer, drillPlayerAppearance, drillPose, type DrillPlayerPose } from '../../src/art/drillPlayer';
import { motionFor, shotFormFor } from '../../src/art/playerFigure';
import { buildKit } from '../../src/art/match/kit';
import { appearanceFor } from '../../src/art/prototype/player';
import { OPENING_CATALOGUE } from '../../src/content/career/playerCatalogue';
import { profileAppearanceKey } from '../../src/data/playerAppearance';

const frames: Record<DrillPlayerPose, number> = {
  idle: 2, run: 6, launch: 6, stair: 12, winded: 2, shoot: 6,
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

  it('shows the upright glide and high heel drive through the same six chase beats', () => {
    const run = (frame: number, style: 'drive' | 'glide') => drillPose('run', frame, undefined, style)!;
    expect(drillPose('run', 0, undefined, 'standard')).toBeUndefined();
    for (let i = 0; i < 6; i++) {
      const { body: glide } = run(i, 'glide');
      const { body: drive } = run(i, 'drive');
      expect(glide.shoulder[0]).toBe(glide.hip[0]);
      expect(drive.shoulder[0]).toBeGreaterThan(drive.hip[0]);
      if (i % 3 < 2) {
        const planted = i < 3 ? 'foot' : 'farFoot';
        const returning = i < 3 ? 'farFoot' : 'foot';
        expect(glide[planted]).toEqual(drive[planted]);
        expect(drive[returning][1]).toBeLessThan(glide[returning][1]);
      }
      for (const style of ['drive', 'glide'] as const) expect(run(i, style)).toEqual(run(i + 6, style));
    }
  });

  it('keeps a topknot distinct from a ponytail in the small drill pictures', () => {
    const appearanceKey = profileAppearanceKey('v1-preset-clancy-tacklebox');
    const look = drillPlayerAppearance('guard', { appearanceKey, position: 'PG', heightCm: 186 });
    expect(look.cut).toBe('topknot');
    const { cut: _knot, ...tail } = look;
    for (const pose of ['run', 'winded', 'shoot'] as const) {
      const pixels = (a: typeof look) => drawDrillPlayer(a, kit, pose, 1).pixels.data;
      expect(pixels(look)).not.toEqual(pixels(tail));
    }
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
  }, 120_000);

  it('leaves no club colour on the shins, at any build or height', () => {
    // A plain singlet: any trim below the waist would be a sock.
    const loud = { ...kit, pattern: 'plain' as const, trim: 0xff00ff, sock: 0x00ff01, sockHoop: 0x00ff01 };
    let socks = 0, bands = 0;
    for (const build of ['lean', 'athletic', 'stocky'] as const) {
      for (let stature = -2; stature <= 2; stature++) {
        const look = { ...drillLook(profiles[0], '41'), build, stature };
        for (const pose of Object.keys(frames) as DrillPlayerPose[]) {
          for (let index = 0; index < frames[pose]; index++) {
            const { pixels } = drawDrillPlayer(look, loud, pose, index);
            for (let y = 0; y < pixels.h; y++) for (let x = 0; x < pixels.w; x++) {
              const { color, alpha } = pixels.get(x, y);
              if (alpha && color === 0x00ff01) socks++;
              if (alpha && color === 0xff00ff && y >= 28) bands++;
            }
          }
        }
      }
    }
    expect({ socks, bands }).toEqual({ socks: 0, bands: 0 });
  }, 120_000);

  it('keeps the singlet pattern when he is bent double', () => {
    const count = (pattern: 'plain' | 'hoops') => {
      const { pixels } = drawDrillPlayer({ ...drillLook(profiles[0], '41'), stature: -2 }, { ...kit, pattern, trim: 0xff00ff }, 'winded', 0);
      let n = 0;
      for (let y = 0; y < pixels.h; y++) for (let x = 0; x < pixels.w; x++) if (pixels.get(x, y).color === 0xff00ff) n++;
      return n;
    };
    expect(count('hoops')).toBeGreaterThan(count('plain'));
  });

  it('uses the same prop contact point across held, thrown and shot beats', () => {
    const look = drillLook(profiles[0], '41');
    const sample = (pose: DrillPlayerPose, stage: number) => drawDrillPlayer(look, kit, pose, stage);
    expect(sample('pass', 8).anchor).toEqual(sample('catch', 0).anchor);
    expect(sample('pass', 0).anchor).toEqual(sample('catch', 8).anchor);
    expect(sample('liftSetup', 8).anchor).toEqual(sample('lift', 0).anchor);
    expect(sample('lift', 8).anchor![1]).toBeLessThan(sample('lift', 0).anchor![1] - 15);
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

  it('uses the legacy career ID even when his slot changes', () => {
    const id = 'older-squad-player';
    const prop = drillPlayerAppearance(id, { position: 'C' });
    const fullback = drillPlayerAppearance(id, { position: 'PG' });
    expect(prop).toEqual({ ...appearanceFor(id), shotForm: shotFormFor(id), motion: motionFor(id), stature: 0 });
    expect(fullback).toEqual(prop);
    expect(drillPlayerAppearance(id)).toEqual(prop);
  });
});
