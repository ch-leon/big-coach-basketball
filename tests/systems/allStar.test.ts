// The All-Star weekend in the season (docs/specs/basketball-all-star.md): who may go, what he
// misses, what he wins, and what the save keeps.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ALL_STAR } from '../../src/config';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { isPlayer } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, clearTickHooks } from '../../src/core/time';
import { validAllStar, type AllStarWeekend } from '../../src/data/allStar';
import { allStarCandidates, allStarClash, allStarEntry, settled, starRating } from '../../src/systems/allStar';
import { enterAllStar, finishAllStar, pickAllStar, registerAllStarSystem } from '../../src/systems/allStarCommit';
import { closingEventOpportunities, eventOpportunities } from '../../src/systems/eventOpportunities';
import { atAllStar, awayPlayerIds, lineupAbsences } from '../../src/systems/playerAvailability';
import { lineupSlotText } from '../../src/ui/screens/player';

const star = (s: GameState = getState()): string => s.squad[0]!.id;

/** A career at week 16 with one man, the first of the squad, good enough to go to either. */
function career(): GameState {
  const { squad } = getState();
  return { ...getState(), week: ALL_STAR.WEEK, squad: squad.map((p, i) => ({
    ...p, injuredWeeks: 0, stats: { ...p.stats, ...(i ? { speed: 10, strength: 10, shooting: 10 } : { speed: 95, strength: 95, shooting: 95 }) },
  })) };
}
/** The saved career is really in week 6; its fixtures say so, and the save and the calendar check them. */
const onItsOwnWeek = (): void => { bytes.clear(); setState({ week: 6 }); };
let bytes: Map<string, string>;
let opened: GameState;
beforeEach(() => {
  bytes = new Map<string, string>();
  const store = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
  vi.stubGlobal('localStorage', store);
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  const r = installImportedSave(readFileSync(new URL('../fixtures/saves/league-career/week-6.json', import.meta.url), 'utf8'), 1);
  if (!r.ok) throw Error(r.message);
  opened = r.state;
  loadState(opened);
  loadState(career());
});
afterEach(() => { clearTickHooks(); bus.clear(); vi.unstubAllGlobals(); });

it('lets a fit man in the league’s top eight go, in week 16 and no other', () => {
  for (const event of ['dunk', 'threes'] as const) {
    expect(allStarCandidates(getState(), event).map((c) => [c.player.id, c.rank])).toEqual([[star(), 0]]);
    expect(allStarCandidates({ ...getState(), week: 15 }, event)).toEqual([]);
    expect(allStarCandidates({ ...getState(), week: 17 }, event)).toEqual([]);
    const hurt = getState().squad.map((p, i) => (i ? p : { ...p, injuredWeeks: 1 }));
    expect(allStarCandidates({ ...getState(), squad: hurt }, event)).toEqual([]);
  }
  const weak = getState().squad.map((p) => ({ ...p, stats: { ...p.stats, speed: 5, strength: 5 } }));
  expect(allStarCandidates({ ...getState(), squad: weak }, 'dunk')).toEqual([]);
});

it('fills the field with the best three from the other clubs of our league', () => {
  expect(enterAllStar('dunk', star())).toBeNull();
  const { field } = allStarEntry(getState(), 'dunk')!;
  expect(field.map((m) => m.clubId === getState().clubId)).toEqual([true, false, false, false]);
  const ratings = field.slice(1).map((m) => starRating({ stats: m.stats as never }, 'dunk'));
  expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
  expect(enterAllStar('dunk', star())).not.toBeNull(); // one man an event
  expect(enterAllStar('threes', star())).toBeNull(); // and he may do both
});

