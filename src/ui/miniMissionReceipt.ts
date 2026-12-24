// Reports open before the interval has saved. Keep a pending line until the
// exact fixture's log entry is durable, including a successful storage retry.
import { bus } from '../core/events';
import { pendingLeagueSaveProblem } from '../core/save';
import { getState, type Fixture, type GameState } from '../core/state';
import { pendingMiniMissionKey } from '../core/time';
import { conditioningTrainingText } from '../systems/miniMissions/conditioning';
import { findMiniMission, miniMissionView, type MiniMissionProgress } from '../systems/miniMissions/view';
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

export interface MiniMissionUpdate { key: string; text: string; training?: { key: string; text: string } }

/** The week covers a range when advancing several dates. Show one latest total
 * and the next instruction, with the full sequence still available in the log.
 * A trainee's first award after conditioning joins its own receipt, or gets a
 * separate link when another mission reported the same week. */
export function miniMissionWeekUpdate(s: GameState, since?: number): MiniMissionUpdate | undefined {
  if (since === undefined || !s.miniMissions || pendingLeagueSaveProblem()) return;
  const m = s.miniMissions;
  const run = m.active?.log.some(e => e.slot > since) ? m.active : m.results.find(r => r.closedAt > since);
  const start = s.competitions?.leagueCareer?.accepted?.startInterval;
  const block = m.conditioning?.find(c => c.season === s.season && c.training && start !== undefined && start+c.training.week > since);
  const training = block && conditioningTrainingText(block);
  const award = block && {key:block.runKey,text:`${block.player.name} · ${training}`};
  if (!run) return award;
  const update = runUpdate(s,run);
  if (!award) return update;
  return award.key === update.key ? {...update,text:`${update.text} · ${training}`} : {...update,training:award};
}

function runUpdate(s: GameState, run: MiniMissionProgress): MiniMissionUpdate {
  const m = s.miniMissions;
  const v = miniMissionView(s,run);
  const progress = miniMissionCount(v);
  if (run.terms.kind === 'specialistCoach') {
    const next = v.remaining === 1 ? 'He must be on the bench next game.'
      : v.status === 'Final chance' ? 'He needs both bench games.' : `${miniMissionTime(v)}.`;
    return {key:run.terms.runKey,text:`${progress} bench games · ${v.outcome ?? `${v.last?.reason ?? ''} ${next}`}`};
  }
  if (run.terms.kind === 'missedCurfew') {
    const note = v.outcome ?? `${v.last?.reason ?? ''} ${v.instruction}.`;
    return {key:run.terms.runKey,text:`${progress} · ${note}`};
  }
  if (run.terms.kind === 'rivalUnsettled') {
    const note = v.outcome ?? (v.last?.proof === 'beside' ? `Learned beside ${v.people[1].name}`
      : v.last?.proof === 'pause' || v.last?.proof === 'miss' ? v.last.reason : 'Started at centre');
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
  const s = getState();
  return [update,...update.training ? [update.training] : []].flatMap(({key,text}) => {
    const run = findMiniMission(s,key);
    return run ? [miniMissionLink(run, text, 'data-mini-week')] : [];
  });
}
