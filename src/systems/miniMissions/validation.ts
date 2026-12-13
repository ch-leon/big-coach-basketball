// #1353. Called after the save boundary has checked the calendar, rosters and deck.
// Check every nested field here before trusting its declared TypeScript type.
import { EVENTS } from '../../config';
import type { CompetitionFixture } from '../../data/competition';
import type { GameState } from '../../core/state';
import { elapsedInterval } from '../../core/season';
import { canonicalLeagueJson } from '../../data/leagueCareer';
import { POSITION_GROUPS, POSITIONS } from '../../data/player';
import { BENCH } from '../../match/league/bench';
import { LINEUP_SLOTS } from '../lineup';
import { regularMiniMissionGames } from './facts';
import { miniMissionRoster, requiredMiniMissionPeople } from './participants';
import {
  MINI_MISSIONS, MINI_MISSION_HISTORY_LIMIT, MINI_MISSION_OFFER_LIMIT,
  miniMissionFixtureKey, miniMissionRunKey, miniMissionTickKey,
  type MiniMissionChoice, type MiniMissionInvitation, type MiniMissionKind, type MiniMissionPerson,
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

function validTerms(s: GameState, t: MiniMissionTerms): boolean {
  if (!record(t) || t.ruleVersion !== 1 || !allowed(s, t.kind) || !count(t.season, 1, s.season)
    || t.clubId !== s.clubId || !text(t.eventId) || t.runKey !== miniMissionRunKey(t.season, t.clubId, t.eventId)
    || !count(t.cost) || !Array.isArray(t.people) || !t.people.every(person)) return false;
  const ids = t.people.map(p => p.id);
  if (!unique(ids)) return false;
  const fields = (...extra: string[]) => exact(t, 'ruleVersion', 'kind', 'season', 'clubId', 'eventId', 'runKey', 'cost', 'people', ...extra);
  switch (t.kind) {
    case 'unhappyTalk':
      return fields('profile') && ids.length === 2 && Object.values(POSITION_GROUPS).includes(t.profile);
    case 'veteranMentor':
      return fields('skill') && ids.length === 2 && ['offloadKing', 'bigBoot', 'finisher'].includes(t.skill);
    case 'rivalUnsettled':
      return fields('rivalId') && ids.length === 2 && t.rivalId !== s.clubId && s.league.clubs.some(c => c.id === t.rivalId);
    case 'missedCurfew':
      return fields('from', 'level') && ids.length === 1 && ['hothead', 'gambler', 'razzleDazzle'].includes(t.from) && count(t.level, 1, 3);
    case 'preseasonCamp':
      return fields('slots') && ids.length === 2 && Array.isArray(t.slots) && t.slots.length === 2 && t.slots.every(role) && unique(t.slots);
    case 'specialistCoach': case 'captainFuming':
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
  const required: MiniMissionPerson[] = run ? requiredMiniMissionPeople(t, run.won, run.used) : t.people;
  return t.people.every((p, i) => {
    const roster = run ? s.squad : miniMissionRoster(s, t, i);
    const player = roster?.find(current => current.id === p.id);
    if (!player && run && !required.includes(p)) {
      const acceptedWeek = run.acceptedAt - s.competitions!.leagueCareer!.accepted!.startInterval + 1;
      return playedHere(s, p.id, acceptedWeek, s.week);
    }
    return !!player && (i !== 0 || t.kind !== 'unhappyTalk' || t.profile === POSITION_GROUPS[player.position]);
  });
}

// The event is drawn inside the tick, before that week's interval is committed.
// Its canonical ID still dates an accepted run after the pending card is gone.
function offerSlot(t: MiniMissionTerms, start: number): number {
  const prefix = `${t.kind}-s${t.season}w`;
  const week = Number(t.eventId.slice(prefix.length));
  return count(week, 1) && t.eventId === prefix + week ? start + week : NaN;
}

function validInvitation(s: GameState, invitation: MiniMissionInvitation): boolean {
  if (!exact(invitation, 'terms', 'offeredAt') && !exact(invitation, 'terms', 'offeredAt', 'alternatives')) return false;
  const { terms: t, offeredAt } = invitation;
  if (!validTerms(s, t) || t.season !== s.season || offeredAt !== s.miniMissions.lastOfferedAt) return false;
  const events = s.eventDeck.pending.filter(e => e.id === t.eventId);
  const e = events[0];
  const start = s.competitions!.leagueCareer!.accepted!.startInterval;
  if (events.length !== 1 || !e || e.season !== s.season || e.cardId !== t.kind || !count(e.week, 1, s.week)
    || start + e.week !== offeredAt || offerSlot(t, start) !== offeredAt
    || e.expiresAt !== offeredAt + EVENTS.ANSWER_WEEKS || e.expiresAt < elapsedInterval(s)) return false;
  if ('alternatives' in invitation && (!Array.isArray(invitation.alternatives) || !invitation.alternatives.length)) return false;
  const options = [t, ...(invitation.alternatives ?? [])];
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

// Club spells use season-local weeks. Include both endpoints because a player
// can sign before kick-off or leave after the match in the same week.
function playedHere(s: GameState, id: string, week: number, throughWeek = week): boolean {
  const player = s.squad.find(p => p.id === id) ?? s.freeAgents.find(p => p.id === id)
    ?? s.playerPopulation.retired.find(p => p.id === id) ?? s.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === id);
  return !!player?.clubHistory?.spells.some(({ clubId, start, end }) => clubId === s.clubId
    && (start.season < s.season || start.season === s.season && start.week <= throughWeek)
    && (!end || end.season > s.season || end.season === s.season && end.week >= week));
}

function validSheet(s: GameState, sheet: MiniMissionSheet, f: CompetitionFixture, start: number): boolean {
  if (!exact(sheet, 'slot', 'competitionId', 'fixtureId', 'starters', 'bench', 'captain') || sheet.slot !== start + f.slot!
    || !Array.isArray(sheet.starters) || sheet.starters.length !== LINEUP_SLOTS.length || !text(sheet.captain) || !sheet.starters.includes(sheet.captain)
    || !Array.isArray(sheet.bench) || sheet.bench.length > BENCH.size) return false;
  const ids = [...sheet.starters.filter(id => id !== null), ...sheet.bench];
  return f.competitionId === sheet.competitionId && f.id === sheet.fixtureId && unique(ids)
    && ids.every(id => text(id) && playedHere(s, id, f.slot!));
}

function validFactKey(s: GameState, t: MiniMissionTerms, slot: number, key: string): boolean {
  if (MINI_MISSIONS[t.kind].unit !== 'league') return key === miniMissionTickKey(t.runKey, t.season, slot);
  if (t.season === s.season) {
    const week = slot - s.competitions!.leagueCareer!.accepted!.startInterval;
    const f = regularGames(s).find(game => game.slot === week);
    return !!f && key === miniMissionFixtureKey(t.runKey, f.competitionId, f.id);
  }
  // The full fixture list is pruned. Its division identity survives in the season record.
  const id = s.history.find(h => h.season === t.season)?.league?.instanceId;
  try {
    const tuple: unknown = JSON.parse(key);
    return !!id && Array.isArray(tuple) && text(tuple[2]) && key === miniMissionFixtureKey(t.runKey, id, tuple[2]);
  } catch { return false; }
}

function validRun(s: GameState, r: MiniMissionRun | MiniMissionResult, active: boolean, now: number): boolean {
  if (!exact(r, 'terms', 'acceptedAt', 'phase', 'won', 'used', 'log', ...(active ? [] : ['closedAt', 'reason', 'reviewed']))
    || !validTerms(s, r.terms) || !Array.isArray(r.log)) return false;
  const t = r.terms;
  const season = t.season === s.season ? s.competitions!.leagueCareer!.accepted : s.history.find(h => h.season === t.season)?.league;
  const end = season && 'endingInterval' in season ? season.endingInterval : now;
  if (!season || s.eventDeck.pending.some(e => e.id === t.eventId && e.season === t.season)) return false;
  const offeredAt = offerSlot(t, season.startInterval);
  if (!count(r.acceptedAt, offeredAt, Math.min(end, offeredAt + EVENTS.ANSWER_WEEKS - 1))) return false;
  const m = s.miniMissions;
  if (t.season === s.season && t.kind === m.offered[m.offered.length - 1] && offeredAt !== m.lastOfferedAt) return false;
  const { goals, budget } = MINI_MISSIONS[t.kind];
  let won = 0, used = 0, last = r.acceptedAt;
  const possible = () => won < goals.length && goals.length - won <= budget - used;
  const seen = new Set<string>();
  for (const row of r.log) {
    if (!possible() || !exact(row, 'slot', 'key', 'proof', 'reason') || !count(row.slot, last + 1, end) || !text(row.reason)
      || !text(row.key) || seen.has(row.key) || !validFactKey(s, t, row.slot, row.key)) return false;
    seen.add(row.key);
    last = row.slot;
    if (row.proof === 'pause') continue;
    if (row.proof !== 'miss' && !goals.some(goal => goal === row.proof)) return false;
    used++;
    if (row.proof === goals[won]) won++;
  }
  if (won !== r.won || used !== r.used) return false;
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
    && owner.terms.kind === 'missedCurfew' && owner.terms.people[0].id === choice.playerId
    && s.squad.some(p => p.id === choice.playerId) && choice.expiresAt === owner.closedAt + 1 && now < choice.expiresAt;
  return choice.kind === 'junior' && exact(choice, 'kind', 'runKey', 'picksLeft')
    && owner.terms.kind === 'councilClinics' && count(choice.picksLeft, 1, 2);
}

export function validMiniMissions(s: GameState): boolean {
  const m = s.miniMissions;
  if (!exact(m, 'season', 'offered', 'lastOfferedAt', 'eligibleDrawsPassed', 'sheets', 'invitation', 'active', 'results', 'choices')
    || m.season !== s.season || !count(m.eligibleDrawsPassed, 0, 2) || !Array.isArray(m.offered) || m.offered.length > MINI_MISSION_OFFER_LIMIT
    || !unique(m.offered) || !m.offered.every(k => allowed(s, k)) || !Array.isArray(m.sheets) || m.sheets.length > 2
    || !Array.isArray(m.results) || m.results.length > MINI_MISSION_HISTORY_LIMIT || !Array.isArray(m.choices)) return false;
  const league = s.competitions?.leagueCareer;
  if (!league?.accepted) return m.invitation === null && m.active === null && m.lastOfferedAt === null
    && !m.eligibleDrawsPassed && !m.offered.length && !m.sheets.length && !m.results.length && !m.choices.length;
  const now = s.competitions!.calendar!.elapsedIntervals;
  const start = league.accepted.startInterval;
  if (m.offered.length ? m.lastOfferedAt === null || !count(m.lastOfferedAt, start + 1, now) : m.lastOfferedAt !== null) return false;
  if (league.phase !== 'active' && (m.active !== null || m.invitation !== null || m.choices.length)) return false;
  if (m.invitation !== null && (m.active !== null || !validInvitation(s, m.invitation))) return false;
  if (m.active !== null && !validRun(s, m.active, true, now)) return false;
  // Older saves have no sheets. Record only the newest games played since migration.
  if (m.sheets.length) {
    const latest = regularGames(s).sort((a, b) => a.slot! - b.slot!).slice(-m.sheets.length);
    if (latest.length !== m.sheets.length || !m.sheets.every((sheet, i) => validSheet(s, sheet, latest[i]!, start))) return false;
  }
  if (!m.results.every((r, i) => validRun(s, r, false, now) && (!i || r.closedAt <= m.results[i - 1]!.acceptedAt))) return false;
  const live = m.invitation ?? m.active;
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
