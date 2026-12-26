// src/systems/training.ts — XP, level points, focus spending and injury recovery.
// See BAK-180 (WU-10). Pure TypeScript, no Phaser. All maths deterministic and
// unit-tested; stats stay fractional in state (UI rounds for display).
//
// Pipeline (ARCHITECTURE §5): weekly XP = order 10, injuries tick = order 20.
// applyTraining runs strictly before applyInjuries so an injured player trains at
// ×0.3 THIS week and recovers AFTER.

import { awaitingCampReplay } from './parkedLeagueFixture';
import { clubLoopOn } from './clubLoop';
import { wornGear } from './gear';
import { awayPlayerIds } from './playerAvailability';
import { bus } from '../core/events';
import { getState, setState, type GameState, type Player, type PlacedFacility, type PlayerStats, type TrainingFocus } from '../core/state';
import { FACILITY_CATALOG, levelMult, type FacilityDef, type FacilityDefId } from '../data/facility';
import { STAT_MAX, PROGRESSION } from '../config';
import { activePack } from '../content';
import { recordConditioningTraining, recordLeagueMiniMissionTick, registerTickHook, TICK_ORDER } from '../core/time';
import { elapsedInterval } from '../core/season';
import { miniMissionTickFact } from './miniMissions/facts';
import { isSelectable } from './lineup';
import { classicMen } from '../data/classic';
import { shownStats } from '../data/player';
import { hasTrait, traitBoost, traitLevel, withTrait } from '../data/traits';
import { LESSON_MAX_PUPIL_AGE } from '../data/miniMissions';
import { foldBox, playerOfTheMatch } from './stats';
import type { MatchResult, TeamSheet } from '../sim/events';

/** Stats floor. Stats are clamped to [STAT_FLOOR, STAT_MAX] after each tick. */
export const STAT_FLOOR = 1;

/** Veteran (31+) flat weekly decline applied to speed & stamina, post-gain. */
export const VETERAN_DECLINE = 0.3;

/** Resolve a facility catalog definition by placed-instance defId. */
function getDef(defId: FacilityDefId): FacilityDef {
  return FACILITY_CATALOG[defId];
}

// Re-export levelMult (canonical source is facility.ts / BAK-168) so callers of
// the training system have a single import surface. Signature: (1|2|3) → number.
export { levelMult };

/**
 * Age-based development modifier applied to all XP awards.
 *  age<=21 → 1.5 ; 22-27 → 1.0 ; 28-30 → 0.6 ; 31+ → 0.25
 */
export function ageMod(age: number): number {
  if (age <= 21) return 1.5;
  if (age <= 27) return 1.0;
  if (age <= 30) return 0.6;
  return 0.25;
}

/**
 * The buildings whose shared XP bonus a career's weekly and match XP use. A League
 * career runs the club loop instead and gets none (#965);
 * Classic keeps it.
 */
export function xpBonusFacilities(state: Pick<GameState, 'facilities' | 'competitions'>): PlacedFacility[] {
  return clubLoopOn(state) ? [] : state.facilities;
}

/** Generic additive facility XP rate; position and adjacency never enter it. */
export function facilityXpMultiplier(facilities: readonly PlacedFacility[]): number {
  const bonus = facilities.reduce((sum, f) => sum +
    (getDef(f.defId).training ? PROGRESSION.FACILITY_XP_BONUS * levelMult(f.level) : 0), 0);
  return 1 + Math.min(PROGRESSION.FACILITY_XP_CAP, bonus);
}

/**
 * Trait multiplier: workhorse ×1.2 at level I (×1.32 II, ×1.44 III) and
 * youngGun ×1.3 stack multiplicatively; all other traits ×1.0.
 */
export function traitMult(player: Pick<Player,'traits'>): number {
  let m = 1;
  const work = traitBoost(player.traits, 'workhorse');
  if (work > 0) m *= 1 + 0.2 * work;
  if (hasTrait(player.traits, 'youngGun')) m *= 1.3;
  return m;
}

/** Injury multiplier: injuredWeeks>0 → 0.3 else 1.0. */
export function injuryMult(player: Pick<Player,'injuredWeeks'>): number {
  return player.injuredWeeks > 0 ? 0.3 : 1.0;
}

const clamp = (n: number): number => Math.max(STAT_FLOOR, Math.min(STAT_MAX, n));

