import { expect } from 'vitest';
import { getState } from '../../src/core/state';
import { commitLineup, placeAt } from '../../src/systems/lineup';
import { captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { miniMissionView } from '../../src/systems/miniMissions/view';
import { leagueCareer, playSlot } from './clubLoopCareer';
import { dueMissionDraw, limitMissionDraws } from './miniMissionDraw';
import { reload } from './miniMissionMentoring';

export const dane = (s = getState()) => s.squad.find(p => p.catalogueId === 'v1-local-166')!;
export const bench = () => commitLineup(placeAt(getState().lineup,{kind:'bench',index:0},dane().id));
export const start = () => commitLineup(placeAt(getState().lineup,{kind:'starter',slot:4},dane().id));
export const active = (s = getState()) => miniMissionView(s,s.miniMissions.active!);

export async function drawConditioning() {
  await leagueCareer(195);
  limitMissionDraws(8,['specialistCoach']);
  start();
  while (getState().week < 8) playSlot();
  dueMissionDraw();
  playSlot();
  const saved = reload();
  expect(dane()).toMatchObject({name:'Dane Whitbread',age:19,stats:{stamina:28},ceilings:{stamina:47}});
  expect(saved.miniMissions.sheets.map(sheet => sheet.starters[4])).toEqual([dane().id,dane().id]);
  expect(saved.miniMissions.invitation?.terms).toMatchObject({kind:'specialistCoach',people:[{id:dane().id}]});
  return saved;
}

export function conditioningQuote() {
  const q = captureMiniMissionPreview(getState().miniMissions.invitation!.terms.eventId);
  if (!q.ok) throw Error(q.message);
  return q.preview;
}

export function acceptConditioning() {
  const q = conditioningQuote();
  expect(confirmMiniMission(q).ok).toBe(true);
  expect(confirmMiniMission(q).ok).toBe(false);
  return reload();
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
