// src/core/time.ts — week/season tick system (BAK-176, WU-4).
//
// Owns ORDERING and COUNTERS only. The real per-system work (training, injuries,
// economy, match, ladder, free agency, autosave) lives in hook functions that
// each system registers via registerTickHook / registerSeasonHook. time.ts never
// knows their internals. See ARCHITECTURE §5 (fixed week-tick pipeline order).
//
// Pure TypeScript, no Phaser. Execution is synchronous and sequential — no
// await, no setTimeout — so pipeline order is exact and no hook can observe a
// later hook's mutation.

import { challengeAdvanceProblem } from '../systems/individualChallengeCommit';
import { dueIndividualChallenge, expireUnavailableDerbyOffer, settleIndividualChallenge } from '../systems/individualChallenges';
import type { RunningCamp } from '../data/playerAssignments';
import { completeCamp, currentSkillsCamp, departForCamp } from '../systems/playerAssignments';
import { getState, setState, resetForNewSeason, stateInstallation, type Fixture, type GameState, type LadderRow } from './state';
import { bus } from './events';
import { WEEKS_PER_SEASON } from '../config';
import { inTrials } from './season';
import { demoStops } from '../commercial/demo';
import { hasStructuralCalendar, isPlayableLeagueCareer, leagueValidationRuntimeKey, settleStructuralCalendar, structuralAdvanceProblem, structuralSeasonResolved } from '../systems/competitionCalendar';
import { closeLeagueSeason } from '../systems/leagueCareer';
import { withLessonUses, type MissionUse } from '../systems/miniMissions/evidence';
import { acceptedMiniMissionMatch, type MiniMissionMatch } from '../systems/miniMissions/facts';
import type { MiniMissionFact } from '../systems/miniMissions/progress';
import { projectedMiniMissionSheets, settleMiniMissions } from '../systems/miniMissions/settle';
import { MINI_MISSIONS, miniMissionFixtureKey, miniMissionTickKey, type ConditioningRecord, type MiniMissionDraw, type MiniMissionSheet } from '../data/miniMissions';
import { settleCareerCompletion } from '../systems/careerScore';
import { settleMinorPremiership } from '../systems/minorPremiership';
import { CLUB_CURRENCIES, weeklyProducers } from '../data/facility';
import { clubLoopSlotDue, payClubLoopSlot, milestoneNotices, settleMilestones, weeklyClubIncome } from '../systems/clubLoop';
import { longInjuryIn, missionOfferNotices, settleMissionOffers } from '../systems/missionOffers';
import { missionIncomeReason, missionReturnNotices, settleMissions } from '../systems/missions';
import { gearRewardNotices, payWhiteBoots } from '../systems/gear';
import { hasExecutableCupRewards, commitMatchState, deferredTrialGrant, payBootDeal } from '../systems/matchIncome';
import { fmtMoney } from '../utils/money';
import { sponsorUnlockNotices } from '../systems/sponsors';
import { DEV_TEST_PREFIX } from './storageKeys';
import { careerNamespace } from './storage/local';
import { getActiveSlot, saveIfChanged, saveSettledLeagueMatch, retryPendingAdvanceSave } from './save';

// ── Public hook contracts ──────────────────────────────────────────────────

/** A weekly tick hook. Synchronous by contract — never block the tick. */
export type TickHook = (ctx: TickContext) => void;
export interface WeekRelease {
  (afterSaved?: () => void): void;
  current(): boolean;
  applyResult(work: () => void): void;
  /** Settled standings before any of this week's hooks ran. */
  readonly weekStartLadder: readonly LadderRow[];
  /** A watched match in a checkpointed interval retires its record only after settlement. */
  readonly checkpointed: boolean;
  /** Quarantine a failed week. A retired token is a no-op. */
  fail(error: unknown): void;
}

export interface TickContext {
  week: number;
  season: number;
  /** true inside advanceWeeks() — hooks auto-sim and skip scene playback. */
  fastForward: boolean;
  /**
   * Hold the week here (a live match the player is watching decides its own
   * result, coach calls #73; a rival round played off the main thread, N9.2):
   * the hooks of the same order still run, then the later hooks and the week's
   * end wait for one resumeWeek() per hold. Absent where a week can't be held:
   * under fast-forward unless the caller allows it (the async advance, N10.3,
   * which plays the player's match in the Worker and waits for the week).
   */
  hold?: () => WeekRelease;
}

/** A season-rollover hook. Runs only at rollover, after counters are bumped. */
export type SeasonHook = (ctx: { season: number; completedSeason?: Readonly<import('./state').GameState> }) => void;

/**
 * Fixed order constants for the §5 pipeline. Ascending `order` = execution
 * order. Systems register with these so the sequence is stable regardless of
 * registration timing.
 */
export const TICK_ORDER = {
  weekStart: 0, // the autosave's save of a change made since the last save (QA finding 21)
  training: 10,
  injuries: 20,
  economy: 30,
  match: 40,
  ladder: 50,
  morale: 55,
  freeagents: 60,
  autosave: 90,
} as const;

