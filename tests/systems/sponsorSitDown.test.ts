// Sponsor sit-downs (#1019, docs/specs/club-loop-stage-3b-sponsors.md, Approaching
// a sponsor) on a saved week-6 League career: each reason a sponsor can't be
// approached, the one-a-week wait, a full board, the step that signs, the one
// verified save through the active slot, the drill holds, nothing else moving, and
// the two rules The Long Lunch (#1002) will use.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState, type PlacedFacility, type SponsorsState } from '../../src/core/state';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks, registerTickHook, weekHeld } from '../../src/core/time';
import { SPONSOR_IDS, SPONSORS, type SponsorId } from '../../src/data/sponsors';
import { advanceWeekAsTapped, registerAllSystems } from '../../src/qa/soak';
import { parkedLeagueFixture } from '../../src/systems/parkedLeagueFixture';
import { captureSitDownPreview, confirmSitDown } from '../../src/systems/sponsorCommit';
import {
  addSponsorSteps, previewSitDown, sitDownUsed, sponsorBlockText, sponsorOptions, sponsorPerkOn, sponsorReadyForLunch,
  sponsorSigned, sponsorSteps, type SitDownPreview,
} from '../../src/systems/sponsors';

const fixture = (path: string) => readFileSync(new URL(`../fixtures/saves/league-career/${path}`, import.meta.url), 'utf8');
const board = (level: 1 | 2 | 3): PlacedFacility => ({ id: 'sit-down-board', defId: 'sponsorBoard', level, x: 0, y: 14 });
const ALL_MILESTONES = ['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown'] as const;

interface Opts { snags?: number; boardLevel?: 0 | 1 | 2 | 3; sponsors?: Partial<SponsorsState>; unlockAll?: boolean }

/** A saved week-6 League career (calendar count 5) with a Sponsor Board, Snags and sponsor data written into the save. */
function setup({ snags = 200, boardLevel = 1, sponsors = {}, unlockAll = false }: Opts = {}) {
  const bytes = new Map<string, string>();
  const store = {
    getItem: (k: string) => bytes.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => { bytes.set(k, v); }),
    removeItem: (k: string) => { bytes.delete(k); },
  };
  vi.stubGlobal('localStorage', store);
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  const result = installImportedSave(fixture('week-6.json'), 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const loop = s.clubLoop;
  const installed: GameState = {
    ...s,
    facilities: boardLevel ? [...s.facilities, board(boardLevel)] : s.facilities,
    clubLoop: { ...loop, snags,
      supporters: unlockAll ? { ...loop.supporters, reached: [...ALL_MILESTONES] } : loop.supporters,
      sponsors: { ...loop.sponsors, ...(unlockAll ? { quests: { winDerby: 3, outreachDays: 3, physioCentre: 1 } } : {}), ...sponsors } },
  };
  const reinstalled = installImportedSave(JSON.stringify(installed), 1);
  if (!reinstalled.ok) throw Error(reinstalled.message);
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
  return { bytes, store };
}

function capture(id: SponsorId): SitDownPreview {
  const r = captureSitDownPreview(id);
  if (!r.ok) throw Error(r.message);
  return r.preview;
}

