// #1353. Called after the save boundary has checked the calendar, rosters and deck.
// Check every nested field here before trusting its declared TypeScript type.
import { EVENTS } from '../../config';
import { competitionFixtureId, type CompetitionFixture } from '../../data/competition';
import type { GameState, Player } from '../../core/state';
import { careerActionClock, elapsedInterval } from '../../core/season';
import { canonicalLeagueJson } from '../../data/leagueCareer';
import type { RetiredPlayerRecord } from '../../data/playerCareer';
import { POSITION_GROUPS, POSITIONS, shownStats } from '../../data/player';
import { TRAITS, hasTrait, traitLevel } from '../../data/traits';
import { validLessonPlay } from './evidence';
import { LESSON_FEE, lessonPair } from './mentoring';
import { BENCH } from '../../match/league/bench';
import { normaliseContractForAction } from '../cap';
import { LINEUP_SLOTS } from '../lineup';
import { plausibleLessonXp } from '../training';
import { discoveryUpgrade } from '../potential';
import { conversionAgreement, conversionAvailable } from './conversion';
import { CONDITIONING_FEE, CONDITIONING_MAX_AGE, STAMINA_GAIN, conditioningTrainingXp } from './conditioning';
import { curfewEligible } from './curfew';
import { miniMissionDiscoveryRoll } from './discovery';
import { forcedStarterReason, regularMiniMissionGames } from './facts';
import { clubsAt, miniMissionAgeAt, miniMissionMember, miniMissionRoster, requiredMiniMissionPeople } from './participants';
import {
  CURFEW_EXCHANGES, type CurfewExchange, type ConversionTerms, type ConditioningRecord, LESSON_MAX_PUPIL_AGE, LESSON_MIN_TEACHER_AGE, type LessonSkill,
  MINI_MISSIONS, MINI_MISSION_HISTORY_LIMIT, MINI_MISSION_OFFER_LIMIT, TEACHABLE_TRAITS, type MiniMissionLesson,
  miniMissionFixtureKey, miniMissionRunKey, miniMissionTickKey,
  type MiniMissionChoice, type MiniMissionDiscovery, type MiniMissionInvitation, type MiniMissionLogEntry, type MiniMissionKind, type MiniMissionPerson,
  type MiniMissionResult, type MiniMissionRun, type MiniMissionSheet, type MiniMissionTerms,
} from '../../data/miniMissions';

const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const count = (n: number, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= min && n <= max;
const unique = (list: unknown[]) => new Set(list).size === list.length;
const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: object, ...keys: string[]) => record(v) && Object.keys(v).length === keys.length
  && keys.every(k => Object.prototype.hasOwnProperty.call(v, k));
const person = (p: MiniMissionPerson) => exact(p, 'id', 'name') && text(p.id) && text(p.name);
const role = (n: number) => count(n, 0, LINEUP_SLOTS.length - 1);
const allowed = (s: GameState, kind: MiniMissionKind) => typeof kind === 'string'
  && Object.prototype.hasOwnProperty.call(MINI_MISSIONS, kind)
  && MINI_MISSIONS[kind].mode === (s.cardWeek ? 'cardWeek' : 'league');

// Signed names survive renames and the veteran may since have improved the skill.
function lessonParticipants(s: GameState, season: number, teacherId: string, pupilId: string, skill: LessonSkill, level = 1) {
  const teacher = miniMissionMember(s,teacherId);
  const pupil = miniMissionMember(s,pupilId);
  return !!teacher && miniMissionAgeAt(s,teacher,season) >= LESSON_MIN_TEACHER_AGE && traitLevel(teacher.traits,skill) >= level
    && !!pupil && count(miniMissionAgeAt(s,pupil,season),1,LESSON_MAX_PUPIL_AGE) && !!TRAITS[skill].fit?.includes(pupil.position);
}

function conversionDeal(t: ConversionTerms) {
  const deal = t.deal;
  const term = (value: typeof deal) => record(value) && count(value.salary) && count(value.startSeason,1)
    && count(value.endSeason,value.startSeason,value.startSeason + 2);
  return term(deal) && count(t.season,deal.startSeason,deal.endSeason)
    && exact(deal,'salary','startSeason','endSeason',...('renewal' in deal ? ['renewal'] : []))
    && (!('renewal' in deal) || !!deal.renewal && exact(deal.renewal,'salary','startSeason','endSeason')
      && term(deal.renewal) && deal.renewal.startSeason === deal.endSeason + 1);
}

// Rival development can lower even a youngster's Stamina. Only compare
// today's bar with an earlier gain within the same unbroken club spell.
function trainedHere(s: GameState, player: Player | RetiredPlayerRecord, season: number, week: number) {
  const spells = player.clubHistory?.spells;
  const spell = spells?.[spells.length - 1];
  return player.age < 31 && spell?.clubId === s.clubId && !spell.end
    && (spell.start.season < season || spell.start.season === season && spell.start.week <= week);
}

