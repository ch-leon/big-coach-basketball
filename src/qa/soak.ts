import { discoveredFreeAgents } from '../systems/playerCareer';
// src/qa/soak.ts — headless multi-season soak of the club/league systems (QA pass).
// Plays whole seasons through the real tick pipeline (every system main.ts
// registers, with matches auto-simmed) and checks invariants every week: no NaN
// or Infinity anywhere in GameState, no player in two places, rival squads never
// empty, the events deck within its limits, saves that round-trip through
// migrateState. It also builds old-version saves (v1–v8) from a live game and
// plays on from them, and plays on from any real save handed to it (the corpus in
// tests/fixtures/saves, tests/qa/corpus.test.ts). Used by scripts/soak.ts (npm run
// soak) and, at a smaller size, by tests/qa/soak.test.ts. Never imported by the
// game. No Phaser.
import { createNewGame, FINANCE_LINES, getState, loadState, setState, type FinanceLine, type Fixture, type GameState, type PendingEvent, type Player } from '../core/state';
import { advanceWeek, clearSeasonHooks, clearTickHooks, weekHeld, withFastForward } from '../core/time';
import { bus, type Events } from '../core/events';
import { migrateState, MIGRATIONS } from '../core/save';
import { CAREER_SCORE_SAVE_VERSION, ECONOMY_SINKS_SAVE_VERSION, MINI_MISSIONS_SAVE_VERSION } from '../core/saveVersions';
import { EVENTS, ON_FIELD, SEASON_ROUNDS, SQUAD_CAP, WEEKS_PER_SEASON, type Difficulty } from '../config';
import { finalsSeeds, initLeague, isFinalsRound, registerFixturesSystem } from '../systems/fixtures';
import { registerUnlockSystem, isFacilityOpen } from '../systems/unlocks';
import { isTrainingFocus, registerTrainingSystem, setSpendMode, setTrainingFocus, weakestStat } from '../systems/training';
import { hasStaff, hireStaff, type HireRole } from '../systems/staff';
import { STAFF_APPOINTMENT_PRICES } from '../data/financeRules';
import { classifyReason, homeGate, registerEconomySystem, registerFinanceSystem, weeklyIncome, weeklyOverhead, weeklyUpkeep, weeklyWages } from '../systems/economy';
import { registerFreeAgencySystem, signPlayer, signingFee } from '../systems/freeagency';
import { capRoomFor, salaryDemand } from '../systems/cap';
import { registerPlayerMatchSystem } from '../systems/matchday';
import { registerMoraleSystem } from '../systems/morale';
import { registerAgingSystem } from '../systems/aging';
import { registerYouthSystem } from '../systems/youth';
import { registerStatsSystem } from '../systems/stats';
import { registerBoardSystem } from '../systems/board';
import { chooseEvent, eventAvailable, eventChoiceProblem, registerEventsSystem, signRivalPlayer } from '../systems/events';
import { registerCardWeekSystem } from '../systems/cardWeek';
import { registerRivalsSystem, RIVAL_SQUAD_MIN } from '../systems/rivals';
import { STRENGTH_MAX, STRENGTH_MIN } from '../systems/league';
import { BENCH } from '../match/league/bench';
import { onRivalPlanChanges, rivalSheet } from '../systems/rivalRound';
import { BACKS, PACK, type StyleEntry, type TeamTactics } from '../match/league/presets';
import { runMatch } from '../match/league/match';
import { fullMatch } from '../match/league/rules';
import { FIELD_LENGTH } from '../match/core/field';
import { MATCH_PREVIEW } from '../match/preview';
import { FORTY_TWENTY_ENABLED } from '../match/league/touch';
import { DEFAULT_FIELD_LENGTH } from '../labs/fieldLength';
import { overallRating } from '../data/player';
import { cardById } from '../data/events';
import { FACILITY_CATALOG, upgradeCost, type FacilityDefId } from '../data/facility';
import { upgradeFacility, validCells } from '../world/placement';
import { addFacility } from '../data/club';
import { personaById, type PersonaConfig } from './personas';
import { createPersonaManager } from './personas/policy';
import type { BonusEventCohort } from './personas/bonusEvents';
import { observeCareer, careerRoundTrip, emptyCareerMetrics, type CareerMetrics, type SaveHealth } from './personas/metrics';

/** Existing reference managers, or a config-driven persona policy. */
export type SoakMode = 'idle' | 'managed' | 'persona';

export interface SoakOptions {
  seed: number;
  seasons: number;
  /** Prepared content pack for fresh careers. */
  pack?: 'au' | 'uk';
  /**
   * Stop after this many weeks instead of `seasons` whole seasons: the save corpus's
   * short runs from the versions in between (tests/qa/corpus.test.ts), which only
   * need to show a migrated save plays on.
   */
  weeks?: number;
  mode: SoakMode;
  /** CLI opt-in. Omitted always means the unchanged Classic soak. */
  careerMode?: 'league';
  cardWeek?: boolean;
  bonusEvents?: BonusEventCohort;
  observeFatigue?: boolean;
  /**
   * League personas with the club loop on (#1000): the coach takes mission offers and
   * sends the scouts (src/qa/personas/missions.ts). Omitted, no persona touches either.
   */
  missions?: boolean;
  /** League personas (#1000): buildings placed free before season 1, for a fixed club setup. */
  buildings?: { defId: FacilityDefId; level: 1 | 2 | 3 }[];
  /** Persona id (or a supplied config for policy experiments). Required in persona mode. */
  persona?: string | PersonaConfig;
  /** Start from a save of this version (built from the fresh game) instead of v-current. */
  fromVersion?: number;
  /**
   * Start from this parsed save (any version; it is migrated first) instead of a new
   * game: the save corpus (tests/fixtures/saves) plays on from real phone saves.
   */
  fromSave?: unknown;
  difficulty?: Difficulty;
  /**
   * Rival-v-rival matches on the live sim (N9.2's setting, #212; N12.1). The game
   * plays them only in a week that is not fast-forwarded (×4 and "to finals" keep
   * the cheap sim), so these runs advance one week at a time, as a player tapping
   * Advance Week would, and the soak answers the player's own match (which then
   * holds the week for the Match scene) with the headless runMatch fast-forward
   * uses. No Worker in Node: the round plays in place, about 2 s a week.
   */
  liveRivals?: boolean;
}

/**
 * The rating gap between the player's club and the league at one moment (#138):
 * the mean overall of the player's best ON_FIELD against the rivals' strength
 * (each rival's strength is the mean overall of its own best nine).
 */
export interface GapSample {
  /** Mean overall of the player's best nine (one decimal). */
  bestNine: number;
  /** Mean rival strength (one decimal). */
  rivalMean: number;
  /** Weakest and strongest rival. */
  rivalRange: [number, number];
}

/**
 * Where the money comes from and goes (N6, #161): the game's own lines
 * (FINANCE_LINES in core/state.ts, classified by economy.classifyReason), tallied
 * here independently from money:changed and checked against the books the game
 * keeps in state.finance (#172). Negative = spent.
 */
export { FINANCE_LINES, classifyReason };
export type { FinanceLine };
/** Σ of the season's money:changed deltas per line. */
export type FinanceTally = Record<FinanceLine, number>;

export function emptyTally(): FinanceTally {
  return Object.fromEntries(FINANCE_LINES.map((l) => [l, 0])) as FinanceTally;
}

/** Σ of every line: the season's net money movement. */
export function tallyNet(t: FinanceTally): number {
  return FINANCE_LINES.reduce((n, l) => n + t[l], 0);
}

