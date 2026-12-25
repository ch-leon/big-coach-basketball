// src/systems/lossReasons.ts — "Why did I lose?" on the match report (#368): two
// or three reasons for a loss, ranked, each pointing at the screen that fixes it
// (Lineup, Build or Recruit). Pure: read from the result, the two team sheets
// the match was played from and the club as it stands. A read after the fact,
// so it adds nothing to the sim (no events, no dice, no state).
//
// Each rule scores how far past its threshold the match went: 1 is just over,
// more is worse. Reasons over their threshold come first, biggest first; a loss
// with fewer than two tops up with the nearest misses, then a plain fallback.
import type { GameState } from '../core/state';
import type { MatchResult, TeamSheet } from '../sim/events';
import { MINUTES, starterMinutes } from '../match/club/minutes';
import { BENCH, DEFAULT_ROTATION } from '../match/club/plans';
import { MORALE } from '../config';
import { FACILITY_CATALOG } from '../data/facility';
import { positionWord } from '../data/player';
import { LINEUP_SLOTS, playerFit } from './lineup';
import { squadStrength } from './rivals';

export type ReasonScreen = 'lineup' | 'build' | 'recruit';

export interface LossReason {
  text: string;
  screen: ReasonScreen;
  /** The button's words, e.g. "Find a scorer". */
  cta: string;
}

/** Out-gunned: their attack or defence rated this many points over ours. */
export const OUTGUNNED_GAP = 6;
/** Careless: this many more turnovers than them… */
export const TURNOVER_GAP = 4;
/** …or this many fewer rebounds. */
export const REBOUND_GAP = 6;
/** Cold: they made this many more points from threes and free throws than we did. */
export const SHOOTING_GAP = 6;
/** Out of legs: their fitness rated this many points over ours. */
export const FITNESS_GAP = 8;
/** Out of legs: they won the last quarter by this many more than they won the first. */
export const FADE_POINTS = 6;
/** Behind the league: the squad rated this far under the league's average strength… */
export const LEAGUE_GAP = 3;
/** …with fewer training facility levels than this par, plus one a season. */
export const TRAINING_LEVELS_PAR = 2;
/** Flat: the five's average morale at kick-off this many points under neutral. */
export const FLAT_MORALE_GAP = 10;
/** Reasons the report shows at most, and at least. */
export const MAX_REASONS = 3;
export const MIN_REASONS = 2;

interface Scored extends LossReason {
  score: number;
}

type Sheets = { home: TeamSheet; away: TeamSheet };
type ClubState = Pick<GameState, 'clubId' | 'squad' | 'lineup' | 'facilities' | 'league' | 'season'>;

/** Their side and ours from a fixture the club played, or null for one it didn't. */
function sides(fixture: { homeId: string; awayId: string }, clubId: string): { mine: 0 | 1; theirs: 0 | 1 } | null {
  if (fixture.homeId === clubId) return { mine: 0, theirs: 1 };
  if (fixture.awayId === clubId) return { mine: 1, theirs: 0 };
  return null;
}

function outgunned(us: TeamSheet, them: TeamSheet): Scored {
  const attack = them.attack - us.attack;
  const defence = them.defense - us.defense;
  return attack >= defence
    ? { score: attack / OUTGUNNED_GAP, screen: 'recruit', text: `Their attack rated ${them.attack} to your ${us.attack}`, cta: 'Find a scorer' }
    : { score: defence / OUTGUNNED_GAP, screen: 'recruit', text: `Their defence rated ${them.defense} to your ${us.defense}`, cta: 'Find a stopper' };
}

type Side = 'home' | 'away';

function careless(result: MatchResult, mine: Side, theirs: Side): Scored {
  const us = result.stats[mine], them = result.stats[theirs];
  const byTurnovers = (us.turnovers - them.turnovers) / TURNOVER_GAP;
  const byBoards = (them.rebounds - us.rebounds) / REBOUND_GAP;
  return byTurnovers >= byBoards
    ? { score: byTurnovers, screen: 'lineup', text: `You turned it over ${us.turnovers} times to their ${them.turnovers}`, cta: 'Pick surer hands' }
    : { score: byBoards, screen: 'recruit', text: `They won the boards ${them.rebounds} to ${us.rebounds}`, cta: 'Find a big man' };
}

