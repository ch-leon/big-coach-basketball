import { awaitingCampReplay, CHALLENGE_REPLAY_PROBLEM, inconsistentChallengeReplay } from '../systems/parkedLeagueFixture';
import { leagueCareerStateProblem } from '../systems/leagueEntryValidation';
import { repairClosedSeasonTrip } from '../systems/leagueTripRepair';
import { prepareOpenCup } from '../systems/openCupCareer';
import { prepareDivisionFinals } from '../systems/divisionCareer';
import { hasExecutableCupRewards, reconcileMatchEffects, reconcileMatchIncome } from '../systems/matchIncome';
import { currentRound } from './season';
import { careerNamespace } from './storage/local';
import { DEV_TEST_PREFIX } from './storageKeys';
import { currentCalendarFixtures, fixtureBridge, hasStructuralCalendar, recoverUnfinishableCompetitions, sameFixtureIdentity, structuralPolicyProblem } from '../systems/competitionCalendar';
// src/core/save.ts — persistence, migration, slots + title flow
// (BAK-174, WU-4; migration/export/import/slots: GitHub #34; storage seam: #360).
//
// Serialises the whole GameState (plain JSON per ARCHITECTURE §1.2) to one of
// three save slots, loads & migrates & validates on boot, falls back to
// null when absent, and degrades gracefully on corrupt saves or storage errors.
// Also provides the autosave subscriber (on 'week:advanced') and a minimal DOM
// title flow.
//
// No Phaser. Pure TS + optional DOM. Storage is reached only through the save
// store (src/core/storage/, docs/specs/commercial-saves.md): LocalSaveStore over
// localStorage, or over a Map-backed fake a Node-env unit test injects. Every key
// comes from src/core/storageKeys.ts, frozen whatever the game is called.

import type { Fixture, GameState } from './state';
import { validateInput, validateCurrent, type SaveRepair } from './saveValidation';
import { getState, SAVE_VERSION, setState, stateInstallation } from './state';
import { bus } from './events';
import { registerTickHook, TICK_ORDER, unregisterTickHook, weekHeld, activePaidCupCheckpoint, leagueIntervalSaveHeld, failedIntervalProblem, failedIntervalCheckpoint, type IntervalCheckpoint } from './time';
import { clearLiveMatch, isLiveMatchRecord, parseLiveMatch, LIVE_MATCH_EXPORT_FIELD, peelLiveMatchExport, readLiveMatch, writeLiveMatch } from '../systems/liveMatchRecord';
import { CLASSIC_RETIRED_TEXT, isClassicSave } from './classicSave';
import { CORRUPT_SAVE_KEY, LEGACY_SAVE_KEY, coachMilestonesKey, liveMatchKey, retiredNoticeKey, retiredSaveKey, saveMetaKey, slotKey } from './storageKeys';
import { BRAND } from '../brand';
import { cleanName } from '../data/names';
import { RENAME_UNSAVED_TEXT, keepGrandfathered } from '../commercial/demo';
import { allPlayers, renameClubsPatch, renamePlayersPatch, validClubColors, type ClubEdit } from '../systems/rename';
import { browserStorage, inCareerNamespace, LocalSaveStore, SaveWriteConflictError, type StorageLike } from './storage/local';
import { checksumOf, nextMeta, parseMeta } from './storage/meta';
import { deliverFile } from './storage/native';
import { confirmNativeClassicArchive, nativeCheckpointRequired } from './storage/nativeCheckpoint';
import { canWriteSlot, releaseAllSlotWriterLeases, withSlotWriter } from './storage/writerSession';
import type { SaveMeta, SlotListing } from './storage/types';
import { noteSaveFailure, writeFailureCode } from './saveFailures';

export { slotKey } from './storageKeys';
export type { StorageLike } from './storage/local';

/** Legacy single-save key (pre-slots). Kept until its data is safely in slot 1. */
export const SAVE_KEY = LEGACY_SAVE_KEY;
export const CORRUPT_KEY = CORRUPT_SAVE_KEY;
export const SLOT_COUNT = 3;

// ── Storage ─────────────────────────────────────────────────────────────────
//
// Tests inject a fake StorageLike via __setStorage; production resolves the real
// `localStorage` when present (guarded for privacy mode / SSR / Node where it is
// undefined). Either way save.ts talks to it through one LocalSaveStore.

let injectedStorage: StorageLike | null = null;
let activeStore: LocalSaveStore | null = null;
const replacedCareers = new Map<string | null, Map<number, number>>();
// Boundary approvals are scoped to the actual namespaced store and exact bytes.
// Autosave never validates nested input during a tick. An externally changed
// occupied slot must be reopened through load/import before it can be written.
type SlotApproval = { raw: string; preserve: boolean; classic: boolean };
let approvedOriginals = new WeakMap<LocalSaveStore, Map<number, SlotApproval | null>>();
// An absent entry allows the first save in an empty slot. A local deletion
// records null so a late lifecycle save cannot bring the deleted career back.
function setApproval(store: LocalSaveStore, slot: number, approval: SlotApproval | null): void {
  let slots = approvedOriginals.get(store);
  if (!slots) approvedOriginals.set(store, slots = new Map());
  slots.set(slot, approval);
}

/** Test hook: inject a fake storage (pass null to clear and fall back to real). */
export function __setStorage(s: StorageLike | null): void {
  injectedStorage = s;
  approvedOriginals = new WeakMap();
  pendingLeagueSave = undefined;
  replacedCareers.clear();
}

/**
 * The store over the active storage: injected fake first, else the real
 * `localStorage` if the environment provides it, else null (in-memory-only, no
 * persistence). One store per storage, so its queued meta and device id persist.
 */
function getStore(): LocalSaveStore | null {
  // A playtest career (#519) reads and writes only under its own prefix.
  const storage = inCareerNamespace(injectedStorage ?? browserStorage());
  if (!storage) return null;
  if (activeStore?.storage !== storage) activeStore = new LocalSaveStore(storage, SLOT_COUNT);
  return activeStore;
}

// ── Migration ────────────────────────────────────────────────────────────────
//
// Saves restarted at version 1 for basketball. A career from the rugby league game
// lives under other storage keys, declares a later version and is refused, not converted.
//
// HOW TO ADD A STATE CHANGE (e.g. new GameState fields):
//   1. Bump SAVE_VERSION in state.ts (N → N+1) and update GameState + createNewGame.
//   2. Append ONE step to MIGRATIONS below: `{ from: N, to: N+1, run }` where `run`
//      takes the old-shape object and returns a NEW object with the new fields
//      filled with defaults (never mutate the input; never delete user data).
//   3. Add a test: a vN save loads through migrateState with the defaults filled.
// Steps are applied in order from the save's version up to SAVE_VERSION, so a
// v1 save passes through every step. Each step must be pure and only know about
// its own version pair. Saves newer than SAVE_VERSION are refused, not touched.

type RawState = Record<string, unknown>;

interface MigrationStep {
  from: number;
  to: number;
  run(old: RawState): RawState;
}

/** Empty at version 1, the first basketball save. Every later change appends one step. */
export const MIGRATIONS: readonly MigrationStep[] = [];

export type MigrateResult =
  | { ok: true; outcome: 'valid' | 'repaired'; state: GameState; repairs: SaveRepair[] }
  | { ok: false; outcome: 'unrecoverable' | 'unsupported'; reason: 'corrupt' | 'future'; message: string };

/**
 * Upgrade a parsed save to the current version, one step at a time, then
 * validate its structure. Pure: never mutates `raw`, never touches storage.
 * Future-version saves are refused with a clear message (reason 'future').
 */
export function migrateState(raw: unknown): MigrateResult {
  try {
    return migrateChecked(raw);
  }
  catch { return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Save could not be migrated.' }; }
}

function migrateChecked(raw: unknown): MigrateResult {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Not a valid save file.' };
  }
  let cur = raw as RawState;
  const declared = cur.version;
  if (typeof declared !== 'number' || !Number.isInteger(declared) || declared < 1) {
    return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Save has no valid version.' };
  }
  let version: number = declared;
  if (version > SAVE_VERSION) {
    return {
      ok: false,
      outcome: 'unsupported', reason: 'future',
      message: `This save is from a newer version of ${BRAND.name} (save v${version}, this game supports v${SAVE_VERSION}). Update the game to load it.`,
    };
  }
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === version);
    if (!step) {
      return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: `No migration from save v${version}.` };
    }
    cur = { ...step.run(cur), version: step.to };
    version = step.to;
  }
  const competitions = cur.competitions;
  if (competitions && typeof competitions === 'object' && 'leagueCareer' in competitions) {
    const state = cur as unknown as GameState;
    const problem = leagueCareerStateProblem(state);
    // #837: a trip answered at the league choice. Kept only if the repaired career passes every check.
    const trip = problem ? repairClosedSeasonTrip(state) : null;
    if (trip && !leagueCareerStateProblem(trip.state)) return { ok: true, outcome: 'repaired', state: trip.state, repairs: [trip.repair] };
    return problem ? { ok: false, outcome: problem.reason === 'unsupported' ? 'unsupported' : 'unrecoverable',
      reason: 'corrupt', message: problem.message }
      : { ok: true, outcome: 'valid', state, repairs: [] };
  }
  const inputProblem = validateInput(cur);
  if (inputProblem) return { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: inputProblem };
  const checked = validateCurrent(cur);
  return checked.ok
    ? { ...checked, outcome: checked.repairs.length ? 'repaired' : 'valid' }
    : { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: checked.message };
}

