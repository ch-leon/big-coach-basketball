// A career standing in Week 2, when the Concrete Classic is open. Call after installCupTestHooks and setCareerNamespace(null).
import { getState, type GameState } from '../../src/core/state';
import { advanceWeek, withFastForward } from '../../src/core/time';
import { registerAllSystems } from '../../src/qa/soak';
import { startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';

/** A new career in the bottom league, one trial played, with the Classic open. */
export async function weekTwo(seed = 41): Promise<GameState> {
  const started = await startLeagueCareer({ clubName: 'Rovers', seed });
  if (!started.ok) throw Error(started.message);
  const entry = previewLeagueEntry(getState(), getState().competitions!.world!.divisions[0]!.id);
  if (!entry.ok) throw Error(entry.message);
  confirmLeagueEntry(entry.preview);
  registerAllSystems();
  playWeek();
  return getState();
}

export const playWeek = (): void => withFastForward(() => advanceWeek());