it('takes him out of that week’s side, but not out of training', () => {
  expect(lineupAbsences(getState()).has(star())).toBe(false);
  enterAllStar('threes', star());
  expect([...atAllStar(getState())]).toEqual([star()]);
  expect(lineupAbsences(getState()).has(star())).toBe(true);
  expect(awayPlayerIds(getState()).has(star())).toBe(false);
  expect(lineupSlotText(getState(), star())).toBe('At the All-Star weekend');
  finishAllStar('threes');
  expect(lineupAbsences(getState()).has(star())).toBe(true); // it is still the weekend
  expect(lineupAbsences({ ...getState(), week: 17 }).has(star())).toBe(false);
  expect(lineupAbsences({ ...getState(), season: 2 }).has(star())).toBe(false);
});

it('is on a week with no league round, so only a Cup game can clash', () => {
  const inWeek = getState().competitions!.instances.flatMap((i) => i.fixtures.filter((f) => f.slot === ALL_STAR.WEEK).map(() => i.definition.format.kind));
  expect(inWeek.filter((kind) => kind === 'league')).toEqual([]);
  expect(allStarClash(getState())).toBeNull();
  const s = getState(), league = s.competitions!.instances.find((i) => i.fixtures.some((f) => f.homeId === s.clubId && f.status === 'scheduled'))!;
  const f = league.fixtures.find((g) => g.homeId === s.clubId && g.status === 'scheduled')!;
  const cup = { ...league, fixtures: [{ ...f, slot: ALL_STAR.WEEK }] };
  const rival = s.league.clubs.find((c) => c.id === f.awayId)!.name;
  expect(allStarClash({ ...s, competitions: { ...s.competitions!, instances: [cup] } })).toBe(rival);
});

it('keeps each pick, pays once, and rolls none of the career’s dice', () => {
  const before = getState();
  enterAllStar('dunk', star());
  expect(pickAllStar({ event: 'dunk', dunks: ['mid'] })).toBe(true);
  expect(allStarEntry(getState(), 'dunk')!.picks).toEqual({ event: 'dunk', dunks: ['mid'] });
  expect(JSON.parse(bytes.get(slotKey(1))!)).toMatchObject({ allStar: getState().allStar });
  const due = settled(getState(), 'dunk')!;
  expect(finishAllStar('dunk')).toEqual(due.lines);
  const after = getState();
  expect(allStarEntry(after, 'dunk')!.place).toBe(due.place);
  expect(after.reputation).toBe(before.reputation + ALL_STAR.REP[due.place]!);
  expect(after.squad[0]!.morale).toBe(Math.min(100, before.squad[0]!.morale + ALL_STAR.MORALE[due.place]!));
  expect(finishAllStar('dunk')).toEqual([]);
  expect(pickAllStar({ event: 'dunk', dunks: ['easy'] })).toBe(false);
  // No cash, no stats, no league figures, no dice.
  for (const k of ['money', 'league', 'competitions', 'rngSeed', 'finance', 'lineup'] as const) expect(after[k]).toEqual(before[k]);
  expect(after.squad[0]!.stats).toEqual(before.squad[0]!.stats);
  expect(after.squad[0]!.seasonStats).toEqual(before.squad[0]!.seasonStats);
  expect(after.squad.slice(1)).toEqual(before.squad.slice(1));
});

/** The entry with a night's seed on which our man comes `place`. */
function comes(place: number): void {
  const { allStar } = getState();
  for (let seed = 1; seed < 400; seed++) {
    setState({ allStar: { ...allStar!, dunk: { ...allStar!.dunk!, seed } } });
    if (settled(getState(), 'dunk')!.place === place) return;
  }
  throw Error(`never came ${place}`);
}

it('puts a win on his record and no other place', () => {
  enterAllStar('dunk', star());
  comes(1);
  expect(settled(getState(), 'dunk')!.patch.squad[0]!.allStarWins).toBeUndefined();
  comes(0);
  expect(finishAllStar('dunk').length).toBe(3);
  expect(getState().squad[0]!.allStarWins).toEqual([{ season: getState().season, event: 'dunk' }]);
  expect(isPlayer(getState().squad[0])).toBe(true);
});

