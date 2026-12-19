// src/systems/missionOffers.ts — how a mission turns up, and lapses (#996,
// docs/specs/club-loop-stage-3a.md: How a mission turns up). Pure: time.ts settles
// offers for the slot that just settled inside the same state change that pays it,
// so a failed settlement offers nothing and a reload offers the same again. The dice
// are the career's own seed, the season, the week and the mission: never `rngSeed`,
// so no match changes. Playtest defaults: #547 owns the chances and gaps.
import type { Events } from '../core/events';
import type { GameState, MissionOffer } from '../core/state';
import {
  lunchOfferReason, lunchOfferSponsor, MISSION_FIRST_WEEK, MISSION_LAST_AWAY_WEEK, MISSION_LONG_INJURY_WEEKS, MISSION_OFFER_RULES, MISSION_OFFER_WEEKS,
  MISSION_IDS, MISSIONS, type LunchSponsorId, type MissionId, type MissionOfferReason,
} from '../data/missions';
import { SPONSORS } from '../data/sponsors';
import { SUPPORTERS_TOP } from '../data/outreach';
import { supporterCount } from './supporters';
import { makeRng } from '../utils/rng';
import { clubLoopOn } from './clubLoop';
import { missionOptionBlock } from './missions';
import { hashString } from './rivals';
import { sponsorReadyForLunch } from './sponsors';

/** The week's roll for `missionId`, in [0, 1): the same career, season and week always roll the same. */
export function missionOfferRoll(seed: number, season: number, week: number, missionId: MissionId): number {
  return makeRng(hashString(`mission-offer:${seed}:${season}:${week}:${missionId}`)).next();
}

/** The last week `missionId` can leave and still be back before the finals. */
function lastLeaveWeek(missionId: MissionId): number {
  return MISSION_LAST_AWAY_WEEK - MISSIONS[missionId].weeks + 1;
}

/** The calendar count the career is on: the slots settled so far. */
function calendarCount(state: GameState): number {
  return state.competitions?.calendar?.elapsedIntervals ?? 0;
}

/** Why `missionId` can't turn up in the week the career is on, or null when it can. */
export function missionOfferProblem(state: GameState, missionId: MissionId): string | null {
  const mission = MISSIONS[missionId];
  if (!mission) return 'unknown mission';
  if (!clubLoopOn(state) || state.competitions?.leagueCareer?.phase !== 'active') return 'closed';
  if (state.week < MISSION_FIRST_WEEK) return 'too early';
  if (state.week > lastLeaveWeek(missionId)) return 'too late';
  if (mission.building && !state.facilities.some(f => f.defId === mission.building)) return 'no building';
  const m = state.clubLoop.missions;
  if (m.offers.some(o => o.missionId === missionId)) return 'already on offer';
  if (m.out?.missionId === missionId) return 'out';
  // Kev's Specialist Session (#1583) only turns up for a club that doesn't have the boots it hands out.
  const { reward } = mission;
  if (reward.kind === 'gear' && state.clubLoop.gear.owned.some(o => o.gearId === reward.gearId)) return 'owned';
  // The gap counts within one season, as save validation reads calendar counts.
  const last = m.lastOffered[missionId];
  if (last && last.season === state.season && calendarCount(state) - last.elapsedIntervals < MISSION_OFFER_RULES[missionId].gapWeeks)
    return 'too soon';
  return null;
}

/**
 * Put `missionId` on offer from the week the career is on, for `why`. Any stage's
 * trigger posts through here (the hook in Hooks for other stages), so the offer
 * follows every rule: from Week 5, one that can be back before the finals, needs its
 * building, one of each, and not within its gap of the last. Returns `state` itself
 * when it can't turn up. It stays open three weeks, or until the last week it could
 * leave, whichever is sooner.
 */
export function postMissionOffer(state: GameState, missionId: MissionId, why: MissionOfferReason): GameState {
  // A Long Lunch's reason names its sponsor (#1002), and no other mission's does.
  if ((missionId === 'longLunch') !== (lunchOfferSponsor(why) !== null)) return state;
  // Show and Tell turns up after an outreach day (#1001), and nothing else does.
  if ((missionId === 'showAndTell') !== (why === 'afterOutreach')) return state;
  if (missionOfferProblem(state, missionId)) return state;
  const now = calendarCount(state);
  const open = Math.min(MISSION_OFFER_WEEKS - 1, lastLeaveWeek(missionId) - state.week);
  const offer: MissionOffer = { missionId, offeredAt: now, lapsesAfter: now + open, why };
  const m = state.clubLoop.missions;
  return { ...state, clubLoop: { ...state.clubLoop, missions: {
    ...m,
    offers: [...m.offers, offer],
    lastOffered: { ...m.lastOffered, [missionId]: { season: state.season, elapsedIntervals: now } },
  } } };
}

