import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPlayerArt, requestedPlayerArt } from '../../src/labs/playerArt';

describe('default match art and developer comparisons', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_RELEASE', '0');
    vi.stubEnv('VITE_DEV_SETTINGS', '1');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('uses 88 in careers without requiring a query or a new save', () => {
    for (const search of ['', '?artTrial', '?artTrial=44px', '?artTrial=144', '?e2e', '?labs=1']) {
      expect(requestedPlayerArt(search, false)).toBe(88);
    }
    expect(loadPlayerArt('?artTrial=game', false)).toBeUndefined();
    expect(requestedPlayerArt('?artTrial', true)).toBe('game');
    expect(requestedPlayerArt('?artTrial=game', true)).toBe('game');
    expect(requestedPlayerArt('', true)).toBeUndefined();
    for (const lab of [true, false]) {
      expect(requestedPlayerArt('?artTrial=44', lab)).toBe(44);
      expect(requestedPlayerArt('?e2e&artTrial=88', lab)).toBe(88);
    }
  });

  it.each([
    ['VITE_RELEASE', '1'], ['VITE_RELEASE', 'true'], ['VITE_RELEASE', 'YES'],
    ['VITE_DEV_SETTINGS', '0'], ['VITE_DEV_SETTINGS', 'off'],
  ])('keeps the new art and ignores developer switches with %s=%s', (name, value) => {
    vi.stubEnv(name, value);
    for (const query of ['', '?artTrial=game', '?artTrial=44', '?e2e&artTrial=88&labs=1']) {
      expect(requestedPlayerArt(query, false)).toBe(88);
      expect(loadPlayerArt(query, true)).toBeUndefined();
    }
  });
});