function validTerms(s: GameState, t: MiniMissionTerms): boolean {
  if (!record(t) || t.ruleVersion !== 1 || !allowed(s, t.kind) || !count(t.season, 1, s.season)
    || t.clubId !== s.clubId || !text(t.eventId) || t.runKey !== miniMissionRunKey(t.season, t.clubId, t.eventId)
    || !count(t.cost) || !Array.isArray(t.people) || !t.people.every(person)) return false;
  const ids = t.people.map(p => p.id);
  if (!unique(ids)) return false;
  const fields = (...extra: string[]) => exact(t, 'ruleVersion', 'kind', 'season', 'clubId', 'eventId', 'runKey', 'cost', 'people', ...extra);
  switch (t.kind) {
    case 'unhappyTalk': {
      if (!fields('profile', 'slot') || ids.length !== 2 || t.cost !== 0 || !role(t.slot)
        || POSITION_GROUPS[LINEUP_SLOTS[t.slot]] !== t.profile) return false;
      // The offer binds both players even after a transfer or retirement.
      const player = discoveryPlayer(s, t.people[0].id, t.season);
      const week = offerWeek(t);
      if (!player || POSITION_GROUPS[player.position] !== t.profile
        || !ids.every(id => playedHere(s, id, week, week, t.season))) return false;
      // The two saved sheets roll forward. Later games can already have the
      // youngster starting, even while the invitation is awaiting an answer.
      if (t.season !== s.season) return true;
      if (s.miniMissions.sheets.length !== 2 || regularGames(s).filter(f => f.slot! <= week).length < 2) return false;
      const offeredAt = s.competitions!.leagueCareer!.accepted!.startInterval + week;
      const retained = s.miniMissions.sheets.filter(sheet => sheet.slot <= offeredAt);
      const starter = t.people[1].id;
      return retained.every((sheet, i) => sheet.bench.includes(player.id)
        && (i === retained.length - 1 ? sheet.starters[t.slot] === starter : sheet.starters.includes(starter)));
    }
    case 'veteranMentor':
      return ids.length === 2 && TEACHABLE_TRAITS.includes(t.skill) && fields('skill','teacherLevel')
        && t.cost === LESSON_FEE && count(t.teacherLevel,1,3)
        && lessonParticipants(s,t.season,ids[0],ids[1],t.skill,t.teacherLevel);
    case 'rivalUnsettled': {
      if (!fields('rivalId','position','deal') || ids.length !== 2 || !count(t.cost,1) || t.rivalId === s.clubId
        || !s.league.clubs.some(c => c.id === t.rivalId) || !conversionDeal(t)
        || (t.position !== 'lock' && t.position !== 'second-row')) return false;
      const player = miniMissionMember(s,ids[0]);
      const teacher = miniMissionMember(s,ids[1]);
      const week = offerWeek(t);
      return !!player && player.position === t.position && !!teacher && POSITION_GROUPS[teacher.position] === 'forwards'
        && playedHere(s,teacher.id,week,week,t.season) && clubsAt(s,player.id,t.season,week).includes(t.rivalId);
    }
    case 'missedCurfew': {
      const player = miniMissionMember(s,ids[0]);
      return fields('from','to','level') && ids.length === 1 && t.cost === 0 && typeof t.from === 'string'
        && Object.prototype.hasOwnProperty.call(CURFEW_EXCHANGES,t.from) && t.to === CURFEW_EXCHANGES[t.from]
        && count(t.level,1,3) && !!player && count(miniMissionAgeAt(s,player,t.season),1,21)
        && playedHere(s,player.id,offerWeek(t),offerWeek(t),t.season);
    }
    case 'preseasonCamp':
      return fields('slots') && ids.length === 2 && Array.isArray(t.slots) && t.slots.length === 2 && t.slots.every(role) && unique(t.slots);
    case 'specialistCoach': {
      const player = miniMissionMember(s,ids[0]);
      const week = offerWeek(t);
      if (!fields('stamina','ceiling') || ids.length !== 1 || t.cost !== CONDITIONING_FEE
        || !player || !count(miniMissionAgeAt(s,player,t.season),1,CONDITIONING_MAX_AGE) || !playedHere(s,player.id,week,week,t.season)
        || !shownStats(player.position).includes('stamina') || !Number.isFinite(t.stamina) || t.stamina < 1
        || !Number.isFinite(t.ceiling) || t.ceiling - t.stamina < STAMINA_GAIN || (player.ceilings.stamina ?? 0) < t.ceiling) return false;
      if (t.season !== s.season) return conditioningGamesPlayed(s,t.season,week);
      const offeredAt = s.competitions!.leagueCareer!.accepted!.startInterval + week;
      return (!trainedHere(s,player,t.season,week) || player.stats.stamina >= t.stamina)
        && s.miniMissions.sheets.length === 2 && regularGames(s).filter(f => f.slot! <= week).length >= 2
        && s.miniMissions.sheets.every(sheet => sheet.slot > offeredAt || sheet.starters.includes(player.id));
    }
    case 'captainFuming':
      return fields() && ids.length === 1;
    case 'tvFeature':
      return fields('votes') && Array.isArray(t.votes) && t.votes.length === 3
        && t.votes.every(v => exact(v, 'reserveId', 'starterId', 'slot') && role(v.slot)
          && v.reserveId !== v.starterId && ids.includes(v.reserveId) && ids.includes(v.starterId))
        && ids.every(id => t.votes.some(v => v.reserveId === id || v.starterId === id));
    case 'homesick':
      return fields() && ids.length === 2;
    case 'stormDamage':
      return fields() && count(ids.length, 1, 2);
    case 'councilClinics':
      return fields('position', 'prospects') && ids.length <= 2 && POSITIONS.includes(t.position)
        && Array.isArray(t.prospects) && t.prospects.length === 2 && t.prospects.every(person)
        && unique([...ids, ...t.prospects.map(p => p.id)]);
  }
}

function livePeople(s: GameState, t: MiniMissionTerms, run?: MiniMissionRun): boolean {
  if (t.kind === 'veteranMentor' && !lessonPair(s,t)) return false;
  const required: MiniMissionPerson[] = run ? requiredMiniMissionPeople(t, run.won, run.used) : t.people;
  return t.people.every((p, i) => {
    const roster = run ? s.squad : miniMissionRoster(s, t, i);
    const player = roster?.find(current => current.id === p.id);
    if (!player && run && !required.includes(p)) {
      const acceptedWeek = run.acceptedAt - s.competitions!.leagueCareer!.accepted!.startInterval + 1;
      return playedHere(s, p.id, acceptedWeek, s.week);
    }
    if (!player) return false;
    if (t.kind === 'missedCurfew') return curfewEligible(player,t);
    if (t.kind === 'specialistCoach') return !player.junior && !player.departed && player.ceilings.stamina === t.ceiling
      && hasTrait(player.traits,'workhorse') === !!run;
    if (t.kind === 'rivalUnsettled' && i === 0) return !player.learnedProp && (!!run
      || conversionAvailable(s,t));
    if (i !== 0 || t.kind !== 'unhappyTalk') return true;
    return !!discoveryUpgrade(player);
  });
}

// The event is drawn inside the tick, before that week's interval is committed.
// Its canonical ID still dates an accepted run after the pending card is gone.
function offerWeek(t: MiniMissionTerms): number {
  const prefix = `${t.kind}-s${t.season}w`;
  const week = Number(t.eventId.slice(prefix.length));
  return count(week, 1) && t.eventId === prefix + week ? week : NaN;
}

