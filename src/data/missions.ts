// src/data/missions.ts — the club loop's missions (Stage 3a,
// docs/specs/club-loop-stage-3a.md). Static data only: the ids a save accepts
// (#992), the catalogue (#995) and how offers turn up (#996). The rules that say
// who can go and preview a trip live in systems/missions.ts. Playtest defaults:
// #547 owns tuning.
import type { ClubCurrency, FacilityDefId } from './facility';
import type { GearId } from './gear';
import { LUNCH_SPONSOR_IDS, SPONSORS } from './sponsors';

/** The missions a save may name. The Long Lunch is Stage 3b's (#1002); Show and Tell is Stage 2's (#1001); Kev's Specialist Session hands out Kev's Last Pair (#1583). */
export const MISSION_IDS = ['roundabout', 'bushBus', 'longLunch', 'showAndTell', 'kevSession'] as const;
export type MissionId = typeof MISSION_IDS[number];

/** A sponsor that can ask for a Long Lunch, and the offer reason that names it: `lunch:bigRegs`. */
export type LunchSponsorId = typeof LUNCH_SPONSOR_IDS[number];
export type LunchOfferReason = `lunch:${LunchSponsorId}`;
export const LUNCH_OFFER_REASONS: readonly LunchOfferReason[] = LUNCH_SPONSOR_IDS.map(id => `lunch:${id}` as const);

/** Why an offer turned up: at random, or a trigger's name (the Bush Bus's three-week
 *  injury; a Long Lunch's sponsor, which is all the offer saves about who it is for;
 *  for Show and Tell, an outreach day in the week before, #1001). */
export const MISSION_OFFER_REASONS: readonly ('random' | 'longInjury' | 'afterOutreach' | LunchOfferReason)[] = ['random', 'longInjury', 'afterOutreach', ...LUNCH_OFFER_REASONS];
export type MissionOfferReason = typeof MISSION_OFFER_REASONS[number];

/** The reason a Long Lunch offer for `id` carries. */
export function lunchOfferReason(id: LunchSponsorId): LunchOfferReason {
  return `lunch:${id}`;
}

/** The sponsor a Long Lunch offer is for, read from its reason; null for any other reason. */
export function lunchOfferSponsor(why: unknown): LunchSponsorId | null {
  return LUNCH_SPONSOR_IDS.find(id => why === `lunch:${id}`) ?? null;
}

/** What a mission can bring back. `sponsorProgress` is The Long Lunch's (#1002); `supporters` is Show and Tell's (#1001); `gear` is Kev's session's (#1583). */
export const MISSION_REWARD_KINDS = ['cash', 'recruit', 'sponsorProgress', 'supporters', 'gear'] as const;

/** The first week a mission can leave: Round 1. */
export const MISSION_FIRST_WEEK = 5;

/** A level-three Scout Office sends the Bush Bus looking for a player this age or younger. */
export const BUSH_BUS_MAX_AGE = 21;

/** The last week a mission can be away: a one-week mission leaves by Week 23 and a
 *  two-week one by Week 22, so everyone is back before the finals. */
export const MISSION_LAST_AWAY_WEEK = 23;

/** Only one of the club's best this-many players can go (decision 2): the absence has to cost something. */
export const MISSION_FIRST_GRADE = 9;

/** An offer stays open this many weeks: the week it turns up and the next two (#996). */
export const MISSION_OFFER_WEEKS = 3;

/** A squad player out this many weeks or more is a long injury: the bush clubs hear about it. */
export const MISSION_LONG_INJURY_WEEKS = 3;

/** How a mission turns up at random (#996): its chance each week, and the weeks after
 *  it last turned up before it can turn up again. Playtest defaults: #547 owns them.
 *  The Long Lunch never turns up at random: a sponsor ready for lunch posts it. Nor
 *  does Show and Tell: an outreach day posts it for the week after (#1001), with no
 *  gap of its own, so every outreach day can bring one. */
export interface MissionOfferRule {
  chance: number;
  gapWeeks: number;
}

