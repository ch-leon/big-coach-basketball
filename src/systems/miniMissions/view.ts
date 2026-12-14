// Read the current instruction once for every surface. Only the saved counters
// and evidence can put a tick beside a goal. Never infer past play from today's team.
import type { GameState } from '../../core/state';
import { MINI_MISSIONS, miniMissionFixtureKey, type MiniMissionPerson, type MiniMissionProof, type MiniMissionResult, type MiniMissionRun,
  type MiniMissionTerms } from '../../data/miniMissions';
import { POSITION_GROUPS } from '../../data/player';
import { TRAITS } from '../../data/traits';
import { effectiveRating, LINEUP_SLOTS, playerFit, spotOf, type Spot } from '../lineup';
import { regularMiniMissionGames } from './facts';
import { miniMissionRoster } from './participants';
import { miniMissionBenchSwap, miniMissionSelectionView, type MiniMissionSelection } from './selection';
import type { MiniMissionDate } from './settle';
import { xpText } from '../training';
import { miniMissionVariant } from './variants';

export type MiniMissionProgress = MiniMissionRun | MiniMissionResult;
export type MiniMissionAction = 'swap' | 'captain' | 'drills' | 'volunteer' | 'helper' | 'leave' | 'junior' | 'curfew';
const steps: Record<Exclude<MiniMissionProof, 'miss' | 'pause'>, string> = {
  start: 'Start', lesson: 'Lesson', beside: 'Start beside the prop', prop: 'Start at prop', out: 'Sit out',
  bench: 'Bench', pair: 'Start together', vote: 'Fan selection', leave: 'Leave', homeStart: 'Home start',
  crew: 'Helper', filmAndCaptain: 'Film and captain', clinic: 'Clinic',
};
const slotName = (slot: number) => LINEUP_SLOTS[slot] === 'winger' ? `wing ${slot - LINEUP_SLOTS.indexOf('winger') + 1}` : LINEUP_SLOTS[slot];
const roles = (terms: MiniMissionTerms) => terms.kind === 'unhappyTalk'
  ? [...new Set(LINEUP_SLOTS.filter(p => POSITION_GROUPS[p] === terms.profile))] : [];

/** Renames follow the ID while the task is open. The signed terms, log and
 * closed results keep their original names, including after a departure. */
export function currentMiniMissionPeople(s: GameState, terms: MiniMissionTerms) {
  return terms.people.map((who,i) => {
    const player = s.squad.find(p => p.id === who.id)
      ?? miniMissionRoster(s, terms, i)?.find(p => p.id === who.id);
    return player && player.name !== who.name ? {...who, name:player.name} : who;
  });
}

export function miniMissionGoal(t: MiniMissionTerms, people: MiniMissionPerson[]): string {
  const [first, other] = people;
  switch (t.kind) {
    case 'unhappyTalk': return `Start ${first!.name} in three of four available League games at ${roles(t).join(' or ')}.`;
    case 'veteranMentor': return `${first!.name} teaches ${other!.name} ${TRAITS[t.skill].name} I over two training weeks. Both can still play. An absence pauses the lesson.`;
    case 'rivalUnsettled': return `Start ${first!.name} at second-row beside ${other!.name} at prop. Then start him twice at prop. You have up to four League games.`;
    case 'missedCurfew': return `Leave ${first!.name} out of the squad, name him on the bench, then start him. Three available League games in order.`;
    case 'preseasonCamp': return `Start ${first!.name} at ${slotName(t.slots[0])} and ${other!.name} at ${slotName(t.slots[1])} together twice in three games.`;
    case 'specialistCoach': return `Name ${first!.name} on the bench twice in three games.`;
    case 'tvFeature': return 'Follow the fans’ selection for two of the next three games.';
    case 'homesick': return `Give ${first!.name} two games of leave, then start him at home.`;
    case 'stormDamage': return 'Send a different starter to the working bee for each of two games.';
    case 'captainFuming': return `Give ${first!.name} a film session and start him as captain in the same week. Do it twice in three games.`;
    case 'councilClinics': return `Send two different volunteers over three recovery weeks to scout a ${t.position}. Each can give up to 10 recovery.`;
  }
}

