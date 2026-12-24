// src/systems/missions.ts — the club loop's mission rules (#995,
// docs/specs/club-loop-stage-3a.md: Missions, Who can go, Time away, Send and
// return). Pure: no store, never the shared dice, nothing saved and nothing the match engine
// reads. Offers turn up and lapse in missionOffers.ts (#996). Sending, the weekly
// count and the return are here (#997), and the Bush Bus's recruit (#998);
// missionCommit.ts confirms the same previewMission the coach was shown, and
// time.ts settles the return with the slot.
import type { Events } from '../core/events';
import type { GameState, MissionOffer, MissionOut, MissionReceipt, Player } from '../core/state';
import { emptyFinance } from '../core/state';
import { fmtMoney } from '../utils/money';
import type { CompetitionInstance } from '../data/competition';
import { CLUB_CURRENCIES, FACILITY_CATALOG, type ClubCurrency, type FacilityDefId } from '../data/facility';
import {
  BUSH_BUS_MAX_AGE, lunchOfferSponsor, MISSION_FIRST_GRADE, MISSION_FIRST_WEEK, MISSION_LAST_AWAY_WEEK, missionCost, MISSIONS,
  type LunchSponsorId, type MissionDef, type MissionId,
} from '../data/missions';
import { SPONSORS, type SponsorId } from '../data/sponsors';
import { freeAgentRange, overallRating, POSITION_GROUPS, POSITIONS, type PositionGroup } from '../data/player';
import { milestonesPassed, SUPPORTER_MILESTONES, type SupporterMilestone } from '../data/supporters';
import { SUPPORTERS_TOP } from '../data/outreach';
import { clubLoopOn, settleMilestones } from './clubLoop';
import { grantGear } from './gear';
import { gearDef, type GearId } from '../data/gear';
import { REP_MAX } from './league';
import { fmtSupporters, SUPPORTERS_PER_REP, supporterCount } from './supporters';
import { leagueFixtureView, leagueSeasonView, type LeagueFixtureView } from './leagueSeasonView';
import { isFieldable } from './lineup';
import { miniMissionBooking } from './miniMissions/settle';
import { drawOpenCup } from './openCup';
import { clubReservations, reservationCovers } from './playerAvailability';
import { poolTarget } from './freeagency';
import { admitGeneratedPeople, admitRecruitIntake, hasFixedRecruitIntake, sampleMarketIntake } from './playerCareer';
import { scoutOfficeLevel } from './recruitRefresh';
import { addSponsorSteps, sponsorAtLunch, sponsorSigned, sponsorSignedNotice, sponsorSteps, sponsorStepsPreview } from './sponsors';
import { makeRng } from '../utils/rng';

/** The Bush Bus recruit is 21 or under when the Scout Office is at this level. */
export const BUSH_BUS_YOUNG_LEVEL = 3;
export { BUSH_BUS_MAX_AGE } from '../data/missions';

/** The groups the coach can ask the Bush Bus for. */
export const MISSION_ASKS: readonly PositionGroup[] = [...new Set(Object.values(POSITION_GROUPS))];

/** A match missed: a league match, or a cup tie the club is still in. */
export interface MissionMatch { id: string; week: number; label: string }

/** A dated club fixture as "Round 6 v Rivals" (a cup tie names its stage). */
function fixtureText(state: GameState, match: LeagueFixtureView & { slot: number }): MissionMatch {
  const { fixture } = match;
  const rivalId = fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId;
  const opponent = state.league.clubs.find(c => c.id === rivalId)?.name ?? rivalId;
  const stage = match.stageKind === 'league' ? `Round ${fixture.round}` : match.stageLabel;
  return { id: fixture.id, week: match.slot, label: `${stage} v ${opponent}` };
}


/** Why an offer can't be taken now, whoever goes. */
export type MissionOptionBlock =
  | { reason: 'closed' }
  | { reason: 'out'; missionId: MissionId }
  | { reason: 'too-early' }
  | { reason: 'too-late' }
  | { reason: 'locked'; building: FacilityDefId }
  /** The Long Lunch (#1002): its sponsor has signed since the offer turned up. */
  | { reason: 'signed'; sponsor: SponsorId }
  /** The Long Lunch: its sponsor's bar is one step short and every sign space is taken, so a lunch would move nothing. */
  | { reason: 'no-space'; sponsor: SponsorId }
  /** Show and Tell (#1001): the count is at the 3,300 top, so a school visit would bring nobody. */
  | { reason: 'full' }
  | { reason: 'short'; currency: ClubCurrency; more: number };

/** Why a player can't go. */
export type MissionPlayerBlock =
  | { reason: 'away'; title: string }
  | { reason: 'injured' }
  | { reason: 'suspended' }
  | { reason: 'booked'; title: string; week: number }
  | { reason: 'not-first-grade' }
  /** The Long Lunch takes the club's highest-rated fit player and nobody else. */
  | { reason: 'not-best' };

