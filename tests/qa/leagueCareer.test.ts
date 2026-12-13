import { bus } from '../../src/core/events';
import { advanceUntil } from '../../src/core/advance';
import { advanceWeek, advanceWeeks } from '../../src/core/time';
import { __setStorage, getSlotSummaries, importSave, loadCareer, loadSlot, saveSettledLeagueMatch, slotKey } from '../../src/core/save';
import { getState, loadState, SAVE_VERSION, type GameState } from '../../src/core/state';
import { describe, expect, it } from 'vitest';
import { generateLeagueCareerUIFixtures, runLeagueCareerQA } from '../../src/qa/leagueCareer';
import { careerPath } from '../../src/systems/careerPath';
import { withoutMiniMissions } from '../helpers/clubLoop';

describe('production League career QA', () => {
  it.each(['au', 'uk'] as const)('%s plays and reloads real years one and two before entering year three', async pack => {
    const result = await runLeagueCareerQA({ pack, seed: 573, seasons: 2 });
    expect(result.problems).toEqual([]);
    expect(result.namespace).toBeNull();
    expect(result.initialUnsigned).toBe(12);
    expect(result.seasons.map(s => s.season)).toEqual([1, 2]);
    expect(result.finalSeason).toBe(3);
    expect(result.roundTrips).toBeGreaterThanOrEqual(6);
    expect(result.intervals).toBe(50);
    expect(result.matches).toBeGreaterThan(0);
    expect(result.seasons.every(s => s.receipts > 0 && s.annualSurvivors > 0)).toBe(true);
    expect(result.seasons.every(s => s.leagueId === result.initialLeagueId)).toBe(true);
  }, 180_000);
});

// Synthetic sporting scores only: these assertions do not claim real season wins.
it('creates normal annual UI saves for earned access, staying, moving down and returning after a losing year', async () => {
  const snapshots = new Map<string, GameState>();
  const result = await generateLeagueCareerUIFixtures({ pack: 'au', seed: 573,
    snapshot: (name, state) => { snapshots.set(name, state); } });
  expect(result.problems).toEqual([]);
  expect(result.evidence).toBe('controlled-sporting-results');
  expect(result.finalSeason).toBe(5);
  expect(result.seasons.map(s => s.premiership)).toEqual([true, true, true, false]);
  const beforeFinal = snapshots.get('season-1-before-final')!;
  expect(beforeFinal).toBeDefined();
  expect(beforeFinal.week).toBe(beforeFinal.competitions!.calendar!.slots.length);
  expect(beforeFinal.competitions!.leagueCareer!.phase).toBe('active');
  expect(beforeFinal.history).toHaveLength(0);
  const final = beforeFinal.competitions!.instances.flatMap(i => i.fixtures).find(f => f.slot === beforeFinal.week
    && (f.homeId === beforeFinal.clubId || f.awayId === beforeFinal.clubId));
  expect(final?.status).toBe('scheduled');
  expect(final?.result).toBeUndefined();
  const lost = snapshots.get('season-4-closed')!;
  expect(lost.history[3]).toMatchObject({ wins: 0, losses: 14, premiership: false });
  expect(lost.competitions!.leagueCareer!.access.map(a => a.leagueId)).toContain('au-championship');
  expect(snapshots.get('season-4-accepted')!.capAccount.tier).toBe('championship');
  expect(careerPath(snapshots.get('season-4-accepted')!)?.steps[2]?.detail).toBe('Unlocked permanently');
  expect(snapshots.get('season-5-accepted')!.competitions!.leagueCareer!.accepted!.leagueId).toBe('au-championship');
}, 180_000);


