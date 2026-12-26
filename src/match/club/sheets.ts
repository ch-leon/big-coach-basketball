// src/match/club/sheets.ts — the club's side of a match. The club picks a `TeamSheet`: real
// players by position, a bench, a plan and a captain. `hoopsSheets` turns two of those into
// the ten-man sheets the basketball match plays, which is the only place the two meet.
import { makeRng } from '../../utils/rng';
import { randomName } from '../../data/names';
import { overallRating, rollHeight } from '../../data/player';
import { difficultyMultipliers, ON_FIELD, STAT_MAX, type Difficulty } from '../../config';
import type { Player, PlayerStats, RivalClub } from '../../core/state';
import type { RosterEntry, TeamSheet } from '../../sim/events';
import { GOLD_STAR_STRENGTH, goldStarIndex, rollTraits, traitStats, withGoldStarTrait, type TraitQuality } from '../../data/traits';
import { moraleStat } from '../../data/morale';
import { rivalClubStyle } from '../../data/rivalClubs';
import { BEHIND_BY } from '../hoops/words/styles';
import { suitsStarters } from '../hoops/plays/run';
import { coverSeats, isSelectable, LINEUP_SLOTS, statsAt, type LineupAvailability, type Selection } from '../../systems/lineup';
import { minutesPlan, type HoopsPlayerSheet, type HoopsTeamSheet } from '../hoops/sheets';
import { coveredMinutes, validMinutes } from './minutes';
import { BENCH, DEFAULT_ROTATION, DEFAULT_TACTICS, DEFENCES, OFFENCES, PLAY_IDS, STARTER_PLAYS, type PlayId, type TeamTactics } from './plans';

const clampStat = (n: number): number => Math.max(1, Math.min(STAT_MAX, n));
const STAT_KEYS = ['speed', 'strength', 'stamina', 'handling', 'shooting', 'hoopsIQ'] as const;

export function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const mean = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function toRosterEntry(p: Player): RosterEntry {
  return {
    name: p.name, position: p.position, stats: { ...p.stats }, id: p.id, heightCm: p.heightCm,
    ...(p.appearanceKey ? { appearanceKey: p.appearanceKey } : {}),
    injuryRisk: p.injuryRisk,
    ...(p.traits.length > 0 ? { traits: [...p.traits] } : {}),
  };
}

/** The side's four headline ratings, from the starters. */
function ratings(five: readonly { stats: PlayerStats }[]): Pick<TeamSheet, 'attack' | 'defense' | 'shooting' | 'fitness'> {
  const of = (f: (s: PlayerStats) => number): number => clampStat(Math.round(mean(five.map((p) => f(p.stats)))));
  return {
    attack: of((s) => (s.speed + s.handling + s.shooting + s.hoopsIQ) / 4),
    defense: of((s) => (s.strength + s.speed + s.hoopsIQ) / 3),
    shooting: of((s) => s.shooting),
    fitness: of((s) => s.stamina),
  };
}

/**
 * Build a TeamSheet from a squad. Injured, suspended and away players are left out. With a
 * `selection` (the coach's lineup for the day) each starter plays his slot at the stats his fit
 * there leaves him; without one the best five by rating play. Fewer than five fit: `shortHanded`
 * says how many places club volunteers fill. Throws if nobody is fit.
 */
export function teamSheetFromSquad(
  players: readonly Player[], clubId: string, name: string, colors: [string, string],
  selection?: Selection, away?: LineupAvailability, adjustStats?: (player: Player) => PlayerStats, traineeId?: string,
): TeamSheet {
  const fit = players.filter((p) => isSelectable(p, away));
  if (fit.length === 0) throw new Error('no fit players');
  const ranked = [...fit].sort((a, b) => overallRating(b) - overallRating(a));
  const remaining = new Map(fit.map((p) => [p.id, p] as const));
  // Take each selected ID at most once, using the eligible squad's player record.
  const take = (id: string | undefined): Player | undefined => {
    if (id === undefined) return undefined;
    const p = remaining.get(id);
    remaining.delete(id);
    return p;
  };
  const picked = selection ? LINEUP_SLOTS.flatMap((position, slot) => {
    const p = take(selection.starters[slot]?.id);
    return p ? [{ ...p, position, stats: statsAt(p, position, traineeId) }] : [];
  }) : [];
  const boost = (player: Player): Player => adjustStats ? { ...player, stats: adjustStats(player) } : player;
  const best = (picked.length > 0 ? picked : ranked.slice(0, ON_FIELD)).map(boost);
  const bench = (selection && picked.length > 0
    ? selection.bench.flatMap((p) => take(p.id) ?? []).slice(0, BENCH.size)
    : ranked.slice(ON_FIELD, ON_FIELD + BENCH.size)).map(boost);
  const captain = sideCaptain(best, selection?.captain);
  return {
    clubId, name, ...ratings(best), colors,
    roster: best.map(toRosterEntry),
    ...(best.length < ON_FIELD ? { shortHanded: ON_FIELD - best.length } : {}),
    ...(bench.length > 0 ? { bench: bench.map(toRosterEntry) } : {}),
    ...(selection && picked.length > 0 ? { rotation: selection.rotation } : {}),
    ...(selection?.minutes && picked.length > 0 ? { minutes: selection.minutes } : {}),
    ...(selection?.backups && picked.length > 0 ? { backups: selection.backups } : {}),
    ...(selection?.tactics ? { tactics: selection.tactics } : {}),
    ...(selection?.plays ? { plays: selection.plays } : {}),
    ...(captain ? { captain } : {}),
  };
}