export interface SeasonSample extends GapSample {
  season: number;
  money: number;
  minMoney: number;
  /** QA economy diagnostics: debt warnings and players sold by bankruptcy. */
  debtWeeks?: number;
  forcedSales?: number;
  squad: number;
  freeAgents: number;
  saveBytes: number;
  /** Rival strength range after the rollover (the band the next season starts in). */
  rivalStrength: [number, number];
  reputation: number;
  sacked: boolean;
  // The player's regular season (#138): record, points margin a game, ladder finish.
  wins: number;
  draws: number;
  losses: number;
  /** (points for − points against) ÷ games played; 0 when nothing was played. */
  marginPerGame: number;
  /** 1-based regular-season ladder finish (0 = unknown). */
  ladderPosition: number;
  premiership: boolean;
  /**
   * In the finals: the club is among finalsSeeds (systems/fixtures.ts, the top
   * eight of the ladder) at the end of the regular season (N12.1).
   */
  madeFinals: boolean;
  /**
   * The player's win rate against his nearest-rated rivals (N12.1): wins ÷ games
   * in the regular season against the NEAR_RIVALS rivals whose strength is nearest
   * the player's best-nine mean at the end of the regular season (both are the
   * mean overall of a best nine; ties go to the lower club id). A draw is a game
   * not won; finals are left out. 0 when no such game was played (nearRivalGames 0).
   */
  nearRivalWinRate: number;
  /** The games behind nearRivalWinRate (each rival is met once or twice in 24 rounds). */
  nearRivalGames: number;
  /**
   * Rounds the player forfeited, with nobody fit at kick-off (QA finding 20; a short
   * squad now plays a man down, so only a club with no fit player forfeits, 0-0-24).
   */
  forfeits: number;
  // bestNine / rivalMean / rivalRange (GapSample), madeFinals and the near-rival
  // record are taken at the end of the regular season: the squad that produced
  // the record, before the rollover.
  /** Players recruited from the unsigned market or rival offers this season (0 when idle). */
  signings: number;
  /** Total fees paid for those signings. */
  signingFees: number;
  /** Mean overall of the players signed (0 when none). */
  signedOverall: number;
  /** The season's money by source (#161): the rollover's prize and grants count for the season they close. */
  finance: FinanceTally;
  /**
   * Rival-v-rival styles this season (N14.2, --live-rivals). Attacks and
   * defences are how many distinct presets the games used; switches are the
   * break-rule plan changes in them. All zero when the cheap sim played the round.
   */
  styleMix: StyleMix;
}

/** Distinct styles and break-rule switches in one season's rival-v-rival games (N14.2). */
export interface StyleMix {
  attacks: number;
  defences: number;
  switches: number;
  games: number;
}

/**
 * A rival-v-rival game for the style measure (#249, N11): each side's style and
 * strength as the week began, and the home side's score (1 a win, ½ a draw, 0 a loss).
 */
export interface StyleGame {
  home: TeamTactics;
  away: TeamTactics;
  homeStrength: number;
  awayStrength: number;
  homeScore: number;
  /** Break-rule plan changes in this game (N14.2). 0 when the result carried none. */
  switches: number;
  /**
   * Each side's fielded nine as the week began (mean overall of the nine its coach
   * picks from its fit men), beside the strength, which is the best nine of the
   * whole squad, injured men too (#322). Absent on games recorded before it.
   */
  homeFielded?: number;
  awayFielded?: number;
  /** Each side's fielded nine by shape (#322 diagnostic). Absent on games recorded before it. */
  homeShape?: NineShape;
  awayShape?: NineShape;
}

/**
 * What a fielded nine looks like (#322): the backs' Speed over the nine's, the
 * pack's Strength over the nine's, the nine's mean of each stat, and its mean age.
 * Read beside the style so a label that picks weak (or old) squads shows up.
 */
export interface NineShape {
  backsSpeed: number;
  packStrength: number;
  speed: number;
  strength: number;
  handling: number;
  kicking: number;
  footyIQ: number;
  stamina: number;
  age: number;
}

const SHAPE_KEYS: readonly (keyof NineShape)[] = ['backsSpeed', 'packStrength', 'speed', 'strength', 'handling', 'kicking', 'footyIQ', 'stamina', 'age'];

/** A nine's shape from its roster entries; ages by id from the squad (0 when none match). Pure. */
export function nineShape(roster: readonly (StyleEntry & { id?: string })[], ages: ReadonlyMap<string, number> = new Map()): NineShape {
  const men = roster.filter((e) => e.stats);
  const avg = (xs: readonly number[]): number => xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0;
  const stat = (k: 'speed' | 'strength' | 'handling' | 'kicking' | 'footyIQ' | 'stamina', roles?: readonly string[]): number =>
    avg(men.filter((e) => !roles || roles.includes(e.position)).map((e) => e.stats![k]));
  const speed = stat('speed');
  const strength = stat('strength');
  const backs = men.some((e) => BACKS.includes(e.position)) ? stat('speed', BACKS) - speed : 0;
  const pack = men.some((e) => PACK.includes(e.position)) ? stat('strength', PACK) - strength : 0;
  const known = men.flatMap((e) => {
    const age = e.id !== undefined ? ages.get(e.id) : undefined;
    return age === undefined ? [] : [age];
  });
  return { backsSpeed: backs, packStrength: pack, speed, strength, handling: stat('handling'), kicking: stat('kicking'), footyIQ: stat('footyIQ'), stamina: stat('stamina'), age: avg(known) };
}

export interface SoakResult {
  pack?: 'au' | 'uk';
  seed: number;
  mode: SoakMode;
  persona?: PersonaConfig;
  career?: CareerMetrics;
  /** Loaded input is not comparable with a fresh-career baseline. */
  fromSave?: boolean;
  difficulty?: Difficulty;
  fromVersion?: number;
  /** Rival rounds were played on the live sim (--live-rivals, N12.1). */
  liveRivals?: boolean;
  /** --live-rivals only: every rival-v-rival game played on the live sim (#249). */
  styleGames?: StyleGame[];
  /** The rating gap at week 1 of season 1 (how far ahead a new game starts). */
  start: GapSample;
  seasons: SeasonSample[];
  problems: string[];
  ms: number;
  /** Clock and field the live matches in this process actually used. */
  match?: { fieldLength: number; halfMinutes: number; halves: number; totalMinutes: number };
}

/** Register every system main.ts registers (the UI-only ones aside). */
export function registerAllSystems(): void {
  clearTickHooks();
  clearSeasonHooks();
  registerTrainingSystem();
  registerEconomySystem();
  registerFinanceSystem();
  registerFixturesSystem();
  registerPlayerMatchSystem();
  registerFreeAgencySystem();
  registerMoraleSystem();
  registerAgingSystem();
  registerYouthSystem();
  registerStatsSystem();
  registerBoardSystem();
  registerEventsSystem();
  registerCardWeekSystem();
  registerRivalsSystem();
  registerUnlockSystem();
}

/** Paths of every number in `v` that is NaN or ±Infinity. */
export function nonFinitePaths(v: unknown, path = 'state', out: string[] = []): string[] {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(path);
  } else if (Array.isArray(v)) {
    v.forEach((x, i) => nonFinitePaths(x, `${path}[${i}]`, out));
  } else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) nonFinitePaths(x, `${path}.${k}`, out);
  }
  return out;
}

/** Mean overall of the best `n` of a squad (not clamped to the rival band), one decimal. */
export function bestNineMean(squad: readonly Player[], n = ON_FIELD): number {
  if (squad.length === 0) return 0;
  const best = squad.map(overallRating).sort((a, b) => b - a).slice(0, n);
  return Math.round((best.reduce((t, x) => t + x, 0) / best.length) * 10) / 10;
}

/** The rating gap right now: the player's best nine against the rivals' strengths. */
export function gapSample(s: GameState): GapSample {
  const strengths = s.league.clubs.filter((c) => c.id !== s.clubId).map((c) => c.strength);
  const rivalMean = strengths.length ? Math.round((strengths.reduce((t, x) => t + x, 0) / strengths.length) * 10) / 10 : 0;
  return {
    bestNine: bestNineMean(s.squad),
    rivalMean,
    rivalRange: strengths.length ? [Math.min(...strengths), Math.max(...strengths)] : [0, 0],
  };
}

/** How many nearest-rated rivals nearRivalWinRate is read against (N12.1). */
export const NEAR_RIVALS = 3;

/**
 * The `n` rivals whose strength is nearest the player's best-nine mean (N12.1),
 * nearest first; ties go to the lower club id so the pick never depends on the
 * league's order.
 */
export function nearestRivals(s: GameState, n = NEAR_RIVALS): string[] {
  const nine = bestNineMean(s.squad);
  return s.league.clubs
    .filter((c) => c.id !== s.clubId)
    .map((c) => ({ id: c.id, d: Math.abs(c.strength - nine) }))
    .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, n)
    .map((c) => c.id);
}

