import { reconcileMiniMissionRoster } from './miniMissions/participants';
import { returnDepartingGear } from './gear';
import { awaitingCampReplay } from './parkedLeagueFixture';
import { awayPlayerIds, campDisposalProblem } from './playerAssignments';
import { rosterIntervalProblem } from './playerAssignmentCommit';
import { careerActionClock } from '../core/season';
import { bookPlayerMovement, closeClubSpell, installPlayerHistory, openClubSpell, reconcileShortlist, refreshMarketShortlist } from './playerCareer';
// Free-agent discovery + signing/release logic. Refreshes never generate people
// or advance the match RNG; annual intake is a separate lifecycle operation.

import { getState, setState, type GameState, type Player } from '../core/state';
import type { Rng } from '../utils/rng';
import { makeRng } from '../utils/rng';
import { bus } from '../core/events';
import { signingFeeQuote, type FinanceLevel } from '../data/financeRules';
import { registerTickHook, TICK_ORDER, type TickContext } from '../core/time';
import { SPECIAL_MAGNITUDE } from '../data/facility';
import { LEAGUE, SQUAD_CAP, WEEKS_PER_SEASON } from '../config';
import { forgetMinutes, type Role } from '../data/promises';
import { capRoomFor, commitment, publishedCap, releaseTerms, salaryDemand, signForRestOfSeason, reconcileProtection } from './cap';
import { importRoom, importsFullText } from '../data/imports';
import { fmtMoney } from '../utils/money';
import { REP_BASELINE } from './league';
import { placeSigning, type SigningPlacement } from './lineup';
import { hasStructuralCalendar } from './competitionCalendar';

// ── Tuning constants (spec §Key interfaces) ─────────────────────────────────

export const FREE_AGENT_POOL_SIZE = 12;
export const REFRESH_EVERY_WEEKS = 4;
/** Upfront fee for an Academy prospect = this × weekly wage (everyone else pays a transfer-style fee, #146). */
export const SIGNING_FEE_WEEKS = 4;
/** A Scout Office takes this much off a free agent's fee per level (L3 = 30%). Assumed (needs Leon). */
export const SCOUT_FEE_DISCOUNT_PER_LEVEL = 0.1;
export const RELEASE_PAYOUT_WEEKS = 2; // upfront payout = 2 × weekly wage
export const NEW_CONTRACT_WEEKS = 52;

/** Result of a sign/release attempt. `reason` is set only when `ok` is false. */
export interface SignResult {
  ok: boolean;
  reason?: string;
  /** Player-facing reason. Set on a failure. */
  message?: string;
  /** Where the coach's signing went in the lineup (#416), when `opts.intoLineup` asked. */
  placed?: SigningPlacement;
}

// ── Quality bias ────────────────────────────────────────────────────────────

/** Scouting bias a Scout Office adds per level (the Academy's is SPECIAL_MAGNITUDE.recruitQuality). */
export const SCOUT_BIAS_PER_LEVEL = 0.12;
/** Reputation points above REP_BASELINE per unit of scouting bias. */
export const REP_PER_BIAS = 250;
/**
 * Overall rating points one unit of scouting bias lifts the pool's target (N12):
 * a Scout Office +3 a level, an Academy +2.5 a level, reputation +1 for every 10
 * points above the baseline (+7 at 100). A Scout Office and an Academy at L3 at
 * reputation 100 centre the pool on about 75, near the old star-heavy pool's 79.
 * Assumed (needs Leon).
 */
export const POOL_POINTS_PER_BIAS = 25;

type ScoutingClub = Pick<GameState, 'facilities' | 'reputation'>;

function bestLevel(state: Pick<GameState, 'facilities'>, defId: 'scoutOffice' | 'academy'): number {
  return state.facilities.reduce((m, f) => (f.defId === defId ? Math.max(m, f.level) : m), 0);
}

/**
 * Scouting bias derived from the club's built Scout Office level (0 if none),
 * Academy level (SPECIAL_MAGNITUDE.recruitQuality per level) and reputation:
 * `scoutLevel × 0.12 + academyLevel × 0.1 + (rep − REP_BASELINE) / 250`. A new
 * club (nothing built, the baseline reputation) is at 0; reputation below the
 * baseline takes a little off.
 */
export function scoutBias(state: ScoutingClub): number {
  return bestLevel(state, 'scoutOffice') * SCOUT_BIAS_PER_LEVEL
    + bestLevel(state, 'academy') * SPECIAL_MAGNITUDE.recruitQuality
    + (state.reputation - REP_BASELINE) / REP_PER_BIAS;
}