// ── Registries ─────────────────────────────────────────────────────────────
//
// Each entry keeps `order` (primary sort key), `seq` (monotonic insertion
// counter for stable tie-breaking) and the fn. Keyed by `name` so re-registering
// a name replaces its prior entry (prevents double-apply after hot-reload).

interface TickEntry {
  name: string;
  order: number;
  seq: number;
  fn: TickHook;
  trials: boolean;
  fastForwardTask: boolean;
}

interface SeasonEntry {
  name: string;
  order: number;
  seq: number;
  fn: SeasonHook;
}

const tickHooks = new Map<string, TickEntry>();
const seasonHooks = new Map<string, SeasonEntry>();
/** League career closes the year without rollSeasonOver. The Bali trip hooks here. */
const leagueRolloverHooks = new Map<string, SeasonEntry>();

/**
 * Monotonic insertion counter for stable tie-breaking. A single shared counter
 * keeps `seq` unique and strictly increasing across every registration call;
 * each registry still sorts by its own entries' seq.
 */
let seqCounter = 0;

/**
 * Module flag consulted by advanceWeek() to fill ctx.fastForward. advanceWeeks()
 * sets it before its loop and restores it after (try/finally) so a thrown hook
 * cannot leave fast-forward stuck on.
 */
let fastForwardFlag = false;
/** Whether a fast-forwarded week may be held (withFastForward's `holds`, N10.3). */
let fastForwardHolds = false;

// ── Tick hook registry API ─────────────────────────────────────────────────

/**
 * Register (or replace) a weekly hook. Ascending `order` is execution order;
 * ties break by insertion order. Re-registering an existing `name` replaces it.
 * Trial weeks run only hooks that opt in; round-based events/unlocks stay paused.
 * A scheduled League fast-forward can start a fresh task for a marked hook.
 */
export function registerTickHook(name: string, order: number, fn: TickHook, options: { trials?: boolean; fastForwardTask?: boolean } = {}): void {
  tickHooks.set(name, { name, order, seq: seqCounter++, fn, trials: options.trials === true, fastForwardTask: options.fastForwardTask === true });
}

export function unregisterTickHook(name: string): void {
  tickHooks.delete(name);
}

/** Test helper: drop all tick hooks. */
export function clearTickHooks(): void {
  tickHooks.clear();
}

// ── Season hook registry API ───────────────────────────────────────────────

/**
 * Register (or replace) a season-rollover hook. Ascending `order`, insertion
 * order for ties. Re-registering an existing `name` replaces it.
 */
export function registerSeasonHook(name: string, order: number, fn: SeasonHook): void {
  seasonHooks.set(name, { name, order, seq: seqCounter++, fn });
}

/**
 * Runs once, after a League career season has closed and before that close is
 * saved. Classic rollover stays on registerSeasonHook.
 */
export function registerLeagueRolloverHook(name: string, order: number, fn: SeasonHook): void {
  leagueRolloverHooks.set(name, { name, order, seq: seqCounter++, fn });
}

export function unregisterSeasonHook(name: string): void {
  seasonHooks.delete(name);
}

/** Test helper: drop all season hooks. */
export function clearSeasonHooks(): void {
  seasonHooks.clear();
  leagueRolloverHooks.clear();
}

// ── Ordering ───────────────────────────────────────────────────────────────

/** Sort by ascending order, then ascending insertion seq (stable tie-break). */
function sortedEntries<T extends { order: number; seq: number }>(m: Map<string, T>): T[] {
  return [...m.values()].sort((a, b) => (a.order - b.order) || (a.seq - b.seq));
}

// ── Advancing time ─────────────────────────────────────────────────────────

export interface IntervalCheckpoint {
  source: GameState;
  slot: number;
  namespace: string | null;
}

interface LeagueInterval extends IntervalCheckpoint {
  kind: 'league' | 'paid-cup-dev';
  installation: number;
  published: boolean;
  runningCamp?: RunningCamp;
  runningChallenge?: import('../data/individualChallenges').IndividualChallengeRecord;
  miniMissionMatch?: MiniMissionMatch;
  lessonUses?: MissionUse[];
  miniMissionTick?: MiniMissionFact;
  conditioning?: ConditioningRecord;
  miniMissionDraw?: MiniMissionDraw;
  matchGear?: { fixture: Fixture; bootDeal?: string; whiteBoots?: string };
  afterSaved?: () => void;
}

let leagueInterval: LeagueInterval | undefined;

function ownsInterval(interval: LeagueInterval): boolean {
  return leagueInterval === interval && interval.installation === stateInstallation();
}

/** Keep match evidence with the interval that accepted it, until all holds release. */
export function recordLeagueMatchGear(fixture: Fixture, gear: { bootDeal?: string; whiteBoots?: string }): void {
  const interval = leagueInterval;
  if (interval?.kind === 'league' && ownsInterval(interval) && !interval.published && fixture.slot === interval.source.week) {
    interval.matchGear = { fixture, ...gear };
  }
}

