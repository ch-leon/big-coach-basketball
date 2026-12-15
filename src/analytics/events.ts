// src/analytics/events.ts — the only events analytics may send, and their only properties (#450).
//
// Each property is a fixed category, boolean or validated popup slug. Both the queue
// and the SDK validate the payload. Save keys, fixture IDs and payment data stay local.

import type { PurchaseOutcome } from '../commercial/entitlements';
import type { Difficulty } from '../config';
import { APP_PLATFORMS, type AppPlatform } from '../platform';
import { APP_ENVS, type AppEnv } from './appEnv';

/**
 * The dock's five tabs, by what the player reads on them (nav.ts's ids map onto these, dockTab).
 * Since #1377 'club' is the CLUB tile sheet (before, it was the grounds), and going back to
 * the grounds sends nothing.
 */
export const DOCK_TABS = ['squad', 'training', 'matchday', 'season', 'club'] as const;
export type DockTab = (typeof DOCK_TABS)[number];

export const FIXTURE_TYPES = ['trial', 'league', 'finals', 'cup', 'series'] as const;
export type FixtureType = (typeof FIXTURE_TYPES)[number];
export const FINISH_METHODS = ['watched', 'skip_to_full_time', 'fast_forward', 'forfeit'] as const;
export type FinishMethod = (typeof FINISH_METHODS)[number];
export const KICKOFF_DELAYS = ['under_1m', '1_to_5m', '5_to_15m', '15_to_60m', '1h_plus'] as const;
export type KickoffDelay = (typeof KICKOFF_DELAYS)[number];
export type OfferReason = 'demo' | 'title';
type OfferProps = { entry: OfferReason };
type CheckoutProps = OfferProps & { route: 'store' | 'web_link' };

export type MatchOutcome = 'win' | 'loss' | 'draw';

/** Every event and its properties. */
export interface EventProps {
  career_started: { difficulty: Difficulty };
  first_kickoff: { fixture_type: FixtureType; time_to_kickoff: KickoffDelay };
  second_fixture_started: { fixture_type: FixtureType };
  match_finished: { result: MatchOutcome; difficulty: Difficulty; fixture_type: FixtureType; finish_method: FinishMethod };
  first_live_call: { fixture_type: FixtureType };
  first_call_payoff: { fixture_type: FixtureType };
  halftime_plan_shown: { fixture_type: FixtureType };
  halftime_plan_changed: { fixture_type: FixtureType };
  first_signing: Record<string, never>;
  first_starting_nine_change: Record<string, never>;
  first_facility_built: Record<string, never>;
  career_returned_later_day: Record<string, never>;
  demo_completed: Record<string, never>;
  unlock_offer_viewed: OfferProps;
  purchase_tapped: CheckoutProps;
  purchase_result: CheckoutProps & { outcome: PurchaseOutcome };
  season_finished: Record<string, never>;
  tab_viewed: { tab: DockTab };
  push_opt_in_changed: { enabled: boolean };
  popup_shown: { popup_id: string };
  popup_clicked: { popup_id: string };
  popup_dismissed: { popup_id: string };
  email_signup_completed: Record<string, never>;
}
export type EventName = keyof EventProps;

/** Context on every event: which build sent it and from where. No device or person id. */
export interface EventContext {
  app_build: string;
  platform: AppPlatform;
  /** Which deployment: prod, dev, pages, android-test, android-play or local (appEnv.ts). */
  app_env: AppEnv;
}

type Check = (v: unknown) => boolean;
const oneOf = (...xs: readonly string[]): Check => (v) => typeof v === 'string' && xs.includes(v);
const bool: Check = (v) => typeof v === 'boolean';
/** A pop-up's id as #451 will author it: a short lowercase slug, never its text. */
const slug: Check = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(v);
const DIFFICULTY = oneOf('easy', 'normal', 'hard');

const fixture = { fixture_type: oneOf(...FIXTURE_TYPES) };
const offer = { entry: oneOf('demo', 'title') };
const checkout = { ...offer, route: oneOf('store', 'web_link') };

const SCHEMA: { [K in EventName]: { [P in keyof EventProps[K]]-?: Check } } = {
  career_started: { difficulty: DIFFICULTY },
  first_kickoff: { ...fixture, time_to_kickoff: oneOf(...KICKOFF_DELAYS) },
  second_fixture_started: fixture,
  match_finished: { ...fixture, result: oneOf('win', 'loss', 'draw'), difficulty: DIFFICULTY, finish_method: oneOf(...FINISH_METHODS) },
  first_live_call: fixture,
  first_call_payoff: fixture,
  halftime_plan_shown: fixture,
  halftime_plan_changed: fixture,
  first_signing: {},
  first_starting_nine_change: {},
  first_facility_built: {},
  career_returned_later_day: {},
  demo_completed: {},
  unlock_offer_viewed: offer,
  purchase_tapped: checkout,
  purchase_result: { ...checkout, outcome: oneOf('confirmed', 'cancelled', 'failed', 'test', 'already_owned', 'unverified') },
  season_finished: {},
  tab_viewed: { tab: oneOf(...DOCK_TABS) },
  push_opt_in_changed: { enabled: bool },
  popup_shown: { popup_id: slug },
  popup_clicked: { popup_id: slug },
  popup_dismissed: { popup_id: slug },
  email_signup_completed: {},
};

const CONTEXT: { [P in keyof EventContext]-?: Check } = {
  app_build: (v) => typeof v === 'string' && /^[0-9a-z -]{1,32}$/.test(v),
  platform: oneOf(...APP_PLATFORMS),
  app_env: oneOf(...APP_ENVS),
};

export const EVENT_NAMES = Object.keys(SCHEMA) as EventName[];

export function isEventName(name: unknown): name is EventName {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(SCHEMA, name);
}

/**
 * Pure: the event's own properties and the context, checked and copied, or null
 * when the name is not on the list or a property is missing or not what it should
 * be. Keys that are on neither list are left out.
 */
export function sanitize(name: unknown, props: Record<string, unknown>): Record<string, string | boolean> | null {
  if (!isEventName(name)) return null;
  const out: Record<string, string | boolean> = {};
  const rules: Record<string, Check> = { ...SCHEMA[name], ...CONTEXT };
  for (const [key, ok] of Object.entries(rules)) {
    const v = props[key];
    if (!ok(v)) return null;
    out[key] = v as string | boolean;
  }
  return out;
}

/** Every screen key and the tab it sits under (club-dock.md rule 6). */
const TAB_OF: Readonly<Record<string, DockTab>> = {
  squad: 'squad', recruit: 'squad',
  training: 'training', drills: 'training', kitbag: 'training',
  lineup: 'matchday', plan: 'matchday', plays: 'matchday', calls: 'matchday', playbook: 'matchday',
  events: 'season', missions: 'season', fixtures: 'season', ladder: 'season', history: 'season',
  office: 'club',
};

/** nav.ts's screen keys to the tab the player reads on the dock; null for anything else (the grounds too). */
export function dockTab(id: string): DockTab | null {
  return Object.prototype.hasOwnProperty.call(TAB_OF, id) ? TAB_OF[id]! : null;
}
