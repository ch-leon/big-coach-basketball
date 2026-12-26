import { CAMP_WEEK } from '../data/economySinks';
import { careerActionClock } from './season';
import { validatePlayerPopulation } from '../systems/playerCareer';
import { validCatalogueId } from '../data/playerCareer';
import { validAppearanceKey } from '../data/playerAppearance';
import { validMiniMissions } from '../systems/miniMissions/validation';
import { validMatchIncome } from '../systems/matchIncome';
// Save boundary only. Historical defaults belong to MIGRATIONS, never to ticks.
import { validSeasonStats } from '../systems/seasonStats';
import { validCareerCompletion } from '../systems/careerScore';
import { FINANCE_LINES, type GameState, type Lineup, type Player, type PlayerStats, type PlacedFacility } from './state';
import { createCeilings } from '../systems/potential';
import { emptyTally, POSITION_GROUPS, POSITIONS, shownStats } from '../data/player';
import { CLUB_CURRENCIES, FACILITY_CATALOG } from '../data/facility';
import { TRAIT_IDS } from '../data/traits';
import { PROMISES, ROLES } from '../data/promises';
import type { ActiveModifier, SeasonFinance } from './state';
import type { ImmediateEffect } from '../data/events';
import { BOARD, GRID_W, GRID_H } from '../config';
import { validMinutes } from '../match/club/minutes';
import { BENCH, isDefence, isOffence, isPlayBook, isRotation, validMatchUps } from '../match/club/plans';
import { LINEUP_SLOTS, resolveLineup } from '../systems/lineup';
import { competitionRewardsProblem } from '../data/competitionRewards';
import { SUPPORTER_MILESTONE_IDS } from '../data/supporters';
import { OUTREACH_DAY_IDS } from '../data/outreach';
import { GEAR_IDS, GEAR_SOURCES, WHITE_BOOTS_PAYS_A_SEASON } from '../data/gear';
import { BUSH_BUS_MAX_AGE, lunchOfferSponsor, MISSION_IDS, MISSION_LAST_AWAY_WEEK, MISSION_OFFER_REASONS, MISSION_REWARD_KINDS, MISSIONS, missionReservationId, type MissionId } from '../data/missions';
import { LUNCH_SPONSOR_IDS, SPONSOR_IDS, SPONSOR_QUEST_IDS, sponsorQuestFull, SPONSORS } from '../data/sponsors';
import { clubReservations } from '../systems/playerAvailability';
import { validAllStar, validAllStarWins } from '../data/allStar';
import type { RunningCamp } from '../data/playerAssignments';
import { assignmentOwnerProblem } from '../systems/assignmentEvidence';
import { competitionInstanceId, validateCompetitions } from '../data/competition';
import { validClassics } from '../data/classic';
import { cupDefinition } from '../data/openCupEntry';
import { FINANCE_TIERS, tierForRank } from '../data/financeRules';
import { canonicalLeagueJson, validateLeagueHistory } from '../data/leagueCareer';

export interface SaveRepair { field: string; problem: string; repair: string; rationale: string; notification: string }
export const REPAIR_NOTICE = 'Career lineup repaired. The original save has been kept in recovery.';
export const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const range = (v: unknown, lo: number, hi = Infinity): v is number => finite(v) && v >= lo && v <= hi;
const integer = (v: unknown, lo = 0, hi = Infinity): v is number => range(v, lo, hi) && Number.isInteger(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const oneOf = (v: unknown, values: readonly unknown[]): boolean => values.includes(v);
const knownTrait = (v: unknown): boolean => typeof v === 'string' && TRAIT_IDS.some(id => id === v);
const stats = ['speed', 'strength', 'stamina', 'handling', 'shooting', 'hoopsIQ'] as const;
const unique = (xs: readonly unknown[]): boolean => new Set(xs).size === xs.length;
function validHome(v: unknown): boolean {
  return record(v) && typeof v.town === 'string' && ['region', 'country'].every(k => v[k] === undefined || typeof v[k] === 'string') && (v.lat === undefined || range(v.lat, -90, 90)) && (v.lon === undefined || range(v.lon, -180, 180));
}
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);