function validInvitation(s: GameState, invitation: MiniMissionInvitation): boolean {
  if (!record(invitation) || !exact(invitation, 'terms', 'offeredAt',
    ...('alternatives' in invitation ? ['alternatives'] : []), ...('otherMentors' in invitation ? ['otherMentors'] : []))) return false;
  const { terms: t, offeredAt } = invitation;
  if (!validTerms(s, t) || t.season !== s.season || offeredAt !== s.miniMissions.lastOfferedAt) return false;
  const events = s.eventDeck.pending.filter(e => e.id === t.eventId);
  const e = events[0];
  const start = s.competitions!.leagueCareer!.accepted!.startInterval;
  if (events.length !== 1 || !e || e.season !== s.season || e.cardId !== t.kind || !count(e.week, 1, s.week)
    || start + e.week !== offeredAt || offerWeek(t) !== e.week
    || e.expiresAt !== offeredAt + EVENTS.ANSWER_WEEKS || e.expiresAt < elapsedInterval(s)) return false;
  if ('alternatives' in invitation && (!Array.isArray(invitation.alternatives) || !invitation.alternatives.length)) return false;
  const options = [t, ...(invitation.alternatives ?? [])];
  if (t.kind === 'specialistCoach' && options.length !== 1) return false;
  if (t.kind === 'missedCurfew' && (!options.every(o => validTerms(s,o) && o.kind === t.kind && o.people[0].name === t.people[0].name)
    || !unique(options.map(o => o.kind === 'missedCurfew' && o.from)))) return false;
  if ('otherMentors' in invitation) {
    const others = invitation.otherMentors;
    if (t.kind !== 'veteranMentor' || !Array.isArray(others) || !others.length
      || !others.every(option => validTerms(s,option) && option.kind === 'veteranMentor' && option.runKey === t.runKey
        && option.people[0].id !== t.people[0].id && lessonPair(s,option))
      || !unique(others.map(option => JSON.stringify([option.people[0].id,option.people[1].id,option.skill])))) return false;
  }
  if (t.kind === 'rivalUnsettled') {
    if (!options.every(option => validTerms(s,option) && option.kind === t.kind
      && canonicalLeagueJson(option.people[0]) === canonicalLeagueJson(t.people[0]))
      || !unique(options.map(option => option.people[1]!.id))) return false;
  }
  if (t.kind === 'veteranMentor') {
    if (!options.every(option => validTerms(s,option) && option.kind === t.kind
      && option.people[0].name === t.people[0].name)) return false;
    if (!unique(options.map(option => option.kind === 'veteranMentor' && JSON.stringify([option.people[1].id,option.skill])))) return false;
  }
  return options.every(option => validTerms(s, option) && option.runKey === t.runKey && option.kind === t.kind
    && livePeople(s, option) && (option.kind !== 'rivalUnsettled' || option.rivalId === e.rivalId && option.cost === e.fee)
    && (['tvFeature', 'preseasonCamp', 'stormDamage', 'councilClinics'].includes(option.kind)
      ? e.subjectId === undefined : e.subjectId === option.people[0]?.id))
    && unique(options.map(canonicalLeagueJson));
}

/** Only settled regular games in the player's own division count. */
function regularGames(s: GameState): CompetitionFixture[] {
  const accepted = s.competitions!.leagueCareer!.accepted!;
  const settled = s.competitions!.calendar!.elapsedIntervals - accepted.startInterval;
  return regularMiniMissionGames(s).filter(f => f.slot! <= settled && f.status === 'completed'
    && f.result && f.result.decider !== 'forfeit');
}

function discoveryPlayer(s: GameState, id: string, season: number) {
  const player = miniMissionMember(s, id);
  if (!player || miniMissionDiscoveryRoll(s, id) >= .1) return;
  return miniMissionAgeAt(s, player, season) <= 21 ? player : undefined;
}

function playedHere(s: GameState, id: string, week: number, throughWeek = week, season = s.season): boolean {
  return clubsAt(s,id,season,week,throughWeek).includes(s.clubId);
}

function validSheet(s: GameState, sheet: MiniMissionSheet, f: CompetitionFixture, start: number): boolean {
  if (!exact(sheet, 'slot', 'competitionId', 'fixtureId', 'starters', 'bench', 'captain') || sheet.slot !== start + f.slot!
    || !Array.isArray(sheet.starters) || sheet.starters.length !== LINEUP_SLOTS.length || !text(sheet.captain) || !sheet.starters.includes(sheet.captain)
    || !Array.isArray(sheet.bench) || sheet.bench.length > BENCH.size) return false;
  const ids = [...sheet.starters.filter(id => id !== null), ...sheet.bench];
  return f.competitionId === sheet.competitionId && f.id === sheet.fixtureId && unique(ids)
    && ids.every(id => text(id) && playedHere(s, id, f.slot!));
}

/** Previous-season draws survive one annual entry. After pruning, a
 * regular fixture still has a canonical ordinal and a dated League round. */
function archivedRegularFixture(s: GameState, season: number, week: number, fixtureId: string, rivalId?: string): boolean {
  const year = s.history.find(h => h.season === season)?.league;
  if (!year || !count(week,1,year.slotCount)) return false;
  const matches = year.fieldSize / 2;
  const ordinal = Number(fixtureId.slice(year.instanceId.length + 2));
  if (!count(ordinal,0,year.regularRounds * matches - 1)
    || fixtureId !== competitionFixtureId(year.instanceId,ordinal)) return false;
  const draw = s.competitions!.instances.find(i => i.id === year.instanceId);
  const round = Math.floor(ordinal / matches);
  if (draw) {
    const game = draw.fixtures.find(f => f.id === fixtureId);
    return !!game && game.round === round + 1 && game.slot === week && game.status === 'completed'
      && !!game.result && game.result.decider !== 'forfeit' && (game.homeId === s.clubId || game.awayId === s.clubId)
      && (!rivalId || (game.homeId === s.clubId ? game.awayId : game.homeId) === rivalId);
  }
  const definition = s.competitions!.instances.find(i => i.definition.id === `${s.competitions!.world!.profile.id}:${year.leagueId}`)?.definition;
  const stage = definition?.stages.find(stage => stage.kind === 'league');
  return season < s.season - 1 && stage?.rounds === year.regularRounds && stage.slotIds?.[round] === week;
}

// The previous draw can still disprove two starts. Once it rolls off,
// the division calendar still gives us the earliest possible offer date.
function conditioningGamesPlayed(s: GameState, season: number, week: number) {
  const year = s.history.find(h => h.season === season)?.league;
  if (!year || !count(week,2,year.slotCount)) return false;
  const draw = s.competitions!.instances.find(i => i.id === year.instanceId);
  if (draw) return draw.fixtures.filter(f => f.slot && f.slot <= week && (f.homeId === s.clubId || f.awayId === s.clubId)
    && archivedRegularFixture(s,season,f.slot,f.id)).length >= 2;
  const definition = s.competitions!.instances.find(i => i.definition.id === `${s.competitions!.world!.profile.id}:${year.leagueId}`)?.definition;
  const stage = definition?.stages.find(stage => stage.kind === 'league');
  return season < s.season - 1 && stage?.rounds === year.regularRounds && (stage.slotIds?.[1] ?? Infinity) <= week;
}

