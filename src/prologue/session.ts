// Grand Final Week (#1323). One small, local checkpoint, never an active career.
// All choices are committed before the next screen. Replay cannot claim a club.
// Version 2 (#1321) is the launch demo's two club weeks: the club itself is an
// ordinary save of its own (finalsTrial.ts), and only its last result lands here.
// Version 1 is the five scripted days. Nobody starts one now, but one already
// under way is still played out and its licence still counts.
import { PROLOGUE_KEY } from '../core/storageKeys';
import { browserStorage, careerNamespace } from '../core/storage/local';
import { newDeviceId } from '../core/storage/meta';
import type { GameState } from '../core/state';
import type { SlotSummary } from '../core/save';
import { cleanName } from '../data/names';
import { isLiveMatchRecord, type LiveMatchRecord } from '../systems/liveMatchRecord';
import { commercialEnabled } from '../commercial/flags';
import { getEntitlementService, hasFullGame, PLATFORM } from '../commercial/entitlements';

export const FINALS_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;
export type Decision = 0 | 1;
export interface GrandFinalResult {
  scored: number;
  conceded: number;
  centreTries?: number;
  won: boolean; // The finals decider can award a match with scores level.
  /** Version 2: who it was against, and whether it was the semi that ended the run. */
  opponent?: string;
  semi?: true;
}

export interface FinalChoices {
  move?: 'call' | 'play-on';
  plan?: 'stick' | 'switch';
  penalty?: 'goal' | 'tap';
}
export type FinalCheckpoint = LiveMatchRecord & { final?: FinalChoices };

export interface Prologue {
  version: 1 | 2;
  id: string;
  coachName: string;
  replay: boolean;
  choices: Decision[];
  parked?: FinalCheckpoint;
  result?: GrandFinalResult;
  answered?: true;
  accepted?: true;
  destination?: number;
}

export type Checkpoint = { ok: true; run: Prologue | null } | { ok: false; message: string };
type Saved = { ok: true; run: Prologue } | { ok: false; message: string };
const busy = { ok: false, message: 'Grand Final Week changed. Return to the title and continue from there.' } as const;
const failed = { ok: false, message: 'Couldn’t save Grand Final Week. Check your storage and try again.' } as const;

export function needsDemo(): boolean {
  return commercialEnabled() && !careerNamespace() && !hasFullGame(getEntitlementService().snapshot(), PLATFORM);
}

function valid(run: Prologue): boolean {
  if (!run || (run.version !== 1 && run.version !== 2) || typeof run.id !== 'string' || !/^[a-f0-9]{32}$/.test(run.id)
    || typeof run.coachName !== 'string' || (run.coachName !== '' && !cleanName(run.coachName).ok)
    || typeof run.replay !== 'boolean' || !Array.isArray(run.choices)
    || run.choices.length > FINALS_DAYS.length || !run.choices.every(c => c === 0 || c === 1)) return false;
  if (run.version === 2 && (run.choices.length || run.parked !== undefined)) return false;
  const played = run.version === 2 || run.choices.length === FINALS_DAYS.length;
  if (run.parked !== undefined && (!played || !isLiveMatchRecord(run.parked))) return false;
  const final = run.parked?.final;
  if (final !== undefined && (!final || typeof final !== 'object' || Array.isArray(final)
    || (final.move !== undefined && !['call', 'play-on'].includes(final.move))
    || (final.plan !== undefined && !['stick', 'switch'].includes(final.plan))
    || (final.penalty !== undefined && (!run.parked?.scuffles?.decision || !['goal', 'tap'].includes(final.penalty))))) return false;
  if (run.result !== undefined) {
    if (!played || run.parked || !run.result) return false;
    const { scored, conceded, won, opponent, semi } = run.result;
    if (run.version === 2 ? typeof opponent !== 'string' || !opponent || (semi !== undefined && (semi !== true || won))
      : opponent !== undefined || semi !== undefined) return false;
    if (![scored, conceded].every(x => Number.isSafeInteger(x) && x >= 0)
      || (run.result.centreTries !== undefined && (!Number.isSafeInteger(run.result.centreTries) || run.result.centreTries < 0))
      || typeof won !== 'boolean' || (scored !== conceded && won !== (scored > conceded))) return false;
  }
  if (run.answered !== undefined && (run.answered !== true || !run.result)) return false;
  if (run.accepted !== undefined && (run.accepted !== true || !run.result || run.replay)) return false;
  return run.destination === undefined || (!!run.accepted && [1, 2, 3].includes(run.destination));
}