/** The coach's captain when he starts, else the starter with the best Hoops IQ (ties to the better player). */
export function sideCaptain(five: readonly Player[], chosen?: string | null): string | undefined {
  if (chosen && five.some((p) => p.id === chosen)) return chosen;
  return [...five].sort((a, b) => b.stats.hoopsIQ - a.stats.hoopsIQ || overallRating(b) - overallRating(a))[0]?.id;
}

/** The plan of a rival with no style of its own: what its starters are best at, with the club's habit breaking ties. */
export function rivalTactics(club: { id: string }, roster: readonly RosterEntry[] = []): TeamTactics {
  const habit = hashString(`plan:${club.id}`);
  const stats = roster.flatMap((r) => r.stats ? [{ ...r.stats, big: r.position === 'PF' || r.position === 'C' }] : []);
  if (!stats.length) return { offence: OFFENCES[habit % OFFENCES.length]!, defence: DEFENCES[habit % DEFENCES.length]! };
  const avg = (f: (s: (typeof stats)[number]) => number, of = stats): number => mean(of.map(f));
  const all = avg((s) => (s.speed + s.strength + s.handling + s.shooting + s.hoopsIQ) / 5);
  const bigs = stats.filter((s) => s.big), smalls = stats.filter((s) => !s.big);
  // Up to four points either way, so equal sides do not all play the same.
  const lean = (k: number): number => ((habit >>> (k * 4)) % 9) - 4;
  const offence = {
    inside: avg((s) => s.strength, bigs) - all + lean(0),
    balanced: 2,
    perimeter: avg((s) => s.shooting, smalls) - all + lean(1),
    gun: avg((s) => s.speed) - all + lean(2),
    motion: avg((s) => s.hoopsIQ) - all + lean(3),
  };
  const defence = { man: 2, zone: avg((s) => s.strength, bigs) - avg((s) => s.speed) + lean(4), press: avg((s) => s.speed) - all + lean(5) - 1 };
  const top = <K extends string>(m: Record<K, number>): K => (Object.keys(m) as K[]).reduce((a, b) => (m[b] > m[a] ? b : a));
  return { offence: top(offence), defence: top(defence) };
}

/**
 * How a rival plays: its club's own offence, defence, rotation and set plays, the same all season (#90,
 * match/hoops/words/styles.ts), and its second plan for a break it reaches well behind. A club that is not one of ours plays what its five suit.
 */
export function rivalPlan(club: { id: string }, roster: readonly RosterEntry[] = []): Pick<TeamSheet, 'tactics' | 'rotation' | 'behind' | 'plays'> {
  const style = rivalClubStyle(club.id);
  if (!style) return { tactics: rivalTactics(club, roster), plays: STARTER_PLAYS };
  return { tactics: { offence: style.offence, defence: style.defence }, rotation: style.rotation, plays: style.plays, behind: { ...style.behind, by: BEHIND_BY } };
}

/** A rival's squad-built sheet with the way it plays. */
export function withRivalStyle(sheet: TeamSheet, club: { id: string }): TeamSheet {
  return { ...sheet, ...rivalPlan(club, sheet.roster) };
}

