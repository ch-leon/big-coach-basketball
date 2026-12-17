import { describe, expect, it } from 'vitest';
import { CORNER_FLAG_H, CORNER_FLAG_W, CORNER_FLAG_X, drawCornerFlag } from '../../../src/art/match/bench';
import { buildKit, OUTLINE } from '../../../src/art/match/kit';
import {
  CROSSBAR_AX, CROSSBAR_AY, CROSSBAR_DX, CROSSBAR_DY,
  drawCrossbar, drawUpright, UPRIGHT_H, UPRIGHT_W,
} from '../../../src/art/match/props';

const kit = buildKit(0x184784, 0xe68526, 'plain');

describe('field equipment art', () => {
  it('keeps the upright grounded and paints its pad in the team colours', () => {
    const upright = drawUpright(kit);
    const centre = Math.floor(UPRIGHT_W / 2);
    const padTop = UPRIGHT_H - 17;

    expect([upright.w, upright.h]).toEqual([UPRIGHT_W, UPRIGHT_H]);
    expect(upright.get(centre, UPRIGHT_H - 1)).toEqual({ color: OUTLINE, alpha: 255 });
    expect(upright.get(centre, padTop + 3).color).toBe(kit.trim);
    expect(upright.get(centre, padTop + 6).color).toBe(kit.jersey);
    expect(upright.get(centre + 3, padTop + 6).color).toBe(kit.jerseyShade);
  });

  it('keeps the crossbar lit and connected along the slope between its anchors', () => {
    const bar = drawCrossbar();
    const endX = CROSSBAR_AX + CROSSBAR_DX;
    const endY = CROSSBAR_AY + CROSSBAR_DY;

    expect(bar.get(CROSSBAR_AX, CROSSBAR_AY)).toEqual({ color: 0xffffff, alpha: 255 });
    expect(bar.get(endX, endY)).toEqual({ color: 0xffffff, alpha: 255 });
    for (let x = endX; x <= CROSSBAR_AX; x++) {
      const y = CROSSBAR_AY + Math.round((CROSSBAR_AX - x) * CROSSBAR_DY / -CROSSBAR_DX);
      expect(bar.get(x, y + 1).alpha).toBe(255);
    }
  });

  it('keeps the flag in its hinged frame with room for the fly edge and its outline', () => {
    const flag = drawCornerFlag(kit);

    expect([flag.w, flag.h]).toEqual([CORNER_FLAG_W, CORNER_FLAG_H]);
    expect(flag.get(CORNER_FLAG_X, CORNER_FLAG_H - 1)).toEqual({ color: OUTLINE, alpha: 255 });
    expect(flag.get(CORNER_FLAG_X + 6, 3).color).toBe(kit.jersey);
    expect(flag.get(CORNER_FLAG_X + 4, 5).color).toBe(kit.trim);
    expect(flag.get(CORNER_FLAG_W - 1, 3).color).toBe(OUTLINE);
    expect(flag.get(CORNER_FLAG_W - 1, 12).alpha).toBe(0);
  });
});
