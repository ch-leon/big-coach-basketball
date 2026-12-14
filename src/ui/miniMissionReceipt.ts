// Reports open before the interval has saved. Keep a pending line until the
// exact fixture's log entry is durable, including a successful storage retry.
import { bus } from '../core/events';
import { pendingLeagueSaveProblem } from '../core/save';
import { getState, type Fixture, type GameState } from '../core/state';
import { pendingMiniMissionKey } from '../core/time';
import { findMiniMission, miniMissionView } from '../systems/miniMissions/view';
import { button, el } from './dom';
import { lessonProgress, miniMissionCount, miniMissionLink, miniMissionOwner, miniMissionTime, openMiniMission, type MiniMissionOrigin } from './miniMission';

export interface MissionFixture { runKey: string; key: string; owns: () => boolean }
export function miniMissionFixture(s: GameState, f: Fixture): MissionFixture | undefined {
  const run = s.miniMissions.active;
  const key = run && pendingMiniMissionKey(s,f);
  if (!key) return;
  return {runKey:run.terms.runKey, key, owns:miniMissionOwner()};
}

export function miniMissionReport(fixture: MissionFixture | undefined, route: MiniMissionOrigin | ((then: () => void) => void)) {
  if (!fixture || !fixture.owns()) return;
  const {runKey, key, owns} = fixture;
  const row = el('div',{attrs:{'data-mini-report':'', role:'status'}, text:'Mini mission · Pending save'});
  const refresh = (settled = false) => {
    if (!owns()) { row.remove(); return; }
    if (pendingLeagueSaveProblem()) return;
    const s = getState();
    const run = findMiniMission(s,runKey);
    const fact = run?.log.find(entry => entry.key === key);
    if (!run || !fact) {
      if (settled) row.remove();
      return;
    }
    const v = miniMissionView(s,run);
    const next = run.terms.kind === 'missedCurfew' ? v.next : v.outcome ? v.status : miniMissionTime(v);
    const label = `${fact.reason.replace(/\.$/, '')} · ${miniMissionCount(v)} · ${next}`;
    const link = button(label, () => {
      if (!owns() || !row.isConnected) return;
      // Leave a live match first. From a dialog on the grounds, keep it open
      // until the detail screen loads so its own Back action cannot race us.
      if (typeof route === 'function') route(() => { if (owns()) openMiniMission(runKey); });
      else openMiniMission(runKey, route);
    }, { class:'nrl-mini-link' });
    link.setAttribute('data-mini-report-link','');
    row.replaceChildren(link);
  };
  const off = bus.on('league:fixtures-settled', ({before}) => {
    if (before.miniMissions.active?.terms.runKey !== runKey) return;
    off();
    refresh(true);
  });
  refresh();
  return {row, off};
}

export interface MiniMissionUpdate { key: string; text: string }

/** The week covers a range when advancing several dates. Show one latest total
 * and the next instruction, with the full sequence still available in the log. */
export function miniMissionWeekUpdate(s: GameState, since?: number): MiniMissionUpdate | undefined {
  if (since === undefined || !s.miniMissions || pendingLeagueSaveProblem()) return;
  const m = s.miniMissions;
  const run = m.active?.log.some(e => e.slot > since) ? m.active : m.results.find(r => r.closedAt > since);
  if (!run) return;
  const v = miniMissionView(s,run);
  const progress = miniMissionCount(v);
  if (run.terms.kind === 'missedCurfew') {
    const note = v.outcome ?? `${v.last?.reason ?? ''} ${v.instruction}.`;
    return {key:run.terms.runKey,text:`${progress} · ${note}`};
  }
  if (run.terms.kind === 'rivalUnsettled') {
    const note = v.outcome ?? (v.last?.proof === 'beside' ? `Learned beside ${v.people[1].name}`
      : v.last?.proof === 'pause' || v.last?.proof === 'miss' ? v.last.reason : 'Started at prop');
    const next = v.outcome ? v.status : `${miniMissionTime(v)} · ${v.instruction}`;
    return {key:run.terms.runKey,text:`${note} · ${progress} · ${next}`};
  }
  if (run.terms.kind === 'veteranMentor') {
    const note = v.outcome ?? (v.last?.proof === 'pause' ? v.last.reason : v.next);
    return {key:run.terms.runKey, text:`${lessonProgress(v)} · ${note}`};
  }
  if (run.terms.kind === 'unhappyTalk') {
    const who = v.people[0];
    const update = (note: string) => ({key:run.terms.runKey, text:`${run.phase === 'ended' ? 'Ended · ' : ''}${progress} · ${note}`});
    if (v.outcome) return update(v.outcome);
    if (v.absent) return update(`Paused · ${v.blocked} ${miniMissionTime(v)}.`);
    if (v.last?.proof === 'pause') return update(v.last.reason);
    if (v.remaining === 1) return update('Last chance next game.');
    if (v.last?.proof === 'miss') {
      const bench = m.sheets.find(sheet => sheet.slot === v.last?.slot)?.bench.includes(who.id);
      if (bench && v.remaining === 2) return update(`Bench this week. ${who.name.split(' ')[0]} needs both remaining starts.`);
      return update(`${v.last.reason} No spare game left.`);
    }
    if (v.earned === 1 && v.remaining === 3) return update('First start down. You can still rest him once.');
    return update(`${miniMissionTime(v)} · ${v.instruction}`);
  }
  const what = v.outcome ? v.status : v.last?.proof === 'pause' ? 'Paused' : v.last?.proof === 'miss' ? 'Missed' : 'Counted';
  return { key:run.terms.runKey, text:`${what} · ${progress} · ${v.next}` };
}

export function miniMissionWeekLine(update?: MiniMissionUpdate): HTMLElement[] {
  if (!update) return [];
  const run = findMiniMission(getState(),update.key);
  return run ? [miniMissionLink(run, update.text, 'data-mini-week')] : [];
}
