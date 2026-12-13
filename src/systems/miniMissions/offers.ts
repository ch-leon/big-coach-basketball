// #1356. These dice depend only on the career seed and the named person or draw.
import type { GameState, Player, Position } from '../../core/state';
import type { EventCardDef } from '../../data/events';
import {
  MINI_MISSIONS, MINI_MISSION_OFFER_LIMIT, miniMissionRunKey, type MiniMissionDraw,
  type MiniMissionKind, type MiniMissionRun, type MiniMissionTerms,
} from '../../data/miniMissions';
import { isMissionReservationId } from '../../data/missions';
import { traitLevel } from '../../data/traits';
import { makeRng } from '../../utils/rng';
import { rivalStars } from '../events';
import { effectiveRating, isFieldable } from '../lineup';
import { clubReservations, reservationCovers } from '../playerAvailability';
import { hashString } from '../rivals';
import { miniMissionRoster, requiredMiniMissionPeople } from './participants';
import { miniMissionBookedDate, miniMissionDates } from './settle';
import { miniMissionVariant, type MiniMissionVariant } from './variants';

export function miniMissionDiscoveryRoll(s: GameState, playerId: string): number {
  return makeRng(hashString(`discovery:${s.competitions!.leagueCareer!.scheduleSeed}:${playerId}`)).next();
}

function discovered(s: GameState, id: string): boolean {
  const sheets = s.miniMissions.sheets;
  return sheets.length === 2 && sheets.every(sheet => sheet.bench.includes(id)) && miniMissionDiscoveryRoll(s, id) < 0.1;
}

export function miniMissionDiscoveryCandidate(s: GameState, player: Player, starter: Player, position: Position, gap: number): boolean {
  return discovered(s, player.id) && effectiveRating(starter, position) - effectiveRating(player, position) >= gap;
}

/** Keep the ordinary filters, without reducing the pool to the youngest, oldest
 * or most unhappy. Only the discovery story can waive the grievance threshold. */
function eligibleSubject(s: GameState, card: EventCardDef, t: MiniMissionTerms): boolean {
  if (!card.subject || card.subject === 'rivalStar') return true;
  const player = s.squad.find(p => p.id === t.people[0]?.id);
  if (!player || clubReservations(s).some(r => r.playerId === player.id)) return false;
  switch (card.subject) {
    case 'veteran': return player.age >= 30;
    case 'youngster': return player.age <= 21;
    case 'workhorseTrainee': return player.age <= 21 && traitLevel(player.traits, 'workhorse') < 3;
    case 'unhappy': return player.morale < 45 || discovered(s, player.id);
    case 'star': case 'any': return true;
  }
}

export function miniMissionPreference(seed: number, season: number, week: number): boolean {
  return makeRng(hashString(`mini-mission-preference:${seed}:${season}:${week}`)).next() < 0.5;
}

/** Quote the exact frozen selection. The transfer must still be on the ordinary
 * shortlist and fit the buyer's cap, even though the new man isn't ours yet. */
export function miniMissionSelection(s: GameState, terms: MiniMissionTerms, variant: MiniMissionVariant, fromWeek: number) {
  if (terms.cost > 0 && s.money < terms.cost) return 'The club cannot afford this commitment.';
  const required = requiredMiniMissionPeople(terms);
  const bookings = clubReservations(s);
  const trip = bookings.find(r => isMissionReservationId(r.id));
  const immediate = terms.kind === 'specialistCoach' || terms.kind === 'missedCurfew' || terms.kind === 'preseasonCamp';
  for (const [index, who] of terms.people.entries()) {
    const player = miniMissionRoster(s, terms, index)?.find(p => p.id === who.id);
    if (!player || player.departed || player.junior) return `${who.name} is no longer available.`;
    if (required.includes(who) && (!isFieldable(player) || bookings.some(r =>
      r.playerId === who.id && (r !== trip || immediate) && reservationCovers(r, fromWeek)))) return `${who.name} is unavailable.`;
  }
  const problem = variant.problem(s, terms, fromWeek);
  if (problem) return problem;
  let roster = s;
  if (terms.kind === 'rivalUnsettled') {
    const star = rivalStars(s).find(r => r.player.id === terms.people[0].id && r.club.id === terms.rivalId && r.fee === terms.cost);
    if (!star) return 'The transfer terms have changed.';
    roster = { ...s, squad: [...s.squad, star.player] };
  }
  const run: MiniMissionRun = { terms, acceptedAt: s.competitions!.calendar!.elapsedIntervals + fromWeek - s.week,
    phase: 'active', won: 0, used: 0, log: [] };
  // Check the same dates as a coach who starts the story first. Including
  // the job in the projection would silently postpone a conflicting step.
  const dates = miniMissionDates(roster, run, fromWeek, undefined, bookings.filter(r => r !== trip));
  const clash = trip && miniMissionBookedDate(run, dates, trip.playerId, week => reservationCovers(trip, week));
  if (clash) return `${trip.title} clashes with this commitment in Week ${clash.week}.`;
  if (dates.length < MINI_MISSIONS[terms.kind].goals.length) return 'Too few eligible dates remain this season.';
  return { run, dates };
}

