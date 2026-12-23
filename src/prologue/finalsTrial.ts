// The launch demo's two club weeks (#1321). The Reapers are an ordinary League
// save under FINALS_PREFIX, so the grounds, team sheet, match, report and weekly
// settlement are the game's own, and every career slot is out of reach.
//
// Where the coach is up to is always read off that save's accepted fixtures.
// Nothing here keeps a second copy of a result, so nothing can apply one twice.
import { clearLiveMatch } from '../systems/liveMatchRecord';
import { importSave, loadCareer, writeSlot } from '../core/save';
import type { GameState } from '../core/state';
import { browserStorage, careerNamespace, prefixedStorage, type StorageLike } from '../core/storage/local';
import {
  coachMilestonesKey, CORRUPT_SAVE_KEY, DEVICE_ID_KEY, FINALS_PREFIX, FINALS_RUN_KEY, LEGACY_SAVE_KEY,
  liveMatchKey, recoveryKey, saveMetaKey, slotKey,
} from '../core/storageKeys';
import type { GrandFinalResult, Prologue } from './session';

/** The finals club keeps to the first slot of its own namespace. */
export const FINALS_SLOT = 1;
export const TRIAL_SEASON = 3;
export const SEMI_WEEK = 24;
export const FINAL_WEEK = 25;
/** The trial's one club event: the rival coach's go at the captain on breakfast radio. */
export const FINALS_EVENT = 'pressSpray';

/** Every key the finals club can write. Clearing them forgets the attempt and nothing else. */
export const FINALS_KEYS: readonly string[] = [FINALS_RUN_KEY,
  ...[slotKey(FINALS_SLOT), saveMetaKey(FINALS_SLOT), liveMatchKey(FINALS_SLOT), recoveryKey(FINALS_SLOT),
    coachMilestonesKey(FINALS_SLOT), LEGACY_SAVE_KEY, CORRUPT_SAVE_KEY, DEVICE_ID_KEY].map(key => FINALS_PREFIX + key)];

export const inFinalsTrial = (): boolean => careerNamespace() === FINALS_PREFIX;

export type FinalsStage =
  | { at: 'semi' | 'final' }
  /** The semi was lost, or the grand final has been played. The attempt is over either way. */
  | { at: 'over'; result: GrandFinalResult };

/** Null when the save is not a finals club at all. */
export function finalsStage(state: Pick<GameState, 'clubId' | 'competitions' | 'league'>): FinalsStage | null {
  const league = state.competitions?.instances.find(i => i.season === TRIAL_SEASON
    && i.definition.format.kind === 'league' && i.entrantIds.includes(state.clubId));
  const own = (week: number) => league?.fixtures.find(f => f.slot === week && [f.homeId, f.awayId].includes(state.clubId));
  const semi = own(SEMI_WEEK);
  if (!semi) return null;
  if (semi.status !== 'completed') return { at: 'semi' };
  const lost = semi.result!.winnerId !== state.clubId;
  const last = lost ? semi : own(FINAL_WEEK);
  if (last?.status !== 'completed') return { at: 'final' };
  const { homeScore, awayScore, winnerId } = last.result!, home = last.homeId === state.clubId;
  const rival = home ? last.awayId : last.homeId;
  return { at: 'over', result: {
    scored: home ? homeScore : awayScore, conceded: home ? awayScore : homeScore, won: winnerId === state.clubId,
    opponent: state.league.clubs.find(c => c.id === rival)?.name ?? 'the opposition', ...(lost ? { semi: true as const } : {}),
  } };
}

/** The attempt that has finished, in the finals club only. The dock stops at it. */
export function trialOver(state: GameState): GrandFinalResult | null {
  if (!inFinalsTrial()) return null;
  const stage = finalsStage(state);
  return stage?.at === 'over' ? stage.result : null;
}

/** Read an attempt from the title. `fresh`: its club is not built yet. `newer`: a later version of
 * the game saved it, so it is sound and must be left alone. `unreadable`: it is damaged. */
export function readFinals(run: Prologue): FinalsStage | { at: 'fresh' | 'unreadable' } | { at: 'newer'; message: string } {
  try {
    const storage = browserStorage();
    if (storage?.getItem(FINALS_RUN_KEY) !== run.id) return { at: 'fresh' };
    const raw = prefixedStorage(storage, FINALS_PREFIX).getItem(slotKey(FINALS_SLOT));
    if (raw === null) return { at: 'fresh' };
    const saved = importSave(raw);
    if (!saved.ok) return saved.reason === 'future' ? { at: 'newer', message: saved.message } : { at: 'unreadable' };
    return finalsStage(saved.state) ?? { at: 'unreadable' };
  } catch { return { at: 'unreadable' }; }
}

/** Forget the finals club. The caller holds its writer lease. */
export function clearFinals(storage: StorageLike): void {
  for (const key of FINALS_KEYS) storage.removeItem(key);
}

/** Open this attempt's club, building it first when the save belongs to another attempt or none.
 * Call it in the finals namespace with its writer lease held. The run key goes in last: a page
 * closed part-way through builds the same club again, and nothing has been played on it yet. */
export async function openFinalsCareer(run: Prologue): Promise<{ ok: true; state: GameState } | { ok: false; message: string }> {
  const failed = { ok: false, message: 'Couldn’t open the Reapers. Check your storage and try again.' } as const;
  if (!inFinalsTrial() || run.version !== 2 || run.result) return failed;
  try {
    const storage = browserStorage();
    if (!storage) return failed;
    if (readFinals(run).at === 'fresh') {
      const { buildFinalsCareer } = await import('./finalsCareer');
      const state = await buildFinalsCareer(run.coachName, Number.parseInt(run.id.slice(0, 8), 16));
      if (!inFinalsTrial()) return failed;
      clearFinals(storage);
      clearLiveMatch(FINALS_SLOT);
      if (!writeSlot(FINALS_SLOT, state, null)) return failed;
      storage.setItem(FINALS_RUN_KEY, run.id);
      if (storage.getItem(FINALS_RUN_KEY) !== run.id) return failed;
    }
    const loaded = loadCareer(FINALS_SLOT);
    if (loaded.status === 'ok') return { ok: true, state: loaded.state };
    if (loaded.status === 'future') return { ok: false, message: loaded.message };
  } catch { /* The message below covers a full or blocked store and a chunk that did not load. */ }
  return failed;
}