function validFactKey(s: GameState, t: MiniMissionTerms, row: MiniMissionLogEntry): boolean {
  const {slot,key} = row;
  const dated = t.kind === 'specialistCoach' || t.kind === 'unhappyTalk' || t.kind === 'rivalUnsettled' || t.kind === 'missedCurfew';
  if (t.kind === 'veteranMentor' && row.proof === 'lesson') {
    if (typeof row.xp !== 'number' || !plausibleLessonXp(row.xp,1)) return false;
  } else if ('xp' in row) return false;
  if ('opponent' in row && (!dated || !text(row.opponent))) return false;
  if (MINI_MISSIONS[t.kind].unit !== 'league') return key === miniMissionTickKey(t.runKey, t.season, slot);
  if (dated && row.proof === 'pause' && !row.opponent && key === miniMissionTickKey(t.runKey,t.season,slot)) {
    return t.season !== s.season || !regularGames(s).some(f => f.slot === slot - s.competitions!.leagueCareer!.accepted!.startInterval);
  }
  if (t.season === s.season) {
    const week = slot - s.competitions!.leagueCareer!.accepted!.startInterval;
    const f = regularGames(s).find(game => game.slot === week);
    return !!f && key === miniMissionFixtureKey(t.runKey, f.competitionId, f.id);
  }
  // The full fixture list is pruned. Its division identity survives in the season record.
  const year = s.history.find(h => h.season === t.season)?.league;
  try {
    const tuple: unknown = JSON.parse(key);
    return !!year && Array.isArray(tuple) && text(tuple[2]) && key === miniMissionFixtureKey(t.runKey, year.instanceId, tuple[2])
      && (t.kind !== 'rivalUnsettled' && t.kind !== 'missedCurfew' && t.kind !== 'specialistCoach' || archivedRegularFixture(s,t.season,slot - year.startInterval,tuple[2]));
  } catch { return false; }
}

function validCurfewRun(s: GameState, r: MiniMissionRun | MiniMissionResult, start: number, now: number): boolean {
  const {terms:t} = r;
  if (t.kind !== 'missedCurfew') return false;
  const active = r.phase === 'active';
  const m = s.miniMissions;
  const c = r.curfew;
  const id = t.people[0].id;
  const week = r.acceptedAt - start + 1;
  if (!c || !record(c) || !exact(c,'incidentId','ruling','slot',...('servedAt' in c ? ['servedAt'] : []),
    ...('omitAt' in c ? ['omitAt'] : []),...(r.won >= 2 ? ['replacement'] : []),
    ...(r.phase === 'complete' ? ['decision'] : [])) || c.incidentId !== t.eventId || !role(c.slot)
    || (c.ruling !== 'ban' && c.ruling !== 'mouthguard') || !playedHere(s,id,week,week,t.season)) return false;
  if ('servedAt' in c) {
    if (c.ruling !== 'ban') return false;
    if (c.servedAt !== 'replaced') {
      // The suspension tick runs before settlement. At that boundary the
      // result is already official but the calendar still shows last week.
      const first = Math.min(...s.competitions!.instances.filter(i => i.season === t.season)
        .flatMap(i => i.fixtures).filter(f => f.slot && f.slot >= week && f.status === 'completed' && f.result
          && (f.homeId === s.clubId || f.awayId === s.clubId)).map(f => start + f.slot!));
      const end = r.phase !== 'active' ? r.closedAt : first === now + 1 ? first : now;
      if (!count(c.servedAt!,r.acceptedAt + 1,end) || t.season >= s.season - 1 && c.servedAt !== first) return false;
    }
  }
  if (c.ruling === 'ban' && c.servedAt === undefined && (r.won || active && s.squad.find(p => p.id === id)?.suspendedWeeks !== 1)) return false;
  if ('omitAt' in c && (!active || r.won || c.omitAt !== now + 1 || c.ruling === 'ban' && !c.servedAt
    || !regularMiniMissionGames(s).some(f => f.slot === s.week && (f.status === 'scheduled' || f.status === 'completed')))) return false;
  if (r.phase === 'complete') {
    // The claim and exchange record prove the choice. Keep the historical
    // wording saved at the time, even when the trait labels change.
    if (!c.decision || !['pending','swap','keep','default','left'].includes(c.decision)
      || (c.decision === 'pending') !== m.choices.some(claim => claim?.kind === 'curfew' && claim.runKey === t.runKey)
      || (c.decision === 'swap') !== !!m.exchanges?.some(x => x?.runKey === t.runKey)) return false;
    if (c.decision === 'pending' && !livePeople(s,t)) return false;
  }
  const member = miniMissionMember(s,id)!;
  if (c.decision !== 'swap' && traitLevel(member.traits,t.from) < t.level
    && !m.exchanges?.some(x => x?.player?.id === id && x.from === t.from && x.season > t.season && x.level >= t.level)) return false;
  return true;
}