export function readPrologue(): Checkpoint {
  if (!commercialEnabled() || careerNamespace()) return { ok: true, run: null };
  let raw: string | null;
  try {
    const storage = browserStorage();
    if (!storage) return failed;
    raw = storage.getItem(PROLOGUE_KEY);
  } catch { return failed; }
  if (raw === null) return { ok: true, run: null };
  try {
    const run = JSON.parse(raw);
    if (valid(run)) return { ok: true, run };
  } catch { /* Preserve unreadable and newer progress. */ }
  return { ok: false, message: 'This Grand Final Week save can’t be opened. Check for a game update. Your clubs are safe.' };
}

/** Compare the exact checkpoint that the control was drawn from, including the
 * previous choice count. Double taps and stale tabs cannot confirm the next day. */
function commit(previous: Prologue | null, run: Prologue): Saved {
  if (!commercialEnabled() || careerNamespace() || !valid(run)) return failed;
  try {
    const storage = browserStorage();
    if (!storage) return failed;
    const before = previous ? JSON.stringify(previous) : null;
    if (storage.getItem(PROLOGUE_KEY) !== before) return busy;
    const raw = JSON.stringify(run);
    storage.setItem(PROLOGUE_KEY, raw);
    return storage.getItem(PROLOGUE_KEY) === raw ? { ok: true, run } : failed;
  } catch { return failed; }
}

export function startPrologue(previous: Prologue | null, name: string, replay: boolean): Saved {
  const coach = cleanName(name);
  if (name.trim() && !coach.ok) return { ok: false, message: coach.why };
  return commit(previous, {
    version: 2, id: newDeviceId(), coachName: coach.ok ? coach.name : '', replay, choices: [],
  });
}

/** Another crack at the semi. A fresh attempt: the old club goes when the new one is opened. */
export function retryFinals(run: Prologue): Saved {
  if (run.version !== 2 || run.result) return busy;
  return commit(run, { ...run, id: newDeviceId() });
}

export function chooseDay(run: Prologue, decision: Decision): Saved {
  return commit(run, { ...run, choices: [...run.choices, decision] });
}

/** A new ruleset can invalidate the live input log. Keep the whole week. */
export function restartFinal(run: Prologue): Saved {
  if (!run.parked || run.result) return busy;
  const { parked: _old, ...week } = run;
  return commit(run, week);
}

export function parkFinal(run: Prologue, parked: FinalCheckpoint): Saved {
  if (run.result || (run.parked && parked.tick < run.parked.tick)) return busy;
  return commit(run, { ...run, parked: structuredClone(parked) });
}

export function finishFinal(run: Prologue, result: GrandFinalResult): Saved {
  if (run.result) return busy;
  const { parked: _parked, ...completed } = run;
  return commit(run, { ...completed, result });
}

export function answerMick(run: Prologue): Saved {
  if (!run.result || run.answered) return busy;
  return commit(run, { ...run, answered:true });
}

export function acceptLicence(run: Prologue): Saved {
  if (run.accepted || run.replay || !run.result) return busy;
  return commit(run, { ...run, accepted: true });
}

/** The career is its own receipt. A page closed just after writeSlot succeeds
 * resumes the same club even if no further checkpoint was written. */
export function claimedClub(run: Prologue, slots: readonly SlotSummary[]): SlotSummary | undefined {
  return slots.find(s => s.prologueId === run.id);
}

/** Run after the existing slot and overwrite checks, immediately before the
 * verified write. A reservation with no receipt leaves setup retriable. */
export function reserveClub(run: Prologue, slot: number, slots: readonly SlotSummary[]):
  { ok: true; story: NonNullable<GameState['prologue']> } | { ok: false; message: string } {
  if (!run.accepted || run.replay || !run.result || claimedClub(run, slots)) return busy;
  if (run.destination) {
    const reserved = slots.find(s => s.slot === run.destination);
    if (reserved?.status !== 'empty' && reserved?.status !== 'ok') return failed;
  }
  const saved = commit(run, { ...run, destination: slot });
  if (!saved.ok) return saved;
  return { ok: true, story: {
    runId: run.id, formerClubId: 'rival-reapers', ending: run.result.won ? 'champion' : 'sacked',
  } };
}