function miniMissionOwner(s: GameState): LeagueInterval | undefined {
  const interval = leagueInterval;
  if (interval?.kind !== 'league' || !ownsInterval(interval) || interval.published || interval.slot !== getActiveSlot()
    || interval.namespace !== careerNamespace() || interval.source.clubId !== s.clubId
    || interval.source.season !== s.season || interval.source.week !== s.week || interval.source.pack !== s.pack) return;
  return interval;
}

export function recordLeagueMiniMissionMatch(applied: GameState, match: MiniMissionMatch): void {
  const interval = miniMissionOwner(applied);
  if (interval && !interval.miniMissionMatch && acceptedMiniMissionMatch(applied, match)) interval.miniMissionMatch = match;
}

/** The report reads the same accepted plays that will save with this interval. */
export function recordLeagueLessonUses(s: GameState, uses: MissionUse[]): void {
  const interval = miniMissionOwner(s);
  if (interval && !interval.lessonUses && uses.length) interval.lessonUses = structuredClone(uses);
}

export function matchLessonUses(s: GameState, fixture: Fixture, season: number): MissionUse[] {
  const uses = miniMissionOwner(s)?.lessonUses ?? [...(s.miniMissions.lessons ?? []),...(s.miniMissions.exchanges ?? [])];
  return structuredClone(uses.filter((l): l is MissionUse => !!l.firstUse && l.firstUse.season === season
    && l.firstUse.teamId === s.clubId && l.firstUse.competitionId === fixture.competitionId
    && l.firstUse.fixtureId === fixture.id && l.firstUse.week === fixture.slot));
}

// The first post-block award can coincide with a different mission's tick.
// Keep its evidence independent until this interval actually settles.
export function recordConditioningTraining(s: GameState, record: ConditioningRecord): void {
  const interval = miniMissionOwner(s);
  if (interval && !interval.conditioning && record.training?.week === s.week && record.season === s.season
    && interval.source.miniMissions.conditioning?.some(c => !c.training && c.runKey === record.runKey))
    interval.conditioning = record;
}

export function recordLeagueMiniMissionTick(s: GameState, fact: MiniMissionFact): boolean {
  const interval = miniMissionOwner(s);
  const active = interval?.source.miniMissions.active;
  if (!interval || !active || interval.miniMissionTick || active.terms.runKey !== s.miniMissions.active?.terms.runKey
    || MINI_MISSIONS[active.terms.kind].unit !== fact.unit || fact.slot !== interval.source.competitions!.calendar!.elapsedIntervals + 1
    || fact.key !== miniMissionTickKey(active.terms.runKey, s.season, fact.slot)) return false;
  interval.miniMissionTick = fact;
  return true;
}

/** A committed fixture can have an accepted sheet or a training/recovery tick
 * waiting for the calendar to settle. Expose only its identity until it saves. */
export function pendingMiniMissionKey(s: GameState, fixture: Fixture): string | undefined {
  const interval = miniMissionOwner(s);
  const run = interval?.source.miniMissions.active;
  if (!interval || !run || fixture.slot !== s.week || (fixture.homeId !== s.clubId && fixture.awayId !== s.clubId)) return;
  if (MINI_MISSIONS[run.terms.kind].unit !== 'league') return interval.miniMissionTick?.key;
  const sheet = interval.miniMissionMatch?.sheet;
  if (!sheet || sheet.fixtureId !== fixture.id || sheet.competitionId !== fixture.competitionId) return;
  return miniMissionFixtureKey(run.terms.runKey, sheet.competitionId, sheet.fixtureId);
}

/** The card can enter the deck now, but its offer date belongs to the settled calendar. */
export function recordLeagueMiniMissionDraw(s: GameState, draw: MiniMissionDraw): void {
  const interval = miniMissionOwner(s);
  if (!interval || interval.miniMissionDraw) return;
  if (draw.invitation && (draw.invitation.offeredAt !== interval.source.competitions!.calendar!.elapsedIntervals + 1
    || !s.eventDeck.pending.some(e => e.id === draw.invitation!.terms.eventId))) return;
  interval.miniMissionDraw = draw;
}

/** The decision draw runs after match acceptance but before the week can be published. */
export function miniMissionSheetsForDraw(s: GameState): readonly MiniMissionSheet[] {
  return structuredClone(projectedMiniMissionSheets(s, miniMissionOwner(s)?.miniMissionMatch));
}

export function leagueIntervalInProgress(): boolean {
  return !!leagueInterval && ownsInterval(leagueInterval);
}

/** The settled career before any work in the current League interval. */
export function leagueIntervalStart(): GameState | undefined {
  const interval = leagueInterval;
  return interval && ownsInterval(interval) && !interval.published ? interval.source : undefined;
}

/** Only the authenticated Week 5 owner may inspect a partially advanced assignment. */
export function runningCampContext(state: GameState): RunningCamp | undefined {
  const interval = leagueInterval;
  if (!interval?.runningCamp || !ownsInterval(interval) || interval.published || interval.slot !== getActiveSlot() || interval.namespace !== careerNamespace()
    || interval.source.season !== state.season || interval.source.week !== state.week || interval.source.clubId !== state.clubId
    || interval.source.pack !== state.pack) return undefined;
  return interval.runningCamp;
}

