// src/match/balance/measure.ts — play one cell of an experiment (a variant on
// a scenario) over its seeds, headless, and count what happened per match.
// By default each seed is a whole match (two 2:30 halves to full time); a plan
// or scenario can ask for a single stretch of N minutes instead, whose counts
// are scaled to MATCH_MINUTES (the configured default match length). Historical
// §7 target bands were calibrated on 14-minute matches; compare units explicitly.
// A side is a flat squad, a league club's generated roster, or (N12.2) a squad
// built the way the game builds it, a new one every seed.
import type { RosterEntry, TeamSheet } from '../../sim/events';
import { LEAGUE, ON_FIELD, difficultyMultipliers } from '../../config';
import { createNewGame, type Player } from '../../core/state';
import { generatePlayerAround, overallRating } from '../../data/player';
import { makeRng } from '../../utils/rng';
import { autoPick, resolveLineup } from '../../systems/lineup';
import { generateRivalSquad, hashString, squadStrength } from '../../systems/rivals';
import { rivalMatchSheet } from '../../systems/matchday';
import { teamSheetFromSquad, withMatchStatBoost, withWeeklyFatigue } from '../league/sheets';
import { rivalEdge, type DifficultyEdge } from '../league/spread';
import { FIELD_WIDTH } from '../core/field';
import { FULLBACK, FIVE_EIGHTH } from '../league/roles';
import { TICK_S } from '../core/engine';
import { BOMB_TAKEOFF_LEAD, type Side, type SimEvent } from '../core/snapshot';
import { LEGS_ENERGY } from '../league/fatigue';
import { LiveSim, type LiveOptions, type PlanInput } from '../league/live';
import { aiCoachSides, type CallInput } from '../league/calls';
import { NINES, fullMatch, type MatchLength } from '../league/rules';
import { DEFAULT_TACTICS } from '../league/presets';
import { GOAL_LINE_STAND, STAND_OUTCOMES, type StandOutcome } from '../league/goalLineStand';
import { withMorale } from '../../data/morale';
import { applyTuning, BALANCE_FIXTURE } from '../league/tuning';
import type { ScuffleRecord } from '../league/scuffle';
import type { TapOrigin } from '../league/touch';
import { labSheet, starTraits } from '../lab/sheets';
import { breakCover } from '../view/lineBreak';
import { POSITION_GROUPS, type ScenarioSpec, type SideSpec } from './plan';
import { stat, type Stat } from './stats';
import type { Cell } from './sweep';
import { KickReturns, kickReturnStats, type KickReturnStats } from './kickReturns';
import { FLOW, FirstReceivers, LAST_TACKLES, ORIGINS, PlayWatch, RECEIVERS, ScoreLine, TERRITORY, Territory, TapWatch, emptyTapSamples, type TapSamples, type FlowKey, type LastTackleKey, type OriginKey, type ReceiverKey, type TerritoryKey } from './watch';

import { measureDraftPlays, type DraftSample, type prepareDraftTrial } from './cardWeekDraft';

type DraftFixture = Awaited<ReturnType<typeof prepareDraftTrial>>;

type DartSample = { attempts: number; chosen: number };
type DartGroup = 'all' | 'fresh' | 'tired' | 'mixed' | 'unmarked';
const DART_GROUPS: readonly DartGroup[] = ['all', 'fresh', 'tired', 'mixed', 'unmarked'];
type DartStats = Record<DartGroup, DartSample & { rate: Stat }>;
type BreakRunCounts = { fullbackClose: number; fullbackFirst: number; clearRun10: number };
type BreakRun = { carrier: number; catchTick: number; x: number; dir: 1 | -1; fullback: number; reachedTen: boolean };

/** Exact fit fixtures belong to the headless harness, never the live game or saved sheets. */
export class BalanceSim extends LiveSim {
  cleanBreaks = 0;
  readonly breakRuns: BreakRunCounts = { fullbackClose: 0, fullbackFirst: 0, clearRun10: 0 };
  private breakRun: BreakRun | null = null;

  /** Classify the break at the viewer's snapshot and follow the runner until
   * the first defender engages, the runner passes, or play stops. */
  observeBreaks(keepRuns: boolean): void {
    const run = this.breakRun;
    if (run) {
      const runner = this.players[run.carrier]!;
      const contact = this.events.find((e) => e.contact?.carrier.who === runner.key)?.contact?.defenders[0];
      const step = this.events.find((e) => e.kind === 'step' && e.duel?.winner.who === runner.key)?.duel?.loser;
      const engager = contact ?? step;
      const fullback = this.players[run.fullback]!;
      const tackle = this.phase.kind === 'tackle' ? this.phase : null;
      if (engager || tackle) {
        const fullbackFirst = engager
          ? engager.side === fullback.side && engager.slot === fullback.slot
          : tackle?.tackler === run.fullback;
        if (fullbackFirst) this.breakRuns.fullbackFirst++;
        this.breakRun = null;
      } else if (this.holderIndex !== run.carrier || runner.catchTick !== run.catchTick || this.phase.kind !== 'play') {
        this.breakRun = null;
      } else if (!run.reachedTen && (runner.body.pos.x - run.x) * run.dir >= 10) {
        run.reachedTen = true;
        this.breakRuns.clearRun10++;
      }
    }

    const event = this.events.find((e) => e.kind === 'line-break');
    if (!event) return;
    const cover = breakCover(event, this.snapshot());
    if (cover?.length === 0) this.cleanBreaks++;
    const carrier = this.holder();
    if (!keepRuns || !carrier) return;
    const fullback = this.fullback(carrier.side === 'home' ? 'away' : 'home');
    if (cover?.some((p) => p.slot === fullback.slot)) this.breakRuns.fullbackClose++;
    this.breakRun = { carrier: this.holderIndex, catchTick: carrier.catchTick, x: carrier.body.pos.x,
      dir: this.possessionDirection, fullback: this.indexOf(fullback), reachedTen: false };
  }

  readonly darts: Record<DartGroup, DartSample> = {
    all: { attempts: 0, chosen: 0 },
    fresh: { attempts: 0, chosen: 0 },
    tired: { attempts: 0, chosen: 0 },
    mixed: { attempts: 0, chosen: 0 },
    unmarked: { attempts: 0, chosen: 0 },
  };

  protected override onDartChoice(dart: boolean, markerTiredness: number | null): void {
    const group = markerTiredness === null ? 'unmarked'
      : markerTiredness === 0 ? 'fresh'
        : markerTiredness >= 0.5 ? 'tired' : 'mixed';
    for (const sample of [this.darts.all, this.darts[group]]) {
      sample.attempts++;
      if (dart) sample.chosen++;
    }
  }

  bombDuels = 0;
  crossFieldDuels = 0;

  /** Count a two-player jump once, at take-off, including catches the defence wins cleanly. */
  protected override watchHighCatch(): void {
    super.watchHighCatch();
    const jump = this.visualHighCatch;
    if (this.kickoffUp || !jump || jump.arrivesTick !== this.tick + BOMB_TAKEOFF_LEAD || jump.players.length !== 2) return;
    if (this.kickInAir === 'bomb') this.bombDuels++;
    if (this.kickInAir === 'cross-field') this.crossFieldDuels++;
  }

  tapWatch?: TapWatch;

  protected override onTapStarted(origin: TapOrigin, quick: boolean, side: Side, x: number, dir: 1 | -1): void {
    this.tapWatch?.start(this.tick, origin, quick, side, x, dir);
  }

  /** Regulation match clock within the current half. */
  get halfSeconds(): number | null {
    return this.golden ? null : this.clockTicks * TICK_S;
  }