/**
 * The career spends level points by focus as soon as they are earned, unless the
 * coach spends them (`settings.spendPointsMyself`, SuperCOOKED §7 #1: the callers pass
 * it as `byHand`), when they bank for spendPoint. The persona harness sets `manual`
 * so a playtester can spend those points itself.
 */
export type LevelPointSpendMode = 'auto' | 'manual';

let spendMode: LevelPointSpendMode = 'auto';
export function setSpendMode(mode: LevelPointSpendMode): void {
  spendMode = mode;
}
/** Standard League banks new points by default. Other careers keep their training focus. */
export function spendsPointsMyself(state: Pick<GameState, 'settings' | 'competitions'>): boolean {
  return state.settings.spendPointsMyself ?? clubLoopOn(state);
}

export function levelPointSpendMode(byHand = false): LevelPointSpendMode {
  return spendMode === 'manual' || byHand ? 'manual' : 'auto';
}
function spendIfAuto(player: Player, focus: TrainingFocus, byHand = false): Player {
  return levelPointSpendMode(byHand) === 'manual' ? player : spendByFocus(player, focus);
}

// ── The squad's training focus (N11) ─────────────────────────────────────────
// What the coach sets on the Squad screen, its labels, and the managed manager's
// pick (the squad's weakest stat). Focus controls point spending, never XP.

export const TRAINING_FOCI: readonly TrainingFocus[] = ['balanced', 'speed', 'strength', 'stamina', 'handling', 'shooting', 'hoopsIQ'];

const LABEL: Readonly<Record<TrainingFocus, string>> = {
  balanced: 'Balanced', speed: 'Speed', strength: 'Strength', stamina: 'Stamina', handling: 'Handling', shooting: 'Shooting', get hoopsIQ() { return activePack().vocab.iqStat; },
};

export function focusLabel(f: TrainingFocus): string {
  return LABEL[f];
}

export function isTrainingFocus(v: unknown): v is TrainingFocus {
  return TRAINING_FOCI.includes(v as TrainingFocus);
}

/** The coach sets the squad's focus. */
export function setTrainingFocus(focus: TrainingFocus): void {
  if (getState().training?.focus === focus) return;
  setState({ training: { focus } });
}

/** The squad's weakest stat on average (ties to the first in TRAINING_FOCI order): what a manager short on that would train. */
export function weakestStat(squad: readonly Player[]): keyof PlayerStats {
  const keys = TRAINING_FOCI.filter((f): f is keyof PlayerStats => f !== 'balanced');
  if (squad.length === 0) return keys[0]!;
  const mean = (k: keyof PlayerStats): number => squad.reduce((a, p) => a + p.stats[k], 0) / squad.length;
  return keys.reduce((a, b) => (mean(b) < mean(a) ? b : a));
}

export function adjustedXp(player: Pick<Player, 'age' | 'traits'>, baseXp: number, facilities: readonly PlacedFacility[]) {
  return Math.max(0, baseXp) * ageMod(player.age) * traitMult(player) * facilityXpMultiplier(facilities);
}

/** Award XP and bank level points, without spending or changing stats. No RNG. */
export function awardXp<P extends Pick<Player,'age'|'traits'|'xp'|'level'|'unspentPoints'>>(player: P, baseXp: number, facilities: readonly PlacedFacility[] = []): P {
  let xp = (player.xp ?? 0) + adjustedXp(player, baseXp, facilities);
  const levels = Math.floor(xp / PROGRESSION.XP_PER_LEVEL);
  xp -= levels * PROGRESSION.XP_PER_LEVEL;
  return { ...player, xp, level: (player.level ?? 1) + levels,
    unspentPoints: (player.unspentPoints ?? 0) + levels * PROGRESSION.POINTS_PER_LEVEL };
}

/** Reusable #540 “spend by focus” rule. Ties follow shown-stat order. */
export function spendByFocus<P extends Pick<Player,'position'|'stats'|'ceilings'|'unspentPoints'>>(player: P, focus: TrainingFocus = 'balanced'): P {
  const stats = { ...player.stats };
  let points = player.unspentPoints ?? 0;
  const keys = shownStats(player.position);
  const room = (key: keyof PlayerStats): number => Math.max(0, (player.ceilings[key] ?? stats[key]) - stats[key]);
  while (points > 0) {
    const target = focus !== 'balanced' && keys.includes(focus) && room(focus) > 0
      ? focus : keys.reduce((a, b) => room(b) > room(a) ? b : a);
    if (room(target) <= 0) break;
    stats[target] = Math.min(player.ceilings[target]!, stats[target] + 1);
    points--;
  }
  return { ...player, stats, unspentPoints: points };
}