export function isPlayerStats(v: unknown): v is PlayerStats {
  return record(v) && !('skill' in v) && stats.every(k => range(v[k], 1, 100));
}
/** One line of a player's record, whole counts only. */
export function tally(v: unknown): boolean {
  return record(v) && Object.keys(emptyTally()).every(k => integer(v[k]));
}
export function isPlayer(v: unknown): v is Player {
  if (!record(v) || !text(v.id) || !text(v.name) || !integer(v.age, 1) || !oneOf(v.position, POSITIONS) || !integer(v.heightCm, 150, 240) || !isPlayerStats(v.stats)
    || (v.catalogueId !== undefined && !validCatalogueId(v.catalogueId))
    || (v.appearanceKey !== undefined && !validAppearanceKey(v.appearanceKey))) return false;
  // Missing means a pre-ceiling v24 career. Present ceilings must be complete.
  // Do not reject legacy v24 training above a stored ceiling. The weekly
  // progression tick clamps those stats; never lift the stored ceiling.
  if (v.ceilings !== undefined) {
    const ceilings = v.ceilings;
    if (!record(ceilings) || !Object.keys(ceilings).every(k => stats.includes(k as typeof stats[number]) && range(ceilings[k], 1, 100))
      || !shownStats(v.position as Player['position']).every(k => range(ceilings[k], 1, 100))) return false;
  }
  // Injury recovery is fractional; contracts and ages are not. Debt is a career
  // balance, never a reason to clamp a player's wage or fabricate a contract.
  if (!range(v.morale, 1, 100) || !range(v.injuryRisk, 0, 100) || !range(v.injuredWeeks, 0) || !range(v.wage, 0) || !integer(v.contractWeeks)) return false;
  if (v.xp !== undefined && !range(v.xp, 0)) return false;
  if (v.level !== undefined && !integer(v.level, 1)) return false;
  if (v.unspentPoints !== undefined && !integer(v.unspentPoints)) return false;
  if (v.suspendedWeeks !== undefined && !integer(v.suspendedWeeks)) return false;
  if (v.bigGame !== undefined && !(record(v.bigGame) && integer(v.bigGame.season, 1) && integer(v.bigGame.week))) return false;
  if (v.classicLegs !== undefined && v.classicLegs !== true) return false;
  if (v.recentMinutes !== undefined && !(Array.isArray(v.recentMinutes) && v.recentMinutes.length <= PROMISES.window && v.recentMinutes.every(n => integer(n, 0, 100)))) return false;
  if (['junior', 'departed'].some(k => v[k] !== undefined && typeof v[k] !== 'boolean')) return false;
  // The import spots (data/imports.ts) and the growth spurts (systems/growth.ts).
  if (v.import !== undefined && v.import !== true) return false;
  if (v.growth !== undefined && !(record(v.growth) && integer(v.growth.finalCm, v.heightCm as number, 240) && integer(v.growth.fromCm, 150, v.heightCm as number)
    && (v.growth.nextSeason === undefined || integer(v.growth.nextSeason, 1)))) return false;
  if (v.joinedSeason !== undefined && !integer(v.joinedSeason, 1)) return false;
  if (v.career !== undefined && !tally(v.career)) return false;
  if (v.allStarWins !== undefined && !validAllStarWins(v.allStarWins)) return false;
  if (v.seasonStats !== undefined && !validSeasonStats(v.seasonStats)) return false;
  if (!Array.isArray(v.traits)) return false;
  return v.traits.every(t => record(t) && typeof t.id === 'string' && knownTrait(t.id) && integer(t.level, 1, 3)) && unique(v.traits.map(t => (t as Record<string, unknown>).id));
}
export function isPlacedFacility(v: unknown): v is PlacedFacility {
  if (!record(v) || !text(v.id) || typeof v.defId !== 'string' || !Object.prototype.hasOwnProperty.call(FACILITY_CATALOG, v.defId) || !integer(v.level, 1, 3)) return false;
  if (v.constructionSpend !== undefined && !integer(v.constructionSpend)) return false;
  const def = FACILITY_CATALOG[v.defId as keyof typeof FACILITY_CATALOG];
  return integer(v.x, 0, GRID_W - def.footprint.w) && integer(v.y, 0, GRID_H - def.footprint.h);
}

/** Finance gained its books in v10 and the overhead line in v17. Missing
 * historical overhead is defaulted by that migration; every other line must
 * already exist. Deltas are signed amounts, not nonnegative balances. */
function isTerm(v: unknown, after?: number): boolean {
  return record(v) && integer(v.salary) && Number.isSafeInteger(v.salary)
    && integer(v.startSeason, after ?? 1) && integer(v.endSeason, v.startSeason as number)
    && (v.endSeason as number) <= (v.startSeason as number) + 2
    && (v.promise === undefined || oneOf(v.promise, ROLES));
}
function isDeal(v: unknown): boolean {
  if (!isTerm(v)) return false;
  if (!record(v) || v.renewal === undefined) return true;
  return isTerm(v.renewal, (v.endSeason as number) + 1) && record(v.renewal) && v.renewal.startSeason === (v.endSeason as number) + 1;
}
function isCapAccount(v: unknown): boolean {
  return record(v) && v.rulesVersion === 1 && oneOf(v.tier, ['local', 'championship', 'premier'])
    && integer(v.purchasedLevel, 0, 3)
    && (v.lastPurchaseSeason === null || integer(v.lastPurchaseSeason, 1))
    && oneOf(v.earnedBasisPoints, [0, 500, 1000])
    && strings(v.receipts) && unique(v.receipts)
    && strings(v.protectedIds) && unique(v.protectedIds);
}

/** Current allowances must identify an owned, unchanged agreement exactly. */
function validProtection(account: Record<string, unknown>, players: unknown, season: number): boolean {
  const terms = account.protectedTerms;
  if (terms === undefined) return (account.protectedIds as string[]).length === 0;
  if (!Array.isArray(terms) || !Array.isArray(players)) return false;
  const seen = new Set<string>();
  for (const term of terms) {
    if (!record(term) || Object.keys(term).sort().join(',') !== 'endSeason,playerId,salary,startSeason'
      || !text(term.playerId) || !isTerm(term) || (term.endSeason as number) < season) return false;
    const key = JSON.stringify([term.playerId, term.salary, term.startSeason, term.endSeason]);
    if (seen.has(key)) return false;
    seen.add(key);
    const player = players.find(p => record(p) && p.id === term.playerId);
    if (!record(player) || !record(player.deal)) return false;
    const owned = [player.deal, player.deal.renewal].some(t => record(t) && t.salary === term.salary && t.startSeason === term.startSeason && t.endSeason === term.endSeason);
    if (!owned) return false;
  }
  const ids = [...new Set(terms.map(t => (t as Record<string, unknown>).playerId))];
  return ids.length === (account.protectedIds as string[]).length && ids.every(id => (account.protectedIds as string[]).includes(id as string));
}

export function isSeasonFinance(v: unknown): v is SeasonFinance {
  // Totals consume every present line, including extra keys preserved by the UI.
  if (!record(v) || !integer(v.season, 1) || !Object.values(v).every(finite)) return false;
  return FINANCE_LINES.every(line => finite(v[line]));
}

/** ActiveModifier persists ImmediateEffect[], rather than nested chance or
 * modifier declarations. Validate every discriminated payload before ticks can
 * consume it. Missing/departed subjects are still legitimate frozen references. */