/**
 * The overall the free-agent pool is generated around (N12): the league mean
 * less LEAGUE.POOL_BELOW, lifted POOL_POINTS_PER_BIAS points per unit of
 * scouting bias. 52 for a new club; each agent lands around it
 * (data/player.ts generateFreeAgent), so a 65+ still turns up now and then.
 */
export function poolTarget(state: ScoutingClub): number {
  return LEAGUE.MEAN - LEAGUE.POOL_BELOW + scoutBias(state) * POOL_POINTS_PER_BIAS;
}

// ── Pool refresh ────────────────────────────────────────────────────────────

/** Refresh discovery only. The optional legacy RNG argument is deliberately untouched. */
export function refreshFreeAgents(state: GameState, _rng?: Rng): GameState {
  setState({ playerPopulation: refreshMarketShortlist(state).playerPopulation });
  return getState();
}

// ── Signing ─────────────────────────────────────────────────────────────────

/** The Scout Office's discount on signing fees (0 without one). */
export function scoutFeeDiscount(state: Pick<GameState, 'facilities'>): number {
  return bestLevel(state as GameState, 'scoutOffice') * SCOUT_FEE_DISCOUNT_PER_LEVEL;
}

function scoutLevel(state: Pick<GameState, 'facilities'>): FinanceLevel {
  return Math.min(3, Math.max(0, bestLevel(state, 'scoutOffice'))) as FinanceLevel;
}

/** Academy rate once, on the first signing. A player who has already left does not get it again. */
function academyProspect(agent: Pick<Player, 'junior' | 'departed' | 'clubHistory'>): boolean {
  return agent.junior === true && agent.departed !== true && agent.clubHistory?.academyDiscountUsed !== true;
}

/**
 * Upfront fee to sign a free agent: half a year's wage, or a quarter of that for
 * an Academy prospect. A Scout Office takes 10% off the fee per level, and
 * nothing off the salary. Difficulty does not scale it.
 */
export function signingFee(state: Pick<GameState, 'facilities'>, agent: Player): number {
  return signingFeeQuote(salaryDemand(agent), academyProspect(agent), scoutLevel(state));
}

/** How the fee was worked out, for the Recruit card. */
export function signingFeeBasis(state: Pick<GameState, 'facilities'>, agent: Player): string {
  if (academyProspect(agent)) return "a quarter of the usual fee, Academy prospect";
  const level = scoutLevel(state);
  return level > 0 ? `half a year's wage, Scout Office −${level * 10}%` : "half a year's wage";
}

/**
 * Sign the free agent with `playerId` into the squad. Needs the cash for the
 * fee and room under this season's cap, and applies both or neither. The deal
 * covers the rest of this season at the annual salary. Nothing mutates on
 * failure.
 *
 * Reasons: 'not-found', 'squad-full', 'import-spots', 'over-cap', 'insufficient-funds'.
 * On success emits 'player:signed' and a 'ui:notify' success, unless
 * `opts.toast` is false (the Recruit screen and the player page show the Undo
 * toast instead, #370). With `opts.intoLineup` (the coach's own tap, #416) a
 * man who out-rates a starter goes into the five and `placed` says where;
 * without it (the soak, tests) the lineup is left alone. `opts.role` is what he
 * is promised (data/promises.ts); without it he is promised nothing.
 */
export function signPlayer(state: GameState, playerId: string, opts: { toast?: boolean; intoLineup?: boolean; role?: Role } = {}): SignResult {
  if (awaitingCampReplay(getState())) return {ok:false,reason:'match-active',message:'Resume the saved match before changing the squad.'};
  const prepared = prepareSigning(state, playerId, opts.intoLineup, opts.role);
  if (!prepared.ok) return prepared;
  const { next, signed, fee, clock, placed } = prepared;
  setState({ freeAgents: next.freeAgents, squad: next.squad, money: next.money, finance: next.finance, playerPopulation: next.playerPopulation,
    ...(placed ? { lineup: placed.lineup } : {}) });
  bus.emit('money:changed', { delta: -fee, reason: `sign:${playerId}`, balance: next.money, booked: true, stamp: { season: clock.season, week: clock.week } });

  bus.emit('player:signed', signed);
  if (opts.toast !== false) bus.emit('ui:notify', { text: `Signed ${signed.name}`, kind: 'success' });
  return placed ? { ok: true, placed } : { ok: true };
}

