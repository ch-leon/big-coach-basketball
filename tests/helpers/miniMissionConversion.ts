import { expect } from 'vitest';
import { loadSlot } from '../../src/core/save';
import { getState, loadState, setState } from '../../src/core/state';
import { rivalStars } from '../../src/systems/events';
import { signingFee } from '../../src/systems/freeagency';
import { commitLineup, effectiveRating, LINEUP_SLOTS, placeAt } from '../../src/systems/lineup';
import { captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { miniMissionView } from '../../src/systems/miniMissions/view';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { leagueCareer, playSlot } from './clubLoopCareer';

export const hunterId = (s = getState()) => [...s.squad,...s.league.clubs.flatMap(c => c.squad ?? [])].find(p => p.catalogueId === 'v1-local-138')!.id;
export const mickId = (s = getState()) => s.squad.find(p => p.catalogueId === 'v1-captain-mick-barrow')!.id;
export const event = 'rivalUnsettled-s1w1';
export const hunter = (s = getState()) => s.squad.find(p => p.id === hunterId())!;
export const mick = (s = getState()) => s.squad.find(p => p.id === mickId())!;

export function reload() {
  const saved = loadSlot(1);
  if (saved.status !== 'ok') throw Error('Expected a valid career');
  loadState(saved.state);
  return saved.state;
}

// Buy the player ahead of Hunter in the real rival squad. No changes to the
// weekly event roll, eligibility, player stats or squad selection.
export async function opening(seed = 141) {
  await leagueCareer(seed);
  const s = getState();
  const first = seed === 141 ? 'v1-local-041' : 'v1-local-021';
  const seller = s.league.clubs.find(c => c.squad?.some(p => p.catalogueId === first))!;
  const player = seller.squad!.find(p => p.catalogueId === first)!;
  const fee = signingFee(s,player);
  expect(fee).toBe(14500);
  const move = transferBetweenClubs(s,seller.id,s.clubId,player.id,fee);
  if (!move.ok) throw Error(move.message);
  setState(move.state);
  const star = rivalStars(getState()).find(r => r.player.id === hunterId())!;
  expect([star.fee,effectiveRating(star.player,'prop'),effectiveRating(mick(),'prop')]).toEqual([15200,38,42]);
  return getState();
}

export async function draw(seed = 141) {
  await opening(seed);
  playSlot();
  const s = reload();
  expect(s.miniMissions.invitation?.terms).toMatchObject({kind:'rivalUnsettled',people:[{id:hunterId()},{id:mickId()}]});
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
export function start(id: string, slot: 'prop' | 'second-row') {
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
  const id = hunterId();
  setState({ settings:{...s.settings,spendPointsMyself:false}, training:{focus:'strength'},
    squad:s.squad.map(p => p.id === id ? {...p,unspentPoints,xp,stats:{...p.stats,strength:p.ceilings.strength!-4}} : p) });
  return getState();
}
