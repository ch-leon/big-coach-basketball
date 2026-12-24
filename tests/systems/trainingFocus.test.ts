import { describe, it, expect } from 'vitest';
import { createNewGame, getState } from '../../src/core/state';
import { setTrainingFocus, weakestStat } from '../../src/systems/training';
const young = () => createNewGame('Train FC', 5).squad[0]!;
describe('training focus', () => {
  it('stores the squad focus for spending', () => {
    young(); setTrainingFocus('shooting'); expect(getState().training.focus).toBe('shooting');
  });
  it('the managed manager’s pick is the squad’s weakest stat', () => {
    const squad = [young(), young()].map((p, i) => ({ ...p, stats: { ...p.stats, stamina: 1 + i } }));
    expect(weakestStat(squad)).toBe('stamina');
  });
});