export function runningChallengeContext(state: GameState) {
  const interval = leagueInterval;
  return interval?.runningChallenge && ownsInterval(interval) && !interval.published && interval.slot===getActiveSlot()
    && interval.namespace===careerNamespace() && interval.source.season===state.season && interval.source.week===state.week
    && interval.source.clubId===state.clubId && interval.source.pack===state.pack ? interval.runningChallenge : undefined;
}

function verifiedCupInterval(interval: LeagueInterval): boolean {
  return interval.kind === 'paid-cup-dev' || !!interval.source.competitions?.openCupEntry;
}

/** A hook that changes the state before settlement must never displace its checkpoint. */
export function leagueIntervalSaveHeld(): boolean {
  return !!leagueInterval && ownsInterval(leagueInterval) && !leagueInterval.published && getState() !== leagueInterval.source;
}

/** Export the original paid interval even while synchronous hooks are still running. */
export function activePaidCupCheckpoint(): IntervalCheckpoint | undefined {
  return leagueInterval && verifiedCupInterval(leagueInterval) && ownsInterval(leagueInterval) && !leagueInterval.published ? leagueInterval : undefined;
}

function failLeagueInterval(interval: LeagueInterval, reason: string, error?: unknown): void {
  if (!ownsInterval(interval) || interval.published) return;
  if (error) console.error('nrl-sim: career interval failed', error);
  held = null;
  leagueInterval = undefined;
  blockInterval(reason, interval);
}

function runIntervalWork(interval: LeagueInterval | undefined, work: () => void): void {
  if (!interval) { work(); return; }
  if (!ownsInterval(interval)) return;
  try { bus.runLeagueWork(() => interval.installation === stateInstallation(), work); }
  catch (error) { failLeagueInterval(interval, INVALID_SETTLED_INTERVAL, error); }
}

/**
 * Advance a single (interactive) week.
 *
 * 1. Read {week, season} from state.
 * 2. Run tick hooks in ascending order (insertion order for ties). League UI
 *    callers can schedule task breaks while the same week stays held.
 * 3. Compute nextWeek. If it exceeds WEEKS_PER_SEASON, roll the season over;
 *    otherwise persist the new week.
 * 4. Emit 'week:advanced' LAST with the post-tick counters (§5 step 8) so
 *    subscribers read fully-settled state.
 */
