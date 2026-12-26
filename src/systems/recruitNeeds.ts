// src/systems/recruitNeeds.ts — recruit by need (docs/specs/basketball-recruiting.md §4): the two things a
// side lacks beside its division, and what one free agent would change: the number he lifts, whose
// minutes he takes, whose promise that breaks, and whether he suits the plan. Every line carries the
// number it came from. Advice only: pure, no dice, nothing written.
import type { GameState, Lineup, Player, PlayerStats } from '../core/state';
import { overallRating, shownStats } from '../data/player';
import { DEFENCE_NAMES, OFFENCE_NAMES, BENCH, type Defence, type Offence } from '../match/club/plans';
import { clockText } from '../match/club/minutes';
import { autoPick, isSelectable, placeSigning, resolveLineup, type Resolved } from './lineup';
import { lineupAbsences } from './playerAvailability';
import { awayPlayerIds } from './playerAssignments';
import { plannedBreaks, plannedSeconds, plannedShares, type BrokenPlan } from './promises';

export type NeedId = 'shooting' | 'size' | 'handling' | 'rim' | 'depth';
type Side = Pick<Resolved, 'starters' | 'bench'>;

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/** The mean of `of` over the men starting in `slots`. An empty place is left out. */
const across = (side: Side, slots: readonly number[], of: (p: Player) => number): number =>
  mean(slots.flatMap((slot) => (side.starters[slot] ? [of(side.starters[slot]!)] : [])));

/** Each area: its name, what the number is, and the number. Whole numbers, so what is shown is what is ranked. */
export const NEEDS: Readonly<Record<NeedId, { name: string; from: string; unit: string; of: (side: Side) => number }>> = {
  // A centre's Shooting is not one of the four stats on his page, so nobody could check it.
  shooting: { name: 'shooting', from: 'your starters’ average Shooting, the centre left out', unit: '', of: (s) => across(s, [0, 1, 2, 3], (p) => p.stats.shooting) },
  size: { name: 'size', from: 'your five starters’ average height', unit: ' cm', of: (s) => across(s, [0, 1, 2, 3, 4], (p) => p.heightCm) },
  handling: { name: 'ball handling', from: 'your two starting guards’ average Handling', unit: '', of: (s) => across(s, [0, 1], (p) => p.stats.handling) },
  rim: { name: 'defence at the rim', from: 'your starting power forward’s and centre’s average Strength and Hoops IQ', unit: '', of: (s) => across(s, [3, 4], (p) => (p.stats.strength + p.stats.hoopsIQ) / 2) },
  depth: { name: 'depth', from: 'your five bench men’s average rating, an empty seat counting as 0', unit: '', of: (s) => s.bench.slice(0, BENCH.size).reduce((n, p) => n + overallRating(p), 0) / BENCH.size },
};
const NEED_IDS = Object.keys(NEEDS) as NeedId[];
const valueOf = (id: NeedId, side: Side): number => Math.round(NEEDS[id].of(side));

export interface Need {
  id: NeedId;
  /** Yours, and the average of every club in the division, yours included. */
  value: number;
  average: number;
  /** 1 is the best in the division. Level clubs share the better place. */
  rank: number;
  clubs: number;
}

/** Every club the coach's own meets in the league: his division, or the whole league outside a League career. */
function divisionRivals(state: GameState) {
  const { world, instances } = state.competitions ?? {};
  const own = world?.divisions.map((d) => instances?.find((i) => i.id === d.instanceId)).find((i) => i?.entrantIds.includes(state.clubId));
  return state.league.clubs.filter((c) => c.id !== state.clubId && c.squad && (!own || own.entrantIds.includes(c.id)));
}

/** The two areas the side ranks lowest in, worst first. Level ranks go to the one further under the average, in the division's own spread. */
export function sideNeeds(state: GameState): Need[] {
  const mine = resolveLineup(state.lineup, state.squad, lineupAbsences(state));
  const others = divisionRivals(state).map((c) => {
    const fit = c.squad!.filter((p) => isSelectable(p));
    return resolveLineup(autoPick(fit), fit);
  });
  return NEED_IDS.map((id) => {
    const value = valueOf(id, mine);
    const all = [value, ...others.map((side) => valueOf(id, side))];
    const average = mean(all);
    const spread = Math.sqrt(mean(all.map((v) => (v - average) ** 2))) || 1;
    return { id, value, average: Math.round(average), rank: 1 + all.filter((v) => v > value).length, clubs: all.length, under: (average - value) / spread };
  }).sort((a, b) => b.rank - a.rank || b.under - a.under).slice(0, 2).map(({ under: _, ...need }) => need);
}

/** Whether the side is under the division's average there. */
export const isLacking = (n: Need): boolean => n.value < n.average;

/** The stats a squad built for each plan was measured on (basketball-live-match.md §6.2). Balanced and Man were the yardstick. */
export const PLAN_STATS: Readonly<Partial<Record<Offence | Defence, readonly (keyof PlayerStats)[]>>> = {
  inside: ['strength'], perimeter: ['shooting'], gun: ['speed', 'handling'], motion: ['handling', 'hoopsIQ'],
  zone: ['strength'], press: ['speed', 'stamina'],
};