export function isImmediateEffect(v: unknown): v is ImmediateEffect {
  if (!record(v)) return false;
  switch (v.kind) {
    case 'money':
    case 'reputation':
    case 'playerMorale':
    case 'boardPatience':
      return finite(v.amount);
    case 'squadMorale':
      return finite(v.amount) && (v.exceptSubject === undefined || v.exceptSubject === true);
    case 'trainingXp':
      return integer(v.amount, 0) && oneOf(v.group, ['squad', 'under21']);
    case 'sponsorFollowUp':
      return oneOf(v.cardId, ['sponsorJitters', 'baliHangover']) && text(v.incident);
    case 'playerWage':
      return range(v.pct, -1); // a full wage cut is valid; a negative resulting wage is not
    case 'playerTrait':
      return knownTrait(v.trait);
    case 'signSubject':
    case 'closeGates':
      return true;
    case 'flag':
      return text(v.id);
    case 'suspend': {
      const weeks = v.weeks;
      const validWeeks = integer(weeks) || (Array.isArray(weeks) && weeks.length === 2
        && integer(weeks[0]) && integer(weeks[1]) && weeks[0] <= weeks[1]);
      return validWeeks && oneOf(v.source, ['event', 'trip', 'judiciary']);
    }
    default:
      return false;
  }
}

export function isActiveModifier(v: unknown): v is ActiveModifier {
  return record(v) && text(v.id) && text(v.cardId) && text(v.label)
    && oneOf(v.trigger, ['weekly', 'win', 'loss']) && integer(v.weeksLeft, 1)
    && Array.isArray(v.effects) && v.effects.every(isImmediateEffect)
    && (v.subjectId === undefined || text(v.subjectId))
    && (v.subjectName === undefined || typeof v.subjectName === 'string');
}

/** The published normal career may contain scheduled kickoff promises, but
 * accepted results already include both the ordinary and prize settlements. */
function settledCupProblem(state: GameState): string | null {
  const c = state.competitions;
  if (!c?.leagueCareer) return null;
  const template = c.openCupEntry?.current.definition;
  // The final's prizes under each hosting rule, with and without a giant-killing on offer.
  const finals = c.openCupEntry ? (['lower-league-home', 'drawn-home'] as const).flatMap(hosting => {
    const round = cupDefinition(c, hosting).rewards.filter(p => p.round === template!.stages[0]?.rounds);
    return [round, round.filter(p => p.execution?.trigger !== 'giant-killing')].map(canonicalLeagueJson);
  }) : [];
  const rewards = new Map(state.competitionRewards.map(r => [r.fixtureId,r]));
  const ordinary = new Map(state.matchIncome.map(r => [r.fixture.id,r]));
  for (const instance of c.instances) {
    if (!instance.definition.rewards.some(p => p.execution)) continue;
    for (const f of instance.fixtures) {
      if (ordinary.has(f.id) !== rewards.has(f.id)) return 'unpaired League cup promises';
    }
  }
  const divisions = c.world!.divisions;
  const base = (season: number, clubId: string): number | undefined => {
    const division = divisions.find(d => c.instances.some(i =>
      i.id === competitionInstanceId(c.world!.profile.id + ':' + d.id,season,0) && i.entrantIds.includes(clubId)));
    return division && FINANCE_TIERS[tierForRank(division.rank)].matchBase;
  };
  for (const reward of rewards.values()) {
    const instance = c.instances.find(i => i.id === reward.instanceId);
    if (!instance) {
      const final = template?.stages[0];
      if (!template || !final || !Object.values(FINANCE_TIERS).some(tier => tier.matchBase === reward.matchBase)
        || reward.season >= state.season-1 || reward.status !== 'settled'
        || !reward.receipts.some(r => r.kind === 'honour') || reward.definitionId !== template.id
        || reward.definitionVersion !== template.version || reward.definitionName !== template.name
        || reward.instanceId !== competitionInstanceId(template.id,reward.season,0)
        || reward.stageId !== final.id || reward.round !== final.rounds || reward.slot !== final.slotIds?.[final.rounds-1]
        || !finals.includes(canonicalLeagueJson(reward.policies.map(p=>p.policy))))
        return 'unsupported reward history';
      continue;
    }
    const fixture = instance.fixtures.find(f => f.id === reward.fixtureId)!;
    const income = ordinary.get(fixture.id);
    if (!income || ((fixture.status === 'completed' || fixture.status === 'cancelled') && (reward.status !== 'settled' || !income.receipt)))
      return 'unsettled League competition reward';
    const home = base(instance.season,fixture.homeId), away = base(instance.season,fixture.awayId);
    if (!home || !away || reward.matchBase !== (fixture.neutral ? Math.min(home,away) : home)) return 'League cup sporting match base';
  }
  return null;
}

function validClubLoop(v: unknown, season: unknown): boolean {
  const keys = ['lastPaidSlot', ...CLUB_CURRENCIES, ...(['missions', 'recruitRefresh']),
    ...(['gear']), ...(['sponsors']),
    ...(['supporters', 'outreach']),
    ...(['camp'])];
  if (!record(v) || !sameKeys(v, keys) || !CLUB_CURRENCIES.every(c => integer(v[c]))) return false;
  const paid = v.lastPaidSlot;
  return record(paid) && Object.keys(paid).length === 2 && integer(paid.season, 1) && integer(paid.elapsedIntervals)
    && integer(season) && paid.season <= season;
}

const POSITION_GROUP_IDS: readonly unknown[] = [...new Set(Object.values(POSITION_GROUPS))];

/**
 * Stage 3a's missions and the scouts' count (#992, docs/specs/club-loop-stage-3a.md,
 * Version and migration). Calendar counts belong to their own season: this season's
 * can be no later than the career's calendar. Only an offer's lapse is in the future.
 */