/** Threes and free throws: the points a side makes or leaves out there by itself. */
function cold(result: MatchResult, mine: Side, theirs: Side): Scored {
  const us = result.stats[mine], them = result.stats[theirs];
  const threes = (them.threesMade - us.threesMade) * 3, free = them.freeMade - us.freeMade;
  const score = (threes + free) / SHOOTING_GAP;
  return threes >= free
    ? { score, screen: 'recruit', text: `You hit ${us.threesMade} of ${us.threesTaken} threes, they hit ${them.threesMade} of ${them.threesTaken}`, cta: 'Find a shooter' }
    : { score, screen: 'lineup', text: `You made ${us.freeMade} of ${us.freeTaken} free throws, they made ${them.freeMade} of ${them.freeTaken}`, cta: 'Rework the five' };
}

function outOfLegs(result: MatchResult, us: TeamSheet, them: TeamSheet, mine: Side, theirs: Side): Scored {
  const by = (quarter: number): number => (result.periods[theirs][quarter] ?? 0) - (result.periods[mine][quarter] ?? 0);
  // A side that faded late makes any of these worse.
  const fade = by(3) - by(0) >= FADE_POINTS ? 0.5 : 0;
  const bench = us.bench?.length ?? 0;
  const starters = starterMinutes({ rotation: us.rotation ?? DEFAULT_ROTATION, ...(us.minutes ? { minutes: us.minutes } : {}) });
  const heavy = starters.reduce((n, s) => n + s, 0) / starters.length >= MINUTES.preset.tight;
  const fitness = them.fitness - us.fitness;
  if (bench < BENCH.size) return { score: 1 + fade, screen: 'lineup', text: `Only ${bench} on the bench to rotate`, cta: 'Fill the bench' };
  if (heavy && fade > 0) return { score: 1 + fade, screen: 'lineup', text: 'Your starters ran out of legs in the last quarter', cta: 'Use the bench more' };
  return { score: fitness / FITNESS_GAP + (fitness > 0 ? fade : 0), screen: 'lineup', text: `Their fitness rated ${them.fitness} to your ${us.fitness}`, cta: 'Use the bench more' };
}

/** A picked starter who missed the match, or a man out of position in the five. */
function theFive(us: TeamSheet, state: ClubState): Scored {
  const byId = new Map(state.squad.map((p) => [p.id, p] as const));
  const played = new Set((us.roster ?? []).flatMap((r) => (r.id ? [r.id] : [])));
  const missed = state.lineup.starters.flatMap((id, slot) => {
    const p = id ? byId.get(id) : undefined;
    if (!p || played.has(p.id)) return [];
    const reason = (p.suspendedWeeks ?? 0) > 0 ? 'missed it banned' : p.injuredWeeks > 0 ? 'missed it injured' : 'didn’t start';
    return [{ name: p.name, slot: LINEUP_SLOTS[slot]!, reason }];
  });
  // The sheet's roster carries each man at his slot's position: his own is in the squad.
  const odd = (us.roster ?? []).flatMap((r) => {
    const p = r.id ? byId.get(r.id) : undefined;
    const fit = p ? playerFit(p, r.position) : 1;
    return fit < 1 ? [{ name: p!.name, slot: r.position, weight: fit <= 0.8 ? 1 : 0.5 }] : [];
  });
  const oddScore = odd.reduce((n, o) => n + o.weight, 0);
  const missedScore = missed.length > 0 ? 1 + (missed.length - 1) * 0.25 : 0;
  if (missedScore >= oddScore && missed[0]) {
    const m = missed[0];
    const more = missed.length > 1 ? ` (and ${missed.length - 1} more)` : '';
    return { score: missedScore, screen: 'lineup', text: `Your ${positionWord(m.slot)}, ${m.name}, ${m.reason}${more}`, cta: 'Rework the five' };
  }
  const o = odd.sort((a, b) => b.weight - a.weight)[0];
  return o
    ? { score: oddScore, screen: 'lineup', text: `${o.name} played ${positionWord(o.slot)} out of position${odd.length > 1 ? ` (and ${odd.length - 1} more)` : ''}`, cta: 'Fix the five' }
    : { score: 0, screen: 'lineup', text: '', cta: '' };
}

