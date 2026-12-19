// src/core/saveFailures.ts — a save or load that failed, as a fixed code, for whoever listens (#1663).
//
// No imports: save.ts reports here and analytics (src/analytics/index.ts) listens, so the
// save layer never loads the analytics code or the SDK, and runs the same in workers and
// tests with no one listening. Only the operation and a code from these lists leave the
// save layer: never the error's message, its stack, the save's bytes or a slot's career.
// The game's own messages and behaviour stay exactly as they were; this only observes.
//
// What is not a failure, so never reported: an expected conflict (another tab, the slot
// or deck changed, a retry refused), an empty slot, the player cancelling, or a repaired
// save that loaded.

export const SAVE_WRITE_CODES = ['quota', 'unavailable', 'unknown'] as const;
export const SAVE_LOAD_CODES = ['unreadable', 'corrupt', 'unsupported', 'unknown'] as const;
export type SaveWriteCode = (typeof SAVE_WRITE_CODES)[number];
export type SaveLoadCode = (typeof SAVE_LOAD_CODES)[number];

export type SaveFailure =
  | { operation: 'save_write'; code: SaveWriteCode }
  | { operation: 'save_load'; code: SaveLoadCode };

const observers = new Set<(failure: SaveFailure) => void>();

/** Listen for failures (analytics). Returns how to stop listening. */
export function observeSaveFailures(listener: (failure: SaveFailure) => void): () => void {
  observers.add(listener);
  return () => { observers.delete(listener); };
}

/** Never throws, whatever a listener does. */
export function noteSaveFailure(failure: SaveFailure): void {
  for (const observer of observers) {
    try { observer(failure); } catch { /* Reporting never changes a save. */ }
  }
}

/**
 * A storage write's error, by its DOMException name (or legacy code) only: quota for a
 * full store (Firefox's old name and code 22 / 1014 too), unavailable for blocked or
 * not permitted storage, and unknown for anything else.
 */
export function writeFailureCode(error: unknown): SaveWriteCode {
  try {
    if (!error || typeof error !== 'object') return 'unknown';
    const { name, code } = error as { name?: unknown; code?: unknown };
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) return 'quota';
    if (name === 'SecurityError' || name === 'NotAllowedError' || code === 18) return 'unavailable';
  } catch { /* A hostile accessor reads as unknown. */ }
  return 'unknown';
}