interface DecodedSave { source: unknown; result: MigrateResult }

/** Decode once so one title paint can share source facts with validation and metadata. */
function decodeSave(text: string): DecodedSave {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { source: null, result: { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'File is not valid JSON.' } };
  }
  try { return { source: parsed, result: migrateState(parsed) }; }
  catch { return { source: parsed, result: { ok: false, outcome: 'unrecoverable', reason: 'corrupt', message: 'Save could not be migrated.' } }; }
}

/** Parse + migrate JSON text (shared by load and import). Never throws. */
function parseSave(text: string): MigrateResult { return decodeSave(text).result; }

// ── Slots ────────────────────────────────────────────────────────────────────

let activeSlot = 1;

/** An outgoing installation cannot save or start a new match writer for a slot an import owns. */
export function careerReplacedInSlot(slot = activeSlot, namespace = careerNamespace()): boolean {
  return replacedCareers.get(namespace)?.get(slot) === stateInstallation();
}

function recordCareerReplacement(slot: number, namespace: string | null, installation: number): void {
  let slots = replacedCareers.get(namespace);
  if (!slots) replacedCareers.set(namespace, slots = new Map());
  slots.set(slot, installation);
}

export function getActiveSlot(): number {
  return activeSlot;
}

/** Choose the slot that save()/load()/clearSave() operate on (1..SLOT_COUNT). */
export function setActiveSlot(slot: number): void {
  if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) {
    throw new RangeError(`slot must be 1..${SLOT_COUNT}`);
  }
  activeSlot = slot;
}

export type SlotStatus = 'empty' | 'ok' | 'future' | 'corrupt';

export interface SlotSummary {
  careerScore?: number;
  slot: number;
  status: SlotStatus;
  clubName?: string;
  season?: number;
  week?: number;
  /** The club's place on the ladder (1 = top), when the caller asked for it; left out before a round is in. */
  ladder?: number;
  /** The optional pack required by this playable slot. */
  pack?: 'uk';
  /** A retired Classic career that shares its slot with League data (#819): occupied, never continued. */
  classic?: true;
  /** Human-readable reason for 'future' / 'corrupt'. */
  message?: string;
}

/** Slot data and metadata decoded once for one title paint; it grants no write authority. */
export interface SlotInspection {
  readonly summaries: readonly SlotSummary[];
  readonly listings: readonly SlotListing[];
  readonly deleteTargets: ReadonlyMap<number, DeleteSlotTarget | null>;
  /** The careers a slot can continue, as read for its card. For the picture behind the title only. */
  readonly careers: ReadonlyMap<number, GameState>;
}

/**
 * Describe slots without replacing their source; repaired originals are retained. `place`
 * reads a season's ladder place (the title passes the HUD's standing; it lives in the game
 * systems, which this module doesn't import): 0, a throw or no `place` leaves it off.
 */
export function getSlotSummaries(place?: (state: GameState) => number): SlotSummary[] {
  return summarise(place, true);
}

/**
 * `player`: as the player sees the slots (#819). A Classic career alone in its slot is an
 * empty slot; one sharing it with League data is shown occupied, `classic`, never continued.
 * Otherwise exactly main's summaries (the commercial first-run record uses those).
 */
type InspectedSource = { result: LoadResult; raw: string | null; source?: unknown };

function readInspectionSources(player: boolean, targets?: Map<number, DeleteSlotTarget | null>): InspectedSource[] {
  const store = getStore();
  const out: InspectedSource[] = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    // Capture *all* keys before classification. A Classic card can hide a second
    // career, and its occupancy also depends on the parked match and metadata.
    const snapshot = targets && captureDeleteSnapshot(slot);
    const entry = player ? capturePlayerSource(slot, snapshot?.original) : captureSlotDetailed(slot);
    out.push(entry);
    if (slot === 1 && entry.result.status === 'ok' && (!targets || snapshot?.target.current())) {
      const migrated = canWriteSlot(1, careerNamespace())
        && store?.migrateLegacy(raw => raw !== entry.raw || isClassicSave(entry.source));
      if (migrated) snapshot?.promoted();
    }
    if (targets && entry.result.status !== 'empty') {
      targets.set(slot, snapshot?.target.current() ? snapshot.target : null);
    }
  }
  return out;
}

function summariesFromSources(sources: readonly InspectedSource[], place?: (state: GameState) => number, player = true): SlotSummary[] {
  const out: SlotSummary[] = [];
  for (const [index, { result, raw, source }] of sources.entries()) {
    const slot = index + 1;
    if (result.status === 'empty') {
      out.push({ slot, status: 'empty' });
      continue;
    }
    if (result.status !== 'ok') {
      out.push({ slot, status: result.status, message: result.message });
      continue;
    }
    const classic = player && raw !== null && isClassicSave(source);
    out.push({
      slot, status: 'ok',
      clubName: String(result.state.clubName), season: result.state.season, week: result.state.week,
      ...(result.state.careerCompletion ? { careerScore: result.state.careerCompletion.score } : {}),
      ...(classic ? {} : slotPlace(result.state, place)),
      ...(!classic && result.state.pack === 'uk' ? { pack: 'uk' as const } : {}),
      ...(classic ? { classic: true, message: CLASSIC_RETIRED_TEXT }
        : result.repairs.length ? { message: result.repairs[0]!.notification } : {}),
    });
  }
  return out;
}

/** Use the same source bytes for each card, its metadata and its delete confirmation.
 * The title reads a fresh slot on Continue, import and replacement. */
export function inspectSlots(place?: (state: GameState) => number): SlotInspection {
  const deleteTargets = new Map<number, DeleteSlotTarget | null>();
  const sources = readInspectionSources(true, deleteTargets);
  const store = getStore();
  let listings: SlotListing[] = [];
  if (store) {
    try {
      listings = sources.map(({ raw, source }, index) => store.listing(index + 1, raw, source));
    } catch { /* Retain the cards if metadata is unavailable. */ }
  }
  const summaries = summariesFromSources(sources, place);
  const careers = new Map<number, GameState>();
  for (const [index, { result }] of sources.entries()) {
    if (result.status === 'ok' && !summaries[index]?.classic) careers.set(index + 1, result.state);
  }
  return { summaries, listings, deleteTargets, careers };
}

function summarise(place: ((state: GameState) => number) | undefined, player: boolean): SlotSummary[] {
  return summariesFromSources(readInspectionSources(player), place, player);
}

function slotPlace(state: GameState, place?: (state: GameState) => number): { ladder?: number } {
  try {
    const rank = place?.(state) ?? 0;
    return rank > 0 ? { ladder: rank } : {};
  } catch {
    return {}; // the card is only a summary: a ladder it can't read leaves the place off
  }
}

// ── save / load / clear ──────────────────────────────────────────────────────

/** A replacement career must never inherit the previous coach's local counters. */
function forgetCoachMilestones(store: LocalSaveStore | null, slot: number): void {
  try {
    const key = coachMilestonesKey(slot);
    if (store && store.storage.getItem(key) !== null) store.storage.removeItem(key);
  } catch { /* Optional local counters. */ }
}

/** Write `state` to `slot`. Returns false (after warning + ui:notify) on failure. */
export function writeSlot(slot: number, state: GameState, expectedOriginal?: string | null, verifyPayload = false, classicArchive?: ClassicArchivePermission): boolean {
  const store = getStore();
  const written = persistSlot(store, slot, state, expectedOriginal, {verifyPayload, replace: expectedOriginal !== undefined, classicArchive});
  if (written) forgetCoachMilestones(store, slot);
  return written;
}


function needsOriginalPreservation(raw: string): boolean {
  const parsed = parseSave(raw);
  if (!parsed.ok) return false;
  const original = JSON.parse(raw) as { version?: number };
  return parsed.repairs.length > 0 || original.version !== SAVE_VERSION;
}

function persistSlot(store: LocalSaveStore | null, slot: number, state: GameState, expectedOriginal: string | null | undefined,
  options: {payload?: string; skipIdentical?: boolean; parkedMatch?: string | null; verifyPayload?: boolean; current?: () => boolean; replace?: boolean; classicArchive?: ClassicArchivePermission | undefined}): boolean {
  if (savesLocked) return false;
  if (!canWriteSlot(slot, careerNamespace())) {
    bus.emit('ui:notify', { text: `Slot ${slot} is open in another tab. Close the other tab, then retry.`, kind: 'danger' });
    return false;
  }
  if (!store) {
    console.warn('nrl-sim: no storage available, save skipped');
    bus.emit('ui:notify', { text: 'Save failed: storage unavailable', kind: 'danger' });
    noteSaveFailure({ operation: 'save_write', code: 'unavailable' });
    return false;
  }
  try {
    const original = store.read(slot);
    if (options.current && !options.current()) return false;
    if (expectedOriginal !== undefined && expectedOriginal !== original) return false;
    // Autosave also supplies expected bytes to detect concurrent writes. Only an
    // explicit create or import is allowed to replace another career.
    const replacing = options.replace && expectedOriginal !== undefined;
    const approved = approvedOriginals.get(store)?.get(slot);
    const matching = approved?.raw === original ? approved : undefined;
    const firstWrite = approved === undefined && original === null;
    if (!replacing && !firstWrite && !matching) {
      bus.emit('ui:notify', { text: 'Save refused: the slot changed. Reopen the career before saving.', kind: 'danger' });
      return false;
    }
    if (original !== null) {
      // An upgraded/repaired state must never replace its only original bytes.
      if (matching?.preserve ?? (replacing && needsOriginalPreservation(original)))
        store.keepCorrupt(original, slot);
    }
    const payload = options.payload ?? JSON.stringify(state);
    if (options.skipIdentical && !matching?.preserve && original === payload) {
      return true;
    }
    if (original !== null && (matching?.classic ?? isClassicSave(original)) && original !== payload) {
      if (nativeClassicProtectionRequired() && !archivePermissionMatches(options.classicArchive, store, slot))
        throw new Error(CLASSIC_ARCHIVE_UNCONFIRMED);
      if (replacing) retireClassicSlot(store.storage, slot);
    }
    const facts = { saveVersion: state.version, club: String(state.clubName), season: state.season, week: state.week };
    const meta = nextMeta(store.storedMeta(slot), payload, facts, store.deviceId(), Date.now());
    if (options.current && !options.current()) return false;
    store.write(slot, payload, meta, options.parkedMatch, options.verifyPayload, options.current, original);
    setApproval(store, slot, {raw: payload, preserve: false, classic: isClassicSave(state)});
  } catch (err) {
    console.warn('nrl-sim: save failed', err);
    if (err instanceof SaveWriteConflictError) {
      if (err.recovery !== 'changed') savesLocked = true;
      bus.emit('ui:notify', { text: err.message, kind: 'danger' });
      return false;
    }
    // #1663: what actually failed, as a code; a refusal the player can retry is not a failure.
    if (!expectedWriteRefusal(err)) noteSaveFailure({ operation: 'save_write', code: writeFailureCode(err) });
    bus.emit('ui:notify', { text: 'Save failed: storage full', kind: 'danger' });
    return false;
  }
  return true;
}

