import { expect } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { signingFee } from '../../src/systems/freeagency';
import { commitLineup, placeAt } from '../../src/systems/lineup';
import { captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { miniMissionView } from '../../src/systems/miniMissions/view';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { leagueCareer, playSlot } from './clubLoopCareer';
import { reload } from './miniMissionMentoring';

export const toby = (s = getState()) => s.squad.find(p => p.catalogueId === 'v1-local-094')!;
export const bench = () => commitLineup(placeAt(getState().lineup,{kind:'bench',index:0},toby().id));
export const start = () => commitLineup(placeAt(getState().lineup,{kind:'starter',slot:7},toby().id));
export const active = (s = getState()) => miniMissionView(s,s.miniMissions.active!);

export async function drawConditioning() {
  await leagueCareer(10);
  const s = getState();
  const seller = s.league.clubs.find(c => c.squad?.some(p => p.catalogueId === 'v1-local-094'))!;
  const recruit = seller.squad!.find(p => p.catalogueId === 'v1-local-094')!;
  const fee = signingFee(s,recruit);
  expect(fee).toBe(14500);
  const move = transferBetweenClubs(s,seller.id,s.clubId,recruit.id,fee);
  if (!move.ok) throw Error(move.message);
  setState(move.state);
  start();
  while (getState().week < 9) playSlot();
  const saved = reload();
  expect(toby()).toMatchObject({name:'Toby Wexbury',age:19,stats:{stamina:42},ceilings:{stamina:68}});
  expect(saved.miniMissions.sheets.map(sheet => sheet.starters[7])).toEqual([toby().id,toby().id]);
  expect(saved.miniMissions.invitation?.terms).toMatchObject({kind:'specialistCoach',people:[{id:toby().id}]});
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
