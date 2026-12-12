import { expect, it } from 'vitest';
import { CAMP_WEEK, CAP_UPGRADE_TIERS, DRILL_PRICE_MULTIPLIER, SPONSOR_RENEWAL_RATE } from '../../src/data/economySinks';

it('pins the late-game prices and camp rules approved on 12 December 2026', () => {
  expect(CAP_UPGRADE_TIERS).toEqual(['championship', 'premier']);
  expect(DRILL_PRICE_MULTIPLIER).toEqual({ local: 1, championship: 1.25, premier: 1.5 });
  expect(SPONSOR_RENEWAL_RATE).toEqual({ local: 0.25, championship: 0.35, premier: 0.5 });
  expect(CAMP_WEEK).toEqual({
    PROTEIN: { local: 120, championship: 180, premier: 240 },
    PER_SEASON: 2, GAIN: 3, STATS: ['speed', 'strength', 'stamina'], MATCHES: 2,
  });
});