/** Thrown on purpose when the destination moved or an archive was not confirmed: not a storage failure. */
const EXPECTED_WRITE_REFUSALS = new Set(['The destination changed before saving', 'The saved career changed during verification']);
function expectedWriteRefusal(err: unknown): boolean {
  try {
    if (!(err instanceof Error) || err.name !== 'Error') return false;
    return err.message === CLASSIC_ARCHIVE_UNCONFIRMED || EXPECTED_WRITE_REFUSALS.has(err.message);
  } catch { return false; }
}

/**
 * Every slot with its meta (#360): what a cloud sync compares through
 * resolveSaveConflict. A save from before meta describes itself with its time
 * unknown. Never throws; empty with no storage.
 */
export function listSlotMeta(): SlotListing[] {
  const store = getStore();
  if (!store) return [];
  try {
    if (canWriteSlot(1, careerNamespace()) && loadSlot(1).status === 'ok') store.migrateLegacy(isClassicSave);
    return store.list();
  } catch (err) {
    console.warn('nrl-sim: could not list saves', err);
    return [];
  }
}

/** One slot's meta (null when empty). See listSlotMeta. */
export function getSlotMeta(slot: number): SaveMeta | null {
  return listSlotMeta().find((l) => l.slot === slot)?.meta ?? null;
}

/**
 * Write any queued save meta (and a new device id) now instead of after the current
 * task. Developer settings' career switch (#519) does this before it copies or
 * clears a career's keys, so no write queued before it lands after.
 */
export function flushSaveMeta(): void {
  getStore()?.flush();
}

/** Test hook: the same as flushSaveMeta. */
export function __flushSaveMeta(): void {
  flushSaveMeta();
}

/** The state save() last wrote to the active slot: any later one holds a change not saved yet. */
let lastSaved: GameState | null = null;

/**
 * Set while the page switches careers (Developer settings, #519): save() writes
 * nothing more on this page, so the reload's pagehide can't write one career's
 * state into the other's keys. A new page starts unlocked.
 */
let savesLocked = false;

/** Stop save() for the rest of this page (Developer settings' career switch, #519). */
export function lockSaves(): void {
  savesLocked = true;
}

/** Test hook: let save() write again. */
export function __unlockSaves(): void {
  savesLocked = false;
}

const PENDING_LEAGUE_SAVE = 'The completed week could not be saved. Retry saving or reload the last saved match.';
interface PendingLeagueSave extends IntervalCheckpoint {
  state: GameState;
  installation: number;
  saving: boolean;
  retireMatch: () => void;
}
let pendingLeagueSave: PendingLeagueSave | undefined;

function currentPendingSave(): PendingLeagueSave | undefined {
  if (pendingLeagueSave && pendingLeagueSave.installation !== stateInstallation()) pendingLeagueSave = undefined;
  return pendingLeagueSave;
}

function sameDestination(pending: IntervalCheckpoint): boolean {
  return activeSlot === pending.slot && careerNamespace() === pending.namespace;
}

export function pendingLeagueSaveProblem(): string | null {
  return currentPendingSave() ? PENDING_LEAGUE_SAVE : null;
}

/** The sidecar belongs to the saved kick-off until the exact settled snapshot
 * is durable. Retry that snapshot before advancing or saving a later edit. */
export function saveSettledLeagueMatch(state: GameState, checkpoint: IntervalCheckpoint, retireMatch: () => void): boolean {
  pendingLeagueSave = {state, source: checkpoint.source, slot: checkpoint.slot, namespace: checkpoint.namespace,
    installation: stateInstallation(), saving: false, retireMatch};
  return saveIfChanged(state);
}

export function retryPendingLeagueSave(): string | null {
  const pending = currentPendingSave();
  if (!pending) return null;
  return saveIfChanged(pending.state) && stateInstallation() === pending.installation ? null : PENDING_LEAGUE_SAVE;
}

/** An Advance tap that saves the first Series win must stop at the celebration. */
export function retryPendingAdvanceSave(): { kind: 'stopped' | 'career-complete'; text: string } | null {
  const pending = currentPendingSave();
  if (!pending) return null;
  const completesCareer = !pending.source.careerCompletion && !!pending.state.careerCompletion;
  const problem = retryPendingLeagueSave();
  if (problem) return { kind: 'stopped', text: problem };
  return completesCareer ? { kind: 'career-complete', text: 'Champions Series won.' } : null;
}

function activeSaveProblem(): string | null {
  if (weekHeld() || leagueIntervalSaveHeld()) return 'Finish the current week, then try again.';
  const failed = failedIntervalProblem();
  if (failed) return failed;
  if (careerReplacedInSlot()) return 'Saving is paused while the imported career opens.';
  if (savesLocked) return 'Saving is locked for this career.';
  if (stateInstallation() && awaitingCampReplay(getState())) return 'Resume the saved match before saving.';
  return null;
}

/**
 * Save the game being played unless the active slot already holds exactly these
 * bytes, so a career with nothing new to save is not written at all (#519: going
 * to the playtest career leaves an unchanged career's keys untouched). False when
 * a save was needed and did not land.
 */
export function saveIfChanged(state: GameState, verifyPayload = true): boolean {
  if (activeSaveProblem()) return false;
  const pending = currentPendingSave();
  if (pending) {
    if (pending.saving || !sameDestination(pending)) return false;
    pending.saving = true;
    try {
      if (!persistIfChanged(pending.state, true) || currentPendingSave() !== pending || !sameDestination(pending)) return false;
      lastSaved = pending.state;
      pendingLeagueSave = undefined;
      pending.retireMatch();
      if (pending.state === state) return true;
    } finally { pending.saving = false; }
  }
  return persistIfChanged(state, verifyPayload);
}

type QuitSaveResult =
  | { kind: 'saved' }
  | { kind: 'blocked'; message: string }
  | { kind: 'reopen'; canReopen: () => boolean };

/** Checkpoint the open career, or offer recovery if its week has been quarantined. */
export function saveForQuit(): QuitSaveResult {
  const slot = activeSlot;
  const namespace = careerNamespace();
  const installation = stateInstallation();
  if (!canWriteSlot(slot, namespace))
    return { kind: 'blocked', message: 'Close the other tab using this career, then try again.' };
  const current = (): boolean => activeSlot === slot && careerNamespace() === namespace &&
    stateInstallation() === installation && !careerReplacedInSlot(slot, namespace) && !savesLocked && canWriteSlot(slot, namespace);
  const failure = { kind: 'blocked', message: 'Your changes are still open. Check your storage, then try again.' } as const;
  const blocked = activeSaveProblem();
  try {
    if (blocked) {
      const checkpoint = failedIntervalCheckpoint();
      if (checkpoint) {
        const store = getStore();
        const approved = store && approvedOriginals.get(store)?.get(slot);
        const canReopen = (): boolean => {
          if (!store || !approved || !current() || weekHeld() || leagueIntervalSaveHeld() || currentPendingSave() ||
            failedIntervalCheckpoint() !== checkpoint || !sameDestination(checkpoint) || getStore() !== store) return false;
          try { return store.read(slot) === approved.raw && current(); }
          catch { return false; }
        };
        if (canReopen()) return { kind: 'reopen', canReopen };
      }
      return { kind: 'blocked', message: blocked };
    }
    // Settle the parked match first. Its completion handlers can change what needs saving.
    if (retryPendingLeagueSave() || !current()) return failure;
    return saveIfChanged(getState()) && current() ? { kind: 'saved' } : failure;
  } catch (error) {
    console.warn('nrl-sim: quit checkpoint failed', error);
    return failure;
  }
}