  constructor(home: TeamSheet, away: TeamSheet, seed: number, options: LiveOptions = {},
    fits: Record<Side, SideSpec['fit']> = { home: undefined, away: undefined }) {
    super(home, away, seed, options);
    let changed = false;
    for (const side of ['home', 'away'] as const) {
      if (!fits[side] || !Object.keys(fits[side]).length) continue;
      this.squadFit[side] = { ...this.squadFit[side], ...fits[side] };
      this.tightFit[side] = this.squadFit[side].grind;
      this.refreshPlanFit(side);
      changed = true;
    }
    // Re-place the opening sides with their fixture fits before the first tick.
    // setForKickoff reads the existing receiver and consumes no random draw.
    if (changed) this.setForKickoff(this.firstReceiver === 'home' ? 'away' : 'home');
  }

  // Read-only views for the watchability counts (#648); they touch nothing in the sim.
  /** The play now (or about to be) the one on the set's last tackle. */
  get lastTackleUp(): boolean {
    return this.lastPlay;
  }
  /** Index of the man holding the ball, -1 when it is loose or in the air. */
  get holderIndex(): number {
    return this.ball.kind === 'held' ? this.ball.by : -1;
  }
  /** The ball's x along the pitch. */
  get ballX(): number {
    return this.ballPos().x;
  }
  /** Metres from the ball to the line the side with it is attacking (#650). */
  get toGo(): number {
    return this.toLineFor(this.attacking, this.ballPos());
  }

  /** Count the actual boot, even when an interchange reuses the shirt. */
  get kickerKey(): string {
    return this.players[this.lastKicker]!.key;
  }

  get kickTargetY(): number {
    if (this.ball.kind !== 'flight') throw new Error('Expected a kick in flight');
    return this.ball.to.y;
  }

  get aimedKick(): boolean {
    return this.kickFrom?.aim !== undefined;
  }

  get directKickCatch(): boolean {
    return this.holder()?.aerialCatchTick === this.tick;
  }

  get possessionDirection(): 1 | -1 {
    return this.dirOf(this.attacking);
  }
}

/** A full match: two halves. Stretches scale their counts up to this. */
export const MATCH_MINUTES = 2 * NINES.halfMinutes;
const POSITIONS = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'] as const;
const BENCH_POSITIONS = ['prop', 'second-row', 'centre', 'halfback'] as const;

/** Count metrics, per match (or per MATCH_MINUTES of a shorter stretch). */
export const COUNTS = [
  'tackles', 'bigHits', 'busts', 'lateBusts', 'fends', 'steps', 'breaks', 'offloads', 'errors', 'kicks', 'tries',
  'intercepts', 'strips', 'quickPtb', 'slowPtb', 'gassed', 'wrestles', 'held1', 'held2', 'held3',
  'runDowns', 'blown', 'subs', 'goals', 'goalMisses', 'fieldGoals', 'fgMisses', 'chargeDowns', 'bonusTries',
  'touchFinds', 'fortyTwenties', 'onTheFull', 'bundled', 'deadBalls', 'dropOuts', 'kickMetres',
  'penalties', 'penaltiesWaived', 'sixAgains', 'penaltyGoals', 'penGoalMisses', 'offsides', 'highShots', 'penTaps', 'penTouch', 'penShots', 'penConcededHome', 'penConcededAway',
  'lostInContact', 'injuries', 'lineBreaks', 'cleanBreaks', 'coachCalls', 'callsPaid', 'completion',
  'scuffles', 'sinBins', 'shortMin', 'binSwing', 'points', 'margin', 'homeMargin', 'goldenPoint', 'goldenPointWon', 'draws', 'possession',
  'bombs', 'bombsWon', 'bombsSpilled', 'grubbers', 'grubberTries', 'grubberRepeats', 'grubberDropouts', 'grubberTurnovers', 'kickTries',
  'stands', 'savesOrHolds', 'bombLeft', 'bombRight', 'bombDuels', 'crossFieldDuels', 'fiveEighthKicks', 'fullbackKicks', 'multiKickerSides',
  'kickingPlayers', 'sidesWithTwoKicks', 'bothSidesShared',
  'lastLong', 'lastBomb', 'lastCross', 'lastChip', 'lastGrubber', 'ankleTaps',
  'scrambles', 'heldUp', 'heldUpMatches', 'trySavers', 'coverMisses', 'dummyPasses', 'dummyBites', 'dummyBreaks', 'dummyTries',
  'lapses', 'lapsesCaught', 'lapseBreaks', 'lapseTries',
  'scrumsKnockOn', 'scrumsForwardPass', 'scrumRetains', 'scrumSteals', 'elapsedSeconds',
  'specials', 'specialsCameOff',
] as const;
export type CountKey = (typeof COUNTS)[number];

/** Event counts attributed to the side named by each event, plus its score. */
export const SIDE_COUNTS = ['offloads', 'busts', 'lineBreaks', 'tries', 'kicks', 'steps', 'errors', 'bombs', 'bombsWon', 'grubbers', 'grubberTries', 'pointsFor', 'pointsAgainst'] as const;
export type SideCountKey = (typeof SIDE_COUNTS)[number];
type SideCounts = Record<SideCountKey, number>;

/**
 * Watchability (#648), per match (counts scaled like COUNTS, shares and margins not):
 * lead changes and late margins, how tries came about, what last tackles were.
 * The origins and last tackles are per-match counts; the report turns them into shares.
 */
export interface WatchStats {
  flow: Record<FlowKey, Stat>;
  origins: Record<OriginKey, Stat>;
  lastTackles: Record<LastTackleKey, Stat>;
  /** Absent in results written before #656. */
  markerDarts?: DartStats;
  /** Line breaks in equal windows at the start and end of regulation halves (#656). */
  breakWindows?: { early: Stat; late: Stat };
  /** Absent in results written before #649. */
  receivers?: Record<ReceiverKey, Stat>;
  /** Absent in results written before #650. */
  territory?: Record<TerritoryKey, Stat>;
  /** Absent in results written before #660. */
  kickReturns?: KickReturnStats;
  /** Absent in results written before #803. Pooled counts and total metres in the written orientation. */
  taps?: TapSamples;
}

export interface MatchSample extends BreakRunCounts, Record<FlowKey, number> {
  seed: number;
  flipped: boolean;
  cleanBreaks: number;
  lineBreaks: number;
  tries: number;
  points: number;
  homeMargin: number;
  offloads: number;
}