/** The ordinary player, cap, history, shortlist and books for a signing.
 * A caller that requires a verified write can persist this before publishing. */
export function prepareSigning(s: GameState, playerId: string, intoLineup = false, role?: Role) {
  const clock = careerActionClock(s);
  const agent = s.freeAgents.find((p) => p.id === playerId);
  if (!agent) return { ok: false as const, reason: 'not-found', message: 'That player is no longer available.' };
  if (s.squad.length >= SQUAD_CAP) return { ok: false as const, reason: 'squad-full', message: 'The squad is full.' };

  if (!importRoom(s.squad, agent)) return { ok: false as const, reason: 'import-spots', message: importsFullText(s.squad) };

  const fee = signingFee(s, agent);
  const salary = salaryDemand(agent, role);
  if (!capRoomFor(s.squad, s.capAccount, clock.season, salary)) {
    const room = Math.max(0, publishedCap(s.capAccount) - commitment(s.squad, clock.season));
    return {
      ok: false as const,
      reason: 'over-cap',
      message: `Not enough salary-cap room. He costs ${fmtMoney(salary)} a season and ${fmtMoney(room)} is free.`,
    };
  }
  if (s.money < fee) {
    return { ok: false as const, reason: 'insufficient-funds', message: `Not enough cash. The signing fee is ${fmtMoney(fee)}.` };
  }

  const { junior: _junior, departed: _departed, ...rest } = forgetMinutes(agent);
  const signed = openClubSpell(signForRestOfSeason({ ...installPlayerHistory(rest, 'unsigned', clock), joinedSeason: clock.season }, clock.season, clock.week, clock.duration, role), s.clubId, clock, 'signing', fee);
  const squad = [...s.squad, signed];
  const placed = intoLineup ? placeSigning(s.lineup, squad, signed, awayPlayerIds(s)) : undefined;
  const next = reconcileShortlist(bookPlayerMovement({ ...s, freeAgents: s.freeAgents.filter(p => p.id !== playerId), squad,
    ...(placed ? { lineup: placed.lineup } : {}) }, -fee, 'transfers', clock));
  return { ok: true as const, next, signed, fee, clock, placed };
}

/** Pure signing candidate, shared by the Recruit screen and a confirmed
 * Junior Scholarship (#1303). Same checks as prepareSigning; the full salary
 * and the normal fee are always checked. */
export function signedState(s: GameState, playerId: string, intoLineup = false):
  { state: GameState; signed: Player; fee: number; placed?: SigningPlacement } | SignResult {
  const prepared = prepareSigning(s, playerId, intoLineup);
  if (!prepared.ok) return prepared;
  const { next, signed, fee, placed } = prepared;
  return { state: next, signed, fee, ...(placed ? { placed } : {}) };
}

// ── Release ─────────────────────────────────────────────────────────────────

/**
 * Release a squad player. Pays a quarter of the salary still to run, and never
 * more than one year's salary. Refuses when the cash is short (there is no
 * minimum squad), and then changes nothing. The signing fee is
 * not refunded. He returns to the pool without the deal, and without the
 * Academy rate.
 *
 * Reasons: 'not-found', 'insufficient-funds'.
 */
export function releasePlayer(state: GameState, playerId: string): SignResult {
  const s = getState();
  const held = rosterIntervalProblem(s);
  if (held) return {ok:false,reason:'match-active',message:held};
  const assignment = campDisposalProblem(s,playerId);
  if (assignment) return {ok:false,reason:'assignment',message:assignment};
  if (state.squad !== s.squad || state.season !== s.season || state.week !== s.week)
    return {ok:false,reason:'stale',message:'The squad changed. Review this release again.'};
  const clock = careerActionClock(s);
  if (!s.squad.some((p) => p.id === playerId)) return { ok: false, reason: 'not-found', message: 'Player not found.' };
  const out = releasedState(s, playerId);
  if (!('state' in out)) return out;
  const { state: next, released, expired, terms, notices } = out;
  const squad = next.squad;
  setState({ squad, freeAgents: next.freeAgents, money: next.money, finance: next.finance, capAccount: next.capAccount, clubLoop: next.clubLoop, miniMissions: next.miniMissions });
  for (const notice of notices) bus.emit('ui:notify', notice);
  if (terms.payout) bus.emit('money:changed', { delta: -terms.payout, reason: `release:${playerId}`, balance: next.money, booked: true, stamp: { season: clock.season, week: clock.week } });
  const freed = terms.nextCapFreed > 0
    ? `, freeing ${fmtMoney(terms.capFreed)} of this season's cap and ${fmtMoney(terms.nextCapFreed)} next season`
    : `, freeing ${fmtMoney(terms.capFreed)} of this season's cap`;
  bus.emit('ui:notify', { text: expired ? `${released.name}'s contract expired. No payout.` : `Released ${released.name} for ${fmtMoney(terms.payout)}${freed}`, kind: 'info' });
  return { ok: true };
}