export type MissionRefusalReason = 'not-offered' | 'selection' | 'ask' | MissionOptionBlock['reason'] | MissionPlayerBlock['reason'];

export interface MissionRefusal {
  ok: false;
  reason: MissionRefusalReason;
  message: string;
  block?: MissionOptionBlock | MissionPlayerBlock;
}

export type MissionRewardPreview =
  | { kind: 'cash'; amount: number }
  /**
   * The Bush Bus recruit, never who (#998): the group asked for, every overall he
   * can land on around the yearly list's quality (`target`, as the club stands
   * today), and his age cap at Scout Office level 3 (null: any age).
   */
  | { kind: 'recruit'; group: PositionGroup; rating: { target: number; low: number; high: number }; maxAge: number | null }
  /**
   * The Long Lunch (#1002): the sponsor, the steps it adds as the club stands today
   * (two, or one if only one is left or the board is full), the bar before and
   * after, and whether that signs the sponsor.
   */
  | { kind: 'sponsorProgress'; sponsorId: LunchSponsorId; steps: number; stepsBefore: number; stepsAfter: number; sitDowns: number; signs: boolean }
  /**
   * Show and Tell (#1001): the supporters it adds as the club stands today (90, or
   * fewer at the 3,300 top), the count before and after, and each milestone that
   * count reaches with the supporters' club's Snags for it. `gear` is Nan's Scarf
   * while the club doesn't own it (#1013), otherwise null.
   */
  | ({ kind: 'supporters'; gear: GearId | null } & SupporterGain)
  /** Kev's Specialist Session (#1583): the item it brings home, which lends a trait in a match. */
  | { kind: 'gear'; gearId: GearId };

/** What `amount` supporters do to the club now, by Stage 2's rules: the count capped at the top, any milestone reached, its gift. */
export interface SupporterGain {
  amount: number;
  supportersBefore: number;
  supportersAfter: number;
  milestones: readonly SupporterMilestone[];
  gift: number;
}

/** `amount` supporters on top of the club's count, as an outreach day adds them (30 a reputation point, capped at the top). */
export function supporterGain(state: Pick<GameState, 'reputation' | 'clubLoop'>, amount: number): SupporterGain & { reputationAfter: number } {
  const supportersBefore = supporterCount(state.reputation);
  const reputationAfter = Math.min(REP_MAX, state.reputation + amount / SUPPORTERS_PER_REP);
  const supportersAfter = supporterCount(reputationAfter);
  const reached = state.clubLoop.supporters.reached;
  const fresh = milestonesPassed(supportersAfter).filter(id => !reached.includes(id));
  const milestones = SUPPORTER_MILESTONES.filter(m => fresh.includes(m.id));
  return { amount: Math.round(supportersAfter - supportersBefore), supportersBefore, supportersAfter, reputationAfter,
    milestones, gift: milestones.reduce((n, m) => n + m.giftSnags, 0) };
}

export interface MissionPreview {
  missionId: MissionId;
  playerId: string;
  playerName: string;
  /** Every week he is away, from this one. */
  weeks: readonly number[];
  /** Every match missed in those weeks, in date order. */
  matches: readonly MissionMatch[];
  /** The week he is back for. */
  backWeek: number;
  ask: PositionGroup | null;
  cost: Readonly<Record<ClubCurrency, number>>;
  balanceAfter: Readonly<Record<ClubCurrency, number>>;
  reward: MissionRewardPreview;
}

/** The weeks a mission leaving now covers: this week, and the next for a two-week trip (decision 9). */
export function missionWeeks(week: number, mission: Pick<MissionDef, 'weeks'>): number[] {
  return Array.from({ length: mission.weeks }, (_, i) => week + i);
}

/** The club's matches in `weeks`: scheduled league matches, and cup ties in a cup the club is still in. */
export function clubMatchesIn(state: GameState, weeks: readonly number[]): MissionMatch[] {
  const season = leagueSeasonView(state);
  if (!season || season.choiceRequired || season.calendar.status !== 'active') return [];
  const ours = (f: { homeId: string; awayId: string }): boolean => f.homeId === state.clubId || f.awayId === state.clubId;
  const dated = season.fixtures.flatMap(f => f.status === 'scheduled' && typeof f.fixture.slot === 'number'
    && weeks.includes(f.fixture.slot) && ['scheduled', 'active'].includes(f.instance.status) && ours(f.fixture)
    ? [fixtureText(state, { ...f, slot: f.fixture.slot })] : []);
  // The Open Cup's first round is drawn as Week 6 settles, so a trip leaving in Week 6
  // reads the club's opening tie from the same draw (a bye is no match).
  const undrawn = undrawnCup(state, weeks).flatMap(i => i.fixtures.filter(f => typeof f.slot === 'number' && weeks.includes(f.slot) && ours(f))
    .map(f => fixtureText(state, { ...leagueFixtureView(i, f), slot: f.slot! })));
  return [...dated, ...undrawn].sort((a, b) => a.week - b.week);
}