export interface CellResult {
  cardWeekDraft?: { info: DraftFixture['info']; conditions?: string; samples: DraftSample[] };
  variant: string;
  scenario: string;
  tuning: Record<string, number>;
  seeds: number;
  minutes: number;
  counts: Record<CountKey, Stat>;
  /** Raw totals for each seed and fixture orientation. */
  matchSamples?: MatchSample[];
  /** Mean wrestle length, seconds. */
  wrestleSecs: number;
  /** Home side's share of matches won / drawn on points, in the matchup as written. */
  homeWin: number;
  draw: number;
  /**
   * Win rate of the scenario's tracked side (N13). With `bothWays` it pools the
   * written matchup and the same seed with the sides swapped, so a preset's
   * rate is not just its home rate. Absent when the scenario tracks nobody.
   */
  trackedWin?: number;
  /** First starting winger on the written home side, over tracked matches. */
  winger?: { tries: Stat; lineBreaks: Stat };
  /** Wins + half draws, with the sample standard error over matches (both orientations when requested). */
  pointsShare?: Stat;
  trackedCounts?: Record<SideCountKey, Stat>;
  opponentCounts?: Record<SideCountKey, Stat>;
  trackedDraw?: number;
  /** Matches the tracked rate is over (twice `seeds` when the scenario plays both ways). */
  trackedSeeds?: number;
  /** Average legs (0..1) per side at each 3-minute mark of the match clock. */
  legs: { minute: number; home: number; away: number }[];
  /** Squad-built sides (N12.2): each one's best nine (mean overall, the soak's rating), averaged over the seeds. */
  nine?: { home?: number; away?: number };
  /** Raw repeat-set passages and qualifying starts in the written orientation (#657). Absent when off or unmeasured. */
  goalLine?: { minSets?: number; starts: number; matches: number; outcomes: Record<StandOutcome, number>; unfinished: number };
  /** Whether the tracked starter was injured on each seed in the written orientation. */
  weeklyFatigue?: Partial<Record<Side, { position: string; points: number; compareWith?: string; hurt: boolean[] }>>;
  /** Wall-clock seconds this cell took. */
  ms: number;
  /** Absent in results written before #648: read as not measured, never as zero. Last in the line so the older fields keep their place. */
  watch?: WatchStats;
}

/** Overrides belong to the harness's sheets, never to the game's stored squad. */
function positionEntry(entry: RosterEntry, spec: SideSpec): RosterEntry {
  if (!spec.positionStats && !spec.positionTraits) return entry;
  const group = Object.entries(POSITION_GROUPS).find(([, positions]) => (positions as readonly string[]).includes(entry.position))?.[0] as keyof typeof POSITION_GROUPS | undefined;
  const out = spec.positionStats ? { ...entry, stats: { ...entry.stats!, ...(group ? spec.positionStats?.[group] : {}), ...spec.positionStats?.[entry.position] } } : entry;
  const given = spec.positionTraits?.[entry.position] ?? (group ? spec.positionTraits?.[group] : undefined);
  if (!given) return out;
  // A given trait replaces his own of the same id.
  return { ...out, traits: [...(out.traits ?? []).filter((t) => !given.some((g) => g.id === t.id)), ...given.map((t) => ({ ...t }))] };
}

/** A team sheet for one side of a scenario. */
export function sideSheet(id: string, spec: SideSpec): TeamSheet {
  const tactics = { ...DEFAULT_TACTICS, ...(spec.tactics ?? {}) };
  const bench = spec.bench ?? 4;
  const rotation = spec.rotation ?? 'standard';
  const plays = spec.plays?.length ? { plays: [...spec.plays] } : {};
  if (spec.club) {
    const s = labSheet(spec.club, spec.traits ?? 'gen', spec.tactics ?? {});
    return { ...s, clubId: `${s.clubId}:${id}`, ...(s.roster ? { roster: s.roster.map((r) => positionEntry(r, spec)) } : {}), bench: (s.bench ?? []).slice(0, bench).map((r) => positionEntry(r, spec)), rotation, ...plays };
  }
  const r = spec.rating ?? 60;
  const entry = (position: RosterEntry['position'], name: string, key: string): RosterEntry => {
    const e: RosterEntry = { name, position, stats: { speed: r, strength: r, stamina: r, handling: r, kicking: r, footyIQ: r, ...(spec.stats ?? {}) } };
    if (spec.traits === 'stars') e.traits = starTraits(position, key);
    return positionEntry(e, spec);
  };
  const roster = POSITIONS.map((position, i) => entry(position, `${id} ${position} ${i}`, `${id}:${i}`));
  const reserves = BENCH_POSITIONS.slice(0, bench).map((position, i) => entry(position, `${id} bench ${position} ${i}`, `${id}:bench:${i}`));
  return { clubId: id, name: id, attack: r, defense: r, kicking: r, fitness: r, colors: ['#111', '#eee'], roster, bench: reserves, rotation, tactics, ...plays };
}

/** Mean overall of a squad's best nine: the soak's rating for the player's club, and a rival's strength before rounding (systems/rivals.ts). */
export function bestNine(squad: readonly Player[]): number {
  const best = squad.map(overallRating).sort((a, b) => b - a).slice(0, ON_FIELD);
  return best.reduce((a, b) => a + b, 0) / best.length;
}

/** How many rival squads a styled side may draw before the plan is called impossible. */
const STYLE_DRAWS = 500;

/**
 * A squad-built side for one squad seed (N12.2) and its best nine, built as
 * matchday.ts builds the two sides of the player's match: a new game's squad
 * through its opening lineup (resolveLineup and teamSheetFromSquad), or a
 * rival's generated squad as matchday's rivalMatchSheet fields it (his coach's
 * auto-pick and the style his nine gives him, N11). A rival with no `rating` is
 * built at `level`. Note: a `player` squad is a whole new game,
 * so the module's game state is that game afterwards (the soak does the same).
 */
export function squadSide(id: string, spec: SideSpec, seed: number, level: number = LEAGUE.MEAN): { sheet: TeamSheet; nine: number } {
  let squad: Player[];
  let sheet: TeamSheet;
  if (spec.squad === 'player') {
    const game = createNewGame(id, seed, { difficulty: spec.difficulty });
    squad = game.squad;
    let lineup = game.lineup;
    if (spec.noStar) {
      // The same squad with its star(s) swapped for a first-grader at his position, and the opening pick made again.
      const target = LEAGUE.START_FIRST_GRADE + difficultyMultipliers(spec.difficulty).startRating;
      const stars = new Set([...squad].sort((a, b) => overallRating(b) - overallRating(a)).slice(0, LEAGUE.START_STARS).map((p) => p.id));
      const rng = makeRng(seed ^ 0x5eed);
      squad = squad.map((p) => (stars.has(p.id) ? generatePlayerAround(rng, target, { position: p.position }) : p));
      lineup = autoPick(squad);
    }
    sheet = teamSheetFromSquad(squad, id, id, ['#111', '#eee'], resolveLineup(lineup, squad));
  } else {
    const strength = Math.round(spec.rating ?? level);
    // With a style, the first of this seed's draws whose nine reads as it (#322).
    for (let draw = 0; ; draw++) {
      squad = generateRivalSquad({ id: 'rival', strength }, draw === 0 ? seed : (hashString(`style:${draw}`) ^ seed) >>> 0);
      sheet = rivalMatchSheet({ id, name: id, colors: ['#111', '#eee'], strength: squadStrength(squad), squad });
      if (!spec.style || sheet.tactics?.attack === spec.style) break;
      if (draw >= STYLE_DRAWS) throw new Error(`no ${spec.style} rival squad in ${STYLE_DRAWS} draws at strength ${strength}`);
    }
  }
  const traits = (r: RosterEntry, key: string): RosterEntry => {
    if (!spec.traits || spec.traits === 'gen') return r;
    const { traits: _drop, ...rest } = r;
    return spec.traits === 'stars' ? { ...rest, traits: starTraits(r.position, key) } : rest;
  };
  sheet = {
    ...sheet,
    roster: (sheet.roster ?? []).map((r, i) => positionEntry(traits(r, `${id}:${i}`), spec)),
    bench: (sheet.bench ?? []).slice(0, spec.bench ?? 4).map((r, i) => positionEntry(traits(r, `${id}:bench:${i}`), spec)),
    ...(spec.rotation ? { rotation: spec.rotation } : {}),
    ...(spec.tactics ? { tactics: { ...DEFAULT_TACTICS, ...(sheet.tactics ?? {}), ...spec.tactics } } : {}),
    ...(spec.plays?.length ? { plays: [...spec.plays] } : {}),
  };
  return { sheet, nine: bestNine(squad) };
}

