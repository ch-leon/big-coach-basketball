import { expect } from 'vitest';
import { loadSlot } from '../../src/core/save';
import { getState, loadState, setState } from '../../src/core/state';
import { signingFee } from '../../src/systems/freeagency';
import { commitLineup, effectiveRating, placeAt } from '../../src/systems/lineup';
import { captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { miniMissionView } from '../../src/systems/miniMissions/view';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { potentialStars } from '../../src/systems/potential';
import { leagueCareer, playSlot } from './clubLoopCareer';
import { initialStories, limitMissionDraws } from './miniMissionDraw';

export const ezra = (s = getState()) => s.squad.find(p => p.catalogueId === 'v1-local-037')!;
export const cash = (s = getState()) => s.squad.find(p => p.catalogueId === 'v1-local-075')!;
export const event = 'unhappyTalk-s1w8';
export function reload() {
  const saved = loadSlot(1);
  if (saved.status !== 'ok') throw Error('Expected a valid career');
  loadState(saved.state);
  return saved.state;
}

export async function draw(seed = 151, week = 9) {
  await leagueCareer(seed);
  // The Showground tests start before the first two sheets. Entering Ezra
  // instead of Kane pushes the invitation back to the Week 13 draw.
  limitMissionDraws(week === 4 ? 13 : 8, initialStories);
  const s = getState();
  const seller = s.league.clubs.find(c => c.squad?.some(p => p.catalogueId === 'v1-local-037'))!;
  const kid = seller.squad!.find(p => p.catalogueId === 'v1-local-037')!;
  const fee = signingFee(s,kid);
  const move = transferBetweenClubs(s, seller.id, s.clubId, kid.id, fee);
  if (!move.ok) throw Error(move.message);
  setState(move.state);
  if (!getState().lineup.bench.includes(kid.id)) commitLineup(placeAt(getState().lineup, {kind:'bench',index:0}, kid.id));
  if (seed === 151) {
    expect([seller.id, fee]).toEqual(['rival-scorpions',14100]);
    expect([effectiveRating(kid,'second-row'), effectiveRating(cash(),'second-row'), potentialStars(kid)]).toEqual([35,43,3.5]);
  }
  while (getState().week < week) playSlot();
  return reload();
}

export function preview() {
  const quote = captureMiniMissionPreview(event);
  if (!quote.ok) throw Error(quote.message);
  return quote.preview;
}
export function accept() {
  const quote = preview();
  expect(quote.dates.map(d => d.week)).toEqual([9,11,12,14]);
  expect(confirmMiniMission(quote).ok).toBe(true);
  expect(confirmMiniMission(quote).ok).toBe(false);
  const s = reload();
  expect(s.miniMissions.active).toMatchObject({won:0,used:0,log:[]});
  return s;
}

export function start(id: string, slot = 8) {
  commitLineup(placeAt(getState().lineup,{kind:'starter',slot},id));
}
export function active(s = getState()) {
  return miniMissionView(s,s.miniMissions.active!);
}
