// src/match/balance/plan.ts — a balance experiment as data (balance/README.md):
// scenarios (who plays whom, on what legs) × variants (knob overrides, by
// hand or as a sweep) × seeds. Pure: parse, check and expand; the runner
// (scripts/balance.ts) plays the cells and report.ts writes them up.
import type { Position } from '../../core/state';
import { WEEKLY_FATIGUE } from '../../data/cards';
import { STANDARD_POSITIONS } from '../league/sheets';
import { POSITIONS } from '../../data/player';
import type { RosterStats, WeatherKind } from '../../sim/events';
import { DIFFICULTIES, type Difficulty } from '../../config';
import { isCoachCall, type CoachCall } from '../league/calls';
import { isPlayId, type PlayId } from '../../data/plays';
import { isSpecialId, type SpecialId } from '../../data/specials';
import { isTraitId, type TraitInstance } from '../../data/traits';
import { isRotation, type Rotation } from '../league/bench';
import { isLegs, type Legs } from '../league/fatigue';
import { isAttackPreset, isDefencePreset, type AttackPreset, type TeamTactics } from '../league/presets';
import { checkTuning, type Overrides } from '../league/tuning';
import type { StyleFit } from '../league/fit';

/** Position groups match league/presets.ts; exact positions override their group. */
export const POSITION_GROUPS = {
  backs: ['fullback', 'winger', 'centre'],
  halves: ['five-eighth', 'halfback'],
  pack: ['hooker', 'prop', 'second-row', 'lock'],
} as const;

export interface SideSpec {
  /** A league club's generated roster (lab sheets); otherwise a flat squad of `rating`. */
  club?: string;
  /** Every stat of every player (default 60) when no club is given. */
  rating?: number;
  /** Per-stat overrides on the flat squad (e.g. stamina 30). */
  stats?: Partial<RosterStats>;
  /** Apply the actual Card week sheet rules to the first starter at this position and track his injuries. */
  weeklyFatigue?: { position: Position; points: number; injuryRisk?: number; compareWith?: string };
  /** Applied after flat stats, to starters and bench; exact positions win over groups. */
  positionStats?: Partial<Record<keyof typeof POSITION_GROUPS | Position, Partial<RosterStats>>>;
  /** Traits given to every man (starters and bench) at a position or in a group, on top of `traits`; exact positions win over groups ("prop": Wrecking Ball II, for specials). */
  positionTraits?: Partial<Record<keyof typeof POSITION_GROUPS | Position, TraitInstance[]>>;
  tactics?: Partial<TeamTactics>;
  /** Harness-only starting fit fixture; playing stats stay unchanged. Unspecified styles still read the sheet. */
  fit?: Partial<StyleFit>;
  /** Special skills: none (default for a flat squad), as rolled (default for a club), all superstars. */
  traits?: 'none' | 'gen' | 'stars';
  /** Interchange players, 0–4 (default 4; a flat squad's bench has the squad's stats). */
  bench?: number;
  /** How hard the coach rotates them: off / standard (default) / heavy. */
  rotation?: Rotation;
  /**
   * A squad-built side (N12.2), a new squad every seed, played through the game's
   * own sheet builder and the coach's pick by slot as matchday.ts builds it:
   * `player` a new game's squad (one star, a first-grader and a depth man a
   * position) and its opening lineup; `rival` a rival club's generated squad of
   * strength `rating`, or level with the other side's best nine when `rating` is
   * left out. `traits`, `tactics`, `bench` and `rotation` override what it gets.
   */
  squad?: 'player' | 'rival';
  /**
   * A `rival` squad whose nine reads as this attack under the style thresholds
   * (RIVAL_STYLE, tuning §28): each seed draws rival squads until one does, so
   * a style's own squads can be played against a level rival (#322).
   */
  style?: AttackPreset;
  /** A `player` squad's difficulty (its start rating); normal unless given. */
  difficulty?: Difficulty;
  /** A `player` squad with its star swapped for a first-grader at his position (what the squad's shape is worth). */
  noStar?: boolean;
  /** Set plays taken into the match (#326), in order, at most three (`plays.on` 0 ignores them). */
  plays?: PlayId[];
  /** This side is the rival of a player on this difficulty: it plays with the difficulty's edge after the spread (`difficulty.<d>.rivalEdge`), as matchday.ts gives it (N12.2). */
  rivalOf?: Difficulty;
}

