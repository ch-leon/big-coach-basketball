// Two weeks on the stairs (#1362). The ordinary reply grants Workhorse I.
// Two official bench sheets buy the second level and the remaining Stamina.
import { PROGRESSION } from '../../config';
import type { GameState, Player } from '../../core/state';
import type { ConditioningRecord, ConditioningTerms, MiniMissionResult } from '../../data/miniMissions';
import { shownStats } from '../../data/player';
import { hasTrait, ROMAN, traitLevel, withTrait } from '../../data/traits';
import { isFieldable } from '../lineup';
import { adjustedXp, ageMod, injuryMult, traitMult, xpBonusFacilities, xpText } from '../training';
import { hasRecentMiniMissionSheets } from './facts';
import { availableGain } from './headroom';
import type { MiniMissionVariant } from './variants';

export const CONDITIONING_FEE = 8000;
export const STAMINA_GAIN = 6;
export const CONDITIONING_MAX_AGE = 21;

function eligible(s: GameState, p: Player) {
  return !p.junior && !p.departed && p.age <= CONDITIONING_MAX_AGE && isFieldable(p) && !hasTrait(p.traits,'workhorse')
    && shownStats(p.position).includes('stamina') && availableGain(p,'stamina',STAMINA_GAIN) === STAMINA_GAIN
    && s.miniMissions.sheets.length === 2 && s.miniMissions.sheets.every(sheet => sheet.starters.includes(p.id));
}

export function conditioningPrice(s: GameState, before: Player, paid: Player) {
  const facilities = xpBonusFacilities(s);
  const weekly = (p: Player) => adjustedXp(p,PROGRESSION.WEEKLY_XP,facilities);
  const starter = adjustedXp(paid,PROGRESSION.STARTER_XP,facilities);
  const bench = adjustedXp(paid,PROGRESSION.BENCH_XP,facilities);
  const finished = weekly({...paid,traits:withTrait(paid.traits,'workhorse',2)});
  return {weekly:weekly(before),paid:weekly(paid),finished,starter,bench,gap:starter-bench};
}

function conditioningReward(p: Player) {
  const level = traitLevel(p.traits,'workhorse');
  const trait = level === 2 || level === 3 ? `Keeps Workhorse ${ROMAN[level]}` : 'Workhorse II';
  return `${trait} · +${xpText(availableGain(p,'stamina',STAMINA_GAIN))} Stamina`;
}

export const conditioning: MiniMissionVariant = {
  statGains:{stamina:STAMINA_GAIN},
  options(s,base) {
    if (s.cardWeek || !hasRecentMiniMissionSheets(s)) return [];
    return s.squad.filter(p => eligible(s,p)).map((p): ConditioningTerms => ({
      ...base,kind:'specialistCoach',cost:CONDITIONING_FEE,people:[{id:p.id,name:p.name}],
      stamina:p.stats.stamina,ceiling:p.ceilings.stamina!,
    }));
  },
  problem(s,t) {
    const player = s.squad.find(p => p.id === t.people[0]?.id);
    return !s.cardWeek && t.kind === 'specialistCoach' && player && eligible(s,player) ? null
      : 'He needs two recent starts, no Workhorse and room for six Stamina points.';
  },
  reward(s,t) {
    const p = s.squad.find(p => p.id === t.people[0]?.id);
    return p ? conditioningReward(p) : '';
  },
};

export function finishConditioning(s: GameState, result: MiniMissionResult): GameState {
  const t = result.terms;
  if (result.phase !== 'complete' || t.kind !== 'specialistCoach') return s;
  const records = s.miniMissions.conditioning ?? [];
  const player = t.people[0];
  const p = s.squad.find(p => p.id === player.id);
  const level = traitLevel(p?.traits,'workhorse');
  if (!p || !level || records.some(r => r.runKey === t.runKey || r.player.id === player.id)) return s;
  const record: ConditioningRecord = {runKey:t.runKey,season:s.season,week:s.week,player,stamina:p.stats.stamina,
    ceiling:p.ceilings.stamina!,level,youngGun:hasTrait(p.traits,'youngGun')};
  const gain = availableGain(p,'stamina',STAMINA_GAIN);
  const stats = {...p.stats,stamina:p.stats.stamina + gain};
  const traits = withTrait(p.traits,'workhorse',2);
  const reason = `${player.name} · ${conditioningReward(p)}`;
  return {...s,squad:s.squad.map(current => current === p ? {...p,stats,traits} : current),
    miniMissions:{...s.miniMissions,conditioning:[...records,record],
      results:s.miniMissions.results.map(r => r === result ? {...r,reason} : r)}};
}

// Standard League has no passive building bonus. All trainees are in the
// youngest age bracket for the whole season of the award.
export function conditioningTrainingXp(report: Pick<NonNullable<ConditioningRecord['training']>,'level'|'youngGun'|'injured'>) {
  const work = withTrait([],'workhorse',report.level);
  const traits = report.youngGun ? withTrait(work,'youngGun') : work;
  return adjustedXp({age:CONDITIONING_MAX_AGE,traits},PROGRESSION.WEEKLY_XP * injuryMult({injuredWeeks:Number(report.injured)}),[]);
}

export function conditioningStamina(c: ConditioningRecord) {
  const before = c.stamina;
  const after = Math.min(c.ceiling,before + STAMINA_GAIN);
  return {before,after,text:`Stamina ${xpText(before)} → ${xpText(after)} · Ceiling ${xpText(c.ceiling)}`};
}

export function conditioningTrainingText(c: ConditioningRecord) {
  const report = c.training ?? {level:c.level === 3 ? 3 : 2,injured:false,youngGun:c.youngGun};
  const rate = traitMult({traits:withTrait([],'workhorse',report.level)});
  const bonus = report.youngGun ? ` ×${traitMult({traits:withTrait([],'youngGun')})} Young Gun` : '';
  const injury = report.injured ? ` ×${injuryMult({injuredWeeks:1})} injured` : '';
  const when = c.training ? `Week ${c.training.week} training` : 'Fit week';
  const xp = c.training?.xp ?? conditioningTrainingXp(report);
  return `${when} · Workhorse ${ROMAN[report.level]} · ${PROGRESSION.WEEKLY_XP} base ×${ageMod(CONDITIONING_MAX_AGE)} age ×${rate}${bonus}${injury} = ${xpText(xp)} XP`;
}