interface Instruction {
  subjectId?: string;
  partnerId?: string;
  next: string;
  action?: MiniMissionAction;
  spot?: Spot;
  cover?: {id:string; name:string; fitByKickoff:boolean};
  checks?: string[];
}
function instruction(s: GameState, run: MiniMissionRun, side: MiniMissionSelection, people: MiniMissionPerson[]): Instruction {
  const {terms: t, won, used} = run;
  const {starters} = side;
  const vote = t.kind === 'tvFeature' ? t.votes[used] : undefined;
  const a = vote ? people.find(p => p.id === vote.reserveId) : people[t.kind === 'councilClinics' || t.kind === 'stormDamage' ? won : 0];
  const b = people[1];
  const subject = a ? { subjectId:a.id } : {};
  const start = (slot: number, next: string, partnerId?: string): Instruction => ({
    ...subject, next, action:'swap', spot:{kind:'starter', slot}, ...(partnerId ? {partnerId} : {}),
  });
  const bestSlot = () => {
    const current = starters.indexOf(a!.id);
    const p = s.squad.find(p => p.id === a!.id);
    if (current >= 0) return current;
    if (!p) return 0;
    const fits = LINEUP_SLOTS.map(slot => playerFit(p,slot));
    return fits.indexOf(Math.max(...fits));
  };
  switch (MINI_MISSIONS[t.kind].goals[won]) {
    case 'start': {
      if (t.kind === 'missedCurfew' && run.curfew)
        return start(starters.includes(a!.id) ? bestSlot() : run.curfew.slot, `Start ${a!.name} in the nine`);
      if (t.kind !== 'unhappyTalk') return start(bestSlot(), `Start ${a!.name} in the nine`);
      const valid = roles(t);
      const incumbent = starters.indexOf(b!.id);
      const current = starters.indexOf(a!.id);
      const slot = valid.includes(LINEUP_SLOTS[current]) ? current : valid.includes(LINEUP_SLOTS[incumbent])
        ? incumbent : t.slot;
      return start(slot, `Start ${a!.name} at ${valid.join(' or ')}`, b!.id);
    }
    case 'lesson': return { ...subject, partnerId:b!.id, next:side.blocked ? 'No weekly XP given up while paused.' : `${b!.name} gives up ${xpText(side.lessonXp)} XP for this lesson` };
    case 'beside': {
      const second = LINEUP_SLOTS.indexOf('second-row');
      const next = `${a!.name} at second-row with ${b!.name} at prop`;
      return starters[second] === a!.id ? { ...start(LINEUP_SLOTS.indexOf('prop'), next, a!.id), subjectId:b!.id } : start(second, next, b!.id);
    }
    case 'prop': return start(LINEUP_SLOTS.indexOf('prop'), `Start ${a!.name} at prop`);
    case 'pair': {
      if (t.kind !== 'preseasonCamp') break;
      const [left,right] = t.slots;
      const next = `${a!.name} at ${slotName(left)} with ${b!.name} at ${slotName(right)}`;
      return starters[left] === a!.id ? { ...start(right, next, a!.id), subjectId:b!.id } : start(left, next, b!.id);
    }
    case 'out': return { ...subject, next:side.proof === 'out' && side.absent ? `${a!.name} serves the curfew ban today`
      : side.proof === 'out' ? `${a!.name} is out of the squad today` : `Leave ${a!.name} out of the squad`, action:'swap' };
    case 'bench': {
      const swap = miniMissionBenchSwap(s,side,a!.id);
      const next = 'cover' in swap ? `Start ${swap.cover.name} at ${slotName(swap.spot.slot)} to bench ${a!.name}`
        : `Name ${a!.name} on the bench`;
      return {...subject,...swap,next,action:'swap'};
    }
    case 'homeStart': return start(bestSlot(), `Start ${a!.name} at home`);
    case 'leave': return { ...subject, next:`Give ${a!.name} leave for this game`, action:'leave' };
    case 'vote': return start(vote!.slot, `Start ${a!.name} at ${slotName(vote!.slot)}`, vote!.starterId);
    case 'crew': return { ...subject, next:a ? `${a.name} on the working bee` : 'Choose a new helper', action:'helper' };
    case 'filmAndCaptain': {
      const captain = side.captain === a!.id;
      return { ...subject, next:!side.film ? `Book film for ${a!.name}` : `Start ${a!.name} as captain`,
        action:!side.film ? 'drills' : starters.includes(a!.id) ? 'captain' : 'swap',
        spot:{kind:'starter', slot:bestSlot()},
        checks:[`Film session ${side.film ? '✓' : 'pending'}`, `Starting captain ${captain ? '✓' : 'pending'}`] };
    }
    case 'clinic': return { ...subject, next:a && side.clinicLoss ? `${a.name} gives up ${side.clinicLoss} recovery`
      : a ? `${a.name} has no recovery to give up. Choose a volunteer` : 'Choose a new volunteer', action:'volunteer' };
  }
  throw Error('Missing mini mission goal');
}

export function miniMissionDateLabel(s: GameState, date: MiniMissionDate) {
  const opponent = s.league.clubs.find(c => c.id === date.opponentId);
  return `Week ${date.week}${opponent ? ` · ${date.home ? 'Home' : 'Away'} v ${opponent.name}` : ''}`;
}