/** The Open Cup the club has entered but not yet seen drawn, drawn now exactly as registration closing will draw it. */
function undrawnCup(state: GameState, weeks: readonly number[]): CompetitionInstance[] {
  const c = state.competitions;
  const o = c?.openCupEntry?.current;
  const opening = o?.definition.stages[0]?.slotIds?.[0];
  if (!c || !o || o.lifecycle !== 'open' || o.choice !== 'enter' || o.season !== state.season
    || opening === undefined || !weeks.includes(opening)) return [];
  try {
    return [drawOpenCup({ definition: o.definition, season: o.season, seed: o.draw.scheduleSeed, ordinal: o.draw.ordinal,
      clubIds: o.eligibleClubIds, playerId: state.clubId, enterPlayer: true, currentSlot: state.week, existingInstances: c.instances }).instance];
  } catch {
    return [];
  }
}

/**
 * The club's best nine by overall rating among fit, unsuspended squad players
 * (decision 2). Ties go to the younger player, then squad order.
 */
export function firstGradeIds(squad: readonly Player[]): ReadonlySet<string> {
  return new Set(rankedFit(squad).slice(0, MISSION_FIRST_GRADE).map(p => p.id));
}

/** Fit, unsuspended squad players, best first: by overall rating, then the younger, then squad order. */
function rankedFit(squad: readonly Player[]): Player[] {
  return squad.map((p, at) => ({ p, at, rating: overallRating(p) })).filter(({ p }) => isFieldable(p))
    .sort((a, b) => b.rating - a.rating || a.p.age - b.p.age || a.at - b.at).map(({ p }) => p);
}

/** The club's highest-rated fit, unsuspended squad player (The Long Lunch's guest), by the best nine's order; null with nobody fit. */
export function bestPlayerId(squad: readonly Player[]): string | null {
  return rankedFit(squad)[0]?.id ?? null;
}

/** The sponsor the open Long Lunch offer is for, read from the offer's reason; null with no such offer. */
export function lunchOfferFor(state: Pick<GameState, 'clubLoop'>): LunchSponsorId | null {
  return lunchOfferSponsor(state.clubLoop.missions.offers.find(o => o.missionId === 'longLunch')?.why);
}

/** What `missionId` costs now: its catalogue price, or for the open Long Lunch one sit-down with its sponsor. */
export function missionPrice(state: Pick<GameState, 'clubLoop'>, missionId: MissionId): Record<ClubCurrency, number> {
  return missionCost(missionId, missionId === 'longLunch' ? lunchOfferFor(state) : null);
}

/** Why `missionId` can't be taken now by anyone, or null when it can (offer aside). */
export function missionOptionBlock(state: GameState, missionId: MissionId): MissionOptionBlock | null {
  const mission = MISSIONS[missionId];
  if (!clubLoopOn(state) || state.competitions?.leagueCareer?.phase !== 'active') return { reason: 'closed' };
  const out = state.clubLoop.missions.out;
  if (out) return { reason: 'out', missionId: out.missionId };
  if (state.week < MISSION_FIRST_WEEK) return { reason: 'too-early' };
  if (state.week + mission.weeks - 1 > MISSION_LAST_AWAY_WEEK) return { reason: 'too-late' };
  if (mission.building && !state.facilities.some(f => f.defId === mission.building)) return { reason: 'locked', building: mission.building };
  // The Long Lunch (#1002): its sponsor may have signed, or run out of room, since the offer turned up.
  const sponsor = missionId === 'longLunch' ? lunchOfferFor(state) : null;
  if (sponsor && mission.reward.kind === 'sponsorProgress') {
    if (sponsorSigned(state, sponsor)) return { reason: 'signed', sponsor };
    const bar = sponsorStepsPreview(state, sponsor, mission.reward.steps);
    if (bar.stepsAfter === bar.stepsBefore) return { reason: 'no-space', sponsor };
  }
  // Show and Tell (#1001): at the top the whole town already comes, as for an outreach day.
  if (mission.reward.kind === 'supporters' && supporterCount(state.reputation) >= SUPPORTERS_TOP) return { reason: 'full' };
  const price = missionPrice(state, missionId);
  const currency = CLUB_CURRENCIES.find(c => state.clubLoop[c] < price[c]);
  return currency ? { reason: 'short', currency, more: price[currency] - state.clubLoop[currency] } : null;
}

/** Every open offer, with the reason it can't be taken (null when it can). */
export function missionOptions(state: GameState): { offer: MissionOffer; mission: MissionDef; block: MissionOptionBlock | null }[] {
  return state.clubLoop.missions.offers.map(offer => ({ offer, mission: MISSIONS[offer.missionId], block: missionOptionBlock(state, offer.missionId) }));
}