function persistIfChanged(state: GameState, verifyPayload: boolean): boolean {
  const store = getStore();
  if (!store) return false;
  try {
    const slot = activeSlot;
    const namespace = careerNamespace();
    const installation = stateInstallation();
    const source = installation ? getState() : undefined;
    const current = (): boolean => (!source || getState() === source) && activeSlot === slot && careerNamespace() === namespace
      && stateInstallation() === installation && getStore() === store;
    const original = store.read(slot);
    if (!current()) return false;
    // Compare and write the same bytes without encoding a changed career twice.
    const payload = JSON.stringify(state);
    if (original !== payload && !persistSlot(store, slot, state, original, {payload, verifyPayload, current})) return false;
    if (!current()) return false;
    lastSaved = state;
    return true;
  } catch { return false; } // An unreadable or replaced slot cannot safely be used.
}

/**
 * Persist state to the active slot. Never throws: on QuotaExceededError or any
 * storage failure it emits a `ui:notify` danger and console.warns, leaving the
 * game playable in-memory. If no storage exists at all, it likewise warns.
 * Writes nothing while a week is held (QA finding 22): that state is half-ticked,
 * and the screens that save straight after a change (the Lineup, the squad's
 * focus, the fixture settings) are live while the rival round finishes. The
 * week's end saves their change with the rest. Nor after an import has replaced
 * the active slot: the page is on its way to the title screen to load it.
 */
export function save(state: GameState): void {
  saveActiveSlot(state, false);
}

function saveActiveSlot(state: GameState, skipIdentical: boolean): void {
  if (activeSaveProblem()) return;
  if (currentPendingSave()) { saveIfChanged(state); return; }
  // A write that says it succeeded without changing the slot must not advance our approval.
  if (persistSlot(getStore(), activeSlot, state, undefined, { skipIdentical, verifyPayload: true })) lastSaved = state;
}

export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; outcome: 'valid' | 'repaired'; state: GameState; repairs: SaveRepair[] }
  | { status: 'corrupt' | 'future'; outcome: 'unrecoverable' | 'unsupported'; message: string };

/** Read without changing the source, including legacy and future-version bytes. */
export function loadSlot(slot = activeSlot): LoadResult {
  return captureSlot(slot).result;
}

/**
 * A live-match record's fixture is this Classic career's own: no structural fixture identity
 * (Classic predates it), its week, its club playing, both clubs in its league.
 */
function classicOwnsMatch(raw: string, record: { season: number; week: number; homeId: string; awayId: string; competitionId?: string; fixtureId?: string }, decoded?: unknown): boolean {
  if (record.competitionId !== undefined || record.fixtureId !== undefined) return false;
  try {
    const career = (decoded ?? JSON.parse(raw)) as { season?: unknown; week?: unknown; clubId?: unknown; league?: { clubs?: unknown } };
    const clubs = Array.isArray(career.league?.clubs) ? career.league!.clubs as unknown[] : [];
    const ids = new Set(clubs.map((c) => (c as { id?: unknown } | null)?.id));
    return record.season === career.season && record.week === career.week
      && (record.homeId === career.clubId || record.awayId === career.clubId)
      && ids.has(record.homeId) && ids.has(record.awayId);
  } catch { return false; }
}

/**
 * Does anything belonging to `slot` hold League (non-Classic) data (#819)? Its keys are
 * the slot key, slot 1's legacy key, its meta and its live-match checkpoint. The slot key
 * and legacy key count when they hold a non-Classic payload; the meta when it does not
 * describe one of the Classic payloads (by checksum); the checkpoint when it is not a
 * Classic career's own fixture. Anything unreadable counts as League data. Read only.
 */
export function slotHasLeagueData(slot: number, known?: { raw: string; source: unknown }): boolean {
  const store = getStore();
  if (!store) return true;
  try {
    const storage = store.storage;
    const careers = [storage.getItem(slotKey(slot)), ...(slot === 1 ? [storage.getItem(LEGACY_SAVE_KEY)] : [])]
      .filter((raw): raw is string => raw !== null);
    const isClassic = (raw: string): boolean => raw === known?.raw ? isClassicSave(known.source) : isClassicSave(raw);
    if (careers.some((raw) => !isClassic(raw))) return true;
    const metaRaw = storage.getItem(saveMetaKey(slot));
    if (metaRaw !== null) {
      const meta = parseMeta(metaRaw);
      if (!meta || !careers.some((raw) => checksumOf(raw) === meta.checksum)) return true;
    }
    // The checkpoint lives where liveMatchRecord keeps it, which is the slot's storage outside tests.
    const matchStores = new Set([storage, inCareerNamespace(browserStorage())]);
    for (const where of matchStores) {
      const matchRaw = where?.getItem(liveMatchKey(slot)) ?? null;
      if (matchRaw === null) continue;
      const record = parseLiveMatch(matchRaw);
      if (!record || !careers.some((raw) => raw === known?.raw
        ? classicOwnsMatch(raw, record, known.source)
        : classicOwnsMatch(raw, record))) return true;
    }
    return false;
  } catch { return true; }
}

/**
 * A slot as the player sees it (#819): `captureSlot`, but a slot whose every key holds
 * nothing or only Classic data reads as empty. `raw` holds the original bytes so a
 * new League career can only replace the save the player saw, after archiving it. A
 * Classic career sharing its slot with League data stays occupied, so Start asks Start
 * over and Import passes it by, as main does for an occupied slot. Never throws.
 */
export function capturePlayerSlot(slot: number): { result: LoadResult; raw: string | null } {
  const { result, raw } = capturePlayerSource(slot);
  return { result, raw };
}

function capturePlayerSource(slot: number, original?: string | null): InspectedSource {
  const captured = captureSlotDetailed(slot, original);
  return captured.result.status === 'ok' && captured.raw !== null && isClassicSave(captured.source)
    && !slotHasLeagueData(slot, { raw: captured.raw, source: captured.source })
    ? { ...captured, result: { status: 'empty' } }
    : captured;
}

/** Continue's loader: a Classic career is never installed (#819), so its slot reads as empty. */
export function loadCareer(slot = activeSlot): LoadResult {
  const {result, raw} = captureSlot(slot);
  if (result.status !== 'ok' || raw === null) return result;
  const store = getStore();
  // Title inspection remains read-only. Promote a legacy slot only once the
  // player has opened it under its writer session, after classification and any
  // required source-preservation step succeeded.
  const original = JSON.parse(raw) as { version?: number };
  const classic = isClassicSave(original);
  if (store && !classic) {
    if (slot === 1 && canWriteSlot(1, careerNamespace())) store.migrateLegacy(legacy => legacy !== raw);
    const preserve = result.repairs.length > 0 || original.version !== SAVE_VERSION;
    setApproval(store, slot, { raw, preserve, classic });
  }
  return classic ? { status: 'empty' } : result;
}

/** The status shown when replacing a club and the bytes authorized by that choice
 * come from one read. The writer compares them again after asynchronous setup. */
export function captureSlot(slot: number): { result: LoadResult; raw: string | null } {
  const captured = captureSlotDetailed(slot);
  return { raw: captured.raw, result: captured.result };
}

function captureSlotDetailed(slot: number, original?: string | null): InspectedSource {
  const store = getStore();
  try {
    if (!store) throw new Error('Storage unavailable');
    const raw = original === undefined ? store.read(slot) : original;
    if (raw === null) return { raw, result: { status: 'empty' } };
    const decoded = decodeSave(raw);
    const result = classifySlot(store, slot, raw, decoded);
    // #1663: a save that is there but cannot be used. Empty and repaired-and-loaded are not failures.
    if (result.status === 'corrupt' || result.status === 'future')
      noteSaveFailure({ operation: 'save_load', code: result.status === 'future' ? 'unsupported' : 'corrupt' });
    return { raw, source: decoded.source, result };
  } catch {
    noteSaveFailure({ operation: 'save_load', code: 'unreadable' });
    return { raw: null, result: { status: 'corrupt', outcome: 'unrecoverable', message: 'Storage could not be read. Your career has been kept.' } };
  }
}

function recoveryCandidate(state: GameState, loading: boolean): GameState {
  if (state.competitions?.leagueCareer) return state;
  const paid = hasExecutableCupRewards(state) || state.competitionRewards.length > 0;
  if (paid && (!hasStructuralCalendar(state) || careerNamespace() !== DEV_TEST_PREFIX))
    throw Error('Executable competition rewards require an activated League cup or the isolated developer calendar.');
  const recovered = recoverUnfinishableCompetitions(state);
  if (paid) return reconcileMatchEffects(recovered);
  return loading ? reconcileMatchIncome(recovered) : recovered;
}

function classifySlot(store: LocalSaveStore, slot: number, raw: string, decoded: DecodedSave): LoadResult {
  const res = decoded.result;
  if (!res.ok) return { status: res.reason, outcome: res.outcome, message: res.message };
  if (!res.state.competitions?.leagueCareer && hasStructuralCalendar(res.state) && (careerNamespace() !== DEV_TEST_PREFIX || structuralPolicyProblem(res.state)))
    return { status: 'corrupt', outcome: 'unrecoverable', message: structuralPolicyProblem(res.state) ?? 'Competition prototypes require the isolated developer career.' };
  // An offered, qualified or entered competition can never finish on this calendar.
  // Close it here so a save that would freeze the week loads ready to advance.
  let state: GameState;
  try { state = recoveryCandidate(res.state,true); }
  catch (error) { return {status:'corrupt',outcome:'unrecoverable',message:error instanceof Error ? error.message : 'Invalid competition rewards.'}; }
  // A repaired state must not reach trusted memory until its exact source is
  // retained and verified by #522's preservation path. Persisting comes later.
  if (res.repairs.length) {
    // Title inspection does not install the state. Continue re-reads under the
    // slot lock and preserves this source before it reaches the game.
    if (canWriteSlot(slot, careerNamespace())) {
      try { store.keepCorrupt(raw, slot); }
      catch { return { status: 'corrupt', outcome: 'unrecoverable', message: 'Could not preserve the original. The repaired career was not loaded.' }; }
    }
  }
  return { status: 'ok', outcome: res.outcome, state, repairs: res.repairs };
}

