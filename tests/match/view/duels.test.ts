// The step-then-bust repeat is found on a seed recorded on the 100m field.
import '../../helpers/beforeGoldStars';
import '../../helpers/stagedReplay';
import '../../helpers/onField100';
import { replayBeforeRunningLines } from '../../helpers/runningLines';
import { expect, it } from 'vitest';
import { Runner } from '../../../src/match/core/engine';
import type { DuelPlayer, SimEvent } from '../../../src/match/core/snapshot';
import { labSheet } from '../../../src/match/lab/sheets';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning } from '../../../src/match/league/tuning';
import { DuelTimeline } from '../../../src/match/view/duels';

const runner: DuelPlayer = { side: 'home', who: 'runner-id', slot: 3, name: 'Alex Lane' };
const chaser: DuelPlayer = { side: 'away', who: 'chaser-id', slot: 3, name: 'Sam Field' };
const win = (tick: number, kind: string, winner = runner, loser = chaser): SimEvent => ({
  tick, kind, text: '', duel: { winner, loser },
});

it('uses player identity across slots, counts distinct wins, and keeps the reverse matchup separate', () => {
  const memory = new DuelTimeline();
  const first = win(10, 'step'), duplicate = win(10, 'fend');
  const replacement = win(20, 'fend', runner, { ...chaser, who: 'different-id' });
  const rematch = win(30, 'break-tackle', { ...runner, slot: 2 }, chaser);
  const revenge = win(45, 'held-up', chaser, runner);
  memory.sync([first, duplicate, replacement, rematch, revenge]);
  expect(memory.result(first)?.text).toBe('Alex Lane steps Sam Field.');
  expect(memory.result(duplicate)).toBeUndefined();
  expect(memory.result(replacement)?.wins).toBe(1);
  expect(memory.result(rematch)?.text).toBe('Alex Lane busts through Sam Field again!');
  expect(memory.result(revenge)?.text).toBe('Sam Field holds up Alex Lane.');
});

it('finds the first step-then-bust repeat and hears the first win when resumed from a Lab seek', () => {
  replayBeforeRunningLines();
  // Reapers v Crocs, seed 1: Quartermaine steps Binnington then beats him again with a clean bust.
  const home = labSheet('rival-reapers');
  const away = labSheet('rival-crocs');
  const live = new Runner(seed => new LiveSim(home, away, seed), 1);
  const memory = new DuelTimeline();
  const next = (kind: string): SimEvent => live.cur.events.find(e => e.kind === kind)!;

  live.seek(773);
  live.step();
  const step = next('step');
  memory.sync(live.history);
  expect(step.text).toBe('Taj Quartermaine steps Angus Binnington!');
  expect(memory.result(step)?.text).toBe('Taj Quartermaine steps Angus Binnington.');

  live.seek(812);
  live.step();
  const bust = next('break-tackle');
  memory.sync(live.history);
  expect(memory.result(step)).toBeUndefined(); // The old timeline was rebuilt.
  expect(bust.text).toBe('Taj Quartermaine busts through Angus Binnington');
  expect(memory.result(bust)?.text).toBe('Taj Quartermaine busts through Angus Binnington again!');

  live.reseed(2);
  memory.sync(live.history);
  expect(memory.result(bust)).toBeUndefined();

  // The recorded pre-scrum, pre-shift replay still gives Goalby's original two wins.
  const shiftOff = applyTuning({ 'chase.on': 0, 'lapse.on': 0, 'scrum.on': 0, 'shapes.openSide.on': 0 });
  try {
    const again = new Runner(seed => new LiveSim(home, away, seed), 3);
    const quiet = new DuelTimeline();
    again.seek(3418);
    again.step();
    const oldStep = again.cur.events.find(e => e.kind === 'step')!;
    quiet.sync(again.history);
    expect(oldStep.text).toBe('Cruz Goalby steps Rhys Iliffe!');
    expect(quiet.result(oldStep)?.text).toBe('Cruz Goalby steps Rhys Iliffe.');
    again.seek(5423);
    again.step();
    const oldBust = again.cur.events.find(e => e.kind === 'break-tackle')!;
    quiet.sync(again.history);
    expect(oldBust.text).toBe('Cruz Goalby busts through Rhys Iliffe');
    expect(quiet.result(oldBust)?.text).toBe('Cruz Goalby busts through Rhys Iliffe again!');
  } finally { shiftOff(); }
}, 30_000);