function clubLoopMissionsProblem(state: GameState): string | null {
  const loop = state.clubLoop as unknown as Record<string, unknown>;
  const refresh = loop.recruitRefresh;
  if (!record(refresh) || !sameKeys(refresh, ['season', 'used']) || !integer(refresh.season, 1, state.season) || !integer(refresh.used))
    return 'club loop scouts';
  const m = loop.missions;
  if (!record(m) || !sameKeys(m, ['offers', 'lastOffered', 'out', 'log'])) return 'club loop missions';
  const now = state.competitions?.calendar?.elapsedIntervals ?? 0;
  const mission = (id: unknown): boolean => oneOf(id, MISSION_IDS);
  const season = (v: unknown): v is number => integer(v, 1, state.season);
  const count = (v: unknown, inSeason: unknown = state.season): v is number => integer(v) && (inSeason !== state.season || v <= now);
  const lastOffered = m.lastOffered;
  if (!record(lastOffered) || !Object.entries(lastOffered).every(([id, slot]) => mission(id) && record(slot)
    && sameKeys(slot, ['season', 'elapsedIntervals']) && season(slot.season) && count(slot.elapsedIntervals, slot.season)))
    return 'mission last offered';
  const out = m.out;
  if (out !== null) {
    const outKeys = ['missionId', 'playerId', 'playerName', 'season', 'leftAt', 'weeksToGo', 'ask', 'smartsPaid'];
    if (!record(out) || !sameKeys(out, out.recruitTerms === undefined ? outKeys : [...outKeys, 'recruitTerms'])
      || !mission(out.missionId) || !text(out.playerId) || !text(out.playerName) || !oneOf(out.weeksToGo, [1, 2])
      || !(out.ask === null || oneOf(out.ask, POSITION_GROUP_IDS)) || !integer(out.smartsPaid)) return 'mission out';
    if (out.recruitTerms !== undefined && (out.missionId !== 'bushBus' || out.ask === null || !record(out.recruitTerms)
      || !sameKeys(out.recruitTerms, ['target', 'maxAge']) || !integer(out.recruitTerms.target, 1, 100)
      || (out.recruitTerms.maxAge !== null && out.recruitTerms.maxAge !== BUSH_BUS_MAX_AGE))) return 'mission recruit terms';
    if (out.season !== state.season || !count(out.leftAt)) return 'mission out date';
    const lastWeek = state.week + (out.weeksToGo as number) - 1;
    if (lastWeek > MISSION_LAST_AWAY_WEEK) return 'mission back before the finals';
    if (!state.squad.some(p => p.id === out.playerId)) return 'mission player';
    // Compared with the camp and contests only: the mission's own reservation is this record.
    const own = missionReservationId(out.season, out.missionId as MissionId);
    if (clubReservations(state).some(r => r.id !== own && r.playerId === out.playerId
      && (r.away || (r.week <= lastWeek && r.lastWeek >= state.week))))
      return 'mission player booked';
  }
  const offers = m.offers;
  if (!Array.isArray(offers) || !offers.every(o => record(o) && sameKeys(o, ['missionId', 'offeredAt', 'lapsesAfter', 'why'])
    && mission(o.missionId) && oneOf(o.why, MISSION_OFFER_REASONS) && count(o.offeredAt) && integer(o.lapsesAfter, o.offeredAt as number)
    // A Long Lunch's reason names its sponsor (#1002), and only a Long Lunch's does.
    && (o.missionId === 'longLunch') === (lunchOfferSponsor(o.why) !== null)
    // Show and Tell turns up after an outreach day (#1001), and only Show and Tell does.
    && (o.missionId === 'showAndTell') === (o.why === 'afterOutreach')))
    return 'mission offers';
  const offered = offers.map(o => (o as Record<string, unknown>).missionId);
  if (!unique(offered) || (out !== null && offered.includes(out.missionId))) return 'mission offers';
  const reward = (r: unknown): boolean => record(r) && oneOf(r.kind, MISSION_REWARD_KINDS)
    && (r.kind === 'cash' ? sameKeys(r, ['kind', 'amount']) && integer(r.amount)
      // The Long Lunch's steps (#1002): none to two, on one of the four lunch sponsors.
      : r.kind === 'sponsorProgress' ? sameKeys(r, ['kind', 'sponsorId', 'steps']) && oneOf(r.sponsorId, LUNCH_SPONSOR_IDS)
        && integer(r.steps, 0, MISSIONS.longLunch.reward.kind === 'sponsorProgress' ? MISSIONS.longLunch.reward.steps : 0)
        // Show and Tell's supporters (#1001): none up to its 90, fewer only at the top.
        : r.kind === 'supporters' ? sameKeys(r, ['kind', 'amount'])
          && integer(r.amount, 0, MISSIONS.showAndTell.reward.kind === 'supporters' ? MISSIONS.showAndTell.reward.amount : 0)
          // Kev's Specialist Session (#1583): the one item it hands out, named on the receipt.
          : r.kind === 'gear' ? sameKeys(r, ['kind', 'gearId'])
            && r.gearId === (MISSIONS.kevSession.reward.kind === 'gear' ? MISSIONS.kevSession.reward.gearId : null)
            : sameKeys(r, ['kind', 'playerId', 'playerName']) && text(r.playerId) && text(r.playerName));
  if (!Array.isArray(m.log) || !m.log.every(e => record(e)
    && sameKeys(e, ['missionId', 'playerId', 'playerName', 'season', 'leftAt', 'backAt', 'calledHome', 'reward'])
    && mission(e.missionId) && text(e.playerId) && text(e.playerName) && season(e.season)
    && count(e.leftAt, e.season) && count(e.backAt, e.season) && e.backAt >= e.leftAt && typeof e.calledHome === 'boolean'
    && (e.calledHome ? e.reward === null : reward(e.reward)
      && ((e.reward as Record<string, unknown>).kind === 'sponsorProgress') === (e.missionId === 'longLunch')
      && ((e.reward as Record<string, unknown>).kind === 'supporters') === (e.missionId === 'showAndTell')
      && ((e.reward as Record<string, unknown>).kind === 'gear') === (e.missionId === 'kevSession'))))
    return 'mission log';
  return null;
}

/**
 * Stage 4's kit bag (#1006, docs/specs/club-loop-stage-4.md, Version and migration).
 * Calendar counts belong to their own season, as missions' do: this season's can be
 * no later than the career's calendar. A wearer is a signed squad player, never an
 * Academy junior waiting to be signed.
 */