/** A sheet for a rival with no squad of its own: ten generated players around its strength, the same every time. */
export function teamSheetFromRival(club: RivalClub): TeamSheet {
  const rng = makeRng(hashString(club.id));
  const names = makeRng(hashString(`names:${club.id}`)); // its own stream, so the men stay the same as the club's strength moves
  const quality: TraitQuality = club.strength >= 70 ? 'star' : club.strength >= 50 ? 'average' : 'rookie';
  const used = new Set<string>();
  const five = (drop: number): RosterEntry[] => LINEUP_SLOTS.map((position) => {
    let name = randomName(names);
    for (let guard = 0; used.has(name) && guard < 20; guard++) name = randomName(names);
    used.add(name);
    const roll = (): number => clampStat(Math.round(club.strength - drop + rng.int(-8, 8)));
    const stats: PlayerStats = { speed: roll(), strength: roll(), stamina: roll(), handling: roll(), shooting: roll(), hoopsIQ: roll() };
    const traits = rollTraits(rng, position, quality);
    return { name, position, stats, heightCm: rollHeight(rng, position), ...(traits.length > 0 ? { traits } : {}) };
  });
  const roster = five(0);
  const star = club.strength >= GOLD_STAR_STRENGTH ? goldStarIndex(roster, (p) => overallRating(p as Pick<Player, 'stats' | 'position'>)) : -1;
  if (star >= 0) {
    const p = roster[star]!;
    roster[star] = { ...p, traits: withGoldStarTrait(p.position, p.traits ?? [], hashString(`gold:${club.id}`)) };
  }
  return {
    clubId: club.id, name: club.name, ...ratings(roster as { stats: PlayerStats }[]), colors: club.colors,
    roster, bench: five(3), ...rivalPlan(club, roster),
  };
}

/** Bake a one-match stat gain into a sheet entry, after positional fit and other bonuses. */
export function withMatchStatBoost(entry: RosterEntry, stat: keyof PlayerStats, gain: number): RosterEntry {
  return entry.stats ? { ...entry, stats: { ...entry.stats, [stat]: clampStat(entry.stats[stat] + gain) } } : entry;
}

/** The difficulty's edge: points on every stat of one side. */
export interface DifficultyEdge {
  side: 'home' | 'away';
  points: number;
}

/** The edge the player's rival gets on `difficulty`, or nothing when it is 0 (Normal). */
export function rivalEdge(rival: 'home' | 'away', difficulty: Difficulty | undefined): DifficultyEdge | undefined {
  const points = difficultyMultipliers(difficulty).rivalEdge;
  return points === 0 ? undefined : { side: rival, points };
}

// ── To the match's own sheets ───────────────────────────────────────────────

/** A volunteer who makes up the numbers: out of his depth. */
const VOLUNTEER = 12;
const VOLUNTEERS = ['Club Volunteer', 'Bus Driver', 'Canteen Manager', 'Team Photographer', 'Drinks Runner', 'Scoreboard Kid', 'Car Park Steward', 'Raffle Organiser', 'Kit Washer', 'Committee Man'];

/** The last name, or the whole name when there is only one. */
export const shortName = (name: string): string => name.trim().split(/\s+/).slice(1).join(' ') || name;

/** One of the ten on a side as the match numbers them: who he is at the club. */
export interface SideMan {
  /** The roster or bench entry; absent for a volunteer. */
  entry?: RosterEntry;
  starter: boolean;
  sheet: HoopsPlayerSheet;
}

/** The entry's stats as he plays today: his traits, his morale and the difficulty. */
function matchStats(entry: RosterEntry, edge: number): HoopsPlayerSheet['stats'] {
  const s = traitStats(entry.stats ?? { speed: 50, strength: 50, stamina: 50, handling: 50, shooting: 50, hoopsIQ: 50 }, entry.traits);
  const morale = entry.morale;
  const played = Object.fromEntries(STAT_KEYS.map((k) => {
    const base = morale !== undefined && (k === 'handling' || k === 'hoopsIQ') ? moraleStat(s[k], morale) : s[k];
    return [k, clampStat(base + edge)];
  })) as unknown as PlayerStats;
  const { hoopsIQ, ...rest } = played;
  return { ...rest, iq: hoopsIQ };
}

/** A steady shirt number for a man: from his id, the next one free if it is in `taken`, which it joins. */
export function shirtNumber(id: string, taken: Set<number>): number {
  let num = hashString(`shirt:${id}`) % 55 + 1;
  while (taken.has(num)) num = num % 55 + 1;
  taken.add(num);
  return num;
}