export function advanceWeek(scheduleTask?: TickTaskScheduler): void {
  if (retryPendingAdvanceSave()) return;
  if (getState().sacked) return; // game over (#47): the save stays, time stops
  if (failedIntervalProblem()) return;
  if (weekHeld() || (leagueInterval && ownsInterval(leagueInterval))) return;
  // Also refuse inactive or malformed League markers before any interval work.
  if (structuralAdvanceProblem(getState())) return;
  const decision = challengeAdvanceProblem(getState());
  if (decision) { const {week,season} = getState(); bus.emit('week:blocked',{week,season,reason:decision}); return; }
  if (demoStops()) return; // the demo's last week is played (#362; never with the commercial flag off)
  const { week, season, competitions } = getState();
  const installation = stateInstallation();
  const checkpoint = {source: getState(), slot: getActiveSlot(), namespace: careerNamespace()};
  const kind = competitions?.leagueCareer ? 'league'
    : checkpoint.namespace === DEV_TEST_PREFIX && hasStructuralCalendar(checkpoint.source) && hasExecutableCupRewards(checkpoint.source)
      ? 'paid-cup-dev' : undefined;
  const interval: LeagueInterval | undefined = kind ? {...checkpoint, kind, installation, published: false} : undefined;
  leagueInterval = interval;
  if (interval && verifiedCupInterval(interval)) {
    let saved = false;
    try { saved = saveIfChanged(checkpoint.source, true); }
    catch (error) { console.error('nrl-sim: could not confirm the interval checkpoint', error); }
    if (!ownsInterval(interval)) return;
    if (!saved || getState() !== checkpoint.source || getActiveSlot() !== checkpoint.slot || careerNamespace() !== checkpoint.namespace) {
      leagueInterval = undefined;
      bus.emitSettled('week:blocked', {week, season, reason: 'The start of the week could not be confirmed in its save slot. Retry the advance.'},
        () => installation === stateInstallation());
      return;
    }
  }
  const tokens = new Set<WeekRelease>();
  const identity = {};
  function hold(checkAdvance = () => structuralAdvanceProblem(getState())): WeekRelease {
    const ownsToken = (): boolean => held?.identity === identity && tokens.has(release) && stateInstallation() === installation;
    const sameCursor = (): boolean => getState().season === season && getState().week === week;
    const release: WeekRelease = Object.assign((afterSaved?: () => void) => {
      if (!ownsToken()) return;
      if (!sameCursor()) {
        if (interval) failLeagueInterval(interval, INVALID_SETTLED_INTERVAL);
        return;
      }
      runIntervalWork(interval, () => {
        const problem = checkAdvance();
        if (problem) {
          if (interval) failLeagueInterval(interval, problem);
          else { held = null; blockInterval(problem, checkpoint); }
          return;
        }
        if (interval && afterSaved) interval.afterSaved = afterSaved;
        tokens.delete(release);
        if (tokens.size > 0) return;
        const h = held!;
        held = null;
        h.resume();
      });
    }, {
      current: () => ownsToken() && sameCursor() && !checkAdvance(),
      weekStartLadder: checkpoint.source.league.ladder,
      applyResult: (work: () => void) => {
        if (!release.current()) return;
        if (interval) bus.runLeagueWork(() => ownsToken() && sameCursor(), work);
        else work();
      },
      checkpointed: !!interval,
      fail: (error: unknown) => {
        if (!ownsToken()) return;
        if (interval) return failLeagueInterval(interval, INVALID_SETTLED_INTERVAL, error);
        // Classic also needs to stop before a missing match can be saved as a played week.
        console.error('nrl-sim: match failed', error);
        held = null;
        blockInterval('A match could not finish. Reload your saved week to recover.', checkpoint);
      },
    });
    tokens.add(release);
    return release;
  }
  const canHold = !fastForwardFlag || fastForwardHolds;
  const ctx: TickContext = {week, season, fastForward: fastForwardFlag, ...(canHold ? {hold: () => hold()} : {})};

  const schedule = interval?.kind === 'league' && canHold ? scheduleTask : undefined;
  let beforeMatches = !!schedule;
  const closeThisWeek = !!schedule && week === competitions?.calendar?.slots.length;

  function pause(resume: () => void, checkAdvance?: () => string | null): void {
    const release = hold(checkAdvance);
    held = { resume, tokens, identity, installation };
    schedule!(() => release());
  }

  function pauseWithValidation(resume: () => void, changed?: () => void): void {
    const ready = getState();
    const runtime = leagueValidationRuntimeKey();
    const preparedIsCurrent = (): boolean => getState() === ready && leagueValidationRuntimeKey() === runtime;
    pause(changed ? () => { if (preparedIsCurrent()) resume(); else changed(); } : resume, () => {
      if (getActiveSlot() !== checkpoint.slot || careerNamespace() !== checkpoint.namespace) return INVALID_SETTLED_INTERVAL;
      // Settlement already runs its own checks. Only repeat the advance guard
      // if the career or validation rules change while this task waits.
      return preparedIsCurrent() ? null : structuralAdvanceProblem(getState());
    });
  }

  function finish(): void {
    if (interval && !ownsInterval(interval)) return;
    const settle = (): void => finishWeek(week, interval);
    if (closeThisWeek) {
      // Close and validate the season before the task that publishes and saves it.
      // An edit while held needs a fresh close, including its checks.
      pause(() => finishWeek(week, interval, publish => pauseWithValidation(publish, settle)));
    } else if (schedule) pauseWithValidation(settle);
    else settle();
  }

  function runEntries(entries: readonly TickEntry[], start: number): void {
    for (let i = start; i < entries.length; i++) {
      const entry = entries[i]!;
      if (beforeMatches && entry.order >= TICK_ORDER.match) {
        beforeMatches = false;
        pause(() => runEntries(entries, i));
        return;
      }
      // Both match hooks keep their place in the same group. If its earlier
      // work already took a hold, let the full group register before releasing it.
      if (schedule && ctx.fastForward && entry.fastForwardTask && i > start && tokens.size === 0) {
        pause(() => runEntries(entries, i));
        return;
      }
      entry.fn(ctx);
      if (interval && !ownsInterval(interval)) return;
      // Finish this order before waiting for the player's match and rival round.
      if (tokens.size > 0 && entries[i + 1]?.order !== entry.order) {
        const resume = (): void => {
          const restContext = { week, season, fastForward: ctx.fastForward };
          for (let after = i + 1; after < entries.length; after++) {
            if (interval && !ownsInterval(interval)) return;
            entries[after]!.fn(restContext);
          }
          finish();
        };
        held = { resume, tokens, identity, installation };
        return;
      }
    }
    finish();
  }

  runIntervalWork(interval, () => {
    if (interval?.kind === 'league' && verifiedCupInterval(interval)) {
      const contest = dueIndividualChallenge(checkpoint.source);
      if (contest?.status==='ready-for-interval') interval.runningChallenge = structuredClone(contest);
      const departed = departForCamp(checkpoint.source);
      if (departed !== checkpoint.source) {
        interval.runningCamp = {record:structuredClone(currentSkillsCamp(departed)!)};
        setState(departed);
        if (!ownsInterval(interval)) return;
      }
    }
    runEntries(sortedEntries(tickHooks).filter(entry => !inTrials(getState()) || entry.trials), 0);
  });
}

export type TickTaskScheduler = (resume: () => void) => void;

/** A held week keeps its original cursor and continuation until all holds release. */
let held: { resume: () => void; tokens: Set<WeekRelease>; identity: object; installation: number } | null = null;
let failedInterval: {installation: number; reason: string; checkpoint: IntervalCheckpoint} | null = null;

/** Unexpected post-hook failure is quarantined until a full career reload. */
export function failedIntervalProblem(): string | null {
  return failedInterval?.installation === stateInstallation() ? failedInterval.reason : null;
}