/** The player's regular-season wins and games so far against `rivals` (played fixtures only). */
export function recordAgainst(s: GameState, rivals: readonly string[]): { wins: number; games: number } {
  const out = { wins: 0, games: 0 };
  for (const f of s.league.fixtures) {
    if (!f.result || f.round <= 0 || isFinalsRound(f.round)) continue;
    const home = f.homeId === s.clubId;
    const other = home ? f.awayId : f.homeId;
    if (!(home || f.awayId === s.clubId) || !rivals.includes(other)) continue;
    out.games++;
    const ours = home ? f.result.homeScore : f.result.awayScore;
    const theirs = home ? f.result.awayScore : f.result.homeScore;
    if (ours > theirs) out.wins++;
  }
  return out;
}

/** Player ids that appear more than once across the squad, the pool and rival squads. */
export function duplicatePlayers(s: GameState): string[] {
  const seen = new Map<string, number>();
  const all: Player[] = [...s.squad, ...s.freeAgents, ...s.league.clubs.flatMap((c) => c.squad ?? [])];
  for (const p of all) seen.set(p.id, (seen.get(p.id) ?? 0) + 1);
  return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
}

/** Problems with one state snapshot (empty = healthy). */
export function checkState(s: GameState): string[] {
  const out: string[] = [];
  const bad = nonFinitePaths(s);
  if (bad.length) out.push(`non-finite numbers: ${bad.slice(0, 5).join(', ')}`);
  const dupes = duplicatePlayers(s);
  if (dupes.length) out.push(`players in two places: ${dupes.slice(0, 5).join(', ')}`);
  if (s.squad.length > SQUAD_CAP) out.push(`squad over cap: ${s.squad.length}`);
  if (!isTrainingFocus(s.training?.focus)) out.push(`invalid training focus: ${String(s.training?.focus)}`);
  for (const c of s.league.clubs) {
    if (c.id === s.clubId) continue;
    if (!c.squad || c.squad.length < Math.min(RIVAL_SQUAD_MIN, 13)) out.push(`${c.id} squad too small: ${c.squad?.length ?? 0}`);
    if (c.strength < STRENGTH_MIN || c.strength > STRENGTH_MAX) out.push(`${c.id} strength out of band: ${c.strength}`);
  }
  const weeklyCards = s.eventDeck.pending.filter((p) => cardById(p.cardId)?.when?.offer !== 'rollover');
  if (weeklyCards.length > EVENTS.MAX_PENDING) out.push(`too many pending cards: ${weeklyCards.length}`);
  if (!Array.isArray(s.eventDeck.flags)) out.push('event deck has no chain flags');
  if (s.eventDeck.modifiers.some((m) => m.weeksLeft <= 0)) out.push('expired modifier kept');
  if (s.reputation < 1 || s.reputation > 100) out.push(`reputation out of range: ${s.reputation}`);
  // The lineup (#69): nine slots, nobody listed twice (men who have left are cleaned on match day, so they may linger a week).
  if (!s.lineup || s.lineup.starters.length !== ON_FIELD) out.push(`lineup has ${s.lineup?.starters.length ?? 'no'} slots`);
  else {
    const ids = [...s.lineup.starters.filter((id): id is string => id !== null), ...s.lineup.bench];
    if (new Set(ids).size !== ids.length) out.push('lineup lists a player twice');
    if (s.lineup.bench.length > BENCH.size) out.push(`lineup bench of ${s.lineup.bench.length}`);
  }
  return out;
}

/**
 * Build an old-version save from a current state by undoing each migration's
 * additions: the shape a player on that version would have saved.
 */
export function asOldSave(s: GameState, version: number): Record<string, unknown> {
  const raw = JSON.parse(JSON.stringify(s)) as Record<string, unknown> & GameState;
  const out: Record<string, unknown> = raw;
  if (version < MINI_MISSIONS_SAVE_VERSION) delete out.miniMissions;
  if (version < ECONOMY_SINKS_SAVE_VERSION && raw.clubLoop?.sponsors) {
    // Sponsor renewals and the Skills Camp record arrive in v65 (#1308).
    delete (raw.clubLoop as Partial<typeof raw.clubLoop>).camp;
    delete (raw.clubLoop.sponsors as Partial<typeof raw.clubLoop.sponsors>).renewed;
  }
  if (version < CAREER_SCORE_SAVE_VERSION) delete out.careerCompletion;
  if (version < 33) {
    delete out.competitionRewards;
    if (raw.competitions) delete raw.competitions.openCupEntry;
    for (const club of raw.league.clubs) delete club.reputation;
  }
  // Synthetic old saves predate the new-career ladder, just like the real corpus.
  delete out.unlocks;
  delete out.preseason;
  raw.league.fixtures = raw.league.fixtures.filter((f) => f.round > 0);
  // v23: set plays (#326). Stripped first so the lineup steps below rebuild it without them.
  if (version < 23) {
    delete out.playbook;
    if (raw.lineup) {
      const { plays: _plays, ...lineup } = raw.lineup;
      raw.lineup = lineup as GameState['lineup'];
    }
  }
  if (version < 20) {
    const settings = out.settings;
    if (settings && typeof settings === 'object') {
      const { playbackSpeed: _p, ...rest } = settings as GameState['settings'];
      out.settings = rest;
    }
  }
  if (version < 19) delete out.staff;
  if (version < 18) delete out.boardLoan;
  if (version < 17) out.finance = raw.finance.map(({ overhead: _o, ...lines }) => lines);
  if (version < 16) delete out.training;
  if (version < 15 && raw.lineup) {
    const { kicker: _k, captain: _c, ...lineup } = raw.lineup;
    out.lineup = lineup;
  }
  if (version < 11) delete out.lineup;
  if (version < 10) delete out.finance;
  if (version < 9) delete out.kit;
  if (version < 8) raw.league = { ...raw.league, clubs: raw.league.clubs.map(({ squad: _s, ...c }) => c) };
  if (version < 7) delete out.eventDeck;
  if (version < 6) {
    const strings = (list: Player[]): unknown[] => list.map((p) => ({ ...p, traits: p.traits.map((t) => (t.id === 'hitman' ? 'hardMan' : t.id)) }));
    out.squad = strings(raw.squad);
    out.freeAgents = strings(raw.freeAgents);
  }
  if (version < 5) { delete out.boardPatience; delete out.objectives; }
  if (version < 4) {
    const strip = (list: unknown[]): unknown[] => list.map((p) => {
      const { career: _c, joinedSeason: _j, ...rest } = p as Record<string, unknown>;
      return rest;
    });
    out.squad = strip(out.squad as unknown[]);
    out.freeAgents = strip(out.freeAgents as unknown[]);
  }
  if (version < 3) out.settings = { ...(raw.settings as object), difficulty: undefined };
  // v21: bans and chain flags (#324). Stripped last so an earlier step that
  // rebuilds the squad from `raw` does not put suspendedWeeks back.
  if (version < 22) delete out.recentPlans;
  if (version < 21) {
    const stripBan = (list: unknown): unknown =>
      Array.isArray(list)
        ? list.map((p) => {
            if (!p || typeof p !== 'object') return p;
            const { suspendedWeeks: _s, ...rest } = p as { suspendedWeeks?: number };
            return rest;
          })
        : list;
    out.squad = stripBan(out.squad);
    out.freeAgents = stripBan(out.freeAgents);
    const league = out.league as GameState['league'] | undefined;
    if (league?.clubs) {
      out.league = {
        ...league,
        clubs: league.clubs.map((c) => (c.squad ? { ...c, squad: stripBan(c.squad) as Player[] } : c)),
      };
    }
    const deck = out.eventDeck as GameState['eventDeck'] | undefined;
    if (deck) {
      const { flags: _f, ...rest } = deck;
      out.eventDeck = rest;
    }
  }
  out.version = version;
  return out;
}

/** What the managed manager signed this week, for the season's tally. */
interface Signed { count: number; fees: number; overall: number }

