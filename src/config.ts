// Game constants — see ARCHITECTURE.md §3. This file is the single source of
// truth for tuning values shared across sim, systems, data, and rendering. The
// league's shape (rounds, finals, players on field, squad size, the rating
// centre) comes from the active content pack (src/content, #361) and is
// re-exported here under its old names.
import { activeLeague } from './content';

const league = activeLeague();

export const GRID_W = 36;            // club grounds grid (tiles)
export const GRID_H = 21;
export const TILE_W = 64;            // iso tile screen width (2:1 diamond)
export const TILE_H = 32;
export const SEASON_ROUNDS = league.seasonRounds;  // AU: 24, home & away vs 15 rivals + repeats
export const FINALS_WEEKS = league.finalsWeeks;    // AU: 3, weeks 25-27 if qualified
export const WEEKS_PER_SEASON = SEASON_ROUNDS + FINALS_WEEKS;
export const SQUAD_CAP = league.squadCap;
// A full match-day side (five and a bench of five). NOT a rule for the player's club: there is no
// minimum squad, volunteers make up a short club's numbers. Rivals are kept at or above it so they stay playable.
export const SQUAD_MIN = league.squadMin;
/** Points awarded to the non-forfeiting side when a club has nobody fit to play. */
export const FORFEIT_SCORE = league.forfeitScore;
/** Soft retirement age — chance ramps from here to RETIRE_HARD_AGE (GitHub #5). */
export const RETIRE_SOFT_AGE = 34;
/** Hard retirement age — players at/above this always retire at season rollover. */
export const RETIRE_HARD_AGE = 38;
/** Players on the floor per side. */
export const ON_FIELD = league.onField;
/** Unused in a League career, kept because historical ledger tests reconcile pre-v28 opening balances. */
export const STARTING_MONEY = 200_000;
export const STAT_MAX = 100;

/**
 * The league's rating centre and where a new game starts against it (N5, #140).
 * Rival strength is the mean overall of a club's best five; the content
 * pack's rivals (data/league.ts) are spread around MEAN, and systems/rivals.ts
 * pulls their development back toward it. The player's starting squad is generated like a
 * rival's: START_STARS stars for a hero, one first-grader per position around
 * START_FIRST_GRADE (moved by the difficulty's startRating), and depth players
 * START_DEPTH_GAP below, so on Normal the best five starts level with the rival
 * mean (within a point) instead of thirteen above it; #148 moved it down from
 * two above so an idle club is a mid-table side in its first season.
 * The free-agent pool sits around the league too (N12): a new club's pool is
 * generated around MEAN − POOL_BELOW (a level club's first-grader, so the
 * Recruit screen is not a shop), and scouting lifts it from there
 * (systems/freeagency.ts poolTarget). Assumed (needs Leon). The values are the
 * content pack's (AU: MEAN 55, one star, first grade 52, depth 8 below, pool 3
 * below; src/content/au.ts).
 */
export const LEAGUE = league.rating;

// Rough starting progression values (#539). #547 owns tuning.
export const PROGRESSION = {
  WEEKLY_XP: 10,
  STARTER_XP: 40,
  BENCH_XP: 20,
  /** For every 5 points, and for every 5 rebounds and assists together. */
  SCORING_XP: 5,
  PLAY_XP: 5,
  POTM_XP: 20,
  /** × the XP for what a man does in a match, with an Assistant Coach. */
  ASSISTANT_COACH_MULT: 2,
  XP_PER_LEVEL: 100,
  POINTS_PER_LEVEL: 1,
  FACILITY_XP_BONUS: 0.10,
  FACILITY_XP_CAP: 0.50,
} as const;

// Crowd, debt and legacy finance quote settings.
export const ECON = {
  // Attendance drives the crowd display. matchCashQuote sets venue and sponsor payments.
  ATTEND_BASE: 300,               // demand at reputation 0
  ATTEND_PER_REP: 30,             // × reputation
  FORM_GAMES: 5,
  FORM_SWING: 0.25,
  BIG_MATCH_MULT: 1.2,
  FINALS_MULT: 1.5,
  /** Seats by home court level (the `grandstand` in a save); [0] is the Tin Shed every club starts with. */
  CAPACITY: [2_000, 3_500, 5_000, 6_500],
  BANKRUPTCY_WARN: 0,             // balance < 0 → warning
  FORCED_SALE_FLOOR: -100_000,    // balance < this → forced sales (#176: was −50k, so the red is a warning first)
  FORCED_SALE_MORALE_HIT: 10,     // squad-wide morale −10 per forced sale
  // Unused as a League career charge, kept because Finance summaries and QA read the estimate.
  OVERHEAD_WEEKLY: 1_500,
} as const;

