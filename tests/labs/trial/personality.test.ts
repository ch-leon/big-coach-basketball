import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { profileAppearanceKey } from '../../../src/data/playerAppearance';
import { head } from '../../../src/labs/art/chibi/head';
import { palette } from '../../../src/labs/art/chibi/ink';
import { drawFrame, uniform, type HeadStore } from '../../../src/labs/art/trial/frame';
import { FrameStore } from '../../../src/labs/art/trial/store';

const kit = buildKit(0x263f73, 0xe43146, 'v');
const run = { who: 'runner', action: 'carry', frame: 0, strideFrame: 0, left: false, possession: true } as const;

describe('player expressions and running hair', () => {
  it('keeps the two bald, stubbled players distinct after turning and sets both jaws in contact', () => {
    const half = appearanceFor(profileAppearanceKey('v1-championship-010'), 'halfback');
    const prop = appearanceFor(profileAppearanceKey('v1-premier-150'), 'prop');
    expect([half.restingMouth, prop.restingMouth]).toEqual(['smirk', 'closed']);
    const c = palette(half, kit);
    for (const view of ['front', 'side'] as const) {
      const a = head(half, c, view);
      const b = head(prop, c, view);
      expect(a.data.some((v, i) => v !== b.data[i])).toBe(true);
      // Impact sets the jaw whatever the resting mouth. The rest of each face stays his own (#1616).
      for (const look of [half, prop]) {
        const impact = head(look, c, view, 0, false, true);
        for (const restingMouth of ['closed', 'smirk'] as const) {
          expect(impact.data).toEqual(head({ ...look, restingMouth }, c, view, 0, false, true).data);
        }
      }
      expect(head(half, c, view, 0, false, true).data).not.toEqual(head(prop, c, view, 0, false, true).data);
    }
  });

  it('keeps contrasting scrum-cap panels with their wearers after a position change', () => {
    const kade = profileAppearanceKey('v1-local-135');
    const mitch = profileAppearanceKey('v1-local-012');
    const a = appearanceFor(kade, 'second-row');
    const b = appearanceFor(mitch, 'hooker');
    expect(a.headwear).toEqual(b.headwear);
    expect(a.capPanel).not.toBe(b.capPanel);
    expect(appearanceFor(kade, 'fullback').capPanel).toEqual(a.capPanel);
    const c = palette(a, kit);
    for (const view of ['front', 'side', 'back'] as const) {
      const first = head(a, c, view);
      const second = head({ ...a, capPanel: b.capPanel! }, c, view);
      expect(first.data.some((v, i) => v !== second.data[i])).toBe(true);
    }
  });

  it('replays a different stride, reaction and return without borrowing another face', () => {
    const heads: HeadStore = new FrameStore(24, 500_000);
    const look = appearanceFor(profileAppearanceKey('v1-local-123'), 'fullback');
    const player = uniform('home', run.who, kit, look);
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const action of ['carry', 'celebrate', 'armsFolded', 'carry'] as const) {
        for (const beat of [0, 4, 2, 0]) {
          const p = { ...run, facing, action, strideFrame: beat / 2, possession: action === 'carry' };
          const direct = drawFrame(player, p, 0, 88);
          expect(drawFrame(player, p, 0, 88, heads).data.every((v, i) => v === direct.data[i])).toBe(true);
        }
      }
    }
    expect(heads.stats().hits).toBeGreaterThan(0);
  });
});
