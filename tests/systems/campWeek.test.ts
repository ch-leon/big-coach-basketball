import { beforeEach, expect, it } from 'vitest';
import { STAT_MAX } from '../../src/config';
import { getState, newCardWeek, setState } from '../../src/core/state';
import { importSave, loadSlot } from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { campMatchesLeft, captureCampPreview, confirmCamp, previewCamp, withCampStats } from '../../src/systems/campWeek';
import { resolveLineup } from '../../src/systems/lineup';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(async () => {
  setCareerNamespace(null);
  await leagueCareer();
  setState({ clubLoop: { ...getState().clubLoop, electrolytes: 360, smarts: 12 } });
});

function buy() {
  const result = captureCampPreview();
  if (!result.ok) throw Error(result.message);
  expect(confirmCamp(result.preview)).toEqual({ ok: true });
  expect(confirmCamp(result.preview).ok).toBe(false);
}

it('counts only settled League games, survives reload and stops after two camps', () => {
  buy();
  expect(getState().clubLoop).toMatchObject({ electrolytes: 240, smarts: 12 });
  expect(loadSlot(1)).toMatchObject({ status: 'ok', state: { clubLoop: { camp: { used: 1 } } } });
  for (let week = 1; week <= 4; week++) playSlot();
  expect(campMatchesLeft(getState())).toBe(2);
  playSlot();
  expect(campMatchesLeft(getState())).toBe(1);
  expect(previewCamp(getState()).ok).toBe(false);
  playSlot();
  expect(campMatchesLeft(getState())).toBe(0);
  buy();
  playSlot(); // Cup slot, no League game.
  expect(campMatchesLeft(getState())).toBe(2);
  playSlot();
  playSlot();
  expect(campMatchesLeft(getState())).toBe(0);
  expect(previewCamp(getState())).toEqual({ ok: false, message: 'No camps left this season.' });
});

it.each([false, true])('boosts starters and bench on a detached sheet with Card Week %s', cards => {
  buy();
  const s = getState();
  const state = cards ? { ...s, cardWeek: newCardWeek(s.rngSeed) } : s;
  if (state.cardWeek) {
    state.cardWeek.active = ['first', 'second'].map(cardId => ({ kind: 'buff', cardId, level: 3, season: 1, week: 1 }));
  }
  const original = structuredClone(state.squad);
  const picked = resolveLineup(state.lineup, state.squad);
  const sheet = playerMatchSheet(state, picked, new Set());
  const plain = playerMatchSheet({ ...state, clubLoop: { ...state.clubLoop,
    camp: { season: 1, used: 0, startedAt: null } } }, picked, new Set());
  for (const group of ['roster', 'bench'] as const) {
    expect(sheet[group]!.length).toBeGreaterThan(0);
    sheet[group]!.forEach((p, i) => {
      const stats = plain[group]![i]!.stats!;
      expect(p.stats).toEqual({ ...stats, speed: Math.min(STAT_MAX, stats.speed + 3),
        strength: Math.min(STAT_MAX, stats.strength + 3), stamina: Math.min(STAT_MAX, stats.stamina + 3) });
    });
  }
  expect(state.squad).toEqual(original);
  expect(withCampStats({ ...original[0]!.stats, speed: STAT_MAX - 1 }).speed).toBe(STAT_MAX);
});

it('refuses a stale balance and malformed saved camp', () => {
  const result = captureCampPreview();
  if (!result.ok) throw Error(result.message);
  setState({ clubLoop: { ...getState().clubLoop, electrolytes: 119 } });
  expect(confirmCamp(result.preview)).toEqual({ ok: false, message: 'Need 1 more Protein.' });
  const s = getState();
  for (const camp of [null, { season: 1, used: 1, startedAt: null },
    { season: 1, used: 3, startedAt: { season: 1, elapsedIntervals: 0 } }])
    expect(importSave(JSON.stringify({ ...s, clubLoop: { ...s.clubLoop, camp } })).ok).toBe(false);
});