function clubLoopGearProblem(state: GameState): string | null {
  const g = (state.clubLoop as unknown as Record<string, unknown>).gear;
  if (!record(g) || !sameKeys(g, ['owned', 'worn', 'season'])) return 'kit bag';
  const now = state.competitions?.calendar?.elapsedIntervals ?? 0;
  const dated = (v: Record<string, unknown>): boolean => integer(v.season, 1, state.season)
    && integer(v.elapsedIntervals) && (v.season !== state.season || v.elapsedIntervals <= now);
  const owned = g.owned;
  if (!Array.isArray(owned) || !owned.every(o => record(o) && sameKeys(o, ['gearId', 'season', 'elapsedIntervals', 'source'])
    && oneOf(o.gearId, GEAR_IDS) && oneOf(o.source, GEAR_SOURCES))) return 'gear owned';
  const ownedIds = owned.map(o => (o as Record<string, unknown>).gearId);
  if (!unique(ownedIds)) return 'gear owned twice';
  if (!owned.every(o => dated(o as Record<string, unknown>))) return 'gear owned date';
  const worn = g.worn;
  if (!record(worn) || !Object.entries(worn).every(([id, w]) => oneOf(id, GEAR_IDS) && record(w)
    && sameKeys(w, ['playerId', 'season', 'elapsedIntervals']) && text(w.playerId))) return 'gear worn';
  if (!Object.keys(worn).every(id => ownedIds.includes(id))) return 'gear worn not owned';
  const wearers = Object.values(worn).map(w => (w as Record<string, unknown>).playerId);
  if (!wearers.every(id => state.squad.some(p => p.id === id && !p.junior && !p.departed))) return 'gear wearer';
  if (!unique(wearers)) return 'gear wearer twice';
  if (!Object.values(worn).every(w => dated(w as Record<string, unknown>))) return 'gear worn date';
  const paid = g.season;
  if (!record(paid) || !sameKeys(paid, ['season', 'whiteBootsPaid']) || !integer(paid.season, 1, state.season)
    || !integer(paid.whiteBootsPaid, 0, WHITE_BOOTS_PAYS_A_SEASON)) return 'white boots';
  return null;
}

function campWeekProblem(state: GameState): string | null {
  const camp = state.clubLoop.camp;
  if (!record(camp) || !sameKeys(camp, ['season', 'used', 'startedAt'])
    || !integer(camp.season, 1, state.season) || !integer(camp.used, 0, CAMP_WEEK.PER_SEASON)) return 'camp week';
  const at = camp.startedAt;
  if (!camp.used) return at === null ? null : 'camp start';
  const calendar = state.competitions?.calendar;
  if (!calendar || !record(at) || !sameKeys(at, ['season', 'elapsedIntervals']) || at.season !== camp.season
    || !integer(at.elapsedIntervals, 0, calendar.elapsedIntervals)) return 'camp start';
  return null;
}

/**
 * Stage 3b's named sponsors (#1017, docs/specs/club-loop-stage-3b-sponsors.md, Version
 * and migration). More signed sponsors than sign spaces is fine: a board can be removed.
 * Like a mission's, a sit-down's slot belongs to its own season.
 */
function clubLoopSponsorsProblem(state: GameState): string | null {
  const loop = state.clubLoop as unknown as Record<string, unknown>;
  const p = loop.sponsors;
  if (!record(p) || !Object.keys(p).every(k => oneOf(k, ['signed', 'steps', 'lastSitDown', 'quests', 'lunched', ...(['renewed'])]))
    || !['signed', 'steps', 'quests', 'lunched'].every(k => k in p)) return 'sponsors';
  const sponsor = (id: unknown): id is typeof SPONSOR_IDS[number] => oneOf(id, SPONSOR_IDS);
  const signed = p.signed;
  if (!Array.isArray(signed) || !signed.every(sponsor) || !unique(signed)) return 'sponsors signed';
  if (!record(p.renewed) || !Object.entries(p.renewed).every(([id, year]) =>
    sponsor(id) && signed.includes(id) && integer(year, 1, state.season))) return 'sponsor renewals';
  const steps = p.steps;
  if (!record(steps) || !Object.entries(steps).every(([id, n]) => sponsor(id) && integer(n, 1, SPONSORS[id].sitDowns - 1)
    && !signed.includes(id))) return 'sponsor steps';
  const quests = p.quests;
  if (!record(quests) || !sameKeys(quests, SPONSOR_QUEST_IDS)
    || !SPONSOR_QUEST_IDS.every(q => integer(quests[q], 0, sponsorQuestFull(q)))) return 'sponsor quests';
  const lunched = p.lunched;
  if (!Array.isArray(lunched) || !lunched.every(id => oneOf(id, LUNCH_SPONSOR_IDS)) || !unique(lunched)) return 'sponsor lunches';
  // While a Long Lunch is out its sponsor is the last id in `lunched` (#1002): none there, nobody to be at lunch with.
  const out = record(loop.missions) ? loop.missions.out : null;
  if (record(out) && out.missionId === 'longLunch' && !lunched.length) return 'long lunch sponsor';
  if ('lastSitDown' in p) {
    const slot = p.lastSitDown;
    const now = state.competitions?.calendar?.elapsedIntervals ?? 0;
    if (!record(slot) || !sameKeys(slot, ['season', 'elapsedIntervals']) || !integer(slot.season, 1, state.season)
      || !integer(slot.elapsedIntervals) || (slot.season === state.season && slot.elapsedIntervals > now)) return 'sponsor sit-down';
  }
  return null;
}

/**
 * Stage 2's supporters and outreach (#984, docs/specs/club-loop-stage-2.md, Version and
 * migration). Milestones are kept in ladder order, each once. A count that has passed a
 * milestone not yet marked is fine: milestones are marked when a slot settles. A day's
 * last run is a calendar count, which carries on across seasons, so it can be no later
 * than the career's calendar.
 */