/**
 * Why `stat` can't take one of `player`'s banked points (SuperCOOKED §7 #1), or null when
 * it can: it must be one of his four shown stats, he must have a point, and the stat must
 * be under its ceiling. Pure.
 */
export function spendPointBlock(player: Player, stat: keyof PlayerStats): 'not-shown' | 'no-points' | 'at-ceiling' | null {
  if (!shownStats(player.position).includes(stat)) return 'not-shown';
  if ((player.unspentPoints ?? 0) <= 0) return 'no-points';
  if (player.stats[stat] >= (player.ceilings[stat] ?? player.stats[stat])) return 'at-ceiling';
  return null;
}

/** Squad players who can put at least one banked point into a stat now. */
export function playersWithSpendablePoints(state: GameState): Player[] {
  if (awaitingCampReplay(state)) return [];
  const away = awayPlayerIds(state);
  return state.squad.filter((p) => !p.departed && !p.junior && !away.has(p.id)
    && shownStats(p.position).some((stat) => spendPointBlock(p, stat) === null));
}

/** One banked point into `stat`, up to its ceiling (the same step spendByFocus takes); unchanged when spendPointBlock says no. Pure. */
export function spendPoint(player: Player, stat: keyof PlayerStats): Player {
  if (spendPointBlock(player, stat)) return player;
  return {
    ...player,
    stats: { ...player.stats, [stat]: Math.min(player.ceilings[stat]!, player.stats[stat] + 1) },
    unspentPoints: (player.unspentPoints ?? 0) - 1,
  };
}

/** Settings' "spend points myself" switch (SuperCOOKED §7 #1). Off again, banked points go back to the focus at the next award. */
export function setSpendPointsMyself(on: boolean): void {
  const settings = getState().settings;
  if (settings.spendPointsMyself === on) return;
  setState({ settings: { ...settings, spendPointsMyself: on } });
}

/** The coach spends one of a squad player's banked points (the player page's +). Returns whether it was spent. */
export function spendSquadPoint(playerId: string, stat: keyof PlayerStats): boolean {
  const s = getState();
  if (awaitingCampReplay(s) || awayPlayerIds(s).has(playerId)) return false;
  const at = s.squad.findIndex((p) => p.id === playerId);
  if (at < 0) return false;
  const next = spendPoint(s.squad[at]!, stat);
  if (next === s.squad[at]) return false;
  setState({ squad: s.squad.map((p, i) => (i === at ? next : p)) });
  return true;
}

/** Existing veteran decline only; hidden stats remain fixed. No passive growth. */
export function trainPlayer(player: Player, _facilities: PlacedFacility[] = [], _focus: TrainingFocus = 'balanced'): PlayerStats {
  const next = { ...player.stats };
  for (const key of shownStats(player.position)) {
    next[key] = Math.min(player.ceilings[key] ?? STAT_MAX, clamp(next[key]));
    if (player.age >= 31 && (key === 'speed' || key === 'stamina')) next[key] = clamp(next[key] - VETERAN_DECLINE);
  }
  return next;
}

/** Weekly XP and decline. An away assignment can substitute for the XP and point spending. */
export function trainWeek(player: Player, facilities: PlacedFacility[], focus: TrainingFocus = 'balanced',
  byHand = false, options: { skipXp?: boolean; xpFactor?: number } = {}): Player {
  const declined = { ...player, stats: trainPlayer(player) };
  if (options.skipXp) return declined;
  return spendIfAuto(awardXp(declined, PROGRESSION.WEEKLY_XP * injuryMult(player) * (options.xpFactor ?? 1), facilities), focus, byHand);
}

// A place on the sheet guarantees the base XP. A preview leaves out
// performance bonuses that depend on the result.
export function awardAppearanceXp(p: Player, starter: boolean, facilities: PlacedFacility[], focus: TrainingFocus,
  byHand: boolean, performanceXp = 0): Player {
  const base = starter ? PROGRESSION.STARTER_XP : PROGRESSION.BENCH_XP;
  return spendIfAuto(awardXp(p,base + performanceXp,facilities),focus,byHand);
}

