import { __setCommercial } from '../../src/commercial/flags';
import { __resetDemo, recordFirstRun, setDemoSlot } from '../../src/commercial/demo';
import { __resetEntitlementService } from '../../src/commercial/entitlements';
import { loadSlot, setActiveSlot } from '../../src/core/save';
import { getState, loadState } from '../../src/core/state';
import { PROLOGUE_KEY } from '../../src/core/storageKeys';
import type { Prologue } from '../../src/prologue/session';
import { startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { stubLocalStorage } from '../commercial/memStorage';

export function localStore() {
  __resetDemo();
  __resetEntitlementService();
  __setCommercial(true);
  const storage = stubLocalStorage();
  setActiveSlot(1);
  setDemoSlot(1);
  recordFirstRun([]);
  return storage;
}

/** A five-day week from before #1321, just started. Nothing starts one now, but saved ones still play. */
export function oldWeek(coachName = 'Sam', replay = false): Prologue {
  const run: Prologue = { version: 1, id: 'a'.repeat(32), coachName, replay, choices: [] };
  localStorage.setItem(PROLOGUE_KEY, JSON.stringify(run));
  return run;
}

export function finished(won = false): Prologue {
  return {
    id: 'b'.repeat(32), version: 1, coachName: 'Sam', choices: [0, 1, 0, 1, 0],
    result: { scored: 16, conceded: won ? 12 : 18, won }, answered: true, accepted: true, replay: false,
  };
}

export async function localClub(won = false, seed = 101) {
  const run = finished(won);
  localStorage.setItem(PROLOGUE_KEY, JSON.stringify(run));
  const result = await startLeagueCareer({
    clubName: 'Bandits', groundName: 'The Patch', coachName: run.coachName, seed, prologue: run,
    // Even a stale form cannot mint a veteran club.
    openAll: true, cardWeek: true, roguelite: true, startingClub: 'academy', pack: 'uk',
  });
  if (!result.ok) throw new Error(result.message);
  return result.state;
}

export function reopen() {
  const check = loadSlot(1);
  if (check.status !== 'ok') throw new Error('Missing career');
  loadState(check.state);
  return getState();
}