/** Compatibility wrapper. Rejected careers stay in place and cannot be autosaved over. */
export function load(): GameState | null {
  const result = loadSlot();
  if (result.status === 'ok') {
    if (result.repairs.length) bus.emit('ui:notify', { text: result.repairs[0]!.notification, kind: 'info' });
    return result.state;
  }
  if (result.status !== 'empty') {
    console.warn('nrl-sim: corrupt save, ignoring');
    bus.emit('ui:notify', { text: result.message, kind: 'danger' });
    if (result.status === 'corrupt') {
      try {
        const store = getStore();
        const raw = store?.read(activeSlot);
        if (store && raw !== null && raw !== undefined) store.keepCorrupt(raw, activeSlot);
      } catch { /* source remains untouched, including when backup fails */ }
    }
  }
  return null;
}

/** Raw recovery bypasses parsing, migration and validation entirely. */
export function exportOriginalSave(slot: number): string | null {
  return getStore()?.read(slot) ?? null;
}

/** Earlier originals retained when an older save was upgraded. Never migrates. */
export function exportRecoverySaves(slot: number): string[] {
  const store = getStore();
  if (!store) return [];
  const originals = store.recovery(slot);
  if (slot === 1) {
    // Older builds kept one shared forensic copy. Also expose a different legacy
    // career shadowed by slot 1, without moving or rewriting either source.
    const legacy = store.storage.getItem(LEGACY_SAVE_KEY);
    const own = store.storage.getItem(slotKey(1));
    for (const raw of [store.storage.getItem(CORRUPT_SAVE_KEY), own !== null && own !== legacy ? legacy : null]) {
      if (raw !== null && !originals.includes(raw)) originals.push(raw);
    }
  }
  return originals;
}

export function downloadOriginalSave(slot: number, recoveryIndex?: number): void {
  try {
    const raw = recoveryIndex === undefined ? exportOriginalSave(slot) : exportRecoverySaves(slot)[recoveryIndex] ?? null;
    if (raw === null || typeof document === 'undefined') return;
    deliverFile(`career-slot-${slot}-${recoveryIndex === undefined ? 'original' : `recovery-${recoveryIndex + 1}`}.json`, raw, { onShareFailed: shareFailed });
  } catch {
    bus.emit('ui:notify', { text: 'Could not read the original save. It has been kept; try again when storage is available.', kind: 'danger' });
  }
}

/**
 * The slots exactly as main summarised them, for the commercial first-run record only
 * (#362): a loadable Classic career is listed, an unreadable one (a released v26 save,
 * say) is not, as on main. Read only.
 */
export function firstRunSlotSummaries(): SlotSummary[] {
  return summarise(undefined, false);
}

/** The slots whose visible save is a Classic career, for the title's notice. Read only. Never throws. */
export function classicSlots(): number[] {
  const store = getStore();
  if (!store) return [];
  const out: number[] = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    try {
      const raw = store.read(slot);
      if (raw !== null && isClassicSave(raw)) out.push(slot);
    } catch { /* unreadable is not Classic */ }
  }
  return out;
}

function careerKeysForSlot(slot: number): string[] {
  return slot === 1 ? [slotKey(slot), LEGACY_SAVE_KEY] : [slotKey(slot)];
}

function retiredPayloads(storage: StorageLike, slot: number): string[] {
  const raw = storage.getItem(retiredSaveKey(slot));
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed) && parsed.every((entry) => typeof entry === 'string')) return parsed;
  // Also read the earlier layout where the key contained one unwrapped save.
  if (isRecord(parsed)) return [raw];
  throw new Error('Unreadable retired saves');
}

function writeRetiredPayloads(storage: StorageLike, slot: number, payloads: string[]): void {
  const key = retiredSaveKey(slot);
  const bytes = payloads.length ? JSON.stringify(payloads) : null;
  if (bytes === null) storage.removeItem(key);
  else storage.setItem(key, bytes);
  if (storage.getItem(key) !== bytes) throw new Error('Retired save write did not land');
}

/** Copy before replacing anything. Leave the playable slot intact until the normal write succeeds. */
function retireClassicSlot(storage: StorageLike, slot: number): boolean {
  const sources = careerKeysForSlot(slot).map((key) => storage.getItem(key))
    .filter((raw): raw is string => raw !== null && isClassicSave(raw));
  if (!sources.length) return false;
  const archived = retiredPayloads(storage, slot);
  const additions = [...new Set(sources)].filter((raw) => !archived.includes(raw));
  if (additions.length) {
    storage.removeItem(retiredNoticeKey(slot));
    writeRetiredPayloads(storage, slot, [...archived, ...additions]);
  }
  return true;
}

export const CLASSIC_ARCHIVE_UNCONFIRMED = 'Could not confirm the Classic archive on this iPhone. The original save was kept. Try again to replace it.';

const classicArchivePermission = Symbol('confirmed native Classic archive');
interface ClassicArchivePermission {
  readonly [classicArchivePermission]: true;
  readonly store: LocalSaveStore;
  readonly slot: number;
  readonly current: () => boolean;
}

function nativeClassicProtectionRequired(): boolean {
  return careerNamespace() === null && nativeCheckpointRequired();
}

function archivePermissionMatches(permission: ClassicArchivePermission | undefined, store: LocalSaveStore, slot: number): boolean {
  return permission?.[classicArchivePermission] === true && permission.store === store && permission.slot === slot && permission.current();
}

/** Wait only on the archive key, never on the whole mirror. The authorization
 *  becomes invalid if either source, the archive, the caller or the boot changes. */
async function prepareNativeClassicArchive(store: LocalSaveStore, slot: number, owns: () => boolean): Promise<ClassicArchivePermission | null> {
  try {
    const { storage } = store;
    const sources = careerKeysForSlot(slot).map(key => ({ key, raw: storage.getItem(key) }));
    const current = () => nativeClassicProtectionRequired() && getStore() === store && owns()
      && sources.every(({ key, raw }) => storage.getItem(key) === raw);
    if (!current() || !retireClassicSlot(storage, slot)) return null;
    const archiveKey = retiredSaveKey(slot), archive = storage.getItem(archiveKey);
    if (archive === null) return null;
    const confirmation = confirmNativeClassicArchive(storage, archiveKey, archive, current);
    if (await confirmation.result !== 'confirmed' || !confirmation.current()) return null;
    return { [classicArchivePermission]: true, store, slot, current: confirmation.current };
  } catch {
    return null;
  }
}

/** For intentional slots replaced by a newly prepared League career only. */
export function prepareClassicReplacement(slot: number, expectedOriginal: string | null, owns: () => boolean):
Promise<ClassicArchivePermission | null> | undefined {
  if (!nativeClassicProtectionRequired() || expectedOriginal === null || !isClassicSave(expectedOriginal)) return;
  const store = getStore();
  return store ? prepareNativeClassicArchive(store, slot, () => owns() && store.read(slot) === expectedOriginal) : Promise.resolve(null);
}

/** Run on entering the title, after the native mirror has restored its saves. */
function retireClassicNoticeForSlot(storage: StorageLike, slot: number): boolean {
  try {
    if (!retireClassicSlot(storage, slot) || storage.getItem(retiredNoticeKey(slot)) !== null) return false;
    storage.setItem(retiredNoticeKey(slot), '1');
    return true;
  } catch (err) {
    console.warn('nrl-sim: Classic save could not be archived, original kept', err);
    return classicSlots().includes(slot);
  }
}

export function retireClassicSaves(): boolean {
  const storage = getStore()?.storage;
  if (!storage) return false;
  let notice = false;
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    const retired = retireClassicNoticeForSlot(storage, slot);
    notice = notice || retired;
  }
  return notice;
}

/** Title-only variant that never edits a slot without its immediate writer lock. */
export async function retireClassicSavesForPlayer(current: () => boolean = () => true): Promise<boolean> {
  let notice = false;
  const storage = getStore()?.storage;
  if (!storage) return false;
  // A legacy Classic can be hidden behind a numbered League career. Scan
  // every source, then re-read any candidates under their slot lock.
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    try {
      if (!careerKeysForSlot(slot).some(key => isClassicSave(storage.getItem(key)))) continue;
    } catch { continue; }
    const result = await withSlotWriter(slot, careerNamespace(), () =>
      current() && storage === getStore()?.storage && retireClassicNoticeForSlot(storage, slot));
    const retired = 'value' in result && result.value;
    notice = notice || retired;
  }
  return notice;
}

export interface RetiredClassicSave {
  slot: number;
  raw: string;
  clubName: string;
  season: number;
  week: number;
}

export function listRetiredClassicSaves(): RetiredClassicSave[] {
  const storage = getStore()?.storage;
  if (!storage) return [];
  const saves: RetiredClassicSave[] = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    for (const raw of retiredPayloads(storage, slot)) {
      const { clubName, season, week } = JSON.parse(raw) as Partial<GameState>;
      saves.push({ slot, raw, clubName: clubName ?? 'Classic career', season: season ?? 0, week: week ?? 0 });
    }
  }
  return saves;
}