/** The managed manager's policy (#138). Assumed (needs Leon): a plain, sensible club. */
export const MANAGED = {
  /** Facilities it builds, in order, when their upfront cost leaves the cash reserve. */
  BUILDS: ['trainingPaddock', 'teamGym'] as readonly FacilityDefId[],
  BUILD_RESERVE: 40_000,
  /** Never let the squad fall below this many players. */
  SQUAD_FLOOR: 17,
  /** Sign a free agent who beats the ninth-best player by at least this much. */
  STAR_MARGIN: 2,
  /** Money kept back after a star's fee plus WAGE_WEEKS of their wage. */
  STAR_RESERVE: 50_000,
  WAGE_WEEKS: 8,
  /** A star is signed only while the weekly net after their wage stays above −this (#169). */
  BURN_ALLOWED: 3_000,
  /** Build or upgrade the Grandstand when the next home gate is sold out and this much is left after paying (#169). */
  STAND_RESERVE: 60_000,
  /** Hire staff when their one-off appointment fee leaves this cash reserve. */
  STAFF_RESERVE: 40_000,
} as const;

/**
 * The roles the managed manager hires, in order (N14.5, then the Assistant
 * Coach and the Analyst once their effects landed). Welfare stays last, and
 * his cut is unchanged.
 */
export const MANAGED_STAFF: readonly HireRole[] = ['assistantCoach', 'analyst', 'welfare'];

/** The club's next home fixture from this week, if any. */
function nextHomeFixture(s: GameState): Fixture | undefined {
  return s.league.fixtures.filter((f) => f.homeId === s.clubId && f.round >= s.week).sort((a, b) => a.round - b.round)[0];
}

/** The weekly net at `s` with a season's home gates spread over its weeks (economy functions only). */
function weeklyNet(s: GameState): number {
  const next = nextHomeFixture(s);
  const gate = next ? (homeGate(s, next).receipts * (SEASON_ROUNDS / 2)) / WEEKS_PER_SEASON : 0;
  return weeklyIncome(s) + gate - weeklyWages(s) - weeklyUpkeep(s) - weeklyOverhead(s);
}

/** Keep the first-choice policy, but budget visible guaranteed costs like other commitments. No rolls or future-income credit. */
export function managedEventChoice(state: GameState, event: PendingEvent): number | undefined {
  const card = cardById(event.cardId);
  if (!card || !eventAvailable(state, event)) return;
  const index = card.choices.findIndex(choice => {
    if (eventChoiceProblem(state, event, choice.effects)) return false;
    let candidate = state;
    let cashCost = 0, wageRise = 0;
    let signs = false;
    for (const effect of choice.effects) {
      if (effect.kind === 'money') {
        cashCost += Math.max(0, -effect.amount);
        candidate = { ...candidate, money: candidate.money + effect.amount };
      } else if (effect.kind === 'playerWage') {
        const before = weeklyWages(candidate);
        candidate = { ...candidate, squad: candidate.squad.map(p => p.id === event.subjectId ? { ...p, wage: Math.round(p.wage * (1 + effect.pct)) } : p) };
        wageRise += Math.max(0, weeklyWages(candidate) - before);
      } else if (effect.kind === 'signSubject') {
        if (event.fee === undefined) return false;
        const signed = signRivalPlayer(candidate, event.rivalId, event.subjectId, event.fee);
        if (typeof signed === 'string') return false;
        signs = true;
        candidate = signed; // Shared transfer projection already includes the one fee and every covered cap season.
      }
      // Other effects do not guarantee new financing costs in the current deck.
      // In particular, don't roll chances or count conditional/weekly future receipts.
    }
    if (cashCost > 0 && (candidate.money < MANAGED.BUILD_RESERVE || weeklyNet(candidate) < 0)) return false;
    if (wageRise > 0 && (candidate.money - wageRise * WEEKS_PER_SEASON < MANAGED.STAFF_RESERVE || weeklyNet(candidate) < 0)) return false;
    if (signs && candidate.money < MANAGED.STAR_RESERVE) return false;
    return true;
  });
  return index < 0 ? undefined : index;
}

/** Seats for a sold-out crowd (#169): a Grandstand, then its upgrades, while the money allows. */
function seatTheCrowd(): void {
  const s = getState();
  const next = nextHomeFixture(s);
  if (!next || !homeGate(s, next).soldOut) return;
  const def = FACILITY_CATALOG.grandstand;
  const stand = s.facilities.find((f) => f.defId === 'grandstand');
  if (!stand) {
    if (s.money - def.cost >= MANAGED.STAND_RESERVE) buildFirstFree('grandstand');
  } else if (stand.level < 3) {
    const level = (stand.level + 1) as 2 | 3;
    const cost = upgradeCost(def, level);
    if (s.money - cost < MANAGED.STAND_RESERVE) return;
    upgradeFacility(stand.id);
  }
}

/** Build `defId` on the first free plot, paying its cost. */
export function buildFirstFree(defId: FacilityDefId): boolean {
  const s = getState();
  if (!isFacilityOpen(s, defId)) return false;
  const spot = firstFreeSpot(s, defId);
  // The same order as placement.ts: place, then pay.
  return !!spot && !!addFacility(defId, spot.x, spot.y, 1, FACILITY_CATALOG[defId].cost);
}

/** The first available plot, or null when no site is open. */
export function firstFreeSpot(s: GameState, defId: FacilityDefId): { x: number; y: number } | null {
  return validCells(s, defId)[0] ?? null;
}

/** Sign `p`, returning the fee actually paid (or null when the signing failed). */
function trySign(p: Player): number | null {
  const before = getState().money;
  const r = signPlayer(getState(), p.id);
  return r.ok ? before - getState().money : null;
}

/**
 * A plain, sensible manager: takes the first budget-safe card choice; builds a Training
 * Paddock then a Team Gym once it can keep a reserve; seats a sold-out crowd
 * with a Grandstand and its upgrades (#169); keeps SQUAD_FLOOR players (the
 * best free agent it can pay for, fee plus WAGE_WEEKS of wages); and signs one
 * star a week — a free agent who would walk into the best nine — when the fee
 * plus wages still leaves STAR_RESERVE and the weekly net after their wage stays
 * above −BURN_ALLOWED. Signing fees are read off the balance, so the tally
 * follows whatever the fee formula is.
 */
function manage(): Signed {
  const out: Signed = { count: 0, fees: 0, overall: 0 };
  const record = (p: Player, fee: number): void => {
    out.count++;
    out.fees += fee;
    out.overall += overallRating(p);
  };
  const s = getState();
  for (const ev of s.eventDeck.pending) {
    const choice = managedEventChoice(getState(), ev);
    if (choice !== undefined) {
      const alreadyHere = getState().squad.some(p => p.id === ev.subjectId);
      chooseEvent(ev.id, choice);
      const signed = getState().squad.find(p => p.id === ev.subjectId);
      if (!alreadyHere && signed) record(signed, ev.fee ?? 0);
    }
  }
  // Training focus (N11): the squad's weakest stat.
  setTrainingFocus(weakestStat(getState().squad));
  for (const defId of MANAGED.BUILDS) {
    const st = getState();
    if (!isFacilityOpen(st, defId) || st.facilities.some((f) => f.defId === defId)) continue;
    if (st.money - FACILITY_CATALOG[defId].cost < MANAGED.BUILD_RESERVE) break;
    buildFirstFree(defId);
  }
  seatTheCrowd();
  // Staff: appointment fees are one-off cash investments, never weekly wage bills.
  for (const role of MANAGED_STAFF) {
    const st = getState();
    if (hasStaff(st, role)) continue;
    if (st.money - STAFF_APPOINTMENT_PRICES[role] < MANAGED.STAFF_RESERVE) continue;
    hireStaff(role);
  }
  let st = getState();
  while (st.squad.length < MANAGED.SQUAD_FLOOR) {
    const fits = discoveredFreeAgents(st)
      .filter((p) => !p.junior && signingFee(st, p) < st.money
        && capRoomFor(st.squad, st.capAccount, st.season, salaryDemand(p)))
      .sort((a, b) => overallRating(b) - overallRating(a))[0];
    if (!fits) break;
    const fee = trySign(fits);
    if (fee === null) break;
    record(fits, fee);
    st = getState();
  }
  if (st.squad.length < SQUAD_CAP) {
    const ninth = st.squad.map(overallRating).sort((a, b) => b - a)[Math.min(ON_FIELD, st.squad.length) - 1] ?? 0;
    const star = discoveredFreeAgents(st)
      .filter((p) => !p.junior && overallRating(p) >= ninth + MANAGED.STAR_MARGIN)
      .sort((a, b) => overallRating(b) - overallRating(a))[0];
    if (star) {
      const budget = st.money - MANAGED.STAR_RESERVE;
      if (budget > 0 && signingFee(st, star) <= budget
        && capRoomFor(st.squad, st.capAccount, st.season, salaryDemand(star))) {
        const fee = trySign(star);
        if (fee !== null) record(star, fee);
      }
    }
  }
  return out;
}

