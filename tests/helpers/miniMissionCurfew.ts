import { expect } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { MINI_MISSIONS, type CurfewSource } from '../../src/data/miniMissions';
import { applyGear, grantClubGear, previewGear } from '../../src/systems/gear';
import { commitLineup, placeAt, type Spot } from '../../src/systems/lineup';
import { captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { regularMiniMissionGames } from '../../src/systems/miniMissions/facts';
import { leagueCareer, playSlot } from './clubLoopCareer';
import { reload } from './miniMissionMentoring';

export const kid = (s = getState()) => s.squad.find(p => p.name === 'Rhys Radbourne' || p.name === 'Angus Sefoleva')!;
export const active = () => getState().miniMissions.active!;
export const pick = (spot: Spot) => commitLineup(placeAt(getState().lineup,spot,kid().id));
export const nextRegular = () => {
  const s = getState();
  const game = regularMiniMissionGames(s).filter(f => f.status === 'scheduled').sort((a,b) => a.slot! - b.slot!)[0]!;
  while (getState().week < game.slot!) playSlot();
  return game;
};
export function guard() {
  const s = grantClubGear(getState(),'quietMouthguard');
  const q = previewGear(s,'quietMouthguard',kid().id);
  if (!q.ok) throw Error(q.message);
  setState(applyGear(s,q.preview));
}

// Keep the same ten people and real calendar. Isolate the card on the draw
// before the first League game so a ban can be served in that game.
export async function drawCurfew(from: CurfewSource = 'gambler', mouthguard = false) {
  await leagueCareer(132);
  const opening = getState();
  const cooldowns = Object.fromEntries(Object.keys(MINI_MISSIONS).map(kind => [kind,100]));
  setState({eventDeck:{...opening.eventDeck,cooldowns}});
  while (getState().week < 4) playSlot();
  if (mouthguard) guard();
  const s = getState();
  setState({squad:s.squad.map(p => p === kid() ? {...p,traits:[{id:from,level:2}]} : p),
    eventDeck:{...s.eventDeck,rng:7,lastDrawn:0,pending:[],cooldowns:{...cooldowns,missedCurfew:0}},
    miniMissions:{...s.miniMissions,eligibleDrawsPassed:2}});
  playSlot();
  const offered = reload();
  expect(offered.miniMissions.invitation?.terms).toMatchObject({kind:'missedCurfew',from,people:[{id:kid().id}]});
  return offered;
}

export function curfewQuote() {
  const captured = captureMiniMissionPreview(getState().miniMissions.invitation!.terms.eventId);
  if (!captured.ok) throw Error(captured.message);
  return captured.preview;
}

export function startCurfew() {
  const q = curfewQuote();
  expect(confirmMiniMission(q).ok).toBe(true);
  expect(confirmMiniMission(q).ok).toBe(false);
  return reload();
}

export async function earnCurfew(from: CurfewSource = 'hothead') {
  await drawCurfew(from);
  startCurfew();
  const slot = active().curfew!.slot;
  playSlot();
  pick({kind:'bench',index:0});
  playSlot();
  expect(active().won).toBe(2);
  nextRegular();
  pick({kind:'starter',slot});
  playSlot();
  const s = reload();
  expect(s.miniMissions.active).toBeNull();
  expect(s.miniMissions.results[0].phase).toBe('complete');
  return s;
}
