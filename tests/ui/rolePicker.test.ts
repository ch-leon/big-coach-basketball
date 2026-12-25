import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubDocument, type StubNode } from './stubDom';
import { bus } from '../../src/core/events';
import { createNewGame, getState, setState } from '../../src/core/state';
import { rolePicker } from '../../src/ui/rolePicker';

const between = vi.hoisted(() => ({ season: 0 }));
vi.mock('../../src/core/season', async (original) => {
  const real = await original<typeof import('../../src/core/season')>();
  return { ...real, careerActionClock: (s: Parameters<typeof real.careerActionClock>[0]) =>
    (between.season ? { ...real.careerActionClock(s), structural: true, season: between.season, week: 1 } : real.careerActionClock(s)) };
});
beforeEach(() => { bus.clear(); stubDocument(); createNewGame('Picker Test', 600); });
afterEach(() => { between.season = 0; bus.clear(); vi.unstubAllGlobals(); });

const broken = (): string => {
  const s = getState(), p = s.squad[0]!;
  setState({ squad: [{ ...p, recentMinutes: [5, 5, 5], deal: { salary: 1000, startSeason: 1, endSeason: 1, promise: 'starter',
    renewal: { salary: 1000, startSeason: 2, endSeason: 2, promise: 'rotation' } } }, ...s.squad.slice(1)] });
  return p.id;
};
const open = (id: string): StubNode => rolePicker({ playerId: id, onPick() {}, onCancel() {} }) as unknown as StubNode;
const picked = (n: StubNode): (string | undefined)[] => n.querySelectorAll('[data-role]').filter((b) => b.attrs['aria-pressed'] === 'true').map((b) => b.attrs['data-role']);

it('says why he asks more while a promise is broken', () => {
  expect(open(broken()).textContent).toContain('asks more: promised 55% of the match, playing 5%');
});

it('between seasons reads the deal he is on now, not the one that ended', () => {
  const id = broken();
  between.season = 2;
  const picker = open(id);
  expect(picker.textContent).not.toContain('asks more');
  expect(picked(picker)).toEqual(['rotation']);
});
