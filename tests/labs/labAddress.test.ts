import { describe, expect, it } from 'vitest';
import { crossesToLab, isHoopLabAddress } from '../../src/labs/labAddress';
import { isHoopLabHash } from '../../src/match/hoops/lab/controller';

const SITE = 'https://example.test/big-coach-basketball/';

describe('the match lab\'s address', () => {
  it('is the lab\'s own test of a hash', () => {
    for (const hash of ['', '#', '#lab', '#hooplabs', '#hooplab/x', '#hooplab', '#hooplab?reel=all', '#hooplab?seed=7&tick=260']) {
      expect(isHoopLabAddress(hash), hash).toBe(isHoopLabHash(hash));
    }
  });

  it('reloads between the club and the lab, and never inside either', () => {
    expect(crossesToLab(SITE, `${SITE}#hooplab?reel=all`)).toBe(true);
    expect(crossesToLab(`${SITE}#nrl-back`, `${SITE}#hooplab`)).toBe(true);
    expect(crossesToLab(`${SITE}#hooplab?seed=7`, SITE)).toBe(true);
    expect(crossesToLab(SITE, `${SITE}#nrl-back`)).toBe(false);
    expect(crossesToLab(`${SITE}#hooplab?seed=7`, `${SITE}#hooplab?seed=8`)).toBe(false);
  });
});