/** Why `player` can't go on `missionId` leaving this week, or null when he can. */
export function missionPlayerBlock(state: GameState, missionId: MissionId, player: Player,
  firstGrade: ReadonlySet<string> = firstGradeIds(state.squad)): MissionPlayerBlock | null {
  const mission = MISSIONS[missionId];
  const weeks = missionWeeks(state.week, mission);
  const trips = clubReservations(state).filter(r => r.playerId === player.id);
  const away = trips.find(r => r.away);
  if (away) return { reason: 'away', title: away.title };
  if (player.injuredWeeks > 0) return { reason: 'injured' };
  if ((player.suspendedWeeks ?? 0) > 0) return { reason: 'suspended' };
  const booked = trips.find(r => weeks.some(w => reservationCovers(r, w)));
  if (booked) return { reason: 'booked', title: booked.title, week: booked.week };
  const story = miniMissionBooking(state, player.id, weeks);
  if (story) return { reason: 'booked', ...story };
  if (mission.who === 'best' ? bestPlayerId(state.squad) !== player.id : !firstGrade.has(player.id))
    return mission.who === 'best' ? { reason: 'not-best' } : { reason: 'not-first-grade' };
  return null;
}

/** Every squad player, in squad order, with the reason he can't go on `missionId` (null when he can). */
export function missionCandidates(state: GameState, missionId: MissionId): { player: Player; block: MissionPlayerBlock | null }[] {
  const firstGrade = firstGradeIds(state.squad);
  return state.squad.map(player => ({ player, block: missionPlayerBlock(state, missionId, player, firstGrade) }));
}

const COUNT_WORDS = ['no', 'one', 'two', 'three'];
const CURRENCY_NAME: Readonly<Record<ClubCurrency, string>> = { electrolytes: 'Protein', smarts: 'Electrolytes', snags: 'Snags' };

export function missionBlockText(block: MissionOptionBlock | MissionPlayerBlock): string {
  switch (block.reason) {
    case 'closed': return 'No jobs on until the season is running.';
    case 'out': return `${MISSIONS[block.missionId].name} is still out. One at a time, coach.`;
    case 'too-early': return 'Jobs start coming in from Round 1.';
    case 'too-late': return 'He wouldn\'t be back before the finals.';
    case 'locked': return `Needs a ${FACILITY_CATALOG[block.building].name}.`;
    case 'signed': return `${SPONSORS[block.sponsor].name} signed without the lunch. Nothing left to talk about.`;
    case 'no-space': return `The board is full, so lunch with ${SPONSORS[block.sponsor].name} would move nothing. Make a sign space first.`;
    case 'full': return 'The whole town already comes. The kids will have to settle for the telly.';
    case 'short': return `Need ${block.more} more ${CURRENCY_NAME[block.currency]}.`;
    case 'away': return `Away at ${block.title}.`;
    case 'injured': return 'Injured.';
    case 'suspended': return 'Suspended.';
    case 'booked': return `Booked for ${block.title}.`;
    case 'not-first-grade': return 'They asked for a first-grader, not the bloke who carries the cones.';
    case 'not-best': return 'They asked for the star. He isn\'t it.';
  }
}

const refuse = (reason: MissionRefusalReason, message: string, block?: MissionRefusal['block']): MissionRefusal =>
  block ? { ok: false, reason, message, block } : { ok: false, reason, message };

/**
 * The one calculation behind the confirm (#997): who goes, every match missed,
 * the week he is back for, the price and the balance left, and what comes back.
 * Refuses a mission that is not on offer, every reason in Who can go, and a
 * missing or needless ask, and changes nothing.
 */
export function previewMission(state: GameState, missionId: MissionId, playerId: string,
  ask: PositionGroup | null = null): { ok: true; preview: MissionPreview } | MissionRefusal {
  const mission = MISSIONS[missionId];
  if (!mission || !state.clubLoop.missions.offers.some(o => o.missionId === missionId))
    return refuse('not-offered', 'That job isn\'t on offer.');
  const option = missionOptionBlock(state, missionId);
  if (option) return refuse(option.reason, missionBlockText(option), option);
  const player = state.squad.find(p => p.id === playerId);
  if (!player) return refuse('selection', 'Pick a player from the squad.');
  if (mission.reward.kind === 'recruit' ? !ask || !MISSION_ASKS.includes(ask) : ask !== null)
    return refuse('ask', mission.reward.kind === 'recruit' ? 'Say what the bus is looking for: forwards, halves, a hooker or outside backs.' : 'This job takes no ask.');
  const block = missionPlayerBlock(state, missionId, player);
  if (block) return refuse(block.reason, `${player.name}: ${missionBlockText(block)}`, block);
  const weeks = missionWeeks(state.week, mission);
  const price = missionPrice(state, missionId);
  let reward: MissionRewardPreview;
  if (mission.reward.kind === 'cash') reward = { kind: 'cash', amount: mission.reward.amount };
  else if (mission.reward.kind === 'supporters') {
    // Show and Tell (#1001): the count, any milestone and its gift as they would land today.
    const gain = supporterGain(state, mission.reward.amount);
    reward = { kind: 'supporters', amount: gain.amount, supportersBefore: gain.supportersBefore, supportersAfter: gain.supportersAfter,
      milestones: gain.milestones, gift: gain.gift, gear: missionGearOnOffer(state, missionId) };
  } else if (mission.reward.kind === 'gear') reward = { kind: 'gear', gearId: mission.reward.gearId };
  else if (mission.reward.kind === 'recruit')
    reward = { kind: 'recruit', group: ask!, rating: { target: Math.round(poolTarget(state)), ...freeAgentRange(poolTarget(state)) }, maxAge: bushBusMaxAge(state) };
  else {
    // The sponsor the offer is for; an offer with no sponsor in its reason can't be one the game posted.
    const sponsorId = lunchOfferFor(state);
    if (!sponsorId) return refuse('not-offered', 'That job isn\'t on offer.');
    const bar = sponsorStepsPreview(state, sponsorId, mission.reward.steps);
    reward = { kind: 'sponsorProgress', sponsorId, steps: bar.stepsAfter - bar.stepsBefore, ...bar };
  }
  return {
    ok: true,
    preview: {
      missionId,
      playerId: player.id,
      playerName: player.name,
      weeks,
      matches: clubMatchesIn(state, weeks),
      backWeek: weeks[weeks.length - 1]! + 1,
      ask,
      cost: price,
      balanceAfter: Object.fromEntries(CLUB_CURRENCIES.map(c => [c, state.clubLoop[c] - price[c]])) as Record<ClubCurrency, number>,
      reward,
    },
  };
}