export interface ScenarioSpec {
  /** Replay one of the legal Card Week draft choices as the home side. */
  cardWeekDraft?: import('./cardWeekDraft').DraftTrial;
  name: string;
  home: SideSpec;
  away: SideSpec;
  /** Starting legs: a lab preset or a number 0..1 (default fresh). */
  legs?: Legs | number;
  /** Play a single stretch of this many minutes instead of a whole match (e.g. just the closing stretch on tired legs). */
  minutes?: number;
  /** Rain or wind (2f); clear unless given. */
  weather?: WeatherKind;
  /** Sides with an AI coach (N9.6). Absent: both when `calls.ai.on`, else none. */
  aiCoach?: ('home' | 'away')[];
  /** A final (N9.4): golden point if level at full time. */
  finals?: boolean;
  /** Coach calls (#73) each side makes whenever it can, or only on a given tackle ("shift left on tackle 2"). */
  calls?: Partial<Record<'home' | 'away', CallRule[]>>;
  /** Plan changes at the breaks (N11): each made once, at the first break it names. */
  plans?: PlanRule[];
  /**
   * Sides that use the default break rule (N13.5). With `bothWays` a named
   * side stays the side as written: `away` is the opponent of a tracked home preset.
   */
  breakRule?: ('home' | 'away')[];
  /**
   * Matches for this scenario, instead of the plan's `seeds` (N13). A row that
   * has to be read closely (a preset's win rate) can ask for more than the
   * plan's smoke count. With `bothWays`, this many in each orientation.
   */
  seeds?: number;
  /**
   * The side the row is about. Its win rate is reported as Side win: that
   * side's wins as written, and with `bothWays` the same tactics' wins after
   * the sides are swapped.
   */
  track?: 'home' | 'away';
  /** Also play each seed with the sides swapped, and pool the tracked side's wins. */
  bothWays?: boolean;
}

export interface PlanRule {
  side: 'home' | 'away';
  /** The half-time break, or the first try scored (by either side, or by the other side: "after we concede"). */
  at: 'half-time' | 'try' | 'conceded';
  /** The new presets; what is left out stays as it is. */
  tactics: Partial<TeamTactics>;
}

export interface CallRule {
  call: CoachCall;
  play?: PlayId;
  /** A special (specials.md), with `call` 'special': the first man who can run it calls it. A side with a special rule waits for its calls, as the watched coach's side does, and the rule runs it late in a half if he never does. */
  special?: SpecialId;
  /** Only with this many tackles made in the set; any time it is allowed when absent. */
  tackle?: number;
}

export interface VariantSpec {
  name: string;
  tuning?: Overrides;
}

export interface Plan {
  name: string;
  description?: string;
  /** Matches per cell (seeds seedStart … seedStart + seeds − 1). */
  seeds: number;
  /** Leave out for whole matches (two configured halves, half-time, full time). A number plays one stretch of that many minutes instead, counts scaled to MATCH_MINUTES. */
  minutes?: number;
  seedStart?: number;
  /** Keep results per seed and fixture orientation for paired comparisons. */
  matchSamples?: boolean;
  /** Opt-in attack × defence matrix and compact tracked-side tables. */
  report?: 'matrix';
  /** Overrides under every variant (the experiment's fixed ground). */
  base?: Overrides;
  scenarios: ScenarioSpec[];
  /** Hand-written variants; a "baseline" with no overrides is added first unless one is listed. */
  variants?: VariantSpec[];
  /** Every combination of these values becomes a variant (crossed with `variants`). */
  sweep?: Record<string, number[]>;
}

/** One unit of work: a variant on a scenario. */
export interface Cell {
  variant: VariantSpec;
  scenario: ScenarioSpec;
}

export const cellKey = (c: { variant: { name: string }; scenario: { name: string } }): string => `${c.variant.name} | ${c.scenario.name}`;

