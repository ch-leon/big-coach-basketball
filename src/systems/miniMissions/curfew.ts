// Earn the jumper back (#1361). Only a risky trait already owned by the
// youngster can be offered, and only while the replacement is still new.
import { elapsedInterval } from '../../core/season';
import type { GameState, Player } from '../../core/state';
import { CURFEW_EXCHANGES, type CurfewRecord, type CurfewSource, type CurfewTerms, type MiniMissionResult, type MiniMissionRun } from '../../data/miniMissions';
import { hasTrait, traitLevel, traitLabel, type TraitId } from '../../data/traits';
import { isFieldable, LINEUP_SLOTS, playerFit, type Resolved } from '../lineup';
import { scheduledClubFixtures } from '../playerAvailability';
import { lessonConflict } from './mentoring';
import type { MiniMissionVariant } from './variants';

export function curfewEligible(p: Player, t: CurfewTerms) {
  return !p.departed && !p.junior && p.age <= 21 && t.cost === 0 && t.to === CURFEW_EXCHANGES[t.from]
    && t.level > 0 && traitLevel(p.traits,t.from) === t.level && p.traits.filter(x => x.id === t.from).length === 1
    && !hasTrait(p.traits,t.to);
}

export function curfewLabels(t: Pick<CurfewTerms,'from'|'to'|'level'>) {
  return { from:traitLabel({id:t.from,level:t.level}), to:traitLabel({id:t.to,level:t.level}) };
}

export function curfewDecision(r: MiniMissionResult, decision: NonNullable<CurfewRecord['decision']>): MiniMissionResult {
  const {terms:t} = r;
  if (t.kind !== 'missedCurfew' || !r.curfew) return r;
  const {from,to} = curfewLabels(t);
  const who = t.people[0].name;
  const reason = decision === 'pending' ? `${who} earned a choice. Keep ${from} or swap for ${to}.`
    : decision === 'swap' ? `${who} swapped ${from} for ${to}.`
    : `${who} kept ${from}. Passed on ${to}.${decision === 'default' ? ' Time ran out.' : decision === 'left' ? ' He left the club.' : ''}`;
  return {...r,reason,curfew:{...r.curfew,decision}};
}

/** An existing card may hold other students, or a different mentor who can
 * teach this player. Do not silently invalidate any of those signed terms. */
export function curfewSwapProblem(s: GameState, t: CurfewTerms) {
  const id = t.people[0].id;
  const player = s.squad.find(p => p.id === id);
  if (!player || !curfewEligible(player,t)) return 'The player or trait has changed.';
  const active = lessonConflict(s,id,t.to);
  if (active) return active;
  const i = s.miniMissions.invitation;
  if (i && [i.terms,...(i.alternatives ?? []),...(i.otherMentors ?? [])].some(o =>
    o.kind === 'veteranMentor' && o.people[1].id === id && o.skill === t.to))
    return 'Offload King is also on offer in Pass it on. Answer that decision first.';
  return;
}

/** Do not change an offered, promised or unclaimed skill through a second
 * decision. This covers legacy effects that specify the trait directly. */
export function curfewTraitConflict(s: GameState, playerId: string | undefined, skill: TraitId) {
  const m = s.miniMissions;
  if (!m || !playerId) return;
  if (m.exchanges?.some(x => x.player.id === playerId && x.from === skill))
    return 'This trait was exchanged in Earn the jumper back.';
  const i = m.invitation;
  const terms = [m.active?.terms,i?.terms,...(i?.alternatives ?? []),
    ...m.results.filter(r => r.curfew?.decision === 'pending').map(r => r.terms)];
  if (terms.some(t => t?.kind === 'missedCurfew' && t.people[0].id === playerId && (t.from === skill || t.to === skill)))
    return 'Resolve Earn the jumper back before changing this trait.';
  return;
}

/** A completed run frees the slot immediately. Only the earned, still-live
 * choice can change the original trait, keeping every unrelated trait. */