export function downloadRetiredClassicSave(archive: RetiredClassicSave): void {
  const storage = getStore()?.storage;
  if (!storage || typeof document === 'undefined') return;
  try {
    if (!retiredPayloads(storage, archive.slot).includes(archive.raw)) return;
    const filename = exportFilename(archive).replace(/\.json$/, `-classic-slot-${archive.slot}.json`);
    deliverFile(filename, archive.raw, { onShareFailed: shareFailed });
  } catch {
    bus.emit('ui:notify', { text: 'Could not read the retired save.', kind: 'danger' });
  }
}

/** Remove the selected archive and any identical source still in its original slot. */
export function deleteRetiredClassicSave({ slot, raw }: RetiredClassicSave): boolean {
  if (!canWriteSlot(slot, careerNamespace())) return false;
  const store = getStore();
  if (!store) return false;
  const { storage } = store;
  try {
    const payloads = retiredPayloads(storage, slot);
    if (!payloads.includes(raw)) return true;
    const sources = careerKeysForSlot(slot).filter((key) => storage.getItem(key) === raw);
    if (sources.length) {
      store.flush();
      const meta = parseMeta(storage.getItem(saveMetaKey(slot)));
      if (meta?.checksum === checksumOf(raw)) storage.removeItem(saveMetaKey(slot));
      const match = parseLiveMatch(storage.getItem(liveMatchKey(slot)));
      if (match && classicOwnsMatch(raw, match)) storage.removeItem(liveMatchKey(slot));
    }
    for (const key of sources) {
      storage.removeItem(key);
      if (storage.getItem(key) !== null) return false;
    }
    storage.removeItem(retiredNoticeKey(slot));
    if (storage.getItem(retiredNoticeKey(slot)) !== null) return false;
    writeRetiredPayloads(storage, slot, payloads.filter((payload) => payload !== raw));
    return true;
  } catch {
    return false;
  }
}

/** Delete a slot (leaves CORRUPT_KEY intact) and the live-match record beside it. */
export function deleteSlot(slot: number, classicArchive?: ClassicArchivePermission, current?: () => boolean): void {
  if (!canWriteSlot(slot, careerNamespace())) throw new Error(`Slot ${slot} is open in another tab. Close the other tab, then retry.`);
  const store = getStore();
  if (store) {
    if (retireClassicSlot(store.storage, slot) && nativeClassicProtectionRequired()
      && !archivePermissionMatches(classicArchive, store, slot)) throw new Error(CLASSIC_ARCHIVE_UNCONFIRMED);
    // Profile retries and Classic retirement can touch storage after confirmation.
    if (current && !current()) throw new Error('The slot changed. Review it and try deleting again.');
    store.remove(slot);
    setApproval(store, slot, null);
    forgetCoachMilestones(store, slot);
    // The record lives in localStorage next to the slot. Drop it there, and on the
    // injected store too when a test is not using the real localStorage.
    store.removeLiveMatch(slot);
  }
  clearLiveMatch(slot);
}

/** Exact storage state authorized by the player's delete confirmation. */
export interface DeleteSlotTarget {
  readonly slot: number;
  /** True only while the captured career, namespace, metadata and parked record are unchanged. */
  readonly current: () => boolean;
}

/** Capture the bytes currently represented by a rendered slot card, without parsing or repairing them. */
export function captureDeleteSlotTarget(slot: number): DeleteSlotTarget | null {
  return captureDeleteSnapshot(slot)?.target ?? null;
}

function captureDeleteSnapshot(slot: number) {
  const store = getStore();
  if (!store) return null;
  const namespace = careerNamespace();
  const keys = [...careerKeysForSlot(slot), saveMetaKey(slot), liveMatchKey(slot)];
  try {
    // Settle any pending save metadata so its own flush cannot invalidate this target.
    if (canWriteSlot(slot, namespace)) store.flush();
    const values = new Map(keys.map(key => [key, store.storage.getItem(key)] as const));
    const original = values.get(slotKey(slot)) ?? values.get(LEGACY_SAVE_KEY) ?? null;
    const current = (): boolean => {
      if (getStore() !== store || careerNamespace() !== namespace) return false;
      try { return keys.every(key => store.storage.getItem(key) === values.get(key)); }
      catch { return false; }
    };
    // The title itself can promote the classified legacy bytes. Update only
    // those two expected keys, never adopt other pending changes on the slot.
    const promoted = () => {
      values.set(slotKey(1), original);
      values.set(LEGACY_SAVE_KEY, null);
    };
    return { target: { slot, current }, original, promoted };
  } catch {
    return null;
  }
}

/** General slot deletion preserves Classic archives, unlike intentional Delete in the archive list. */
export function deleteSlotForPlayer(slot: number, target = captureDeleteSlotTarget(slot), owns: () => boolean = () => true): void | Promise<void> {
  const current = () => target?.slot === slot && owns() && target.current();
  if (!current())
    throw new Error('The slot changed. Review it and try deleting again.');
  const store = getStore();
  const hasClassic = store && nativeClassicProtectionRequired() && careerKeysForSlot(slot).some(key => {
    const raw = store.storage.getItem(key);
    return raw !== null && isClassicSave(raw);
  });
  if (!hasClassic || !store) return deleteSlot(slot, undefined, current);
  return prepareNativeClassicArchive(store, slot, current).then(archive => {
    if (!archive) throw new Error(CLASSIC_ARCHIVE_UNCONFIRMED);
    if (!archive.current() || !current()) throw new Error('The slot changed. Review it and try deleting again.');
    deleteSlot(slot, archive, current);
  });
}

/** Remove the active slot's save. */
export function clearSave(): void {
  deleteSlot(activeSlot);
}

/** Presence check for the active slot (or `slot`). A corrupt save still reads as
 *  present here; load() is where corruption is handled. */
export function hasSave(slot: number = activeSlot): boolean {
  const store = getStore();
  if (!store) return false;
  try {
    if (canWriteSlot(1, careerNamespace()) && loadSlot(1).status === 'ok') store.migrateLegacy(isClassicSave);
    return store.read(slot) !== null;
  } catch { return true; } // unreadable is occupied, never a fresh developer career
}

// ── Export / import ──────────────────────────────────────────────────────────

/**
 * The snapshot Export may write while a week is held: the state save() last
 * landed, when it is this week. Null when nothing has landed, or the last
 * landing was another week (the week-start write failed, so the object still
 * in memory is not this kick-off).
 */
function heldWeekSnapshot(): GameState | null {
  if (!weekHeld() || !lastSaved) return null;
  const now = getState();
  if (lastSaved.season !== now.season || lastSaved.week !== now.week || currentRound(lastSaved) !== currentRound(now)) return null;
  if (hasStructuralCalendar(now)) {
    if (!hasStructuralCalendar(lastSaved)) return null;
    // The player's game can be complete while the grouped rival hold is pending.
    // Compare slot identity independently of played status, never half-ticked state.
    const identities = (s: GameState): Fixture[] => s.competitions!.instances.filter(i => i.season === s.season)
      .flatMap(instance => instance.fixtures.filter(f => f.slot === s.week && (f.homeId === s.clubId || f.awayId === s.clubId))
        .map(fixture => fixtureBridge({ instance, fixture })));
    const before = identities(lastSaved);
    const current = identities(now);
    if (before.length !== current.length || before.some((f, index) => !sameFixtureIdentity(f, current[index]!))) return null;
  }
  return lastSaved;
}

/**
 * Serialise a state to the export file format (plain state JSON).
 * A held week is half-ticked in memory (training, wages and the match seed
 * already applied) and must not be the file: the file is the week-start save,
 * plus the live-match record so an import resumes that match instead of
 * replaying the week on top of itself. With no snapshot for this week the
 * caller (downloadSave) refuses; this falls back to `state` only then.
 */
export function exportSave(state: GameState): string {
  return saveExport(state).text;
}

interface SaveExport { text: string; state: GameState; notice?: string }

function saveExport(state: GameState): SaveExport {
  const checkpoint = currentPendingSave() ?? failedIntervalCheckpoint() ?? activePaidCupCheckpoint();
  if (checkpoint) return recoveryExport(checkpoint);
  if (awaitingCampReplay(state)) return recoveryExport({source:state,slot:getActiveSlot(),namespace:careerNamespace()});
  const snap = heldWeekSnapshot();
  const live = snap ? readLiveMatch() : null;
  const payload = live ? { ...snap, [LIVE_MATCH_EXPORT_FIELD]: live } : (snap ?? state);
  return {text: JSON.stringify(payload, null, 2), state: snap ?? state, ...(snap ? {notice: EXPORT_HELD_TEXT} : {})};
}

/** Export only a checkpoint belonging to this interval and its saved match.
 * The actual replay rechecks its computed seed and engine compatibility. */
function recoveryExport(checkpoint: IntervalCheckpoint): SaveExport {
  if (!sameDestination(checkpoint)) throw new Error('The recovery slot changed.');
  const store = getStore();
  const original = store?.read(checkpoint.slot);
  if (!store || original == null) throw new Error('The saved interval is unavailable.');
  const saved: GameState = JSON.parse(original);
  if (JSON.stringify(saved) !== JSON.stringify(checkpoint.source)) throw new Error('The saved interval changed.');
  const rawMatch = store.storage.getItem(liveMatchKey(checkpoint.slot));
  if (rawMatch === null) return {text: original, state: saved, notice: 'Exported the saved checkpoint from the start of the week.'};
  const live: unknown = JSON.parse(rawMatch);
  // The kickoff hook may have drawn a due round from the checkpoint's previous
  // scores. Recreate its fixture identities without changing the exported bytes.
  const kickoff = checkpoint.namespace === DEV_TEST_PREFIX && !saved.competitions?.leagueCareer && hasExecutableCupRewards(saved)
    ? prepareOpenCup(prepareDivisionFinals(saved)) : saved;
  if (!isLiveMatchRecord(live) || live.season !== saved.season || live.week !== saved.week ||
    !currentCalendarFixtures(kickoff).some(({instance, fixture}) =>
      live.competitionId === instance.id && live.fixtureId === fixture.id && live.slot === fixture.slot &&
      live.round === fixture.round && live.homeId === fixture.homeId && live.awayId === fixture.awayId &&
      (fixture.homeId === saved.clubId || fixture.awayId === saved.clubId)))
    throw new Error('The saved match does not belong to this checkpoint.');
  return {text: JSON.stringify({...saved, [LIVE_MATCH_EXPORT_FIELD]: live}, null, 2), state: saved,
    notice: 'Exported the saved checkpoint from the start of the week with its parked match.'};
}

