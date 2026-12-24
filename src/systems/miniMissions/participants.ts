import type { GameState, Player } from '../../core/state';
import type { RetiredPlayerRecord } from '../../data/playerCareer';
import {
  MINI_MISSION_HISTORY_LIMIT, type MiniMissionPerson, type MiniMissionRun, type MiniMissionTerms,
} from '../../data/miniMissions';
import { endMiniMission } from './progress';
import { expireCurfewChoice } from './curfew';

// Older player records may carry unrelated fields. Freeze only the six
// supported stats while leaving the original player intact.
export function miniMissionBars({position,stats,ceilings}: Player) {
  const {speed,strength,stamina,handling,shooting,hoopsIQ} = stats;
  return {position,stats:{speed,strength,stamina,handling,shooting,hoopsIQ},ceilings:{...ceilings}};
}

export function miniMissionMember(s: GameState, id: string) {
  return s.squad.find(p => p.id === id) ?? s.freeAgents.find(p => p.id === id)
    ?? s.playerPopulation.retired.find(p => p.id === id) ?? s.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === id);
}

// Only a snapshot in the retirement registry stops ageing. Extra fields on a
// live player cannot change the season their current age belongs to.
export function miniMissionAgeAt(s: GameState, player: Player | RetiredPlayerRecord, season: number): number {
  const retired = s.playerPopulation.retired.find(record => record === player);
  return player.age - ((retired?.retiredAt.season ?? s.season) - season);
}

// Club spells use season-local weeks. Include both endpoints because a player
// can sign before kick-off or leave after the match in the same week.
export function clubsAt(s: GameState, id: string, season: number, week: number, throughWeek = week): string[] {
  return miniMissionMember(s,id)?.clubHistory?.spells.filter(({ start, end }) =>
    (start.season < season || start.season === season && start.week <= throughWeek)
    && (!end || end.season > season || end.season === season && end.week >= week))
    .map(spell => spell.clubId) ?? [];
}

/** A comparison with the displaced starter is historical. A partner is needed
 * only while they still have a part to play in a remaining step. */
export function requiredMiniMissionPeople(t: MiniMissionTerms, won = 0, used = 0): MiniMissionPerson[] {
  switch (t.kind) {
    case 'unhappyTalk': return [t.people[0]];
    case 'specialistCoach': return won < 2 ? t.people : [];
    case 'rivalUnsettled': return won ? [t.people[0]] : t.people;
    case 'homesick': return won >= 2 ? [t.people[0]] : t.people;
    case 'stormDamage': case 'councilClinics': return t.people.slice(won);
    case 'tvFeature': return t.people.filter(p => t.votes.slice(used).some(v => v.reserveId === p.id));
    default: return t.people;
  }
}

export function missingMiniMissionPlayer(s: GameState, run: MiniMissionRun): MiniMissionPerson | undefined {
  return requiredMiniMissionPeople(run.terms, run.won, run.used).find(p => !s.squad.some(current => current.id === p.id));
}

export function miniMissionRoster(s: GameState, t: MiniMissionTerms, i: number) {
  return i === 0 && t.kind === 'rivalUnsettled' ? s.league.clubs.find(c => c.id === t.rivalId)?.squad : s.squad;
}

export function closeMiniMission(s: GameState, run: MiniMissionRun, reason: string): GameState {
  const result = endMiniMission(run, s.competitions!.calendar!.elapsedIntervals, reason);
  const results = [result, ...s.miniMissions.results].slice(0, MINI_MISSION_HISTORY_LIMIT);
  return { ...s, miniMissions: { ...s.miniMissions, active: null, results } };
}

/** Reconcile in the same candidate as a move, before the next save or settlement. */
export function reconcileMiniMissionRoster(s: GameState): GameState {
  const m = expireCurfewChoice(s);
  if (!m.active && !m.invitation && m === s.miniMissions) return s;
  let invitation = m.invitation;
  if (invitation) {
    const options = [invitation.terms, ...(invitation.alternatives ?? [])];
    const valid = options.filter(t => t.people.every((p, i) => miniMissionRoster(s, t, i)?.some(current => current.id === p.id)));
    const otherMentors = invitation.otherMentors?.filter(t => t.people.every(p => s.squad.some(player => player.id === p.id)));
    if (valid.length !== options.length || otherMentors?.length !== invitation.otherMentors?.length) {
      const [terms, ...alternatives] = valid;
      invitation = terms ? { terms, offeredAt: invitation.offeredAt, ...(alternatives.length ? { alternatives } : {}),
        ...(otherMentors?.length ? {otherMentors} : {}) } : null;
    }
  }
  const next = m === s.miniMissions && invitation === m.invitation ? s
    : { ...s, miniMissions: { ...m, invitation } };
  const gone = m.active && missingMiniMissionPlayer(s, m.active);
  return gone && m.active ? closeMiniMission(next, m.active, `${gone.name} left the club.`) : next;
}