/** A squad player picked up an injury of three weeks or more between `before` and `after` (one slot). */
export function longInjuryIn(before: Pick<GameState, 'squad'>, after: Pick<GameState, 'squad'>): boolean {
  const was = new Map(before.squad.map(p => [p.id, p.injuredWeeks]));
  // Recovery only ever takes weeks off, so a count that went up is a new injury.
  return after.squad.some(p => p.injuredWeeks >= MISSION_LONG_INJURY_WEEKS && p.injuredWeeks > (was.get(p.id) ?? 0));
}

/**
 * An outreach day ran in the slot that has just settled (#1001): `state` is the career
 * after it, on the next week with the calendar counted, and a day's marker is the
 * calendar count of the slot it ran in (`outreachNow`), so no new stamp is saved.
 */
export function outreachDayLastWeek(state: GameState): boolean {
  const runs = Object.values(state.clubLoop.outreach?.lastRun ?? {});
  return runs.length > 0 && Math.max(...runs) === calendarCount(state) - 1;
}

/** The week the offer's last open slot falls in, with the career on `state`. */
export function offerLastWeek(state: GameState, offer: MissionOffer): number {
  return state.week + offer.lapsesAfter - calendarCount(state);
}

/** Offers still on the calendar, even if the coach cannot send someone yet. */
export function openMissionOffers(state: GameState): MissionOffer[] {
  if (!clubLoopOn(state) || state.competitions?.leagueCareer?.phase !== 'active') return [];
  return (state.clubLoop?.missions?.offers ?? []).filter(o => o.lapsesAfter >= calendarCount(state));
}

export interface MissionOfferChanges {
  state: GameState;
  posted: MissionOffer[];
  lapsed: MissionOffer[];
}

/**
 * Lapse the offers past their time and post the week's new ones, for the slot that
 * has just settled. `state` is the career after the slot: on the next week, with the
 * calendar counted (or the season just closed, `final`, when every offer lapses, so
 * none carries into the next season). `longInjury`:
 * a squad player picked up a long injury in that slot (`longInjuryIn`). Running it
 * twice on the same slot changes nothing more: an offer just posted is open and
 * within its gap. time.ts calls it once per slot, beside `payClubLoopSlot`.
 */
export function settleMissionOffers(state: GameState, opts: { final: boolean; longInjury: boolean }): MissionOfferChanges {
  const m = state.clubLoop.missions;
  const now = calendarCount(state);
  const gone = (o: MissionOffer): boolean => opts.final || now > o.lapsesAfter || state.week > lastLeaveWeek(o.missionId);
  const lapsed = m.offers.filter(gone);
  let next = lapsed.length ? { ...state, clubLoop: { ...state.clubLoop, missions: { ...m, offers: m.offers.filter(o => !gone(o)) } } } : state;
  const seed = state.competitions?.leagueCareer?.scheduleSeed;
  if (!opts.final && seed !== undefined) {
    for (const missionId of MISSION_IDS) {
      // The Long Lunch (#1002) is never random: a sponsor ready for lunch asks, on the
      // career as the slot left it (after a lunch that came back with it).
      const lunch = missionId === 'longLunch' ? sponsorReadyForLunch(next) as LunchSponsorId | null : null;
      // Show and Tell (#1001) is never random either: the school heard about last week's
      // outreach day. At the 3,300 top there is nobody left for it to bring.
      const why: MissionOfferReason | null = missionId === 'longLunch' ? (lunch ? lunchOfferReason(lunch) : null)
        : missionId === 'showAndTell' ? (outreachDayLastWeek(next) && supporterCount(next.reputation) < SUPPORTERS_TOP ? 'afterOutreach' : null)
        : missionId === 'bushBus' && opts.longInjury ? 'longInjury'
          : missionOfferRoll(seed, state.season, state.week, missionId) < MISSION_OFFER_RULES[missionId].chance ? 'random' : null;
      if (why) next = postMissionOffer(next, missionId, why);
    }
  }
  const before = new Set(m.offers.map(o => o.missionId));
  const posted = next.clubLoop.missions.offers.filter(o => !before.has(o.missionId));
  return { state: next, posted, lapsed };
}

