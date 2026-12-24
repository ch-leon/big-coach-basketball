import { afterEach, expect, it, vi } from 'vitest';
import * as saveValidation from '../../src/core/saveValidation';
import { loadState } from '../../src/core/state';
import { BENCH } from '../../src/match/club/plans';
import { HOOPS } from '../../src/match/hoops/knobs';
import { isPlayableLeagueCareer, structuralAdvanceProblem } from '../../src/systems/competitionCalendar';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { leagueCareerStateProblem } from '../../src/systems/leagueEntryValidation';
import { leagueSlotState } from '../helpers/leagueSlot';

afterEach(() => { vi.restoreAllMocks(); });

async function activeLeagueState() {
  const opening = await leagueSlotState();
  const preview = previewLeagueEntry(opening, opening.competitions!.leagueCareer!.access[0]!.leagueId);
  if (!preview.ok) throw new Error(preview.message);
  const accepted = acceptLeagueEntry(opening, preview.preview);
  if (!accepted.ok) throw new Error(accepted.message);
  return accepted.state;
}

it.each([
  { knob: 'quarter length', tuned: HOOPS.clock as Record<string, number>, key: 'quarter', message: 'This competition rules snapshot needs a supported match engine.' },
  { knob: 'bench size', tuned: BENCH as Record<string, number>, key: 'size', message: 'This competition lineup policy is not enabled yet.' },
])('refreshes admission when $knob is tuned and restored without replacing the save', async ({ tuned, key, message }) => {
  const state = await activeLeagueState();
  loadState(state);

  expect(leagueCareerStateProblem(state)).toBeNull();
  expect(isPlayableLeagueCareer(state)).toBe(true);
  expect(structuralAdvanceProblem(state)).toBeNull();
  const tunedFirst = structuredClone(state);
  const before = tuned[key]!;
  tuned[key] = before + 1;
  try {
    const unsupported = { reason: 'unsupported', message };
    expect(leagueCareerStateProblem(tunedFirst)).toEqual(unsupported);
    expect.soft(leagueCareerStateProblem(state)).toEqual(unsupported);
    expect(structuralAdvanceProblem(state)).toBe(message);
    expect(structuralAdvanceProblem(tunedFirst)).toBe(message);
    expect(isPlayableLeagueCareer(state)).toBe(true); // the saved shape is unchanged
  } finally {
    tuned[key] = before;
  }

  expect(leagueCareerStateProblem(state)).toBeNull();
  expect.soft(leagueCareerStateProblem(tunedFirst)).toBeNull();
  expect.soft(structuralAdvanceProblem(tunedFirst)).toBeNull();
});

it('reuses the fresh strict admission on the first Advance and validates a changed snapshot', async () => {
  const state = structuredClone(await activeLeagueState());
  loadState(state);
  const strict = vi.spyOn(saveValidation, 'validateCurrent');
  const input = vi.spyOn(saveValidation, 'validateInput');

  expect(structuralAdvanceProblem(state)).toBeNull();
  expect(strict).toHaveBeenCalledOnce();
  expect(input).not.toHaveBeenCalled();

  const edited = { ...state, money: NaN };
  expect(structuralAdvanceProblem(edited)).toBe('The League career progression snapshot is invalid or unsupported.');
  expect(input).toHaveBeenCalledOnce();
});

it('checks live data when an earlier strict admission was already cached', async () => {
  const state = await activeLeagueState();
  loadState(state);
  state.money = NaN;

  expect(structuralAdvanceProblem(state)).toBe('The League career progression snapshot is invalid or unsupported.');
});