/** Problems with a plan, one line each (empty when it is fine). */
export function checkPlan(p: Plan): string[] {
  const errs: string[] = [];
  if (p.report !== undefined && p.report !== 'matrix') errs.push('report must be matrix');
  if (p.matchSamples !== undefined && typeof p.matchSamples !== 'boolean') errs.push('matchSamples must be true or false');
  if (!p.name) errs.push('plan needs a name');
  if (!Number.isInteger(p.seeds) || p.seeds < 1) errs.push('seeds must be a whole number ≥ 1');
  if (p.minutes !== undefined && !(p.minutes > 0)) errs.push('minutes must be > 0 (or left out for whole matches)');
  if (!Array.isArray(p.scenarios) || p.scenarios.length === 0) errs.push('at least one scenario');
  const names = new Set<string>();
  for (const s of p.scenarios ?? []) {
    if (!s.name) errs.push('every scenario needs a name');
    if (names.has(s.name)) errs.push(`scenario "${s.name}" is listed twice`);
    names.add(s.name);
    if (s.minutes !== undefined && !(s.minutes > 0)) errs.push(`${s.name}: minutes must be > 0`);
    if (s.seeds !== undefined && (!Number.isInteger(s.seeds) || s.seeds < 1)) errs.push(`${s.name}: seeds must be a whole number ≥ 1`);
    if (s.track !== undefined && s.track !== 'home' && s.track !== 'away') errs.push(`${s.name}: track must be home / away`);
    if (s.bothWays && !s.track) errs.push(`${s.name}: bothWays needs track, the side whose wins are pooled`);
    if (s.weather !== undefined && !['clear', 'rain', 'wind'].includes(s.weather)) errs.push(`${s.name}: weather must be clear / rain / wind`);
    if (s.aiCoach !== undefined && (!Array.isArray(s.aiCoach) || s.aiCoach.some((x) => x !== 'home' && x !== 'away'))) errs.push(`${s.name}: aiCoach must list home / away`);
    if (s.cardWeekDraft && (!['cut-out-winger', 'offload'].includes(s.cardWeekDraft.play)
      || !['common', 'higher-rated', 'partner-absent'].includes(s.cardWeekDraft.pick)
      || (s.cardWeekDraft.edge !== undefined && (s.cardWeekDraft.play !== 'cut-out-winger' || !['left', 'right'].includes(s.cardWeekDraft.edge)))
      || Object.keys(s.home ?? {}).length > 0 || s.bothWays || s.away?.squad)) {
      errs.push(`${s.name}: Card Week draft needs a known play and pick, an empty home spec and a fixed opponent in the written orientation`);
    }
    for (const side of ['home', 'away'] as const) {
      for (const r of s.calls?.[side] ?? []) {
        if (!isCoachCall(r.call)) errs.push(`${s.name}: unknown call "${String(r.call)}" for ${side}`);
        if ((r.call === 'set-play' && !isPlayId(r.play)) || (r.play !== undefined && r.call !== 'set-play')) errs.push(`${s.name}: set-play calls must name a valid play`);
        if ((r.call === 'special' && !isSpecialId(String(r.special))) || (r.special !== undefined && r.call !== 'special')) errs.push(`${s.name}: special calls must name a valid special`);
      }
    }
    if (s.breakRule !== undefined && (!Array.isArray(s.breakRule) || s.breakRule.some((x) => x !== 'home' && x !== 'away'))) errs.push(`${s.name}: breakRule must list home / away`);
    for (const r of s.plans ?? []) {
      if (r.side !== 'home' && r.side !== 'away') errs.push(`${s.name}: a plan change needs side home / away`);
      if (!['half-time', 'try', 'conceded'].includes(r.at)) errs.push(`${s.name}: a plan change is at half-time / try / conceded`);
      if (r.tactics?.attack && !isAttackPreset(r.tactics.attack)) errs.push(`${s.name}: unknown attack preset "${r.tactics.attack}" in a plan change`);
      if (r.tactics?.defence && !isDefencePreset(r.tactics.defence)) errs.push(`${s.name}: unknown defence preset "${r.tactics.defence}" in a plan change`);
    }
    if (s.home?.rivalOf && s.away?.rivalOf) errs.push(`${s.name}: only one side is the rival (rivalOf)`);
    if (s.legs !== undefined && !(typeof s.legs === 'number' ? s.legs >= 0 && s.legs <= 1 : isLegs(s.legs))) errs.push(`${s.name}: legs must be fresh / late / spent or 0..1`);
    for (const [side, spec] of [['home', s.home], ['away', s.away]] as const) {
      if (!spec) {
        errs.push(`${s.name}: missing ${side}`);
        continue;
      }
      if (spec.weeklyFatigue !== undefined) {
        const fatigue = spec.weeklyFatigue;
        if (!fatigue || !STANDARD_POSITIONS.includes(fatigue.position) || !Number.isInteger(fatigue.points)
          || fatigue.points < WEEKLY_FATIGUE.MIN || fatigue.points > WEEKLY_FATIGUE.MAX
          || (fatigue.injuryRisk !== undefined && !(Number.isFinite(fatigue.injuryRisk) && fatigue.injuryRisk >= 0 && fatigue.injuryRisk <= 100))) {
          errs.push(`${s.name} ${side}: weeklyFatigue needs a Nines position, whole fatigue in range and optional base injury risk 0–100`);
        } else if (fatigue.compareWith !== undefined) {
          const control = p.scenarios.find(c => c.name === fatigue.compareWith);
          const target = control?.[side]?.weeklyFatigue;
          if (!control || target?.points !== WEEKLY_FATIGUE.MIN || target.position !== fatigue.position
            || target.injuryRisk !== fatigue.injuryRisk || (control.seeds ?? p.seeds) !== (s.seeds ?? p.seeds)) {
            errs.push(`${s.name} ${side}: weeklyFatigue.compareWith needs a fresh scenario for the same starter, risk and seeds`);
          }
        }
      }
      if (spec.positionStats !== undefined) {
        if (!spec.positionStats || typeof spec.positionStats !== 'object' || Array.isArray(spec.positionStats)) errs.push(`${s.name} ${side}: positionStats must be an object`);
        else for (const [position, stats] of Object.entries(spec.positionStats)) {
          if (![...POSITIONS, ...Object.keys(POSITION_GROUPS)].includes(position)) errs.push(`${s.name} ${side}: unknown position "${position}"`);
          if (!stats || typeof stats !== 'object' || Array.isArray(stats)) errs.push(`${s.name} ${side}: ${position} stats must be an object`);
          else for (const [key, value] of Object.entries(stats)) {
            if (!['speed', 'strength', 'stamina', 'handling', 'kicking', 'footyIQ'].includes(key)) errs.push(`${s.name} ${side}: unknown stat "${key}"`);
            else if (typeof value !== 'number' || !Number.isFinite(value) || value < 1 || value > 100) errs.push(`${s.name} ${side}: ${position}.${key} must be a number 1–100`);
          }
        }
      }
      if (spec.positionTraits !== undefined) {
        if (!spec.positionTraits || typeof spec.positionTraits !== 'object' || Array.isArray(spec.positionTraits)) errs.push(`${s.name} ${side}: positionTraits must be an object`);
        else for (const [position, list] of Object.entries(spec.positionTraits)) {
          if (![...POSITIONS, ...Object.keys(POSITION_GROUPS)].includes(position)) errs.push(`${s.name} ${side}: unknown position "${position}"`);
          if (!Array.isArray(list) || list.some((t) => !t || !isTraitId(String(t.id)) || ![1, 2, 3].includes(t.level))) errs.push(`${s.name} ${side}: ${position} traits must be a list of { id, level 1–3 }`);
        }
      }
      if (spec.fit !== undefined) {
        if (!spec.fit || typeof spec.fit !== 'object' || Array.isArray(spec.fit)) errs.push(`${s.name} ${side}: fit must be an object`);
        else for (const [style, value] of Object.entries(spec.fit)) {
          if (!isAttackPreset(style) && !isDefencePreset(style)) errs.push(`${s.name} ${side}: unknown fit style "${style}"`);
          else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1.5) errs.push(`${s.name} ${side}: fit.${style} must be a number 0–1.5`);
        }
      }
      for (const id of spec.plays ?? []) if (!isPlayId(id)) errs.push(`${s.name} ${side}: unknown play "${String(id)}"`);
      if (spec.plays && spec.plays.length > 3) errs.push(`${s.name} ${side}: at most 3 plays`);
      if (spec.tactics?.attack && !isAttackPreset(spec.tactics.attack)) errs.push(`${s.name} ${side}: unknown attack preset "${spec.tactics.attack}"`);
      if (spec.tactics?.defence && !isDefencePreset(spec.tactics.defence)) errs.push(`${s.name} ${side}: unknown defence preset "${spec.tactics.defence}"`);
      if (spec.traits && !['none', 'gen', 'stars'].includes(spec.traits)) errs.push(`${s.name} ${side}: traits must be none / gen / stars`);
      if (spec.bench !== undefined && !(Number.isInteger(spec.bench) && spec.bench >= 0 && spec.bench <= 4)) errs.push(`${s.name} ${side}: bench must be 0–4`);
      if (spec.rotation !== undefined && !isRotation(spec.rotation)) errs.push(`${s.name} ${side}: rotation must be off / standard / heavy`);
      if (spec.squad !== undefined && spec.squad !== 'player' && spec.squad !== 'rival') errs.push(`${s.name} ${side}: squad must be player / rival`);
      if (spec.squad !== undefined && spec.club !== undefined) errs.push(`${s.name} ${side}: a side is a club or a squad, not both`);
      if (spec.style !== undefined && !isAttackPreset(spec.style)) errs.push(`${s.name} ${side}: unknown style "${spec.style}"`);
      if (spec.style !== undefined && spec.squad !== 'rival') errs.push(`${s.name} ${side}: style needs squad rival`);
      if (spec.difficulty !== undefined && !DIFFICULTIES.includes(spec.difficulty)) errs.push(`${s.name} ${side}: difficulty must be easy / normal / hard`);
      if (spec.rivalOf !== undefined && !DIFFICULTIES.includes(spec.rivalOf)) errs.push(`${s.name} ${side}: rivalOf must be easy / normal / hard`);
    }
  }
  if (p.base) errs.push(...checkTuning(p.base).map((e) => `base: ${e}`));
  for (const v of p.variants ?? []) {
    if (!v.name) errs.push('every variant needs a name');
    if (v.tuning) errs.push(...checkTuning(v.tuning).map((e) => `${v.name}: ${e}`));
  }
  for (const [k, vals] of Object.entries(p.sweep ?? {})) {
    if (!Array.isArray(vals) || vals.length === 0) errs.push(`sweep ${k}: needs a list of values`);
    else errs.push(...checkTuning(Object.fromEntries([[k, vals[0]!]])).map((e) => `sweep ${e}`));
  }
  const vnames = expandVariants(p).map((v) => v.name);
  if (new Set(vnames).size !== vnames.length) errs.push('two variants share a name');
  return errs;
}

