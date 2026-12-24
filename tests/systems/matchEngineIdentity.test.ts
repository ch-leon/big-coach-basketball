import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('separates recovery identities by engine revision and the actual frozen field', async () => {
  const identities: string[] = [];
  const revisions: number[] = [];
  const accepts: ((engineId: string) => boolean)[] = [];
  for (const length of [100, 80, 60]) {
    vi.resetModules();
    vi.stubGlobal('name', length === 60 ? 'match-replay' : `match-replay--field-${length}`);
    const { FIELD_LENGTH } = await import('../../src/match/core/field');
    const { matchEngineIdentity, MATCH_ENGINE_REVISION } = await import('../../src/systems/matchEngineIdentity');
    expect(FIELD_LENGTH).toBe(length);
    revisions.push(MATCH_ENGINE_REVISION);
    identities.push(matchEngineIdentity());
    const { liveMatchSameRules } = await import('../../src/systems/liveMatchRecord');
    const { NINES } = await import('../../src/match/league/rules');
    accepts.push(engineId => liveMatchSameRules({ engineId, halfMinutes: NINES.halfMinutes }));
  }
  expect(new Set(identities).size).toBe(3);
  expect(revisions).toEqual([51, 51, 51]);
  for (let current = 0; current < identities.length; current++) {
    for (let saved = 0; saved < identities.length; saved++) {
      expect(accepts[current]!(identities[saved]!)).toBe(current === saved);
    }
    for (const prior of [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45]) {
      const otherEngine = identities[current]!.replace(/^nrl-live-\d+-/, `nrl-live-${prior}-`);
      expect(accepts[current]!(otherEngine)).toBe(false);
    }
  }
});