// Board objectives, finals prize money and the sacking state (GitHub #47).
// Patience is the board's tolerance: each missed objective costs one point, a
// clean sweep earns one back, and zero means the player is sacked. A premiership
// season is never a sacking, even when patience lands on zero (#692).
export const BOARD = {
  MAX_PATIENCE: 5,
  START_PATIENCE: 5,
  REP_PER_MET: 2,            // reputation for each objective met
  GRANT_PER_MET: 10_000,     // one-off cash grant for each objective met (#176: was 15k)
  BUILD_TARGET_EXTRA: 2,     // 'build' objective: facilities beyond the current count
  LOAN_CAP: 50_000,          // most the board advances for renewals in a season (N14.3), repaid at the rollover
} as const;

/** Unused for League career payouts, kept because Classic board review and the Money Guide read it. */
export const PRIZE = {
  PER_FINALS_WEEK: 15_000,   // each finals match the club played in
  GRAND_FINAL: 25_000,       // extra for reaching the grand final
  PREMIERSHIP: 75_000,       // extra for winning it
} as const;

/** Weekly morale dynamics (systems/morale.ts). Morale is clamped to 1..100, neutral 50. */
export const MORALE = {
  NEUTRAL: 50,
  WIN: 4,                // result swing for the player's match this week
  LOSS: -4,
  DRIFT: 0.2,            // fraction of the gap to NEUTRAL recovered per week
  LOW_PAY_RATIO: 0.8,    // wage below this × the market wage for the player's overall = unhappy
  LOW_PAY_PENALTY: -1,
  EXPIRING_WEEKS: 8,     // contract with this many weeks or fewer left = unsettled
  EXPIRING_PENALTY: -1,
} as const;

/** The All-Star weekend (docs/specs/basketball-all-star.md, systems/allStar.ts). How the contests
 *  themselves play is ALLSTAR in match/hoops/allstar/knobs.ts. */
export const ALL_STAR = {
  WEEK: 16,
  TOP: 8,              // a man must rank this high in the league for the event
  REP: [3, 1, 0, 0],   // reputation for 1st to 4th (supporters are 30 a point)
  MORALE: [8, 4, 2, 2],
} as const;

/** Random events deck (GitHub #75, systems/events.ts). With a 2-week gap and a
 *  40% weekly chance after it, a card turns up about every 3.5 weeks. */
export const EVENTS = {
  MIN_GAP_WEEKS: 2,   // weeks after a card before another can be drawn
  WEEKLY_CHANCE: 0.4, // chance per eligible week
  MAX_PENDING: 2,     // no new card while this many are unanswered
  ANSWER_WEEKS: 2,    // weeks to answer before the default choice is taken
  FRESH_SEASONS: 2,   // a card drawn in this many seasons back waits while a fresher one can be drawn (#1646)
} as const;

/** The Welfare Manager multiplier for an event card's listed incident chance. */
export const WILDCARDS = {
  WELFARE_CHANCE: 0.5,
} as const;

/**
 * Feature flags. `cosmeticKits` (GitHub #79) turns on the kit designer; it is on
 * and everything in it is free. It exists only so a future monetisation decision
 * (BAK-205: cosmetics only, never pay-to-win) could gate extra patterns without
 * code changes. Kits never touch gameplay.
 */
export const FEATURES = {
  cosmeticKits: true,
} as const;

/** Moving and demolishing facilities on the grounds (GitHub #78). */
export const GROUNDS = {
  MOVE_FEE_RATE: 0.1,         // move fee = 10% of the build cost
  DEMOLISH_REFUND_RATE: 0.3,  // demolish refund = 30% of build + upgrades
} as const;

/** Contracts screen (GitHub #40). */
export const CONTRACTS = {
  WARN_WEEKS: [8, 4, 1] as readonly number[], // toast when this many weeks remain
  RENEW_FEE_WEEKS: 2,       // Unused in a League career, kept because legacy renewal fee tests exercise its formula.
  RENEW_MORALE_SWING: 0.15, // Unused in a League career, kept because legacy renewal wage tests exercise its formula.
  NEW_CONTRACT_WEEKS: 52,
  SELL_PER_OVERALL_SQ: 10,  // Unused in a League career, kept because legacy transfer quote tests exercise its formula.
  RENEW_REP_PREMIUM: 0.25, // Unused in a League career, kept because legacy renewal wage tests cover reputation premiums.
  RENEW_SEASON_INFLATION: 0.04, // Unused in a League career, kept because legacy renewal wage tests cover season premiums.
} as const;

// Difficulty includes match and squad settings and multipliers for legacy finance quotes.
// League careers get their opening cash from FINANCE_STARTING_CASH.
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
export const DEFAULT_DIFFICULTY: Difficulty = 'normal';