const fmt = (v: number): string => String(+v.toPrecision(6));

/** The plan's variants in run order: baseline first, then the hand-written ones crossed with the sweep. */
export function expandVariants(p: Plan): VariantSpec[] {
  const hand = p.variants?.length ? p.variants : [];
  const axes = Object.entries(p.sweep ?? {});
  let combos: Overrides[] = [{}];
  for (const [k, vals] of axes) combos = combos.flatMap((c) => vals.map((v) => ({ ...c, [k]: v })));
  const label = (o: Overrides): string => Object.entries(o).map(([k, v]) => `${k}=${fmt(v)}`).join(', ');
  const out: VariantSpec[] = [];
  const add = (name: string, tuning: Overrides): void => {
    out.push({ name, tuning: { ...(p.base ?? {}), ...tuning } });
  };
  if (!hand.some((v) => !v.tuning || Object.keys(v.tuning).length === 0)) add('baseline', {});
  const sources = hand.length ? hand : [{ name: '', tuning: {} }];
  for (const h of sources) {
    for (const c of combos) {
      const name = [h.name, label(c)].filter(Boolean).join(' · ') || 'baseline';
      if (name === 'baseline' && out.some((v) => v.name === 'baseline')) continue;
      add(name, { ...(h.tuning ?? {}), ...c });
    }
  }
  return out;
}

/** Every cell, variant-major (all scenarios of a variant run together). */
export function cellsOf(p: Plan): Cell[] {
  return expandVariants(p).flatMap((variant) => p.scenarios.map((scenario) => ({ variant, scenario })));
}