/**
 * One week as a tap on Advance Week plays it (--live-rivals, N12.1): not
 * fast-forwarded, so with settings.liveRivals the rival round is played on the
 * live sim (in place in Node, which has no Worker). The week holds at the
 * player's kick-off for the Match scene; the soak plays that match here,
 * headless, with the options the watched match was given, and full time
 * ('match:finished') releases the week. That is the rival's break rule and,
 * on Hard, his coach. It is not a fast-forward, so an Assistant Coach does
 * not change the player's plan. Call outside withFastForward.
 */
/** Clock and field frozen for this process. Field length is not a runMatch argument. */
export function measuredMatch(): { fieldLength: number; halfMinutes: number; halves: number; totalMinutes: number; fortyTwenty: boolean; how: string } {
  const length = fullMatch();
  const name = (globalThis as { name?: unknown }).name;
  const how = MATCH_PREVIEW
    ? `FIELD_LENGTH is ${FIELD_LENGTH}m because NRL_MATCH_PREVIEW_LENGTH=${MATCH_PREVIEW.fieldLength} (vite define __NRL_MATCH_PREVIEW__, read in src/match/core/field.ts).`
    : `FIELD_LENGTH is ${FIELD_LENGTH}m from bootFieldLength() in src/match/fieldSettings.ts. Headless Node treats the process as a worker and reads globalThis.name (${typeof name === 'string' ? name : 'unset'}). With no --field- suffix it is DEFAULT_FIELD_LENGTH (${DEFAULT_FIELD_LENGTH}m); match-skip|background|replay|art--field-100|80|60 select a length (src/labs/fieldLength.ts, NRL_SOAK_FIELD in scripts/primeField.ts). Experiments can store 100, 80 or 60 in the browser and reload; runMatch has no field-length argument.`;
  return { fieldLength: FIELD_LENGTH, halfMinutes: length.halfMinutes, halves: length.halves, totalMinutes: length.halves * length.halfMinutes, fortyTwenty: FORTY_TWENTY_ENABLED, how };
}

export function advanceWeekAsTapped(opts: { playerAiCoach?: boolean } = {}): void {
  const kickOff: { match: Events['match:started'] | null } = { match: null };
  const off = bus.on('match:started', (m) => { kickOff.match = m; });
  try {
    advanceWeek();
  } finally {
    off();
  }
  const m = kickOff.match;
  if (!m) return;
  const { seed, weather, injuryRate, goldenPoint, aiCoach, difficultyEdge, breakRuleSides, aiRival } = m.live;
  const coaches = [...(aiCoach ?? [])];
  if (opts.playerAiCoach) {
    const side = m.fixture.homeId === getState().clubId ? 'home' as const : 'away' as const;
    if (!coaches.includes(side)) coaches.push(side);
  }
  const length = fullMatch();
  const result = runMatch(m.home, m.away, {
    seed, weather, length,
    ...(injuryRate !== undefined ? { injuryRate } : {}),
    // The rival's difficulty edge (N12.2): Hard and Easy play him up or down, as matchday does.
    ...(difficultyEdge ? { difficultyEdge } : {}),
    ...(coaches.length ? { aiCoach: coaches } : {}),
    // The rival's plan changes at the breaks (N14.1), as fast-forward plays it.
    ...(aiRival ? { aiRival } : {}),
    ...(breakRuleSides?.length ? { breakRuleSides } : {}),
    ...(goldenPoint ? { goldenPoint } : {}),
  });
  bus.emit('match:finished', { fixture: m.fixture, result });
}

/** Matchday's toast for a forfeited round (systems/matchday.ts): "… Round 9 forfeited (0–24)." */
export const FORFEITED = / forfeited \(\d+–\d+\)\.$/;

