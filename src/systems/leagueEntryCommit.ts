import { bus } from '../core/events';
import { getActiveSlot, saveIfChanged } from '../core/save';
import { getState, loadState, stateInstallation, type GameState } from '../core/state';
import { careerNamespace } from '../core/storage/local';
import { failedIntervalProblem, weekHeld } from '../core/time';
import { leagueValidationRuntimeKey } from './competitionCalendar';
import { acceptLeagueEntry, type LeagueEntryRefusal, type LeagueEntryResult, type LeagueEntrySelection } from './leagueEntry';
import { clearLiveMatch } from './liveMatchRecord';
import { commitUndo } from './undo';

export type LeagueEntryConfirmationResult =
  | { ok: true; state: GameState }
  | LeagueEntryRefusal
  | { ok: false; reason: 'held' | 'quarantine' | 'storage'; message: string };

type ConfirmationRefusal = Extract<LeagueEntryConfirmationResult, { ok: false }>;
type EntryCandidate = Extract<LeagueEntryResult, { ok: true }>;

function confirmationProblem(): ConfirmationRefusal | undefined {
  if (weekHeld()) {
    return { ok: false, reason: 'held', message: 'Finish the current interval before choosing a league.' };
  }
  const problem = failedIntervalProblem();
  if (problem) return { ok: false, reason: 'quarantine', message: problem };
  return undefined;
}

function confirmationSource() {
  return { state: getState(), installation: stateInstallation(), slot: getActiveSlot(), namespace: careerNamespace() };
}

type ConfirmationSource = ReturnType<typeof confirmationSource>;

function sourceIsCurrent(source: ConfirmationSource): boolean {
  return getState() === source.state && stateInstallation() === source.installation
    && getActiveSlot() === source.slot && careerNamespace() === source.namespace;
}

function changedCareer(): ConfirmationRefusal {
  return { ok: false, reason: 'stale', message: 'The career changed. Review your league choice again.' };
}

function sourceBytes(state: GameState): string | undefined {
  try { return JSON.stringify(state); }
  catch { return undefined; }
}

function publishEntry(source: ConfirmationSource, candidate: EntryCandidate): LeagueEntryConfirmationResult {
  if (!sourceIsCurrent(source)) return changedCareer();
  if (!saveIfChanged(candidate.state)) {
    return { ok: false, reason: 'storage', message: 'The league choice could not be saved. Your career is still waiting for your choice.' };
  }

  // Publish one installation with the previous interval's Undo and match already retired.
  commitUndo();
  clearLiveMatch(source.slot);
  loadState(candidate.state);
  for (const notice of candidate.notices) bus.emit('ui:notify', notice);
  return { ok: true, state: candidate.state };
}

/** Commit the detached entry candidate to the current career before publishing it. */
export function confirmLeagueEntry(selection: LeagueEntrySelection): LeagueEntryConfirmationResult {
  const problem = confirmationProblem();
  if (problem) return problem;
  const source = confirmationSource();
  const candidate = acceptLeagueEntry(source.state, selection);
  return candidate.ok ? publishEntry(source, candidate) : candidate;
}

/** Let the browser paint between preparation and publication of an annual entry. */
export function confirmLeagueEntryInTasks(selection: LeagueEntrySelection, schedule: (task: () => void) => void,
  isOpen: () => boolean, onResult: (result: LeagueEntryConfirmationResult) => void): void {
  const problem = confirmationProblem();
  if (problem) { onResult(problem); return; }
  const source = confirmationSource();
  const runtime = leagueValidationRuntimeKey();
  const stillCurrent = (): boolean => sourceIsCurrent(source) && leagueValidationRuntimeKey() === runtime;
  schedule(() => {
    if (!isOpen()) return;
    const problem = confirmationProblem() ?? (stillCurrent() ? undefined : changedCareer());
    if (problem) { onResult(problem); return; }
    const candidate = acceptLeagueEntry(source.state, selection);
    if (!candidate.ok) { onResult(candidate); return; }
    // Recheck save bytes after yielding to catch changes made in place.
    const bytes = sourceBytes(source.state);
    if (bytes === undefined) { onResult(changedCareer()); return; }
    schedule(() => {
      if (!isOpen()) return;
      const problem = confirmationProblem();
      if (problem) { onResult(problem); return; }
      if (!stillCurrent() || sourceBytes(source.state) !== bytes) { onResult(changedCareer()); return; }
      onResult(publishEntry(source, candidate));
    });
  });
}
