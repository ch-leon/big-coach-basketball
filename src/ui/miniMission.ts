// Shared access points. Load portraits, offer review and actions only on demand.
import { xpText } from '../systems/training';
import { bus } from '../core/events';
import { getActiveSlot, pendingLeagueSaveProblem } from '../core/save';
import { getState, stateInstallation, type GameState } from '../core/state';
import { careerNamespace } from '../core/storage/local';
import { leagueIntervalStart } from '../core/time';
import { setCurfewOmission } from '../systems/miniMissionCommit';
import { findMiniMission, miniMissionView, trackedMiniMission, type MiniMissionProgress, type MiniMissionView } from '../systems/miniMissions/view';
import { button, closeScreen, el, onDialogChange, onScreenChange } from './dom';
import './miniMission.css';

export interface MiniMissionOrigin {
  label: string;
  back: () => void;
  afterEnd?: (owns: () => boolean) => void;
}

/** The new state is installed before a match save can succeed. Its report is
 * the only place to display an unconfirmed step and always says Pending. */
export function miniMissionPending() {
  return !!leagueIntervalStart() || !!pendingLeagueSaveProblem();
}

/**
 * A week's result lands on the mission after its state:changed (the save confirms it), so a
 * list that shows the mission redraws on these too. The grounds' card did; SEASON ▸ Events
 * does now (#1378). Returns the unsubscribe.
 */
export function onMiniMissionSettled(redraw: () => void): () => void {
  const later = () => queueMicrotask(redraw);
  const offs = [bus.on('league:fixtures-settled', redraw), bus.on('match:finished', later), bus.on('week:blocked', later)];
  return () => offs.forEach(off => off());
}

export function miniMissionOwner(installation = stateInstallation()) {
  const namespace = careerNamespace();
  const slot = getActiveSlot();
  return () => installation === stateInstallation() && namespace === careerNamespace() && slot === getActiveSlot();
}

/** A close, another tap, navigation or a career replacement cancels a late import. */
let lastTap = 0;
export async function loadMiniMission(open: (module: typeof import('./screens/miniMission')) => void): Promise<void> {
  const token = ++lastTap;
  const owns = miniMissionOwner();
  let moved = false;
  const cancel = () => { moved = true; };
  const offScreen = onScreenChange(cancel);
  const offDialog = onDialogChange(cancel);
  const current = () => !moved && lastTap === token && owns();
  let module;
  try {
    module = await import('./screens/miniMission');
  } catch {
    if (current()) bus.emit('ui:notify', { text:'Couldn’t load mini missions. Check your connection and try again.', kind:'danger' });
  } finally {
    offScreen();
    offDialog();
  }
  if (module && current()) open(module);
}

export function openMiniMission(runKey: string, from?: MiniMissionOrigin): void {
  void loadMiniMission(module => module.openMiniMissionDetail(runKey, from));
}

export function miniMissionCount(v: MiniMissionView, count = v.earned) {
  if (v.choice?.kind === 'junior') return v.deadline;
  if (v.run.terms.kind === 'rivalUnsettled') return !v.earned ? `${count}/1 beside` : `${count-1}/2 at prop`;
  return `${count}/${v.target}`;
}

export function lessonProgress(v: MiniMissionView) {
  return `${miniMissionCount(v)} sessions · ${xpText(v.forgoneXp)} XP forgone`;
}

export function miniMissionTime(v: MiniMissionView) {
  if (v.absent && v.run.terms.kind === 'unhappyTalk') {
    const needed = v.target - v.earned;
    return `${needed} start${needed === 1 ? '' : 's'} still needed`;
  }
  const unit = v.unit === 'league' ? 'game' : 'week';
  return `${v.remaining} ${unit}${v.remaining === 1 ? '' : 's'} left`;
}

export function miniMissionForecast(v: MiniMissionView) {
  if (v.blocked) return `Paused · ${v.blocked}`;
  if (v.irreversible) return `Play now and the mission ends at ${miniMissionCount(v)}.`;
  if (v.spendsSpare) return `Stays at ${miniMissionCount(v)} · Uses the last spare ${v.unit === 'league' ? 'game' : 'week'}`;
  if (v.subject?.fitByKickoff) return `Projected ${miniMissionCount(v,v.projected)} · Fit by kickoff`;
  return `Projected ${miniMissionCount(v,v.projected)} after ${v.unit === 'league' ? 'the game' : v.unit}`;
}

function shortNext(v: MiniMissionView) {
  if (v.run.terms.kind === 'rivalUnsettled' && !v.outcome) {
    const recruit = v.people[0].name.split(' ')[0];
    const teacher = v.people[1].name.split(' ')[0];
    const step = v.earned ? `Start ${recruit} at prop` : `${recruit} at second row with ${teacher} at prop`;
    return v.blocked ? `Paused · ${step}` : step;
  }
  if (v.choice || v.blocked) return v.next;
  if (v.outcome) return `${v.status} · View log`;
  if (v.stage === 'bench' && v.subject && v.run.terms.kind === 'specialistCoach') {
    const name = v.subject.name.split(' ')[0];
    if (v.projected > v.earned) return `${name} on bench · Ready`;
    return `${name} ${v.subject.starting ? 'starting' : 'left out'} · Bench him`;
  }
  if (v.stage === 'start' && v.subject) {
    const name = v.subject.name.split(' ')[0];
    if (v.projected > v.earned) return `${name} starting · Ready`;
    if (v.subject.position === 'bench') return `${name} on bench · ${v.irreversible ? 'Must start' : 'Start him'}`;
    if (v.subject.starting && v.positions.length) {
      const roles = v.positions.map(p => p === 'second-row' ? 'second row' : p === 'winger' ? 'wing' : p);
      return `${name} to ${roles.length === 3 ? `${roles[0]}, ${roles[1]} or ${roles[2]}` : roles.join(' or ')}`;
    }
    return `${name} needs a start · Open Swap`;
  }
  return v.next;
}