/** Match XP uses the sheets and box score, never the simulation RNG. */
/** XP for what a man did in the match, before his multipliers: points, rebounds and assists, and player of the match. */
export function performanceXp(result: MatchResult, own: TeamSheet, id: string, assistantCoach = false): number {
  const tally = foldBox(result.players, own).get(id);
  const potm = playerOfTheMatch(result);
  return (assistantCoach ? PROGRESSION.ASSISTANT_COACH_MULT : 1) * (Math.floor((tally?.points ?? 0) / 5) * PROGRESSION.SCORING_XP
    + Math.floor(((tally?.rebounds ?? 0) + (tally?.assists ?? 0)) / 5) * PROGRESSION.PLAY_XP
    + (potm && potm.teamId === own.clubId && potm.playerId === id ? PROGRESSION.POTM_XP : 0));
}

export function applyMatchXp(squad: readonly Player[], own: TeamSheet, result: MatchResult,
  facilities: PlacedFacility[], focus: TrainingFocus = 'balanced', byHand = false, assistantCoach = false): Player[] {
  const starters = new Set((own.roster ?? []).map(p => p.id));
  const bench = new Set((own.bench ?? []).map(p => p.id));
  return squad.map(p => {
    if (!starters.has(p.id) && !bench.has(p.id)) return p;
    return awardAppearanceXp(p,starters.has(p.id),facilities,focus,byHand,performanceXp(result, own, p.id, assistantCoach));
  });
}

/** The lesson preview and this week's actual deduction use the same award. */
export function lessonXp(s: GameState, pupil: Player): number {
  return adjustedXp(pupil, PROGRESSION.WEEKLY_XP, xpBonusFacilities(s));
}

/** All eligible pupils share one age bracket in League, with no facility bonus.
 * Workhorse can change between sessions and Young Gun can age out. Check
 * possible awards without assuming today's traits were held at the time. */
export function plausibleLessonXp(xp: number, sessions: 1 | 2): boolean {
  const rates = ([0,1,2,3] as const).flatMap(level => {
    const work = level ? withTrait([], 'workhorse', level) : [];
    return [work, withTrait(work,'youngGun')].map(traits =>
      adjustedXp({age:LESSON_MAX_PUPIL_AGE,traits}, PROGRESSION.WEEKLY_XP, []));
  });
  return sessions === 1 ? rates.includes(xp) : rates.some(a => rates.some(b => a + b === xp));
}

/** Apply the actual awards in order. Combining fractional XP before adding it
 * to the bank can round across a level boundary that two weeks would miss. */
export function lessonPrice(s: GameState, pupil: Player) {
  const weeklyXp = lessonXp(s,pupil);
  const facilities = xpBonusFacilities(s);
  const first = awardXp(pupil,PROGRESSION.WEEKLY_XP,facilities);
  const second = awardXp(first,PROGRESSION.WEEKLY_XP,facilities);
  return {weeklyXp, totalXp:weeklyXp * 2, level:pupil.level ?? 1, ordinaryLevel:second.level!};
}

export const xpText = (xp: number) => String(+xp.toFixed(3));

/** Return only the pupil whose normal award this owned training tick replaces. */
function lessonPupil(s: GameState, away: ReadonlySet<string>): string | undefined {
  const run = s.miniMissions.active;
  if (run?.terms.kind !== 'veteranMentor') return;
  const unavailable = run.terms.people.find(({id}) => {
    const p = s.squad.find(player => player.id === id);
    return !p || p.junior || p.departed || !isSelectable(p, away);
  });
  if (unavailable) {
    recordLeagueMiniMissionTick(s, miniMissionTickFact(run, elapsedInterval(s), 'training', 'pause',
      `${unavailable.name} could not train this week.`));
    return;
  }
  const pupil = s.squad.find(p => p.id === run.terms.people[1]!.id)!;
  const xp = lessonXp(s, pupil);
  const fact = miniMissionTickFact(run, elapsedInterval(s), 'training', 'lesson', `${pupil.name} gave up ${xpText(xp)} XP for the lesson.`);
  return recordLeagueMiniMissionTick(s, { ...fact, xp }) ? pupil.id : undefined;
}

