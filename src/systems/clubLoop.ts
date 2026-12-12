// src/systems/clubLoop.ts — the club loop's weekly payout (#965,
// docs/specs/club-loop-stage-1.md; Snags and milestones from Stage 2, #986). Pure:
// time.ts pays the slot that just settled inside the same state change that settles
// it, so the balances, milestones, gifts and the paid-slot marker always save
// together. Playtest defaults: #547 owns the numbers.
import type { ClubLoopState, GameState } from '../core/state';
import { weeklyProduction, type ClubCurrency } from '../data/facility';
import { milestonesPassed, SUPPORTER_MILESTONE_IDS, SUPPORTER_MILESTONES, type SupporterMilestone } from '../data/supporters';
import { settleSponsorQuestSlot } from './sponsorQuests';
import { sponsorWeekly, type SponsorPerkState } from './sponsors';
import { goldLacesSnags, scarfSnags } from './gear';
import { fmtSupporters, supporterCount } from './supporters';
import type { Events } from '../core/events';

/** The club loop runs in League careers with Card Week off. Card Week careers keep the old XP bonus instead. */
export function clubLoopOn(state: Pick<GameState, 'competitions' | 'cardWeek'>): boolean {
  return !!state.competitions?.leagueCareer && !state.cardWeek;
}

export interface ClubLoopPayment {
  facilities: { id: string; currency: ClubCurrency; amount: number }[];
  other: Record<ClubCurrency, number>;
  sources: Pick<WeeklyClubIncome, 'supporterSnags' | 'sponsors' | 'scarfSnags'>;
  total: Record<ClubCurrency, number>;
}

export type PaidSlot = ClubLoopState['lastPaidSlot'];

/** `slot` comes after `paid`: a later season, or a later calendar count in the same season. */
export function slotAfter(slot: PaidSlot, paid: PaidSlot): boolean {
  return slot.season > paid.season || (slot.season === paid.season && slot.elapsedIntervals > paid.elapsedIntervals);
}

/** The club loop has not yet settled `slot`: it is on, and the slot comes after the paid marker. */
export function clubLoopSlotDue(state: GameState, slot: PaidSlot): boolean {
  return clubLoopOn(state) && slotAfter(slot, state.clubLoop.lastPaidSlot);
}

/** Supporters per Snag a week: 1 for every 400, rounded down (3 at a new club's 1,200, 8 at the top). */
export const SUPPORTERS_PER_SNAG = 400;

/** The supporters' weekly Snags at a reputation, read from the head count. */
export function supporterSnags(reputation: number): number {
  return Math.floor(supporterCount(reputation) / SUPPORTERS_PER_SNAG);
}

/** What the club makes a week, split into the buildings and the supporters' share of Snags. */
export interface WeeklyClubIncome {
  buildings: Record<ClubCurrency, number>;
  supporterSnags: number;
  /** The "Sponsors" line (Stage 3b, #1021): signed sponsors' weekly perks, the Dim Sim's Snags and Big Reg's Electrolytes. */
  sponsors: Record<ClubCurrency, number>;
  /** Nan's Scarf's Snags (Stage 4, #1013), while a worn-in wearer is fit and at the club. */
  scarfSnags: number;
  goldLacesSnags?: number;
  total: Record<ClubCurrency, number>;
}

/**
 * The one read model for a week's club loop income (#986): `weeklyProduction` for the
 * buildings placed now, plus 1 Snag for every 400 supporters at the count now, plus
 * the weekly perks of the sponsors signed and inside the sign spaces now (#1021),
 * plus Nan's Scarf while its wearer is fit and at the club now (#1013).
 * Payout and the screens share it.
 */
export function weeklyClubIncome(state: Pick<GameState, 'facilities' | 'reputation'> & SponsorPerkState
  & Partial<Pick<GameState, 'squad' | 'season' | 'clubId' | 'week'>>): WeeklyClubIncome {
  const buildings = weeklyProduction(state.facilities);
  const fromSupporters = supporterSnags(state.reputation);
  const sponsors = sponsorWeekly(state);
  // The scarf needs a whole career to read its wearer; a bare buildings-and-supporters read has none.
  const { squad, clubLoop, competitions, season, clubId, week, cardWeek } = state;
  const career = squad && clubLoop?.gear && competitions && season !== undefined && clubId !== undefined
    ? { squad, clubLoop, competitions, season, clubId, ...(week === undefined ? {} : { week }), ...(cardWeek ? { cardWeek } : {}) } : null;
  const scarf = career ? scarfSnags(career) : 0;
  const laces = career ? goldLacesSnags(career) : 0;
  return { buildings, supporterSnags: fromSupporters, sponsors, scarfSnags: scarf, ...(laces ? { goldLacesSnags: laces } : {}), total: {
    electrolytes: buildings.electrolytes + sponsors.electrolytes,
    smarts: buildings.smarts + sponsors.smarts,
    snags: buildings.snags + fromSupporters + sponsors.snags + scarf + laces,
  } };
}

