// src/systems/liveMatchRecord.ts — the record of a live match in progress. The game never saves a
// held week (it saves as a week starts, at its end and when the page hides), so a phone that kills
// the app mid-match reloads the week's start; advancing again rebuilds the same match (the seed
// comes from the saved rng). This record, the fixture, the seed, the plan changes made and the
// tick, lets that match carry on where it was instead of starting over (no reloading for a better
// result). It is written on each plan change, when the page hides, every LIVE_MATCH_SAVE_SECONDS of
// match time, and on Save & exit, so a compatible kill that never fires pagehide loses at most that
// much. Kept next to the save slot and cleared at full time.
import { stateInstallation, type Fixture, type GameState } from '../core/state';
import { careerReplacedInSlot, getActiveSlot } from '../core/save';
import { browserStorage, careerNamespace, inCareerNamespace, type StorageLike } from '../core/storage/local';
import { canWriteSlot } from '../core/storage/writerSession';
import { liveMatchKey } from '../core/storageKeys';
import { TICK_S } from '../match/core/engine';
import { callsText, parseCalls } from '../match/hoops/calls';
import { isDefence, isOffence, type CallInput, type PlanInput } from '../match/club/plans';
import { isMatchEngineIdentity, matchEngineIdentity } from './matchEngineIdentity';

/**
 * How often a match that is being watched writes this record. Two seconds of
 * match time (the sim ticks at 1/TICK_S Hz): a compatible recovery loses at most that,
 * and a reload cannot rewind further. One small localStorage write per interval.
 */
export const LIVE_MATCH_SAVE_SECONDS = 2;
export const LIVE_MATCH_SAVE_TICKS = Math.round(LIVE_MATCH_SAVE_SECONDS / TICK_S);

/** True when `tick` is at least one save interval past the last write. */
export function liveMatchSaveDue(tick: number, lastSavedTick: number, every = LIVE_MATCH_SAVE_TICKS): boolean {
  return tick - lastSavedTick >= every;
}

export interface LiveMatchRecord {
  competitionId?: string;
  fixtureId?: string;
  slot?: number;
  season: number;
  week: number;
  round: number;
  homeId: string;
  awayId: string;
  seed: number;
  /** Plan changes made during the match, in tick order. */
  plans: PlanInput[];
  /** Timeouts and live calls, in tick order; absent when none was made. */
  calls?: CallInput[];
  tick: number;
  /** The watched speed may have changed since the career saved at the start of the week. */
  playbackSpeed?: NonNullable<GameState['settings']['playbackSpeed']>;
  /** How he was watching it: the career's own setting is not saved while the match holds the week. */
  watch?: NonNullable<GameState['settings']['watch']>;
  /** The word on making a call has shown (#101): that mark is not saved with the held career either. */
  hinted?: boolean;
  /** The match it was written under: another's inputs are never replayed. */
  engineId?: string;
}

/** Only an exact engine match may replay the record's inputs. */
export function liveMatchSameRules(r: Pick<LiveMatchRecord, 'engineId'>): boolean {
  return r.engineId === matchEngineIdentity();
}

/** Key for one slot's record. Export files carry the same object under this field. */
export const LIVE_MATCH_EXPORT_FIELD = 'hoopsLiveMatch';

/** The slot's key, frozen in src/core/storageKeys.ts (#360). */
export { liveMatchKey };

function store(): StorageLike | null {
  // A playtest career's record sits under its own prefix, beside its slot (#519).
  return inCareerNamespace(browserStorage());
}

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const tick = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const isPlan = (x: unknown): boolean => object(x) && tick(x.tick) && (x.side === 'home' || x.side === 'away')
  && object(x.tactics) && isOffence(x.tactics.offence) && isDefence(x.tactics.defence);
/** A call is one when it reads back as itself. */
const isCall = (x: unknown): boolean => {
  if (!object(x) || !tick(x.tick)) return false;
  try {
    const text = callsText([x as unknown as CallInput]);
    return callsText(parseCalls(text)) === text;
  } catch {
    return false;
  }
};

