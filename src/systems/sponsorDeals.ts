import type { GameState, SponsorDeal, SponsorResult } from '../core/state';
import { CARD_SPONSOR, cardDefById, type SponsorDealId } from '../data/cards';
import { cardFor } from '../data/rogueliteDeck';
import { isRogueliteSponsor, ROGUELITE_SPONSORS } from '../data/rogueliteSponsors';
import { settleSponsorWindow, sponsorWindow, sponsorWindowPossible, sponsorWindowProgress, type SponsorFacts } from './rogueliteSponsors';
import type { CompetitionFixture, CompetitionInstance } from '../data/competition';
import { fmtMoney } from '../utils/money';
import { bookPlayerMovement } from './playerCareer';
import { isLeagueMatch, ownLeague, ownsFixture, playedResult } from './sponsorFixture';

const matchCount = (n: number): string => `${n} ${n === 1 ? 'match' : 'matches'}`;
const title = (id: SponsorDealId): string => isRogueliteSponsor(id) ? ROGUELITE_SPONSORS[id].title : cardDefById(id)!.title;
const active = (instance: CompetitionInstance): boolean => instance.status === 'scheduled' || instance.status === 'active';

function scheduledForClub(state: GameState, fixture: CompetitionFixture): boolean {
  return ownsFixture(state, fixture) && fixture.status === 'scheduled' && fixture.slot != null && fixture.slot >= state.week;
}

function leagueMatchesLeft(state: GameState): number {
  const league = ownLeague(state);
  if (!league || !active(league)) return 0;
  return league.fixtures.filter(f => scheduledForClub(state, f) && isLeagueMatch(league, f)).length;
}

function enteredCup(state: GameState): CompetitionInstance | undefined {
  const c = state.competitions;
  const offer = c?.openCupEntry?.current;
  if (!c || offer?.season !== state.season || offer.resolution !== 'entered' || offer.withdrawal) return;
  const cup = c.instances.find(i => i.id === offer.instanceId);
  return cup && active(cup) && cup.entrantIds.includes(state.clubId)
    && !cup.fixtures.some(f => ownsFixture(state, f) && f.result?.winnerId && f.result.winnerId !== state.clubId) ? cup : undefined;
}

export function sponsorCondition(id: SponsorDealId): string {
  if (isRogueliteSponsor(id)) return ROGUELITE_SPONSORS[id].condition;
  switch (id) {
    case 'winningRun': return `Win ${CARD_SPONSOR.winningRun.wins} of your next ${CARD_SPONSOR.winningRun.matches} League matches.`;
    case 'cupNight': return 'Win your next played Open Cup tie.';
    case 'youngGuns': return `Start ${CARD_SPONSOR.youngGuns.starters} players aged ${CARD_SPONSOR.youngGuns.maxAge} or under in each of your next ${CARD_SPONSOR.youngGuns.matches} League matches.`;
  }
}

export function sponsorProgressLine(state: GameState, showTitle = true): string | undefined {
  const deal = state.cardWeek?.sponsorDeal;
  if (!deal) return;
  if (isRogueliteSponsor(deal.cardId)) return sponsorWindowProgress(state, deal, deal.cardId, showTitle);
  const left = `${matchCount(deal.matchesLeft)} left`;
  switch (deal.cardId) {
    case 'winningRun': return `${title(deal.cardId)}: ${deal.wins} of ${CARD_SPONSOR.winningRun.wins} wins, ${left}`;
    case 'cupNight': return `${title(deal.cardId)}: Win your next played Open Cup tie`;
    case 'youngGuns': return `${title(deal.cardId)}: ${CARD_SPONSOR.youngGuns.matches - deal.matchesLeft} of ${CARD_SPONSOR.youngGuns.matches} matches with ${CARD_SPONSOR.youngGuns.starters} young starters, ${left}`;
  }
}

export function sponsorResultLine(result: SponsorResult): string {
  return `${title(result.cardId)}: ${result.payout ? `deal met, paid ${fmtMoney(result.payout)}` : 'deal ended unpaid'}`;
}