const blockOf = (id: SponsorId) => sponsorOptions(getState()).find(o => o.sponsor.id === id)!.block;
const sponsorsNow = () => getState().clubLoop.sponsors;
const setSponsors = (patch: Partial<SponsorsState>) => setState({ clubLoop: { ...getState().clubLoop, sponsors: { ...sponsorsNow(), ...patch } } });
/** Move the calendar count, as a settled slot does. */
function setCount(count: number, season = getState().season): void {
  const c = getState().competitions!;
  setState({ season, competitions: { ...c, calendar: { ...c.calendar!, elapsedIntervals: count } } });
}

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('why a sponsor can\'t be approached', () => {
  it('no Sponsor Board: nobody can be', () => {
    setup({ boardLevel: 0 });
    expect(sponsorOptions(getState()).map(o => o.block)).toEqual(SPONSOR_IDS.map(() => ({ reason: 'no-board' })));
    expect(captureSitDownPreview('dazzasUtes')).toMatchObject({ ok: false, reason: 'no-board', message: 'Dazza\'s Discount Utes: Needs a Sponsor Board.' });
  });

  it('with a board, Dazza\'s is open and the rest are locked, each with what is missing', () => {
    setup({ sponsors: { quests: { winDerby: 0, outreachDays: 1, physioCentre: 0 } } });
    const options = sponsorOptions(getState());
    expect(options.map(o => [o.sponsor.id, o.block?.reason ?? null, o.unlocked, o.signed, o.steps])).toEqual([
      ['dazzasUtes', null, true, false, 0], ['wanderingDimSim', 'locked', false, false, 0], ['noLookPizza', 'locked', false, false, 0],
      ['shedsFm', 'locked', false, false, 0], ['crackinBacks', 'locked', false, false, 0], ['dunksAndDuds', 'locked', false, false, 0],
      ['boltsAndAll', 'locked', false, false, 0], ['bigRegs', 'locked', false, false, 0]]);
    // 1,200 supporters: 150 short of The Hill Has Regulars.
    expect(blockOf('wanderingDimSim')).toEqual({ reason: 'locked', missing: { kind: 'supporters', supporters: 1350, need: 150 } });
    expect(sponsorBlockText(blockOf('wanderingDimSim')!)).toBe('Needs 1,350 supporters, 150 to go');
    expect(blockOf('shedsFm')).toMatchObject({ reason: 'locked', missing: { kind: 'quest', quest: 'outreachDays', progress: { count: 1, target: 3, done: false } } });
    expect(sponsorBlockText(blockOf('shedsFm')!)).toBe('Get on the radio\'s good side (1 of 3)');
    expect(blockOf('crackinBacks')).toMatchObject({ reason: 'locked', missing: { kind: 'quest', quest: 'physioCentre', progress: { count: 0, target: 1 } } });
    expect(captureSitDownPreview('bigRegs')).toMatchObject({ ok: false, reason: 'locked', block: { missing: { supporters: 3000, need: 1800 } } });
  });

  it('a count past a milestone that no slot has marked yet has nothing to go, and is still locked', () => {
    setup();
    setState({ reputation: 40 });
    expect(blockOf('wanderingDimSim')).toEqual({ reason: 'locked', missing: { kind: 'supporters', supporters: 1350, need: 0 } });
    expect(sponsorBlockText(blockOf('wanderingDimSim')!)).toBe('1,350 supporters reached. Opens when the week settles');
  });

  it('a milestone or a done quest unlocks its sponsor', () => {
    setup({ unlockAll: true });
    expect(sponsorOptions(getState()).every(o => o.unlocked && o.block === null)).toBe(true);
  });

  it('says how many more Snags the sit-down needs', () => {
    setup({ snags: 11 });
    expect(blockOf('dazzasUtes')).toEqual({ reason: 'short', need: 4 });
    expect(captureSitDownPreview('dazzasUtes')).toMatchObject({ ok: false, reason: 'short', message: 'Dazza\'s Discount Utes: Need 4 more Snags.' });
  });

  it('a signed sponsor is signed, whatever else holds', () => {
    setup({ boardLevel: 0, snags: 0, sponsors: { signed: ['dazzasUtes'] } });
    expect(blockOf('dazzasUtes')).toEqual({ reason: 'signed' });
    expect(sponsorOptions(getState())[0]).toMatchObject({ signed: true, steps: 2 });
    expect(captureSitDownPreview('dazzasUtes')).toMatchObject({ ok: false, reason: 'signed' });
  });
});

describe('one sit-down a week', () => {
  it('closes every sponsor after one, until another slot has settled', () => {
    setup({ unlockAll: true });
    expect(confirmSitDown(capture('dazzasUtes')).ok).toBe(true);
    expect(sponsorsNow().lastSitDown).toEqual({ season: getState().season, elapsedIntervals: 5 });
    expect(sitDownUsed(getState())).toBe(true);
    for (const id of SPONSOR_IDS) expect(blockOf(id)).toEqual({ reason: 'too-soon' });
    expect(captureSitDownPreview('wanderingDimSim')).toMatchObject({ ok: false, reason: 'too-soon' });
    setCount(6);
    expect(sitDownUsed(getState())).toBe(false);
    expect(sponsorOptions(getState()).every(o => o.block === null)).toBe(true);
    expect(confirmSitDown(capture('wanderingDimSim')).ok).toBe(true);
    expect(blockOf('dazzasUtes')).toEqual({ reason: 'too-soon' });
  });

  it('a new season\'s first slot is after the old season\'s last, though the count starts again', () => {
    setup();
    setSponsors({ lastSitDown: { season: getState().season, elapsedIntervals: 5 } });
    expect(blockOf('dazzasUtes')).toEqual({ reason: 'too-soon' });
    setCount(0, getState().season + 1);
    expect(blockOf('dazzasUtes')).toBeNull();
  });
});