/** Training facility levels built: every level of a facility that boosts XP. */
export function trainingLevels(state: Pick<GameState, 'facilities'>): number {
  return state.facilities.reduce((n, f) => n + (FACILITY_CATALOG[f.defId]?.training ? f.level : 0), 0);
}

/** The five ran out flat (morale.ts): their heads cost them Handling and Hoops IQ. */
function flat(us: TeamSheet, state: ClubState): Scored | null {
  const five = us.roster ?? [];
  if (five.length === 0) return null;
  const morale = Math.round(five.reduce((n, r) => n + (r.morale ?? MORALE.NEUTRAL), 0) / five.length);
  const short = MORALE.NEUTRAL - morale;
  // Never a nearest miss: a side a point or two under neutral played like itself.
  if (short < FLAT_MORALE_GAP) return null;
  const canteen = state.facilities.reduce((n, f) => (f.defId === 'canteen' ? Math.max(n, f.level) : n), 0);
  return { score: short / FLAT_MORALE_GAP, text: `Heads weren’t in it: your five ran out on ${morale} morale`,
    ...(canteen < 3 ? { screen: 'build', cta: canteen ? 'Upgrade the Canteen' : 'Build a Canteen' } : { screen: 'lineup', cta: 'Pick happier heads' }) };
}

function behindTheLeague(state: ClubState): Scored {
  const rivals = state.league.clubs.filter((c) => c.id !== state.clubId);
  const league = rivals.length ? Math.round(rivals.reduce((n, c) => n + c.strength, 0) / rivals.length) : 0;
  const ours = squadStrength(state.squad);
  const levels = trainingLevels(state);
  const par = TRAINING_LEVELS_PAR + state.season;
  const short = league - ours;
  // Both have to hold: a weak squad with a good training base is a recruiting job.
  const score = levels < par ? short / LEAGUE_GAP : 0;
  return { score, screen: 'build', text: `Your squad rates ${ours} to the league's ${league}, on ${levels} training level${levels === 1 ? '' : 's'}`, cta: 'Build training' };
}

/** The plain words a loss gets when nothing stood out. */
const FALLBACK: readonly LossReason[] = [
  { text: 'A tight one: small margins in the plan', screen: 'lineup', cta: 'Tweak the plan' },
  { text: 'A stronger squad wins these', screen: 'recruit', cta: 'Scout players' },
];

/**
 * Why the club lost (#368): 2–3 reasons, most telling first, or none for a win
 * or a match the club wasn't in. `sheets` are the two sides as they ran
 * out (match:started); `state` is the club now.
 */
export function lossReasons(
  result: MatchResult,
  fixture: { homeId: string; awayId: string },
  sheets: Sheets,
  state: ClubState,
): LossReason[] {
  const s = sides(fixture, state.clubId);
  if (!s) return [];
  const scores = [result.homeScore, result.awayScore];
  if (scores[s.mine]! >= scores[s.theirs]!) return [];
  const us = s.mine === 0 ? sheets.home : sheets.away;
  const them = s.mine === 0 ? sheets.away : sheets.home;
  const [mine, theirs]: [Side, Side] = s.mine === 0 ? ['home', 'away'] : ['away', 'home'];
  const mood = flat(us, state);
  const all: Scored[] = [
    ...(mood ? [mood] : []),
    outgunned(us, them),
    careless(result, mine, theirs),
    cold(result, mine, theirs),
    outOfLegs(result, us, them, mine, theirs),
    theFive(us, state),
    behindTheLeague(state),
  ].sort((a, b) => b.score - a.score);
  const fired = all.filter((r) => r.score >= 1);
  const near = all.filter((r) => r.score > 0 && r.score < 1);
  const picked: LossReason[] = [...fired, ...(fired.length < MIN_REASONS ? near : [])]
    .slice(0, MAX_REASONS)
    .map(({ text, screen, cta }) => ({ text, screen, cta }));
  for (const f of FALLBACK) {
    if (picked.length >= MIN_REASONS) break;
    if (!picked.some((p) => p.cta === f.cta)) picked.push(f);
  }
  return picked;
}