function clubLoopSupportersProblem(state: GameState): string | null {
  const loop = state.clubLoop as unknown as Record<string, unknown>;
  const sup = loop.supporters;
  if (!record(sup) || !sameKeys(sup, ['reached', 'seasonStart'])) return 'supporters';
  const reached = sup.reached;
  if (!Array.isArray(reached) || !reached.every(id => oneOf(id, SUPPORTER_MILESTONE_IDS))) return 'supporter milestones';
  const ladder = reached.map(id => SUPPORTER_MILESTONE_IDS.indexOf(id as typeof SUPPORTER_MILESTONE_IDS[number]));
  if (!ladder.every((n, i) => i === 0 || n > ladder[i - 1]!)) return 'supporter milestones order';
  if (!integer(sup.seasonStart, 330, 3300) || sup.seasonStart % 30 !== 0) return 'supporters season start';
  const out = loop.outreach;
  if (!record(out) || !sameKeys(out, ['lastRun'])) return 'outreach';
  const lastRun = out.lastRun;
  const now = state.competitions?.calendar?.elapsedIntervals ?? 0;
  if (!record(lastRun) || !Object.entries(lastRun).every(([id, n]) => oneOf(id, OUTREACH_DAY_IDS) && integer(n, 0, now)))
    return 'outreach last run';
  return null;
}