/** The Bush Bus recruit's age cap: 21 with a level-3 Scout Office, otherwise none. */
export function bushBusMaxAge(state: Pick<GameState, 'facilities'>): number | null {
  return scoutOfficeLevel(state) >= BUSH_BUS_YOUNG_LEVEL ? BUSH_BUS_MAX_AGE : null;
}

// ── Send and return (#997) ───────────────────────────────────────────────────

/** The ledger reason the Roundabout's fee is booked under: `mission: roundabout`. */
export function missionIncomeReason(missionId: MissionId): string {
  return `mission: ${missionId}`;
}

/** The calendar count the career is on: the slots settled so far (as #996 counts an offer). */
function calendarCount(state: GameState): number {
  return state.competitions?.calendar?.elapsedIntervals ?? 0;
}

/**
 * Send the previewed player: the price comes off, the mission is out from this
 * calendar count with all its weeks to go, and the offer is used up. One state
 * change, so missionCommit.ts saves it whole. The lineup keeps his seat.
 */
export function applyMission(state: GameState, preview: MissionPreview): GameState {
  const m = state.clubLoop.missions;
  const out: MissionOut = { missionId: preview.missionId, playerId: preview.playerId, playerName: preview.playerName,
    season: state.season, leftAt: calendarCount(state), weeksToGo: MISSIONS[preview.missionId].weeks, ask: preview.ask,
    smartsPaid: preview.cost.smarts,
    ...(hasFixedRecruitIntake(state) && preview.reward.kind === 'recruit' ? {
      recruitTerms: { target: preview.reward.rating.target, maxAge: preview.reward.maxAge },
    } : {}) };
  const balances = Object.fromEntries(CLUB_CURRENCIES.map(c => [c, state.clubLoop[c] - preview.cost[c]])) as Record<ClubCurrency, number>;
  // The Long Lunch (#1002): its sponsor goes on the end of `lunched`, which is how the
  // return (and a sit-down's `at-lunch`) knows who he is with. That lunch is now used up.
  const sponsors = state.clubLoop.sponsors;
  const lunch = preview.missionId === 'longLunch' && preview.reward.kind === 'sponsorProgress' ? preview.reward.sponsorId : null;
  return { ...state, clubLoop: { ...state.clubLoop, ...balances,
    ...(lunch ? { sponsors: { ...sponsors, lunched: [...sponsors.lunched.filter(id => id !== lunch), lunch] } } : {}),
    missions: { ...m, offers: m.offers.filter(o => o.missionId !== preview.missionId), out } } };
}

/** The Snags a Long Lunch out now was paid for: one sit-down with its sponsor. Nothing is saved; none for any other mission. */
export function lunchSnagsPaid(state: Pick<GameState, 'clubLoop'>): number {
  const sponsor = sponsorAtLunch(state);
  return sponsor ? SPONSORS[sponsor].price : 0;
}

/** What a call home would end: the mission out now. */
export interface CallHomePreview {
  missionId: MissionId;
  playerId: string;
  playerName: string;
  season: number;
  leftAt: number;
  weeksToGo: 1 | 2;
  /** The Electrolytes already paid. Not refunded. */
  smartsPaid: number;
  /** The Snags a Long Lunch or Show and Tell was paid for. Not refunded either. */
  snagsPaid: number;
  /** The week he is back for: this one. */
  backWeek: number;
}