export function failedIntervalCheckpoint(): IntervalCheckpoint | undefined {
  return failedInterval?.installation === stateInstallation() ? failedInterval.checkpoint : undefined;
}

function blockInterval(reason: string, checkpoint: IntervalCheckpoint | LeagueInterval): void {
  failedInterval = {installation: stateInstallation(), reason, checkpoint};
  if ('installation' in checkpoint) {
    bus.emitSettled('week:blocked', {week: checkpoint.source.week, season: checkpoint.source.season, reason},
      () => checkpoint.installation === stateInstallation());
  } else {
    const s = getState(); bus.emit('week:blocked', {week: s.week, season: s.season, reason});
  }
}

/** True while a week waits for a match or a scheduled continuation. */
export function weekHeld(): boolean {
  if (held && held.installation !== stateInstallation()) held = null;
  return held !== null;
}

/**
 * Release one hold. With the last one released, finish the week: the hooks
 * after the ones that held it, then the week's end, as advanceWeek would have.
 */
export function resumeWeek(): void {
  if (leagueInterval && ownsInterval(leagueInterval)) return;
  if (getState().competitions && 'leagueCareer' in getState().competitions!) return;
  if (structuralAdvanceProblem(getState())) return;
  held?.tokens.values().next().value?.();
}

/** Test helper: forget a held week. */
export function clearHeldWeek(): void {
  leagueInterval = undefined;
  held = null;
  failedInterval = null;
}

const INVALID_SETTLED_INTERVAL = 'The settled interval is invalid. Reload the saved interval to recover.';