/** The squad seed for a scenario's n-th squad of a kind on a match seed: the same squads whichever end they play, so a swapped scenario meets the same pair. */
const squadSeed = (kind: string, n: number, seed: number): number => (hashString(`squad:${kind}:${n}`) ^ Math.imul(seed >>> 0, 2654435761)) >>> 0;

/** Injury IDs stay stable between a fatigue scenario and its zero-fatigue control. */
const fatiguePlayerId = (sheet: TeamSheet): string => `${sheet.clubId}:weekly-fatigue`;

function fatigueSheet(sheet: TeamSheet, spec: SideSpec): TeamSheet {
  const fatigue = spec.weeklyFatigue;
  if (!fatigue) return sheet;
  const index = sheet.roster?.findIndex(p => p.position === fatigue.position) ?? -1;
  if (index < 0) throw new Error(`No ${fatigue.position} in ${sheet.name}'s starting nine`);
  const roster = [...sheet.roster!];
  roster[index] = withWeeklyFatigue({
    ...roster[index]!, id: roster[index]!.id ?? fatiguePlayerId(sheet),
    ...(fatigue.injuryRisk === undefined ? {} : { injuryRisk: fatigue.injuryRisk }),
  }, fatigue.points);
  return { ...sheet, roster };
}

/**
 * Both sides of a scenario for one match seed. Flat and club sides are the same
 * every seed; squad-built ones are new each seed, a levelled rival (no `rating`)
 * built after the other side, at its best nine.
 */
export function scenarioSides(home: SideSpec, away: SideSpec, seed: number): { home: TeamSheet; away: TeamSheet; nine: { home?: number; away?: number } } {
  const levelled = (s: SideSpec): boolean => s.squad === 'rival' && s.rating === undefined;
  const build = (id: string, spec: SideSpec, n: number, level?: number): { sheet: TeamSheet; nine?: number } =>
    spec.squad ? squadSide(id, spec, squadSeed(spec.squad, n, seed), level) : { sheet: sideSheet(id, spec) };
  const awayN = home.squad !== undefined && home.squad === away.squad ? 1 : 0;
  let h: { sheet: TeamSheet; nine?: number };
  let a: { sheet: TeamSheet; nine?: number };
  if (levelled(home) && !levelled(away)) {
    a = build('A', away, awayN);
    h = build('H', home, 0, a.nine);
  } else {
    h = build('H', home, 0);
    a = build('A', away, awayN, h.nine);
  }
  if (BALANCE_FIXTURE.wingerSpeed && h.sheet.roster) {
    const roster = [...h.sheet.roster];
    const winger = roster.findIndex(entry => entry.position === 'winger');
    if (winger >= 0) {
      roster[winger] = withMatchStatBoost(roster[winger]!, 'speed', BALANCE_FIXTURE.wingerSpeed);
      h.sheet = { ...h.sheet, roster };
    }
  }
  return {
    home: withMorale(fatigueSheet(h.sheet, home), () => home.morale),
    away: withMorale(fatigueSheet(a.sheet, away), () => away.morale),
    nine: { ...(h.nine !== undefined ? { home: h.nine } : {}), ...(a.nine !== undefined ? { away: a.nine } : {}) },
  };
}

/** A side that is the rival of a player on a difficulty (`rivalOf`) plays with that difficulty's edge, as matchday.ts gives it (N12.2); read after the variant's knobs are on. */
export function scenarioEdge(home: SideSpec, away: SideSpec): DifficultyEdge | undefined {
  if (home.rivalOf) return rivalEdge('home', home.rivalOf);
  return away.rivalOf ? rivalEdge('away', away.rivalOf) : undefined;
}

/** A try this soon after his side's kick came from it (12 s). */
const KICK_TRY_TICKS = 240;
/** A line break or try by the same man this soon after his dummy came from it (2 s, then 4 s). */
const DUMMY_BREAK_TICKS = 40;
const DUMMY_TRY_TICKS = 80;

/** What ends a kick return or a play with a ball-watching lapse (#1203): a tackle, a turnover, a kick or a stoppage. */
const PLAY_ENDS: ReadonlySet<string> = new Set([
  'tackle', 'big-hit', 'held-up', 'error', 'drop', 'intercept', 'strip', 'kick', 'touch', 'dead-ball', 'on-full', 'penalty',
  'handover', 'set-start', 'scrum', 'half-time', 'full-time', 'golden-point', 'lapse',
]);

const LATE = (e: SimEvent): boolean => e.kind === 'break-tackle' && e.detail === 'wrestle';