/** Exactly these keys, each present. */
const sameKeys = (v: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(v).length === keys.length && keys.every(k => k in v);

/** The score between the clubs and the main rival (#90): clubs of this career, whole numbers, a loss. */
function validRivalry(r: unknown, clubs: ReadonlySet<string>, season: number): boolean {
  const rival = (id: unknown): boolean => typeof id === 'string' && id !== 'player' && clubs.has(id);
  if (!record(r) || !record(r.score)) return false;
  if (!Object.entries(r.score).every(([id, n]) => rival(id) && Array.isArray(n) && n.length === 2 && n.every(x => integer(x)))) return false;
  const m = r.main;
  return m === undefined || (record(m) && rival(m.clubId) && integer(m.season, 1, season) && integer(m.ours) && integer(m.theirs)
    && (m.final === undefined || text(m.final)));
}

export function validateInput(v: Record<string, unknown>, runningCamp?: RunningCamp): string | null {
  const fail = (field: string): string => `Invalid save data: ${field}.`;
  // JSON can decode 1e400 as Infinity. Include optional nested numeric fields,
  // not only required scalars, before any migration uses or defaults them.
  const finiteTree = (value: unknown): boolean => typeof value === 'number' ? Number.isFinite(value)
    : Array.isArray(value) ? value.every(finiteTree) : record(value) ? Object.values(value).every(finiteTree) : true;
  if (!finiteTree(v)) return fail('non-finite number');
  if (!validClubLoop(v.clubLoop, v.season)) return fail('club loop');
  if (v.pack !== undefined && !oneOf(v.pack, ['au'])) return fail('pack');
  if (v.clubId !== 'player' || !text(v.clubName) || !finite(v.money) || !integer(v.season, 1) || !integer(v.week, 1) || !range(v.reputation, 1, 100) || !integer(v.rngSeed, 0, 0xffffffff)) return fail('career fields');
  if (v.preseason !== undefined && !oneOf(v.preseason, [0, 1, 2])) return fail('preseason');
  for (const key of ['coachName', 'groundName']) if (v[key] !== undefined && typeof v[key] !== 'string') return fail(key);
  if (v.home !== undefined && !validHome(v.home)) return fail('home');
  const ids = new Set<string>();
  const roster = (list: unknown): boolean => Array.isArray(list) && list.every(p => {
    if (!isPlayer(p) || ids.has(p.id)) return false;
    ids.add(p.id); return true;
  });
  if (!roster(v.squad)) return fail('squad');
  if (!roster(v.freeAgents)) return fail('freeAgents');
  if (!Array.isArray(v.facilities) || !v.facilities.every(isPlacedFacility) || !unique(v.facilities.map(f => f.id))) return fail('facilities');
  const facilities = v.facilities as PlacedFacility[];
  for (let i = 0; i < facilities.length; i++) {
    const a = facilities[i]!; const ad = FACILITY_CATALOG[a.defId];
    for (const b of facilities.slice(i + 1)) {
      const bd = FACILITY_CATALOG[b.defId];
      if ((ad.unique && a.defId === b.defId) || (a.x < b.x + bd.footprint.w && b.x < a.x + ad.footprint.w && a.y < b.y + bd.footprint.h && b.y < a.y + ad.footprint.h)) return fail('overlapping/unique facilities');
    }
  }
  if (v.unlocks !== undefined && (!record(v.unlocks) || !strings(v.unlocks.facilities) || !unique(v.unlocks.facilities) || !v.unlocks.facilities.every(id => Object.prototype.hasOwnProperty.call(FACILITY_CATALOG, id)) || (v.unlocks.screens !== undefined && !strings(v.unlocks.screens)))) return fail('unlocks');
  if (!record(v.league) || !Array.isArray(v.league.clubs) || !Array.isArray(v.league.fixtures) || !Array.isArray(v.league.ladder)) return fail('league');
  const clubs = new Set<string>();
  for (const c of v.league.clubs) {
    if (!record(c) || !text(c.id) || clubs.has(c.id) || !text(c.name) || !range(c.strength, 1, 100) || !Array.isArray(c.colors) || c.colors.length !== 2 || !c.colors.every(x => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x))) return fail('league.clubs');
    if ('reputation' in c && (c.id === 'player' || !range(c.reputation, 1, 100))) return fail('rival reputation');
    if (c.home !== undefined && !validHome(c.home)) return fail('club home');
    clubs.add(c.id);
    // Pre-v8 catalogues had no rival squads. A missing current roster must not
    // be regenerated; an empty league is legitimate before initLeague.
    if ((c.squad !== undefined || ((c.id !== 'player'))) && !roster(c.squad)) return fail('rival squad');
  }
  if (clubs.size && !clubs.has('player')) return fail('player club reference');
  if (v.rivalry !== undefined && !validRivalry(v.rivalry, clubs, v.season as number)) return fail('rivalry');
  if (v.classics !== undefined && !validClassics(v.classics, clubs, v.season as number, v.week as number)) return fail('classics');
  if (v.allStar !== undefined && !validAllStar(v.allStar, v.season as number)) return fail('All-Star weekend');
  if (v.competitions !== undefined) {
    const problem = validateCompetitions(v.competitions, { pack: 'au', season: v.season as number, week: v.week as number, clubIds: [...clubs], clubId: v.clubId as string, ...(runningCamp ? {runningCamp} : {}) });
    if (problem) return fail(problem);
  }
  // The competition/progression boundary above must verify the pending phase
  // before management history may reach its target-year action date. Annual
  // intake and retirement bounds remain tied to the raw source year.
  const state = v as unknown as GameState;
  const problem = validatePlayerPopulation(state, careerActionClock(state));
  if (problem) return fail(problem);
  if ((!record(v.competitions) || v.competitions.calendar === undefined) && !integer(v.week, 1, 27)) return fail('career fields');
  for (const f of v.league.fixtures) {
    if (!record(f) || !integer(f.round, -1, 27) || !text(f.homeId) || !text(f.awayId) || !clubs.has(f.homeId) || !clubs.has(f.awayId) || f.homeId === f.awayId || (f.result !== undefined && (!record(f.result) || !integer(f.result.homeScore) || !integer(f.result.awayScore)))) return fail('fixture');
    if (f.unplayed !== undefined && typeof f.unplayed !== 'boolean') return fail('unplayed fixture');
  }
  const ladderIds: unknown[] = [];
  for (const row of v.league.ladder) {
    if (!record(row) || !text(row.clubId) || !clubs.has(row.clubId) || !['played', 'wins', 'draws', 'losses', 'pointsFor', 'pointsAgainst', 'points'].every(k => integer(row[k]))) return fail('ladder');
    ladderIds.push(row.clubId);
  }
  if (!unique(ladderIds)) return fail('duplicate ladder club');
  if (!record(v.settings) || typeof v.settings.muted !== 'boolean' || typeof v.settings.tutorialDone !== 'boolean' || !range(v.settings.volume, 0, 1) || (!oneOf(v.settings.difficulty, ['easy', 'normal', 'hard']))) return fail('settings');
  for (const key of ['liveRivals', 'weekSummary', 'spendPointsMyself', 'haptics']) if (v.settings[key] !== undefined && typeof v.settings[key] !== 'boolean') return fail(`settings.${key}`);
  if ((v.settings.playbackSpeed !== undefined && !oneOf(v.settings.playbackSpeed, [1, 2, 4, 8])) || (v.settings.watch !== undefined && !oneOf(v.settings.watch, ['full', 'highlights', 'result'])) || (v.settings.textSize !== undefined && !oneOf(v.settings.textSize, ['normal', 'large', 'larger'])) || (v.settings.hintsSeen !== undefined && !strings(v.settings.hintsSeen))) return fail('settings preferences');
  if (!Array.isArray(v.history) || !v.history.every(record)) return fail('history');
  const missions = clubLoopMissionsProblem(v as unknown as GameState);
  if (missions) return fail(missions);
  // The Long Lunch (#1002) needs the sponsors it is for: a format before them never held one.
  const gear = clubLoopGearProblem(v as unknown as GameState);
  if (gear) return fail(gear);
  const sponsors = clubLoopSponsorsProblem(v as unknown as GameState);
  if (sponsors) return fail(sponsors);
  const camp = campWeekProblem(v as unknown as GameState);
  if (camp) return fail(camp);
  const supporters = clubLoopSupportersProblem(v as unknown as GameState);
  if (supporters) return fail(supporters);

  if ((!range(v.boardPatience, 0, BOARD.MAX_PATIENCE) || !Array.isArray(v.objectives) || !v.objectives.every(record))) return fail('board');
  if ((!record(v.eventDeck) || !integer(v.eventDeck.rng, 0, 0xffffffff) || !Array.isArray(v.eventDeck.pending) || !v.eventDeck.pending.every(record) || !Array.isArray(v.eventDeck.modifiers) || !v.eventDeck.modifiers.every(isActiveModifier) || !record(v.eventDeck.cooldowns) || !integer(v.eventDeck.lastDrawn))) return fail('eventDeck');
  if ((!Array.isArray(v.finance) || !v.finance.every(e => isSeasonFinance(e)))) return fail('finance');
  if (record(v.eventDeck) && !strings(v.eventDeck.flags)) return fail('eventDeck.flags');
  if (record(v.eventDeck) && v.eventDeck.drawnSeason !== undefined && (!record(v.eventDeck.drawnSeason) || !Object.values(v.eventDeck.drawnSeason).every(n => integer(n, 1)))) return fail('eventDeck.drawnSeason');
  if (v.lineup !== undefined && !record(v.lineup)) return fail('lineup');
  if ((!record(v.training) || !oneOf(v.training.focus, ['balanced', ...stats]))) return fail('training');
  if ((!record(v.boardLoan) || !range(v.boardLoan.owed, 0))) return fail('boardLoan');
  if ((!Array.isArray(v.staff) || !v.staff.every(s => record(s) && oneOf(s.role, ['assistantCoach', 'analyst', 'welfare']) && text(s.name) && range(s.wage, 0) && integer(s.hiredSeason, 1)) || !unique(v.staff.map(s => s.role)))) return fail('staff');
  if (!validMatchIncome(v.matchIncome, { season: v.season as number, week: v.week as number, league: v.league as unknown as GameState['league'], competitions: v.competitions as GameState['competitions'], clubId: v.clubId as string })) return fail('match income');
  const rewards = competitionRewardsProblem(v.competitionRewards, state);
  if (rewards) return fail(rewards);
  const admission = settledCupProblem(state);
  if (admission) return fail(admission);
  if (v.careerCompletion !== undefined && (!record(v.competitions) || !v.competitions.leagueCareer
    || !record(v.careerCompletion))) return fail('career completion');
  if (record(v.competitions) && v.competitions.leagueCareer !== undefined) {
    const problem = validateLeagueHistory(v as unknown as GameState);
    if (problem) return fail(problem);
    if (!validCareerCompletion(v as unknown as GameState)) return fail('career completion');
    const progress = (v as unknown as GameState).competitions!.leagueCareer!;
    if (progress.phase === 'next-season-choice' && (v as unknown as GameState).matchIncome.some(r => r.season === v.season && !r.receipt)) return fail('league career unsettled income');
  }
  if (!validMiniMissions(v as unknown as GameState)) return fail('mini missions');
  // Replaying a past development award may read a discovery's original ceilings. Validate that proof first.
  const assignmentProblem = assignmentOwnerProblem(v as unknown as GameState);
  if (assignmentProblem) return fail(assignmentProblem);
  if (!isCapAccount(v.capAccount)) return fail('cap');
  const deals = (list: unknown, required: boolean): boolean => Array.isArray(list) && list.every(p => record(p) && (p.deal === undefined ? !required : isDeal(p.deal)));
  if (!deals(v.squad, true) || !deals(v.freeAgents, false)) return fail('deals');
  if (!validProtection(v.capAccount as Record<string, unknown>, v.squad, v.season as number)) return fail('cap protection');
  for (const c of v.league.clubs as Record<string, unknown>[]) {
    if (c.id === 'player' || c.squad === undefined) continue;
    if (!integer(c.cash) || !Number.isSafeInteger(c.cash) || !isCapAccount(c.capAccount) || !deals(c.squad, true)) return fail('rival account');
    if (!validProtection(c.capAccount as Record<string, unknown>, c.squad, v.season as number)) return fail('rival protection');
  }
  return null;
}

