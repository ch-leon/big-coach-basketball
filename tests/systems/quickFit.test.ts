// tests/systems/quickFit.test.ts — the quick score rival fixtures get is on the match's scale.
import { describe, expect, it } from 'vitest';
import { fitLine, playPair } from '../../src/match/club/quickFit';

describe('the quick score and the match', () => {
  it('a side 20 stronger is as far ahead in both, and as many points are scored', () => {
    const rows = Array.from({ length: 80 }, (_, n) => playPair(20, n));
    const live = fitLine(rows.map((r) => r.live)), quick = fitLine(rows.map((r) => r.quick));
    // Luck of about 9 a match in each leaves the difference of 80 of them good to 1.4; the full check is `npm run quick-fit`.
    expect(Math.abs(live.margin - quick.margin)).toBeLessThan(4.2);
    expect(Math.abs(live.points - quick.points)).toBeLessThan(5);
    expect(live.margin).toBeGreaterThan(3);
  }, 60_000);

  it('the same pair is the same match every time', () => {
    expect(playPair(10, 3)).toEqual(playPair(10, 3));
  }, 60_000);
});