function validRun(s: GameState, r: MiniMissionRun | MiniMissionResult, active: boolean, now: number): boolean {
  if (!record(r) || !exact(r, 'terms', 'acceptedAt', 'phase', 'won', 'used', 'log', ...('firstAgainst' in r ? ['firstAgainst'] : []),
    ...('curfew' in r ? ['curfew'] : []), ...(active ? [] : ['closedAt', 'reason', 'reviewed']))
    || !validTerms(s, r.terms) || !Array.isArray(r.log)) return false;
  const t = r.terms;
  if ('firstAgainst' in r && t.kind !== 'rivalUnsettled') return false;
  if (('curfew' in r) !== (t.kind === 'missedCurfew')) return false;
  const season = t.season === s.season ? s.competitions!.leagueCareer!.accepted : s.history.find(h => h.season === t.season)?.league;
  const end = season && 'endingInterval' in season ? season.endingInterval : now;
  if (!season || s.eventDeck.pending.some(e => e.id === t.eventId && e.season === t.season)) return false;
  const offeredAt = season.startInterval + offerWeek(t);
  if (!count(r.acceptedAt, offeredAt, Math.min(end, offeredAt + EVENTS.ANSWER_WEEKS - 1))) return false;
  const m = s.miniMissions;
  if (t.season === s.season && t.kind === m.offered[m.offered.length - 1] && offeredAt !== m.lastOfferedAt) return false;
  if (t.kind === 'rivalUnsettled') {
    const week = r.acceptedAt - season.startInterval + 1;
    const player = miniMissionMember(s,t.people[0].id)!;
    const spell = player.clubHistory?.spells.find((spell,i,spells) => {
      const previous = spells[i - 1];
      return spell.arrival === 'transfer' && spell.start.season === t.season && spell.start.week === week
        && spell.transferFee === t.cost && spell.clubId === t.clubId && previous?.clubId === t.rivalId
        && previous.departure === 'transfer' && previous.end?.season === t.season && previous.end.week === week;
    });
    if (!spell || !playedHere(s,t.people[1].id,week,week,t.season)) return false;
    if ('firstAgainst' in r) {
      const f = r.firstAgainst;
      if (!exact(f,'season','week','competitionId','fixtureId') || !text(f.fixtureId) || !text(f.competitionId)
        || !count(f.season,t.season,s.season) || !count(f.week,1) || f.season === t.season && f.week < week
        || r.phase === 'ended' && (f.season !== t.season || season.startInterval + f.week > r.closedAt)
        || spell.end && (spell.end.season < f.season || spell.end.season === f.season && spell.end.week < f.week)) return false;
      if (f.season === s.season) {
        const game = regularGames(s).find(game => game.competitionId === f.competitionId && game.id === f.fixtureId);
        const sheet = m.sheets.find(sheet => sheet.competitionId === f.competitionId && sheet.fixtureId === f.fixtureId);
        if (!game || game.slot !== f.week || (game.homeId === s.clubId ? game.awayId : game.homeId) !== t.rivalId
          || sheet && !sheet.starters.includes(player.id)) return false;
      } else {
        const year = s.history.find(h => h.season === f.season)?.league;
        if (!year || f.competitionId !== year.instanceId
          || !archivedRegularFixture(s,f.season,f.week,f.fixtureId,t.rivalId)) return false;
      }
    }
    // Contracts can promote a queued term before annual entry. Check any
    // promise the transfer still covers on that same management date.
    const clock = careerActionClock(s);
    const promised: ConversionTerms['deal'] | undefined = clock.season <= t.deal.endSeason ? t.deal : t.deal.renewal;
    if (!spell.end && promised && clock.season <= promised.endSeason) {
      const deal = 'deal' in player && normaliseContractForAction(player,clock).deal;
      if (!deal || deal.salary !== promised.salary || deal.startSeason !== promised.startSeason
        || deal.endSeason !== promised.endSeason || promised.renewal && canonicalLeagueJson(conversionAgreement(deal).renewal) !== canonicalLeagueJson(promised.renewal)) return false;
    }
    if ((r.phase === 'complete') !== (player.learnedProp?.runKey === t.runKey)) return false;
  }
  if (t.kind === 'specialistCoach') {
    const week = r.acceptedAt - season.startInterval + 1;
    const player = miniMissionMember(s,t.people[0].id)!;
    if (!playedHere(s,player.id,week,week,t.season) || !hasTrait(player.traits,'workhorse')
      || (r.phase === 'complete') !== !!m.conditioning?.some(c => c?.runKey === t.runKey)) return false;
  }
  if (t.kind === 'missedCurfew' && !validCurfewRun(s,r,season.startInterval,now)) return false;
  if (t.kind === 'veteranMentor') {
    const acceptedWeek = r.acceptedAt - season.startInterval + 1;
    if (!t.people.every(p => playedHere(s,p.id,acceptedWeek,acceptedWeek,t.season))) return false;
  }
  const { goals, budget } = MINI_MISSIONS[t.kind];
  let won = 0, used = 0, last = r.acceptedAt;
  const possible = () => won < goals.length && goals.length - won <= budget - used;
  const seen = new Set<string>();
  for (const row of r.log) {
    if (!possible() || !record(row) || !exact(row, 'slot', 'key', 'proof', 'reason', ...('opponent' in row ? ['opponent'] : []), ...('xp' in row ? ['xp'] : [])) || !count(row.slot, last + 1, end) || !text(row.reason)
      || !text(row.key) || seen.has(row.key) || !validFactKey(s, t, row)) return false;
    // Both bench stories write a row for every week, including byes, trial dates
    // and forced absences. A missing week could conceal a missed step.
    if ((t.kind === 'missedCurfew' || t.kind === 'specialistCoach') && row.slot !== last + 1) return false;
    seen.add(row.key);
    last = row.slot;
    if (t.kind === 'missedCurfew' || t.kind === 'specialistCoach') {
      const id = t.people[0].id;
      const sheet = m.sheets.find(f => f.slot === row.slot);
      const week = row.slot - season.startInterval;
      if (!playedHere(s,id,week,week,t.season) || row.proof !== 'pause' && row.proof !== 'miss' && row.proof !== goals[won]) return false;
      if (t.kind === 'missedCurfew' && row.proof === 'bench') {
        const cover = r.curfew!.replacement;
        if (!cover || !exact(cover,'id','name','tries','tackles','lineBreaks') || !text(cover.name) || !text(cover.id)
          || cover.id === id || !playedHere(s,cover.id,week,week,t.season)
          || sheet && sheet.starters[r.curfew!.slot] !== cover.id
          || !count(cover.tries) || !count(cover.tackles) || !count(cover.lineBreaks)) return false;
      }
      if (sheet) {
        const actual = sheet.starters.includes(id) ? 'start' : sheet.bench.includes(id) ? 'bench' : 'out';
        const forcedStart = actual === 'start' && forcedStarterReason(goals[won],sheet.starters.filter(Boolean).length + sheet.bench.length);
        if (row.proof === 'pause' ? actual !== 'out' && !forcedStart : forcedStart || (row.proof !== 'miss') !== (actual === goals[won])) return false;
      }
    }
    if (t.kind === 'rivalUnsettled') {
      const sheet = m.sheets.find(f => f.slot === row.slot);
      if (row.proof === 'pause') {
        // A forced absence cannot explain a pause with everyone on the sheet.
        if (sheet && requiredMiniMissionPeople(t,won,used).every(p => sheet.starters.includes(p.id) || sheet.bench.includes(p.id))) return false;
        continue;
      }
      const week = row.slot - season.startInterval;
      if (!playedHere(s,t.people[0].id,week,week,t.season) || !won && !playedHere(s,t.people[1].id,week,week,t.season)
        || row.proof !== 'miss' && row.proof !== goals[won]) return false;
      if (sheet) {
        const recruit = sheet.starters.indexOf(t.people[0].id);
        const counted = won ? LINEUP_SLOTS[recruit] === 'prop' : LINEUP_SLOTS[recruit] === 'second-row'
          && sheet.starters[LINEUP_SLOTS.indexOf('prop')] === t.people[1].id;
        if (counted !== (row.proof !== 'miss')) return false;
      }
    }
    if (row.proof === 'pause') continue;
    if (row.proof !== 'miss' && !goals.some(goal => goal === row.proof)) return false;
    used++;
    if (row.proof === goals[won]) won++;
  }
  if (won !== r.won || used !== r.used) return false;
  // Only the calendar's settled intervals belong here. A match in progress
  // has no row yet, but a missing tail must never reopen a missed step.
  if ((t.kind === 'missedCurfew' || t.kind === 'specialistCoach') && active && last !== now) return false;
  if (t.kind === 'specialistCoach' && r.phase !== 'active' && r.closedAt !== last) return false;
  if ((t.kind === 'councilClinics' || t.kind === 'stormDamage') && won > t.people.length) return false;
  if (r.phase === 'active') return active && possible() && t.season === s.season && livePeople(s, t, r);
  return !active && count(r.closedAt, last, end) && text(r.reason) && typeof r.reviewed === 'boolean'
    && (r.phase === 'complete' ? won === goals.length && last === r.closedAt : r.phase === 'ended' && won < goals.length);
}

