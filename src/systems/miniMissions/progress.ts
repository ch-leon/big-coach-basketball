// #1355. A log entry is also the receipt for this run and unit, including a pause.
import { MINI_MISSIONS, type MiniMissionLogEntry, type MiniMissionResult, type MiniMissionRun, type MiniMissionUnit } from '../../data/miniMissions';

export interface MiniMissionFact extends MiniMissionLogEntry { unit: MiniMissionUnit }
type Progress = MiniMissionRun | MiniMissionResult;

export function endMiniMission(run: Progress, closedAt: number, reason: string): MiniMissionResult {
  if (run.phase !== 'active') return run;
  const result: MiniMissionResult = { ...run, phase:'ended', closedAt, reason, reviewed:false };
  if (run.curfew?.omitAt !== undefined) {
    const {omitAt,...curfew} = run.curfew;
    result.curfew = curfew;
  }
  return result;
}

export function miniMissionLastChance(run: Progress, opportunities = Infinity): boolean {
  const { goals, budget } = MINI_MISSIONS[run.terms.kind];
  return run.phase === 'active' && goals.length - run.won === Math.min(opportunities, budget - run.used);
}

export function stepMiniMission(run: Progress, fact: MiniMissionFact): Progress {
  const { unit, goals, budget } = MINI_MISSIONS[run.terms.kind];
  if (run.phase !== 'active' || unit !== fact.unit || fact.slot <= (run.log[run.log.length - 1]?.slot ?? run.acceptedAt)
    || run.log.some(row => row.key === fact.key)) return run;
  const { key, slot, proof, reason, opponent } = fact;
  const logged = { ...run, log: [...run.log, { key, slot, proof, reason, ...(opponent ? {opponent} : {}), ...(fact.xp !== undefined ? {xp:fact.xp} : {}) }] };
  if (proof === 'pause') return logged;
  const used = run.used + 1;
  const won = run.won + Number(goals[run.won] === proof);
  const next = { ...logged, used, won };
  if (won === goals.length) return { ...next, phase: 'complete', closedAt: slot, reason, reviewed: false };
  if (goals.length - won > budget - used) return endMiniMission(next, slot, reason);
  return next;
}
