// tests/ui/screens/board.test.ts — Staff & Board (3k): the Board segment, which is
// "The board wants" (#1379; tests/ui/boardGoals.test.ts covers the block itself).
import { afterEach, describe, it, expect, vi } from 'vitest';
import { buildObjectivesSection } from '../../../src/ui/screens/board';
import type { Objective } from '../../../src/core/state';
import { getState, loadState } from '../../../src/core/state';
import { createLegacyGame } from '../../helpers/legacyGame';
import * as finance from '../../../src/ui/screens/finance';
import { stubDocument } from '../stubDom';

const obj = (kind: Objective['kind'], target: number, extra: Partial<Objective> = {}): Objective => ({ id: kind, kind, text: kind, target, status: 'pending', ...extra });

describe('Board runway read (#1244)', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('renders the current objective status without building the Finance forecast', () => {
    stubDocument();
    createLegacyGame('Runway Board', 7);
    const state = getState();
    loadState({ ...state, objectives: [obj('solvent', 50_000)] });
    const forecast = vi.spyOn(finance, 'financeSummary');

    const board = buildObjectivesSection(getState());

    expect(forecast).not.toHaveBeenCalled();
    expect(board.textContent).toContain('On track');
    expect((board as unknown as { querySelector(s: string): unknown }).querySelector('[data-board-wants="staff"]')).not.toBeNull();
  });
});