export interface DifficultyMultipliers {
  startingMoney: number;
  wages: number;
  injuryRate: number;
  /**
   * Rating points the player's rival plays with on every stat of every player,
   * starters and bench, after the rating spread (N12.2; tuning reference §19,
   * `difficulty.<d>.rivalEdge` in the harness). Positive on Hard, negative on Easy.
   */
  rivalEdge: number;
  /** Rating points added to the starting squad's targets (new games only). */
  startRating: number;
  /** × ECON.OVERHEAD_WEEKLY in the legacy running-cost estimate. */
  overhead: number;
  /**
   * × Classic finals payouts and board grant quotes (board.ts).
   */
  prize: number;
  /** Legacy gate multiplier. League venue payments use matchCashQuote. */
  gate: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyMultipliers> = {
  easy: { startingMoney: 1.5, wages: 0.9, injuryRate: 0.7, rivalEdge: -2, startRating: 4, overhead: 0.8, prize: 0.85, gate: 0.96 },
  normal: { startingMoney: 1, wages: 1, injuryRate: 1, rivalEdge: 0, startRating: 0, overhead: 1, prize: 1, gate: 1 },
  hard: { startingMoney: 0.75, wages: 1.15, injuryRate: 1.4, rivalEdge: 0.5, startRating: -4, overhead: 1.2, prize: 1.2, gate: 1 },
};

/** Whole dollars after a difficulty factor. ×1 leaves an integer amount unchanged. */
export function scaledMoney(amount: number, factor: number): number {
  return Math.round(amount * factor);
}

/** Multipliers for a difficulty; unknown/missing values fall back to Normal. */
export function difficultyMultipliers(d: Difficulty | undefined): DifficultyMultipliers {
  return DIFFICULTY[d ?? DEFAULT_DIFFICULTY] ?? DIFFICULTY[DEFAULT_DIFFICULTY];
}

// Club colours (GitHub #48). A curated palette only, so the picker can never
// produce an unreadable kit: no greens (they vanish on the pitch) and every
// primary/secondary pairing the form allows is far enough apart to read. The
// stored value is still the plain hex pair on league.clubs[player].colors.
export const PLAYER_PRIMARY_COLORS: readonly string[] = [
  '#f4d03f', // gold
  '#c0392b', // crimson
  '#2e6fd8', // royal blue
  '#e67e22', // orange
  '#8e44ad', // purple
  '#16a0b8', // teal
  '#ecf0f1', // white
  '#1a1a2e', // navy-black
];
export const PLAYER_SECONDARY_COLORS: readonly string[] = [
  '#1a1a2e', // navy-black
  '#ffffff', // white
  '#f4d03f', // gold
  '#c0392b', // crimson
  '#2e6fd8', // royal blue
  '#e67e22', // orange
];
export const DEFAULT_PLAYER_COLORS: [string, string] = ['#f4d03f', '#1a1a2e'];
/** Minimum RGB distance between a club's two colours for the picker to accept them. */
export const MIN_COLOR_PAIR_DISTANCE = 120;

function hexDistance(a: string, b: string): number {
  const p = (h: string, i: number): number => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return Math.hypot(p(a, 0) - p(b, 0), p(a, 1) - p(b, 1), p(a, 2) - p(b, 2));
}

/** True when both colours are palette members and contrast enough with each other. */
export function isValidColorPair(primary: string, secondary: string): boolean {
  return (
    PLAYER_PRIMARY_COLORS.includes(primary) &&
    PLAYER_SECONDARY_COLORS.includes(secondary) &&
    hexDistance(primary, secondary) >= MIN_COLOR_PAIR_DISTANCE
  );
}

/** True when two hex colours are far enough apart to read as different (palette not enforced). */
export function colorsContrast(a: string, b: string, min = MIN_COLOR_PAIR_DISTANCE): boolean {
  return hexDistance(a, b) >= min;
}


/**
 * Star bands (docs/specs/star-bands.md): the half-star a player's
 * overall shows. Stretched so the league average (~55) reads 3★, a new Local
 * squad about 2★, and 5★ is rare (82+; about 1–3% of the league by seasons
 * 5–10). Steps are 6 points wide at the bottom, then 7, 8 and 10 at the top,
 * so the last stars are the hardest to reach. Display only: no stat, wage or
 * save changes. Potential (systems/potential.ts) uses the same bands.
 */
export const STAR_BANDS: readonly { minOverall: number; stars: number }[] = [
  { minOverall: 0, stars: 0.5 },
  { minOverall: 26, stars: 1 },
  { minOverall: 32, stars: 1.5 },
  { minOverall: 38, stars: 2 },
  { minOverall: 44, stars: 2.5 },
  { minOverall: 50, stars: 3 },
  { minOverall: 57, stars: 3.5 },
  { minOverall: 64, stars: 4 },
  { minOverall: 72, stars: 4.5 },
  { minOverall: 82, stars: 5 },
];