function selections(s: GameState, participants: MiniMissionPerson[], plan: Instruction, selection: MiniMissionSelection | null) {
  const people = participants.map(person => {
    const player = s.squad.find(p => p.id === person.id);
    const slot = selection?.starters.indexOf(person.id) ?? -1;
    const position = slot >= 0 ? slotName(slot) : selection?.bench.includes(person.id) ? 'bench' : 'out of the side';
    const relevant = [plan.subjectId, plan.partnerId].includes(person.id);
    return { ...person, player, relevant, position, starting:slot >= 0, fitByKickoff:!!selection?.fitByKickoff.includes(person.id) };
  });
  const subject = people.find(p => p.id === plan.subjectId);
  const target = plan.spot?.kind === 'starter' ? plan.spot.slot : undefined;
  const occupant = target === undefined ? undefined : selection?.squad.find(p => p.id === selection.starters[target]);
  const projected = selection?.squad.find(p => p.id === subject?.id);
  const role = target !== undefined ? LINEUP_SLOTS[target] : undefined;
  const comparison = projected && role && occupant && occupant.id !== projected.id
    ? `${projected.name} ${effectiveRating(projected, role)} v ${occupant.name} ${effectiveRating(occupant, role)} at ${slotName(target!)}`
    : null;
  return { people, subject, comparison, occupantId:occupant?.id };
}

export function miniMissionView(s: GameState, run: MiniMissionProgress,
  selection = run.phase === 'active' ? miniMissionSelectionView(s,run) : null) {
  const {terms: t, won: earned, log} = run;
  const {title, goals, unit} = MINI_MISSIONS[t.kind];
  const target = goals.length;
  const dates = selection?.dates ?? [];
  const choice = s.miniMissions.choices.find(c => c.runKey === t.runKey);
  const deadline = choice?.kind === 'junior' ? `Before ${choice.picksLeft} more pick${choice.picksLeft === 1 ? '' : 's'}`
    : choice ? 'Before you advance' : dates.length ? `By Week ${dates[dates.length - 1].week}` : '';
  const participants = run.phase === 'active' ? currentMiniMissionPeople(s,t) : t.people;
  const plan: Instruction = run.phase === 'active' ? instruction(s,run,selection!,participants)
    : choice ? { action:choice.kind, next:choice.kind === 'junior' ? 'Choose a junior' : 'Choose a trait before advancing' }
    : { next:run.reason };
  const {people, subject, comparison, occupantId} = selections(s, participants, plan, selection);
  const status = run.phase === 'complete' ? 'Complete' : run.phase === 'ended' ? 'Ended' : selection?.blocked ? 'Paused'
    : selection?.final ? 'Final chance' : selection && selection.projected > earned ? 'Ready' : 'Needs a change';
  const start = (t.season === s.season ? s.competitions?.leagueCareer?.accepted : s.history.find(h => h.season === t.season)?.league)?.startInterval ?? 0;
  const fixtures = log.length && unit === 'league' && t.season === s.season ? regularMiniMissionGames(s) : [];
  const entries = log.map(row => {
    const week = row.slot - start;
    const game = fixtures.find(f => row.key === miniMissionFixtureKey(t.runKey, f.competitionId, f.id));
    const opponent = row.opponent ?? (game && s.league.clubs.find(c => c.id === (game.homeId === s.clubId ? game.awayId : game.homeId))?.name);
    return { ...row, week, stamp:`S${t.season} · Week ${week}${opponent ? ` v ${opponent}` : ''}` };
  });
  const spot = plan.spot ?? (subject && spotOf(s.lineup, subject.id)) ?? undefined;
  const reward = selection ? miniMissionVariant(t.kind)?.reward?.(s,t) : undefined;
  return { run, title, goal:miniMissionGoal(t,participants), unit, stage:goals[earned], steps:goals.map(goal => steps[goal]), earned, target,
    forgoneXp:log.reduce((sum,row) => sum + (row.xp ?? 0),0),
    people, subject, comparison, occupantId, positions:roles(t), dates, remaining:dates.length, deadline, status, choice, reward, cost:t.cost,
    selectionKey:selection && [selection.starters, selection.bench, selection.captain],
    lostValue:selection?.irreversible && t.kind !== 'missedCurfew' ? reward : undefined,
    projected:selection?.projected ?? earned, blocked:selection?.blocked ?? null, absent:!!selection?.absent, irreversible:!!selection?.irreversible,
    spendsSpare:!!selection?.spendsSpare, next:selection?.blocked ?? plan.next, instruction:plan.next, checks:plan.checks,
    action:plan.action, spot, cover:plan.cover, log:entries, last:entries[entries.length - 1], outcome:run.phase === 'active' ? undefined : run.reason,
    closedWeek:run.phase === 'active' ? undefined : run.closedAt - start,
  };
}

export type MiniMissionView = ReturnType<typeof miniMissionView>;

export function trackedMiniMission(s: GameState): MiniMissionProgress | undefined {
  const m = s.miniMissions;
  return m?.active ?? m?.results.find(r => !r.reviewed || m.choices.some(c => c.runKey === r.terms.runKey));
}

export function findMiniMission(s: GameState, key: string): MiniMissionProgress | undefined {
  const {active, results} = s.miniMissions;
  return active?.terms.runKey === key ? active : results.find(r => r.terms.runKey === key);
}
