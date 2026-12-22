// Run next to roguelite-controls.ts on the pre-expansion revision. Keep
// imports independent of the new deck so a clean baseline can reproduce
// tests/fixtures/roguelite-controls.json without loading the expansion.
import { execFileSync } from 'node:child_process';
import { bus } from '../src/core/events';
import { __setStorage, __unlockSaves, setActiveSlot } from '../src/core/save';
import { setMirroredStorage } from '../src/core/storage/local';
import { acquireSlotWriterSession, releaseSlotWriterSession } from '../src/core/storage/writerSession';
import { clearHeldWeek } from '../src/core/time';
import { controls } from './roguelite-controls';

function reset() {
  const bytes = new Map<string, string>();
  const storage = {
    getItem: (key: string) => bytes.get(key) ?? null,
    setItem: (key: string, value: string) => { bytes.set(key, value); },
    removeItem: (key: string) => { bytes.delete(key); },
  };
  bus.clear();
  clearHeldWeek();
  setMirroredStorage(storage);
  __setStorage(storage);
  __unlockSaves();
  setActiveSlot(1);
}

try {
  const lock = await acquireSlotWriterSession(1, null);
  if (lock !== 'acquired' && lock !== 'unsupported') throw new Error('Could not acquire the scratch slot');
  reset();
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const groups = await controls(500, reset);
  console.log(JSON.stringify({ revision, groups }, null, 2));
} finally { releaseSlotWriterSession(); }