function validChoice(s: GameState, choice: MiniMissionChoice, now: number): boolean {
  if (!record(choice)) return false;
  const owner = s.miniMissions.results.find(r => r.terms.runKey === choice.runKey);
  if (!owner || owner.phase !== 'complete' || owner.terms.season !== s.season) return false;
  if (choice.kind === 'curfew') return exact(choice, 'kind', 'runKey', 'playerId', 'expiresAt')
    && owner.terms.kind === 'missedCurfew' && owner.curfew?.decision === 'pending' && owner.terms.people[0].id === choice.playerId
    && s.squad.some(p => p.id === choice.playerId) && choice.expiresAt === owner.closedAt + 1 && now < choice.expiresAt;
  return choice.kind === 'junior' && exact(choice, 'kind', 'runKey', 'picksLeft')
    && owner.terms.kind === 'councilClinics' && count(choice.picksLeft, 1, 2);
}

function validConditioning(s: GameState, c: ConditioningRecord) {
  if (!record(c) || !exact(c,'runKey','season','week','player','stamina','ceiling','level','youngGun',
    ...('training' in c ? ['training'] : [])) || !person(c.player) || !text(c.runKey)
    || !count(c.season,1,s.season) || !count(c.week,4) || !count(c.level,1,3) || typeof c.youngGun !== 'boolean'
    || !Number.isFinite(c.stamina) || !Number.isFinite(c.ceiling) || c.stamina < 1 || c.stamina > c.ceiling || c.ceiling > 100) return false;
  const p = miniMissionMember(s,c.player.id);
  const year = s.history.find(h => h.season === c.season)?.league;
  const elapsed = c.season === s.season ? s.competitions!.calendar!.elapsedIntervals - s.competitions!.leagueCareer!.accepted!.startInterval
    : year && year.endingInterval - year.startInterval;
  if (!p || !elapsed || c.week > elapsed || !count(miniMissionAgeAt(s,p,c.season),1,CONDITIONING_MAX_AGE) || !playedHere(s,p.id,c.week,c.week,c.season)
    || c.season === s.season && c.youngGun !== hasTrait(p.traits,'youngGun')
    || !shownStats(p.position).includes('stamina') || (p.ceilings.stamina ?? 0) < c.ceiling
    || traitLevel(p.traits,'workhorse') < Math.max(2,c.level) || p.traits.filter(t => t.id === 'workhorse').length !== 1
    || trainedHere(s,p,c.season,c.week) && p.stats.stamina < Math.min(c.ceiling,c.stamina + STAMINA_GAIN)) return false;
  if ('training' in c) {
    const report = c.training;
    if (!report || !exact(report,'week','level','injured','youngGun','xp')
      || !count(report.week,c.week + 1,elapsed) || !playedHere(s,p.id,report.week,report.week,c.season)
      || !count(report.level,Math.max(2,c.level),traitLevel(p.traits,'workhorse')) || typeof report.injured !== 'boolean'
      || report.youngGun !== c.youngGun || report.xp !== conditioningTrainingXp(report)) return false;
  }
  const {results} = s.miniMissions;
  const owner = results.find(r => r.terms.runKey === c.runKey);
  if (owner) {
    const t = owner.terms;
    const start = c.season === s.season ? s.competitions!.leagueCareer!.accepted!.startInterval : year?.startInterval;
    return start !== undefined && owner.phase === 'complete' && t.kind === 'specialistCoach'
      && t.season === c.season && owner.closedAt === start + c.week && t.ceiling === c.ceiling && t.stamina <= c.stamina
      && canonicalLeagueJson(t.people[0]) === canonicalLeagueJson(c.player);
  }
  // Long after the log rolled off, check the career spell and original decision.
  if (!year || results.length !== MINI_MISSION_HISTORY_LIMIT || year.startInterval + c.week > results[results.length-1].acceptedAt) return false;
  let event: unknown;
  try { event = JSON.parse(c.runKey); } catch { return false; }
  if (!Array.isArray(event) || typeof event[2] !== 'string') return false;
  const week = Number(event[2].split('w').pop());
  return count(week,2,c.week-2) && conditioningGamesPlayed(s,c.season,week) && playedHere(s,p.id,week,week,c.season)
    && c.runKey === miniMissionRunKey(c.season,s.clubId,`specialistCoach-s${c.season}w${week}`);
}

function validExchange(s: GameState, x: CurfewExchange) {
  if (!record(x) || !exact(x,'runKey','player','season','week','from','to','level',...('firstUse' in x ? ['firstUse'] : []))
    || !person(x.player) || !text(x.runKey) || !count(x.season,1,s.season) || !count(x.week,4)
    || 'firstUse' in x && !validFirstUse(s,x)
    || !count(x.level,1,3) || typeof x.from !== 'string' || !Object.prototype.hasOwnProperty.call(CURFEW_EXCHANGES,x.from)
    || x.to !== CURFEW_EXCHANGES[x.from]) return false;
  const id = x.player.id;
  const p = miniMissionMember(s,id);
  if (!p || !count(miniMissionAgeAt(s,p,x.season),1,21) || !playedHere(s,id,x.week,x.week,x.season)
    || hasTrait(p.traits,x.from) || traitLevel(p.traits,x.to) < x.level || p.traits.filter(t => t.id === x.to).length !== 1
    || s.miniMissions.lessons?.some(l => l?.pupil?.id === id && l.skill === x.to)) return false;
  const {results} = s.miniMissions;
  const owner = results.find(r => r.terms.runKey === x.runKey);
  const year = s.history.find(h => h.season === x.season)?.league;
  if (owner) {
    const t = owner.terms;
    const start = x.season === s.season ? s.competitions!.leagueCareer!.accepted!.startInterval : year?.startInterval;
    return start !== undefined && owner.phase === 'complete' && owner.curfew?.decision === 'swap' && t.kind === 'missedCurfew'
      && t.season === x.season && owner.closedAt === start + x.week && t.from === x.from && t.to === x.to && t.level === x.level
      && canonicalLeagueJson(t.people[0]) === canonicalLeagueJson(x.player);
  }
  if (!year || results.length !== MINI_MISSION_HISTORY_LIMIT || year.startInterval + x.week > results[results.length-1].acceptedAt
    || year.startInterval + x.week > year.endingInterval) return false;
  let event: unknown;
  try { event = JSON.parse(x.runKey); } catch { return false; }
  if (!Array.isArray(event) || typeof event[2] !== 'string') return false;
  const week = Number(event[2].split('w').pop());
  return count(week,1,x.week - 3) && playedHere(s,id,week,week,x.season)
    && x.runKey === miniMissionRunKey(x.season,s.clubId,`missedCurfew-s${x.season}w${week}`);
}

function validBars(before: MiniMissionDiscovery['before']): boolean {
  if (!exact(before,'position','stats','ceilings')) return false;
  const {position,stats,ceilings} = before;
  const keys = ['speed','strength','stamina','handling','kicking','footyIQ'] as const;
  const bar = (v: unknown) => typeof v === 'number' && v >= 1 && v <= 100;
  return POSITIONS.includes(position) && exact(stats,...keys) && keys.every(k => bar(stats[k])) && !!ceilings && record(ceilings)
    && Object.entries(ceilings).every(([key,v]) => keys.some(k => k === key) && bar(v))
    && shownStats(position).every(k => bar(ceilings[k]));
}

