// #1300. The calendar decides which fixtures count. Only the three challenges
// about players need facts from the live match, taken on its way to settlement.
import type { Fixture, GameState, SponsorDeal } from '../core/state';
import type { CompetitionFixture, CompetitionInstance } from '../data/competition';
import { cardFor } from '../data/rogueliteDeck';
import { LOCAL_DERBY_RIVAL, ROGUELITE_SPONSORS, type RogueliteSponsorId, type SponsorWindow } from '../data/rogueliteSponsors';
import type { MatchResult, TeamSheet } from '../sim/events';
import { isLeagueMatch, ownLeague, ownsFixture, playedResult } from './sponsorFixture';

function qualifies(clubId: string, id: RogueliteSponsorId, f: CompetitionFixture): boolean {
  if (id === 'travellingFans') return !f.neutral && f.awayId === clubId;
  if (id === 'packedHill') return !f.neutral && f.homeId === clubId;
  if (id === 'localDerby') return f.homeId === LOCAL_DERBY_RIVAL || f.awayId === LOCAL_DERBY_RIVAL;
  return true;
}

function fixtures(state: GameState, league: CompetitionInstance, id: RogueliteSponsorId, from: number, includePlayed = false) {
  return league.fixtures.filter(f => f.slot != null && f.slot >= from && ownsFixture(state, f)
    && isLeagueMatch(league, f) && qualifies(state.clubId, id, f)
    && (f.status === 'scheduled' || includePlayed && f.status === 'completed'))
    .sort((a, b) => a.slot! - b.slot!).slice(0, ROGUELITE_SPONSORS[id].matches);
}

/** Run before rolling and again when signing. A card in hand has no guaranteed date. */
export function sponsorWindow(state: GameState, id: RogueliteSponsorId): SponsorWindow | string {
  if (!state.cardWeek || !cardFor(state, id)) return 'That sponsor isn’t in this career.';
  const league = ownLeague(state);
  if (!league || (league.status !== 'scheduled' && league.status !== 'active')) return 'Confirm your next League season first.';
  const { matches } = ROGUELITE_SPONSORS[id];
  const next = fixtures(state, league, id, state.week);
  if (next.length < matches) {
    if (id === 'localDerby') return 'No League derby left this season.';
    const venue = id === 'travellingFans' ? 'away ' : id === 'packedHill' ? 'home ' : '';
    return `You need ${matches} ${venue}League matches left this season.`;
  }
  if (id === 'benchSpark' && (league.definition.lineup.benchSize < 1 || state.squad.length <= league.definition.lineup.onField))
    return 'You need at least one player for the bench.';
  if (id === 'acrossThePark' && state.squad.length < 3) return 'You need 3 players to score.';
  if (id === 'steadyHands' && state.squad.length < 2) return 'You need a pair of halves.';
  return { acceptedWeek: state.week, fixtureIds: next.map(f => f.id) };
}

function fixtureLabel(state: GameState, f: CompetitionFixture): string {
  const home = f.homeId === state.clubId;
  const name = state.league.clubs.find(c => c.id === (home ? f.awayId : f.homeId))?.name;
  return `W${f.slot} · ${f.neutral ? 'Neutral' : home ? 'Home' : 'Away'} v ${name}`;
}

export function sponsorFixtureLine(state: GameState, id: RogueliteSponsorId): string {
  const window = sponsorWindow(state, id);
  if (typeof window === 'string') return '';
  const league = ownLeague(state)!;
  return window.fixtureIds.map(fid => fixtureLabel(state, league.fixtures.find(f => f.id === fid)!)).join(' · ');
}

export function sponsorWindowProgress(state: GameState, deal: SponsorDeal, id: RogueliteSponsorId, showTitle: boolean): string | undefined {
  const window = deal.window;
  if (!window || !cardFor(state, id)) return;
  const { matches, title } = ROGUELITE_SPONSORS[id];
  const n = matches - deal.matchesLeft;
  const next = ownLeague(state)?.fixtures.find(f => f.id === window.fixtureIds[n]);
  const left = `${deal.matchesLeft} ${deal.matchesLeft === 1 ? 'match' : 'matches'} left`;
  const names = window.halves?.map(playerId => state.squad.find(p => p.id === playerId)?.name ?? 'Left the club');
  const detail = {
    cleanSheet: `Need a clean sheet · ${left}`,
    travellingFans: `Need an away win · ${left}`,
    packedHill: `${n} of 2 home wins`,
    keepThemQuiet: `${n} of 2 games conceding 12 or fewer`,
    acrossThePark: `Best game ${window.bestScorers ?? 0} of 3 try scorers · ${left}`,
    benchSpark: `Need a try off the bench · ${left}`,
    localDerby: 'Win the derby',
    steadyHands: names ? `HB ${names[0]} · 5/8 ${names[1]} · ${n} of 3 starts together` : 'Start the same halves 3 times · Pair set at kick-off',
  };
  return [showTitle && title, detail[id], next && fixtureLabel(state, next)].filter(Boolean).join(' · ');
}

/** Nothing is stored in other careers or in the ordinary match income record. */
export type SponsorFacts =
  | { fixtureId: string; cardId: 'steadyHands'; halves: [string, string] }
  | { fixtureId: string; cardId: 'acrossThePark'; scorers: number }
  | { fixtureId: string; cardId: 'benchSpark'; benchTry: boolean };