export type ValidationResult = { ok: true; state: GameState; repairs: SaveRepair[] } | { ok: false; message: string };
export function validateCurrent(v: Record<string, unknown>, runningCamp?: RunningCamp): ValidationResult {
  const problem = validateInput(v, runningCamp);
  if (problem) return { ok: false, message: problem };
  const bad = (field: string): ValidationResult => ({ ok: false, message: `Invalid save data: ${field}.` });
  const tactics = (t: unknown): boolean => record(t) && isOffence(t.offence) && isDefence(t.defence);
  const repairs: SaveRepair[] = [];
  const repair = (field: string, problem: string, action: string, rationale: string): void => {
    repairs.push({ field, problem, repair: action, rationale, notification: REPAIR_NOTICE });
  };
  if (!record(v.lineup)) return bad('lineup');
  let l = v.lineup;
  for (const field of ['starters', 'bench', 'captain'] as const) {
    if (l[field] !== undefined) continue;
    const value = field === 'starters' ? LINEUP_SLOTS.map(() => null) : field === 'bench' ? [] : null;
    l = { ...l, [field]: value };
    repair(`lineup.${field}`, 'missing selection', field === 'starters' || field === 'bench' ? 'resolveLineup' : 'clear to null', 'Existing selection rules supply the missing selection from the existing squad or use the default leader.');
  }
  if (!record(l) || !Array.isArray(l.starters) || l.starters.length !== LINEUP_SLOTS.length || !l.starters.every(id => id === null || text(id)) || !strings(l.bench) || l.bench.length > BENCH.size || !isRotation(l.rotation as string) || !tactics(l.tactics) || !(l.captain === null || text(l.captain))) return bad('lineup');
  // Optional plans: a broken one goes back to the preset or the best fit, never costs the career.
  for (const [field, ok] of [['minutes', validMinutes(l.minutes)], ['backups', Array.isArray(l.backups) && l.backups.length === LINEUP_SLOTS.length && l.backups.every(id => id === null || text(id))], ['plays', isPlayBook(l.plays)], ['matchUps', validMatchUps(l.matchUps) && text((l.matchUps as { match?: unknown }).match)]] as const) {
    if (l[field] === undefined || ok) continue;
    const { [field]: _, ...rest } = l;
    l = rest;
    repair(`lineup.${field}`, 'unusable plan', 'clear', 'The rotation preset, the best fit on the bench, the starting set plays and every man guarding his own stand in for a plan that cannot be read.');
  }
  const state = v as unknown as GameState;
  let lineup = l as unknown as Lineup;
  const selected = [...lineup.starters.filter(id => id !== null), ...lineup.bench];
  const duplicateSelection = !unique(selected);
  if (duplicateSelection) {
    repair('lineup.selection', 'duplicate player selection', 'resolveLineup', 'A player cannot occupy two selections; existing lineup rules keep the first and select replacements deterministically.');
  }
  if (repairs.some(r => r.repair === 'resolveLineup')) {
    // The resolver also clears departed leader ids. Preserve those legitimate
    // saved choices: this repair owns missing selections and duplicates only.
    const resolved = resolveLineup(lineup, state.squad).lineup;
    const missingStarters = repairs.some(r => r.field === 'lineup.starters');
    lineup = {
      ...resolved,
      // Reconstructing a missing bench must not rewrite saved starter intent.
      starters: missingStarters || duplicateSelection ? resolved.starters : lineup.starters,
      captain: lineup.captain,
    };
  }
  // Compatible additions within format 24. Copy only players missing fields;
  // preserve existing ceilings, raw input, selections and all RNG state.
  let backfilled = false;
  const roster = (players: Player[]): Player[] => players.map(p => {
    if (p.ceilings !== undefined && p.xp !== undefined && p.level !== undefined && p.unspentPoints !== undefined) return p;
    backfilled = true;
    return { ...p, ceilings: p.ceilings ?? createCeilings(p), xp: p.xp ?? 0, level: p.level ?? 1, unspentPoints: p.unspentPoints ?? 0 };
  });
  const squad = roster(state.squad);
  const freeAgents = roster(state.freeAgents);
  const clubs = state.league.clubs.map(c => c.squad ? { ...c, squad: roster(c.squad) } : c);
  const compatible = backfilled ? { ...state, squad, freeAgents, league: { ...state.league, clubs } } : state;
  return { ok: true, state: repairs.length ? { ...compatible, lineup } : compatible, repairs };
}
