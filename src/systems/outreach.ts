// src/systems/outreach.ts — the outreach rules (#985, docs/specs/club-loop-stage-2.md,
// Outreach). Pure: no store and no dice, nothing the match engine reads, and no cash,
// morale, XP or absent player. A day moves GameState.reputation, which the coach sees
// as supporters (30 a point). Preview and confirm share previewOutreach, so a confirmed
// day applies exactly what was previewed. outreachCommit.ts saves a day through the
// active slot. Playtest defaults: #547 owns the numbers.
import type { GameState } from '../core/state';
import { OUTREACH_DAY_IDS, OUTREACH_DAYS, OUTREACH_GAP_SLOTS, OUTREACH_REST_SLOTS, SUPPORTERS_TOP, type OutreachDayDef, type OutreachDayId } from '../data/outreach';
import { milestonesPassed, SUPPORTER_MILESTONE_IDS, SUPPORTER_MILESTONES, type SupporterMilestone, type SupporterMilestoneId } from '../data/supporters';
import { aFacility } from '../data/facility';
import { STADIUM_TIERS } from '../data/grounds';
import { clubLoopOn } from './clubLoop';
import { leagueFixtureActivity, leagueSeasonView } from './leagueSeasonView';
import { countSponsorQuestOutreach } from './sponsorQuests';
import { sponsorOutreachSupporters, type SponsorPerkState } from './sponsors';
import { SUPPORTERS_PER_REP, supporterCount, supporterMilestoneReached } from './supporters';
import { REP_MAX } from './league';

/** Why a day can't run now. */
export type OutreachBlock =
  | { reason: 'locked' }
  | { reason: 'too-soon'; weeks: number }
  | { reason: 'resting'; weeks: number }
  | { reason: 'no-home-game' }
  | { reason: 'short'; need: number }
  | { reason: 'full' };

export interface OutreachOption { day: OutreachDayDef; block: OutreachBlock | null }

export interface OutreachPreview {
  dayId: OutreachDayId;
  /** The calendar count of the slot the day runs in: its marker. */
  at: number;
  cost: number;
  /** Snags before, and after the price and any milestone gift. */
  snagsBefore: number;
  snagsAfter: number;
  supportersBefore: number;
  supportersAfter: number;
  /** GameState.reputation after the day (capped at the top). */
  reputationAfter: number;
  /** Milestones the day reaches, in ladder order, each with its gift. */
  milestones: readonly SupporterMilestone[];
  gift: number;
  /** The supporters a sponsor's perk adds to the day (Buzzer FM, #1021), before the top; absent with none. */
  sponsorSupporters?: number;
}

export type OutreachRefusalReason = 'off' | 'unknown' | OutreachBlock['reason'];
export interface OutreachRefusal { ok: false; reason: OutreachRefusalReason; message: string; block?: OutreachBlock }

/** The calendar count of the slot the career is on (it carries on across seasons). */
export function outreachNow(state: Pick<GameState, 'competitions'>): number {
  return state.competitions?.calendar?.elapsedIntervals ?? 0;
}

/** A day's opener is in place: always, its building placed (any copy, any level), or its milestone reached. */
export function outreachUnlocked(state: Pick<GameState, 'facilities' | 'clubLoop'>, day: OutreachDayDef): boolean {
  const u = day.unlock;
  return u.kind === 'always' || (u.kind === 'building' ? state.facilities.some(f => f.defId === u.building)
    : supporterMilestoneReached(state, u.milestone));
}

/** The club plays at its own ground in the slot it is on: a scheduled League, cup or trial fixture, not at a neutral venue. */
export function homeGameThisWeek(state: GameState): boolean {
  const view = leagueSeasonView(state);
  if (!view || view.choiceRequired || view.calendar.status !== 'active') return false;
  return view.currentFixtures.some(f => leagueFixtureActivity(f) && f.status === 'scheduled'
    && f.fixture.homeId === view.clubId && !f.fixture.neutral);
}

/** Weeks until the next outreach day can run after the last one, 0 when it can. */
export function outreachWaitWeeks(state: Pick<GameState, 'clubLoop' | 'competitions'>): number {
  const runs = Object.values(state.clubLoop.outreach.lastRun);
  if (!runs.length) return 0;
  return Math.max(0, OUTREACH_GAP_SLOTS - (outreachNow(state) - Math.max(...runs)));
}

/** Weeks this day still rests, 0 when it can run again. */
export function outreachRestWeeks(state: Pick<GameState, 'clubLoop' | 'competitions'>, id: OutreachDayId): number {
  const last = state.clubLoop.outreach.lastRun[id];
  return last === undefined ? 0 : Math.max(0, OUTREACH_REST_SLOTS - (outreachNow(state) - last));
}

/** Why this day can't run now, or null when it can. Checked in this order. */
export function outreachBlock(state: GameState, day: OutreachDayDef): OutreachBlock | null {
  if (supporterCount(state.reputation) >= SUPPORTERS_TOP) return { reason: 'full' };
  if (!outreachUnlocked(state, day)) return { reason: 'locked' };
  const wait = outreachWaitWeeks(state);
  if (wait > 0) return { reason: 'too-soon', weeks: wait };
  const rest = outreachRestWeeks(state, day.id);
  if (rest > 0) return { reason: 'resting', weeks: rest };
  if (day.needsHomeGame && !homeGameThisWeek(state)) return { reason: 'no-home-game' };
  if (state.clubLoop.snags < day.cost) return { reason: 'short', need: day.cost - state.clubLoop.snags };
  return null;
}

