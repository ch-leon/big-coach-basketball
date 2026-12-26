// State-derived discovery and deadline rules. Entry remains owned by each event's
// existing preview/commit operations; this module never chooses or saves an entry.
import type { GameState } from '../core/state';
import { MISSIONS, type MissionId } from '../data/missions';
import { CLASSIC } from '../data/classic';
import { classicOpen } from './classic';
import { currentSkillsCamp } from './playerAssignments';
import { closingMissionOffers } from './missionOffers';
import { openCupRegistrationOpen } from './openCupEntry';
import { isOpenCupInstance } from './openCup';
import { ALL_STAR } from '../config';
import { STAR_EVENTS } from '../data/allStar';
import { EVENT_NAMES, ordinal } from '../match/hoops/allstar/words';
import { allStarCandidates, allStarEntry, allStarWeek } from './allStar';

export type OpportunityId = 'skills-camp' | 'open-cup' | 'classic' | 'all-star';
export type OpportunityStatus = 'available' | 'locked' | 'registered' | 'declined';
export interface EventOpportunity {
  id: OpportunityId;
  key: string;
  name: string;
  status: OpportunityStatus;
  detail: string;
  closesWeek: number;
}

/** Entry-week offers and bookings that can still be played or managed from the club. */
export function eventOpportunities(state: GameState): EventOpportunity[] {
  const c = state.competitions;
  if (!c?.leagueCareer || c.leagueCareer.phase === 'initial-choice') return [];
  const rows: EventOpportunity[] = [];
  const add = (id: OpportunityId, name: string, status: OpportunityStatus, detail: string, closesWeek: number): void => {
    rows.push({id, key: `${state.season}:${state.clubId}:${id}`, name, status, detail, closesWeek});
  };
  if (classicOpen(state)) add('classic', CLASSIC.name, 'available', 'Closes this week · Free 3x3 for four of your squad', CLASSIC.week);
  const camp = currentSkillsCamp(state);
  if (camp) {
    const { rules, status } = camp;
    if (status === 'booked' || status === 'away') add('skills-camp', rules.title, 'registered', `${status === 'away' ? 'Away now' : `Registered · Away Week ${rules.departureWeek}`} · Back Week ${rules.returnWeek}`, rules.closesWeek);
    else if (status === 'available')
      add('skills-camp', rules.title, 'available', `Closes this week · Away Week ${rules.departureWeek}`, rules.closesWeek);
  }
  const offer = c.openCupEntry?.current;
  if (offer?.season === state.season) {
    const closesWeek = offer.deadline - 1;
    const name = offer.definition.name;
    // Legacy migration leaves instanceId null; the saved season's Cup owns its status.
    const legacy = offer.resolution === 'legacy-cup';
    const cup = c.instances.find(i => legacy
      ? i.season === offer.season && isOpenCupInstance(i)
      : i.id === offer.instanceId);
    const registered = legacy
      ? cup?.status === 'scheduled' || cup?.status === 'active'
      : offer.choice === 'enter' && cup?.status !== 'completed';
    if (offer.withdrawal && !offer.withdrawal.fulfilled)
      add('open-cup', name, 'registered', 'Withdrawal queued', closesWeek);
    else if (!offer.withdrawal && registered)
      add('open-cup', name, 'registered', 'Entered · View cup details', closesWeek);
    else if (openCupRegistrationOpen(state, offer)) {
      if (offer.choice === 'decline') add('open-cup', name, 'declined', 'Declined · Optional entry', closesWeek);
      else add('open-cup', name, 'available', 'Closes this week · Free club entry', closesWeek);
    }
  }
  if (allStarWeek(state)) {
    const said = STAR_EVENTS.flatMap(event => {
      const entry = allStarEntry(state, event);
      return entry ? [`${EVENT_NAMES[event]}: ${entry.place === undefined ? 'under way' : ordinal(entry.place)}`] : [];
    });
    const open = STAR_EVENTS.some(event => allStarCandidates(state, event).length > 0);
    const status = open ? 'available' : said.length ? 'registered' : 'locked';
    add('all-star', 'All-Star weekend', status, [...said, ...(open ? ['Closes this week · One man an event'] : said.length ? [] : ['Nobody of yours is in the league’s top eight'])].join(' · '), ALL_STAR.WEEK);
  }
  // Ready entries lead the home summary; otherwise show what can be managed next.
  const priority = (e: EventOpportunity): number => e.status === 'available' ? 0 : e.status === 'registered' ? 1 : 2;
  return rows.sort((a, b) => priority(a) - priority(b) || a.closesWeek - b.closesWeek);
}

/** A mission offer in the closing reminder (#996). The Missions screen (#999) lists them. */
export type MissionOpportunityId = `mission:${MissionId}`;
export type ClosingOpportunity = Omit<EventOpportunity, 'id'> & { id: OpportunityId | MissionOpportunityId };

/**
 * Only currently open opportunities: a run checks again before each later tick. A
 * mission offer that would lapse in the advance, and could be taken now, joins them
 * (#996); its key names the offer, so a later offer of the same mission asks again.
 */
export function closingEventOpportunities(state: GameState, span: number, acknowledged: ReadonlySet<string> = new Set()): ClosingOpportunity[] {
  if (span <= 0) return [];
  const missions: ClosingOpportunity[] = closingMissionOffers(state, span).map(({ offer, lastWeek }) => ({
    id: `mission:${offer.missionId}`, key: `${state.season}:${state.clubId}:mission:${offer.missionId}:${offer.offeredAt}`,
    name: MISSIONS[offer.missionId].name, status: 'available',
    detail: lastWeek === state.week ? 'Offer lapses this week' : `Offer lapses after Week ${lastWeek}`, closesWeek: lastWeek,
  }));
  return [...eventOpportunities(state).filter(e => e.status === 'available' && state.week + span > e.closesWeek), ...missions]
    .filter(e => !acknowledged.has(e.key));
}
