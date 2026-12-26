// src/systems/classic.ts — the Concrete Classic (docs/specs/basketball-3x3.md): who can go, how
// a game is scored, and what a day out does to the club. Its dice are its own, so going or
// staying home leaves every match of the season as it was, except through the men. Pure.
import { difficultyMultipliers } from '../config';
import type { GameState, Player } from '../core/state';
import {
  CLASSIC, CLASSIC_STYLES, classicOf, classicPlace, wonGame,
  type ClassicGame, type ClassicMan, type ClassicRecord, type ClassicStyle,
} from '../data/classic';
import { overallRating } from '../data/player';
import { INJURY_WEEKS } from '../match/club/match';
import { injuryChance } from '../match/club/sheets';
import { cyrb53 } from '../utils/hash';
import { makeRng, type Rng } from '../utils/rng';
import { applyAssignmentAward } from './assignmentTraining';
import { REP_MAX } from './league';
import { isFieldable } from './lineup';
import { clubReservations, reservationCovers } from './playerAvailability';
import { ownLeague } from './sponsorFixture';
import { levelPointSpendMode, spendsPointsMyself } from './training';

type Man = Pick<Player, 'stats' | 'position' | 'heightCm'>;

/** Open in its week, in a career with a league, until the coach has answered. */
export function classicOpen(state: GameState): boolean {
  return !state.sacked && state.competitions?.leagueCareer?.phase === 'active' && state.week === CLASSIC.week
    && !classicOf(state) && ownLeague(state)?.entrantIds.length === CLASSIC.clubs;
}

/** Why he can't go, or null when he can. */
export function classicBlock(state: GameState, p: Player): string | null {
  if (p.departed) return 'Has left the club';
  if (p.junior) return 'Not signed yet';
  if (p.injuredWeeks > 0) return 'Injured';
  if (!isFieldable(p)) return 'Suspended';
  const booked = clubReservations(state).find(r => r.playerId === p.id && reservationCovers(r, state.week));
  return booked ? `At ${booked.title}` : null;
}

/** How good a man is at each style, on the scale of his stats. */
function styleRating(p: Man, style: ClassicStyle): number {
  const { strength, shooting, handling, speed, stamina } = p.stats;
  if (style === 'inside') return strength + (p.heightCm - CLASSIC.tall) / CLASSIC.cmPerPoint;
  return style === 'outside' ? (shooting + handling) / 2 : (speed + stamina) / 2;
}

/** The first three start and the fourth is the sub. */
const weigh = (men: readonly Man[], rate: (p: Man) => number): number =>
  men.reduce((sum, p, i) => sum + rate(p) * (i < CLASSIC.men - 1 ? CLASSIC.starter : CLASSIC.sub), 0);

/** How much better the four are at `style` than at the three on average. */
export function styleFit(men: readonly Man[], style: ClassicStyle): number {
  return weigh(men, p => styleRating(p, style) - CLASSIC_STYLES.reduce((s, x) => s + styleRating(p, x), 0) / CLASSIC_STYLES.length);
}

export function sideStrength(men: readonly Man[], style: ClassicStyle): number {
  return weigh(men, overallRating) + CLASSIC.fit * styleFit(men, style);
}

/** A rival rests its best five, sends the next four, and plays the way that suits them. */
export function rivalStrength(club: { strength: number; squad?: readonly Player[] }): number {
  const men = [...(club.squad ?? [])].filter(p => !p.departed && !p.junior)
    .sort((a, b) => overallRating(b) - overallRating(a) || (a.id < b.id ? -1 : 1)).slice(CLASSIC.rivalRest, CLASSIC.rivalRest + CLASSIC.men);
  if (men.length < CLASSIC.men) return club.strength - 6;
  return Math.max(...CLASSIC_STYLES.map(s => sideStrength(men, s)));
}

/** The winner's score, the loser's, and whether the first side won. Never level. Always four rolls. */
export function quickThree(rng: Rng, gap: number): { won: boolean; high: number; low: number } {
  const bell = Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  const margin = gap * CLASSIC.margin + bell * CLASSIC.spread;
  const clock = rng.next(), short = rng.next();
  const by = Math.min(CLASSIC.maxMargin, Math.max(1, Math.round(Math.abs(margin))));
  const high = clock < CLASSIC.clockEnds ? 13 + Math.floor(short * (CLASSIC.target - 13)) : CLASSIC.target;
  return { won: margin >= 0, high, low: Math.max(0, high - by) };
}