function finishLeagueInterval(interval: LeagueInterval, settled: GameState, pauseFinalPublication?: TickTaskScheduler): void {
  const week = interval.source.week;
  const trialGrant = deferredTrialGrant(interval.source, settled);
  const competitions = settled.competitions!;
  const calendar = competitions.calendar!;
  const final = week >= calendar.slots.length;
  // The club loop pays this slot in the same change that settles it (#965), so a
  // failed settlement pays nothing and the balance saves with its marker.
  const slot = {season: settled.season, elapsedIntervals: calendar.elapsedIntervals + 1};
  const progressed = settleMiniMissions(withLessonUses(settled, interval.lessonUses), {
    ...(interval.miniMissionMatch ? {match: interval.miniMissionMatch} : {}),
    ...(interval.conditioning ? {conditioning: interval.conditioning} : {}),
    ...(interval.miniMissionTick ? {tick: interval.miniMissionTick} : {}),
    ...(interval.miniMissionDraw ? {draw: interval.miniMissionDraw} : {}),
  });
  const due = clubLoopSlotDue(progressed, slot);
  const gear = due ? interval.matchGear : undefined;
  const boot = gear?.bootDeal ? payBootDeal(progressed, gear.fixture) : { state: progressed, amount: 0 };
  const white = payWhiteBoots(boot.state, gear?.whiteBoots);
  const income = due ? weeklyClubIncome(white.state) : undefined;
  const minor = settleMinorPremiership(interval.source, payClubLoopSlot(white.state, slot, income));
  const paid = settleCareerCompletion(interval.source, minor.state);
  // A title's supporters and the off-season drift land in the close, so the club
  // loop checks milestones again on the count after both (#986).
  const closed = final ? closeLeagueSeason(paid, settled.miniMissions, settled.squad) : paid;
  const advanced = final ? (closed === paid || !due ? closed : settleMilestones(closed)) : {...paid, week: week + 1,
    competitions: {...paid.competitions!, calendar: {...calendar, elapsedIntervals: slot.elapsedIntervals}}};
  // The mission out counts the slot and, on its last week, comes back with its reward
  // (#997); then offers lapse and turn up for the same slot, on the week it leads to
  // (#996), and the season's close lapses them all. All in the slot's own change.
  const returns = due ? settleMissions(advanced) : {state: advanced, returned: null};
  const offers = due ? settleMissionOffers(returns.state, {final, longInjury: longInjuryIn(interval.source, settled)})
    : {state: returns.state, posted: [], lapsed: []};
  const next = expireUnavailableDerbyOffer(interval.source, settleIndividualChallenge(interval.runningCamp ? completeCamp(offers.state) : offers.state));
  if (final && (next === settled || advanced === paid)) {
    failLeagueInterval(interval, 'The settled final interval could not be closed. Reload the saved interval to recover.');
    return;
  }
  if (!final && (competitions.leagueCareer?.phase !== 'active' || !isPlayableLeagueCareer(next))) {
    failLeagueInterval(interval, INVALID_SETTLED_INTERVAL);
    return;
  }
  if (!ownsInterval(interval)) return;
  if (final && pauseFinalPublication) pauseFinalPublication(publish);
  else publish();

  function publish(): void {
    if (!ownsInterval(interval)) return;
    setState(next);
    if (!ownsInterval(interval)) return;
    // Offer the season-end trip before the close is written, so a reload still has it.
    if (final && getState().competitions?.leagueCareer?.phase === 'next-season-choice') {
      for (const entry of sortedEntries(leagueRolloverHooks)) {
        if (!ownsInterval(interval)) return;
        entry.fn({ season: getState().season });
      }
    }
    if (!ownsInterval(interval)) return;
    // Once published, a failed storage write leaves the old checkpoint and its match together.
    interval.published = true;
    const current = (): boolean => ownsInterval(interval);
    const completion = !interval.source.careerCompletion ? next.careerCompletion : undefined;
    const publishFixtures = (): void => bus.emitSettled('league:fixtures-settled', { before: interval.source, after: progressed },
      () => stateInstallation() === interval.installation);
    const verifiedMatch = !!interval.afterSaved || !!completion || verifiedCupInterval(interval);
    if (final || verifiedMatch) {
      try {
        if (verifiedMatch) saveSettledLeagueMatch(getState(), interval, () => {
          try { interval.afterSaved?.(); }
          finally {
            publishFixtures();
            if (completion) {
              const stillCompleted = () => stateInstallation() === interval.installation && getState().careerCompletion === completion;
              if (stillCompleted()) bus.emitSettled('career:completed', completion, stillCompleted);
            }
          }
        });
        else saveIfChanged(getState());
      } catch (error) {
        console.error('nrl-sim: could not persist the settled League interval', error);
      }
    }
    try {
      if (!verifiedMatch && current()) publishFixtures();
      if (income) {
        const { buildings, supporterSnags, sponsors, scarfSnags } = income;
        const total = { ...income.total };
        const other = { ...total };
        for (const currency of CLUB_CURRENCIES) {
          // Match perks, returned missions and milestone gifts can also land during settlement.
          const gained = next.clubLoop[currency] - interval.source.clubLoop[currency];
          total[currency] = Math.max(total[currency], gained);
          other[currency] = total[currency] - buildings[currency];
        }
        bus.emitSettled('clubLoop:paid', {
          facilities: weeklyProducers(white.state.facilities).map(({ facility, currency, amount }) => ({ id: facility.id, currency, amount })),
          other,
          sources: { supporterSnags, sponsors, scarfSnags },
          total,
        }, current);
      }
      if (trialGrant && current()) {
        bus.emit('money:changed', { reason: 'grant', delta: trialGrant, balance: getState().money,
          booked: true, stamp: { season: settled.season, week } });
      }
      if (gear?.bootDeal && boot.amount && current()) {
        bus.emit('money:changed', { reason: 'Boot deal', delta: boot.amount, balance: getState().money,
          booked: true, stamp: { season: settled.season, week } });
        if (current()) bus.emitSettled('ui:notify', {
          text: `${gear.bootDeal}'s boot deal brought in ${fmtMoney(boot.amount)}.`, kind: 'success',
        }, current);
      }
      if (white.notice && current()) bus.emitSettled('ui:notify', { text: white.notice, kind: 'success' }, current);
      for (const notice of gearRewardNotices(interval.source, next)) if (current()) bus.emitSettled('ui:notify', notice, current);
      const back = returns.returned;
      if (back?.reward?.kind === 'cash' && current()) bus.emit('money:changed', {delta: back.reward.amount, reason: missionIncomeReason(back.missionId),
        balance: getState().money, booked: true, stamp: {season: back.season, week}});
      for (const notice of missionReturnNotices(back, next)) if (current()) bus.emitSettled('ui:notify', notice, current);
      for (const notice of missionOfferNotices(next, offers)) if (current()) bus.emitSettled('ui:notify', notice, current);
      // A milestone the slot (or the season close) reached: a News line and a toast (#987).
      for (const notice of milestoneNotices(settled, next)) if (current()) bus.emitSettled('ui:notify', notice, current);
      // A sponsor the slot unlocked: its milestone marked, or the Physio Centre seen (#1023).
      for (const notice of sponsorUnlockNotices(settled, next)) if (current()) bus.emitSettled('ui:notify', notice, current);
      if (final && current()) {
        if (!settled.sacked && next.sacked) bus.emitSettled('board:sacked', next.sacked, current);
        if (current()) {
          const unlocked = next.competitions?.leagueCareer?.access.find(a => a.earnedFrom?.season === settled.season);
          bus.emitSettled('season:ended', {season: settled.season, ...readSeasonOutcome(),
            ...(unlocked ? {unlockedLeagueId: unlocked.leagueId} : {})}, current);
        }
      }
      if (minor.celebration && current()) bus.emitSettled('season:minorPremier', minor.celebration, current);
    } finally {
      if (current()) {
        const post = getState();
        bus.emitSettled('week:advanced', {week: post.week, season: post.season}, current);
        if (current()) leagueInterval = undefined;
      }
    }
  }
}