export interface SigningEffect {
  /** The lacking areas whose number goes up. */
  fixes: { id: NeedId; from: number; to: number }[];
  /** His own minutes, s, and who gives them up, most first. */
  minutes: number;
  takes: { player: Player; seconds: number }[];
  /** Promises his signing would break, or bring too close, that stand better now. */
  breaks: BrokenPlan[];
  /** The plans he suits: better than the man whose place he takes in every stat measured. */
  suits: { plan: Offence | Defence; stats: { key: keyof PlayerStats; value: number }[] }[];
}

/** How each promise stands in `lineup` with every man fit and home: 2 is broken, 1 is within the margin. Safe ones are left out. */
function promiseTrouble(lineup: Lineup, men: readonly Player[]): Map<string, BrokenPlan & { trouble: 1 | 2 }> {
  const fit = men.map((p) => ({ ...p, injuredWeeks: 0, suspendedWeeks: 0 }));
  const today = resolveLineup(lineup, fit);
  return new Map(plannedBreaks(fit, plannedShares(today.lineup, today)).map((b) => [b.player.id, { ...b, trouble: b.planned < b.promised ? 2 : 1 }]));
}

/** What signing `p` would do to the side as it is today, going where a signing goes (`placeSigning`). */
export function signingEffect(state: GameState, p: Player, needs: readonly Need[] = sideNeeds(state)): SigningEffect {
  const away = lineupAbsences(state);
  const squad = [...state.squad, p];
  const side = (lineup: Lineup, men: readonly Player[]) => {
    const today = resolveLineup(lineup, men, away);
    return { today, seconds: plannedSeconds(today.lineup, today) };
  };
  const placed = placeSigning(state.lineup, squad, p, awayPlayerIds(state)); // as prepareSigning places him
  const before = side(state.lineup, state.squad), after = side(placed.lineup, squad);
  // Judged with everyone fit: a hurt man whose place is taken finds out when he is back.
  const troubled = promiseTrouble(state.lineup, state.squad);
  const takes = state.squad.map((player) => ({ player, seconds: (before.seconds.get(player.id) ?? 0) - (after.seconds.get(player.id) ?? 0) }))
    .filter((t) => t.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  const slot = after.today.starters.findIndex((m) => m?.id === p.id);
  const over = slot >= 0 ? before.today.starters[slot]
    : before.today.bench.find((m) => !after.today.bench.some((q) => q.id === m.id));
  const shown = shownStats(p.position);
  return {
    fixes: needs.flatMap(({ id, value }) => { const to = valueOf(id, after.today); return to > value ? [{ id, from: value, to }] : []; }),
    minutes: after.seconds.get(p.id) ?? 0,
    takes,
    breaks: [...promiseTrouble(placed.lineup, squad).values()]
      .filter((b) => b.player.id !== p.id && b.trouble > (troubled.get(b.player.id)?.trouble ?? 0))
      .map(({ player, promised, planned }) => ({ player, promised, planned })),
    suits: over && after.seconds.has(p.id) ? [state.lineup.tactics.offence, state.lineup.tactics.defence].flatMap((plan) => {
      const keys = PLAN_STATS[plan];
      return keys?.every((k) => shown.includes(k) && Math.round(p.stats[k]) > Math.round(over.stats[k]))
        ? [{ plan, stats: keys.map((key) => ({ key, value: Math.round(p.stats[key]) })) }] : [];
    }) : [],
  };
}

// ── In words ────────────────────────────────────────────────────────────────

const surname = (p: Player): string => p.name.split(' ').pop() ?? p.name;
const STAT_WORDS: Readonly<Record<keyof PlayerStats, string>> = {
  speed: 'Speed', strength: 'Strength', stamina: 'Stamina', handling: 'Handling', shooting: 'Shooting', hoopsIQ: 'Hoops IQ',
};
const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const planName = (plan: Offence | Defence): string => (plan in OFFENCE_NAMES ? OFFENCE_NAMES[plan as Offence] : DEFENCE_NAMES[plan as Defence]);

export const needName = (id: NeedId): string => capital(NEEDS[id].name);
/** "191 cm, 8th of 8 (average 196)". */
export const needText = (n: Need, ordinal: (k: number) => string): string =>
  `${n.value}${NEEDS[n.id].unit}, ${ordinal(n.rank)} of ${n.clubs} (average ${n.average})`;

export interface EffectLine { kind: 'fix' | 'minutes' | 'promise' | 'plan'; text: string }

/** The effect a line at a time. The warning leads: on a phone the sign bar may show only the first line. */
export function effectLines(e: SigningEffect): EffectLine[] {
  const from = e.takes.slice(0, 2).map((t) => `${clockText(t.seconds)} from ${surname(t.player)}`).join(' and ');
  return [
    ...e.breaks.map(({ player, promised, planned }): EffectLine => ({ kind: 'promise', text: planned < promised
      ? `Breaks your promise to ${surname(player)}: ${promised}%, he would get ${planned}%`
      : `Your promise to ${surname(player)} gets tight: ${promised}%, he would get ${planned}%` })),
    ...e.fixes.map((f): EffectLine => ({ kind: 'fix', text: `${needName(f.id)} ${f.from} → ${f.to}${NEEDS[f.id].unit}` })),
    { kind: 'minutes', text: !e.minutes ? 'No minutes in your plan' : from ? `Takes ${from}` : `Plays ${clockText(e.minutes)}, and nobody loses any` },
    ...e.suits.map(({ plan, stats }): EffectLine => ({ kind: 'plan', text: `Suits ${planName(plan)}: ${stats.map((s) => `${STAT_WORDS[s.key]} ${s.value}`).join(', ')}` })),
  ];
}