/** Per-match counts from one match's events. */
export function countEvents(es: readonly SimEvent[], side?: Side): Record<CountKey, number> {
  const counts = Object.fromEntries(COUNTS.map((k) => [k, 0])) as Record<CountKey, number>;
  // The kick in play (#99 close-out): a try by the kicking side within KICK_TRY_TICKS of its kick is a kick try.
  // A grubber's next act is one of: try, repeat set (the chase regathers), dropout, or turnover.
  let lastKick: { side: string | undefined; detail: string | undefined; tick: number } | null = null;
  let dummy: { side: string; slot: number; tick: number; broke: boolean; scored: boolean } | null = null;
  // A man caught ball-watching (#1203): the attack's line break or try in the same play, before the next tackle or stoppage.
  let lapse: { attack: Side; broke: boolean } | null = null;
  let grubber: { side: string; tick: number; ours: boolean; returned?: boolean } | null = null;
  const closeGrubber = (kind: 'grubberTries' | 'grubberRepeats' | 'grubberDropouts' | 'grubberTurnovers'): void => {
    if (!grubber) return;
    if (!side || grubber.side === side) counts[kind]++;
    grubber = null;
  };
  // Keep the whole event stream for kick context; discard other sides' own counts.
  // Filtering first can credit a regather after the opponent's next kick.
  const ignored = { ...counts };
  for (const [index, e] of es.entries()) {
    const c = !side || e.side === side ? counts : ignored;
    if (grubber?.returned && e.kind !== 'dead-ball' && PLAY_ENDS.has(e.kind)) {
      const next = es[index + 1];
      // A completed wrap and its in-goal ruling are emitted together.
      if (next?.tick !== e.tick || next.kind !== 'dead-ball' || next.detail !== 'held') closeGrubber('grubberTurnovers');
    }
    if (lapse && PLAY_ENDS.has(e.kind)) lapse = null;
    switch (e.kind) {
      case 'lapse':
        if (e.detail === 'caught') {
          c.lapsesCaught++;
          if (e.side) lapse = { attack: e.side === 'home' ? 'away' : 'home', broke: false };
        } else c.lapses++;
        break;
      case 'tackle':
        c.tackles++;
        if (e.detail === 'try-saver' || e.detail === 'ankle-tap') c.trySavers++;
        if (e.detail === 'ankle-tap') c.ankleTaps++;
        break;
      case 'cover-miss':
        c.coverMisses++;
        break;
      case 'big-hit':
        c.tackles++;
        c.bigHits++;
        break;
      case 'break-tackle':
        if (LATE(e)) c.lateBusts++;
        else c.busts++;
        c.breaks++;
        break;
      case 'fend':
        c.fends++;
        c.breaks++;
        break;
      case 'step':
        c.steps++;
        c.breaks++;
        break;
      case 'dummy-pass':
        c.dummyPasses++;
        if (e.detail === 'bite') c.dummyBites++;
        if (e.side !== undefined && e.slot !== undefined) dummy = { side: e.side, slot: e.slot, tick: e.tick, broke: false, scored: false };
        break;
      case 'offload':
        c.offloads++;
        break;
      case 'error':
      case 'drop':
        c.errors++;
        if (e.detail === 'contact') c.lostInContact++;
        if (e.kind === 'drop' && lastKick?.detail === 'bomb') c.bombsSpilled++;
        break;
      case 'injury':
        c.injuries++;
        break;
      case 'line-break':
        c.lineBreaks++;
        if (lapse && e.side === lapse.attack && !lapse.broke) {
          c.lapseBreaks++;
          lapse.broke = true;
        }
        if (dummy && e.side === dummy.side && e.slot === dummy.slot && e.tick - dummy.tick <= DUMMY_BREAK_TICKS && !dummy.broke) {
          c.dummyBreaks++;
          dummy.broke = true;
        }
        break;
      case 'coach-call':
        c.coachCalls++;
        break;
      // Specials (specials.md): each that fired (its card), however it was called, and each that came off.
      case 'special':
      case 'signature-play':
        c.specials++;
        break;
      case 'special-success':
      case 'signature-success':
        c.specialsCameOff++;
        break;
      case 'call-paid':
        c.callsPaid++;
        break;
      case 'kick':
        if (grubber) closeGrubber(grubber.ours ? 'grubberRepeats' : 'grubberTurnovers');
        c.kicks++;
        if (e.slot === FULLBACK) c.fullbackKicks++;
        if (e.slot === FIVE_EIGHTH) c.fiveEighthKicks++;
        if (e.detail === 'bomb') c.bombs++;
        else if (e.detail === 'grubber' && e.side) {
          c.grubbers++;
          grubber = { side: e.side, tick: e.tick, ours: false };
        }
        lastKick = { side: e.side, detail: e.detail, tick: e.tick };
        break;
      case 'kickoff':
        if (grubber) closeGrubber(grubber.ours ? 'grubberRepeats' : 'grubberTurnovers');
        lastKick = null;
        break;
      case 'regather':
        if (e.detail === 'scramble') c.scrambles++;
        if (lastKick?.detail === 'bomb') c.bombsWon++;
        if (grubber && e.side === grubber.side) grubber.ours = true;
        break;
      case 'set-start':
        // A loose ball both sides went for, and who came up with it (#99; a regather when it is the kicking side's in-goal race).
        if (e.detail === 'scramble') c.scrambles++;
        if (grubber && e.side) {
          if (e.side === grubber.side) grubber.ours = true;
          // Wait for the first tackle, which may force a drop-out in-goal.
          else grubber.returned = true;
        }
        break;
      case 'dead-ball':
        c.deadBalls++;
        if (grubber) closeGrubber(e.detail === 'drop-out' || e.detail === 'held' ? 'grubberDropouts' : 'grubberTurnovers');
        break;
      case 'try':
        c.tries++;
        if (lapse && e.side === lapse.attack) c.lapseTries++;
        lapse = null;
        if (dummy && e.side === dummy.side && e.slot === dummy.slot && e.tick - dummy.tick <= DUMMY_TRY_TICKS && !dummy.scored) {
          c.dummyTries++;
          dummy.scored = true;
        }
        if (e.detail === 'bonus') c.bonusTries++;
        if (lastKick && lastKick.side === e.side && e.tick - lastKick.tick <= KICK_TRY_TICKS) c.kickTries++;
        if (grubber && e.side === grubber.side && e.tick - grubber.tick <= KICK_TRY_TICKS) closeGrubber('grubberTries');
        else if (grubber) closeGrubber(grubber.ours ? 'grubberRepeats' : 'grubberTurnovers');
        lastKick = null;
        break;
      case 'intercept':
        c.intercepts++;
        break;
      case 'strip':
        c.strips++;
        break;
      case 'quick-ptb':
        c.quickPtb++;
        break;
      case 'slow-ptb':
        c.slowPtb++;
        break;
      case 'gassed':
        c.gassed++;
        break;
      case 'run-down':
        c.runDowns++;
        break;
      case 'held-up':
        c.heldUp++;
        break;
      case 'blown':
        c.blown++;
        break;
      case 'touch':
        if (e.detail === 'kick') c.touchFinds++;
        else if (e.detail === 'bundled') c.bundled++;
        if (grubber) closeGrubber('grubberTurnovers');
        break;
      case '40-20':
        c.fortyTwenties++;
        c.touchFinds++;
        if (grubber && e.side === grubber.side) grubber.ours = true;
        break;
      case 'on-full':
        c.onTheFull++;
        if (grubber) closeGrubber('grubberTurnovers');
        break;
      case 'half-time':
      case 'full-time':
        if (grubber) closeGrubber(grubber.ours ? 'grubberRepeats' : 'grubberTurnovers');
        if (e.kind === 'full-time' && e.detail === 'golden-point') c.goldenPointWon++;
        break;
      case 'golden-point':
        c.goldenPoint++;
        break;
      case 'drop-out':
        c.dropOuts++;
        break;
      case 'penalty':
        c.penalties++;
        if (e.detail === 'offside') c.offsides++;
        else if (e.detail === 'high') c.highShots++;
        if (e.side === 'home') c.penConcededHome++;
        else c.penConcededAway++;
        break;
      case 'advantage-over':
        if (!e.detail || e.detail === 'offside') c.penaltiesWaived++;
        break;
      case 'scrum':
        if (e.detail === 'knock-on') c.scrumsKnockOn++;
        if (e.detail === 'forward-pass') c.scrumsForwardPass++;
        break;
      case 'scrum-win':
        if (e.detail === 'retained') c.scrumRetains++;
        if (e.detail === 'steal') c.scrumSteals++;
        break;
      case 'penalty-choice':
        if (e.detail === 'tap') c.penTaps++;
        else if (e.detail === 'touch') c.penTouch++;
        else c.penShots++;
        break;
      case 'penalty-goal':
        if (e.detail === 'good') c.penaltyGoals++;
        else c.penGoalMisses++;
        break;
      case 'six-again':
        c.sixAgains++;
        break;
      case 'interchange':
        c.subs++;
        break;
      case 'scuffle': c.scuffles++; break;
      case 'sin-bin':
        c.sinBins++;
        break;
      case 'conversion':
        if (e.detail === 'good') c.goals++;
        else c.goalMisses++;
        break;
      case 'field-goal':
        if (e.detail === 'good') c.fieldGoals++;
        else c.fgMisses++;
        break;
      case 'charge-down':
        c.chargeDowns++;
        break;
      default:
        break;
    }
  }
  if (grubber) closeGrubber(grubber.ours ? 'grubberRepeats' : 'grubberTurnovers');
  return counts;
}

/** Points a scoring event is worth, by the side named on it. */
export function pointsOf(e: SimEvent): number {
  if (e.kind === 'try') return e.detail === 'bonus' ? 5 : 4;
  if (e.detail !== 'good') return 0;
  if (e.kind === 'conversion' || e.kind === 'penalty-goal') return 2;
  return e.kind === 'field-goal' ? 1 : 0;
}

/**
 * The sin bins' swing (#71), taken a tick at a time while exactly one side is a
 * man short: the minutes of match clock that lasted (`shortMin`) and the points
 * the full side scored minus the short side's over them (`binSwing`). Spells
 * with a man off on both sides count for neither. The swing per bin is
 * binSwing / shortMin × BIN.minutes.
 */
