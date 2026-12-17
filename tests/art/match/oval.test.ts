import { describe, expect, it } from 'vitest';
import { ballPixels } from '../../../src/art/prototype/player';
import { TEE, TEED_BALL } from '../../../src/art/match/moments';

describe('match oval and kicking tee', () => {
  it('keeps the loose oval centred on its old flight and ground anchors', () => {
    const ball = ballPixels();
    expect([ball.w, ball.h]).toEqual([9, 7]);
    const widths = Array.from({ length: ball.h }, (_, y) =>
      Array.from({ length: ball.w }, (_, x) => ball.get(x, y).alpha).filter(Boolean).length);
    expect(widths).toEqual([3, 7, 9, 9, 7, 3, 0]);
    expect(ball.get(1, 2).color).toBe(TEED_BALL.get(2, 1).color);
    expect(ball.get(7, 2).color).toBe(TEED_BALL.get(3, 1).color);
  });

  it('removes only the standing oval at the strike, leaving the tee on its mark', () => {
    expect([TEE.w, TEE.h]).toEqual([7, 9]);
    for (let x = 0; x < TEE.w; x++) {
      for (let y = 0; y < 7; y++) expect(TEE.get(x, y).alpha).toBe(0);
      for (let y = 7; y < 9; y++) expect(TEE.get(x, y)).toEqual(TEED_BALL.get(x, y));
    }
  });
});