/** What calling the mission home ends, or a refusal when nobody is out. */
export function previewCallHome(state: GameState): { ok: true; preview: CallHomePreview } | { ok: false; reason: 'none'; message: string } {
  const out = clubLoopOn(state) ? state.clubLoop.missions.out : null;
  if (!out || out.season !== state.season) return { ok: false, reason: 'none', message: 'Nobody is away on a job.' };
  return { ok: true, preview: { missionId: out.missionId, playerId: out.playerId, playerName: out.playerName, season: out.season,
    leftAt: out.leftAt, weeksToGo: out.weeksToGo, smartsPaid: out.smartsPaid,
    // Show and Tell's Snags are the catalogue's (#1001); nothing is saved for them either.
    snagsPaid: out.missionId === 'longLunch' ? lunchSnagsPaid(state) : MISSIONS[out.missionId].cost.snags ?? 0, backWeek: state.week } };
}

/**
 * Call the mission off (decision 10): he is back for the next match, brings
 * nothing, and the Electrolytes stay spent. The receipt says so (`calledHome`, no reward).
 */
export function callMissionHome(state: GameState): GameState {
  const m = state.clubLoop.missions;
  const out = m.out;
  if (!out) return state;
  const receipt: MissionReceipt = { missionId: out.missionId, playerId: out.playerId, playerName: out.playerName, season: out.season,
    leftAt: out.leftAt, backAt: calendarCount(state), calledHome: true, reward: null };
  return { ...state, clubLoop: { ...state.clubLoop, missions: { ...m, out: null, log: [...m.log, receipt] } } };
}

export interface MissionReturn {
  state: GameState;
  /** The receipt for a mission that came back with this slot, or null. */
  returned: MissionReceipt | null;
}

/**
 * Count one settled League week for the mission that is out (#997). `state` is the
 * career after the slot, on the next week with the calendar counted, as
 * settleMissionOffers takes it; time.ts runs this just before the offers, under
 * the club loop's paid-slot marker, so a slot counts once. On the last week the
 * reward is paid, the receipt written and the player back, in this one change: a
 * failed settlement or save leaves him away with nothing paid, and the retry pays
 * once. Never reads or moves the shared dice.
 */
export function settleMissions(state: GameState): MissionReturn {
  const m = state.clubLoop.missions;
  const out = m.out;
  if (!out) return { state, returned: null };
  if (out.weeksToGo > 1)
    return { state: { ...state, clubLoop: { ...state.clubLoop, missions: { ...m, out: { ...out, weeksToGo: 1 } } } }, returned: null };
  const mission = MISSIONS[out.missionId];
  const back = { missionId: out.missionId, playerId: out.playerId, playerName: out.playerName, season: out.season,
    leftAt: out.leftAt, backAt: calendarCount(state), calledHome: false };
  if (mission.reward.kind === 'recruit') {
    // The Bush Bus (#998): one recruit, admitted to the open pool with the receipt that names him.
    const found = bushBusRecruit(state, out);
    const receipt: MissionReceipt = { ...back, reward: { kind: 'recruit', playerId: found.player.id, playerName: found.player.name } };
    return {
      state: { ...state, freeAgents: [...state.freeAgents, found.player], playerPopulation: found.playerPopulation,
        clubLoop: { ...state.clubLoop, missions: { ...m, out: null, log: [...m.log, receipt] } } },
      returned: receipt,
    };
  }
  if (mission.reward.kind === 'sponsorProgress') {
    // The Long Lunch (#1002): the steps go on its sponsor's bar by the sit-down's own
    // rule, which signs it if they finish the bar and stops one short with no sign
    // space. The receipt keeps the steps that were filled.
    const sponsorId = sponsorAtLunch(state);
    if (!sponsorId) throw Error('A Long Lunch is out with no sponsor at lunch.');
    const fed = addSponsorSteps(state, sponsorId, mission.reward.steps);
    const receipt: MissionReceipt = { ...back, reward: { kind: 'sponsorProgress', sponsorId, steps: sponsorSteps(fed, sponsorId) - sponsorSteps(state, sponsorId) } };
    return { state: { ...fed, clubLoop: { ...fed.clubLoop, missions: { ...m, out: null, log: [...m.log, receipt] } } }, returned: receipt };
  }
  if (mission.reward.kind === 'supporters') {
    // Show and Tell (#1001): the supporters land by Stage 2's rules, as an outreach
    // day's do: on reputation, capped at the top, with every milestone the new count
    // reaches marked and its gift paid in this same change. The receipt keeps the
    // supporters it added. The first one back while the club doesn't own Nan's Scarf
    // brings it too (#1013), in this same change; owning it is the receipt, so the
    // missions save is untouched and a second Show and Tell brings no second scarf.
    const gain = supporterGain(state, mission.reward.amount);
    const receipt: MissionReceipt = { ...back, reward: { kind: 'supporters', amount: gain.amount } };
    const lifted = settleMilestones({ ...state, reputation: gain.reputationAfter });
    const scarfed = out.missionId === 'showAndTell' ? grantGear(lifted, 'nansScarf', 'showAndTell').state : lifted;
    return { state: { ...scarfed, clubLoop: { ...scarfed.clubLoop, missions: { ...m, out: null, log: [...m.log, receipt] } } }, returned: receipt };
  }
  if (mission.reward.kind === 'gear') {
    // Kev's Specialist Session (#1583): the item goes in the kit bag, unworn, in this same change. A club owns one of
    // each, so a second trip (an offer that was open when the boots arrived some other way) brings nothing twice.
    const { gearId } = mission.reward;
    const receipt: MissionReceipt = { ...back, reward: { kind: 'gear', gearId } };
    const granted = grantGear(state, gearId, gearDef(gearId).source).state;
    return { state: { ...granted, clubLoop: { ...granted.clubLoop, missions: { ...m, out: null, log: [...m.log, receipt] } } }, returned: receipt };
  }
  const amount = mission.reward.amount;
  const receipt: MissionReceipt = { ...back, reward: { kind: 'cash', amount } };
  // Booked once, as income on this season's books (`mission: roundabout` falls on the Other line).
  const finance = state.finance.some(f => f.season === out.season) ? state.finance : [...state.finance, emptyFinance(out.season)];
  return {
    state: { ...state, money: state.money + amount,
      finance: finance.map(f => f.season === out.season ? { ...f, other: f.other + amount } : f),
      clubLoop: { ...state.clubLoop, missions: { ...m, out: null, log: [...m.log, receipt] } } },
    returned: receipt,
  };
}