/** Every day, in catalogue order, with why it can't run (or null). */
export function outreachOptions(state: GameState): OutreachOption[] {
  return OUTREACH_DAY_IDS.map(id => ({ day: OUTREACH_DAYS[id], block: outreachBlock(state, OUTREACH_DAYS[id]) }));
}

/** The cheapest day that can run now (ties in catalogue order), or null: what the QA coaches book (#989). */
export function cheapestOutreach(state: GameState): OutreachDayDef | null {
  return outreachOptions(state).filter(o => o.block === null).map(o => o.day)
    .reduce<OutreachDayDef | null>((best, d) => (best === null || d.cost < best.cost ? d : best), null);
}

/** What opens a day, as the coach reads it: "Needs a Canteen", "Needs 1,800 supporters". */
export function outreachLockText(day: OutreachDayDef): string {
  const u = day.unlock;
  if (u.kind === 'always') return 'Always open';
  // Every club has the Tin Shed: the first home court worth a day is the School Gym.
  if (u.kind === 'building') return `Needs ${u.building === 'grandstand' ? `a ${STADIUM_TIERS[1]}` : aFacility(u.building)}`;
  const m = SUPPORTER_MILESTONES.find(x => x.id === u.milestone)!;
  return `Needs ${m.supporters.toLocaleString('en-US')} supporters`;
}

/** A block as the coach reads it. */
export function outreachBlockText(day: OutreachDayDef, block: OutreachBlock): string {
  const weeks = (n: number): string => `${n} more week${n === 1 ? '' : 's'}`;
  switch (block.reason) {
    case 'locked': return outreachLockText(day);
    case 'too-soon': return `Next outreach day in ${weeks(block.weeks)}`;
    case 'resting': return `Resting ${weeks(block.weeks)}`;
    case 'no-home-game': return 'Needs a home game this week';
    case 'short': return `Need ${block.need} more Snags`;
    case 'full': return 'The whole town already comes';
  }
}

/**
 * The supporters a day brings before the 3,300 top: its own, plus Buzzer FM's 30
 * while that perk is on (#1021). `was` is the day's own figure when the perk
 * changed it, else null. The tile, the preview and the confirm all read it.
 */
export function outreachGain(state: SponsorPerkState, day: OutreachDayDef): { supporters: number; was: number | null } {
  const extra = sponsorOutreachSupporters(state);
  return { supporters: day.supporters + extra, was: extra > 0 ? day.supporters : null };
}

/** Milestone ids in ladder order: those kept plus those newly passed. */
function ladderOrder(ids: readonly SupporterMilestoneId[]): SupporterMilestoneId[] {
  return SUPPORTER_MILESTONE_IDS.filter(id => ids.includes(id));
}

/**
 * The one calculation behind preview and confirm: the price, the count before and
 * after (capped at 3,300), any milestone the day reaches with its gift, and the Snags
 * left. Refuses outside the club loop or when the day can't run, and changes nothing.
 */
export function previewOutreach(state: GameState, dayId: OutreachDayId): { ok: true; preview: OutreachPreview } | OutreachRefusal {
  if (!clubLoopOn(state)) return { ok: false, reason: 'off', message: 'Outreach days run in League careers.' };
  const day = Object.prototype.hasOwnProperty.call(OUTREACH_DAYS, dayId) ? OUTREACH_DAYS[dayId] : undefined;
  if (!day) return { ok: false, reason: 'unknown', message: 'That outreach day does not exist.' };
  const block = outreachBlock(state, day);
  if (block) return { ok: false, reason: block.reason, message: `${day.name}: ${outreachBlockText(day, block)}.`, block };
  const supportersBefore = supporterCount(state.reputation);
  const gain = outreachGain(state, day);
  const reputationAfter = Math.min(REP_MAX, state.reputation + gain.supporters / SUPPORTERS_PER_REP);
  const supportersAfter = supporterCount(reputationAfter);
  const reached = state.clubLoop.supporters.reached;
  const fresh = milestonesPassed(supportersAfter).filter(id => !reached.includes(id));
  const milestones = SUPPORTER_MILESTONES.filter(m => fresh.includes(m.id));
  const gift = milestones.reduce((n, m) => n + m.giftSnags, 0);
  const snagsBefore = state.clubLoop.snags;
  return { ok: true, preview: {
    dayId, at: outreachNow(state), cost: day.cost, snagsBefore, snagsAfter: snagsBefore - day.cost + gift,
    supportersBefore, supportersAfter, reputationAfter, milestones, gift,
    ...(gain.was === null ? {} : { sponsorSupporters: gain.supporters - gain.was }),
  } };
}

/** Two previews promise the same day: same price, counts, milestones and balance. */
export function sameOutreachPreview(a: OutreachPreview, b: OutreachPreview): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Apply a preview taken from this same career: the debit and gift, the supporters,
 * the milestones marked, the day's marker and the radio's quest count, together.
 */
export function applyOutreach(state: GameState, preview: OutreachPreview): GameState {
  const loop = state.clubLoop;
  // The radio's quest counts the day in the same change (#1018).
  return countSponsorQuestOutreach({
    ...state,
    reputation: preview.reputationAfter,
    clubLoop: {
      ...loop,
      snags: preview.snagsAfter,
      supporters: { ...loop.supporters, reached: ladderOrder([...loop.supporters.reached, ...preview.milestones.map(m => m.id)]) },
      outreach: { ...loop.outreach, lastRun: { ...loop.outreach.lastRun, [preview.dayId]: preview.at } },
    },
  });
}