/** Play `seasons` seasons from a new game (or an old save built from it) and check as we go. */
export function runSoak(opts: SoakOptions): SoakResult {
  const t0 = Date.now();
  const config = opts.mode === 'persona' ? (typeof opts.persona === 'string' ? personaById(opts.persona) : opts.persona) : undefined;
  if (opts.mode === 'persona' && !config) throw new Error('persona mode requires a persona config or id');
  bus.clear();
  const problems: string[] = [];
  let initialLoad: SaveHealth | undefined;
  const failedLoad = (message: string): SoakResult => {
    const career = emptyCareerMetrics();
    career.saves.push({ season: 0, ok: false, repairs: [], changed: false, message });
    return { seed: opts.seed, mode: opts.mode, ...(config ? { persona: config, career, pack: opts.pack ?? 'au', difficulty: opts.difficulty ?? 'normal', fromSave: opts.fromSave !== undefined } : {}),
      ...(opts.fromVersion !== undefined ? { fromVersion: opts.fromVersion } : {}),
      start: { bestNine: 0, rivalMean: 0, rivalRange: [0, 0] }, seasons: [], problems: [message], ms: Date.now() - t0 };
  };
  if (opts.fromSave !== undefined) {
    const res = migrateState(opts.fromSave);
    if (!res.ok) return failedLoad(`save failed to migrate: ${res.message}`);
    initialLoad = { season: res.state.season, ok: true, repairs: res.repairs, changed: res.outcome === 'repaired' };
    loadState(res.state);
  } else {
    createNewGame(`Soak ${opts.seed}`, opts.seed, { difficulty: opts.difficulty, pack: opts.pack ?? 'au' });
    initLeague(getState());
    if (opts.fromVersion !== undefined) {
      const res = migrateState(asOldSave(getState(), opts.fromVersion));
      if (!res.ok) return failedLoad(`v${opts.fromVersion} save failed to migrate: ${res.message}`);
      initialLoad = { season: res.state.season, ok: true, repairs: res.repairs, changed: true };
      loadState(res.state);
    }
  }
  if (opts.liveRivals) setState({ settings: { ...getState().settings, liveRivals: true } });
  registerAllSystems();
  const observer = config ? observeCareer(s => bestNineMean(s.squad)) : undefined;
  if (observer && initialLoad) observer.metrics.saves.push(initialLoad);
  const manager = config ? createPersonaManager(config, opts.seed, { buildFirstFree, weeklyNet }) : undefined;
  const matchUsed = config ? measuredMatch() : undefined;
  const seasons: SeasonSample[] = [];
  let minMoney = getState().money;
  // The season's P&L (#161): every money movement, by line, checked against the
  // balance at the rollover so a write that skips the ledger shows up.
  let tally = emptyTally();
  let seasonStartMoney = getState().money;
  // A save loaded mid-season already has this season's earlier weeks on its books;
  // the tally starts here, so the check subtracts what was booked before the load.
  let opening: FinanceTally = emptyTally();
  {
    const s0 = getState();
    const open = s0.finance.find((e) => e.season === s0.season);
    if (open) for (const l of FINANCE_LINES) opening[l] = open[l];
  }
  bus.on('money:changed', ({ delta, reason }) => { tally[classifyReason(reason)] += delta; });
  let debtWeeks = 0, forcedSales = 0;
  bus.on('bankruptcy:warning', (e) => { debtWeeks++; forcedSales += e.forcedSales?.length ?? 0; });
  // A forfeit leaves only the score on the fixture; matchday says so in a danger toast (finding 20).
  let forfeits = 0;
  bus.on('ui:notify', ({ text, kind }) => { if (kind === 'danger' && FORFEITED.test(text)) forfeits++; });
  const start = gapSample(getState());
  // The gap at the end of the regular season (after round SEASON_ROUNDS), kept
  // until the rollover sample; the start gap stands in if the season never got there.
  let gap: GapSample = start;
  // The finals cut and the record against the nearest-rated rivals at the same
  // moment (N12.1); a season loaded after round 24 falls back to its ladder finish.
  let regular: { madeFinals: boolean; wins: number; games: number } | null = null;
  let signed: Signed = { count: 0, fees: 0, overall: 0 };
  const note = (msg: string): void => {
    const s = getState();
    if (problems.length < 20) problems.push(`S${s.season}W${s.week}: ${msg}`);
  };
  const check = (s: GameState): void => {
    const failures = checkState(s);
    if (observer) {
      observer.metrics.stability.invariantFailures += failures.length;
      observer.metrics.stability.nonFinite += nonFinitePaths(s).length;
    }
    for (const p of failures) note(p);
  };
  check(getState());

  // Fast-forward plays every match headless; --live-rivals weeks are Advance Week (advanceWeekAsTapped).
  // --live-rivals: the rival-v-rival games and the styles they were played with (#249).
  // Plan changes are counted as each result lands (N14.2) and are not stored on the fixture.
  const styleGames: StyleGame[] = [];
  const planChanges = new Map<string, number>();
  const stopPlanChanges = opts.liveRivals
    ? onRivalPlanChanges((n) => { planChanges.set(`${n.round}:${n.homeId}`, n.switches); })
    : null;
  let styleFrom = 0;
  const tapped = opts.liveRivals || !!config;
  const play = tapped ? (fn: () => void): void => fn() : withFastForward;
  const playWeek = (): void => {
    if (tapped) advanceWeekAsTapped({ playerAiCoach: manager?.wantsLiveCalls() ?? false });
    else advanceWeek();
  };
  try {
  if (config) setSpendMode('manual');
  play(() => {
    for (let i = 0; i < (opts.weeks ?? opts.seasons * (WEEKS_PER_SEASON + (getState().preseason === undefined ? 0 : 2))); i++) {
      if (getState().sacked || (config && opts.weeks === undefined && seasons.length >= opts.seasons)) break;

      const before = getState().season;
      const styles = opts.liveRivals ? rivalStylesNow(getState()) : null;
      let ticking = false;
      try {
        observer?.openWeek();
        if (opts.mode === 'managed' || manager) {
          const w = manager ? manager.weekly() : manage();
          signed = { count: signed.count + w.count, fees: signed.fees + w.fees, overall: signed.overall + w.overall };
        }
        manager?.prepareMatch();
        observer?.beforeWeek();
        ticking = true;
        playWeek();
        manager?.spendPoints();
      } catch (err) {
        if (observer) {
          observer.metrics.stability.crashes++;
          if (ticking) observer.metrics.stability.thrownTicks++;
        }
        note(`${ticking ? 'tick' : 'decision'} threw: ${(err as Error).message}`);
        break;
      }
      if (weekHeld()) {
        if (observer) observer.metrics.stability.invariantFailures++;
        note('week still held after the match');
        break;
      }
      const s = getState();
      if (styles && s.season === before) styleGames.push(...newStyleGames(styles, s, planChanges));
      minMoney = Math.min(minMoney, s.money);
      check(s);
      observer?.afterWeek(manager?.takeLog());
      if (s.season === before && s.week === SEASON_ROUNDS + 1) {
        gap = gapSample(s);
        const near = recordAgainst(s, nearestRivals(s));
        regular = { madeFinals: finalsSeeds(s).includes(s.clubId), ...near };
      }
      if (s.season !== before) {
        const text = JSON.stringify(s);
        const back = migrateState(JSON.parse(text));
        if (!back.ok) note(`save does not reload: ${back.message}`);
        else if (JSON.stringify(back.state) !== text) note('save changes on reload');
        if (observer) {
          const health = careerRoundTrip(s, before);
          observer.metrics.saves.push(health);
          if (!health.ok) note(`persona save does not reload: ${health.message}`);
          check(getState());
        }
        const strengths = s.league.clubs.filter((c) => c.id !== s.clubId).map((c) => c.strength);
        // The season's record was pushed onto history by the rollover (fixtures season hook).
        const rec = s.history.find((h) => h.season === before);
        const played = (rec?.wins ?? 0) + (rec?.draws ?? 0) + (rec?.losses ?? 0);
        const moved = s.money - seasonStartMoney;
        if (Math.abs(tallyNet(tally) - moved) > 1) note(`ledger off: tallied ${Math.round(tallyNet(tally))}, balance moved ${Math.round(moved)}`);
        // The books the game keeps (#172) must say what the tally says, line by line.
        const books = s.finance.find((e) => e.season === before);
        if (!books) note(`no books for season ${before}`);
        else for (const l of FINANCE_LINES) if (Math.abs(books[l] - opening[l] - tally[l]) > 1) note(`books differ from the ledger: ${l} ${Math.round(books[l] - opening[l])} v ${Math.round(tally[l])}`);
        opening = emptyTally();
        seasons.push({
          season: before,
          money: s.money,
          minMoney,
          debtWeeks, forcedSales,
          squad: s.squad.length,
          freeAgents: s.freeAgents.length,
          saveBytes: text.length,
          rivalStrength: [Math.min(...strengths), Math.max(...strengths)],
          reputation: s.reputation,
          sacked: !!s.sacked,
          wins: rec?.wins ?? 0,
          draws: rec?.draws ?? 0,
          losses: rec?.losses ?? 0,
          marginPerGame: played ? Math.round((((rec?.pointsFor ?? 0) - (rec?.pointsAgainst ?? 0)) / played) * 10) / 10 : 0,
          ladderPosition: rec?.ladderPosition ?? 0,
          premiership: rec?.premiership ?? false,
          madeFinals: regular ? regular.madeFinals : (rec?.ladderPosition ?? 0) >= 1 && (rec?.ladderPosition ?? 0) <= 8,
          nearRivalWinRate: regular?.games ? Math.round((regular.wins / regular.games) * 1000) / 1000 : 0,
          nearRivalGames: regular?.games ?? 0,
          forfeits,
          ...gap,
          signings: signed.count,
          signingFees: signed.fees,
          signedOverall: signed.count ? Math.round((signed.overall / signed.count) * 10) / 10 : 0,
          finance: tally,
          styleMix: styleMixOf(styleGames.slice(styleFrom)),
        });
        styleFrom = styleGames.length;
        tally = emptyTally();
        seasonStartMoney = s.money;
        minMoney = s.money;
        gap = gapSample(s);
        regular = null;
        forfeits = 0;
        debtWeeks = 0; forcedSales = 0;
        signed = { count: 0, fees: 0, overall: 0 };
      }
    }
  });
  // Save growth: a season's save shouldn't keep getting bigger (history aside).
  if (seasons.length >= 3) {
    const first = seasons[0]!.saveBytes;
    const last = seasons[seasons.length - 1]!.saveBytes;
    if (last > first * 1.5) note(`save grew ${Math.round((last / first) * 100)}% over ${seasons.length} seasons (${first} → ${last} bytes)`);
  }
  observer?.finish();
  setState({});
  return { ...(config && observer ? { persona: config, career: observer.metrics, fromSave: opts.fromSave !== undefined } : {}), seed: opts.seed, mode: opts.mode, ...(config ? { difficulty: getState().settings.difficulty, pack: getState().pack === 'uk' ? 'uk' as const : 'au' as const } : { ...(opts.difficulty ? { difficulty: opts.difficulty } : {}), ...(opts.pack ? { pack: opts.pack } : {}) }), ...(matchUsed ? { match: { fieldLength: matchUsed.fieldLength, halfMinutes: matchUsed.halfMinutes, halves: matchUsed.halves, totalMinutes: matchUsed.totalMinutes } } : {}), ...(opts.fromVersion !== undefined ? { fromVersion: opts.fromVersion } : {}), ...(opts.liveRivals ? { liveRivals: true, styleGames } : {}), start, seasons, problems, ms: Date.now() - t0 };
  } finally {
    if (config) setSpendMode('auto');
    stopPlanChanges?.();
    observer?.dispose();
  }
}

interface RivalStylesNow {
  /** Each rival's style and strength as the week begins. */
  clubs: Map<string, { tactics: TeamTactics; strength: number; fielded: number; shape: NineShape }>;
  /** The rival-v-rival fixtures still to be played, by index. */
  open: number[];
}