export function resolveCurfewChoice(s: GameState, runKey: string, decision: 'swap' | 'keep'): GameState | string {
  const m = s.miniMissions;
  const claim = m.choices.find(c => c.runKey === runKey);
  const result = m.results.find(r => r.terms.runKey === runKey);
  if (claim?.kind !== 'curfew' || claim.expiresAt !== elapsedInterval(s) || result?.terms.kind !== 'missedCurfew'
    || result.curfew?.decision !== 'pending' || decision !== 'keep' && decision !== 'swap') return 'This choice has closed.';
  const t = result.terms;
  const next = {...m,choices:m.choices.filter(c => c !== claim),
    results:m.results.map(r => r === result ? curfewDecision(r,decision) : r)};
  if (decision === 'keep') return {...s,miniMissions:next};
  const reason = curfewSwapProblem(s,t);
  if (reason) return reason;
  const {from,to,level,season} = t;
  const week = result.closedAt - s.competitions!.leagueCareer!.accepted!.startInterval;
  const receipt = {runKey,player:t.people[0],from,to,level,season,week};
  const squad = s.squad.map(p => p.id === claim.playerId
    ? {...p,traits:p.traits.map(x => x.id === from ? {id:to,level} : x)} : p);
  return {...s,squad,miniMissions:{...next,exchanges:[...(m.exchanges ?? []),receipt]}};
}

/** Departures and the next advance both mean keep, even if a new mission
 * owns the active slot. Never infer a swap from a missing claim. */
export function expireCurfewChoice(s: GameState, advancing = false) {
  const m = s.miniMissions;
  const c = m.choices.find(c => c.kind === 'curfew');
  if (!c || c.kind !== 'curfew') return m;
  const left = !s.squad.some(p => p.id === c.playerId);
  if (!left && !(advancing && c.expiresAt <= elapsedInterval(s))) return m;
  return {...m,choices:m.choices.filter(choice => choice !== c),
    results:m.results.map(r => r.terms.runKey === c.runKey ? curfewDecision(r,left ? 'left' : 'default') : r)};
}

/** Freeze the jumper to compare when he earns his start. A reserve can
 * challenge for his best position, and a starter for the slot he held. */
export function curfewCover(player: Player, before: Resolved, after: Resolved) {
  const starting = before.starters.findIndex(p => p?.id === player.id);
  const fit = LINEUP_SLOTS.map(pos => playerFit(player,pos));
  const slot = starting >= 0 ? starting : fit.indexOf(Math.max(...fit));
  const reserve = after.bench.find(p => !before.bench.includes(p));
  return {slot, starter:after.starters[slot], reserve, fewer:after.bench.length < before.bench.length,
    short:after.starters.filter(Boolean).length < LINEUP_SLOTS.length};
}

/** At kick-off we still know which incident is being served. The normal
 * suspension tick will consume it before the match facts are settled. */
export function curfewStandDown(s: GameState, run: MiniMissionRun) {
  const {terms:t,curfew:c} = run;
  if (t.kind !== 'missedCurfew' || run.won !== 0 || c?.ruling !== 'ban' || c.servedAt !== undefined
    || c.incidentId !== t.eventId || s.squad.find(p => p.id === t.people[0].id)?.suspendedWeeks !== 1) return;
  const first = Math.min(...scheduledClubFixtures(s,s.week).map(f => f.slot));
  if (Number.isFinite(first)) return {runKey:t.runKey,playerId:t.people[0].id,slot:elapsedInterval(s) + first - s.week};
  return;
}

export const curfew: MiniMissionVariant = {
  commitments(s,run) {
    const standDown = curfewStandDown(s,run);
    return standDown ? {standDown} : {};
  },
  options(s,base) {
    if (s.cardWeek) return [];
    const options: CurfewTerms[] = [];
    for (const p of s.squad) {
      if (!isFieldable(p) || p.age > 21) continue;
      for (const from of Object.keys(CURFEW_EXCHANGES) as CurfewSource[]) {
        const level = traitLevel(p.traits,from);
        if (!level) continue;
        const t: CurfewTerms = {...base,kind:'missedCurfew',cost:0,people:[{id:p.id,name:p.name}],from,to:CURFEW_EXCHANGES[from],level};
        if (curfewEligible(p,t)) options.push(t);
      }
    }
    return options;
  },
  problem(s,t) {
    return !s.cardWeek && t.kind === 'missedCurfew' && s.squad.some(p => p.id === t.people[0].id && curfewEligible(p,t))
      ? null : 'The player or trait has changed. Check the decision again.';
  },
  reward(_s,t) {
    if (t.kind !== 'missedCurfew') return '';
    const {from,to} = curfewLabels(t);
    return `Earn the option to trade ${from} for ${to}.`;
  },
};