/** Boundary shape, not a promise of compatibility; historical identities may be absent. */
export function isLiveMatchRecord(x: unknown): x is LiveMatchRecord {
  if (!object(x)) return false;
  const r = x as Partial<LiveMatchRecord>;
  const identity = [r.competitionId, r.fixtureId, r.slot];
  if (identity.some(v => v !== undefined) && !(typeof r.competitionId === 'string' && r.competitionId.length > 0
    && typeof r.fixtureId === 'string' && r.fixtureId.length > 0 && tick(r.slot) && r.slot >= 1 && r.slot === r.week)) return false;
  return Number.isSafeInteger(r.season) && r.season! >= 1 && tick(r.week) && r.week >= 1
    && Number.isSafeInteger(r.round) && typeof r.homeId === 'string' && r.homeId.length > 0
    && typeof r.awayId === 'string' && r.awayId.length > 0
    && Number.isSafeInteger(r.seed) && tick(r.tick)
    && (r.playbackSpeed === undefined || [1, 2, 4, 8].includes(r.playbackSpeed))
    && (r.watch === undefined || ['full', 'highlights', 'result'].includes(r.watch))
    && (r.hinted === undefined || typeof r.hinted === 'boolean')
    && (r.engineId === undefined || isMatchEngineIdentity(r.engineId))
    && Array.isArray(r.plans) && r.plans.every(isPlan)
    && (r.calls === undefined || (Array.isArray(r.calls) && r.calls.every(isCall)));
}

/**
 * A malformed identity is an incompatible record, not an invalid career/import.
 * Strip only that metadata so the existing week-start fallback still runs.
 * Malformed simulation inputs never cross the record boundary.
 */
function recoveryRecord(x: unknown): LiveMatchRecord | null {
  if (object(x) && !isMatchEngineIdentity(x.engineId)) {
    const { engineId: _identity, ...legacy } = x;
    return isLiveMatchRecord(legacy) ? legacy : null;
  }
  return isLiveMatchRecord(x) ? x : null;
}

/** Matchday and pre-resume controls compare the complete saved fixture identity. */
export function belongsToFixture(record: LiveMatchRecord, state: GameState, fixture: Fixture): boolean {
  return record.season === state.season && record.week === state.week && record.round === fixture.round
    && record.homeId === fixture.homeId && record.awayId === fixture.awayId && record.competitionId === fixture.competitionId
    && record.fixtureId === fixture.id && record.slot === fixture.slot;
}

/** Shared recovery boundary for the active match and non-active save-slot checks. */
export function parseLiveMatch(raw: string | null | undefined): LiveMatchRecord | null {
  if (!raw) return null;
  try {
    return recoveryRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function readLiveMatch(): LiveMatchRecord | null {
  try {
    return parseLiveMatch(store()?.getItem(liveMatchKey(getActiveSlot())));
  } catch {
    return null;
  }
}

/** Write the record for `slot` (the active one, when omitted). False when storage is missing, full or blocked. */
export function writeLiveMatch(r: LiveMatchRecord, slot: number = getActiveSlot()): boolean {
  if (!canWriteSlot(slot, careerNamespace())) return false;
  if (!isLiveMatchRecord(r)) return false;
  try {
    const s = store();
    if (!s) return false;
    s.setItem(liveMatchKey(slot), JSON.stringify(r));
    return true;
  } catch {
    // Storage full or blocked: the match can still be played, just not resumed.
    return false;
  }
}

export function clearLiveMatch(slot: number = getActiveSlot()): void {
  if (!canWriteSlot(slot, careerNamespace())) return;
  try {
    store()?.removeItem(liveMatchKey(slot));
  } catch {
    // nothing to clear
  }
}

let matchWriter: symbol | undefined;

/** Progress and deferred cleanup belong to the career that kicked off the match. */
export function openLiveMatchWriter() {
  const slot = getActiveSlot();
  const namespace = careerNamespace();
  const installation = stateInstallation();
  const writer = Symbol();
  matchWriter = writer;
  const current = () => matchWriter === writer && slot === getActiveSlot()
    && namespace === careerNamespace() && installation === stateInstallation() && !careerReplacedInSlot(slot, namespace);
  return {
    current,
    write: (record: LiveMatchRecord) => current() && writeLiveMatch(record, slot),
    clear: () => { if (current()) clearLiveMatch(slot); },
  };
}

/**
 * An exported save may carry the live-match record beside the week-start state
 * (`hoopsLiveMatch`). Peel it off so migrate sees a plain save. `bad` is a field
 * that was present but not a record.
 */
export function peelLiveMatchExport(text: string): { text: string; live: LiveMatchRecord | null; bad: boolean } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { text, live: null, bad: false };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) || !(LIVE_MATCH_EXPORT_FIELD in parsed)) {
    return { text, live: null, bad: false };
  }
  const bag = { ...(parsed as Record<string, unknown>) };
  const live = recoveryRecord(bag[LIVE_MATCH_EXPORT_FIELD]);
  delete bag[LIVE_MATCH_EXPORT_FIELD];
  if (!live) return { text: JSON.stringify(bag), live: null, bad: true };
  return { text: JSON.stringify(bag), live, bad: false };
}
