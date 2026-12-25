// src/systems/allStar.ts — the All-Star weekend in the club's season
// (docs/specs/basketball-all-star.md). In week 16 a man of ours in the league's top eight for
// dunks or for threes may go. The contest is played on the court (src/scenes/allStar.ts) or
// skipped. Here is who may go, the entry, and the prizes worked out; allStarCommit.ts applies
// them. It runs on its own seed and touches no league statistic, and the career's own dice are
// never rolled for it. Pure.
import { ALL_STAR } from '../config';
import type { GameState, Player } from '../core/state';
import type { AllStarEntry, AllStarMan } from '../data/allStar';
import { divisionForClub } from '../data/competitionDivisions';
import { REP_MAX, REP_MIN } from '../data/reputation';
import { outcome } from '../match/hoops/allstar/contest';
import { dunking } from '../match/hoops/allstar/dunks';
import { ALLSTAR } from '../match/hoops/allstar/knobs';
import { EVENT_NAMES, ordinal, type StarEvent } from '../match/hoops/allstar/words';
import { cyrb53 } from '../utils/hash';
import { clampMorale } from './morale';
import { awayPlayerIds, scheduledClubFixtures } from './playerAvailability';
import { supporterChangeText } from './supporters';

export interface AllStarCandidate {
  player: Player;
  /** 0 is the best in the league for it. */
  rank: number;
}

/** What a man is picked on: dunks and Strength with Speed for the dunks, threes for the shootout. */
export const starRating = (p: Pick<Player, 'stats'>, event: StarEvent): number => (event === 'dunk' ? dunking(p) : p.stats.shooting);

interface Ranked {
  player: Player;
  clubId: string;
  rating: number;
}
/** The fit men of our league, the best for the event first. */
function ranked(state: GameState, event: StarEvent): Ranked[] {
  const c = state.competitions;
  const league = c?.world && divisionForClub(c.world, c.instances, state.clubId)?.instance;
  if (!league) return [];
  const away = awayPlayerIds(state);
  const fit = (p: Player): boolean => p.injuredWeeks <= 0 && !p.suspendedWeeks && !p.junior;
  const of = (clubId: string, squad: readonly Player[]): Ranked[] => squad.filter(fit).map((player) => ({ player, clubId, rating: starRating(player, event) }));
  return [
    ...of(state.clubId, state.squad.filter((p) => !away.has(p.id))),
    ...state.league.clubs.filter((club) => club.id !== state.clubId && league.entrantIds.includes(club.id)).flatMap((club) => of(club.id, club.squad ?? [])),
  ].sort((a, b) => b.rating - a.rating || (a.player.id < b.player.id ? -1 : 1));
}

/** It is the week of it, in a season that is on. */
export function allStarWeek(state: GameState): boolean {
  return state.week === ALL_STAR.WEEK && !state.sacked && !state.preseason && state.competitions?.leagueCareer?.phase === 'active';
}
export function allStarEntry(state: Pick<GameState, 'season' | 'allStar'>, event: StarEvent): AllStarEntry | undefined {
  return state.allStar?.season === state.season ? state.allStar[event] : undefined;
}

/** Our men who may go, the best first. None out of the week, or when one has gone. */
export function allStarCandidates(state: GameState, event: StarEvent): AllStarCandidate[] {
  if (!allStarWeek(state) || allStarEntry(state, event)) return [];
  const all = ranked(state, event);
  if (all.filter((r) => r.clubId !== state.clubId).length < ALLSTAR.field.men - 1) return [];
  return all.filter((r) => r.clubId === state.clubId)
    .map(({ player, rating }) => ({ player, rank: all.filter((r) => r.rating > rating).length }))
    .filter((c) => c.rank < ALL_STAR.TOP);
}

/** Our Cup game this week, which a man at the weekend misses. */
export function allStarClash(state: GameState): string | null {
  const f = scheduledClubFixtures(state, state.week).find((g) => g.slot === state.week);
  if (!f) return null;
  const rival = f.homeId === state.clubId ? f.awayId : f.homeId;
  return state.league.clubs.find((c) => c.id === rival)?.name ?? rival;
}

const man = ({ player: p, clubId }: Pick<Ranked, 'player' | 'clubId'>): AllStarMan => ({
  id: p.id, clubId, name: p.name, position: p.position, heightCm: p.heightCm,
  stats: { speed: p.stats.speed, strength: p.stats.strength, stamina: p.stats.stamina, shooting: p.stats.shooting },
  ...(p.appearanceKey ? { appearanceKey: p.appearanceKey } : {}),
});

/** The contest a man of ours would be in, not yet begun; null when he may not go. */
export function newEntry(state: GameState, event: StarEvent, playerId: string): AllStarEntry | null {
  const ours = allStarCandidates(state, event).find((c) => c.player.id === playerId);
  if (!ours) return null;
  const others = ranked(state, event).filter((r) => r.clubId !== state.clubId).slice(0, ALLSTAR.field.men - 1);
  return {
    seed: parseInt(cyrb53(`all-star|${state.rngSeed}|${state.season}|${event}`).slice(-8), 16) >>> 0,
    field: [{ player: ours.player, clubId: state.clubId }, ...others].map(man),
    picks: event === 'dunk' ? { event, dunks: [] } : { event, threes: null },
  };
}

export const withEntry = (state: GameState, event: StarEvent, entry: AllStarEntry): NonNullable<GameState['allStar']> =>
  ({ ...(state.allStar?.season === state.season ? state.allStar : { season: state.season }), [event]: entry });

export interface AllStarPrize {
  /** Where our man came, 0 the winner. */
  place: number;
  patch: Pick<GameState, 'allStar' | 'squad' | 'reputation'>;
  /** What it was worth, a line each. */
  lines: string[];
  news: string;
}
/** The contest finished with the picks there are, and paid; null when there is nothing left to settle. Pure. */
export function settled(state: GameState, event: StarEvent): AllStarPrize | null {
  const entry = allStarEntry(state, event);
  if (!entry || entry.place !== undefined) return null;
  const { places } = outcome({ seed: entry.seed, field: entry.field, ours: 0 }, entry.picks, true)!;
  const place = places.indexOf(0);
  const star = entry.field[0]!;
  const reputation = Math.max(REP_MIN, Math.min(REP_MAX, state.reputation + ALL_STAR.REP[place]!));
  const gained = reputation - state.reputation;
  // A man who has left the club since takes nothing with him.
  const player = state.squad.find((p) => p.id === star.id);
  const morale = player ? clampMorale(player.morale + ALL_STAR.MORALE[place]!) : 0;
  const squad = !player ? state.squad : state.squad.map((p) => (p !== player ? p : {
    ...p, morale,
    ...(place === 0 ? { allStarWins: [...(p.allStarWins ?? []), { season: state.season, event }] } : {}),
  }));
  const name = EVENT_NAMES[event].toLowerCase();
  const lines = [
    ...(gained > 0 ? [supporterChangeText(gained)] : []),
    ...(player && morale > player.morale ? [`His morale: +${Math.round(morale - player.morale)}`] : []),
    ...(player && place === 0 ? ['It goes on his record for good.'] : []),
  ];
  return {
    place, lines,
    patch: { allStar: withEntry(state, event, { ...entry, place }), squad, reputation },
    news: `${star.name} ${place === 0 ? 'won' : `came ${ordinal(place)} in`} the All-Star ${name}.${gained > 0 ? ` ${supporterChangeText(gained)}.` : ''}`,
  };
}
