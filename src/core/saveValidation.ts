import { CAMP_WEEK } from '../data/economySinks';
import { CHALLENGE_EDITIONS } from '../data/individualChallengeRules';
import { careerActionClock } from './season';
import { validatePlayerPopulation } from '../systems/playerCareer';
import { validSpecialistRecruit } from '../systems/rogueliteSpecialists';
import { validCatalogueId } from '../data/playerCareer';
import { validAppearanceKey } from '../data/playerAppearance';
import { validMiniMissions } from '../systems/miniMissions/validation';
import { matchIncomeTier, validMatchIncome } from '../systems/matchIncome';
import { isRogueliteSponsor, ROGUELITE_SPONSORS } from '../data/rogueliteSponsors';
import { validSponsorCalendar } from '../systems/rogueliteSponsors';
// Save boundary only. Historical defaults belong to MIGRATIONS, never to ticks.
import { validCareerCompletion } from '../systems/careerScore';
import { FINANCE_LINES, SAVE_VERSION, type GameState, type Lineup, type Player, type PlayerStats, type PlacedFacility } from './state';
import { createCeilings } from '../systems/potential';
import { POSITION_GROUPS, POSITIONS, shownStats } from '../data/player';
import { CLUB_CURRENCIES, FACILITY_CATALOG } from '../data/facility';
import { TRAIT_IDS } from '../data/traits';
import type { ActiveModifier, SeasonFinance } from './state';
import type { ImmediateEffect } from '../data/events';
import { isBasePlayId } from '../data/plays';
import { BOARD, GRID_W, GRID_H } from '../config';
import { BENCH, isRotation } from '../match/league/bench';
import { isAttackPreset, isDefencePreset } from '../match/league/presets';
import { LINEUP_SLOTS, resolveLineup } from '../systems/lineup';
import { competitionRewardsProblem } from '../data/competitionRewards';
import { MICK_CARD, MICK_SEED } from '../data/mickDerby';
import { deckCardById, expansionAllowed, openingIdFor, validDeckVersion } from '../data/rogueliteDeck';
import { isPreparation } from '../data/roguelitePreparations';
import { needsNominee, validLeagueBench } from '../data/rogueliteDecrees';
import { ACADEMY_GOAL, OPENING_LIBRARY_PICKS, OPENING_PACK_SIZE, isCountedAcademyFixture } from '../data/roguelite';
import { ACADEMY_CLUB_SAVE_VERSION, BOOT_DEAL_SAVE_VERSION, CAREER_SCORE_SAVE_VERSION, CLUB_LOOP_SAVE_VERSION, ECONOMY_SINKS_SAVE_VERSION, COMPETITION_CAP_REWARD_SAVE_VERSION, GEAR_SAVE_VERSION, LEAGUE_TITLE_PRIZE_SAVE_VERSION, MICK_DERBY_SAVE_VERSION, MINI_MISSIONS_SAVE_VERSION, MISSIONS_SAVE_VERSION, ROGUELITE_DECK_SAVE_VERSION, ROGUELITE_OPENING_SAVE_VERSION, SPONSORS_SAVE_VERSION, SUPPORTERS_SAVE_VERSION } from './saveVersions';
import { SUPPORTER_MILESTONE_IDS } from '../data/supporters';
import { OUTREACH_DAY_IDS } from '../data/outreach';
import { GEAR_IDS, GEAR_SOURCES, WHITE_BOOTS_PAYS_A_SEASON } from '../data/gear';
import { BUSH_BUS_MAX_AGE, lunchOfferSponsor, MISSION_IDS, MISSION_LAST_AWAY_WEEK, MISSION_OFFER_REASONS, MISSION_REWARD_KINDS, MISSIONS, missionReservationId, type MissionId } from '../data/missions';
import { LUNCH_SPONSOR_IDS, SPONSOR_IDS, SPONSOR_QUEST_IDS, sponsorQuestFull, SPONSORS } from '../data/sponsors';
import { clubReservations } from '../systems/playerAvailability';
import type { IndividualChallengeRecord } from '../data/individualChallenges';
import { individualChallengeOwnerProblem } from '../systems/individualChallengeEvidence';
import type { RunningCamp } from '../data/playerAssignments';
import { assignmentOwnerProblem } from '../systems/assignmentEvidence';
import { competitionInstanceId, validateCompetitions } from '../data/competition';
import { CLUB_EXPENSES, contribution } from '../data/clubExpenses';
import { isLeagueMatch, ownLeague, ownsFixture, playedResult } from '../systems/sponsorFixture';
import { FINANCE_TIERS, tierForRank } from '../data/financeRules';
import { canonicalLeagueJson, validateLeagueHistory } from '../data/leagueCareer';
import { holdsSeparateCopies, BLUEPRINT_SAVE_VERSION, BOOSTER_CARD_SAVE_VERSION, CAP_BOOST_SAVE_VERSION, CARD_PASS, CARD_RECOVERY, CARD_SPONSOR, CARD_WEEK, RECOVERY_CARD_SAVE_VERSION, SPONSOR_CARD_SAVE_VERSION, STAFF_CARD_SAVE_VERSION, TRAINING_CARD_SAVE_VERSION, WEEKLY_FATIGUE, coachedPlayCardId } from '../data/cards';

export interface SaveRepair { field: string; problem: string; repair: string; rationale: string; notification: string }
export const REPAIR_NOTICE = 'Career lineup repaired. The original save has been kept in recovery.';
export const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const range = (v: unknown, lo: number, hi = Infinity): v is number => finite(v) && v >= lo && v <= hi;
const integer = (v: unknown, lo = 0, hi = Infinity): v is number => range(v, lo, hi) && Number.isInteger(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const oneOf = (v: unknown, values: readonly unknown[]): boolean => values.includes(v);
const knownTrait = (v: unknown): boolean => typeof v === 'string' && TRAIT_IDS.some(id => id === v);
const stats = ['speed', 'strength', 'stamina', 'handling', 'kicking', 'footyIQ'] as const;
const unique = (xs: readonly unknown[]): boolean => new Set(xs).size === xs.length;
function validHome(v: unknown): boolean {
  return record(v) && typeof v.town === 'string' && ['region', 'country'].every(k => v[k] === undefined || typeof v[k] === 'string') && (v.lat === undefined || range(v.lat, -90, 90)) && (v.lon === undefined || range(v.lon, -180, 180));
}
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);

