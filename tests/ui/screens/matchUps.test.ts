// tests/ui/screens/matchUps.test.ts — MATCHDAY ▸ Game plan: who guards whom (#112).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubDocument, type StubNode } from '../stubDom';
import { createNewGame, getState } from '../../../src/core/state';
import { bus } from '../../../src/core/events';
import { initLeague, PLAYER_ID } from '../../../src/systems/fixtures';
import { nextFixture } from '../../../src/systems/league';
import * as lineupSystem from '../../../src/systems/lineup';
import { openPlanScreen } from '../../../src/ui/screens/lineup';

beforeEach(() => { bus.clear(); stubDocument(); createNewGame('Plan Test', 600); initLeague(getState()); });
afterEach(() => { bus.clear(); vi.unstubAllGlobals(); });

const at = (selector: string): StubNode & { value: string } => (document.body as unknown as StubNode).querySelector(selector) as StubNode & { value: string };
const pick = (selector: string, value: string): void => {
  const node = at(selector);
  node.value = value;
  for (const fn of (node as unknown as { listeners: Record<string, ((e: unknown) => void)[]> }).listeners.change!) fn({});
};
const next = (): string => {
  const f = nextFixture(getState().league.fixtures, getState().week, PLAYER_ID)!;
  return lineupSystem.matchKey(getState().season, f);
};

describe('MATCHDAY ▸ Game plan ▸ Who guards whom', () => {
  it('starts with every man on his own, and keeps a change for the next match', () => {
    openPlanScreen();
    expect(['PG', 'SG', 'SF', 'PF', 'C'].map((p) => at(`[data-guards="${p}"]`).value)).toEqual(['0', '1', '2', '3', '4']);
    pick('[data-guards="PG"]', '2');
    expect(getState().lineup.matchUps).toEqual({ match: next(), guards: [2, 1, 0, 3, 4] });
    // The man he left has somebody too.
    expect(at('[data-guards="SF"]').value).toBe('0');
    pick('[data-two-on]', '0');
    expect(getState().lineup.matchUps).toMatchObject({ guards: [2, 1, 0, 3, 4], double: 0 });
  });

  it('shows what is saved when a change is refused', () => {
    openPlanScreen();
    vi.spyOn(lineupSystem, 'commitLineup').mockReturnValue(false);
    pick('[data-guards="PG"]', '2');
    pick('[data-two-on]', '0');
    expect(getState().lineup).not.toHaveProperty('matchUps');
    expect([at('[data-guards="PG"]').value, at('[data-two-on]').value]).toEqual(['0', '']);
    vi.restoreAllMocks();
  });

  it('putting everyone back leaves nothing behind', () => {
    openPlanScreen();
    pick('[data-guards="PG"]', '2');
    pick('[data-guards="PG"]', '0');
    expect(getState().lineup).not.toHaveProperty('matchUps');
  });
});