export class BinSwing {
  shortS = 0;
  swing = 0;
  private lastS = 0;
  /** After a tick: `short` names the side alone a man short (null otherwise), `matchS` the clock, `es` the tick's events. */
  tick(short: 'home' | 'away' | null, matchS: number, es: readonly SimEvent[]): void {
    if (short) {
      this.shortS += matchS - this.lastS;
      for (const e of es) {
        const pts = pointsOf(e);
        if (pts === 0 || !e.side) continue;
        this.swing += e.side === short ? -pts : pts;
      }
    }
    this.lastS = matchS;
  }
}

/** Pool every roll in the stratum and estimate uncertainty over matches. */
function dartStats(samples: BalanceSim['darts'][]): DartStats {
  const rows = DART_GROUPS.map(group => {
    const attempts = samples.reduce((total, s) => total + s[group].attempts, 0);
    const chosen = samples.reduce((total, s) => total + s[group].chosen, 0);
    const mean = attempts > 0 ? chosen / attempts : 0;
    const residual = stat(samples.map(s => s[group].chosen - mean * s[group].attempts));
    const se = attempts > 0 ? samples.length * residual.se / attempts : 0;
    return [group, { attempts, chosen, rate: { mean: 100 * mean, se: 100 * se } }];
  });
  return Object.fromEntries(rows) as DartStats;
}

/** No match comes near this many ticks; it only guards against one that never finishes. */
const MAX_TICKS = 100_000;

/**
 * Play one cell: apply its tuning, run every seed, put the knobs back. Whole
 * matches unless the scenario (or else the plan) gives `minutes`: then one
 * stretch of that long from a kick-off.
 */