/** The rivals' styles and the unplayed rival-v-rival fixtures, before a week is played (#249). */
function rivalStylesNow(s: GameState): RivalStylesNow {
  const clubs = new Map<string, { tactics: TeamTactics; strength: number; fielded: number; shape: NineShape }>();
  for (const c of s.league.clubs) {
    if (c.id === s.clubId) continue;
    const sheet = rivalSheet(c);
    const nine = (sheet.roster ?? []).filter((e) => e.stats).map((e) => overallRating({ stats: e.stats!, position: e.position }));
    clubs.set(c.id, {
      tactics: sheet.tactics ?? { attack: 'balanced', defence: 'slide' },
      strength: c.strength,
      fielded: nine.length ? nine.reduce((t, x) => t + x, 0) / nine.length : c.strength,
      shape: nineShape(sheet.roster ?? [], new Map((c.squad ?? []).map((p) => [p.id, p.age] as const))),
    });
  }
  const open: number[] = [];
  s.league.fixtures.forEach((f, i) => {
    if (!f.result && f.homeId !== s.clubId && f.awayId !== s.clubId) open.push(i);
  });
  return { clubs, open };
}

/** The rival-v-rival games the week played, with the styles they began it with. Same season only. */
function newStyleGames(was: RivalStylesNow, s: GameState, planChanges: ReadonlyMap<string, number>): StyleGame[] {
  const out: StyleGame[] = [];
  for (const i of was.open) {
    const f = s.league.fixtures[i];
    const home = f && was.clubs.get(f.homeId);
    const away = f && was.clubs.get(f.awayId);
    if (!f?.result || !home || !away) continue;
    const { homeScore: h, awayScore: a } = f.result;
    out.push({
      home: home.tactics, away: away.tactics, homeStrength: home.strength, awayStrength: away.strength,
      homeScore: h > a ? 1 : h === a ? 0.5 : 0,
      switches: planChanges.get(`${f.round}:${f.homeId}`) ?? 0,
      homeFielded: home.fielded, awayFielded: away.fielded,
      homeShape: home.shape, awayShape: away.shape,
    });
  }
  return out;
}

/** Distinct attack and defence styles, and the break-rule switches, in these games (N14.2). */
export function styleMixOf(games: readonly StyleGame[]): StyleMix {
  const attacks = new Set<string>();
  const defences = new Set<string>();
  let switches = 0;
  for (const g of games) {
    attacks.add(g.home.attack);
    attacks.add(g.away.attack);
    defences.add(g.home.defence);
    defences.add(g.away.defence);
    switches += g.switches;
  }
  return { attacks: attacks.size, defences: defences.size, switches, games: games.length };
}

/** One style's season (#249): its games, mean score, the score its strength gaps alone predict, and one standard error. */
export interface StyleRow {
  style: string;
  games: number;
  score: number;
  expected: number;
  se: number;
}

/** Strength gaps are grouped in bands this wide (rating points) for the expected score. */
export const STYLE_GAP_BAND = 2;
/** Gaps beyond this many points share the outermost band. */
export const STYLE_GAP_MAX = 10;

/**
 * Each attack (or defence) style's score in rival-v-rival games against what its
 * strength gaps alone predict (#249): both sides of every game are a sample; a
 * side's expected score is the mean score of every side, whatever its style, with
 * the same strength gap (in STYLE_GAP_BAND-point bands). So a style that only
 * strong clubs play (All-out) is not flattered by their strength. The standard
 * error is the binomial one on the games; beyond two of them is beyond luck.
 */
export function styleTable(games: readonly StyleGame[], key: keyof TeamTactics): StyleRow[] {
  const { sides, expect } = bandedSides(games, key);
  const byStyle = new Map<string, { n: number; score: number; expected: number }>();
  for (const x of sides) {
    const t = byStyle.get(x.style) ?? { n: 0, score: 0, expected: 0 };
    t.n++;
    t.score += x.score;
    t.expected += expect(x.band);
    byStyle.set(x.style, t);
  }
  return [...byStyle.entries()]
    .map(([style, t]) => {
      const score = t.score / t.n;
      return { style, games: t.n, score, expected: t.expected / t.n, se: Math.sqrt(Math.max(score * (1 - score), 0.01) / t.n) };
    })
    .sort((a, b) => b.games - a.games);
}

/** Both sides of every game with their strength band, and the mean score of each band (#249). */
function bandedSides(games: readonly StyleGame[], key: keyof TeamTactics) {
  const band = (gap: number): number => Math.max(-STYLE_GAP_MAX, Math.min(STYLE_GAP_MAX, Math.round(gap / STYLE_GAP_BAND) * STYLE_GAP_BAND));
  const sides = games.flatMap((g) => [
    { style: g.home[key], against: g.away, gap: g.homeStrength - g.awayStrength, band: band(g.homeStrength - g.awayStrength), score: g.homeScore, shape: g.homeShape },
    { style: g.away[key], against: g.home, gap: g.awayStrength - g.homeStrength, band: band(g.awayStrength - g.homeStrength), score: 1 - g.homeScore, shape: g.awayShape },
  ]);
  const byBand = new Map<number, { n: number; sum: number }>();
  for (const x of sides) {
    const b = byBand.get(x.band) ?? { n: 0, sum: 0 };
    b.n++;
    b.sum += x.score;
    byBand.set(x.band, b);
  }
  const expect = (b: number): number => {
    const t = byBand.get(b)!;
    return t.sum / t.n;
  };
  return { sides, expect };
}

/** One style's mean nine shape over the sides that played it (#322 diagnostic). */
export interface ShapeRow {
  style: string;
  sides: number;
  shape: NineShape;
}

/** Each style's mean fielded-nine shape. Sides recorded without a shape are skipped. */
export function shapeTable(games: readonly StyleGame[], key: keyof TeamTactics): ShapeRow[] {
  const by = new Map<string, { n: number; sum: NineShape }>();
  for (const x of bandedSides(games, key).sides) {
    if (!x.shape) continue;
    const t = by.get(x.style) ?? { n: 0, sum: Object.fromEntries(SHAPE_KEYS.map((k) => [k, 0])) as unknown as NineShape };
    t.n++;
    for (const k of SHAPE_KEYS) t.sum[k] += x.shape[k];
    by.set(x.style, t);
  }
  return [...by].map(([style, t]) => ({ style, sides: t.n,
    shape: Object.fromEntries(SHAPE_KEYS.map((k) => [k, t.sum[k] / t.n])) as unknown as NineShape }))
    .sort((a, b) => b.sides - a.sides);
}

/** One attack's record against one opposing defence: level rating and against strength (#322 diagnostic). */
export interface VsDefenceRow {
  defence: string;
  sides: number;
  score: number;
  expected: number;
  se: number;
  level: number;
  levelScore: number;
}

/** An attack style's score split by the defence it faced, both season measures (#322). */
export function attackVsDefence(games: readonly StyleGame[], attack: string, within = STYLE_GAP_BAND): VsDefenceRow[] {
  const { sides, expect } = bandedSides(games, 'attack');
  const by = new Map<string, { n: number; score: number; expected: number; level: number; levelScore: number }>();
  for (const x of sides) {
    if (x.style !== attack) continue;
    const t = by.get(x.against.defence) ?? { n: 0, score: 0, expected: 0, level: 0, levelScore: 0 };
    t.n++;
    t.score += x.score;
    t.expected += expect(x.band);
    if (Math.abs(x.gap) <= within) {
      t.level++;
      t.levelScore += x.score;
    }
    by.set(x.against.defence, t);
  }
  return [...by].map(([defence, t]) => {
    const score = t.score / t.n;
    return { defence, sides: t.n, score, expected: t.expected / t.n, se: Math.sqrt(Math.max(score * (1 - score), 0.01) / t.n),
      level: t.level, levelScore: t.level ? t.levelScore / t.level : 0.5 };
  }).sort((a, b) => b.sides - a.sides);
}

/** Games whose clubs began the week within this many rating points: a level rating (N14.2). */
export function levelRated(games: readonly StyleGame[], within = STYLE_GAP_BAND): StyleGame[] {
  return games.filter((g) => Math.abs(g.homeStrength - g.awayStrength) <= within);
}

/** One style's wins ÷ games among level-rated games. A draw counts as half a win. */
export interface LevelStyleRow {
  style: string;
  games: number;
  score: number;
}

/**
 * Wins ÷ games for each style when the two clubs began within a level rating.
 * The mean to compare with is even (0.5): both sides of every game are counted.
 */
