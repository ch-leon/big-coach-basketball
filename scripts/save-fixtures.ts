// scripts/save-fixtures.ts — writes the League career saves the tests load
// (tests/fixtures/saves/league-career/, see the README beside them).
//
//   npx vite-node scripts/save-fixtures.ts
//
// One career on the production constructor, seed 573, normal difficulty, played with
// simulated match results and nothing bought, booked or signed. Rerun it when the save's
// shape or the match changes, and commit what it writes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { bus } from '../src/core/events';
import { __setStorage, __unlockSaves, importSave, setActiveSlot } from '../src/core/save';
import { getState } from '../src/core/state';
import { setCareerNamespace } from '../src/core/storage/local';
import { failedIntervalProblem } from '../src/core/time';
import { advanceWeekAsTapped, checkState, registerAllSystems } from '../src/qa/soak';
import { previewLeagueEntry } from '../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../src/systems/leagueEntryCommit';
import { startLeagueCareer } from '../src/systems/leagueCareerSetup';

const DIR = 'tests/fixtures/saves/league-career';
/** The weeks saved, as they open and before they are played. */
const WEEKS = [4, 5, 6, 7, 13, 19];

const bytes = new Map<string, string>();
const storage = {
  getItem: (key: string) => bytes.get(key) ?? null,
  setItem: (key: string, value: string) => { bytes.set(key, value); },
  removeItem: (key: string) => { bytes.delete(key); },
};
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
setCareerNamespace(null);
__setStorage(storage);
__unlockSaves();
setActiveSlot(1);
bus.clear();
mkdirSync(DIR, { recursive: true });

function write(name: string): void {
  const text = JSON.stringify(getState());
  const problems = checkState(getState());
  const failed = failedIntervalProblem();
  const read = importSave(text);
  if (problems.length || failed || !read.ok || read.repairs.length)
    throw new Error(`${name}: ${[...problems, failed, read.ok ? JSON.stringify(read.repairs) : read.message].join('; ')}`);
  writeFileSync(`${DIR}/${name}.json`, `${text}\n`);
  console.log(`${name}: ${text.length} bytes, $${getState().money}`);
}

const started = await startLeagueCareer(
  { clubName: 'QA League', seed: 573, home: { town: 'Brisbane', country: 'AU' } }, { slot: 1, expectedOriginal: null });
if (!started.ok) throw new Error(started.message);
registerAllSystems();
write('initial-choice');
const preview = previewLeagueEntry(getState(), getState().competitions!.world!.profile.startingDivisionId);
if (!preview.ok) throw new Error(preview.message);
const entry = confirmLeagueEntry(preview.preview);
if (!entry.ok) throw new Error(entry.message);
write('active');
const last = getState().competitions!.calendar!.slots.length;
for (let week = 1; week <= last; week++) {
  if (WEEKS.includes(week)) write(`week-${week}`);
  advanceWeekAsTapped();
}
write('next-season-choice');
