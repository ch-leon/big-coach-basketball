// src/core/storage/local.ts — the localStorage save store (#360).
//
// The only place the game names `localStorage`. LocalSaveStore wraps a StorageLike
// (the real one, or a test's Map-backed fake) with the keys and bytes save.ts always
// wrote: a slot is `nrl-sim-save-slot-<n>` holding the save's JSON, exactly.
//
// The meta sidecar is written just after its slot, once the current task finishes
// (a microtask), not inside the slot write: a save is still one synchronous storage
// write, a burst of saves in one task writes the meta once, and a meta write that
// fails (storage full) can never undo or block the slot write before it. Reading a
// slot's meta sees the queued one at once.

import { CORRUPT_SAVE_KEY, DEVICE_ID_KEY, FINALS_PREFIX, LEGACY_SAVE_KEY, liveMatchKey, recoveryKey, saveMetaKey, slotKey } from '../storageKeys';
import { factsFromSource, metaFor, newDeviceId, parseMeta } from './meta';
import type { SaveMeta, SlotListing, SyncSaveStore } from './types';

/** Only the subset of the Web Storage API we use; tests pass a Map-backed fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** Publish mirrored changes only after the entire synchronous save has passed verification. */
  withVerifiedWrite?(write: (storage: StorageLike) => void): void;
}

export class SaveWriteConflictError extends Error {
  constructor(readonly recovery: 'changed' | 'kept' | 'unverified') {
    super(recovery === 'changed' ? 'The saved career changed. Reopen the slot before saving again.'
      : recovery === 'kept' ? 'Save conflict. Recovery copies were kept. Reload before saving again.'
      : 'Save conflict. Recovery could not be verified. Reload before saving again.');
    this.name = 'SaveWriteConflictError';
  }
}

/** Only used on failed verification. Preserve other writers' JSON, including future formats. */
function isCompleteJson(raw: string): boolean {
  try { JSON.parse(raw); return true; } catch { return false; }
}

/**
 * The browser's localStorage, or null where there is none (Node, SSR) or reading
 * it throws (storage blocked).
 */
export function browserStorage(): StorageLike | null {
  if (mirrored) return mirrored;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// In the iOS app, localStorage with every write and delete also kept in a native
// file (nativeMirror.ts). Installed once at boot, before any save is read, and the
// same object from then on (prefixedStorage keys its views by identity). Never set
// on the web or Android.
let mirrored: StorageLike | null = null;

/** Hand out `storage` from browserStorage() from now on (null: localStorage again). */
export function setMirroredStorage(storage: StorageLike | null): void {
  mirrored = storage;
}

/** Every key in the browser's localStorage (for the mirror's first copy). [] when there is none. */
export function browserStorageKeys(): string[] {
  if (typeof localStorage === 'undefined') return [];
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== null) keys.push(key);
  }
  return keys;
}

// ── The career namespace (Developer settings' playtest career, #519) ─────────
//
// A playtest career keeps its whole career (slots, meta, the live-match record)
// under a key prefix, so it can never write a normal slot. main.ts turns the
// namespace on at boot, before anything reads a save; the save code and the
// live-match record both reach storage through inCareerNamespace.

let careerPrefix: string | null = null;
const views = new WeakMap<StorageLike, Map<string, StorageLike>>();

/** `base` with every key read and written under `prefix`. One view per (base, prefix), so a store over it keeps its identity. */
export function prefixedStorage(base: StorageLike, prefix: string): StorageLike {
  let byPrefix = views.get(base);
  if (!byPrefix) views.set(base, byPrefix = new Map());
  let view = byPrefix.get(prefix);
  if (!view) {
    view = {
      getItem: (key) => base.getItem(prefix + key),
      setItem: (key, value) => base.setItem(prefix + key, value),
      removeItem: (key) => base.removeItem(prefix + key),
    };
    byPrefix.set(prefix, view);
  }
  return view;
}

/** Put every career key under `prefix` from now on (null: the normal keys). */
export function setCareerNamespace(prefix: string | null): void {
  careerPrefix = prefix;
}

/** The career prefix in use, or null for the normal keys. */
export function careerNamespace(): string | null {
  return careerPrefix;
}

/** Whether a player's own League career rules apply: a career slot, or the launch demo's finals club (#1321). */
export function playerCareer(): boolean {
  return careerPrefix === null || careerPrefix === FINALS_PREFIX;
}

/** `base` as the career code must see it: itself, or its view under the career prefix. */
export function inCareerNamespace(base: StorageLike | null): StorageLike | null {
  return base && careerPrefix ? prefixedStorage(base, careerPrefix) : base;
}

export class LocalSaveStore implements SyncSaveStore {
  private readonly pending = new Map<number, SaveMeta>();
  private flushQueued = false;
  private device: string | null = null;
  private deviceUnsaved = false;

  constructor(readonly storage: StorageLike, private readonly slots: number) {}

  /** Slot 1 falls back to the legacy single-save key, so a pre-slots save is always
   *  visible even if copying it into slot 1 failed. Throws if storage does. */
  read(slot: number): string | null {
    const own = this.storage.getItem(slotKey(slot));
    if (own !== null) return own;
    return slot === 1 ? this.storage.getItem(LEGACY_SAVE_KEY) : null;
  }