// The pre-match forecast uses the same training as the live hook. Only the
// live interval can record a lesson and replace a pupil's weekly award.
export function trainedSquad(state: GameState, away: ReadonlySet<string>, pupilId?: string): Player[] {
  const facilities = xpBonusFacilities(state);
  const manual = spendsPointsMyself(state);
  const playing = classicMen(state);
  return state.squad.map(p => trainWeek(p, facilities, state.training?.focus ?? 'balanced', manual, {
    skipXp: away.has(p.id) || playing.has(p.id) || p.id === pupilId,
    xpFactor: 1,
  }));
}

/** Weekly hook (10), before injury recovery (20). */
export function applyTraining(state: GameState): GameState {
  const away = new Set([...awayPlayerIds(state), ...classicMen(state)]);
  const pupil = lessonPupil(state,away);
  const squad = trainedSquad(state,away,pupil);
  const record = state.miniMissions.conditioning?.find(c => !c.training && c.season === state.season);
  if (record && !away.has(record.player.id) && pupil !== record.player.id) {
    const p = state.squad.find(player => player.id === record.player.id);
    const level = traitLevel(p?.traits,'workhorse');
    // Use the pre-recovery injury and the exact award, before any match XP.
    if (p && level) recordConditioningTraining(state,{...record,training:{
      week:state.week,level,youngGun:hasTrait(p.traits,'youngGun'),injured:p.injuredWeeks > 0,
      xp:adjustedXp(p,PROGRESSION.WEEKLY_XP * injuryMult(p),xpBonusFacilities(state)),
    }});
  }
  setState({squad});
  return getState();
}

/**
 * Tick hook order 20: decrement injuredWeeks for injured players.
 * Base recovery = 1 week/tick. A built medicalBay adds its `level` extra weeks;
 * a built physioCentre adds 1 extra. Deterministic (no RNG).
 * injuredWeeks = max(0, injuredWeeks − recovery).
 */
export function injuryRecoveryPerWeek(facilities: readonly PlacedFacility[]): number {
  const medicalBay = facilities.find(f => f.defId === 'medicalBay');
  const physio = facilities.some(f => f.defId === 'physioCentre');
  return 1 + (medicalBay?.level ?? 0) + Number(physio);
}

/** Week advances until a player `injuredWeeks` out is fit, at today's recovery (0 when fit). */
export function weeksUntilFit(injuredWeeks: number, facilities: readonly PlacedFacility[]): number {
  return injuredWeeks <= 0 ? 0 : Math.ceil(injuredWeeks / injuryRecoveryPerWeek(facilities));
}

export function recoveryTape(state: GameState, playerId: string) {
  const worn = wornGear(state, playerId);
  return worn?.wornIn === true && worn.item.id === 'strappingTape' ? worn.item : null;
}

/** The same deterministic recovery runs before kickoff and in the selection forecast. */
export function injuryTick(state: GameState, p: Player, recovery: number) {
  const tape = recoveryTape(state, p.id) ?? undefined;
  return { injuredWeeks: Math.max(0, p.injuredWeeks - recovery - Number(!!tape)), tape };
}

export function recoveredSquad(state: GameState, players = state.squad) {
  const gearNews: string[] = [];
  if (!players.some(p => p.injuredWeeks > 0)) return { squad:players, gearNews };
  const recovery = injuryRecoveryPerWeek(state.facilities);
  const squad = players.map((p) => {
    if (p.injuredWeeks <= 0) return p;
    const { injuredWeeks, tape } = injuryTick(state, p, recovery);
    if (tape && p.injuredWeeks > recovery) gearNews.push(`${tape.name} got ${p.name} a week back.`);
    return { ...p, injuredWeeks };
  });
  return { squad, gearNews };
}

export function applyInjuries(state: GameState): GameState {
  const { squad, gearNews } = recoveredSquad(state);
  if (squad !== state.squad) setState({ squad });
  if (getState().squad === squad) {
    for (const text of gearNews) bus.emit('ui:notify', { text, kind: 'info', from: 'coach' });
  }
  return getState();
}

/**
 * Install the training-system tick hooks (order 10 + 20). Called explicitly by
 * the orchestrator (main.ts) — importing this module has no side effects.
 * Hooks read/write the live store via getState/setState.
 */
export function registerTrainingSystem(): void {
  registerTickHook('training', TICK_ORDER.training, () => {
    applyTraining(getState());
  }, { trials: true });
  registerTickHook('injuries', TICK_ORDER.injuries, () => {
    applyInjuries(getState());
  }, { trials: true });
}
