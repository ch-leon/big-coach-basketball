import { describe, it, expect } from 'vitest';
import * as config from '../src/config';

describe('config constants', () => {
  it('matches the documented values in ARCHITECTURE.md §3', () => {
    expect(config.GRID_W).toBe(36);
    expect(config.GRID_H).toBe(21);
    expect(config.TILE_W).toBe(64);
    expect(config.TILE_H).toBe(32);
    expect(config.SEASON_ROUNDS).toBe(24);
    expect(config.FINALS_WEEKS).toBe(3);
    expect(config.WEEKS_PER_SEASON).toBe(27);
    expect(config.SQUAD_CAP).toBe(12);
    expect(config.SQUAD_MIN).toBe(10);
    expect(config.FORFEIT_SCORE).toBe(24);
    expect(config.RETIRE_SOFT_AGE).toBe(34);
    expect(config.RETIRE_HARD_AGE).toBe(38);
    expect(config.ON_FIELD).toBe(5);
    expect(config.STARTING_MONEY).toBe(200_000);
    expect(config.STAT_MAX).toBe(100);
  });

  it('derives WEEKS_PER_SEASON from rounds + finals', () => {
    expect(config.WEEKS_PER_SEASON).toBe(config.SEASON_ROUNDS + config.FINALS_WEEKS);
  });
});