  /** Throws when the payload was not stored (storage full or blocked); nothing else is touched then. */
  write(slot: number, payload: string, meta: SaveMeta, parkedMatch?: string | null, verifyPayload = false, current?: () => boolean, expectedOriginal?: string | null): void {
    const apply = (storage: StorageLike) =>
      this.writeCareer(storage, slot, payload, parkedMatch, verifyPayload, current, expectedOriginal);
    try {
      if ((verifyPayload || parkedMatch !== undefined) && this.storage.withVerifiedWrite) this.storage.withVerifiedWrite(apply);
      else apply(this.storage);
    } catch (error) {
      // An earlier save in the same turn may still have a metadata flush queued.
      if (error instanceof SaveWriteConflictError) this.pending.delete(slot);
      throw error;
    }
    this.pending.set(slot, meta);
    this.queueFlush();
  }

  private writeCareer(storage: StorageLike, slot: number, payload: string, parkedMatch: string | null | undefined,
    verifyPayload: boolean, current?: () => boolean, expectedOriginal?: string | null): void {
    const key = slotKey(slot);
    const previous = slot === 1 || verifyPayload ? storage.getItem(key) : null;
    const legacy = slot === 1 ? storage.getItem(LEGACY_SAVE_KEY) : null;
    const matchKey = liveMatchKey(slot);
    const previousMatch = parkedMatch === undefined ? undefined : storage.getItem(matchKey);
    const matchIntact = (): boolean => parkedMatch === undefined || storage.getItem(matchKey) === parkedMatch;
    const conflict = (): SaveWriteConflictError => {
      // The pair is ambiguous. Do not guess which career the match belongs to.
      try {
        if (previous !== null) this.keepCorrupt(previous, slot);
        const latest = storage.getItem(key);
        if (latest !== null && latest !== previous) this.keepCorrupt(latest, slot);
        return new SaveWriteConflictError('kept');
      } catch {
        return new SaveWriteConflictError('unverified');
      }
    };

    const writePayload = (): void => {
      if (verifyPayload && expectedOriginal !== undefined && this.read(slot) !== expectedOriginal)
        throw new SaveWriteConflictError('changed');
      if (current && !current()) throw new Error('The destination changed before saving');
      if (!verifyPayload) return storage.setItem(key, payload);

      let written = false;
      let observed: string | null | undefined;
      try {
        storage.setItem(key, payload);
        written = true;
        observed = storage.getItem(key);
        if (observed !== payload || !matchIntact() || (current && !current()))
          throw new Error('Settled career was not stored');
        // A match read or caller's ownership check can itself interleave a write.
        if ((parkedMatch !== undefined || current) && (!matchIntact() || storage.getItem(key) !== payload))
          throw new Error('The saved career changed during verification');
      } catch (error) {
        let sameMatch: boolean;
        try { sameMatch = matchIntact(); } catch { throw conflict(); }
        // A match read or callback can have let another writer in. Recheck the
        // career, except for the original single-read career-only recovery path.
        if (!written || parkedMatch !== undefined || observed === payload) {
          try { observed = storage.getItem(key); } catch {
            // Preserve the original recovery for a successful write whose first
            // readback threw. Never disregard a career we actually saw change.
            if (!written || observed !== undefined || !sameMatch) throw conflict();
          }
        }
        if (observed === previous) throw error;
        if (observed === null || (observed !== undefined && observed !== payload && isCompleteJson(observed)))
          throw new SaveWriteConflictError('changed');
        if (!sameMatch) throw conflict();
        // A failed setItem alone cannot establish ownership of different bytes.
        if (!written && observed !== payload) throw error;
        // Restore our write or a damaged readback. Never use an equal match as
        // evidence that an independently written career belongs to this call.
        if (previous === null) storage.removeItem(key);
        else storage.setItem(key, previous);
        throw error;
      }
    };
    if (parkedMatch === undefined) {
      writePayload();
    } else {
      let staged = false;
      try {
        if (parkedMatch === null) storage.removeItem(matchKey);
        else storage.setItem(matchKey, parkedMatch);
        if (!matchIntact()) throw new Error('Parked match was not stored');
        staged = true;
        writePayload();
      } catch (error) {
        if (error instanceof SaveWriteConflictError) throw error;
        try {
          const match = storage.getItem(matchKey);
          // A newer pair can arrive before we even attempt the career write.
          // Report the conflict so the old queued metadata goes away too.
          if (storage.getItem(key) !== previous) throw new SaveWriteConflictError('changed');
          if (match !== previousMatch) {
            // An incomplete staging write is recoverable. Once staging succeeded,
            // a different match belongs to another writer and must be left alone.
            if (match !== parkedMatch && (staged || match === null || isCompleteJson(match))) throw conflict();
            if (previousMatch == null) storage.removeItem(matchKey);
            else storage.setItem(matchKey, previousMatch);
          }
        } catch (rollbackError) {
          if (rollbackError instanceof SaveWriteConflictError) throw rollbackError;
          throw conflict();
        }
        throw error;
      }
    }
    // Only retire the legacy source we replaced. A different, shadowed career
    // must survive ordinary autosaves of slot 1, including a future-version one.
    if (slot === 1 && (previous === null || previous === legacy)) {
      try { storage.removeItem(LEGACY_SAVE_KEY); } catch { /* best effort */ }
    }
  }