/** The ten of a side, starters then bench, each in position order; `taken` holds the shirt numbers already worn. */
function sideMen(sheet: TeamSheet, edge: number, taken: Set<number>): SideMan[] {
  const starters = LINEUP_SLOTS.map((pos) => sheet.roster?.find((r) => r.position === pos));
  // A sheet without a slot order (best five by rating) puts whoever is left in the open places.
  const spare = (sheet.roster ?? []).filter((r) => !starters.includes(r));
  starters.forEach((s, i) => { if (!s) starters[i] = spare.shift(); });
  // The bench in the match's order: seat i covers position i.
  const seats = coverSeats((sheet.bench ?? []).slice(0, BENCH.size), sheet.backups);
  let extra = 0;
  return [...starters, ...seats].map((entry, place): SideMan => {
    const pos = LINEUP_SLOTS[place % ON_FIELD]!;
    const num = shirtNumber(entry?.id ?? entry?.name ?? `${sheet.clubId}:${place}`, taken);
    const starter = place < ON_FIELD;
    if (!entry) {
      const name = VOLUNTEERS[extra++ % VOLUNTEERS.length]!;
      const v = VOLUNTEER;
      return { starter, sheet: { name, num, pos, heightCm: rollHeight(makeRng(num), pos), stats: { speed: v, strength: v, stamina: v, handling: v, shooting: v, iq: v } } };
    }
    return { entry, starter, sheet: {
      name: shortName(entry.name), num, pos: starter ? pos : entry.position,
      heightCm: entry.heightCm ?? rollHeight(makeRng(hashString(entry.name)), entry.position),
      stats: matchStats(entry, edge),
      ...(entry.startingEnergy === undefined ? {} : { legs: entry.startingEnergy * 100 }),
    } };
  });
}

export interface HoopsSides {
  home: HoopsTeamSheet;
  away: HoopsTeamSheet;
  /** The twenty, by the match's own ids: home 0..9, away 10..19. */
  men: (SideMan & { side: 'home' | 'away' })[];
}

/** How a set play suits a side: it has the man for it, it is ordinary at it, or it is built for something else. */
export type PlayFit = 'good' | 'fair' | 'bad';
/** Points of `suitOf` either side of fair. */
const FITS = 2.5;
export function playFits(sheet: TeamSheet): Record<PlayId, PlayFit> {
  const { home } = hoopsSides(sheet, sheet);
  return Object.fromEntries(PLAY_IDS.map((id) => {
    const suit = suitsStarters(home, id);
    return [id, suit >= FITS ? 'good' : suit <= -FITS ? 'bad' : 'fair'];
  })) as Record<PlayId, PlayFit>;
}

/** The chance of being hurt for a man of risk 20 who plays the whole match. */
export const INJURY_CHANCE = 0.022;
export const injuryChance = (entry: Pick<RosterEntry, 'injuryRisk' | 'traits'>, rate: number): number =>
  INJURY_CHANCE * ((entry.injuryRisk ?? 20) / 20) * rate * (entry.traits?.some((t) => t.id === 'injuryProne') ? 1.6 : 1);

/** Both club sheets as the match plays them. No two men wear the same number. `injuryRate` is × the injury chance (the difficulty's). */
export function hoopsSides(home: TeamSheet, away: TeamSheet, edge?: DifficultyEdge, injuryRate = 1): HoopsSides {
  const taken = new Set<number>();
  const build = (sheet: TeamSheet, side: 'home' | 'away'): [HoopsTeamSheet, HoopsSides['men']] => {
    const men = sideMen(sheet, edge?.side === side ? edge.points : 0, taken);
    const tactics = sheet.tactics ?? DEFAULT_TACTICS;
    for (const m of men) if (m.entry) m.sheet.injury = injuryChance(m.entry, injuryRate);
    const sheets = men.map((m) => m.sheet);
    return [{
      id: sheet.clubId, name: sheet.name, rating: Math.round((sheet.attack + sheet.defense) / 2),
      players: sheets.slice(0, ON_FIELD), bench: sheets.slice(ON_FIELD),
      rotation: sheet.rotation ?? DEFAULT_ROTATION, offence: tactics.offence, defence: tactics.defence,
      ...(validMinutes(sheet.minutes) ? { minutes: minutesPlan(coveredMinutes(sheet.minutes, men.slice(ON_FIELD).map((m) => m.entry))) } : {}),
      ...(sheet.breaks ? { breaks: sheet.breaks } : {}), ...(sheet.behind ? { behind: sheet.behind } : {}),
      ...(sheet.matchUps ? { matchUps: sheet.matchUps } : {}),
      ...(sheet.homeEdge ? { homeEdge: sheet.homeEdge } : {}),
      ...(sheet.calls ? { calls: sheet.calls } : {}), ...(sheet.plays?.length ? { plays: sheet.plays } : {}),
    }, men.map((m) => ({ ...m, side }))];
  };
  const [h, hm] = build(home, 'home');
  const [a, am] = build(away, 'away');
  return { home: h, away: a, men: [...hm, ...am] };
}