export function measureCell(cell: Cell<ScenarioSpec>, seeds: number, planMinutes?: number, seedStart = 1, draft?: DraftFixture, keepSamples = false): CellResult {
  const t0 = Date.now();
  const stretch = cell.scenario.minutes ?? planMinutes;
  const restore = applyTuning(cell.variant.tuning ?? {});
  const fightsOff = cell.variant.tuning?.['scuffle.on'] === 0;
  try {
    const length: MatchLength = stretch ? { halves: 1, halfMinutes: stretch } : fullMatch();
    const minutes = length.halves * length.halfMinutes;
    const scale = MATCH_MINUTES / minutes;
    const legsAt = cell.scenario.legs === undefined ? 1 : typeof cell.scenario.legs === 'number' ? cell.scenario.legs : LEGS_ENERGY[cell.scenario.legs];
    // Flat and club sides once; squad-built sides (N12.2) a new pair every seed.
    const squads = cell.scenario.home.squad !== undefined || cell.scenario.away.squad !== undefined;
    const fixed = squads ? null : scenarioSides(cell.scenario.home, cell.scenario.away, seedStart);
    const trial = cell.scenario.cardWeekDraft;
    if (trial && (!draft || !fixed)) throw new Error('Prepare the Card Week draft fixture before measuring');
    if (fixed && draft) fixed.home = draft.sheet;
    const draftSamples: DraftSample[] = [];
    const nineSum = { home: 0, away: 0 };
    const edge = scenarioEdge(cell.scenario.home, cell.scenario.away);
    const perSeed: Record<CountKey, number>[] = [];
    const matchSamples: MatchSample[] = [];
    const trackedPerMatch: SideCounts[] = [];
    const wingerMatches: { tries: number; lineBreaks: number }[] = [];
    const opponentPerMatch: SideCounts[] = [];
    const shares: number[] = [];
    const dartChoices: BalanceSim['darts'][] = [];
    const breaksByMatch: { early: number; late: number }[] = [];
    const flowPerSeed: Record<FlowKey, number>[] = [];
    const originsPerSeed: Record<OriginKey, number>[] = [];
    const lastPerSeed: Record<LastTackleKey, number>[] = [];
    const receiversPerSeed: Record<ReceiverKey, number>[] = [];
    const territoryPerSeed: Record<TerritoryKey, number>[] = [];
    const returnsPerSeed: ReturnType<KickReturns['result']>[] = [];
    const tapSamples = emptyTapSamples();
    const goalLine = {
      // Revision 33 used a fixed third-set trigger. This file can be copied there for comparison.
      minSets: 'announceSet' in GOAL_LINE_STAND ? GOAL_LINE_STAND.announceSet : 3,
      starts: 0, matches: 0, unfinished: 0,
      outcomes: Object.fromEntries(STAND_OUTCOMES.map((outcome) => [outcome, 0])) as Record<StandOutcome, number>,
    };
    let wrestleTicks = 0;
    let wins = 0;
    let draws = 0;
    let trackedWins = 0;
    let trackedDraws = 0;
    let trackedN = 0;
    const legSum = new Map<number, { home: number; away: number }>();
    const fatigue: NonNullable<CellResult['weeklyFatigue']> = {};
    for (const side of ['home', 'away'] as const) {
      const target = cell.scenario[side].weeklyFatigue;
      if (target) fatigue[side] = {
        position: target.position, points: target.points, hurt: [],
        ...(target.compareWith ? { compareWith: target.compareWith } : {}),
      };
    }
    const track = cell.scenario.track;
    const bothWays = cell.scenario.bothWays === true;
    const flipSide = (side: 'home' | 'away'): 'home' | 'away' => (side === 'home' ? 'away' : 'home');
    /**
     * One match. `flip` plays the sheets already swapped: counts, the home-win
     * rate and the legs stay on the written orientation, and the tracked side's
     * result is read off whichever end it is sitting at.
     */
    const playOne = (homeSheet: TeamSheet, awaySheet: TeamSheet, seed: number, flip: boolean): { homePts: number; awayPts: number } => {
      const onSim = (side: 'home' | 'away'): 'home' | 'away' => (flip ? flipSide(side) : side);
      const callList: CallInput[] = [];
      const rules = cell.scenario.calls;
      const aiSides = (cell.scenario.aiCoach ?? aiCoachSides(['home', 'away'])).map(onSim);
      const planRules = cell.scenario.plans ?? [];
      const planList: PlanInput[] = [];
      const planDone = planRules.map(() => false);
      const simEdge = edge && flip ? { ...edge, side: flipSide(edge.side) } : edge;
      const ruleSides = (cell.scenario.breakRule ?? []).map(onSim);
      // BIFF is on as a career's matchday plays it (#329), a fresh record each match; `scuffle.on: 0` turns it off, as in the lab.
      const scuffles: ScuffleRecord | undefined = fightsOff ? undefined : { mode: 'occasional' };
      const sim = new BalanceSim(homeSheet, awaySheet, seed, { energy: legsAt, length, ...(scuffles ? { scuffles } : {}), ...(cell.scenario.weather ? { weather: cell.scenario.weather } : {}), ...(rules ? { calls: callList } : {}), ...(aiSides.length ? { aiCoach: aiSides } : {}), ...(cell.scenario.finals ? { goldenPoint: true } : {}), ...(planRules.length ? { plans: planList } : {}), ...(ruleSides.length ? { breakRuleSides: ruleSides } : {}), ...(simEdge ? { difficultyEdge: simEdge } : {}) }, {
        home: cell.scenario[flip ? 'away' : 'home'].fit,
        away: cell.scenario[flip ? 'home' : 'away'].fit,
      });
      const events: SimEvent[] = [];
      const kickers = { home: new Set<string>(), away: new Set<string>() };
      const kicks = { home: 0, away: 0 };
      let bombLeft = 0, bombRight = 0;
      const held = [0, 0, 0, 0];
      const bins = new BinSwing();
      const breakWindows = { early: 0, late: 0 };
      const halfS = length.halfMinutes * 60;
      const windowS = Math.min(3 * 60, halfS / 2);
      const score = new ScoreLine(minutes * 60);
      const watch = new PlayWatch();
      const receivers = new FirstReceivers();
      const territory = new Territory();
      const kickReturns = new KickReturns();
      if (!flip) sim.tapWatch = new TapWatch(tapSamples);
      let inW = 0;
      let lastMen = 0;
      let nextLegs = 3;
      let matchWrestles = 0;
      // A side with a special rule holds its specials for its own call (specials.md), as a watched coach's side does.
      for (const written of ['home', 'away'] as const) if ((rules?.[written] ?? []).some((x) => x.call === 'special')) callList.push({ tick: 1, side: onSim(written), call: 'specials-held' });
      while (!sim.finished && sim.tick < MAX_TICKS) {
        if (rules) {
          for (const written of ['home', 'away'] as const) {
            const side = onSim(written);
            const r = (rules[written] ?? []).find((x) => (x.tackle === undefined || x.tackle === sim.tackleCount) && sim.callRefusal(side, x.call, x.play) === null
              && (x.call !== 'special' || sim.specialsOf(side).some((t) => t.id === x.special && t.why === null)));
            if (!r) continue;
            const tile = r.call === 'special' ? sim.specialsOf(side).find((t) => t.id === r.special && t.why === null) : undefined;
            callList.push({ tick: sim.tick + 1, side, call: r.call, ...(r.play ? { play: r.play } : {}), ...(tile ? { special: tile.id, slot: tile.slot } : {}) });
          }
        }
        if (planRules.length) {
          const k = sim.phaseKind;
          planRules.forEach((r, i) => {
            if (planDone[i] || sim.planRefusal() !== null) return;
            const simSide = onSim(r.side);
            const scoredBy = k === 'try' ? sim.inPossession : null;
            const due = r.at === 'half-time' ? k === 'half-time' : r.at === 'try' ? scoredBy !== null : scoredBy !== null && scoredBy !== simSide;
            if (!due) return;
            planDone[i] = true;
            planList.push({ tick: sim.tick + 1, side: simSide, tactics: { ...sim.planFor(simSide), ...r.tactics } });
          });
        }
        sim.step();
        const tickEvents = sim.tickEvents;
        if (keepSamples || (!flip && tickEvents.length)) sim.observeBreaks(keepSamples);
        if (tickEvents.length) events.push(...tickEvents);
        if (!flip || keepSamples) {
          for (const e of tickEvents) {
            if (e.kind === 'kick' && e.side && e.slot !== undefined) {
              kicks[e.side]++;
              kickers[e.side].add(sim.kickerKey);
              if (e.detail === 'bomb') {
                if (sim.kickTargetY < FIELD_WIDTH / 3) bombLeft++;
                if (sim.kickTargetY > 2 * FIELD_WIDTH / 3) bombRight++;
              }
            }
            const pts = pointsOf(e);
            if (pts > 0 && e.side) score.note(sim.matchSeconds, e.side, pts);
          }
        }
        if (flip) continue;
        const outH = sim.binnedOf('home') > 0;
        const outA = sim.binnedOf('away') > 0;
        bins.tick(outH !== outA ? (outH ? 'home' : 'away') : null, sim.matchSeconds, tickEvents);
        for (const e of tickEvents) {
          if (e.kind !== 'line-break') continue;
          const at = sim.halfSeconds;
          if (at === null) continue;
          if (at <= windowS) breakWindows.early++;
          else if (at > halfS - windowS) breakWindows.late++;
        }
        const view = { phase: sim.phaseKind, lastPlay: sim.lastTackleUp, attacking: sim.inPossession, holder: sim.holderIndex, x: () => sim.ballX };
        watch.tick(tickEvents, view);
        sim.tapWatch?.tick(sim.tick, tickEvents, view);
        receivers.tick(view, sim.tackleCount);
        territory.tick(tickEvents, view, sim.tackleCount, () => sim.toGo);
        kickReturns.tick(tickEvents, view, sim.aimedKick, sim.directKickCatch, () => sim.possessionDirection);
        const men = sim.wrestleMen;
        if (men > 0) {
          inW++;
          lastMen = men;
        } else if (inW > 0) {
          wrestleTicks += inW;
          matchWrestles++;
          if (tickEvents.some((e) => e.kind === 'tackle')) held[Math.min(3, lastMen)]!++;
          inW = 0;
        }
        if (sim.matchSeconds >= nextLegs * 60) {
          // A legs reading every 3 minutes of the match clock.
          const acc = legSum.get(nextLegs) ?? { home: 0, away: 0 };
          acc.home += sim.energyOf('home');
          acc.away += sim.energyOf('away');
          legSum.set(nextLegs, acc);
          nextLegs += 3;
        }
      }
      if (trial && !flip) draftSamples.push(measureDraftPlays(events, trial, seed));
      if (track) {
        const trackedSide = onSim(track);
        if (cell.variant.tuning?.['balanceFixture.wingerSpeed'] !== undefined) {
          const side = onSim('home');
          const winger = (side === 'home' ? homeSheet : awaySheet).roster?.find(p => p.position === 'winger');
          if (winger) {
            const plays = events.filter(e => e.side === side && e.player === winger.name);
            wingerMatches.push({ tries: plays.filter(e => e.kind === 'try').length,
              lineBreaks: plays.filter(e => e.kind === 'line-break').length });
          }
        }
        const sideCounts = (side: 'home' | 'away'): SideCounts => {
          const c = countEvents(events, side);
          return Object.fromEntries(SIDE_COUNTS.map((k) => [k, k === 'pointsFor' ? sim.points[side] : k === 'pointsAgainst' ? sim.points[flipSide(side)] : c[k]])) as SideCounts;
        };
        trackedPerMatch.push(sideCounts(trackedSide));
        opponentPerMatch.push(sideCounts(flipSide(trackedSide)));
        const diff = sim.points[trackedSide] - sim.points[flipSide(trackedSide)];
        shares.push(diff > 0 ? 1 : diff === 0 ? 0.5 : 0);
      }
      if (!flip) {
        for (const [side, sheet] of [['home', homeSheet], ['away', awaySheet]] as const) {
          const target = fatigue[side];
          if (!target) continue;
          const id = sheet.roster?.find(p => p.position === target.position)?.id;
          target.hurt.push(sim.injuries.some(injury => injury.teamId === sheet.clubId && injury.playerId === id));
        }
        dartChoices.push(sim.darts);
        breaksByMatch.push(breakWindows);
        goalLine.starts += sim.goalLineStarts;
        if (sim.goalLineStands.length || sim.goalLineStandInProgress) goalLine.matches++;
        if (sim.goalLineStandInProgress) goalLine.unfinished++;
        for (const stand of sim.goalLineStands) goalLine.outcomes[stand.outcome]++;
        watch.finish();
        flowPerSeed.push(score.result());
        originsPerSeed.push(watch.origins);
        lastPerSeed.push(watch.lastTackles);
        receiversPerSeed.push(receivers.result());
        territoryPerSeed.push(territory.result());
        returnsPerSeed.push(kickReturns.result());
        const c = countEvents(events);
        c.cleanBreaks = sim.cleanBreaks;
        c.stands = sim.goalLineStands.length + Number(sim.goalLineStandInProgress);
        c.savesOrHolds = Number(c.heldUp + c.trySavers > 0);
        c.bombDuels = sim.bombDuels;
        c.crossFieldDuels = sim.crossFieldDuels;
        c.bombLeft = bombLeft;
        c.bombRight = bombRight;
        c.kickingPlayers = kickers.home.size + kickers.away.size;
        c.sidesWithTwoKicks = Object.values(kicks).filter(n => n >= 2).length;
        c.multiKickerSides = Object.values(kickers).filter(boots => boots.size >= 2).length;
        c.bothSidesShared = Number(c.multiKickerSides === 2);
        Object.assign(c, watch.lastKicks);
        c.wrestles = matchWrestles;
        c.held1 = held[1]!;
        c.held2 = held[2]!;
        c.held3 = held[3]!;
        c.kickMetres = sim.kickMetres.home + sim.kickMetres.away;
        c.elapsedSeconds = sim.tick * TICK_S;
        c.shortMin = bins.shortS / 60;
        c.binSwing = bins.swing;
        // Completion is a share (%), not a count: not scaled to 18 minutes.
        const sets = sim.sets.home + sim.sets.away;
        c.completion = sets > 0 ? (100 * (sim.setsCompleted.home + sim.setsCompleted.away)) / sets : 0;
        // Possession (#397): the home side's share of the sets (%), a share like completion.
        c.possession = sets > 0 ? (100 * sim.sets.home) / sets : 50;
        // The score: both sides' points, the winning margin, and the home side's (signed).
        c.points = sim.points.home + sim.points.away;
        c.margin = Math.abs(sim.points.home - sim.points.away);
        c.homeMargin = sim.points.home - sim.points.away;
        c.draws = sim.points.home === sim.points.away ? 1 : 0;
        // Held up over the line (#652): the share of matches with at least one (%), a share like completion.
        c.heldUpMatches = c.heldUp > 0 ? 100 : 0;
        perSeed.push(c);
        if (sim.points.home > sim.points.away) wins++;
        else if (sim.points.home === sim.points.away) draws++;
      }
      if (keepSamples) {
        const c = flip ? countEvents(events) : perSeed[perSeed.length - 1]!;
        matchSamples.push({ seed, flipped: flip, cleanBreaks: sim.cleanBreaks, lineBreaks: c.lineBreaks,
          tries: c.tries, points: sim.points.home + sim.points.away, homeMargin: sim.points.home - sim.points.away,
          offloads: c.offloads, ...score.result(), ...sim.breakRuns });
      }
      return { homePts: sim.points.home, awayPts: sim.points.away };
    };
    const noteTracked = (pts: { homePts: number; awayPts: number }, flip: boolean): void => {
      if (!track) return;
      trackedN++;
      // After the swap the written home sheet is the sim's away end.
      const trackedIsHome = flip ? track === 'away' : track === 'home';
      if (pts.homePts === pts.awayPts) trackedDraws++;
      else if (trackedIsHome ? pts.homePts > pts.awayPts : pts.awayPts > pts.homePts) trackedWins++;
    };
    for (let s = seedStart; s < seedStart + seeds; s++) {
      const sides = fixed ?? scenarioSides(cell.scenario.home, cell.scenario.away, s);
      nineSum.home += sides.nine.home ?? 0;
      nineSum.away += sides.nine.away ?? 0;
      noteTracked(playOne(sides.home, sides.away, s, false), false);
      if (bothWays) noteTracked(playOne(sides.away, sides.home, s, true), true);
    }
    const counts = Object.fromEntries(COUNTS.map((k) => [k, stat(perSeed.map((c) => c[k] * (k === 'completion' || k === 'possession' || k === 'heldUpMatches' || k === 'savesOrHolds' || k === 'multiKickerSides' ? 1 : scale)))])) as Record<CountKey, Stat>;
    const sideStats = (matches: SideCounts[]): Record<SideCountKey, Stat> => Object.fromEntries(SIDE_COUNTS.map((k) => [k, stat(matches.map((c) => c[k] * scale))])) as Record<SideCountKey, Stat>;
    // Lead changes, tries by origin and last tackles are counts (scaled to a full match); the late margins are shares and points, which a stretch does not scale.
    const scaled = (k: string): number => (k === 'leadChanges' ? scale : 1);
    const watch: WatchStats = {
      flow: Object.fromEntries(FLOW.map((k) => [k, stat(flowPerSeed.map((f) => f[k] * scaled(k)))])) as Record<FlowKey, Stat>,
      markerDarts: dartStats(dartChoices),
      breakWindows: { early: stat(breaksByMatch.map((b) => b.early)), late: stat(breaksByMatch.map((b) => b.late)) },
      origins: Object.fromEntries(ORIGINS.map((k) => [k, stat(originsPerSeed.map((o) => o[k] * scale))])) as Record<OriginKey, Stat>,
      lastTackles: Object.fromEntries(LAST_TACKLES.map((k) => [k, stat(lastPerSeed.map((o) => o[k] * scale))])) as Record<LastTackleKey, Stat>,
      // A share and a count of distinct slots: neither scales with a stretch's length.
      receivers: Object.fromEntries(RECEIVERS.map((k) => [k, stat(receiversPerSeed.map((o) => o[k]))])) as Record<ReceiverKey, Stat>,
      // Early kicks are a count (scaled); where sets start is metres, not scaled.
      territory: Object.fromEntries(TERRITORY.map((k) => [k, stat(territoryPerSeed.map((o) => o[k] * (k === 'earlyKicks' ? scale : 1)))])) as Record<TerritoryKey, Stat>,
      kickReturns: kickReturnStats(returnsPerSeed),
      taps: tapSamples,
    };
    const totalWrestles = perSeed.reduce((a, c) => a + c.wrestles, 0);
    return {
      variant: cell.variant.name,
      scenario: cell.scenario.name,
      ...(draft ? { cardWeekDraft: {
        info: draft.info, samples: draftSamples,
        conditions: [
          'opponent ' + (cell.scenario.away.club ?? 'flat ' + (cell.scenario.away.rating ?? 60)),
          'weather ' + (cell.scenario.weather ?? 'clear'),
          'AI coach ' + ((cell.scenario.aiCoach ?? aiCoachSides(['home', 'away'])).join(', ') || 'off'),
          'home calls at first legal tick ' + JSON.stringify(cell.scenario.calls?.home ?? []),
        ].join(' · '),
      } } : {}),
      tuning: { ...(cell.variant.tuning ?? {}) },
      seeds,
      minutes,
      counts,
      ...(keepSamples ? { matchSamples } : {}),
      wrestleSecs: totalWrestles ? (wrestleTicks * TICK_S) / totalWrestles : 0,
      homeWin: wins / seeds,
      draw: draws / seeds,
      ...(wingerMatches.length ? { winger: { tries: stat(wingerMatches.map(m => m.tries * scale)),
        lineBreaks: stat(wingerMatches.map(m => m.lineBreaks * scale)) } } : {}),
      ...(track && trackedN > 0 ? { trackedWin: trackedWins / trackedN, trackedDraw: trackedDraws / trackedN, trackedSeeds: trackedN, pointsShare: stat(shares), trackedCounts: sideStats(trackedPerMatch), opponentCounts: sideStats(opponentPerMatch) } : {}),
      legs: [...legSum.entries()].map(([minute, v]) => ({ minute, home: v.home / seeds, away: v.away / seeds })),
      ...(squads
        ? { nine: { ...(cell.scenario.home.squad ? { home: nineSum.home / seeds } : {}), ...(cell.scenario.away.squad ? { away: nineSum.away / seeds } : {}) } }
        : {}),
      ...(GOAL_LINE_STAND.on > 0 ? { goalLine } : {}),
      ...(fatigue.home || fatigue.away ? { weeklyFatigue: fatigue } : {}),
      ms: Date.now() - t0,
      watch,
    };
  } finally {
    restore();
  }
}
