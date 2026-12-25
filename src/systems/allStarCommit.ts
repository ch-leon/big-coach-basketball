// src/systems/allStarCommit.ts — the All-Star weekend against the live career: send him, keep each
// pick as it is made, pay the prizes, and finish a contest the coach walked out on. The rules are
// allStar.ts's.
import { bus } from '../core/events';
import { saveIfChanged } from '../core/save';
import { getState, setState, type GameState } from '../core/state';
import { registerTickHook, TICK_ORDER } from '../core/time';
import { STAR_EVENTS } from '../data/allStar';
import type { StarPicks } from '../match/hoops/allstar/contest';
import type { StarEvent } from '../match/hoops/allstar/words';
import { allStarEntry, newEntry, settled, withEntry } from './allStar';
import { drillHeldProblem } from './drillCommit';

/** Send him. The entry is saved before the contest starts; what is wrong, or null. */
export function enterAllStar(event: StarEvent, playerId: string): string | null {
  const held = drillHeldProblem();
  if (held) return held.reason === 'held' ? 'Finish the current match and week first.' : held.message;
  const state = getState();
  const entry = newEntry(state, event, playerId);
  if (!entry) return 'He can’t go to that one now.';
  return keep({ allStar: withEntry(state, event, entry) }) ? null : 'The entry could not be saved. Nobody has gone anywhere.';
}

/** Keep the coach's picks so far. False when they could not be saved. */
export function pickAllStar(picks: StarPicks): boolean {
  const state = getState();
  const entry = allStarEntry(state, picks.event);
  return !!entry && entry.place === undefined && keep({ allStar: withEntry(state, picks.event, { ...entry, picks }) });
}

/** The contest is over, watched or skipped: pay it. An unsaved prize stands and goes with the next save. */
export function finishAllStar(event: StarEvent): readonly string[] {
  const prize = settled(getState(), event);
  if (!prize) return [];
  if (!keep(prize.patch)) setState(prize.patch);
  bus.emit('ui:notify', { text: prize.news, kind: prize.place === 0 ? 'success' : 'info', quiet: true });
  return prize.lines;
}

function keep(patch: Partial<GameState>): boolean {
  if (!saveIfChanged({ ...getState(), ...patch }, true)) return false;
  setState(patch);
  return true;
}

/** A contest the coach walked out on is finished without him when the week is played. */
export function registerAllStarSystem(): void {
  registerTickHook('allStar', TICK_ORDER.training - 1, () => {
    for (const event of STAR_EVENTS) {
      const prize = settled(getState(), event);
      if (!prize) continue;
      setState(prize.patch);
      bus.emit('ui:notify', { text: prize.news, kind: prize.place === 0 ? 'success' : 'info' });
    }
  });
}