export const MISSION_OFFER_RULES: Readonly<Record<MissionId, MissionOfferRule>> = {
  roundabout: { chance: 1 / 4, gapWeeks: 4 },
  bushBus: { chance: 1 / 8, gapWeeks: 6 },
  longLunch: { chance: 0, gapWeeks: 4 },
  showAndTell: { chance: 0, gapWeeks: 0 },
  // Kev's Specialist Session (#1583) turns up at random like the Roundabout, but never once the club has Kev's Last Pair.
  kevSession: { chance: 1 / 10, gapWeeks: 6 },
};

/** What a mission brings back: a fixed sum, one recruit in the position group the coach
 *  asks for, steps of a sponsor's bar (the sponsor its offer is for), supporters, or a kit-bag item. */
export type MissionRewardDef = { kind: 'cash'; amount: number } | { kind: 'recruit' } | { kind: 'sponsorProgress'; steps: number }
  | { kind: 'supporters'; amount: number } | { kind: 'gear'; gearId: GearId };

export interface MissionDef {
  id: MissionId;
  name: string;
  /** What Squad's list calls it, where the full name will not fit beside a name at large text (#999). */
  short: string;
  /** Weeks away, counting the week he leaves (decision 9). */
  weeks: 1 | 2;
  /** Who can go: one of the best five (decision 2), or only the highest-rated fit player. */
  who: 'first-grade' | 'best';
  /** The bus fare. None costs cash. The Long Lunch's is its sponsor's, not here: `missionCost`. */
  cost: Readonly<Partial<Record<ClubCurrency, number>>>;
  reward: MissionRewardDef;
  /** Placed at any level, this building lets the mission turn up and be taken. */
  building: FacilityDefId | null;
}

export const MISSIONS: Readonly<Record<MissionId, MissionDef>> = {
  roundabout: { id: 'roundabout', name: 'Open the New Roundabout', short: 'Roundabout', weeks: 1, who: 'first-grade', cost: {}, reward: { kind: 'cash', amount: 3000 }, building: null },
  bushBus: { id: 'bushBus', name: 'Two Weeks on the Bush Bus', short: 'Bush Bus', weeks: 2, who: 'first-grade', cost: { smarts: 16 }, reward: { kind: 'recruit' }, building: 'scoutOffice' },
  // Stage 3b (docs/specs/club-loop-stage-3b-sponsors.md, The Long Lunch): two steps with the sponsor that asked, for one of its sit-downs.
  longLunch: { id: 'longLunch', name: 'The Long Lunch', short: 'Long Lunch', weeks: 1, who: 'best', cost: {}, reward: { kind: 'sponsorProgress', steps: 2 }, building: 'sponsorBoard' },
  // Stage 2 (docs/specs/club-loop-stage-2.md, Show and Tell; Leon, 4 December 2026): a school visit, the week after an outreach day.
  showAndTell: { id: 'showAndTell', name: 'Show and Tell', short: 'Show & Tell', weeks: 1, who: 'first-grade', cost: { snags: 45 }, reward: { kind: 'supporters', amount: 90 }, building: 'canteen' },
  // Specials 4/6 (docs/specs/specials.md, Gear lends a trait): one of the best five goes for a week to Kev's specialist
  // session and comes back with Kev's Last Pair, which lends Big Boot II. It never turns up once the club has the boots.
  kevSession: { id: 'kevSession', name: "Kev's Specialist Session", short: "Kev's session", weeks: 1, who: 'first-grade', cost: { snags: 60 }, reward: { kind: 'gear', gearId: 'kevsLastPair' }, building: null },
};

/** What `missionId` costs. A Long Lunch costs one sit-down with the sponsor it is for (25, 30, 40 or 50 Snags); with no sponsor named, nothing. */
export function missionCost(missionId: MissionId, sponsor: LunchSponsorId | null = null): Record<ClubCurrency, number> {
  const base = { electrolytes: 0, smarts: 0, snags: 0, ...MISSIONS[missionId].cost };
  return missionId === 'longLunch' && sponsor ? { ...base, snags: SPONSORS[sponsor].price } : base;
}

/** The reservation id for a mission that is out (`clubReservations`). */
export function missionReservationId(season: number, missionId: MissionId): string {
  return `mission:${season}:${missionId}`;
}

/** Whether a reservation id is a mission's (`missionReservationId`), not the camp's or a contest's. */
export function isMissionReservationId(id: string): boolean {
  return id.startsWith('mission:');
}