  /** Empty the slot (and the legacy key for slot 1) and drop its meta. Throws if storage does. */
  remove(slot: number): void {
    this.pending.delete(slot);
    this.storage.removeItem(slotKey(slot));
    if (slot === 1) this.storage.removeItem(LEGACY_SAVE_KEY);
    try { this.storage.removeItem(saveMetaKey(slot)); } catch { /* best effort */ }
  }

  listing(slot: number, payload: string | null, source?: unknown): SlotListing {
    const facts = source === undefined ? undefined : factsFromSource(source);
    const meta = payload === null ? null : metaFor(payload, this.storedMeta(slot), this.deviceId(), facts);
    return { slot, present: payload !== null, meta };
  }

  list(): SlotListing[] {
    const out: SlotListing[] = [];
    for (let slot = 1; slot <= this.slots; slot++) out.push(this.listing(slot, this.read(slot)));
    return out;
  }

  storedMeta(slot: number): SaveMeta | null {
    const queued = this.pending.get(slot);
    if (queued) return queued;
    try {
      return parseMeta(this.storage.getItem(saveMetaKey(slot)));
    } catch {
      return null;
    }
  }

  deviceId(): string {
    if (this.device) return this.device;
    let kept: string | null = null;
    try { kept = this.storage.getItem(DEVICE_ID_KEY); } catch { /* unreadable: make one */ }
    if (kept) {
      this.device = kept;
    } else {
      this.device = newDeviceId();
      this.deviceUnsaved = true;
      this.queueFlush();
    }
    return this.device;
  }

  /** Write the queued meta (and a new device id). A failed write warns and is dropped:
   *  the slot is safe, and its meta is rebuilt from the payload when next read. */
  flush(): void {
    this.flushQueued = false;
    if (this.deviceUnsaved && this.device) {
      try {
        this.storage.setItem(DEVICE_ID_KEY, this.device);
        this.deviceUnsaved = false;
      } catch { /* tried again with the next meta */ }
    }
    for (const [slot, meta] of this.pending) {
      try {
        this.storage.setItem(saveMetaKey(slot), JSON.stringify(meta));
      } catch (err) {
        console.warn('nrl-sim: save meta not written, slot kept', err);
      }
    }
    this.pending.clear();
  }

  /**
   * Migrate the legacy single save into slot 1. The legacy key is removed only
   * after the slot write succeeded and reads back identically — a failed or
   * partial write leaves the legacy save untouched. Never overwrites slot 1.
   * A legacy payload `skip` accepts is left exactly where it is (save.ts passes
   * isClassicSave: a Classic save is neither migrated nor removed, #819).
   */
  migrateLegacy(skip: (legacy: string) => boolean = () => false): boolean {
    try {
      const legacy = this.storage.getItem(LEGACY_SAVE_KEY);
      if (legacy === null || skip(legacy)) return false;
      const slot1 = this.storage.getItem(slotKey(1));
      if (slot1 === null) {
        this.storage.setItem(slotKey(1), legacy);
        if (this.storage.getItem(slotKey(1)) !== legacy) return false;
      } else if (slot1 !== legacy) return false;
      // A replacement arriving during readback must stay under the legacy key.
      if (this.storage.getItem(LEGACY_SAVE_KEY) !== legacy) return false;
      this.storage.removeItem(LEGACY_SAVE_KEY);
      return true;
    } catch (err) {
      console.warn('nrl-sim: legacy save migration failed, legacy save kept', err);
      return false;
    }
  }

  /** Preserve exact originals without replacing an earlier recovery payload.
   * Readback is mandatory before a caller may install a repaired save. */
  keepCorrupt(raw: string, slot = 1): void {
    const originals = this.recovery(slot);
    if (!originals.includes(raw)) {
      const payload = JSON.stringify([...originals, raw]);
      this.storage.setItem(recoveryKey(slot), payload);
      if (this.storage.getItem(recoveryKey(slot)) !== payload) throw new Error('Recovery readback failed');
    }
    // Retain the historical forensics key, but never replace a different career.
    if (this.storage.getItem(CORRUPT_SAVE_KEY) === null) {
      try { this.storage.setItem(CORRUPT_SAVE_KEY, raw); } catch { /* verified slot recovery exists */ }
    }
  }

  recovery(slot: number): string[] {
    const raw = this.storage.getItem(recoveryKey(slot));
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === 'string')) throw new Error('Unreadable recovery');
    return parsed;
  }

  /** Drop the live-match record kept beside a slot. Never throws. */
  removeLiveMatch(slot: number): void {
    try { this.storage.removeItem(liveMatchKey(slot)); } catch { /* best effort */ }
  }

  private queueFlush(): void {
    if (this.flushQueued) return;
    this.flushQueued = true;
    queueMicrotask(() => this.flush());
  }
}