function finishWeek(week: number, interval: LeagueInterval | undefined, pauseFinalPublication?: TickTaskScheduler): void {
  const s = getState();
  if (hasStructuralCalendar(s)) {
    // A result that never landed, or a competition that can never finish, is closed
    // and logged. The interval still ends, so a later advance is not held forever.
    const settled = settleStructuralCalendar(s, week);
    if (interval?.kind === 'league') {
      finishLeagueInterval(interval, settled, pauseFinalPublication);
      return;
    }
    if (settled !== s) {
      if (interval) commitMatchState(settled);
      else setState(settled);
    }
    const now = getState();
    const currentCalendar = now.competitions!.calendar!;
    setState({ competitions: { ...now.competitions!, calendar: { ...currentCalendar, elapsedIntervals: currentCalendar.elapsedIntervals + 1 } } });
    if (week >= currentCalendar.slots.length || structuralSeasonResolved(getState())) rollSeasonOver();
    else setState({ week: week + 1 });
    const post = getState();
    if (interval) {
      if (!ownsInterval(interval)) return;
      interval.published = true;
      try { saveSettledLeagueMatch(post, interval, interval.afterSaved ?? (() => {})); }
      catch (error) { console.error('nrl-sim: could not persist the settled Open Cup interval', error); }
      bus.emitSettled('week:advanced', { week: post.week, season: post.season }, () => ownsInterval(interval));
      if (ownsInterval(interval)) leagueInterval = undefined;
    } else {
      bus.emit('week:advanced', { week: post.week, season: post.season });
    }
    return;
  }
  if (interval) { failLeagueInterval(interval, INVALID_SETTLED_INTERVAL); return; }
  if (inTrials(s)) {
    setState({ preseason: s.preseason === 1 ? 2 : 0 });
    bus.emit('week:advanced', { week: s.week, season: s.season });
    return;
  }
  const nextWeek = week + 1;
  if (nextWeek > WEEKS_PER_SEASON) {
    rollSeasonOver();
  } else {
    setState({ week: nextWeek });
  }

  // Re-read post-tick / post-rollover counters for the event payload.
  const post = getState();
  bus.emit('week:advanced', { week: post.week, season: post.season });
}

/**
 * Season rollover. Invoked when advancing past the final week.
 * - resetForNewSeason() bumps season (+1) and sets week = 1.
 * - Season hooks run in ascending order with the NEW season (they own the real
 *   work: ageing, contract decrement, new fixtures, history push).
 * - 'season:ended' is emitted with the ENDED season (new - 1) plus final ladder
 *   position / premiership (defaults 0 / false until WU-7 populates the league).
 */
function rollSeasonOver(): void {
  const structural = hasStructuralCalendar(getState());
  // Detached/frozen sporting state is available to #574's existing season hook.
  const completed = structural ? JSON.parse(JSON.stringify(getState())) as import('./state').GameState : undefined;
  if (completed) {
    const freeze = (value: unknown): void => {
      if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    };
    freeze(completed);
  }
  resetForNewSeason();
  if (structural) setState({ competitions: { ...getState().competitions!, calendar: { ...getState().competitions!.calendar!, status: 'awaiting-next-season' } } });
  const { season } = getState(); // new season

  for (const entry of sortedEntries(seasonHooks)) {
    entry.fn({ season, ...(completed ? { completedSeason: completed } : {}) });
  }

  const endedSeason = season - 1;
  const { ladderPosition, premiership } = readSeasonOutcome();
  bus.emit('season:ended', { season: endedSeason, ladderPosition, premiership });
}

/**
 * Derive the just-ended season's outcome from the (post-rollover) history if a
 * season hook pushed one; otherwise default. Until WU-7 populates the league &
 * WU-registered hooks push history, this returns { 0, false }.
 */
function readSeasonOutcome(): { ladderPosition: number; premiership: boolean } {
  const { history } = getState();
  const last = history.length > 0 ? history[history.length - 1] : undefined;
  if (last) {
    return { ladderPosition: last.ladderPosition, premiership: last.premiership };
  }
  return { ladderPosition: 0, premiership: false };
}

/**
 * Fast-forward exactly n weeks, auto-simulating (fastForward:true in ctx so the
 * match hook auto-sims instead of handing off to MatchScene). n <= 0 is a no-op.
 * The flag is restored in finally so a thrown hook never leaves it stuck.
 */
export function advanceWeeks(n: number): void {
  if (n <= 0 || retryPendingAdvanceSave() || structuralAdvanceProblem(getState())) return;
  withFastForward(() => {
    for (let i = 0; i < n; i++) {
      if (retryPendingAdvanceSave() || failedIntervalProblem() || structuralAdvanceProblem(getState()) || challengeAdvanceProblem(getState()) || getState().sacked || weekHeld()) return;
      if (demoStops()) return; // once, not once per week left (#362)
      const before = getState();
      advanceWeek();
      if (!before.careerCompletion && getState().careerCompletion) return;
    }
  });
}

/**
 * Run fn with fastForward set, restoring the previous value afterwards (even on
 * throw). Lets callers that need per-week checks (see ./advance.ts) auto-sim
 * matches exactly like advanceWeeks does. With `holds`, a hook may hold the
 * week (ctx.hold) even so: the caller must then wait for it (weekHeld()).
 */
export function withFastForward<T>(fn: () => T, opts: { holds?: boolean } = {}): T {
  const prev = fastForwardFlag;
  const prevHolds = fastForwardHolds;
  fastForwardFlag = true;
  fastForwardHolds = opts.holds === true;
  try {
    return fn();
  } finally {
    fastForwardFlag = prev;
    fastForwardHolds = prevHolds;
  }
}
