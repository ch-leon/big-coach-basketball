// The review is ephemeral. The same frozen side and opportunity forecast that
// drive Swap also decide whether this particular advance needs the coach.
import type { GameState } from '../../core/state';
import { MINI_MISSIONS } from '../../data/miniMissions';
import { ROMAN, traitLevel } from '../../data/traits';
import { curfewLabels } from './curfew';
import { automaticSpendWarning } from './headroom';
import { miniMissionSelectionView } from './selection';
import { miniMissionView } from './view';

function activeRisk(s: GameState, bulk: boolean) {
  const run = s.miniMissions?.active;
  if ((run?.terms.kind !== 'unhappyTalk' && run?.terms.kind !== 'rivalUnsettled' && run?.terms.kind !== 'missedCurfew' && run?.terms.kind !== 'specialistCoach') || s.cardWeek || s.sacked || s.competitions?.leagueCareer?.phase !== 'active') return;
  const selection = miniMissionSelectionView(s,run);
  const lineup = selection.irreversible || bulk && selection.spendsSpare;
  const spending = automaticSpendWarning(s,selection);
  if (!lineup && !spending) return;
  const v = miniMissionView(s,run,selection);
  const {runKey,kind} = run.terms;
  const today = v.dates[0];
  const subject = v.subject!;
  const where = subject.starting ? `starting at ${subject.position}` : subject.position === 'bench' ? 'on the bench' : 'out of the side';
  const recruit = v.people[0];
  const who = subject.id === recruit.id ? 'He' : recruit.name;
  const workhorse = kind === 'specialistCoach' && traitLevel(recruit.player?.traits,'workhorse');
  const consequence = v.irreversible
    ? kind === 'missedCurfew' ? 'Mission ends. He loses the trait choice. No extra ban.'
      : workhorse ? `Mission ends. He keeps Workhorse ${ROMAN[workhorse]} and misses the conditioning reward.`
      : kind === 'rivalUnsettled' ? `Mission ends. ${who} stays signed without full fit or the stat gains.`
      : `The breakthrough ends at ${v.earned}/${v.target}. No ability or potential boost.`
    : kind === 'specialistCoach' ? 'This uses the last spare game. He must be on the bench every game left.'
    : `This uses the last spare game. ${who} must start every game left.`;
  const instruction = v.stage === 'beside' ? `First step only · ${v.instruction}`
    : spending && v.stage === 'prop' ? 'Start him at prop' : v.instruction;
  const points = spending && (lineup ? `${spending.label} · ${spending.changes}.`
    : `${spending.label} this week · ${recruit.name}’s ${spending.changes}.`);
  const text = [lineup && `${subject.name} is ${where}. ${consequence}`, points].filter(Boolean).join(' ');
  const fix = [lineup && instruction, spending && (lineup ? 'Settings → Spend points myself' : 'Turn on Spend points myself in Settings.')].filter(Boolean).join(' · ');
  const key = JSON.stringify([runKey, today?.competitionId, today?.fixtureId, s.week, s.lineup, v.selectionKey,
    v.earned, v.remaining, v.irreversible, lineup, spending]);
  return { source:s, key, runKey, title:v.title, irreversible:v.irreversible, lineup, text, fix };
}

/** A coach can advance without opting in. Stop a multi-week run here too,
 * even if the free slot already holds a different mission. */
export function miniMissionRisk(s: GameState, bulk: boolean) {
  const risk = activeRisk(s,bulk);
  const pending = s.miniMissions?.choices.find(c => c.kind === 'curfew');
  const t = pending && s.miniMissions.results.find(r => r.terms.runKey === pending.runKey)?.terms;
  if (t?.kind !== 'missedCurfew' || s.sacked || s.competitions?.leagueCareer?.phase !== 'active')
    return risk && {...risk,choice:false,choiceKey:undefined};
  const {from,to} = curfewLabels(t);
  const note = `Advance and ${t.people[0].name} keeps ${from}. The swap to ${to} closes.`;
  const key = JSON.stringify([risk?.key,pending,t]);
  return {source:s,key,runKey:risk?.runKey ?? t.runKey,title:risk?.title ?? MINI_MISSIONS[t.kind].title,
    choice:true,choiceKey:t.runKey,irreversible:risk?.irreversible ?? false,lineup:risk?.lineup ?? false,
    text:[risk?.text,note].filter(Boolean).join(' '),fix:risk?.fix ?? ''};
}

export type MiniMissionRisk = NonNullable<ReturnType<typeof miniMissionRisk>>;