// Reconstruct the gain from the frozen bars, never from today's spendable XP.
// With older results pruned, the original player and his caps remain authoritative.
function validDiscovery(s: GameState, d: MiniMissionDiscovery): boolean {
  if (!exact(d,'playerId','runKey','season','week','slot','before') || !text(d.playerId) || !text(d.runKey)
    || !count(d.season,1,s.season) || !count(d.week,1) || !role(d.slot) || !validBars(d.before)) return false;
  const {position} = d.before;
  if (POSITION_GROUPS[position] !== POSITION_GROUPS[LINEUP_SLOTS[d.slot]]) return false;
  const player = discoveryPlayer(s, d.playerId, d.season);
  const upgrade = discoveryUpgrade(d.before);
  if (!upgrade || !player || player.position !== position || !playedHere(s,d.playerId,d.week,d.week,d.season)
    || !shownStats(position).every(k => player.ceilings?.[k] === upgrade.ceilings[k])) return false;
  const {results} = s.miniMissions;
  const owner = results.find(r => r.terms.runKey === d.runKey);
  if (owner) return owner.phase === 'complete' && owner.terms.kind === 'unhappyTalk' && owner.terms.people[0].id === d.playerId
    && owner.terms.season === d.season && owner.terms.slot === d.slot && owner.closedAt === d.week + (d.season === s.season
      ? s.competitions!.leagueCareer!.accepted!.startInterval : s.history.find(h => h.season === d.season)!.league!.startInterval);
  const year = s.history.find(h => h.season === d.season)?.league;
  if (!year || results.length !== MINI_MISSION_HISTORY_LIMIT || year.startInterval + d.week > results[results.length-1].acceptedAt
    || year.startInterval + d.week > year.endingInterval) return false;
  let event: unknown;
  try { event = JSON.parse(d.runKey); } catch { return false; }
  if (!Array.isArray(event) || typeof event[2] !== 'string') return false;
  const week = Number(event[2].split('w').pop());
  return count(week,1,d.week - 3) && d.runKey === miniMissionRunKey(d.season,s.clubId,`unhappyTalk-s${d.season}w${week}`);
}

/** A learned position is owned by the one player who completed the story.
 * Match a dated receipt even after sale or retirement. Later seasons can
 * reduce his grades, so today's bars cannot be proof of the original gain. */
function validLearnedProp(s: GameState, player: Player | RetiredPlayerRecord): boolean {
  const d = player.learnedProp;
  if (!d || !exact(d,'runKey','season','week','teacher','rivalId','before') || !text(d.runKey)
    || !count(d.season,1,s.season) || !count(d.week,4) || !person(d.teacher) || d.teacher.id === player.id
    || !validBars(d.before) || d.before.position !== player.position || !['lock','second-row'].includes(player.position)
    || d.rivalId === s.clubId || !s.league.clubs.some(c => c.id === d.rivalId)
    || !playedHere(s,player.id,d.week,d.week,d.season)) return false;
  const {results} = s.miniMissions;
  const owner = results.find(r => r.terms.runKey === d.runKey);
  const year = s.history.find(h => h.season === d.season)?.league;
  if (owner) {
    const t = owner.terms;
    const start = d.season === s.season ? s.competitions!.leagueCareer!.accepted!.startInterval : year?.startInterval;
    return start !== undefined && owner.phase === 'complete' && t.kind === 'rivalUnsettled'
      && t.season === d.season && owner.closedAt === start + d.week && t.rivalId === d.rivalId
      && t.people[0].id === player.id && canonicalLeagueJson(t.people[1]) === canonicalLeagueJson(d.teacher);
  }
  // The mission log rolls off after twelve results. The actual transfer
  // and the two players' spells remain in their career records.
  const teacher = miniMissionMember(s,d.teacher.id);
  if (!year || !teacher || POSITION_GROUPS[teacher.position] !== 'forwards'
    || results.length !== MINI_MISSION_HISTORY_LIMIT || year.startInterval + d.week > results[results.length-1].acceptedAt
    || year.startInterval + d.week > year.endingInterval) return false;
  let event: unknown;
  try { event = JSON.parse(d.runKey); } catch { return false; }
  if (!Array.isArray(event) || typeof event[2] !== 'string') return false;
  const week = Number(event[2].split('w').pop());
  return count(week,1,d.week - 3) && d.runKey === miniMissionRunKey(d.season,s.clubId,`rivalUnsettled-s${d.season}w${week}`)
    && playedHere(s,teacher.id,week,week,d.season)
    && !!player.clubHistory?.spells.some((spell,i,spells) => spell.arrival === 'transfer' && spell.clubId === s.clubId
      && spell.start.season === d.season && count(spell.start.week,week + 1,week + EVENTS.ANSWER_WEEKS)
      && spells[i - 1]?.clubId === d.rivalId && playedHere(s,teacher.id,spell.start.week,spell.start.week,d.season));
}

function validFirstUse(s: GameState, l: MiniMissionLesson | CurfewExchange): boolean {
  if (!l.firstUse || !record(l.firstUse)) return false;
  const {opponent,...play} = l.firstUse;
  if (!text(opponent) || !validLessonPlay(s,l,play)) return false;
  const year = s.history.find(h => h.season === play.season)?.league;
  const c = s.competitions!;
  const elapsed = play.season === s.season ? c.calendar!.elapsedIntervals - c.leagueCareer!.accepted!.startInterval
    : year && year.endingInterval - year.startInterval;
  return elapsed !== undefined && play.week <= elapsed;
}

function validLesson(s: GameState, l: MiniMissionLesson): boolean {
  if (!record(l) || !exact(l,'runKey','season','week','teacher','pupil','skill','xp',...('firstUse' in l ? ['firstUse'] : []))
    || !text(l.runKey) || !count(l.season,1,s.season)
    || !count(l.week,3) || !person(l.teacher) || !person(l.pupil) || l.pupil.id === l.teacher.id
    || !TEACHABLE_TRAITS.includes(l.skill) || !Number.isFinite(l.xp) || l.xp <= 0
    || 'firstUse' in l && !validFirstUse(s,l)) return false;
  const pupil = miniMissionMember(s,l.pupil.id);
  if (!pupil || !hasTrait(pupil.traits,l.skill)
    || !playedHere(s,l.pupil.id,l.week,l.week,l.season) || !playedHere(s,l.teacher.id,l.week,l.week,l.season)) return false;
  const {results} = s.miniMissions;
  const owner = results.find(r => r.terms.runKey === l.runKey);
  const year = s.history.find(h => h.season === l.season)?.league;
  if (owner) {
    const t = owner.terms;
    const start = l.season === s.season ? s.competitions!.leagueCareer!.accepted!.startInterval : year?.startInterval;
    return start !== undefined && owner.phase === 'complete' && t.kind === 'veteranMentor'
      && t.season === l.season && owner.closedAt === start + l.week && t.skill === l.skill
      && canonicalLeagueJson(t.people) === canonicalLeagueJson([l.teacher,l.pupil])
      && owner.log.reduce((sum,row) => sum + (row.xp ?? 0),0) === l.xp;
  }
  // The signed level and weekly breakdown roll off with the source result.
  if (!lessonParticipants(s,l.season,l.teacher.id,l.pupil.id,l.skill) || !plausibleLessonXp(l.xp,2)) return false;
  if (!year || results.length !== MINI_MISSION_HISTORY_LIMIT || year.startInterval + l.week > results[results.length-1].acceptedAt
    || year.startInterval + l.week > year.endingInterval) return false;
  let event: unknown;
  try { event = JSON.parse(l.runKey); } catch { return false; }
  if (!Array.isArray(event) || typeof event[2] !== 'string') return false;
  const week = Number(event[2].split('w').pop());
  return count(week,1,l.week - 2) && l.runKey === miniMissionRunKey(l.season,s.clubId,`veteranMentor-s${l.season}w${week}`);
}