export function levelWinRates(games: readonly StyleGame[], key: keyof TeamTactics): LevelStyleRow[] {
  const sides = levelRated(games).flatMap((g) => [
    { style: g.home[key], score: g.homeScore },
    { style: g.away[key], score: 1 - g.homeScore },
  ]);
  const by = new Map<string, { n: number; score: number }>();
  for (const x of sides) {
    const t = by.get(x.style) ?? { n: 0, score: 0 };
    t.n++;
    t.score += x.score;
    by.set(x.style, t);
  }
  return [...by.entries()]
    .map(([style, t]) => ({ style, games: t.n, score: t.score / t.n }))
    .sort((a, b) => b.games - a.games);
}

/** More than 4 points from even. Logged for N13's owner; not tuned in this pass. */
export const LEVEL_OFF_MEAN = 0.04;

/** One style's fielded nine against its strength, and its wins ÷ games when the fielded nines were level (#322). */
export interface FieldedStyleRow {
  style: string;
  sides: number;
  /** Mean strength − fielded nine: how much of the rating the side leaves out (injured or out of position men). */
  shortfall: number;
  level: number;
  levelScore: number;
}

/** Per style, the strength its fielded nine leaves out, and wins ÷ games between level fielded nines (#322). Games without fielded nines are skipped. */
export function fieldedTable(games: readonly StyleGame[], key: keyof TeamTactics, within = STYLE_GAP_BAND): FieldedStyleRow[] {
  const by = new Map<string, { sides: number; short: number; level: number; score: number }>();
  for (const g of games) {
    if (g.homeFielded === undefined || g.awayFielded === undefined) continue;
    for (const [style, strength, me, op, score] of [
      [g.home[key], g.homeStrength, g.homeFielded, g.awayFielded, g.homeScore],
      [g.away[key], g.awayStrength, g.awayFielded, g.homeFielded, 1 - g.homeScore],
    ] as const) {
      const a = by.get(style) ?? { sides: 0, short: 0, level: 0, score: 0 };
      a.sides++;
      a.short += strength - me;
      if (Math.abs(me - op) <= within) {
        a.level++;
        a.score += score;
      }
      by.set(style, a);
    }
  }
  return [...by].map(([style, a]) => ({ style, sides: a.sides, shortfall: a.short / a.sides, level: a.level, levelScore: a.level ? a.score / a.level : 0.5 })).sort((x, y) => y.sides - x.sides);
}

/** Styles whose level-rated win rate sits more than LEVEL_OFF_MEAN from 0.5. */
export function offTheLevelMean(rows: readonly LevelStyleRow[]): LevelStyleRow[] {
  return rows.filter((r) => Math.abs(r.score - 0.5) > LEVEL_OFF_MEAN);
}

// ── Summary across seeds ─────────────────────────────────────────────────────

/** One season of one mode, averaged over every seed that reached it (#138). */
export interface SeasonSummary {
  mode: SoakMode;
  difficulty: Difficulty;
  season: number;
  runs: number;
  wins: number;
  draws: number;
  losses: number;
  marginPerGame: number;
  ladderPosition: number;
  /** Share of runs in the finals (madeFinals: the top eight). */
  finals: number;
  /** Finals appearances per run from season 1 to this one (N12.1): "makes the finals most seasons" reads off it. */
  finalsAppearances: number;
  /** Share of runs that won the premiership. */
  premierships: number;
  /** Share of runs sacked by the end of this season. */
  sacked: number;
  bestNine: number;
  rivalMean: number;
  /** bestNine − rivalMean. */
  gap: number;
  /** Wins ÷ games against the nearest-rated rivals over every run's games this season (N12.1; 0 with none). */
  nearRivalWinRate: number;
  /** Those games, summed over the runs. */
  nearRivalGames: number;
  /** Rounds forfeited, averaged over the runs (finding 20). */
  forfeits: number;
  rivalRange: [number, number];
  money: number;
  signings: number;
  signingFees: number;
  signedOverall: number;
  /** The start-of-game gap, averaged over the same runs (the same for every season row). */
  startGap: number;
  /** Mean money by line over the runs (#161). */
  finance: FinanceTally;
  /** Mean distinct attack and defence styles in the season's rival-v-rival games (0 without --live-rivals). */
  attackStyles: number;
  defenceStyles: number;
  /** Break-rule plan changes and the games they came from, summed over the runs. */
  breakSwitches: number;
  rivalGames: number;
}

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0);
const r1 = (n: number): number => Math.round(n * 10) / 10;
/** Shares to the percent (N12.1): one decimal turned 20 seeds' 5% steps into 10% ones. */
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** Average the fresh-game runs (not the old-save ones) by mode, difficulty and season. */
export function summariseSeasons(results: readonly SoakResult[]): SeasonSummary[] {
  const groups = new Map<string, SoakResult[]>();
  for (const r of results) {
    if (r.fromVersion !== undefined) continue;
    const key = `${r.mode}/${r.difficulty ?? 'normal'}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: SeasonSummary[] = [];
  for (const [key, runs] of groups) {
    const [mode, difficulty] = key.split('/') as [SoakMode, Difficulty];
    const seasonCount = Math.max(0, ...runs.map((r) => r.seasons.length));
    for (let i = 0; i < seasonCount; i++) {
      const rows = runs.flatMap((r) => (r.seasons[i] ? [r.seasons[i]!] : []));
      if (rows.length === 0) continue;
      const signedRows = rows.filter((s) => s.signings > 0);
      const nearGames = rows.reduce((t, s) => t + s.nearRivalGames, 0);
      const nearWins = rows.reduce((t, s) => t + Math.round(s.nearRivalWinRate * s.nearRivalGames), 0);
      const reached = runs.filter((r) => r.seasons[i]);
      out.push({
        mode, difficulty, season: rows[0]!.season, runs: rows.length,
        wins: r1(mean(rows.map((s) => s.wins))),
        draws: r1(mean(rows.map((s) => s.draws))),
        losses: r1(mean(rows.map((s) => s.losses))),
        marginPerGame: r1(mean(rows.map((s) => s.marginPerGame))),
        ladderPosition: r1(mean(rows.map((s) => s.ladderPosition))),
        finals: r2(mean(rows.map((s) => (s.madeFinals ? 1 : 0)))),
        finalsAppearances: r1(mean(reached.map((r) => r.seasons.slice(0, i + 1).filter((s) => s.madeFinals).length))),
        premierships: r2(mean(rows.map((s) => (s.premiership ? 1 : 0)))),
        sacked: r2(mean(rows.map((s) => (s.sacked ? 1 : 0)))),
        bestNine: r1(mean(rows.map((s) => s.bestNine))),
        rivalMean: r1(mean(rows.map((s) => s.rivalMean))),
        gap: r1(mean(rows.map((s) => s.bestNine - s.rivalMean))),
        nearRivalWinRate: nearGames ? r2(nearWins / nearGames) : 0,
        nearRivalGames: nearGames,
        forfeits: r1(mean(rows.map((s) => s.forfeits))),
        rivalRange: [Math.min(...rows.map((s) => s.rivalRange[0])), Math.max(...rows.map((s) => s.rivalRange[1]))],
        money: Math.round(mean(rows.map((s) => s.money))),
        signings: r1(mean(rows.map((s) => s.signings))),
        signingFees: Math.round(mean(rows.map((s) => s.signingFees))),
        signedOverall: r1(mean(signedRows.map((s) => s.signedOverall))),
        startGap: r1(mean(runs.map((r) => r.start.bestNine - r.start.rivalMean))),
        finance: Object.fromEntries(FINANCE_LINES.map((l) => [l, Math.round(mean(rows.map((s) => s.finance[l])))])) as FinanceTally,
        attackStyles: r1(mean(rows.map((s) => s.styleMix.attacks))),
        defenceStyles: r1(mean(rows.map((s) => s.styleMix.defences))),
        breakSwitches: rows.reduce((t, s) => t + s.styleMix.switches, 0),
        rivalGames: rows.reduce((t, s) => t + s.styleMix.games, 0),
      });
    }
  }
  return out;
}

/** Versions an old save can come from (every migration's starting point). */
export const OLD_VERSIONS: readonly number[] = MIGRATIONS.map((m) => m.from);