/** Milestones the count is at or above that are not yet marked, in ladder order. */
export function milestonesDue(state: Pick<GameState, 'reputation' | 'clubLoop'>): SupporterMilestone[] {
  const reached = state.clubLoop.supporters.reached;
  const passed = milestonesPassed(supporterCount(state.reputation));
  return SUPPORTER_MILESTONES.filter(m => passed.includes(m.id) && !reached.includes(m.id));
}

/**
 * Mark every milestone the count has reached and pay each gift once, in one change
 * (#986). A milestone stays marked if the count later falls. Outside the club loop,
 * or with nothing due, the state comes back unchanged.
 */
export function settleMilestones(state: GameState): GameState {
  if (!clubLoopOn(state)) return state;
  const due = milestonesDue(state);
  if (!due.length) return state;
  const ids = [...state.clubLoop.supporters.reached, ...due.map(m => m.id)];
  return { ...state, clubLoop: {
    ...state.clubLoop,
    snags: state.clubLoop.snags + due.reduce((n, m) => n + m.giftSnags, 0),
    supporters: { ...state.clubLoop.supporters, reached: SUPPORTER_MILESTONE_IDS.filter(id => ids.includes(id)) },
  } };
}

/**
 * Pay one week's production for the slot that just settled (`slot`: its season,
 * and the calendar's elapsedIntervals once it has settled) and mark it paid. One
 * week, however far behind the marker is, so nothing is back-paid; a slot at or
 * before the marker pays nothing. The buildings are the ones placed now, so
 * building or upgrading changes the next payout. Snags include the supporters'
 * share at the count when the slot settles (#986), and any milestone that count has
 * reached is marked, with its gift, in the same change. So is the physio's sponsor
 * quest, when a Physio Centre is placed (#1018). The sponsors' weekly perks are
 * part of the week's income (#1021).
 */
export function payClubLoopSlot(state: GameState, slot: PaidSlot, income?: WeeklyClubIncome): GameState {
  if (!clubLoopSlotDue(state, slot)) return state;
  const made = (income ?? weeklyClubIncome(state)).total;
  return settleSponsorQuestSlot(settleMilestones({ ...state, clubLoop: {
    ...state.clubLoop,
    electrolytes: state.clubLoop.electrolytes + made.electrolytes,
    smarts: state.clubLoop.smarts + made.smarts,
    snags: state.clubLoop.snags + made.snags,
    lastPaidSlot: { season: slot.season, elapsedIntervals: slot.elapsedIntervals },
  } }));
}

/** Milestones `after` has marked that `before` had not, in ladder order (#987). */
export function milestonesNewlyReached(before: Pick<GameState, 'clubLoop'>, after: Pick<GameState, 'clubLoop'>): SupporterMilestone[] {
  const had = before.clubLoop.supporters.reached;
  return SUPPORTER_MILESTONES.filter(m => after.clubLoop.supporters.reached.includes(m.id) && !had.includes(m.id));
}

/** A milestone as News and the toast write it: "1,350 supporters. The Hill Has Regulars. The supporters' club passed the hat: 20 Snags." */
export function milestoneNoticeText(m: SupporterMilestone): string {
  return `${fmtSupporters(m.supporters)} supporters. ${m.name}. The supporters' club passed the hat: ${m.giftSnags} Snags.`;
}

/** The News line and toast for each milestone reached between two states (#987). */
export function milestoneNotices(before: Pick<GameState, 'clubLoop'>, after: Pick<GameState, 'clubLoop'>): Events['ui:notify'][] {
  return milestonesNewlyReached(before, after).map(m => ({ text: milestoneNoticeText(m), kind: 'success' as const }));
}