export type ImportResult = MigrateResult | { ok: false; message: string };

/** Validate + migrate imported text. Never throws, never touches storage. */
export function importSave(text: string): MigrateResult {
  return parseSave(text);
}

// ── Names file (#398) ───────────────────────────────────────────────────────
// Every player's and club's name in a career, as a small JSON file the player
// keeps and applies to another save of the same career (ids match). Local only:
// the game never ships one. It is not a save: nothing else in the state is in it.

/** The names file: player id → name, club id → name and kit colours. */
export interface NamesFile {
  players: Record<string, string>;
  clubs: Record<string, { name: string; colors: [string, string] }>;
}

/** Every name in the career as a names file. Pure. */
export function namesFile(state: GameState): NamesFile {
  const players: Record<string, string> = {};
  for (const p of allPlayers(state)) players[p.id] = p.name;
  const clubs: NamesFile['clubs'] = {};
  for (const c of state.league.clubs) {
    clubs[c.id] = { name: c.id === state.clubId ? state.clubName : c.name, colors: [c.colors[0], c.colors[1]] };
  }
  return { players, clubs };
}

/** Serialise the career's names to the names file's text. */
export function exportNames(state: GameState): string {
  return JSON.stringify(namesFile(state), null, 2);
}

export type NamesImportResult =
  | { ok: true; patch: Partial<GameState> | null; players: number; clubs: number }
  | { ok: false; message: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Read a names file against `state`: the patch that applies it, and how many
 * players and clubs it renames. All or nothing: a file that isn't a names file,
 * a name that breaks the rename rule or colours that don't read apart refuse the
 * whole file. Ids from another career are skipped unread; a file with none of this
 * career's ids is refused. A name already in the save passes as it is (a club
 * named before the rule, up to 32 characters). Your own club's colours stay.
 * Pure: never throws, never touches state or storage.
 */
export function importNames(state: GameState, text: string): NamesImportResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, message: 'this is not a names file.' }; }
  if (!isRecord(raw) || !isRecord(raw.players) || !isRecord(raw.clubs)) return { ok: false, message: 'this is not a names file.' };

  const current = new Map(allPlayers(state).map((p) => [p.id, p.name]));
  const players = new Map<string, string>();
  for (const [id, value] of Object.entries(raw.players)) {
    if (typeof value !== 'string') return { ok: false, message: `player ${id} has no name.` };
    if (!current.has(id) || value === current.get(id)) continue;
    const check = cleanName(value);
    if (!check.ok) return { ok: false, message: `"${value.slice(0, 32)}": ${check.why.toLowerCase()}.` };
    players.set(id, check.name);
  }

  const known = new Map(state.league.clubs.map((c) => [c.id, c]));
  const clubs = new Map<string, ClubEdit>();
  let matched = Object.keys(raw.players).filter((id) => current.has(id)).length;
  for (const [id, value] of Object.entries(raw.clubs)) {
    if (!isRecord(value) || typeof value.name !== 'string') return { ok: false, message: `club ${id} has no name.` };
    const club = known.get(id);
    if (!club) continue; // another career's club: skipped, whatever it holds
    if (value.colors !== undefined && !validClubColors(value.colors)) return { ok: false, message: `${value.name.slice(0, 32)}'s colours don't read apart.` };
    matched++;
    const own = id === state.clubId;
    const name = value.name === (own ? state.clubName : club.name) ? null : cleanName(value.name);
    if (name && !name.ok) return { ok: false, message: `"${value.name.slice(0, 32)}": ${name.why.toLowerCase()}.` };
    const colors = !own && value.colors !== undefined ? value.colors as [string, string] : null;
    const recolour = colors !== null && (colors[0] !== club.colors[0] || colors[1] !== club.colors[1]);
    if (!name && !recolour) continue;
    clubs.set(id, { name: name ? name.name : club.name, ...(colors ? { colors } : {}) });
  }
  if (matched === 0) return { ok: false, message: 'none of these names belong to this career.' };

  const playerPatch = renamePlayersPatch(state, players);
  const clubPatch = renameClubsPatch(playerPatch ? { ...state, ...playerPatch } : state, clubs);
  const patch = playerPatch || clubPatch ? { ...playerPatch, ...clubPatch } : null;
  return { ok: true, patch, players: players.size, clubs: clubs.size };
}

/** The names file's suggested filename. */
export function exportNamesFilename(state: GameState): string {
  return exportFilename(state).replace(/\.json$/, '-names.json');
}

/**
 * Suggested filename for an exported save, led by the brand's slug (#363). Import
 * reads the file's content, never its name, so a file from before a rename still loads.
 */