it('finishes a contest he was left at when the week is played', () => {
  const news: string[] = [];
  bus.on('ui:notify', (n) => news.push(n.text));
  enterAllStar('dunk', star());
  enterAllStar('threes', star());
  registerAllStarSystem();
  bytes.clear();
  expect(installImportedSave(JSON.stringify({ ...opened, allStar: getState().allStar }), 1).ok).toBe(true);
  const saved = loadSlot(1);
  if (saved.status !== 'ok') throw Error('expected the career');
  loadState(saved.state);
  advanceWeek();
  const { allStar } = getState();
  expect(allStar!.dunk!.place).toBeTypeOf('number');
  expect(allStar!.threes!.place).toBeTypeOf('number');
  expect(news.filter((t) => t.includes('All-Star'))).toHaveLength(2);
});

it('pays nothing for the morale or the record of a man who has left', () => {
  enterAllStar('dunk', star());
  comes(0);
  const gone = { ...getState(), squad: getState().squad.slice(1) };
  expect(settled(gone, 'dunk')!.patch.squad).toEqual(gone.squad);
});

it('is on the events list in its week, and asks before the week is played', () => {
  const row = (s: GameState) => eventOpportunities(s).find((e) => e.id === 'all-star');
  const closing = () => closingEventOpportunities(getState(), 1).some((e) => e.id === 'all-star');
  expect(row({ ...getState(), week: 15 })).toBeUndefined();
  expect(row(getState())).toMatchObject({ status: 'available', closesWeek: ALL_STAR.WEEK });
  expect(closing()).toBe(true);
  enterAllStar('dunk', star());
  enterAllStar('threes', star());
  expect(row(getState())!.detail).toBe('Dunk contest: under way · Three-point shootout: under way');
  expect(closing()).toBe(false);
  const weak = { ...getState(), allStar: undefined as never, squad: getState().squad.slice(1) };
  expect(row(weak)).toMatchObject({ status: 'locked' });
});

it('comes back from the save as it was left', () => {
  enterAllStar('dunk', star());
  pickAllStar({ event: 'dunk', dunks: ['hard', 'easy'] });
  enterAllStar('threes', star());
  pickAllStar({ event: 'threes', threes: { rack: 4, pace: 'slow' } });
  comes(0);
  finishAllStar('dunk');
  onItsOwnWeek();
  const kept = installImportedSave(JSON.stringify(getState()), 1);
  if (!kept.ok) throw Error(kept.message);
  const back = loadSlot(1);
  if (back.status !== 'ok') throw Error('expected the career');
  expect(back.state.allStar).toEqual(getState().allStar);
  expect(back.state.squad[0]!.allStarWins).toEqual(getState().squad[0]!.allStarWins);
});

it('refuses a damaged weekend and takes a career without one', () => {
  enterAllStar('dunk', star());
  const good = getState().allStar!;
  const bad = (change: (w: AllStarWeekend & Record<string, any>) => void): boolean => {
    const w = structuredClone(good) as AllStarWeekend & Record<string, any>;
    change(w);
    return validAllStar(w, 1);
  };
  expect(validAllStar(good, 1)).toBe(true);
  expect(bad((w) => { w.season = 2; })).toBe(false);
  expect(bad((w) => { w.dunk!.field.pop(); })).toBe(false);
  expect(bad((w) => { w.dunk!.field[1] = w.dunk!.field[2]!; })).toBe(false);
  expect(bad((w) => { w.dunk!.place = 4; })).toBe(false);
  expect(bad((w) => { w.dunk!.picks = { event: 'dunk', dunks: ['huge'] } as never; })).toBe(false);
  expect(bad((w) => { w.dunk!.picks = { event: 'threes', threes: null }; })).toBe(false);
  expect(bad((w) => { w.threes = w.dunk!; })).toBe(false);
  const p = getState().squad[0]!;
  expect(isPlayer({ ...p, allStarWins: [{ season: 1, event: 'dunk' }] })).toBe(true);
  expect(isPlayer({ ...p, allStarWins: [{ season: 1, event: 'dunk' }, { season: 1, event: 'dunk' }] })).toBe(false);
  expect(isPlayer({ ...p, allStarWins: [{ season: 1, event: 'karaoke' }] })).toBe(false);
});