export function trackedMiniMissionView(s: GameState) {
  const run = trackedMiniMission(s);
  if (!run || s.sacked || miniMissionPending()) return;
  return miniMissionView(s,run);
}

/**
 * The mission on the go, with its next step: the top of SEASON ▸ Events (#1378; it was the
 * grounds' mission card). `from` is where the detail's Back returns.
 */
export function miniMissionHome(v: MiniMissionView, from?: MiniMissionOrigin) {
  const {run} = v;
  const key = run.terms.runKey;
  const active = run.phase === 'active';
  const when = v.unit === 'training' ? `${xpText(v.forgoneXp)} XP forgone` : v.status === 'Final chance' && v.remaining === 1 ? 'Final chance' : miniMissionTime(v);
  const label = [v.title, miniMissionCount(v), v.next, v.subject?.position, active && miniMissionTime(v), active && v.deadline].filter(Boolean).join('. ');
  const task = button('', () => { if (task.isConnected) openMiniMission(key, from); }, {class:'nrl-mini-home'});
  task.setAttribute('data-mini-home','');
  task.setAttribute('aria-label', label);
  task.append(el('span', {class:'nrl-mini-heading', text:v.title}),
    el('span', {class:'nrl-mini-due', text:[miniMissionCount(v), active && when, active && v.deadline.replace('By Week ', 'W')].filter(Boolean).join(' · ')}),
    el('span', {text:v.unit === 'training' && active && !v.blocked ? `${v.next} · View lesson` : shortNext(v)}));
  return task;
}

export function miniMissionLink(run: MiniMissionProgress, label: string, attr: string, from?: MiniMissionOrigin) {
  const key = run.terms.runKey;
  const owns = miniMissionOwner();
  const link = button(label, () => {
    if (link.isConnected && owns() && findMiniMission(getState(),key)) openMiniMission(key, from);
  }, { class:'nrl-mini-link' });
  link.setAttribute(attr, '');
  return link;
}

export function miniMissionHistory(s: GameState, from: MiniMissionOrigin): HTMLElement[] {
  const latest = s.miniMissions?.results[0];
  return latest && !miniMissionPending() ? [miniMissionLink(latest, 'Mini mission log', 'data-mini-history', from)] : [];
}

export function miniMissionRows(s: GameState, from: MiniMissionOrigin): HTMLElement[] {
  const m = s.miniMissions;
  if (!m || miniMissionPending()) return [];
  const recent = m.results.find(r => !r.reviewed);
  const pending = m.results.filter(r => r === recent || m.choices.some(c => c.runKey === r.terms.runKey));
  // The tracked mission heads the list with its next step (miniMissionHome); the rest are rows.
  const tracked = trackedMiniMissionView(s);
  const home = tracked ? [miniMissionHome(tracked, from)] : [];
  const runs = [...(m.active ? [m.active] : []), ...pending].filter(run => run.terms.runKey !== tracked?.run.terms.runKey);
  return [...home, ...runs.map(run => {
    const v = miniMissionView(s, run);
    const row = miniMissionLink(run, '', 'data-mini-row', from);
    row.append(el('strong', {text:`${v.title} · ${miniMissionCount(v)}`}),
      el('span', {text:[v.status, v.next, run.phase === 'active' && v.deadline].filter(Boolean).join(' · ')}));
    return row;
  })];
}

export function activeMiniMission(s: GameState) {
  return s.miniMissions?.active && !miniMissionPending() ? miniMissionView(s, s.miniMissions.active) : null;
}

export function curfewOmissionButton(v: MiniMissionView) {
  const {run} = v;
  if (run.terms.kind !== 'missedCurfew' || run.phase !== 'active' || v.stage !== 'out') return;
  const omitted = !!run.curfew?.omitAt;
  if (!omitted && (v.blocked || v.absent)) return;
  const owns = miniMissionOwner();
  const pick = button(omitted ? 'Undo omission' : 'Leave out this game',() => {
    if (!pick.isConnected || !owns()) return;
    const message = setCurfewOmission(run.terms.runKey,!omitted);
    if (message) bus.emit('ui:notify',{text:message,kind:'danger'});
  },{class:'nrl-btn-outline'});
  pick.setAttribute('data-mini-omit','');
  return pick;
}

export function markMiniMission(node: HTMLElement, id: string, v: MiniMissionView | null, pickingCover = false) {
  if (!v || (pickingCover ? v.cover?.id !== id : !v.people.some(p => p.id === id && p.relevant))) return;
  node.setAttribute('data-mini-marker', id);
  node.setAttribute('aria-label', `${node.getAttribute('aria-label') ?? node.textContent}. Mini mission · ${v.title}`);
}

export function miniMissionComparison(v: MiniMissionView, from?: MiniMissionOrigin) {
  const row = miniMissionLink(v.run, '', 'data-mini-comparison', from ?? { label:'Club', back:closeScreen });
  const position = v.cover || v.run.terms.kind === 'rivalUnsettled' ? v.instruction : v.subject && v.unit === 'league' ? `${v.subject.name} · ${v.subject.position}` : v.instruction;
  row.append(el('strong',{text:`${miniMissionCount(v)} earned · ${position}`}),
    el('span',{text:miniMissionForecast(v)}));
  return row;
}