/** The career's own seed, the season and what it is for: never `rngSeed`. */
const seedOf = (state: GameState, what: string): number =>
  parseInt(cyrb53(JSON.stringify(['classic', state.competitions!.leagueCareer!.scheduleSeed, state.season, what])).slice(-8), 16) >>> 0;

/** The whole field plays on: eight clubs, three rounds, winners meet winners. */
export function classicGames(state: GameState, men: readonly Player[], style: ClassicStyle): ClassicGame[] {
  const rng = makeRng(seedOf(state, 'games'));
  const clubs = new Map(state.league.clubs.map(c => [c.id, c]));
  const strength = new Map(ownLeague(state)!.entrantIds.map(id => [id, id === state.clubId ? sideStrength(men, style) : rivalStrength(clubs.get(id)!)]));
  const ours: ClassicGame[] = [];
  let pools: string[][] = [rng.shuffle([...strength.keys()].sort())];
  for (let round = 0; round < CLASSIC.rounds; round++) {
    pools = pools.flatMap(pool => {
      const up: string[] = [], down: string[] = [];
      for (let i = 0; i < pool.length; i += 2) {
        const a = pool[i]!, b = pool[i + 1]!;
        const g = quickThree(rng, strength.get(a)! - strength.get(b)!);
        up.push(g.won ? a : b); down.push(g.won ? b : a);
        if (a !== state.clubId && b !== state.clubId) continue;
        const rivalId = a === state.clubId ? b : a, we = g.won === (a === state.clubId);
        ours.push({ rivalId, rivalName: clubs.get(rivalId)!.name, us: we ? g.high : g.low, them: we ? g.low : g.high });
      }
      return [up, down];
    });
  }
  return ours;
}

/** One roll a man for the day, at his chance for one ordinary match. */
function hurtFor(state: GameState, p: Player): number {
  const rng = makeRng(seedOf(state, `hurt:${p.id}`));
  if (rng.next() >= injuryChance(p, difficultyMultipliers(state.settings.difficulty).injuryRate)) return 0;
  let left = rng.next(), weeks = 1;
  for (const [w, odds] of INJURY_WEEKS) { weeks = w; left -= odds; if (left < 0) break; }
  return weeks;
}

export type ClassicChoice = { kind: 'home' } | { kind: 'enter'; men: readonly string[]; style: ClassicStyle };
export type ClassicResult = { ok: true; state: GameState; record: ClassicRecord } | { ok: false; message: string };

/** The career after the coach's answer: the record, and everything the day did, in one step. */
export function playClassic(state: GameState, choice: ClassicChoice): ClassicResult {
  if (!classicOpen(state)) return { ok: false, message: `The ${CLASSIC.name} is not open.` };
  const saved = (record: ClassicRecord): GameState => ({ ...state, classics: [...(state.classics ?? []), record] });
  if (choice.kind === 'home') {
    const record: ClassicRecord = { season: state.season, choice: 'home' };
    return { ok: true, state: saved(record), record };
  }
  const men = choice.men.map(id => state.squad.find(p => p.id === id));
  if (men.length !== CLASSIC.men || new Set(choice.men).size !== CLASSIC.men || !men.every((p): p is Player => !!p))
    return { ok: false, message: `Pick ${CLASSIC.men} men.` };
  const out = men.map(p => ({ p, why: classicBlock(state, p) })).find(x => x.why);
  if (out) return { ok: false, message: `${out.p.name} can't go: ${out.why!.toLowerCase()}.` };

  const games = classicGames(state, men, choice.style);
  const won = games.map(wonGame), wins = won.filter(Boolean).length;
  const place = classicPlace(won);
  const mode = levelPointSpendMode(spendsPointsMyself(state));
  const back = new Map<string, Player>();
  const rows = men.map((p): ClassicMan => {
    const { player, receipt } = applyAssignmentAward(p, CLASSIC.baseXp + wins * CLASSIC.winXp, { clubFocus: state.training.focus, mode });
    const hurt = hurtFor(state, p);
    back.set(p.id, { ...player, injuredWeeks: hurt, classicLegs: true });
    return { id: p.id, name: p.name, xp: receipt.effectiveXp, hurt };
  });
  const record: ClassicRecord = { season: state.season, choice: 'entered', style: choice.style, men: rows, games, place };
  return {
    ok: true, record,
    state: {
      ...saved(record), squad: state.squad.map(p => back.get(p.id) ?? p),
      reputation: place === 1 ? Math.min(REP_MAX, state.reputation + CLASSIC.titleReputation) : state.reputation,
    },
  };
}
