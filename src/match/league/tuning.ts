// src/match/league/tuning.ts — every live-sim knob by name, for balance
// experiments (docs/specs/BAK-208-tuning.md, balance/README.md). The knobs
// stay where they live (LIVE in live.ts, FATIGUE, WRESTLE, the contest BASE,
// TRAIT_PTS, the preset tables); this module lists them as rugby league's
// knob tables and builds the registry over them (core/knobs.ts walks a dotted
// path such as "wrestle.gripBase", checks, applies, restores and lists, #1597).
// Overrides are module state: apply, run, restore — one experiment at a time,
// never in the game.
import { COUNTERS } from './counters';
import { SHAPES } from './attackingShapes';
import { FIT } from './fit';
import { BASE, MOMENTUM, RACE } from './contest';
import { PACE } from '../core/body';
import { knobRegistry, type Overrides } from '../core/knobs';
import { QUICK_TAP, TOUCH } from './touch';
import { SCRUM } from './scrum';
import { ERROR_ADVANTAGE } from './errorAdvantage';
import { PENALTY } from './penalties';
import { FATIGUE } from './fatigue';
import { GAS } from './gas';
import { LIVE } from './live';
import { ATTACK_PLAN_KEYS, PRESET_TABLES } from './presets';
import { NINES } from './rules';
import { BENCH } from './bench';
import { GOALS } from './goals';
import { EDGE_COST, TRAIT_PTS } from './traits';
import { WEATHER } from './weather';
import { RATING } from './spread';
import { BREAKS } from './breaks';
import { CALLS } from './calls';
import { KICKOFF } from './kickoff';
import { KICK_CONTEST } from './kickContest';
import { KICK_RETURN } from './live/kickReturn';
import { LAST_TACKLE, SECOND_KICKER } from './lastTackle';
import { DH_COVER } from './dummyHalfCover';
import { CHASE } from './chase';
import { LONG_KICK, RUNNING_LINES, WING_BOMB } from './tactics';
import { HELD_UP, WRESTLE } from './wrestle';
import { GOAL_LINE_STAND } from './goalLineStand';
import { CORNER_COVER } from './cornerCover';
import { LAPSE } from './lapse';
import { MORALE_EFFECT } from '../../data/morale';
import { SCUFFLE } from './scuffle';
import { BIN } from './sinbin';
import { PLAYS, POSTS_CHARGE } from './plays';
import { SPECIALS } from './specials';
import { DIFFICULTIES, DIFFICULTY } from '../../config';

/**
 * The difficulty's edge (N12.2) by name, `difficulty.hard.rivalEdge`: it lives
 * in config.ts's DIFFICULTY beside the club-side numbers (money, wages), which
 * are not match knobs, so only this field is named, read and written through.
 */
const DIFFICULTY_EDGE = Object.fromEntries(
  DIFFICULTIES.map((d) => [
    d,
    {
      get rivalEdge(): number {
        return DIFFICULTY[d].rivalEdge;
      },
      set rivalEdge(v: number) {
        DIFFICULTY[d].rivalEdge = v;
      },
    },
  ]),
);

/** Sheet adjustments used only by the headless balance harness. */
export const BALANCE_FIXTURE = { wingerSpeed: 0 };

/** The knob groups, by the first segment of a path. */
export const KNOBS = {
  shapes: SHAPES,
  counters: COUNTERS,
  fit: FIT,
  pace: PACE,
  live: LIVE,
  dhCover: DH_COVER,
  contest: BASE,
  momentum: MOMENTUM,
  race: RACE,
  fatigue: FATIGUE,
  gas: GAS,
  wrestle: WRESTLE,
  heldUp: HELD_UP,
  goalLineStand: GOAL_LINE_STAND,
  cornerCover: CORNER_COVER,
  lapse: LAPSE,
  morale: MORALE_EFFECT,
  runningLines: RUNNING_LINES,
  traits: TRAIT_PTS,
  edge: EDGE_COST,
  presets: PRESET_TABLES,
  rules: NINES,
  bench: BENCH,
  touch: TOUCH,
  quickTap: QUICK_TAP,
  scrum: SCRUM,
  errorAdvantage: ERROR_ADVANTAGE,
  penalty: PENALTY,
  weather: WEATHER,
  rating: RATING,
  calls: CALLS,
  kickoff: KICKOFF,
  kickContest: KICK_CONTEST,
  kickReturn: KICK_RETURN,
  lastTackle: LAST_TACKLE,
  secondKicker: SECOND_KICKER,
  chase: CHASE,
  longKick: LONG_KICK,
  wingBomb: WING_BOMB,
  breaks: BREAKS,
  goals: GOALS,
  bin: BIN,
  scuffle: SCUFFLE,
  plays: PLAYS,
  postsCharge: POSTS_CHARGE,
  specials: SPECIALS,
  difficulty: DIFFICULTY_EDGE,
  balanceFixture: BALANCE_FIXTURE,
} as const;

export type { Overrides };

const KICKS = ['long', 'bomb', 'grubber', 'chip', 'cross-field'];
const ZONES = ['own20', 'ownHalf', 'midfield', 'attackingHalf', 'redZone'];

/**
 * May this path create a key that isn't there yet? Only an attack preset's
 * plan fields (its base or a zone) and kick biases, which the tables list
 * sparsely; every other path must name an existing number, so a typo fails.
 */
function creatable(parts: readonly string[]): boolean {
  if (parts[0] !== 'presets' || parts[1] !== 'attack' || parts.length < 5) return false;
  let i = 3;
  if (parts[i] === 'zones') {
    if (!ZONES.includes(parts[i + 1] ?? '')) return false;
    i += 2;
  } else if (parts[i] === 'base') i += 1;
  else return false;
  const rest = parts.slice(i);
  if (rest.length === 1) return ATTACK_PLAN_KEYS.includes(rest[0]!);
  return rest.length === 2 && rest[0] === 'kickBias' && KICKS.includes(rest[1]!);
}

/**
 * Rugby league's registry: the shared mechanism (core/knobs.ts) instantiated
 * with this league's tables and its sparse-path rule. The exports below keep
 * the names every importer and the harness already use.
 */
const REGISTRY = knobRegistry(KNOBS, { creatable, hint: 'see `npm run balance -- --list`' });

/** Problems with a set of overrides, one line each (empty when it is fine). */
export function checkTuning(over: Overrides): string[] {
  return REGISTRY.check(over);
}

/**
 * Apply overrides; returns a function that puts every knob back exactly as it
 * was. Throws on an unknown path or a non-number value, before changing anything.
 */
export function applyTuning(over: Overrides): () => void {
  return REGISTRY.apply(over);
}

/** Every numeric knob and its current value, by path (for `--list` and the docs). */
export function listKnobs(): { path: string; value: number }[] {
  return REGISTRY.list();
}
