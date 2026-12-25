import { expect } from 'vitest';
import { loadSlot } from '../../src/core/save';
import { getState, loadState, setState } from '../../src/core/state';
import { rivalStars } from '../../src/systems/events';
import { commitLineup, effectiveRating, LINEUP_SLOTS, placeAt } from '../../src/systems/lineup';
import { captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { miniMissionView } from '../../src/systems/miniMissions/view';
import { leagueCareer, playSlot } from './clubLoopCareer';
import { dueMissionDraw, limitMissionDraws } from './miniMissionDraw';

export const cliveId = (s = getState()) => [...s.squad,...s.league.clubs.flatMap(c => c.squad ?? [])].find(p => p.catalogueId === 'v1-local-037')!.id;
export const mickId = (s = getState()) => s.squad.find(p => p.catalogueId === 'v1-captain-mick-barrow')!.id;
export const event = 'rivalUnsettled-s1w1';
export const clive = (s = getState()) => s.squad.find(p => p.id === cliveId())!;
export const mick = (s = getState()) => s.squad.find(p => p.id === mickId())!;

export function reload() {
  const saved = loadSlot(1);
  if (saved.status !== 'ok') throw Error('Expected a valid career');
  loadState(saved.state);
  return saved.state;
}

// Clive tops the real rival shortlist in these careers. No changes to
// eligibility, player stats or squad selection. In career 368 he holds one of his club's import spots,
// so he is dearer than he is in 280.
export async function opening(seed = 368) {
  await leagueCareer(seed);
  const star = rivalStars(getState()).find(r => r.player.id === cliveId())!;
  expect([star.fee,effectiveRating(star.player,'C'),effectiveRating(mick(),'C')]).toEqual([seed === 368 ? 13950 : 12150,41,42]);
  limitMissionDraws(1,['rivalUnsettled'],cliveId());
  dueMissionDraw();
  return getState();
}

export async function draw(seed = 368) {
  await opening(seed);
  playSlot();
  const s = reload();
  expect(s.miniMissions.invitation?.terms).toMatchObject({kind:'rivalUnsettled',people:[{id:cliveId()},{id:mickId()}]});
  return s;
}

export function quote(option = 0) {
  const q = captureMiniMissionPreview(event,option);
  if (!q.ok) throw Error(q.message);
  return q.preview;
}
export function accept(option = 0) {
  const preview = quote(option);
  const accepted = confirmMiniMission(preview);
  if (!accepted.ok) throw Error(accepted.message);
  expect(confirmMiniMission(preview).ok).toBe(false);
  return reload();
}
export function active(s = getState()) {
  return miniMissionView(s,s.miniMissions.active!);
}
export function start(id: string, slot: 'C' | 'PF') {
  commitLineup(placeAt(getState().lineup,{kind:'starter',slot:LINEUP_SLOTS.indexOf(slot)},id));
}
export function nextGame() {
  const week = active().dates[0].week;
  while (getState().week < week) playSlot();
}
export function game() {
  nextGame();
  playSlot();
  return reload();
}

// Put the next Strength point exactly at the edge of the promised gain.
export function focusStrength(unspentPoints = 1, xp = 0) {
  const s = getState();
  const id = cliveId();
  setState({ settings:{...s.settings,spendPointsMyself:false}, training:{focus:'strength'},
    squad:s.squad.map(p => p.id === id ? {...p,unspentPoints,xp,stats:{...p.stats,strength:p.ceilings.strength!-4}} : p) });
  return getState();
}