/**
 * The Bush Bus's own stream (#998): the career's schedule seed (set once when the
 * League career starts, saved, and the same every season), the mission and the slot
 * it left in. `clubId` is 'player' in every career, so it can't tell careers apart.
 */
export function bushBusSeed(state: Pick<GameState, 'competitions'>, out: Pick<MissionOut, 'missionId' | 'season' | 'leftAt'>): number {
  let hash = 2166136261;
  for (const char of `mission:${state.competitions?.leagueCareer?.scheduleSeed ?? 0}:${out.missionId}:${out.season}:${out.leftAt}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/**
 * The Bush Bus recruit (#998), made as the mission comes back: one player in the
 * group asked for, at the yearly list's quality (`poolTarget`) and, with a level-3
 * Scout Office, 21 or under, with his id given. From the bus's own stream, never
 * the shared dice, so the same save always finds the same man and no match changes.
 */
export function bushBusRecruit(state: GameState, out: MissionOut): { player: Player; playerPopulation: GameState['playerPopulation'] } {
  const rng = makeRng(bushBusSeed(state, out));
  const group = out.ask ?? 'forwards';
  const position = rng.pick(POSITIONS.filter(p => POSITION_GROUPS[p] === group));
  const terms = out.recruitTerms ?? { target: poolTarget(state), maxAge: bushBusMaxAge(state) };
  const opts = terms.maxAge === null ? { position } : { position, age: rng.int(17, terms.maxAge) };
  const sample = sampleMarketIntake(rng, terms.target, opts);
  const admitted = out.recruitTerms ? admitRecruitIntake(state, [sample]) : admitGeneratedPeople(state, [sample.player]);
  // The player ids run to 2^53; a career never runs out.
  if (!admitted) throw Error('No player id left for the Bush Bus recruit.');
  return { player: admitted.players[0]!, playerPopulation: admitted.playerPopulation };
}

/** "a forward", "an outside back": the recruit's group in the bus's return line. */
const GROUP_ONE: Readonly<Record<PositionGroup, string>> = { forwards: 'a forward', halves: 'a half', hooker: 'a hooker', 'outside-backs': 'an outside back' };

const RETURN_LINES: Readonly<Record<MissionId, (player: string, reward: string) => string>> = {
  roundabout: (player, reward) => `${player} cut the ribbon, shook the mayor's hand and went round four times looking for the exit. `
    + `The council paid up: ${reward}.`,
  bushBus: (player, reward) => `${player} is home with a sunburn, a casserole dish and ${reward}, `
    + `who just kept getting on the bus. He's on the Recruit list.`,
  longLunch: (player, reward) => `${player} is back from lunch with a doggy bag and a new nickname. ${reward}`,
  showAndTell: (player, reward) => `${player} is back from the school. He signed a pile of lunchboxes and lost a handball contest to a Year 2. ${reward}`,
  kevSession: (player, reward) => `${player} is back from Kev's session with a sore instep and ${reward}. Kev says they're the last pair he'll ever make. He said that about the last pair.`,
};
const CALLED_HOME_LINES: Readonly<Record<MissionId, (player: string) => string>> = {
  roundabout: player => `${player} is back before the ribbon's cut. The council keeps its fee and its sausage roll.`,
  bushBus: player => `${player} got off the bus early. No casserole, no recruit, and the Electrolytes stay spent.`,
  longLunch: player => `${player} left before the mains. No progress, the Snags stay spent, and that sponsor won't book lunch twice.`,
  showAndTell: player => `${player} left before the bell. No new supporters, and the Snags stay spent.`,
  kevSession: player => `${player} left Kev's session at the first drop kick. No boots, and the Snags stay spent. Kev kept the pair.`,
};

/** What Show and Tell did, as its return line says it: "+90 supporters." */
function supportersRewardText(amount: number): string {
  return amount < 1 ? 'The whole town already comes, so nobody new.' : `+${fmtSupporters(amount)} supporters.`;
}

/** The gear a mission can bring home (Stage 4): Show and Tell, Nan's Scarf (#1013). */
const MISSION_GEAR: Readonly<Partial<Record<MissionId, GearId>>> = { showAndTell: 'nansScarf', kevSession: 'kevsLastPair' };

/** The gear a mission sent now would bring home: its item while the club doesn't own it, otherwise null. */
export function missionGearOnOffer(state: Pick<GameState, 'clubLoop'>, missionId: MissionId): GearId | null {
  const gearId = MISSION_GEAR[missionId];
  return gearId && !state.clubLoop.gear.owned.some(o => o.gearId === gearId) ? gearId : null;
}

/**
 * The gear this receipt brought home, read from the kit bag: the item arrived from
 * this mission in the slot the receipt came back in. The receipt itself saves no
 * gear (Stage 4, Hooks), so the kit bag's record is the one answer.
 */
export function missionGearBrought(state: Pick<GameState, 'clubLoop'>, receipt: MissionReceipt): GearId | null {
  const gearId = MISSION_GEAR[receipt.missionId];
  if (!gearId || receipt.calledHome) return null;
  const owned = state.clubLoop.gear.owned.find(o => o.gearId === gearId);
  return owned && owned.source === gearDef(gearId).source && owned.season === receipt.season && owned.elapsedIntervals === receipt.backAt
    ? gearId : null;
}

/** The scarf on the end of Show and Tell's return line. */
const GEAR_BROUGHT_LINES: Readonly<Partial<Record<GearId, string>>> = {
  nansScarf: "Somebody's nan sent him home with a scarf. Hand-knitted. Wrong colours. Nobody's game to say.",
};

/** What a Long Lunch did, as its return line says it: "Bolts & All Hardware moved two steps." */
function lunchRewardText(r: Extract<MissionReceipt['reward'], { kind: 'sponsorProgress' }>, state?: Pick<GameState, 'clubLoop'>): string {
  const name = SPONSORS[r.sponsorId].name;
  if (r.steps < 1) return `${name} enjoyed it, but the bar didn't move.`;
  const moved = `${name} moved ${COUNT_WORDS[r.steps] ?? r.steps} step${r.steps === 1 ? '' : 's'}`;
  return state && sponsorSigned(state, r.sponsorId) ? `${moved}, which was all it needed.` : `${moved}.`;
}

/**
 * The News line and toast for a mission that has come back. The Bush Bus names its
 * recruit's group from `state`, the career he came back to.
 */
export function missionReturnText(receipt: MissionReceipt, state?: Pick<GameState, 'freeAgents' | 'squad' | 'clubLoop'>): string {
  const r = receipt.reward;
  let reward = '';
  if (r?.kind === 'cash') reward = fmtMoney(r.amount);
  else if (r?.kind === 'sponsorProgress') reward = lunchRewardText(r, state);
  else if (r?.kind === 'supporters') reward = supportersRewardText(r.amount);
  else if (r?.kind === 'gear') reward = gearDef(r.gearId).name;
  else if (r?.kind === 'recruit') {
    const found = [...(state?.freeAgents ?? []), ...(state?.squad ?? [])].find(p => p.id === r.playerId);
    reward = `${found ? GROUP_ONE[POSITION_GROUPS[found.position]] : 'a recruit'} called ${r.playerName}`;
  }
  const gear = state?.clubLoop ? missionGearBrought(state, receipt) : null;
  const extra = gear && GEAR_BROUGHT_LINES[gear] ? ` ${GEAR_BROUGHT_LINES[gear]}` : '';
  return `${MISSIONS[receipt.missionId].name}: ${RETURN_LINES[receipt.missionId](receipt.playerName, reward)}${extra}`;
}

/** The News line and toast for a mission called home. */
export function missionCalledHomeText(receipt: Pick<MissionReceipt, 'missionId' | 'playerName'>): string {
  return `${MISSIONS[receipt.missionId].name}: ${CALLED_HOME_LINES[receipt.missionId](receipt.playerName)}`;
}

/** One News line and toast for a mission that came back with the slot. */
export function missionReturnNotices(returned: MissionReceipt | null, state?: Pick<GameState, 'freeAgents' | 'squad' | 'clubLoop'>): Events['ui:notify'][] {
  if (!returned) return [];
  // A lunch that finished the bar signs the sponsor: its own News line and toast, as the last sit-down posts (#1023).
  const r = returned.reward;
  const signed = r?.kind === 'sponsorProgress' && r.steps >= 1 && !!state && sponsorSigned(state, r.sponsorId);
  return [{ text: missionReturnText(returned, state), kind: 'success', from: 'coach' }, ...(signed ? [sponsorSignedNotice(r.sponsorId)] : [])];
}