// The match hooks, week settlement, receipt validation and save loader are real.
// Controlled scores exercise both branches of the best-of-three.
it('settles and reloads both a sweep and a 2–1 Champions Series on the standard calendar', async () => {
  const snapshots = new Map<string, GameState>();
  const completions: GameState['careerCompletion'][] = [];
  const savedCompletions: GameState['careerCompletion'][] = [];
  const result = await generateLeagueCareerUIFixtures({
    pack: 'au', seed: 573, seasons: 5, titleRewards: true, snapshot: (name, state) => {
      if (name === 'initial-gate') bus.on('career:completed', result => {
        completions.push(result);
        const saved = loadSlot(1);
        savedCompletions.push(saved.status === 'ok' ? saved.state.careerCompletion : undefined);
      });
      if (name === 'season-6-accepted') expect(getSlotSummaries()[0]?.careerScore).toBe(11300);
      snapshots.set(name, state);
    },
  });
  expect(result.problems).toEqual([]);
  expect(result.intervals).toBe(125);
  expect(careerPath(snapshots.get('season-3-closed')!)?.next).toMatch(/^Confirm Premier League to play .+ next preseason\.$/);
  const sweep = careerPath(snapshots.get('season-4-series-week-3')!);
  expect(sweep?.seriesLine).toMatch(/^Won 2–0 v /);
  expect(sweep?.firstWinSeason).toBe(4);
  const beforeDecider = snapshots.get('season-5-series-week-3')!;
  const afterDecider = snapshots.get('season-5-series-week-4')!;
  expect(beforeDecider.week).toBe(4);
  expect(careerPath(beforeDecider)?.seriesLine).toContain('1–1 · Game 3, Week 4 home');
  expect(afterDecider.week).toBe(5);
  expect(careerPath(afterDecider)?.seriesLine).toMatch(/^Won 2–1 v /);
  const accepted = snapshots.get('season-6-accepted')!;
  const completion = { season: 4, week: 3, seriesLosses: 0, score: 11300 };
  expect(completions).toEqual([expect.objectContaining(completion)]);
  expect(savedCompletions).toEqual(completions);
  expect(snapshots.get('season-4-series-week-3')?.careerCompletion).toMatchObject(completion);
  expect(accepted.careerCompletion).toMatchObject(completion);
  const scored = importSave(JSON.stringify({ ...withoutMiniMissions(accepted), version: 63 }));
  expect(scored).toMatchObject({ ok: true, state: {
    version: SAVE_VERSION, careerCompletion: completion, miniMissions: { season: 6, results: [], sheets: [], active: null },
  } });
  expect(scored.ok && scored.state.careerCompletion).toEqual(accepted.careerCompletion);
  const old = importSave(JSON.stringify({ ...withoutMiniMissions(accepted), version: 62, careerCompletion: undefined }));
  expect(old).toMatchObject({ ok: true, state: { version: SAVE_VERSION } });
  expect(old.ok && old.state.careerCompletion).toEqual(accepted.careerCompletion);
  // A saved demo career can predate the permanent score. The title needs
  // both receipts so a Series win never offers the Local licence again.
  const prologue = { runId: 'a'.repeat(32), formerClubId: 'rival-reapers', ending: 'champion' } as const;
  const former = JSON.stringify({ ...withoutMiniMissions(accepted), version: 62, careerCompletion: undefined, prologue });
  const slots = new Map([[slotKey(1), former]]);
  __setStorage({
    getItem: k => slots.get(k) ?? null,
    setItem: (k, value) => { slots.set(k, value); },
    removeItem: k => { slots.delete(k); },
  });
  try {
    expect(getSlotSummaries()[0]).toMatchObject({ prologueId: prologue.runId, careerScore: completion.score });
    expect(loadSlot(1)).toMatchObject({ status: 'ok', state: { prologue, careerCompletion: completion } });
  } finally { __setStorage(null); }
  const activeSweep = snapshots.get('season-4-series-week-3')!;
  const migratedSweep = importSave(JSON.stringify({ ...withoutMiniMissions(activeSweep), version: 62, careerCompletion: undefined }));
  expect(migratedSweep).toMatchObject({ ok: true, state: {
    week: 4, careerCompletion: completion, matchIncome: activeSweep.matchIncome,
  } });
  expect(importSave(JSON.stringify({ ...accepted, careerCompletion: { ...accepted.careerCompletion, score: 1 } })).ok).toBe(false);
  expect(accepted.history[3]?.league?.championsSeries).toMatchObject({ wins: 2, losses: 0 });
  expect(accepted.history[4]?.league?.championsSeries).toMatchObject({ wins: 2, losses: 1 });
  expect(careerPath(accepted)?.firstWinSeason).toBe(4);
  expect(accepted.competitions?.instances.every(i => i.season >= 5)).toBe(true);

  const source = snapshots.get('season-4-before-series-game-2')!;
  for (const resume of ['single', 'multiple', 'batch'] as const) {
    const key = slotKey(1);
    const checkpoint = JSON.stringify(source);
    const bytes = new Map([[key, checkpoint]]);
    let fail = true, confirmed = 0;
    __setStorage({
      getItem: k => bytes.get(k) ?? null,
      setItem(k, value) {
        if (fail && k === key && value.includes('"careerCompletion"')) throw Error('quota');
        bytes.set(k, value);
      },
      removeItem: k => { bytes.delete(k); },
    });
    try {
      expect(loadCareer(1).status).toBe('ok');
      loadState(activeSweep);
      expect(saveSettledLeagueMatch(activeSweep, { source, slot: 1, namespace: null }, () => { confirmed++; })).toBe(false);
      expect(bytes.get(key)).toBe(checkpoint);
      expect(confirmed).toBe(0);
      fail = false;
      if (resume === 'single') advanceWeek();
      else if (resume === 'batch') advanceWeeks(2);
      else expect(await advanceUntil({ kind: 'weeks', weeks: 2 })).toMatchObject({
        weeksPlayed: 0, stop: { kind: 'career-complete' },
      });
      expect(confirmed).toBe(1);
      expect(getState().week, resume).toBe(4);
      expect(getState().matchIncome).toEqual(activeSweep.matchIncome);
      expect(loadSlot(1)).toMatchObject({ status: 'ok', state: { week: 4, careerCompletion: completion } });
    } finally { __setStorage(null); }
  }
}, 180_000);

it('carries a lost Champions Series into the next season without completing', async () => {
  const snapshots = new Map<string, GameState>();
  const result = await generateLeagueCareerUIFixtures({ pack: 'au', seed: 573, titleRewards: true,
    snapshot: (name, state) => { snapshots.set(name, state); } });
  expect(result.problems).toEqual([]);
  const continued = snapshots.get('season-5-accepted')!;
  expect(continued.history[3].league?.championsSeries).toMatchObject({ wins: 0, losses: 2 });
  expect(continued.careerCompletion).toBeUndefined();
}, 180_000);

it('stops a multi-week advance on the first 2–1 Series win and resumes at Week 5', async () => {
  const snapshots = new Map<string, GameState>();
  const result = await generateLeagueCareerUIFixtures({
    pack: 'au', seed: 573, seasons: 4, titleRewards: true, firstSeriesDecider: true,
    snapshot: (name, state) => { snapshots.set(name, state); },
  });
  expect(result.problems).toEqual([]);
  const before = snapshots.get('season-4-series-week-3')!;
  const after = snapshots.get('season-4-series-week-4')!;
  expect(before.careerCompletion).toBeUndefined();
  expect(after.week).toBe(5);
  expect(after.careerCompletion).toMatchObject({ season: 4, week: 4, seriesLosses: 1, sweep: 0, score: 11250 });
  expect(snapshots.get('season-5-accepted')!.careerCompletion).toEqual(after.careerCompletion);
}, 180_000);
