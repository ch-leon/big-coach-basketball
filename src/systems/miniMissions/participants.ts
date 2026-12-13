import type { GameState } from '../../core/state';
import {
  MINI_MISSION_HISTORY_LIMIT, type MiniMissionPerson, type MiniMissionRun, type MiniMissionTerms,
} from '../../data/miniMissions';
import { endMiniMission } from './progress';

/** A comparison with the displaced starter is historical. A partner is needed
 * only while they still have a part to play in a remaining step. */
export function requiredMiniMissionPeople(t: MiniMissionTerms, won = 0, used = 0): MiniMissionPerson[] {
  switch (t.kind) {
    case 'unhappyTalk': return [t.people[0]];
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
  const m = s.miniMissions;
  if (!m.active && !m.invitation && !m.choices.length) return s;
  const choices = m.choices.filter(c => c.kind !== 'curfew' || s.squad.some(p => p.id === c.playerId));
  let invitation = m.invitation;
  if (invitation) {
    const options = [invitation.terms, ...(invitation.alternatives ?? [])];
    const valid = options.filter(t => t.people.every((p, i) => miniMissionRoster(s, t, i)?.some(current => current.id === p.id)));
    if (valid.length !== options.length) {
      const [terms, ...alternatives] = valid;
      invitation = terms ? { terms, offeredAt: invitation.offeredAt, ...(alternatives.length ? { alternatives } : {}) } : null;
    }
  }
  const next = choices.length === m.choices.length && invitation === m.invitation ? s
    : { ...s, miniMissions: { ...m, choices, invitation } };
  const gone = m.active && missingMiniMissionPlayer(s, m.active);
  return gone && m.active ? closeMiniMission(next, m.active, `${gone.name} left the club.`) : next;
}