/**
 * The release itself (pure): he leaves the squad for the pool with his payout
 * booked, and his salary leaves this season's cap. A camp
 * booking and a held week are the caller's checks (there is no squad minimum). Refuses (changing nothing)
 * when he isn't in the squad, holds an unfinished emergency scholarship, or the
 * cash is short.
 */
export function releasedState(s: GameState, playerId: string): { state: GameState; released: Player; expired: boolean; terms: ReturnType<typeof releaseTerms>; notices: ReturnType<typeof returnDepartingGear>['notices'] } | SignResult {
  const clock = careerActionClock(s);
  const player = s.squad.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: 'not-found', message: 'Player not found.' };
  if (player.emergencyDealEndSeason !== undefined && player.emergencyDealEndSeason >= clock.season) return { ok: false, reason: 'scholarship', message: 'This emergency scholarship must finish before he can be released.' };
  const terms = releaseTerms(player, clock.season, clock.week, clock.duration);
  if (s.money < terms.payout) {
    return {
      ok: false,
      reason: 'insufficient-funds',
      message: `Not enough cash. Releasing him costs ${fmtMoney(terms.payout)}.`,
    };
  }
  const expired = !!(clock.structural && player.deal && player.deal.endSeason < clock.season
    && (!player.deal.renewal || player.deal.renewal.endSeason < clock.season));
  const { deal: _deal, junior: _junior, ...withoutDeal } = closeClubSpell(installPlayerHistory(player, s.clubId, clock), clock, expired ? 'expiry' : 'release');
  const { emergencyDealEndSeason: _emergencyEnd, emergencyForPlayerId: _emergencySource, ...ordinary } = withoutDeal;
  const released: Player = { ...(clock.structural ? ordinary : withoutDeal), contractWeeks: 0, departed: true };
  const squad = s.squad.filter(p => p.id !== playerId);
  const state = bookPlayerMovement({ ...s, squad, freeAgents: [...s.freeAgents, released], capAccount: reconcileProtection(squad, s.capAccount, clock.season) }, -terms.payout, 'contracts', clock);
  return { ...returnDepartingGear(reconcileMiniMissionRoster(state), [player]), released, expired, terms };
}

// ── Week-tick hook ──────────────────────────────────────────────────────────

/**
 * Week-tick hook body (order 60). Refreshes the free-agent pool only when
 * state.week % REFRESH_EVERY_WEEKS === 0; otherwise a no-op. Pure with respect to
 * the passed rng — the registered hook supplies an rng seeded from state.rngSeed.
 */
export function freeAgencyTick(state: GameState, rng: Rng): GameState {
  if (hasStructuralCalendar(state)) return state; // The revised market/finance contract is not active yet.
  if (state.week % REFRESH_EVERY_WEEKS !== 0) return state;
  return refreshFreeAgents(state, rng);
}

/**
 * Weeks to advance until the pool is new: the next week played whose number is a
 * multiple of REFRESH_EVERY_WEEKS, so 1 means the week about to be played. The
 * last weeks of a season wait for week 4 of the next.
 */
export function weeksToPoolRefresh(week: number): number {
  const next = Math.ceil(week / REFRESH_EVERY_WEEKS) * REFRESH_EVERY_WEEKS;
  if (next <= WEEKS_PER_SEASON) return next - week + 1;
  return WEEKS_PER_SEASON - week + 1 + REFRESH_EVERY_WEEKS;
}

/**
 * Install the free-agency week-tick hook (TICK_ORDER.freeagents === 60). The hook
 * reads the store, builds an Rng from state.rngSeed, and runs freeAgencyTick;
 * refreshFreeAgents only updates discovery IDs. Registration is side-effect
 * free at import — call this explicitly from the orchestrator (main.ts).
 */
export function registerFreeAgencySystem(): void {
  registerTickHook('freeagency', TICK_ORDER.freeagents, (_ctx: TickContext) => {
    const s = getState();
    const rng = makeRng(s.rngSeed);
    freeAgencyTick(s, rng);
  });
}