describe('a full board', () => {
  it('waits for the board level that adds a space', () => {
    setup({ unlockAll: true, sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza'], steps: { shedsFm: 2 } } });
    expect(blockOf('shedsFm')).toEqual({ reason: 'no-space', boardLevel: 2 });
    expect(sponsorBlockText(blockOf('shedsFm')!)).toBe('The board is full. A level 2 board holds 5 signs');
    expect(captureSitDownPreview('shedsFm')).toMatchObject({ ok: false, reason: 'no-space' });
    // A first step needs a space too: courting waits for the next board level.
    expect(blockOf('crackinBacks')).toEqual({ reason: 'no-space', boardLevel: 2 });
    setState({ facilities: getState().facilities.map(f => (f.defId === 'sponsorBoard' ? { ...f, level: 2 } : f)) });
    expect(blockOf('shedsFm')).toBeNull();
    // The part-filled bar was kept.
    expect(capture('shedsFm')).toMatchObject({ stepsBefore: 2, stepsAfter: 3, signs: { pay: null } });
  });

  it('names the level with room after a board is rebuilt lower, and none when no level has room', () => {
    setup({ unlockAll: true, sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza', 'shedsFm', 'crackinBacks'] } });
    expect(blockOf('bigRegs')).toEqual({ reason: 'no-space', boardLevel: 3 });
    expect(sponsorBlockText({ reason: 'no-space', boardLevel: null })).toBe('The board is full');
  });
});

describe('a sit-down', () => {
  it('two sit-downs, a slot apart, sign Dazza\'s Discount Utes for exactly 30 Snags, and it survives reload', () => {
    setup({ snags: 30 });
    registerAllSystems();
    const start = getState();
    const first = capture('dazzasUtes');
    expect(first).toEqual({ sponsorId: 'dazzasUtes', at: { season: start.season, elapsedIntervals: 5 }, price: 15,
      snagsBefore: 30, snagsAfter: 15, stepsBefore: 0, stepsAfter: 1, sitDowns: 2, signs: null });
    expect(confirmSitDown(first).ok).toBe(true);
    const mid = getState();
    expect(mid.clubLoop.snags).toBe(15);
    expect(mid.clubLoop.sponsors).toEqual({ ...start.clubLoop.sponsors, steps: { dazzasUtes: 1 }, lastSitDown: { season: start.season, elapsedIntervals: 5 } });
    // No cash, supporters, squad, Protein, Electrolytes or dice.
    expect({ ...mid, clubLoop: null }).toEqual({ ...start, clubLoop: null });
    expect({ ...mid.clubLoop, snags: 0, sponsors: null }).toEqual({ ...start.clubLoop, snags: 0, sponsors: null });
    expect(validateInput(JSON.parse(JSON.stringify(mid)))).toBeNull();
    expect(captureSitDownPreview('dazzasUtes')).toMatchObject({ ok: false, reason: 'too-soon' });

    // The week's match and its settled slot.
    advanceWeekAsTapped();
    expect(getState().competitions!.calendar!.elapsedIntervals).toBe(6);
    const banked = getState().clubLoop.snags;
    const second = capture('dazzasUtes');
    expect(second).toMatchObject({ price: 15, snagsBefore: banked, snagsAfter: banked - 15, stepsBefore: 1, stepsAfter: 2,
      signs: { pay: { percent: 2, when: 'match' }, perk: { kind: 'drillPrice', drill: 'chaseTheUte', electrolytes: 6 } } });
    const beforeSecond = getState();
    expect(confirmSitDown(second).ok).toBe(true);
    const after = getState();
    expect(first.price + second.price).toBe(30);
    expect(after.clubLoop.snags).toBe(banked - 15);
    expect(after.clubLoop.sponsors).toMatchObject({ signed: ['dazzasUtes'], steps: {}, lastSitDown: { elapsedIntervals: 6 } });
    expect(sponsorSigned(after, 'dazzasUtes')).toBe(true);
    expect(sponsorPerkOn(after, 'dazzasUtes')).toBe(true);
    expect({ ...after, clubLoop: null }).toEqual({ ...beforeSecond, clubLoop: null });
    expect({ ...after.clubLoop, snags: 0, sponsors: null }).toEqual({ ...beforeSecond.clubLoop, snags: 0, sponsors: null });
    expect(validateInput(JSON.parse(JSON.stringify(after)))).toBeNull();

    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the saved career');
    expect(reloaded.state.clubLoop).toEqual(after.clubLoop);
    expect(sponsorSigned(reloaded.state, 'dazzasUtes')).toBe(true);
    // Signed sponsors stay signed.
    expect(captureSitDownPreview('dazzasUtes')).toMatchObject({ ok: false, reason: 'signed' });
  });

  it('the step that signs takes the next sign space, in signing order, and clears the bar', () => {
    setup({ unlockAll: true, sponsors: { signed: ['noLookPizza'], steps: { bigRegs: 5, shedsFm: 1 } } });
    const preview = capture('bigRegs');
    expect(preview).toMatchObject({ price: 50, snagsAfter: 150, stepsBefore: 5, stepsAfter: 6, sitDowns: 6,
      signs: { pay: { percent: 6, when: 'match' }, perk: { kind: 'weekly', currency: 'smarts', amount: 3 } } });
    expect(confirmSitDown(preview).ok).toBe(true);
    expect(sponsorsNow()).toMatchObject({ signed: ['noLookPizza', 'bigRegs'], steps: { shedsFm: 1 } });
    expect(sponsorsNow().steps).not.toHaveProperty('bigRegs');
    expect(sponsorSteps(getState(), 'bigRegs')).toBe(6);
    expect(validateInput(JSON.parse(JSON.stringify(getState())), getState().version)).toBeNull();
  });

  it('a step short of the last signs nobody', () => {
    setup({ unlockAll: true, sponsors: { steps: { crackinBacks: 2 } } });
    const preview = capture('crackinBacks');
    expect(preview).toMatchObject({ stepsBefore: 2, stepsAfter: 3, signs: null });
    expect(confirmSitDown(preview).ok).toBe(true);
    expect(sponsorsNow()).toMatchObject({ signed: [], steps: { crackinBacks: 3 } });
  });
});

describe('confirming', () => {
  it('a second confirm of the same preview is refused and spends nothing more', () => {
    const { bytes } = setup();
    const preview = capture('dazzasUtes');
    expect(confirmSitDown(preview).ok).toBe(true);
    const saved = bytes.get(slotKey(1));
    const live = getState();
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason: 'too-soon' });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
    // A slot later the old preview is stale: the new one comes back and nothing is applied.
    setCount(6);
    const stale = getState();
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason: 'changed', preview: { stepsBefore: 1, stepsAfter: 2 } });
    expect(getState()).toBe(stale);
    expect(bytes.get(slotKey(1))).toBe(saved);
  });

  it('a second confirm of the step that signed is refused as signed', () => {
    setup({ sponsors: { steps: { dazzasUtes: 1 } } });
    const preview = capture('dazzasUtes');
    expect(confirmSitDown(preview).ok).toBe(true);
    const live = getState();
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason: 'signed' });
    expect(getState()).toBe(live);
  });

  it.each(['snags', 'bar', 'week'] as const)('returns the new preview when the %s changed since the preview', change => {
    const { bytes } = setup({ snags: 100, unlockAll: true });
    const preview = capture('wanderingDimSim');
    if (change === 'snags') setState({ clubLoop: { ...getState().clubLoop, snags: 120 } });
    if (change === 'bar') setSponsors({ steps: { wanderingDimSim: 1 } });
    if (change === 'week') setCount(6);
    const saved = bytes.get(slotKey(1));
    const live = getState();
    const result = confirmSitDown(preview);
    expect(result).toMatchObject({ ok: false, reason: 'changed' });
    if (result.ok || result.reason !== 'changed') throw Error('expected the new preview');
    expect(result.preview).not.toEqual(preview);
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
    // The new preview is the live one, and confirms.
    expect(confirmSitDown(result.preview).ok).toBe(true);
  });

  it('refuses a preview it did not capture, even when it matches', () => {
    setup({ snags: 40 });
    const copy = JSON.parse(JSON.stringify(capture('dazzasUtes'))) as SitDownPreview;
    expect(confirmSitDown(copy)).toMatchObject({ ok: false, reason: 'changed' });
    expect(getState().clubLoop.snags).toBe(40);
    expect(sponsorsNow().steps).toEqual({});
  });

  it.each([
    ['the Snags went', () => setState({ clubLoop: { ...getState().clubLoop, snags: 14 } }), 'short'],
    ['the board went', () => setState({ facilities: getState().facilities.filter(f => f.defId !== 'sponsorBoard') }), 'no-board'],
    ['another sit-down ran', () => setSponsors({ lastSitDown: { season: getState().season, elapsedIntervals: 5 } }), 'too-soon'],
  ] as const)('refuses on confirm when %s since the preview', (_name, change, reason) => {
    const { bytes } = setup({ snags: 40 });
    const preview = capture('dazzasUtes');
    change();
    const saved = bytes.get(slotKey(1));
    const live = getState();
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
  });

  it.each(['quota', 'readback', 'source change'] as const)('a failed save (%s) spends nothing and changes nothing', fault => {
    const { bytes, store } = setup({ snags: 40, sponsors: { steps: { dazzasUtes: 1 } } });
    const original = bytes.get(slotKey(1))!;
    const preview = capture('dazzasUtes');
    const live = getState();
    store.setItem.mockImplementation((k, v) => {
      if (k === slotKey(1) && v !== original) {
        if (fault === 'quota') throw Error('quota');
        if (fault === 'source change') setState({ clubName: 'Changed while saving' });
        bytes.set(k, fault === 'readback' ? 'damaged bytes' : v);
      } else bytes.set(k, v);
    });
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason: 'storage' });
    expect(bytes.get(slotKey(1))).toBe(original);
    expect(getState().clubLoop).toEqual(live.clubLoop);
    expect(sponsorSigned(getState(), 'dazzasUtes')).toBe(false);
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the saved career');
    expect(reloaded.state.clubLoop).toEqual(live.clubLoop);
  });

  it('refuses confirm while a slot is settling', () => {
    setup({ snags: 40 });
    const preview = capture('dazzasUtes');
    const attempted = vi.fn();
    registerTickHook('sit-down-in-interval', 0, ctx => {
      attempted(weekHeld(), confirmSitDown(preview));
      ctx.hold!();
    });
    advanceWeek();
    expect(attempted).toHaveBeenCalledWith(false, expect.objectContaining({ ok: false, reason: 'held' }));
    clearHeldWeek();
    expect(getState().clubLoop.snags).toBe(40);
    expect(sponsorsNow().steps).toEqual({});
  });

  it('refuses confirm while a parked match owns the career', () => {
    const { bytes } = setup({ snags: 40 });
    const preview = capture('dazzasUtes');
    bytes.set(liveMatchKey(1), fixture('live-matches/week-6.json'));
    expect(parkedLeagueFixture(getState())).toBe(true);
    const saved = bytes.get(slotKey(1));
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason: 'held', message: expect.stringContaining('sit-down') });
    expect(bytes.get(slotKey(1))).toBe(saved);
    expect(getState().clubLoop.snags).toBe(40);
  });
});

