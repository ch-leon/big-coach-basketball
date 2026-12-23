import { describe, expect, it } from 'vitest';
import { drawDrillPlayer } from '../../../src/art/drillPlayer';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { drillRenderer } from '../../../src/labs/art/trial/drill';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import { STRIKE } from '../../../src/labs/art/trial/strike';

const kit = buildKit(0x257657, 0xfaec94, 'v');
const look = appearanceFor('training', 'prop');
const player = uniform('home', 'training', kit, look);

describe.each([44, 88] as const)('training at %i px', size => {
  const draw = drillRenderer(size);
  it('keeps all six match strides, with the selected player and kit', () => {
    for (let frame = 0; frame < 6; frame++) {
      const picture = drawFrame(player, { who: 'training', action: 'run', frame, strideFrame: frame,
        facing: 'side', left: false, possession: false }, 0, size);
      const result = draw(look, kit, 'run', frame);
      expect(result.pixels.w).toBe(size);
      expect(result.pixels.data).toEqual(picture.data);
      expect(result.anchor).toBeUndefined();
    }
  });

  it('puts ball and crate on the same hands at either resolution', () => {
    for (const pose of ['pass', 'catch', 'liftSetup', 'lift'] as const) {
      for (const frame of pose === 'lift' ? [0, 4, 8, 9, 10] : [0, 4, 8]) {
        const actor = draw(look, kit, pose, frame);
        expect(actor.anchor).toBeDefined();
        expect(actor.anchor).toEqual(drawDrillPlayer(look, kit, pose, frame).anchor);
      }
    }
  });

  it('leaves the single ball to the scene and fixes the flight origin at the boot', () => {
    for (let frame = 0; frame < 6; frame++) {
      const actor = draw(look, kit, 'kick', frame);
      const empty = drawFrame(player, { who: 'training', action: 'kick', frame, facing: 'side',
        left: false, possession: false, ...(frame === 5 ? { frame: 4, kickLanding: true } : {}) }, 0, size);
      expect(actor.pixels.data).toEqual(empty.data);
      if (frame === 2) expect(actor.anchor).toEqual(draw(look, kit, 'kick', 1).anchor);
      if (frame >= 3) expect(actor.anchor).toEqual([STRIKE.kick.x, STRIKE.kick.y]);
    }
  });
});