export function exportFilename(state: Pick<GameState, 'clubName' | 'season' | 'week'>): string {
  const club = String(state.clubName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${BRAND.exportSlug}-${club || 'save'}-s${state.season}w${state.week}.json`;
}

/** What Export says when the week is held and no week-start save landed. */
export const EXPORT_HELD_FAILED_TEXT = "Couldn't export: this week is mid-match and its save didn't land.";

/** What Export says when the file is the kick-off save plus the parked match. */
export const EXPORT_HELD_TEXT = 'Exported the save from the start of this week, with the match to resume. A change made since kick-off is kept if you finish the match.';

/** What an export says when the iOS share sheet would not open (storage/native.ts). */
export const SHARE_FAILED_TEXT = "Couldn't open the share sheet to export. Your save is unchanged; try again.";
const shareFailed = (): void => bus.emit('ui:notify', { text: SHARE_FAILED_TEXT, kind: 'danger' });

/** Browser: download the state as a JSON file (the iOS app: the share sheet). No-op outside a browser. */
export function downloadSave(state: GameState): void {
  if (weekHeld() && !activePaidCupCheckpoint() && !heldWeekSnapshot()) {
    bus.emit('ui:notify', { text: EXPORT_HELD_FAILED_TEXT, kind: 'danger' });
    return;
  }
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  let file: SaveExport;
  try { file = saveExport(state); }
  catch (error) {
    if (!failedIntervalProblem() && !pendingLeagueSaveProblem() && !activePaidCupCheckpoint()) throw error;
    bus.emit('ui:notify', {text: 'Could not verify the saved week and its match for export. The recovery data has been kept.', kind: 'danger'});
    return;
  }
  const notice = file.notice;
  deliverFile(exportFilename(file.state), file.text, {
    onShareFailed: shareFailed,
    ...(notice ? { onDelivered: () => bus.emit('ui:notify', { text: notice, kind: 'info' }) } : {}),
  });
}

/** Browser: open a file picker and resolve with the chosen file's text (null if
 *  cancelled or unreadable). */
export function pickSaveFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) { resolve(null); return; }
      file.text().then(resolve, () => resolve(null));
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** Browser: download the career's names file (#398). No-op outside a browser. */
export function downloadNames(state: GameState): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  deliverFile(exportNamesFilename(state), exportNames(state), {
    onShareFailed: shareFailed,
    onDelivered: () => bus.emit('ui:notify', { text: 'Names exported.', kind: 'success' }),
  });
}

/**
 * Apply a names file's text to the game being played and save it. Notifies
 * either way (the news keeps it), and returns what it said so an open dialog
 * can say it too; a refused file changes nothing.
 */
export function applyNamesFile(text: string): { ok: boolean; text: string } {
  if (awaitingCampReplay(getState())) return {ok:false,text:'Resume the saved match before changing names.'};
  const res = importNames(getState(), text);
  const say = (ok: boolean, msg: string, kind: 'success' | 'info' | 'danger'): { ok: boolean; text: string } => {
    bus.emit('ui:notify', { text: msg, kind });
    return { ok, text: msg };
  };
  if (!res.ok) return say(false, `Names not imported: ${res.message}`, 'danger');
  if (!res.patch) return say(true, 'Every name already matches this file.', 'info');
  if (res.patch.clubName !== undefined && !keepGrandfathered(getState(), res.patch.clubName)) return say(false, RENAME_UNSAVED_TEXT, 'danger');
  setState(res.patch);
  save(getState());
  const n = (v: number, one: string): string => `${v} ${one}${v === 1 ? '' : 's'}`;
  return say(true, `Names imported: ${n(res.players, 'player')}, ${n(res.clubs, 'club')}.`, 'success');
}

/**
 * Validate imported text, write it to `slot`, and replace that slot's live-match
 * record with the one in the file (or clear a stale one). No toast. An empty
 * message means the write itself failed and already notified.
 */
type PreparedSaveImport = {
  confirm: () => Promise<ClassicArchivePermission | null> | undefined;
  install: (classicArchive?: ClassicArchivePermission) => ImportResult;
};

function prepareSaveImport(text: string, slot: number, leaseValid: () => boolean = () => true): ImportResult | PreparedSaveImport {
  // Record shape is validated here; absent/malformed engine identities remain
  // eligible for matchday's week-start restart after the career is installed.
  const peeled = peelLiveMatchExport(text);
  if (peeled.bad) return { ok: false, message: 'the match in this file could not be read.' };
  const res = importSave(peeled.text);
  if (!res.ok) return res;
  if (isClassicSave(peeled.text)) return { ok: false, message: CLASSIC_RETIRED_TEXT };
  if (inconsistentChallengeReplay(res.state,peeled.live)) return {ok:false,message:CHALLENGE_REPLAY_PROBLEM};
  if (!res.state.competitions?.leagueCareer && hasStructuralCalendar(res.state) && careerNamespace() !== DEV_TEST_PREFIX) return { ok: false, message: 'Competition prototypes can only be imported into the isolated developer career.' };
  if (hasStructuralCalendar(res.state)) {
    const policy = structuralPolicyProblem(res.state);
    if (policy) return { ok: false, message: policy };
  }
  let recovered: GameState;
  try { recovered = recoveryCandidate(res.state,false); }
  catch (error) { return {ok:false,message:error instanceof Error ? error.message : 'Invalid competition rewards.'}; }
  const installed = recovered === res.state ? res : { ...res, state: recovered };
  const store = getStore(), installation = stateInstallation(), namespace = careerNamespace(), sourceSlot = activeSlot;
  const source = installation ? getState() : undefined;
  const current = () => leaseValid() && getStore() === store && stateInstallation() === installation && careerNamespace() === namespace
    && activeSlot === sourceSlot && (!source || getState() === source);
  const {result: destinationStatus, raw: expectedOriginal} = captureSlot(slot);
  if (destinationStatus.status !== 'empty' && destinationStatus.status !== 'ok') return { ok: false, message: 'Destination needs recovery before replacement.' };
  if (!current()) return { ok: false, message: 'The career changed during import.' };
  const stillOwns = () => current() && (store?.read(slot) ?? null) === expectedOriginal;
  return {
    confirm: () => prepareClassicReplacement(slot, expectedOriginal, stillOwns),
    install: classicArchive => {
      try { if (!stillOwns()) return { ok: false, message: 'The career changed during import.' }; }
      catch { return { ok: false, message: 'Destination needs recovery before replacement.' }; }
      // Repaired/historical imports retain both the exact incoming file (including
      // its match envelope) and the occupied destination before any installation.
      if (res.repairs.length || JSON.parse(peeled.text).version !== SAVE_VERSION) {
        try {
          const store = getStore();
          if (!store || savesLocked) throw new Error('Storage unavailable');
          const destination = store.read(slot);
          if (destination !== null && !parseSave(destination).ok) return { ok: false, message: 'Destination needs recovery before replacement.' };
          store.keepCorrupt(text, slot);
          if (destination !== null) store.keepCorrupt(destination, slot);
        } catch { return { ok: false, message: 'Could not preserve originals. Import was not installed.' }; }
      }
      const verify = !!installed.state.competitions?.leagueCareer || hasExecutableCupRewards(installed.state) || installed.state.competitionRewards.length > 0;
      if (verify) {
        const options = {verifyPayload: true, current, replace: true, classicArchive, parkedMatch: peeled.live ? JSON.stringify(peeled.live) : null};
        if (!persistSlot(store,slot,installed.state,expectedOriginal,options))
          return {ok: false, message: 'Could not save the career and its match. Check storage and retry the import.'};
        recordCareerReplacement(slot, namespace, installation);
        forgetCoachMilestones(store, slot);
        return installed;
      }
      if (!writeSlot(slot, installed.state, expectedOriginal, false, classicArchive)) return { ok: false, message: '' };
      if (peeled.live) {
        if (!writeLiveMatch(peeled.live, slot)) clearLiveMatch(slot);
      } else {
        clearLiveMatch(slot);
      }
      recordCareerReplacement(slot, namespace, installation);
      return installed;
    },
  };
}

/** Synchronous import for non-app callers. Native Classic replacement fails closed here. */
export function installImportedSave(text: string, slot: number): ImportResult {
  const prepared = prepareSaveImport(text, slot);
  return 'install' in prepared ? prepared.install() : prepared;
}

/** Same validation and installation, with a native archive barrier only when needed. */
export function installImportedSaveForPlayer(text: string, slot: number, leaseValid: () => boolean = () => true): ImportResult | Promise<ImportResult> {
  const prepared = prepareSaveImport(text, slot, leaseValid);
  if (!('install' in prepared)) return prepared;
  const pending = prepared.confirm();
  return pending ? pending.then(archive => archive ? prepared.install(archive) : { ok: false, message: CLASSIC_ARCHIVE_UNCONFIRMED }) : prepared.install();
}

/**
 * Validate imported text and write it to `slot`. Notifies the player either way.
 * Returns the imported state on success, else null (storage left unchanged when
 * the file itself is refused).
 */
export function importIntoSlot(text: string, slot: number): GameState | null {
  return reportImportedSave(installImportedSave(text, slot), slot);
}

export function importIntoSlotForPlayer(text: string, slot: number): GameState | null | Promise<GameState | null> {
  const finish = (result: ImportResult) => {
    // The Settings sheet covers the ordinary notification lane. Keep the
    // directions for reopening a weekly file in the sheet that chose it.
    return reportImportedSave(result, slot);
  };
  const res = installImportedSaveForPlayer(text, slot);
  return res instanceof Promise ? res.then(finish) : finish(res);
}

function reportImportedSave(res: ImportResult, slot: number): GameState | null {
  if (!res.ok) {
    if (res.message) bus.emit('ui:notify', { text: res.message === CLASSIC_RETIRED_TEXT ? CLASSIC_RETIRED_TEXT : `Import failed: ${res.message}`, kind: 'danger' });
    return null;
  }
  bus.emit('ui:notify', { text: res.repairs.length ? res.repairs[0]!.notification : `Save imported into slot ${slot}`, kind: 'success' });
  return res.state;
}

// ── Autosave ────────────────────────────────────────────────────────────────

/** The page events enableAutosave listens on; tests pass stand-ins (Node has neither). */
type PageTransition = { isTrusted?: boolean; persisted?: boolean };
interface PageEvents {
  doc?: { visibilityState?: string; addEventListener(type: string, fn: () => void): void; removeEventListener(type: string, fn: () => void): void };
  win?: {
    addEventListener(type: string, fn: (event?: PageTransition) => void): void;
    removeEventListener(type: string, fn: (event?: PageTransition) => void): void;
    location?: { reload(): void };
  };
}

const WEEK_START_HOOK = 'autosave-week-start';

/**
 * Subscribe to 'week:advanced' and persist the settled post-tick state (the §5
 * pipeline emits this at step 8, after the step-7 autosave hook, so the state is
 * fully settled). Also persist when the page is hidden or unloaded (QA finding 21):
 * a change made between weeks (a hire, a build, a signing, the kit) was kept only
 * until the next week's save, so a phone that dropped the tab lost it. Never while
 * a week is held, nor after an import has replaced the active slot (save() writes
 * nothing then; a held week's next load replays it from its start), so a change
 * not yet saved is also saved as each week starts. Returns the unsubscribe
 * closure for teardown/tests.
 */
export function enableAutosave(page: PageEvents = {
  ...(typeof document !== 'undefined' ? { doc: document } : {}),
  ...(typeof window !== 'undefined' ? { win: window } : {}),
}): () => void {
  // A protected settlement may already have saved the week. Phones can also send
  // both hidden and pagehide. Check ownership before skipping identical bytes.
  const saveIfDifferent = (): void => saveActiveSlot(getState(), true);
  const offWeek = bus.on('week:advanced', saveIfDifferent);
  // A held week (the live match, the rival round) is never written, so a change made since the
  // last save is saved as the next week starts, before its first hook: a tab that dies mid-match
  // comes back at the week's start with the change, and the live-match record still matches it.
  registerTickHook(WEEK_START_HOOK, TICK_ORDER.weekStart, () => { if (getState() !== lastSaved) save(getState()); }, { trials: true });
  let releasedForPagehide = false;
  // Browsers differ in the order of window listeners at pagehide. Checkpoint
  // the match and career in one callback while this page still owns the slot.
  const checkpoint = (): void => {
    if (releasedForPagehide) return;
    try { bus.emit('match:save-progress', undefined); }
    catch (error) { console.warn('nrl-sim: could not save match progress', error); }
    saveIfDifferent();
  };
  const onVisibility = (): void => { if (page.doc?.visibilityState === 'hidden') checkpoint(); };
  const onPagehide = (event?: PageTransition): void => {
    try { checkpoint(); }
    finally {
      flushSaveMeta();
      if (event?.isTrusted) {
        releaseAllSlotWriterLeases();
        releasedForPagehide = true;
      }
    }
  };
  const onPageshow = (event?: PageTransition): void => {
    if (event?.persisted && releasedForPagehide) page.win?.location?.reload();
  };
  page.doc?.addEventListener('visibilitychange', onVisibility);
  page.win?.addEventListener('pagehide', onPagehide);
  page.win?.addEventListener('pageshow', onPageshow);
  return () => {
    offWeek();
    unregisterTickHook(WEEK_START_HOOK);
    page.doc?.removeEventListener('visibilitychange', onVisibility);
    page.win?.removeEventListener('pagehide', onPagehide);
    page.win?.removeEventListener('pageshow', onPageshow);
  };
}