function sponsorTerms(state: GameState, id: SponsorDealId): Pick<SponsorDeal, 'matchesLeft' | 'window'> | string {
  if (state.competitions?.leagueCareer?.phase !== 'active') return 'Confirm your next League season first.';
  if (isRogueliteSponsor(id)) {
    const window = sponsorWindow(state, id);
    return typeof window === 'string' ? window : { matchesLeft: window.fixtureIds.length, window };
  }
  const { matches } = CARD_SPONSOR[id];
  if (id === 'cupNight') return enteredCup(state)?.fixtures.some(f => scheduledForClub(state, f))
    ? { matchesLeft: matches } : 'Enter the Open Cup and wait for a tie to be scheduled.';
  return leagueMatchesLeft(state) >= matches ? { matchesLeft: matches } : `You need ${matches} League matches left this season.`;
}

export function sponsorDealRefusal(state: GameState, id: SponsorDealId): string | null {
  const terms = sponsorTerms(state, id);
  return typeof terms === 'string' ? terms : null;
}

export function signSponsorDeal(state: GameState, cardId: SponsorDealId, payout: number): SponsorDeal | string {
  const running = sponsorProgressLine(state);
  if (running) return `A deal is already running. ${running}.`;
  const terms = sponsorTerms(state, cardId);
  return typeof terms === 'string' ? terms : { cardId, season: state.season, ...terms, wins: 0, payout };
}

function endDeal(state: GameState, deal: SponsorDeal, paid: boolean): GameState {
  const { sponsorDeal: _sponsorDeal, ...cardWeek } = state.cardWeek!;
  const payout = paid ? deal.payout : 0;
  const next = paid ? bookPlayerMovement(state, payout, 'sponsor') : state;
  return { ...next, cardWeek: { ...cardWeek, sponsorResult: { cardId: deal.cardId, season: state.season, week: state.week, payout } } };
}

export function expireSponsorDeal(state: GameState): GameState {
  const deal = state.cardWeek?.sponsorDeal;
  return deal && cardFor(state, deal.cardId) ? endDeal(state, deal, false) : state;
}

/** Check after the calendar has drawn any newly earned finals or Cup ties. */
export function expireImpossibleSponsorDeal(state: GameState): GameState {
  const deal = state.cardWeek?.sponsorDeal;
  if (!deal) return state;
  if (isRogueliteSponsor(deal.cardId)) return sponsorWindowPossible(state, deal, deal.cardId) ? state : expireSponsorDeal(state);
  const possible = deal.cardId === 'cupNight' ? !!enteredCup(state)
    : leagueMatchesLeft(state) >= (deal.cardId === 'winningRun' ? CARD_SPONSOR.winningRun.wins - deal.wins : deal.matchesLeft);
  return possible ? state : expireSponsorDeal(state);
}

/** Called only for a newly committed fixture. A walkover can advance a Cup draw without meeting the deal. */
export function settleSponsorFixture(state: GameState, instance: CompetitionInstance,
  fixture: CompetitionFixture, youngStarters = 0, facts?: SponsorFacts): GameState {
  const cw = state.cardWeek;
  const deal = cw?.sponsorDeal;
  const result = fixture.result;
  if (!cw || !deal || deal.season !== instance.season || !ownsFixture(state, fixture) || fixture.status !== 'completed' || !result) return state;
  const played = playedResult(result);
  const won = played && result.winnerId === state.clubId;
  if (deal.cardId === 'cupNight') {
    if (instance.id !== state.competitions?.openCupEntry?.current.instanceId || !played) return state;
    return endDeal(state, deal, won);
  }
  if (instance.id !== ownLeague(state)?.id || !isLeagueMatch(instance, fixture)) return state;
  if (isRogueliteSponsor(deal.cardId)) {
    const outcome = settleSponsorWindow(state, deal, deal.cardId, fixture, facts);
    if (!outcome) return state;
    return typeof outcome === 'string' ? endDeal(state, deal, outcome === 'paid')
      : { ...state, cardWeek: { ...cw, sponsorDeal: outcome } };
  }
  const matchesLeft = deal.matchesLeft - 1;
  if (deal.cardId === 'youngGuns') {
    if (!played || youngStarters < CARD_SPONSOR.youngGuns.starters) return endDeal(state, deal, false);
    if (matchesLeft === 0) return endDeal(state, deal, true);
    return { ...state, cardWeek: { ...cw, sponsorDeal: { ...deal, matchesLeft } } };
  }
  const wins = deal.wins + Number(won);
  if (wins >= CARD_SPONSOR.winningRun.wins) return endDeal(state, deal, true);
  if (wins + matchesLeft < CARD_SPONSOR.winningRun.wins) return endDeal(state, deal, false);
  return { ...state, cardWeek: { ...cw, sponsorDeal: { ...deal, matchesLeft, wins } } };
}