const OFFER_LINES: Readonly<Record<MissionId, string>> = {
  roundabout: 'The council\'s built a roundabout and wants a first-grader to open it. There\'s a fee, a sash and a sausage roll in it.',
  bushBus: 'A bush club wants one of ours on the bus for a fortnight. They reckon he won\'t come home alone.',
  longLunch: 'A sponsor wants lunch with the star. Just him, a long table and the good tablecloth.',
  showAndTell: 'Word got round after the outreach day. The local primary wants a first-grader for Show and Tell.',
  kevSession: "Kev's running a specialist session out the back of the servo. He's got one pair left and he'll give it to a first-grader who turns up.",
};
const LAPSE_LINES: Readonly<Record<MissionId, string>> = {
  roundabout: 'The roundabout opened itself. Nobody noticed.',
  bushBus: 'The bush bus left without us. Someone else\'s bloke gets the casserole.',
  longLunch: 'The booking went to someone else. The sponsor ate at their desk.',
  showAndTell: 'The school got a fireman instead. He brought the truck.',
  kevSession: "Kev's session ran without us. The last pair went to a bloke from the Under 18s.",
};

/** Mick's line for an open offer, as its News line says it (the Missions screen, #999, repeats it). */
export function missionOfferLine(offer: Pick<MissionOffer, 'missionId' | 'why'>): string {
  const sponsor = offer.missionId === 'longLunch' ? lunchOfferSponsor(offer.why) : null;
  if (sponsor) return `${SPONSORS[sponsor].name} has booked a table. They want to meet the star, and only the star.`;
  return offer.missionId === 'bushBus' && offer.why === 'longInjury'
    ? 'A bush club heard we\'re short. They\'ll put one of ours on the bus for a fortnight and reckon he won\'t come home alone.'
    : OFFER_LINES[offer.missionId];
}

/** The News line and toast for an offer that has just turned up. */
export function missionOfferText(state: GameState, offer: MissionOffer): string {
  return `${MISSIONS[offer.missionId].name}: ${missionOfferLine(offer)} Take it by Week ${offerLastWeek(state, offer)}.`;
}

/**
 * The week `offer` turned up in, with the career on `state`. The season's own start
 * on the calendar count, not the week the career is on: at the season's close the
 * count moves to the end and the week does not.
 */
export function offerWeek(state: GameState, offer: Pick<MissionOffer, 'offeredAt'>): number {
  const start = state.competitions?.leagueCareer?.accepted?.startInterval;
  return start === undefined ? state.week + offer.offeredAt - calendarCount(state) : offer.offeredAt - start + 1;
}

/**
 * The News line and toast for an offer that lapsed untaken. It names the week it
 * turned up, so two lapses of one mission in a season don't read the same (#1669).
 */
export function missionLapseText(offer: MissionOffer, week: number): string {
  return `${MISSIONS[offer.missionId].name}, offered in Week ${week}, has lapsed. ${LAPSE_LINES[offer.missionId]}`;
}

/** One News line and toast for each offer that turned up or lapsed, with the career on `state`. */
export function missionOfferNotices(state: GameState, changes: Pick<MissionOfferChanges, 'posted' | 'lapsed'>): Events['ui:notify'][] {
  return [
    // An id per offer (#1645): one lapse toast however often it is said; a fresh offer is a fresh id.
    ...changes.lapsed.map(o => ({ text: missionLapseText(o, offerWeek(state, o)), kind: 'info' as const, id: `mission-lapse:${o.missionId}:${o.offeredAt}` })),
    ...changes.posted.map(o => ({
      text: missionOfferText(state, o), kind: 'info' as const, from: 'coach' as const, id: `mission-offer:${o.missionId}:${o.offeredAt}`,
      missionOffer: { missionId: o.missionId, offeredAt: o.offeredAt },
    })),
  ];
}

/** The open offers in their last week by the end of a `span`-week advance that could still be taken. */
export function closingMissionOffers(state: GameState, span: number): { offer: MissionOffer; lastWeek: number }[] {
  // A raw older save read before migration has no missions part: nothing to remind.
  if (span <= 0 || !clubLoopOn(state)) return [];
  return (state.clubLoop?.missions?.offers ?? []).map(offer => ({ offer, lastWeek: offerLastWeek(state, offer) }))
    .filter(({ offer, lastWeek }) => state.week + span > lastWeek && !missionOptionBlock(state, offer.missionId));
}
