// src/systems/classicCommit.ts — the coach's answer to the Concrete Classic, saved before it shows.
import { getActiveSlot, pendingLeagueSaveProblem, saveIfChanged } from '../core/save';
import { getState, loadState, stateInstallation, type GameState } from '../core/state';
import { careerNamespace, playerCareer } from '../core/storage/local';
import { failedIntervalProblem, leagueIntervalInProgress, weekHeld } from '../core/time';
import { playClassic, type ClassicChoice, type ClassicResult } from './classic';
import { leagueCareerStateProblem } from './leagueEntryValidation';
import { parkedLeagueFixture } from './parkedLeagueFixture';

/** The career the entry card was drawn from. */
export interface ClassicOwner { state: GameState; installation: number; slot: number; namespace: string | null }
export const classicOwner = (): ClassicOwner =>
  ({ state: getState(), installation: stateInstallation(), slot: getActiveSlot(), namespace: careerNamespace() });

export function confirmClassic(owner: ClassicOwner, choice: ClassicChoice): ClassicResult {
  const now = classicOwner();
  if (owner.state !== now.state || owner.installation !== now.installation || owner.slot !== now.slot || owner.namespace !== now.namespace)
    return { ok: false, message: 'The club changed. Check your four again.' };
  if (weekHeld() || leagueIntervalInProgress() || parkedLeagueFixture(now.state)) return { ok: false, message: 'Finish the current week first.' };
  const problem = failedIntervalProblem() ?? pendingLeagueSaveProblem();
  if (problem) return { ok: false, message: problem };
  if (!playerCareer()) return { ok: false, message: 'This needs a normal career.' };
  const result = playClassic(now.state, choice);
  if (!result.ok) return result;
  const invalid = leagueCareerStateProblem(result.state);
  if (invalid) return { ok: false, message: invalid.message };
  if (!saveIfChanged(result.state, true)) return { ok: false, message: 'Your answer could not be saved. Try again.' };
  loadState(result.state);
  return result;
}