interface Candidate { card: EventCardDef; options: MiniMissionTerms[] }

/** Called only after the weekly chance succeeds. The deck has already checked
 * each non-player condition, including cooldowns and outreach replacements. */
export function miniMissionCandidates(s: GameState, now: number, cards: readonly EventCardDef[]): Candidate[] {
  const m = s.miniMissions;
  if (s.competitions?.leagueCareer?.phase !== 'active' || s.sacked || m.season !== s.season || m.invitation || m.active
    || m.offered.length >= MINI_MISSION_OFFER_LIMIT || m.lastOfferedAt !== null && now - m.lastOfferedAt < 3) return [];
  const candidates: Candidate[] = [];
  for (const card of cards) {
    if (!Object.prototype.hasOwnProperty.call(MINI_MISSIONS, card.id)) continue;
    const kind = card.id as MiniMissionKind;
    if (MINI_MISSIONS[kind].mode !== (s.cardWeek ? 'cardWeek' : 'league') || m.offered.includes(kind)) continue;
    const variant = miniMissionVariant(kind);
    if (!variant) continue;
    const { season, clubId } = s;
    const eventId = `${kind}-s${season}w${s.week}`;
    const runKey = miniMissionRunKey(season, clubId, eventId);
    const options = variant.options(s, { ruleVersion: 1, season, clubId, eventId, runKey }).filter(t =>
      t.kind === kind && t.runKey === runKey && eligibleSubject(s, card, t)
      && typeof miniMissionSelection(s, t, variant, s.week + 1) !== 'string');
    if (options.length) candidates.push({ card, options });
  }
  return candidates;
}

/** A natural hit spends the same budget as a preferred card. Sample a subject
 * uniformly, then keep only alternatives that tell the same player's story. */
export function chooseMiniMission(s: GameState, now: number, candidates: Candidate[], ordinary: EventCardDef): MiniMissionDraw | undefined {
  if (!candidates.length) return;
  const { offered, lastOfferedAt, eligibleDrawsPassed } = s.miniMissions;
  const seed = s.competitions!.leagueCareer!.scheduleSeed;
  const rng = makeRng(hashString(`mini-mission-pick:${seed}:${s.season}:${s.week}`));
  const selected = eligibleDrawsPassed >= 2 || miniMissionPreference(seed, s.season, s.week)
    ? candidates.find(c => c.card.id === 'preseasonCamp') ?? rng.pick(candidates)
    : candidates.find(c => c.card === ordinary);
  if (!selected) return { offered, lastOfferedAt, eligibleDrawsPassed: eligibleDrawsPassed + 1, invitation: null };
  let options = selected.options;
  if (selected.card.subject) {
    const id = rng.pick([...new Set(options.map(t => t.people[0]!.id))]);
    options = options.filter(t => t.people[0]!.id === id);
  }
  const [terms, ...alternatives] = structuredClone(options);
  return { offered: [...offered, terms.kind], lastOfferedAt: now, eligibleDrawsPassed: 0,
    invitation: { terms, offeredAt: now, ...(alternatives.length ? { alternatives } : {}) } };
}