describe('addSponsorSteps (for The Long Lunch, #1002)', () => {
  it('fills steps without Snags and without using the week\'s sit-down', () => {
    setup({ snags: 7, unlockAll: true, sponsors: { steps: { bigRegs: 3 } } });
    const before = getState();
    const after = addSponsorSteps(before, 'bigRegs', 2);
    expect(after.clubLoop.sponsors).toEqual({ ...before.clubLoop.sponsors, steps: { bigRegs: 5 } });
    expect({ ...after, clubLoop: null }).toEqual({ ...before, clubLoop: null });
    expect({ ...after.clubLoop, sponsors: null }).toEqual({ ...before.clubLoop, sponsors: null });
    expect(sitDownUsed(after)).toBe(false);
    expect(validateInput(JSON.parse(JSON.stringify(after)))).toBeNull();
  });

  it('signs the sponsor when it finishes the bar and a sign space is free', () => {
    setup({ unlockAll: true, sponsors: { signed: ['dazzasUtes'], steps: { crackinBacks: 2, shedsFm: 1 } } });
    const after = addSponsorSteps(getState(), 'crackinBacks', 2);
    expect(after.clubLoop.sponsors).toMatchObject({ signed: ['dazzasUtes', 'crackinBacks'], steps: { shedsFm: 1 } });
    expect(after.clubLoop.sponsors.steps).not.toHaveProperty('crackinBacks');
    expect(after.clubLoop.sponsors.lastSitDown).toBeUndefined();
    expect(validateInput(JSON.parse(JSON.stringify(after)))).toBeNull();
  });

  it('loses steps past the end of the bar', () => {
    setup({ unlockAll: true, sponsors: { steps: { crackinBacks: 3 } } });
    const after = addSponsorSteps(getState(), 'crackinBacks', 2);
    expect(after.clubLoop.sponsors).toMatchObject({ signed: ['crackinBacks'], steps: {} });
    expect(sponsorSteps(after, 'crackinBacks')).toBe(4);
  });

  it('with no sign space, stops one step short and waits', () => {
    setup({ unlockAll: true, sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza'], steps: { crackinBacks: 2 } } });
    const after = addSponsorSteps(getState(), 'crackinBacks', 2);
    expect(after.clubLoop.sponsors).toMatchObject({ signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza'], steps: { crackinBacks: 3 } });
    // Already one short: nothing more to add.
    expect(addSponsorSteps(after, 'crackinBacks', 2)).toBe(after);
    expect(validateInput(JSON.parse(JSON.stringify(after)))).toBeNull();
  });

  it('changes nothing for a signed sponsor or no steps', () => {
    setup({ unlockAll: true, sponsors: { signed: ['dazzasUtes'] } });
    const s = getState();
    expect(addSponsorSteps(s, 'dazzasUtes', 2)).toBe(s);
    expect(addSponsorSteps(s, 'bigRegs', 0)).toBe(s);
  });
});

describe('sponsorReadyForLunch (for The Long Lunch, #1002)', () => {
  const ready = (sponsors: Partial<SponsorsState>, opts: Opts = {}) => {
    setup({ unlockAll: true, ...opts, sponsors });
    return sponsorReadyForLunch(getState());
  };

  it('is nobody before a longer bar is half full', () => {
    expect(ready({})).toBeNull();
    // 1 of 4, 2 of 5 and 2 of 6 are under half.
    expect(ready({ steps: { crackinBacks: 1, dunksAndDuds: 1, boltsAndAll: 2, bigRegs: 2 } })).toBeNull();
  });

  it('is a longer bar at half with two or more steps to go', () => {
    expect(ready({ steps: { crackinBacks: 2 } })).toBe('crackinBacks');
    expect(ready({ steps: { dunksAndDuds: 2 } })).toBe('dunksAndDuds');
    expect(ready({ steps: { boltsAndAll: 3 } })).toBe('boltsAndAll');
    expect(ready({ steps: { bigRegs: 3 } })).toBe('bigRegs');
    // One step to go: the lunch has nothing to give over a sit-down.
    expect(ready({ steps: { crackinBacks: 3, bigRegs: 5 } })).toBeNull();
  });

  it('never the three short bars', () => {
    expect(ready({ steps: { dazzasUtes: 1, wanderingDimSim: 2, noLookPizza: 2, shedsFm: 2 } })).toBeNull();
  });

  it('picks the largest share of the bar filled, and the earlier in the list on a tie', () => {
    // 4 of 6 beats 2 of 4 and 3 of 5.
    expect(ready({ steps: { crackinBacks: 2, boltsAndAll: 3, bigRegs: 4 } })).toBe('bigRegs');
    // 2 of 4 each: Crackin' Backs is earlier than Dunks & Duds.
    expect(ready({ steps: { dunksAndDuds: 2, crackinBacks: 2 } })).toBe('crackinBacks');
  });

  it('skips a sponsor that has had its lunch, is locked or is signed', () => {
    expect(ready({ steps: { crackinBacks: 2, dunksAndDuds: 2 }, lunched: ['crackinBacks'] })).toBe('dunksAndDuds');
    expect(ready({ steps: { crackinBacks: 2 }, quests: { winDerby: 3, outreachDays: 3, physioCentre: 0 } })).toBeNull();
    expect(ready({ signed: ['crackinBacks'] })).toBeNull();
  });

  it('needs a free sign space, and a club loop career', () => {
    expect(ready({ signed: ['dazzasUtes', 'wanderingDimSim', 'noLookPizza'], steps: { crackinBacks: 2 } })).toBeNull();
    expect(ready({ steps: { crackinBacks: 2 } }, { boardLevel: 0 })).toBeNull();
    expect(ready({ steps: { crackinBacks: 2 } })).toBe('crackinBacks');
  });

  it('the prices are the spec\'s: one sit-down with that sponsor', () => {
    expect((['crackinBacks', 'dunksAndDuds', 'boltsAndAll', 'bigRegs'] as const).map(id => SPONSORS[id].price)).toEqual([25, 30, 40, 50]);
  });
});
