// A League career in the bottom division for the club loop's tests (#963, #965).
import { expect, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { getState, type GameState } from '../../src/core/state';
import { advanceWeek, failedIntervalProblem, weekHeld } from '../../src/core/time';
import { registerAllSystems } from '../../src/qa/soak';
import { startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { captureOpenCupEntryPreview, confirmOpenCupChoice } from '../../src/systems/openCupEntryCommit';
import { drawEvent } from '../../src/systems/events';
import * as rivalRound from '../../src/systems/rivalRound';
import { makeRng } from '../../src/utils/rng';
import { EMPTY_MATCH } from './result';

const playRivalJob = rivalRound.playRivalJob;
const played = new Map<string, string>();
/** Tests replay the same careers many times over. A rival match depends only on its job, so play each one once. */
function rememberRivalMatches(): void {
  if (vi.isMockFunction(rivalRound.playRivalJob)) return;
  vi.spyOn(rivalRound, 'playRivalJob').mockImplementation(job => {
    const key = JSON.stringify(job);
    let result = played.get(key);
    if (!result) played.set(key, result = JSON.stringify(playRivalJob(job)));
    return JSON.parse(result) as ReturnType<typeof playRivalJob>;
  });
}

/** Sample both dice for deck coverage. A fixed career and week replay the same
 * mission preference, even when the ordinary event die changes (#1359).
 * Keep the club, fixture and eligibility identical across the sample. */
export function sampleLeagueDraw(s: GameState, now: number, seed: number) {
  const competitions = s.competitions!;
  const leagueCareer = { ...competitions.leagueCareer!, scheduleSeed: seed };
  return drawEvent({ ...s, competitions: { ...competitions, leagueCareer } }, now, makeRng(seed));
}

export async function leagueCareer(seed = 42): Promise<void> {
  rememberRivalMatches();
  const started = await startLeagueCareer({ clubName: 'Loop FC', seed });
  if (!started.ok) throw Error(started.message);
  const s = getState();
  const preview = previewLeagueEntry(s, s.competitions!.world!.divisions[0]!.id);
  if (!preview.ok) throw Error(preview.message);
  const entered = confirmLeagueEntry(preview.preview);
  if (!entered.ok) throw Error(entered.message);
  registerAllSystems();
}

/** Play to registration week and enter before the draw. */
export function enterOpenCup(): void {
  const deadline = getState().competitions!.openCupEntry!.current.deadline;
  while (getState().week < deadline - 1) playSlot();
  const offer = captureOpenCupEntryPreview();
  if (!offer.ok) throw Error(offer.message);
  const chosen = confirmOpenCupChoice({ ...offer.preview, choice: 'enter' });
  if (!chosen.ok) throw Error(chosen.message);
}

/** The player's match result the tests play: a clean 24–0 with no moments. */
export function finishMatch(match: Events['match:started']): void {
  bus.emit('match:finished', { fixture: match.fixture, result: {
    homeScore: 24, awayScore: 0, events: [], injuries: [],
    ...EMPTY_MATCH } });
}

/** Settle one League slot, finishing the player's match (if any) with a fixed score. Returns whether it had one. */
export function playSlot(): boolean {
  const before = getState();
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  if (match) finishMatch(match);
  expect(failedIntervalProblem()).toBeNull();
  expect(weekHeld()).toBe(false);
  expect(getState().competitions!.calendar!.elapsedIntervals).toBe(before.competitions!.calendar!.elapsedIntervals + 1);
  return !!match;
}