export function sponsorMatchFacts(state: GameState, fixture: Fixture, sheet: TeamSheet,
  result: Pick<MatchResult, 'events' | 'benchPlayed'>): SponsorFacts | undefined {
  const deal = state.cardWeek?.sponsorDeal;
  const cardId = deal?.cardId;
  const fixtureId = fixture.id;
  if (!fixtureId || !deal?.window || sheet.clubId !== state.clubId || !cardId || !cardFor(state, cardId)
    || deal.window.fixtureIds[deal.window.fixtureIds.length - deal.matchesLeft] !== fixtureId) return;
  if (cardId === 'steadyHands') {
    // The roster stores actual playing positions, including out-of-position cover.
    const halfback = sheet.roster?.find(p => p.position === 'halfback')?.id;
    const fiveEighth = sheet.roster?.find(p => p.position === 'five-eighth')?.id;
    if (halfback && fiveEighth && halfback !== fiveEighth) return { fixtureId, cardId, halves: [halfback, fiveEighth] };
    return;
  }
  if (cardId !== 'acrossThePark' && cardId !== 'benchSpark') return;
  const bench = (sheet.bench ?? []).filter(p => p.id && result.benchPlayed?.includes(p.id));
  const players = [...(sheet.roster ?? []), ...bench];
  const scorers = new Set<string>();
  for (const e of result.events) {
    if (e.teamId !== state.clubId || e.kind !== 'try' || !e.player) continue;
    // Event names are the match contract. An ambiguous name proves no scorer.
    const named = players.filter(p => p.name === e.player);
    if (named.length === 1 && named[0]!.id) scorers.add(named[0]!.id);
  }
  return cardId === 'acrossThePark'
    ? { fixtureId, cardId, scorers: scorers.size }
    : { fixtureId, cardId, benchTry: bench.some(p => scorers.has(p.id!)) };
}

export function sponsorWindowPossible(state: GameState, deal: SponsorDeal, id: RogueliteSponsorId): boolean {
  const window = deal.window;
  const league = ownLeague(state);
  if (!window || !league || (league.status !== 'scheduled' && league.status !== 'active')) return false;
  return window.fixtureIds.slice(-deal.matchesLeft).every(fid => league.fixtures.some(f =>
    f.id === fid && f.status === 'scheduled' && f.slot != null && f.slot >= state.week && qualifies(state.clubId, id, f)));
}

/** A spent date cannot count twice. Only a played match can fulfil a condition. */
export function settleSponsorWindow(state: GameState, deal: SponsorDeal, id: RogueliteSponsorId,
  fixture: CompetitionFixture, facts?: SponsorFacts): SponsorDeal | 'paid' | 'missed' | undefined {
  const window = deal.window;
  const result = fixture.result;
  if (!window || !result || !cardFor(state, id) || fixture.slot !== state.week || !qualifies(state.clubId, id, fixture)
    || window.fixtureIds[window.fixtureIds.length - deal.matchesLeft] !== fixture.id) return;
  const played = playedResult(result);
  const won = played && result.winnerId === state.clubId;
  const conceded = fixture.homeId === state.clubId ? result.awayScore : result.homeScore;
  const evidence = played && facts?.fixtureId === fixture.id ? facts : undefined;
  const matchesLeft = deal.matchesLeft - 1;
  const next = { ...deal, matchesLeft };
  const one = (met: boolean) => met ? 'paid' : matchesLeft ? next : 'missed';
  const all = (met: boolean) => !met ? 'missed' : matchesLeft ? next : 'paid';
  switch (id) {
    case 'cleanSheet': return one(played && conceded === 0);
    case 'travellingFans': case 'localDerby': return one(won);
    case 'packedHill': return all(won);
    case 'keepThemQuiet': return all(played && Number.isSafeInteger(conceded) && conceded >= 0 && conceded <= 12);
    case 'acrossThePark': {
      const scorers = evidence?.cardId === id ? evidence.scorers : 0;
      next.window = { ...window, bestScorers: Math.max(window.bestScorers ?? 0, scorers) };
      return one(scorers >= 3);
    }
    case 'benchSpark': return one(evidence?.cardId === id && evidence.benchTry);
    case 'steadyHands': {
      if (evidence?.cardId !== id) return 'missed';
      if (!window.halves) next.window = { ...window, halves: evidence.halves };
      return all(!window.halves || window.halves.every((playerId, i) => playerId === evidence.halves[i]));
    }
  }
}

/** The stored calendar must still be the exact window quoted at acceptance. */
export function validSponsorCalendar(state: GameState, deal: SponsorDeal, id: RogueliteSponsorId): boolean {
  const window = deal.window;
  const league = ownLeague(state);
  if (!window || !league || window.acceptedWeek > state.week) return false;
  const quoted = fixtures(state, league, id, window.acceptedWeek, true);
  const spent = window.fixtureIds.length - deal.matchesLeft;
  return window.fixtureIds.every((fid, i) => {
    const f = quoted[i];
    if (fid !== f?.id) return false;
    if (i >= spent) return f.status === 'scheduled' && f.slot! >= state.week;
    if (f.status !== 'completed' || f.slot! > state.week || !f.result) return false;
    // A spent match must not already have ended the deal.
    const played = playedResult(f.result);
    const conceded = f.homeId === state.clubId ? f.result.awayScore : f.result.homeScore;
    switch (id) {
      case 'cleanSheet': return !played || conceded !== 0;
      case 'travellingFans': return !played || f.result.winnerId !== state.clubId;
      case 'packedHill': return played && f.result.winnerId === state.clubId;
      case 'keepThemQuiet': return played && conceded <= 12;
      case 'steadyHands': return played;
      default: return true;
    }
  });
}