export function isPlayerStats(v: unknown): v is PlayerStats {
  return record(v) && !('skill' in v) && stats.every(k => range(v[k], 1, 100));
}
function tally(v: unknown): boolean {
  return record(v) && ['games', 'tries', 'tackles', 'lineBreaks'].every(k => integer(v[k])) && (v.sinBins === undefined || integer(v.sinBins));
}
export function isPlayer(v: unknown, version = SAVE_VERSION): v is Player {
  if (!record(v) || !text(v.id) || !text(v.name) || !integer(v.age, 1) || !oneOf(v.position, POSITIONS) || !isPlayerStats(v.stats)
    || (version < MINI_MISSIONS_SAVE_VERSION && 'learnedProp' in v)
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
  if (['junior', 'departed'].some(k => v[k] !== undefined && typeof v[k] !== 'boolean')) return false;
  if (v.joinedSeason !== undefined && !integer(v.joinedSeason, 1)) return false;
  if (v.career !== undefined && !tally(v.career)) return false;
  if (v.seasonStats !== undefined && (!tally(v.seasonStats) || !record(v.seasonStats) || !integer(v.seasonStats.season, 1))) return false;
  if (!Array.isArray(v.traits)) return false;
  if (version <= 5) return v.traits.every(t => typeof t === 'string' || (record(t) && knownTrait(t.id) && integer(t.level, 1, 3)));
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
    && (v.endSeason as number) <= (v.startSeason as number) + 2;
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

export function isSeasonFinance(v: unknown, version = SAVE_VERSION): v is SeasonFinance {
  // Totals consume every present line, including extra keys preserved by the UI.
  if (!record(v) || !integer(v.season, 1) || !Object.values(v).every(finite)) return false;
  return FINANCE_LINES.every(line => line === 'overhead' && version < 17 && v[line] === undefined
    ? true : finite(v[line]));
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
        || canonicalLeagueJson(reward.policies.map(p=>p.policy)) !== canonicalLeagueJson(template.rewards.filter(p=>p.round === final.rounds)))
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

function cardDate(v: unknown): v is Record<string, unknown> {
  return record(v) && integer(v.season, 1) && integer(v.week, 1);
}

export const LEGACY_CARD_OFFER_SIZE = 3;

function cardOffer(v: unknown, max: number, version: number, deck = 0): v is Record<string, unknown> & { cards: { cardId: string }[] } {
  return cardDate(v) && Array.isArray(v.cards) && v.cards.length >= 1 && v.cards.length <= max
    && v.cards.every(c => isOfferedCard(c, version, deck)) && unique(v.cards.map(c => c.cardId));
}

function cardWeekCommon(v: unknown, deck = 0): v is Record<string, unknown> {
  if (!record(v) || !integer(v.rng, 0, 0xffffffff) || !integer(v.owed, 0, CARD_WEEK.MAX_OWED)) return false;
  if (!Array.isArray(v.history) || !v.history.every(h => cardDate(h) && text(h.cardId) && expansionAllowed(deck, h.cardId))) return false;
  if (!strings(v.cardPlayers) || !unique(v.cardPlayers)) return false;
  if (!Array.isArray(v.cardTraits) || !v.cardTraits.every(t => record(t) && text(t.playerId) && knownTrait(t.trait))
    || !unique(v.cardTraits.map(t => `${t.playerId}:${t.trait}`))) return false;
  if (v.preparation !== undefined && (!isPreparation(v.preparation)
    || deckCardById(deck, v.preparation.cardId)?.kind !== 'preparation')) return false;
  if (v.lastLeagueBench !== undefined) {
    const last = v.lastLeagueBench;
    if (!deckCardById(deck, 'freshLegs') || !record(last) || !text(last.fixtureId) || !text(last.competitionId)
      || !integer(last.season, 1) || !strings(last.playerIds) || last.playerIds.length > BENCH.size || !unique(last.playerIds)) return false;
  }
  if (v.lastMatch !== undefined) {
    const m = v.lastMatch;
    if (!cardDate(m) || typeof m.opponentName !== 'string' || !Array.isArray(m.rows)) return false;
    if (!m.rows.every(r => record(r) && text(r.playerId) && text(r.name) && integer(r.tries) && integer(r.tackles) && integer(r.lineBreaks))) return false;
  }
  return true;
}

export function isCardWeekV36(v: unknown): boolean {
  return cardWeekCommon(v) && v.matchBoosters === undefined && v.sponsorDeal === undefined && v.sponsorResult === undefined
    && (v.offer === null || cardOffer(v.offer, LEGACY_CARD_OFFER_SIZE, 36));
}

function isActiveCard(v: unknown, version: number, deck: number): boolean {
  if (!record(v) || !text(v.cardId) || !integer(v.level, 1, 3)) return false;
  switch (v.kind) {
    case 'staff': {
      const def = deckCardById(deck, v.cardId);
      return def?.kind === 'staff' && record(v.member) && text(v.member.name)
        && integer(v.member.wage) && integer(v.member.hiredSeason, 1)
        && (v.member.cardHireId === undefined || text(v.member.cardHireId))
        && (typeof def.role === 'string' ? v.member.role === def.role && v.member.speciality === undefined
          : v.member.role === 'attackCoach' && v.member.speciality === def.role.attackCoach);
    }
    case 'setPlay': return deckCardById(deck, v.cardId)?.kind === 'setPlay' && isBasePlayId(v.playId)
      && (!v.cardId.startsWith('staff-play:') || (version >= STAFF_CARD_SAVE_VERSION && v.level === 1
        && v.cardId === coachedPlayCardId(v.playId)));
    case 'player': case 'dilemma': case 'trait': return deckCardById(deck, v.cardId)?.kind === v.kind && text(v.playerId)
      && (v.fromClubId === undefined || v.kind === 'player' && v.cardId.startsWith('steal-player:') && text(v.fromClubId));
    case 'cash': return deckCardById(deck, v.cardId)?.kind === 'cash';
    case 'buff': return expansionAllowed(0, v.cardId) && cardDate(v) && (v.playerId === undefined || text(v.playerId));
    case 'decree': return cardDate(v) && deckCardById(deck, v.cardId)?.kind === 'decree' && v.level === 1 && v.playerId === undefined;
    default: return false;
  }
}

function validExpenseHistory(rows: Record<string, unknown>[], deck: number): boolean {
  if (deck < 12) return rows.every(row => row.expense === undefined);
  let pending = false;
  const fixtures = new Set<string>();
  for (const row of rows) {
    const r = row.expense;
    const def = row.action === 'play' && CLUB_EXPENSES.find(card => card.id === row.cardId);
    if (!def) {
      if (r !== undefined) return false;
      continue;
    }
    if (!record(r) || !text(r.targetId) || !text(r.label) || !integer(r.limit, 1)
      || !Object.values(FINANCE_TIERS).some(tier => tier.matchBase === r.limit)
      || !integer(r.normal, 1, Number.MAX_SAFE_INTEGER) || !integer(r.otherDiscount, 0, r.normal)
      || !integer(r.saving, 0, r.limit) || !integer(r.due)) return false;
    const net = r.normal - r.otherDiscount;
    const saving = contribution(net, def.percent, r.limit);
    if (def.id === 'oldBoysDay') {
      if (!saving || r.due !== 0 || !integer(r.fixtureSlot, row.week as number) || !oneOf(r.status, ['pending', 'granted', 'missed', 'expired'])
        || r.saving !== (r.status === 'missed' || r.status === 'expired' ? 0 : saving)) return false;
      const key = `${row.season}:${r.targetId}`;
      if (fixtures.has(key) || r.status === 'pending' && pending) return false;
      fixtures.add(key);
      pending ||= r.status === 'pending';
    } else if (r.status !== 'spent' || r.fixtureSlot !== undefined || !saving || r.saving !== saving || !r.due || r.due !== net - saving) return false;
  }
  return true;
}

export function isCardWeek(v: unknown, version: number = SAVE_VERSION, deck = 0): boolean {
  if (!cardWeekCommon(v, deck) || !integer(v.starterLeft, 0, CARD_WEEK.STARTER_PICKS) || !integer(v.owed, 0, CARD_WEEK.MAX_OWED)) return false;
  if (v.sponsorDeal !== undefined) {
    const d = v.sponsorDeal;
    const def = record(d) && text(d.cardId) ? deckCardById(deck, d.cardId) : undefined;
    if (version < SPONSOR_CARD_SAVE_VERSION || !record(d) || def?.kind !== 'sponsor'
      || !integer(d.season, 1) || !integer(d.payout, 1) || !integer(d.matchesLeft, 1) || !integer(d.wins)) return false;
    if (isRogueliteSponsor(def.id)) {
      const w = d.window;
      const { matches } = ROGUELITE_SPONSORS[def.id];
      if (d.matchesLeft > matches || !record(w) || !integer(w.acceptedWeek, 1) || !strings(w.fixtureIds)
        || w.fixtureIds.length !== matches || !unique(w.fixtureIds)) return false;
      if (def.id === 'steadyHands' && d.matchesLeft < matches
        ? !strings(w.halves) || w.halves.length !== 2 || !unique(w.halves) : w.halves !== undefined) return false;
      if (def.id === 'acrossThePark' && d.matchesLeft < matches
        ? !integer(w.bestScorers, 0, 2) : w.bestScorers !== undefined) return false;
    } else if (d.window !== undefined || d.matchesLeft > CARD_SPONSOR[def.id].matches) return false;
    if (def.id === 'winningRun' ? d.wins >= CARD_SPONSOR.winningRun.wins
      || d.wins > CARD_SPONSOR.winningRun.matches - d.matchesLeft
      || d.wins + d.matchesLeft < CARD_SPONSOR.winningRun.wins : d.wins !== 0) return false;
  }
  if (v.sponsorResult !== undefined && (version < SPONSOR_CARD_SAVE_VERSION || !cardDate(v.sponsorResult)
    || !text(v.sponsorResult.cardId) || deckCardById(deck, v.sponsorResult.cardId)?.kind !== 'sponsor'
    || !integer(v.sponsorResult.payout))) return false;
  if (version >= 41 && (!record(v.weeklyFatigue) || !Object.entries(v.weeklyFatigue)
    .every(([id, fatigue]) => text(id) && integer(fatigue, WEEKLY_FATIGUE.MIN, WEEKLY_FATIGUE.MAX)))) return false;
  if (v.matchBoosters !== undefined && (version < BOOSTER_CARD_SAVE_VERSION
    || !Array.isArray(v.matchBoosters) || !v.matchBoosters.every(b => record(b) && text(b.playerId)
      && text(b.cardId) && deckCardById(deck, b.cardId)?.kind === 'booster' && integer(b.level, 1, 3))
    || !unique(v.matchBoosters.map(b => b.playerId)))) return false;
  const starterLeft = v.starterLeft;
  if (!Array.isArray(v.offers) || v.offers.length !== starterLeft + v.owed) return false;
  const grants = v.grants;
  const seenGrant = v.seenGrant;
  if (!integer(grants, v.offers.length) || !integer(seenGrant, 0, grants)) return false;
  const identified = v.offers.some(o => record(o) && o.grant !== undefined);
  let previous = 0;
  let decreeOffer = false;
  for (const [i, o] of v.offers.entries()) {
    if (!record(o) || (o.fromClubId !== undefined && !text(o.fromClubId))) return false;
    const kind = o.kind;
    if ((kind !== 'starter' && kind !== 'match' && kind !== 'decree') || (i < starterLeft) !== (kind === 'starter')) return false;
    const { show, keep } = CARD_WEEK.PICKS[kind];
    if (!cardOffer(o, version >= 40 ? show : LEGACY_CARD_OFFER_SIZE, version, deck)) return false;
    const source = kind === 'starter' ? 0 : deck;
    if (o.cards.some(card => !expansionAllowed(source, card.cardId, kind === 'decree' ? 'decree' : 'match'))) return false;
    if (version >= 40) {
      const kept = o.keptCardIds;
      if (!strings(kept) || !unique(kept) || kept.length >= keep || kept.length + o.cards.length > show
        || kept.some(id => {
          const def = deckCardById(source, id);
          return !def || def.kind === 'decree' || (def.kind === 'recovery' && version < RECOVERY_CARD_SAVE_VERSION)
            || (def.kind === 'blueprint' && version < BLUEPRINT_SAVE_VERSION)
            || (def.kind === 'capBoost' && version < CAP_BOOST_SAVE_VERSION)
            || (def.kind === 'training' && version < TRAINING_CARD_SAVE_VERSION)
            || (def.kind === 'booster' && version < BOOSTER_CARD_SAVE_VERSION)
            || (def.kind === 'sponsor' && version < SPONSOR_CARD_SAVE_VERSION)
            || (id.startsWith('staff-play:') && version < STAFF_CARD_SAVE_VERSION)
            || o.cards.some(card => card.cardId === id);
        })) return false;
    }
    const isDecree = kind === 'decree';
    if (isDecree && (decreeOffer || o.fromClubId !== undefined || o.cards.length !== show)) return false;
    decreeOffer ||= isDecree;
    if ((o.cards as unknown[]).some(c => record(c) && (c.kind === 'decree') !== isDecree)) return false;
    if (identified) {
      if (!integer(o.grant, previous + 1, grants)) return false;
      previous = o.grant;
    }
    const stolen = (o.cards as unknown[]).filter(c => record(c) && c.fromClubId !== undefined);
    if (stolen.length > 1 || stolen.some(c => record(c) && (o.kind !== 'match' || c.fromClubId !== o.fromClubId))) return false;
    const staffSources = (o.cards as unknown[]).flatMap(c => record(c) && c.staffSource !== undefined ? [c.staffSource] : []);
    if (staffSources.length && (kind !== 'match' || !unique(staffSources))) return false;
    if (o.seen !== undefined && (o.seen !== true || !integer(o.grant, 1, seenGrant))) return false;
  }
  if (!Array.isArray(v.hand) || v.hand.length > CARD_WEEK.HAND_CAP || !v.hand.every(h => record(h) && isOfferedCard(h.offered, version, deck)
    && record(h.offered) && h.offered.kind !== 'decree' && h.cardId === h.offered.cardId && integer(h.level, 1, 3)
    && ((!holdsSeparateCopies(h.offered.kind) && h.offered.kind !== 'blueprint' && h.offered.staffSource !== 'attackCoach') || h.level === 1)
    && integer(h.gotSeason, 1) && integer(h.gotWeek, 1))) return false;
  if (v.hand.filter(h => h.offered.kind === 'recovery').length > CARD_RECOVERY.HAND_CAP) return false;
  if (!unique(v.hand.filter(h => h.offered.kind === 'blueprint').map(h => h.cardId))) return false;
  if (!unique(v.hand.filter(h => h.offered.kind === 'booster').map(h => h.cardId))) return false;
  if (!Array.isArray(v.history) || !v.history.every(h => h.action === undefined || (oneOf(h.action, ['take', 'pass', 'expire', 'discard', 'play', 'reroll'])
    && (h.action !== 'pass' || h.cardId === CARD_PASS) && (h.action !== 'expire' || oneOf(h.cardId, ['expired', 'decree-pick']))))) return false;
  if (!validExpenseHistory(v.history, deck)) return false;
  if (!Array.isArray(v.cardTraits) || !v.cardTraits.every(t => t.level === undefined || integer(t.level, 1, 3))) return false;
  if (!Array.isArray(v.active) || !v.active.every(card => isActiveCard(card, version, deck))) return false;
  if (!cardDate(v.rerolls) || !integer(v.rerolls.count)) return false;
  if (v.lastSettled !== undefined && !cardDate(v.lastSettled)) return false;
  if (!record(v.strikes) || !integer(v.strikes.season, 1) || !integer(v.strikes.lossRun, 0, CARD_WEEK.STRIKE_LOSS_RUN - 1)
    || !Array.isArray(v.strikes.log) || v.strikes.count !== v.strikes.log.length
    || !v.strikes.log.every(l => record(l) && integer(l.week, 1) && oneOf(l.reason, ['margin', 'run'])
      && (l.margin === undefined || l.reason === 'margin' && integer(l.margin, CARD_WEEK.STRIKE_MARGIN))
      && (l.absorbed === undefined || l.absorbed === true))
    || !unique(v.strikes.log.map(l => l.week))) return false;
  const activeDecrees = v.active.filter(c => c.kind === 'decree');
  const decree = activeDecrees[0];
  if (v.decree === null) return !decree;
  return !decreeOffer && activeDecrees.length === 1 && record(v.decree) && cardDate(decree)
    && v.decree.season === decree.season && v.decree.id === decree.cardId
    && (needsNominee(decree.cardId) ? text(v.decree.playerId) : v.decree.playerId === undefined);
}

function isOfferedCard(c: unknown, version: number, deck: number): boolean {
  if (!record(c) || !text(c.cardId)) return false;
  const def = deckCardById(deck, c.cardId);
  if (!def || c.kind !== def.kind || (c.cardId === MICK_CARD && version < MICK_DERBY_SAVE_VERSION)) return false;
  const steal = c.cardId.startsWith('steal-');
  if (steal ? !text(c.fromClubId) : c.fromClubId !== undefined) return false;
  const taught = c.cardId.startsWith('staff-play:');
  if (c.staffSource !== undefined) {
    if (version < STAFF_CARD_SAVE_VERSION || steal || !expansionAllowed(0, c.cardId)
      || !(c.staffSource === 'welfare' && c.kind === 'recovery' || c.staffSource === 'attackCoach' && taught
        || c.staffSource === 'assistantCoach' && c.kind === 'training'
        || c.staffSource === 'analyst' && c.kind === 'booster')) return false;
  } else if (taught) return false;
  switch (def.kind) {
    case 'player': case 'dilemma':
      return isPlayer(c.player) && !('learnedProp' in c.player) && integer(c.salary, 1) && validSpecialistRecruit(c.cardId, c.player, c.salary as number)
        && (!steal || c.cardId === `steal-player:${c.player.position}:${c.player.id}`)
        && (c.replacesId === undefined ? c.replacesName === undefined : text(c.replacesId) && text(c.replacesName));
    case 'staff': return text(c.name);
    case 'setPlay': return isBasePlayId(c.playId) && (!steal || c.cardId === `steal-play:${c.playId}`)
      && (!taught || c.cardId === coachedPlayCardId(c.playId));
    case 'trait': case 'cash': case 'decree': case 'preparation': return true;
    case 'recovery': return version >= RECOVERY_CARD_SAVE_VERSION;
    case 'blueprint': return version >= BLUEPRINT_SAVE_VERSION;
    case 'capBoost': return version >= CAP_BOOST_SAVE_VERSION;
    case 'partnerDrill': return deck >= 10;
    case 'clubExpense': return deck >= 12;
    case 'training': return version >= TRAINING_CARD_SAVE_VERSION;
    case 'booster': return version >= BOOSTER_CARD_SAVE_VERSION;
    case 'sponsor': return version >= SPONSOR_CARD_SAVE_VERSION;
  }
}

export function hasV33Fields(v: Record<string, unknown>): boolean {
  if ('competitionRewards' in v) return true;
  if (record(v.league) && Array.isArray(v.league.clubs) && v.league.clubs.some(c => record(c) && 'reputation' in c)) return true;
  const c = v.competitions;
  return record(c) && ('openCupEntry' in c || Array.isArray(c.instances) && c.instances.some(i =>
    record(i) && record(i.definition) && Array.isArray(i.definition.rewards) && i.definition.rewards.some(p =>
      record(p) && ['execution','basis','squad'].some(key => key in p))));
}

export function hasCompetitionCapRewardFields(v: Record<string, unknown>): boolean {
  const capPolicy = (policy: unknown): boolean => record(policy) && policy.kind === 'capAllowance' && 'execution' in policy;
  const hasPolicies = (snapshot: unknown): boolean => record(snapshot) && record(snapshot.definition)
    && Array.isArray(snapshot.definition.rewards) && snapshot.definition.rewards.some(capPolicy);
  if (Array.isArray(v.competitionRewards) && v.competitionRewards.some(reward => record(reward) && (
    (Array.isArray(reward.policies) && reward.policies.some(item => record(item) && capPolicy(item.policy)))
    || (Array.isArray(reward.receipts) && reward.receipts.some(receipt => record(receipt) && receipt.kind === 'capAllowance'))
  ))) return true;
  const c = v.competitions;
  if (!record(c)) return false;
  const entry = c.openCupEntry;
  return (Array.isArray(c.instances) && c.instances.some(hasPolicies)) || (record(entry) && (
    hasPolicies(entry.current) || (Array.isArray(entry.retained) && entry.retained.some(hasPolicies))
  ));
}

export function hasLeagueTitlePrizeFields(v: Record<string, unknown>): boolean {
  return (record(v.competitions) && record(v.competitions.leagueCareer) && 'titlePrizeStartSeason' in v.competitions.leagueCareer)
    || (Array.isArray(v.history) && v.history.some(row =>
      record(row) && record(row.league) && 'titlePrize' in row.league));
}

/** A club loop holding Stage 3a's missions or the scouts' count (#992). */
export function hasMissionFields(v: Record<string, unknown>): boolean {
  return record(v.clubLoop) && ('missions' in v.clubLoop || 'recruitRefresh' in v.clubLoop);
}

/** A club loop holding Stage 4's kit bag (#1006). */
export function hasGearFields(v: Record<string, unknown>): boolean {
  return record(v.clubLoop) && 'gear' in v.clubLoop;
}

/** A club loop holding Stage 2's supporter milestones or outreach markers (#984). */
export function hasSupporterFields(v: Record<string, unknown>): boolean {
  return record(v.clubLoop) && ('supporters' in v.clubLoop || 'outreach' in v.clubLoop);
}

/** A club loop holding Stage 3b's named sponsors (#1017). */
export function hasSponsorFields(v: Record<string, unknown>): boolean {
  return record(v.clubLoop) && 'sponsors' in v.clubLoop;
}

/** Fields introduced together in v65, including empty or malformed values. */
export function hasEconomySinkFields(v: Record<string, unknown>): boolean {
  return record(v.clubLoop) && ('camp' in v.clubLoop
    || record(v.clubLoop.sponsors) && 'renewed' in v.clubLoop.sponsors);
}

export function hasBootDealFields(v: Record<string, unknown>): boolean {
  return Array.isArray(v.matchIncome) && v.matchIncome.some(r => record(r) && record(r.receipt) && 'bootDeal' in r.receipt);
}

/** Exactly these keys, each present. */
const sameKeys = (v: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(v).length === keys.length && keys.every(k => k in v);

/** Whole-number balances and a paid-slot marker no later than the career's season
 *  (#963). From v56 the missions and the scouts' count are there too (#992), from
 *  v57 the kit bag (#1006), from v58 the sponsors (#1017) and from v59 the supporters
 *  and outreach (#984); the rest of their checks need the squad and calendar
 *  (`clubLoopMissionsProblem`, `clubLoopGearProblem`, `clubLoopSponsorsProblem`,
 *  `clubLoopSupportersProblem`). */
function validClubLoop(v: unknown, season: unknown, version: number): boolean {
  const keys = ['lastPaidSlot', ...CLUB_CURRENCIES, ...(version >= MISSIONS_SAVE_VERSION ? ['missions', 'recruitRefresh'] : []),
    ...(version >= GEAR_SAVE_VERSION ? ['gear'] : []), ...(version >= SPONSORS_SAVE_VERSION ? ['sponsors'] : []),
    ...(version >= SUPPORTERS_SAVE_VERSION ? ['supporters', 'outreach'] : []),
    ...(version >= ECONOMY_SINKS_SAVE_VERSION ? ['camp'] : [])];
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
function clubLoopSponsorsProblem(state: GameState, version: number): string | null {
  const loop = state.clubLoop as unknown as Record<string, unknown>;
  const p = loop.sponsors;
  if (!record(p) || !Object.keys(p).every(k => oneOf(k, ['signed', 'steps', 'lastSitDown', 'quests', 'lunched', ...(version >= ECONOMY_SINKS_SAVE_VERSION ? ['renewed'] : [])]))
    || !['signed', 'steps', 'quests', 'lunched'].every(k => k in p)) return 'sponsors';
  const sponsor = (id: unknown): id is typeof SPONSOR_IDS[number] => oneOf(id, SPONSOR_IDS);
  const signed = p.signed;
  if (!Array.isArray(signed) || !signed.every(sponsor) || !unique(signed)) return 'sponsors signed';
  if (version >= ECONOMY_SINKS_SAVE_VERSION) {
    if (!record(p.renewed) || !Object.entries(p.renewed).every(([id, year]) =>
      sponsor(id) && signed.includes(id) && integer(year, 1, state.season))) return 'sponsor renewals';
  }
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

/** Validate structures a migration reads before it can spread/map/dereference
 * them. Required fields are version-aware; optional fields are checked if present.
 * Does not select a pack or pull the lazy UK chunk into the synchronous boundary.
 * These persisted season limits are AU 24+3 and UK 22+3 (content/au.ts, uk.ts).
 */
function validAcademyCareer(state: GameState): boolean {
  const career = state.roguelite!;
  if (career.startingClub === 'academy') return career.academyStarts === undefined && career.academyStartsFromSeason === undefined;
  if (career.startingClub !== 'local' || !integer(career.academyStartsFromSeason, 1)
    || career.academyStartsFromSeason > state.season + 1 || !Array.isArray(career.academyStarts)) return false;
  const { academyStarts } = career;
  const competitions = state.competitions!;
  const instance = competitions.instances.find(item => item.season === state.season && item.entrantIds.includes(state.clubId)
    && item.id === competitions.world?.divisions.find(d => d.id === competitions.world!.profile.startingDivisionId)?.instanceId);
  if (!instance || state.season < career.academyStartsFromSeason) return academyStarts.length === 0;
  const actual = new Set(instance.fixtures.filter(fixture => isCountedAcademyFixture(instance, fixture, state.clubId)).map(fixture => fixture.id));
  if (academyStarts.length > actual.size) return false;
  for (const entry of academyStarts) {
    if (!record(entry) || !text(entry.fixtureId) || !actual.delete(entry.fixtureId)
      || !Array.isArray(entry.juniors) || entry.juniors.length > instance.definition.lineup.onField
      || !entry.juniors.every(player => record(player) && text(player.id) && text(player.name) && integer(player.age, 1, ACADEMY_GOAL.age))
      || !unique(entry.juniors.map(player => player.id))) return false;
  }
  return true;
}

export const WEEKLY_IMPORT_NOTICE = 'This is a weekly challenge. Open it in an empty slot on the challenge build.';

// A weekly trial uses the original Local deck but has separate progression.
// Builds without its rules must never install it as a personal career.
function hasWeeklyChallenge(career: unknown): boolean {
  return record(career) && career.weeklyChallenge !== undefined;
}

function validRoguelite(v: unknown, state: Record<string, unknown>, version: number): boolean {
  if (version < ROGUELITE_OPENING_SAVE_VERSION || !record(v) || !record(v.opening)
    || !record(state.cardWeek) || state.cardWeek.starterLeft !== 0 || !record(state.competitions)
    || !record(state.competitions.leagueCareer)) return false;
  if (v.mick !== undefined) {
    const branch = v.mick;
    if (version < MICK_DERBY_SAVE_VERSION || !record(branch) || !oneOf(branch.preset,['thin','ready']) || !text(branch.participantId)
      || !oneOf(branch.decision,['pending','send','keep','expired'])
      || (branch.decision === 'expired' ? !text(branch.expiredReason) : branch.expiredReason !== undefined) || state.pack === 'uk'
      || state.competitions.leagueCareer.scheduleSeed !== MICK_SEED) return false;
    if (branch.decision === 'expired' && state.season === 1
      && (typeof state.week !== 'number' || state.week <= CHALLENGE_EDITIONS.showground.bookingEndWeek)) return false;
    const records = state.competitions.individualChallenges;
    const booked = Array.isArray(records) && records.some(r => record(r) && r.editionId === 'showground' && r.season === 1);
    if ((branch.decision === 'send') !== booked) return false;
  }
  // No global save-format bump. Membership of the additive catalogue is a
  // per-career pin, never inferred from a card, the profile or an old save.
  if (v.deckVersion !== undefined && (version < ROGUELITE_DECK_SAVE_VERSION || !validDeckVersion(v.deckVersion)
    || v.mick !== undefined || (state.pack ?? 'au') !== 'au' || !oneOf(v.startingClub, ['local', 'academy']))) return false;
  const deck = v.deckVersion ?? 0;
  const opening = v.opening;
  const faces = (value: unknown, library = false): value is { cardId: string; kind: string }[] => Array.isArray(value)
    && value.every(card => record(card) && text(card.cardId) && (openingIdFor(deck, card.cardId, library) || (library && card.cardId === MICK_CARD))
      && card.staffSource === undefined && isOfferedCard(card, version, deck));
  if (!faces(opening.pack) || opening.pack.length !== OPENING_PACK_SIZE
    || !opening.pack.some(card => card.kind === 'player')
    || !opening.pack.some(card => card.kind === 'staff' || card.kind === 'blueprint')
    || !faces(opening.library, true) || !unique([...opening.pack, ...opening.library].map(card => card.cardId))) return false;
  const choices = new Set(opening.library.map(card => card.cardId));
  if (!strings(opening.picks) || opening.picks.length > OPENING_LIBRARY_PICKS
    || !unique(opening.picks) || !opening.picks.every(id => choices.has(id))) return false;
  const received = new Set([...opening.pack.map(card => card.cardId), ...opening.picks]);
  if (!strings(opening.remaining) || !unique(opening.remaining) || !opening.remaining.every(id => received.has(id))) return false;
  if (v.libraryEarned !== undefined && (v.libraryEarned !== true || !Array.isArray(state.history)
    || !state.history.some(entry => record(entry) && record(entry.league)))) return false;
  return opening.confirmed === true || (opening.confirmed === false && opening.remaining.length === 0
    && state.competitions.leagueCareer.phase === 'initial-choice');
}

function validRogueliteSponsorTerms(state: GameState): boolean {
  const deal = state.cardWeek?.sponsorDeal;
  if (!deal || !isRogueliteSponsor(deal.cardId)) return true;
  return state.competitions?.leagueCareer?.phase === 'active' && deal.season === state.season
    && validSponsorCalendar(state, deal, deal.cardId)
    && deal.payout === Math.round(FINANCE_TIERS[matchIncomeTier(state)].matchBase * ROGUELITE_SPONSORS[deal.cardId].payoutMultiple);
}

function validWagePromise(state: GameState, deck: number): boolean {
  const pending = deck >= 12 && state.cardWeek?.history.find(row => row.expense?.status === 'pending');
  if (!pending) return true;
  const league = ownLeague(state);
  const target = league?.fixtures.find(f => f.id === pending.expense!.targetId);
  if (state.competitions?.leagueCareer?.phase !== 'active' || pending.season !== state.season
    || pending.week > state.week || !league || !target || target.slot == null || target.status === 'pending'
    || target.slot !== pending.expense!.fixtureSlot || !ownsFixture(state, target) || !isLeagueMatch(league, target)) return false;
  return !league.fixtures.some(f => f.slot != null && ownsFixture(state, f) && isLeagueMatch(league, f)
    && ((f.slot > pending.week && f.slot < target.slot! && f.status === 'scheduled')
      || ((f.slot > pending.week || f.id === target.id) && f.status === 'completed' && f.result && playedResult(f.result))));
}

/** Validate deck membership before writing a run as well as on import.
 * Untouched ordinary saves stay on their original write path. */
export function validDeckForWrite(state: GameState): boolean {
  const cw = state.cardWeek;
  const career = state.roguelite;
  if (hasWeeklyChallenge(career)) return false;
  if (cw?.preparation !== undefined && (career?.deckVersion === undefined || cw.preparation.season !== state.season)) return false;
  if (career?.deckVersion !== undefined) {
    return validRoguelite(career, state as unknown as Record<string, unknown>, state.version)
      && isCardWeek(cw, state.version, career.deckVersion)
      && validLeagueBench(state) && validRogueliteSponsorTerms(state) && validWagePromise(state, career.deckVersion);
  }
  const base = (c: { cardId: string }): boolean => expansionAllowed(0, c.cardId);
  if (career && (!career.opening.pack.every(base) || !career.opening.library.every(base))) return false;
  if (!cw) return true;
  return cw.lastLeagueBench === undefined
    && cw.offers.every(o => o.cards.every(base) && o.keptCardIds.every(id => expansionAllowed(0, id)))
    && cw.hand.every(h => base(h) && base(h.offered)) && cw.active.every(base) && cw.history.every(row => !row.expense && base(row))
    && (!cw.sponsorDeal || base(cw.sponsorDeal)) && (!cw.sponsorResult || base(cw.sponsorResult))
    && (!cw.decree || expansionAllowed(0, cw.decree.id));
}

export function validateInput(v: Record<string, unknown>, version: number, runningCamp?: RunningCamp, runningChallenge?: IndividualChallengeRecord): string | null {
  const fail = (field: string): string => `Invalid save data: ${field}.`;
  // JSON can decode 1e400 as Infinity. Include optional nested numeric fields,
  // not only required scalars, before any migration uses or defaults them.
  const finiteTree = (value: unknown): boolean => typeof value === 'number' ? Number.isFinite(value)
    : Array.isArray(value) ? value.every(finiteTree) : record(value) ? Object.values(value).every(finiteTree) : true;
  if (!finiteTree(v)) return fail('non-finite number');
  if (version < COMPETITION_CAP_REWARD_SAVE_VERSION && hasCompetitionCapRewardFields(v)) return fail('competition cap rewards');
  if (version < LEAGUE_TITLE_PRIZE_SAVE_VERSION && hasLeagueTitlePrizeFields(v)) return fail('league title prize format');
  if (hasWeeklyChallenge(v.roguelite)) return WEEKLY_IMPORT_NOTICE;
  if (v.roguelite !== undefined && !validRoguelite(v.roguelite, v, version)) return fail('roguelite opening');
  if (version < CLUB_LOOP_SAVE_VERSION ? 'clubLoop' in v : !validClubLoop(v.clubLoop, v.season, version)) return fail('club loop');
  if (v.pack !== undefined && !oneOf(v.pack, ['au', 'uk'])) return fail('pack');
  if (v.clubId !== 'player' || !text(v.clubName) || !finite(v.money) || !integer(v.season, 1) || !integer(v.week, 1) || !range(v.reputation, 1, 100) || !integer(v.rngSeed, 0, 0xffffffff)) return fail('career fields');
  if (v.preseason !== undefined && !oneOf(v.preseason, [0, 1, 2])) return fail('preseason');
  for (const key of ['coachName', 'groundName']) if (v[key] !== undefined && typeof v[key] !== 'string') return fail(key);
  const story = v.prologue;
  if (story !== undefined && (!record(story) || typeof story.runId !== 'string' || !/^[a-f0-9]{32}$/.test(story.runId)
    || story.formerClubId !== 'rival-reapers' || !oneOf(story.ending, ['sacked', 'champion'])
    || [story.firstFacility, story.firstSigning, story.reunion].some(id =>
      id !== undefined && (typeof id !== 'string' || !id.trim() || id.length > 512)))) return fail('prologue');
  if (v.weather !== undefined && !oneOf(v.weather, ['clear', 'rain', 'wind'])) return fail('weather');
  if (v.home !== undefined && !validHome(v.home)) return fail('home');
  const ids = new Set<string>();
  const roster = (list: unknown): boolean => Array.isArray(list) && list.every(p => {
    if (!isPlayer(p, version) || ids.has(p.id)) return false;
    if (version < 30 && 'clubHistory' in p) return false;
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
    if ((c.squad !== undefined || (version >= 8 && c.id !== 'player')) && !roster(c.squad)) return fail('rival squad');
  }
  if ('individualChallenges' in v || (version < 35 && record(v.competitions) && 'individualChallenges' in v.competitions)) return fail('individual challenge version');
  if (version < 30 && 'playerPopulation' in v) return fail('player population version');
  const deck = record(v.roguelite) && validDeckVersion(v.roguelite.deckVersion) ? v.roguelite.deckVersion : 0;
  if (v.cardWeek !== undefined && (version < 36 || !(version === 36 ? isCardWeekV36(v.cardWeek) : isCardWeek(v.cardWeek, version, deck)) || !record(v.competitions) || v.competitions.leagueCareer === undefined)) return fail('card week');
  if (clubs.size && !clubs.has('player')) return fail('player club reference');
  if (v.competitions !== undefined) {
    if (version < 25) return fail('competition metadata version');
    if (record(v.competitions) && 'assignments' in v.competitions && version < 34) return fail('assignment version');
    if (record(v.competitions) && v.competitions.calendar !== undefined && version < 26) return fail('competition calendar version');
    if (record(v.competitions) && v.competitions.leagueCareer !== undefined && version < 31) return fail('league career version');
    if (record(v.competitions) && v.competitions.world !== undefined && version < 27) return fail('division world version');
    const problem = validateCompetitions(v.competitions, { pack: v.pack === 'uk' ? 'uk' : 'au', season: v.season as number, week: v.week as number, clubIds: [...clubs], runningChallenge, clubId: v.clubId as string, ...(runningCamp ? {runningCamp} : {}) });
    if (problem) return fail(problem);
  }
  if (version >= 30) {
    // The competition/progression boundary above must verify the pending phase
    // before management history may reach its target-year action date. Annual
    // intake and retirement bounds remain tied to the raw source year.
    const state = v as unknown as GameState;
    const problem = validatePlayerPopulation(state, careerActionClock(state));
    if (problem) return fail(problem);
    if (version < MINI_MISSIONS_SAVE_VERSION && state.playerPopulation.retired.some(p => 'learnedProp' in p)) return fail('retired role');
  }
  if ((!record(v.competitions) || v.competitions.calendar === undefined) && !integer(v.week, 1, v.pack === 'uk' ? 25 : 27)) return fail('career fields');
  for (const f of v.league.fixtures) {
    if (!record(f) || !integer(f.round, -1, v.pack === 'uk' ? 25 : 27) || !text(f.homeId) || !text(f.awayId) || !clubs.has(f.homeId) || !clubs.has(f.awayId) || f.homeId === f.awayId || (f.result !== undefined && (!record(f.result) || !integer(f.result.homeScore) || !integer(f.result.awayScore)))) return fail('fixture');
    if (f.unplayed !== undefined && typeof f.unplayed !== 'boolean') return fail('unplayed fixture');
  }
  const ladderIds: unknown[] = [];
  for (const row of v.league.ladder) {
    if (!record(row) || !text(row.clubId) || !clubs.has(row.clubId) || !['played', 'wins', 'draws', 'losses', 'pointsFor', 'pointsAgainst', 'points'].every(k => integer(row[k]))) return fail('ladder');
    ladderIds.push(row.clubId);
  }
  if (!unique(ladderIds)) return fail('duplicate ladder club');
  if (!record(v.settings) || typeof v.settings.muted !== 'boolean' || typeof v.settings.tutorialDone !== 'boolean' || !range(v.settings.volume, 0, 1) || (version >= 3 && !oneOf(v.settings.difficulty, ['easy', 'normal', 'hard']))) return fail('settings');
  for (const key of ['coachCalls', 'liveRivals', 'keyMoments', 'weekSummary', 'teamLetters', 'spendPointsMyself', 'haptics']) if (v.settings[key] !== undefined && typeof v.settings[key] !== 'boolean') return fail(`settings.${key}`);
  if ((v.settings.playbackSpeed !== undefined && !oneOf(v.settings.playbackSpeed, [1, 2, 4, 8])) || (v.settings.textSize !== undefined && !oneOf(v.settings.textSize, ['normal', 'large', 'larger'])) || (v.settings.hintsSeen !== undefined && !strings(v.settings.hintsSeen))) return fail('settings preferences');
  if (!Array.isArray(v.history) || !v.history.every(record)) return fail('history');
  if (version >= MISSIONS_SAVE_VERSION) {
    const missions = clubLoopMissionsProblem(v as unknown as GameState);
    if (missions) return fail(missions);
    // The Long Lunch (#1002) needs the sponsors it is for: a format before them never held one.
    const m = (v as unknown as GameState).clubLoop.missions;
    if (version < SPONSORS_SAVE_VERSION && ('longLunch' in m.lastOffered
      || [...m.offers, ...m.log, ...(m.out ? [m.out] : [])].some(e => e.missionId === 'longLunch')))
      return fail('long lunch before sponsors');
    // Show and Tell (#1001) follows an outreach day: a format before outreach never held one.
    if (version < SUPPORTERS_SAVE_VERSION && ('showAndTell' in m.lastOffered
      || [...m.offers, ...m.log, ...(m.out ? [m.out] : [])].some(e => e.missionId === 'showAndTell')))
      return fail('show and tell before outreach');
  }
  if (version >= GEAR_SAVE_VERSION) {
    const gear = clubLoopGearProblem(v as unknown as GameState);
    if (gear) return fail(gear);
  }
  if (version >= SPONSORS_SAVE_VERSION) {
    const sponsors = clubLoopSponsorsProblem(v as unknown as GameState, version);
    if (sponsors) return fail(sponsors);
  }
  if (version >= ECONOMY_SINKS_SAVE_VERSION) {
    const camp = campWeekProblem(v as unknown as GameState);
    if (camp) return fail(camp);
  }
  if (version >= SUPPORTERS_SAVE_VERSION) {
    const supporters = clubLoopSupportersProblem(v as unknown as GameState);
    if (supporters) return fail(supporters);
  }

  if (version >= 5 && (!range(v.boardPatience, 0, BOARD.MAX_PATIENCE) || !Array.isArray(v.objectives) || !v.objectives.every(record))) return fail('board');
  if (version >= 7 && (!record(v.eventDeck) || !integer(v.eventDeck.rng, 0, 0xffffffff) || !Array.isArray(v.eventDeck.pending) || !v.eventDeck.pending.every(record) || !Array.isArray(v.eventDeck.modifiers) || !v.eventDeck.modifiers.every(isActiveModifier) || !record(v.eventDeck.cooldowns) || !integer(v.eventDeck.lastDrawn))) return fail('eventDeck');
  if (version >= 10 && (!Array.isArray(v.finance) || !v.finance.every(e => isSeasonFinance(e, version)))) return fail('finance');
  if (version >= 21 && record(v.eventDeck) && !strings(v.eventDeck.flags)) return fail('eventDeck.flags');
  if (record(v.eventDeck) && v.eventDeck.drawnSeason !== undefined && (!record(v.eventDeck.drawnSeason) || !Object.values(v.eventDeck.drawnSeason).every(n => integer(n, 1)))) return fail('eventDeck.drawnSeason');
  if (v.lineup !== undefined && !record(v.lineup)) return fail('lineup');
  if (version >= 16 && (!record(v.training) || !oneOf(v.training.focus, ['balanced', ...stats]))) return fail('training');
  if (version >= 18 && (!record(v.boardLoan) || !range(v.boardLoan.owed, 0))) return fail('boardLoan');
  if (version >= 19 && (!Array.isArray(v.staff) || !v.staff.every(s => record(s) && oneOf(s.role, ['assistantCoach', 'analyst', 'welfare', 'attackCoach']) && text(s.name) && range(s.wage, 0) && integer(s.hiredSeason, 1) && (s.cardHireId === undefined || text(s.cardHireId)) && (s.speciality === undefined || oneOf(s.speciality, ['direct', 'width', 'kicking', 'razzle'])) && (s.cardSupplyMatches === undefined
      || (version >= STAFF_CARD_SAVE_VERSION && record(v.cardWeek)
        && (oneOf(s.role, ['welfare', 'attackCoach']) || (version >= TRAINING_CARD_SAVE_VERSION && s.role === 'assistantCoach')
          || (version >= BOOSTER_CARD_SAVE_VERSION && s.role === 'analyst'))
        && integer(s.cardSupplyMatches, 0, CARD_WEEK.STAFF_SUPPLY_MATCHES)))) || !unique(v.staff.map(s => s.role)))) return fail('staff');
  if (version < BOOT_DEAL_SAVE_VERSION && hasBootDealFields(v)) return fail('boot deal');
  if (version >= 29 && !validMatchIncome(v.matchIncome, { season: v.season as number, week: v.week as number, league: v.league as unknown as GameState['league'], competitions: v.competitions as GameState['competitions'], clubId: v.clubId as string, cardWeek: v.cardWeek })) return fail('match income');
  if (version >= 33) {
    const state = v as unknown as GameState;
    const problem = competitionRewardsProblem(v.competitionRewards, state);
    if (problem) return fail(problem);
    const admission = settledCupProblem(state);
    if (admission) return fail(admission);
  }
  if (v.careerCompletion !== undefined && (version < CAREER_SCORE_SAVE_VERSION || !record(v.competitions) || !v.competitions.leagueCareer
    || !record(v.careerCompletion))) return fail('career completion');
  if (record(v.competitions) && v.competitions.leagueCareer !== undefined) {
    if (v.roguelite !== undefined && version >= ACADEMY_CLUB_SAVE_VERSION && !validAcademyCareer(v as unknown as GameState)) return fail('academy starts');
    const problem = validateLeagueHistory(v as unknown as GameState, version);
    if (problem) return fail(problem);
    if (!validCareerCompletion(v as unknown as GameState)) return fail('career completion');
    const progress = (v as unknown as GameState).competitions!.leagueCareer!;
    const cards = (v as unknown as GameState).cardWeek;
    if (cards?.preparation && cards.preparation.season !== v.season) return fail('preparation season');
    if (cards?.lastLeagueBench && !validLeagueBench(v as unknown as GameState)) return fail('last League interchange');
    if (cards?.sponsorDeal && (progress.phase !== 'active' || cards.sponsorDeal.season !== v.season)) return fail('sponsor deal season');
    if (!validRogueliteSponsorTerms(v as unknown as GameState)) return fail('sponsor deal terms');
    if (!validWagePromise(v as unknown as GameState, deck)) return fail('Old Boys’ Day fixture');
    const sponsorResult = cards?.sponsorResult;
    if (sponsorResult && (sponsorResult.season > (v.season as number)
      || sponsorResult.season === v.season && sponsorResult.week > (v.week as number))) return fail('sponsor result date');
    if (progress.phase === 'next-season-choice' && (v as unknown as GameState).matchIncome.some(r => r.season === v.season && !r.receipt)) return fail('league career unsettled income');
  }
  if (version < MINI_MISSIONS_SAVE_VERSION ? 'miniMissions' in v : !validMiniMissions(v as unknown as GameState)) return fail('mini missions');
  // Replaying a past development award may read a discovery's original ceilings. Validate that proof first.
  const assignmentProblem = assignmentOwnerProblem(v as unknown as GameState) ?? individualChallengeOwnerProblem(v as unknown as GameState,runningChallenge);
  if (assignmentProblem) return fail(assignmentProblem);
  if (version >= 28) {
    if (!isCapAccount(v.capAccount)) return fail('cap');
    const deals = (list: unknown, required: boolean): boolean => Array.isArray(list) && list.every(p => record(p) && (p.deal === undefined ? !required : isDeal(p.deal)));
    if (!deals(v.squad, true) || !deals(v.freeAgents, false)) return fail('deals');
    if (version >= 32 && !validProtection(v.capAccount as Record<string, unknown>, v.squad, v.season as number)) return fail('cap protection');
    for (const c of v.league.clubs as Record<string, unknown>[]) {
      if (c.id === 'player' || c.squad === undefined) continue;
      if (!integer(c.cash) || !Number.isSafeInteger(c.cash) || !isCapAccount(c.capAccount) || !deals(c.squad, true)) return fail('rival account');
      if (version >= 32 && !validProtection(c.capAccount as Record<string, unknown>, c.squad, v.season as number)) return fail('rival protection');
    }
  }
  return null;
}

export type ValidationResult = { ok: true; state: GameState; repairs: SaveRepair[] } | { ok: false; message: string };
export function validateCurrent(v: Record<string, unknown>, runningCamp?: RunningCamp, runningChallenge?: IndividualChallengeRecord): ValidationResult {
  const problem = validateInput(v, SAVE_VERSION, runningCamp, runningChallenge);
  if (problem) return { ok: false, message: problem };
  const bad = (field: string): ValidationResult => ({ ok: false, message: `Invalid save data: ${field}.` });
  const tactics = (t: unknown): boolean => record(t) && isAttackPreset(t.attack as string) && isDefencePreset(t.defence as string);
  if (!Array.isArray(v.recentPlans) || !v.recentPlans.every(tactics)) return bad('recentPlans');
  if (!record(v.playbook) || !Array.isArray(v.playbook.owned) || !v.playbook.owned.every(isBasePlayId) || !unique(v.playbook.owned)) return bad('playbook');
  const repairs: SaveRepair[] = [];
  const repair = (field: string, problem: string, action: string, rationale: string): void => {
    repairs.push({ field, problem, repair: action, rationale, notification: REPAIR_NOTICE });
  };
  if (!record(v.lineup)) return bad('lineup');
  let l = v.lineup;
  for (const field of ['starters', 'bench', 'kicker', 'captain'] as const) {
    if (l[field] !== undefined) continue;
    const value = field === 'starters' ? LINEUP_SLOTS.map(() => null) : field === 'bench' ? [] : null;
    l = { ...l, [field]: value };
    repair(`lineup.${field}`, 'missing selection', field === 'starters' || field === 'bench' ? 'resolveLineup' : 'clear to null', 'Existing selection rules supply the missing selection from the existing squad or use the default leader.');
  }
  if (!record(l) || !Array.isArray(l.starters) || l.starters.length !== LINEUP_SLOTS.length || !l.starters.every(id => id === null || text(id)) || !strings(l.bench) || l.bench.length > BENCH.size || !isRotation(l.rotation as string) || !tactics(l.tactics) || ![l.kicker, l.captain].every(id => id === null || text(id)) || !Array.isArray(l.plays) || !l.plays.every(isBasePlayId) || !unique(l.plays) || !l.plays.every(id => (v.playbook as { owned: unknown[] }).owned.includes(id))) return bad('lineup');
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
      kicker: lineup.kicker,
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
