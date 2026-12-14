import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPlayerArt, requestedPlayerArt } from '../../src/labs/playerArt';

describe('match art is a testing-build URL option', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_RELEASE', '0');
    vi.stubEnv('VITE_DEV_SETTINGS', '1');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('leaves ordinary careers and invalid choices alone without even loading art', () => {
    for (const search of ['', '?artTrial', '?artTrial=game', '?artTrial=44px', '?artTrial=144', '?e2e', '?labs=1']) {
      expect(loadPlayerArt(search, false)).toBeUndefined();
    }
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
  ])('cannot start from either route with %s=%s', (name, value) => {
    vi.stubEnv(name, value);
    for (const lab of [true, false]) {
      for (const query of ['?artTrial', '?artTrial=44', '?e2e&artTrial=88&labs=1']) {
        expect(loadPlayerArt(query, lab)).toBeUndefined();
      }
    }
  });
});