export function validMiniMissions(s: GameState): boolean {
  const m = s.miniMissions;
  if (!record(m) || !exact(m, 'season', 'offered', 'lastOfferedAt', 'eligibleDrawsPassed', 'sheets', 'invitation', 'active', 'results', 'choices',
    ...('conditioning' in m ? ['conditioning'] : []), ...('discoveries' in m ? ['discoveries'] : []), ...('lessons' in m ? ['lessons'] : []), ...('exchanges' in m ? ['exchanges'] : []))
    || 'conditioning' in m && (!Array.isArray(m.conditioning) || !m.conditioning.length || !!s.cardWeek)
    || 'exchanges' in m && (!Array.isArray(m.exchanges) || !m.exchanges.length || !!s.cardWeek)
    || 'lessons' in m && (!Array.isArray(m.lessons) || !m.lessons.length || !!s.cardWeek)
    || 'discoveries' in m && (!Array.isArray(m.discoveries) || !m.discoveries.length || !!s.cardWeek)
    || m.season !== s.season || !count(m.eligibleDrawsPassed, 0, 2) || !Array.isArray(m.offered) || m.offered.length > MINI_MISSION_OFFER_LIMIT
    || !unique(m.offered) || !m.offered.every(k => allowed(s, k)) || !Array.isArray(m.sheets) || m.sheets.length > 2
    || !Array.isArray(m.results) || m.results.length > MINI_MISSION_HISTORY_LIMIT || !Array.isArray(m.choices)) return false;
  const league = s.competitions?.leagueCareer;
  const roles = [...s.squad,...s.freeAgents,...s.playerPopulation.retired,...s.league.clubs.flatMap(c => c.squad ?? [])]
    .filter(p => 'learnedProp' in p);
  if (roles.length && (!league?.accepted || s.cardWeek)) return false;
  if (!league?.accepted) return !m.conditioning && !m.lessons && !m.discoveries && !m.exchanges && m.invitation === null && m.active === null && m.lastOfferedAt === null
    && !m.eligibleDrawsPassed && !m.offered.length && !m.sheets.length && !m.results.length && !m.choices.length;
  const now = s.competitions!.calendar!.elapsedIntervals;
  const start = league.accepted.startInterval;
  if (m.offered.length ? m.lastOfferedAt === null || !count(m.lastOfferedAt, start + 1, now) : m.lastOfferedAt !== null) return false;
  if (league.phase !== 'active' && (m.active !== null || m.invitation !== null || m.choices.length)) return false;
  // Older saves have no sheets. Record only the newest games played since migration.
  if (m.sheets.length) {
    const latest = regularGames(s).sort((a, b) => a.slot! - b.slot!).slice(-m.sheets.length);
    if (latest.length !== m.sheets.length || !m.sheets.every((sheet, i) => validSheet(s, sheet, latest[i]!, start))) return false;
  }
  if (m.invitation !== null && (m.active !== null || !validInvitation(s, m.invitation))) return false;
  if (m.active !== null && !validRun(s, m.active, true, now)) return false;
  if (!m.results.every((r, i) => validRun(s, r, false, now) && (!i || r.closedAt <= m.results[i - 1]!.acceptedAt))) return false;
  const conditioned = m.conditioning ?? [];
  if (!conditioned.every(c => validConditioning(s,c)) || !unique(conditioned.map(c => c.player.id))
    || !unique(conditioned.map(c => c.season))
    || m.active?.terms.kind === 'specialistCoach' && conditioned.some(c => c.player.id === m.active!.terms.people[0]!.id)) return false;
  const exchanges = m.exchanges ?? [];
  if (!exchanges.every(x => validExchange(s,x)) || !unique(exchanges.map(x => x.season))
    || !unique(exchanges.map(x => JSON.stringify([x.player.id,x.from])))) return false;
  if (!roles.every(p => validLearnedProp(s,p)) || !unique(roles.map(p => p.learnedProp!.season))) return false;
  const live = m.invitation ?? m.active;
  const lessons = m.lessons ?? [];
  if (!lessons.every(l => validLesson(s,l)) || !unique(lessons.map(l => l.season))
    || !unique(lessons.map(l => JSON.stringify([l.pupil.id,l.skill])))
    || m.results.some(r => r.phase === 'complete' && r.terms.kind === 'veteranMentor'
      && !lessons.some(l => l.runKey === r.terms.runKey))) return false;
  const discoveries = m.discoveries ?? [];
  if (!discoveries.every(d => validDiscovery(s,d)) || !unique(discoveries.map(d => d.playerId))
    || !unique(discoveries.map(d => d.season))
    || live?.terms.kind === 'unhappyTalk' && discoveries.some(d => d.playerId === live.terms.people[0]!.id)
    || m.results.some(r => r.phase === 'complete' && r.terms.kind === 'unhappyTalk'
      && !discoveries.some(d => d.runKey === r.terms.runKey))) return false;
  const latest = m.offered[m.offered.length - 1];
  if (live && live.terms.kind !== latest) return false;
  const previous = m.results[0];
  if (previous && previous.terms.kind !== latest && m.lastOfferedAt !== null && m.lastOfferedAt < previous.closedAt) return false;
  // Results are newest first. Declines can leave gaps in the offer order.
  const terms = [...(live ? [live.terms] : []), ...m.results.map(r => r.terms)];
  const order = terms.filter(t => t.season === s.season).map(t => m.offered.indexOf(t.kind));
  return unique(terms.map(t => t.runKey)) && unique(terms.map(t => [t.season, t.kind].join(':')))
    && order.every((index, i) => index >= 0 && (!i || index < order[i - 1]!))
    && m.choices.every(choice => validChoice(s, choice, now)) && unique(m.choices.map(c => c.runKey));
}
