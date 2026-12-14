// Taking a sponsor's sign down (#1062, docs/specs/club-loop-stage-3b-sponsors.md,
// Taking a sign down) on a saved week-6 League career: the preview (who goes up in its
// place, a space freed, the gear that stays), the one verified save through the active
// slot, the perk and match cash stopping, a waiting sponsor sliding into the space, the
// gear, unlock and Long Lunch staying, the bar starting again and signing again with no
// second item, the drill holds, a failed save, a reload, and Card Week careers.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, newCardWeek, setState, type GameState, type PlacedFacility, type SponsorsState } from '../../src/core/state';
import { liveMatchKey, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, clearHeldWeek, clearSeasonHooks, clearTickHooks, registerTickHook } from '../../src/core/time';
import { type GearId } from '../../src/data/gear';
import { type SponsorId } from '../../src/data/sponsors';
import { parkedLeagueFixture } from '../../src/systems/parkedLeagueFixture';
import { captureSignDownPreview, captureSitDownPreview, confirmSignDown, confirmSitDown } from '../../src/systems/sponsorCommit';
import {
  addSponsorSteps, dropSponsor, payingSponsors, previewSignDown, sponsorDrillPrices, sponsorOptions, sponsorOutreachSupporters, sponsorPerkOn,
  sponsorReadyForLunch, sponsorSignDownText, sponsorSigned, sponsorSteps, sponsorUnlocked, sponsorWeekly, type SignDownPreview,
} from '../../src/systems/sponsors';

const fixture = (path: string) => readFileSync(new URL(`../fixtures/saves/league-career/${path}`, import.meta.url), 'utf8');
const board = (level: 1 | 2 | 3): PlacedFacility => ({ id: 'sign-down-board', defId: 'sponsorBoard', level, x: 0, y: 14 });
const ALL_MILESTONES = ['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown'] as const;

interface Opts { snags?: number; boardLevel?: 0 | 1 | 2 | 3; sponsors?: Partial<SponsorsState>; gear?: GearId[] }

/** A saved week-6 League career (calendar count 5), every sponsor unlocked, with a Sponsor Board, Snags, gear and sponsor data written into the save. */
function setup({ snags = 200, boardLevel = 1, sponsors = {}, gear = [] }: Opts = {}) {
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
  const result = installImportedSave(fixture('v32-au-week-6.json'), 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const loop = s.clubLoop;
  const source = (id: GearId) => id === 'sportsStoreSpecials' ? 'sportsStoreSponsor' as const : 'physioClinicSponsor' as const;
  const installed: GameState = {
    ...s,
    facilities: boardLevel ? [...s.facilities, board(boardLevel)] : s.facilities,
    clubLoop: { ...loop, snags,
      supporters: { ...loop.supporters, reached: [...ALL_MILESTONES] },
      gear: { ...loop.gear, owned: gear.map(gearId => ({ gearId, season: s.season, elapsedIntervals: 4, source: source(gearId) })) },
      sponsors: { ...loop.sponsors, renewed: Object.fromEntries((sponsors.signed ?? []).map(id => [id, s.season])),
        quests: { winDerby: 3, outreachDays: 3, physioCentre: 1 }, ...sponsors } },
  };
  const reinstalled = installImportedSave(JSON.stringify(installed), 1);
  if (!reinstalled.ok) throw Error(reinstalled.message);
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
  const notices: Events['ui:notify'][] = [];
  bus.on('ui:notify', n => { notices.push(n); });
  return { bytes, store, notices };
}

function capture(id: SponsorId): SignDownPreview {
  const r = captureSignDownPreview(id);
  if (!r.ok) throw Error(r.message);
  return r.preview;
}

function takeDown(id: SponsorId): GameState {
  const r = confirmSignDown(capture(id));
  if (!r.ok) throw Error(r.message);
  return r.state;
}

const sponsorsNow = () => getState().clubLoop.sponsors;
const reloaded = (): GameState => {
  const r = loadSlot(1);
  if (r.status !== 'ok') throw Error('expected the saved career');
  return r.state;
};

afterEach(() => {
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the preview', () => {
  it('Sheds FM on a full level-1 board: its space comes free, its perk stops, nothing else is promised', () => {
    setup({ sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'shedsFm'] } });
    expect(capture('shedsFm')).toEqual({ sponsorId: 'shedsFm', signed: ['dazzasUtes', 'wanderingDimSim', 'shedsFm'], spaces: 3,
      hadSpace: true, slidesIn: null, freesSpace: true, gearKept: null });
    expect(sponsorSignDownText({ sponsorId: 'shedsFm', slidesIn: null, freesSpace: true }))
      .toBe('The Sheds FM sign is down. No hard feelings. Mostly. A space is free on the board.');
  });

  it('names the signed sponsor waiting past the last space, who goes up in its place', () => {
    setup({ sponsors: { signed: ['dazzasUtes', 'shedsFm', 'wanderingDimSim', 'bigRegs', 'dummyHalfPizza'] } });
    expect(capture('shedsFm')).toMatchObject({ hadSpace: true, slidesIn: 'bigRegs', freesSpace: false });
    expect(sponsorSignDownText({ sponsorId: 'shedsFm', slidesIn: 'bigRegs', freesSpace: false }))
      .toBe('The Sheds FM sign is down. No hard feelings. Mostly. Big Reg\'s Worm Farm goes up in its place.');
  });

  it('a sponsor past the last space, or with the board gone, frees nothing and moves nobody', () => {
    setup({ sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza', 'shedsFm', 'bigRegs'] } });
    expect(capture('shedsFm')).toMatchObject({ hadSpace: false, slidesIn: null, freesSpace: false });
    setState({ facilities: getState().facilities.filter(f => f.defId !== 'sponsorBoard') });
    expect(capture('dazzasUtes')).toMatchObject({ spaces: 0, hadSpace: false, slidesIn: null, freesSpace: false });
    expect(sponsorSignDownText({ sponsorId: 'dazzasUtes', slidesIn: null, freesSpace: false })).toBe('The Dazza\'s Discount Utes sign is down. No hard feelings. Mostly.');
  });

  it('names gear the club owns from it, which stays', () => {
    setup({ sponsors: { signed: ['studsAndDuds', 'crackinBacks'] }, gear: ['sportsStoreSpecials'] });
    expect(capture('studsAndDuds').gearKept).toBe('sportsStoreSpecials');
    // A physio signed before its tape existed has none to keep.
    expect(capture('crackinBacks').gearKept).toBeNull();
  });

  it('refuses a sponsor not signed, an unknown one and a Card Week career', () => {
    setup({ sponsors: { signed: ['dazzasUtes'], steps: { shedsFm: 2 } } });
    expect(captureSignDownPreview('shedsFm')).toEqual({ ok: false, reason: 'not-signed', message: 'Sheds FM isn\'t signed, so there\'s no sign to take down.' });
    expect(previewSignDown(getState(), 'nobody' as SponsorId)).toMatchObject({ ok: false, reason: 'unknown' });
    setState({ cardWeek: newCardWeek(5) });
    expect(captureSignDownPreview('dazzasUtes')).toMatchObject({ ok: false, reason: 'off' });
    expect(dropSponsor(getState(), 'dazzasUtes')).toBe(getState());
  });
});

describe('taking it down', () => {
  it('Sheds FM comes down from a full level-1 board for nothing: the space is free, its perk stops, a sit-down can follow, and a reload keeps it', () => {
    const { notices } = setup({ snags: 60, sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'shedsFm'] } });
    const before = getState();
    expect(sponsorOutreachSupporters(before)).toBe(30);
    expect(sponsorOptions(before).find(o => o.sponsor.id === 'bigRegs')!.block).toMatchObject({ reason: 'no-space' });
    const after = takeDown('shedsFm');
    expect(after.clubLoop.sponsors).toEqual({ ...before.clubLoop.sponsors, renewed: { dazzasUtes: before.season, wanderingDimSim: before.season }, signed: ['dazzasUtes', 'wanderingDimSim'] });
    // Free: no Snags, no cash, nothing else in the career.
    expect({ ...after, clubLoop: null }).toEqual({ ...before, clubLoop: null });
    expect({ ...after.clubLoop, sponsors: null }).toEqual({ ...before.clubLoop, sponsors: null });
    expect(sponsorOutreachSupporters(after)).toBe(0);
    expect(sponsorPerkOn(after, 'shedsFm')).toBe(false);
    expect(notices).toEqual([{ text: 'The Sheds FM sign is down. No hard feelings. Mostly. A space is free on the board.', kind: 'info' }]);
    // The space is free: Big Reg will take a sit-down this same week.
    expect(sponsorOptions(after).find(o => o.sponsor.id === 'bigRegs')!.block).toBeNull();
    const sitDown = captureSitDownPreview('bigRegs');
    if (!sitDown.ok) throw Error(sitDown.message);
    expect(confirmSitDown(sitDown.preview).ok).toBe(true);
    expect(sponsorsNow().steps).toEqual({ bigRegs: 1 });
    // Saved, valid, and on the same save version.
    const saved = reloaded();
    expect(saved.version).toBe(before.version);
    expect(saved.clubLoop.sponsors).toEqual(getState().clubLoop.sponsors);
    expect(validateInput(JSON.parse(JSON.stringify(saved)), saved.version)).toBeNull();
  });

  it('no cooldown: a second sign can come down the same week, after this week\'s sit-down has run', () => {
    setup({ sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'shedsFm'] } });
    setState({ clubLoop: { ...getState().clubLoop, sponsors: { ...sponsorsNow(), lastSitDown: { season: getState().season, elapsedIntervals: 5 } } } });
    takeDown('shedsFm');
    takeDown('dazzasUtes');
    expect(sponsorsNow().signed).toEqual(['wanderingDimSim']);
    expect(sponsorsNow().lastSitDown).toEqual({ season: getState().season, elapsedIntervals: 5 });
  });

  it('match cash and perks stop at once, and the first sponsor waiting past the last space goes up and starts paying', () => {
    const { notices } = setup({ sponsors: { signed: ['dazzasUtes', 'shedsFm', 'wanderingDimSim', 'bigRegs', 'dummyHalfPizza'] } });
    const before = getState();
    expect(payingSponsors(before)).toEqual(['dazzasUtes', 'wanderingDimSim']);
    expect(sponsorWeekly(before)).toEqual({ electrolytes: 0, smarts: 0, snags: 2 });
    const after = takeDown('dazzasUtes');
    expect(sponsorDrillPrices(after)).toEqual({});
    expect(payingSponsors(after)).toEqual(['wanderingDimSim', 'bigRegs']);
    expect(sponsorWeekly(after)).toEqual({ electrolytes: 0, smarts: 3, snags: 2 });
    expect(sponsorPerkOn(after, 'dummyHalfPizza')).toBe(false);
    expect(notices.map(n => n.text)).toEqual(['The Dazza\'s Discount Utes sign is down. No hard feelings. Mostly. Big Reg\'s Worm Farm goes up in its place.']);
  });

  it('a sponsor without a space comes down with the board gone, and nothing else moves', () => {
    setup({ boardLevel: 0, sponsors: { signed: ['dazzasUtes', 'shedsFm'] } });
    takeDown('dazzasUtes');
    expect(sponsorsNow().signed).toEqual(['shedsFm']);
    expect(sponsorOptions(getState()).find(o => o.sponsor.id === 'dazzasUtes')!.block).toEqual({ reason: 'no-board' });
  });

  it('gear stays, the unlock stays, the bar starts at 0, and signing again hands over no second item', () => {
    setup({ snags: 200, boardLevel: 3, sponsors: { signed: ['studsAndDuds'] }, gear: ['sportsStoreSpecials'] });
    takeDown('studsAndDuds');
    const s = getState();
    expect(s.clubLoop.gear.owned.map(o => o.gearId)).toEqual(['sportsStoreSpecials']);
    expect(sponsorUnlocked(s, 'studsAndDuds')).toBe(true);
    expect(sponsorSteps(s, 'studsAndDuds')).toBe(0);
    expect(sponsorOptions(s).find(o => o.sponsor.id === 'studsAndDuds')).toMatchObject({ signed: false, unlocked: true, steps: 0, block: null });
    // Courted again from an empty bar; the last step signs and hands over nothing.
    setState({ clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, steps: { studsAndDuds: 3 } } } });
    const signing = captureSitDownPreview('studsAndDuds');
    if (!signing.ok) throw Error(signing.message);
    expect(signing.preview.signs).toMatchObject({ gear: null });
    const notices: string[] = [];
    bus.on('ui:notify', n => { notices.push(n.text); });
    expect(confirmSitDown(signing.preview).ok).toBe(true);
    expect(sponsorsNow().signed).toEqual(['studsAndDuds']);
    expect(getState().clubLoop.gear.owned.map(o => o.gearId)).toEqual(['sportsStoreSpecials']);
    expect(notices).toEqual(['Studs & Duds Sports signed. The sports store\'s sign is up. Half of it is a boot.']);
  });

  it('signs again at the end of the signing order', () => {
    setup({ boardLevel: 3, sponsors: { signed: ['dazzasUtes', 'shedsFm', 'wanderingDimSim'] } });
    takeDown('dazzasUtes');
    const back = addSponsorSteps(getState(), 'dazzasUtes', 2);
    expect(back.clubLoop.sponsors.signed).toEqual(['shedsFm', 'wanderingDimSim', 'dazzasUtes']);
  });

  it('a Long Lunch already had stays had: that sponsor never asks again', () => {
    setup({ boardLevel: 3, sponsors: { signed: ['bigRegs'], lunched: ['bigRegs'] } });
    takeDown('bigRegs');
    expect(sponsorsNow().lunched).toEqual(['bigRegs']);
    setState({ clubLoop: { ...getState().clubLoop, sponsors: { ...sponsorsNow(), steps: { bigRegs: 3 } } } });
    expect(sponsorReadyForLunch(getState())).toBeNull();
  });
});

describe('confirming', () => {
  it('a second confirm of the same preview is refused as not signed', () => {
    const { bytes } = setup({ sponsors: { signed: ['shedsFm'] } });
    const preview = capture('shedsFm');
    expect(confirmSignDown(preview).ok).toBe(true);
    const saved = bytes.get(slotKey(1));
    const live = getState();
    expect(confirmSignDown(preview)).toMatchObject({ ok: false, reason: 'not-signed' });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
  });

  it.each([
    ['the board changed', () => setState({ facilities: getState().facilities.map(f => f.defId === 'sponsorBoard' ? { ...f, level: 2 as const } : f) })],
    ['another sponsor signed', () => setState({ clubLoop: { ...getState().clubLoop, sponsors: { ...sponsorsNow(), signed: [...sponsorsNow().signed, 'bigRegs'] } } })],
  ] as const)('returns the new preview when %s, and applies nothing', (_name, change) => {
    const { bytes } = setup({ sponsors: { signed: ['dazzasUtes', 'shedsFm'] } });
    const preview = capture('shedsFm');
    change();
    const saved = bytes.get(slotKey(1));
    const live = getState();
    const result = confirmSignDown(preview);
    expect(result).toMatchObject({ ok: false, reason: 'changed' });
    expect(getState()).toBe(live);
    expect(bytes.get(slotKey(1))).toBe(saved);
    if (result.ok || result.reason !== 'changed') throw Error('expected the new preview');
    expect(confirmSignDown(result.preview).ok).toBe(true);
    expect(sponsorSigned(getState(), 'shedsFm')).toBe(false);
  });

  it('refuses a preview it did not capture', () => {
    setup({ sponsors: { signed: ['shedsFm'] } });
    const copy = JSON.parse(JSON.stringify(capture('shedsFm'))) as SignDownPreview;
    expect(confirmSignDown(copy)).toMatchObject({ ok: false, reason: 'changed' });
    expect(sponsorsNow().signed).toEqual(['shedsFm']);
  });

  it.each(['quota', 'readback', 'source change'] as const)('a failed save (%s) changes nothing and posts nothing', fault => {
    const { bytes, store, notices } = setup({ sponsors: { signed: ['shedsFm'] } });
    const original = bytes.get(slotKey(1))!;
    const preview = capture('shedsFm');
    const live = getState();
    store.setItem.mockImplementation((k, v) => {
      if (k === slotKey(1) && v !== original) {
        if (fault === 'quota') throw Error('quota');
        if (fault === 'source change') setState({ clubName: 'Changed while saving' });
        bytes.set(k, fault === 'readback' ? 'damaged bytes' : v);
      } else bytes.set(k, v);
    });
    expect(confirmSignDown(preview)).toMatchObject({ ok: false, reason: 'storage' });
    expect(bytes.get(slotKey(1))).toBe(original);
    expect(getState().clubLoop).toEqual(live.clubLoop);
    expect(reloaded().clubLoop.sponsors.signed).toEqual(['shedsFm']);
    expect(notices.filter(n => n.text.includes('sign is down'))).toEqual([]);
  });

  it('refuses while a slot is settling', () => {
    setup({ sponsors: { signed: ['shedsFm'] } });
    const preview = capture('shedsFm');
    const attempted = vi.fn();
    registerTickHook('sign-down-in-interval', 0, ctx => {
      attempted(confirmSignDown(preview));
      ctx.hold!();
    });
    advanceWeek();
    expect(attempted).toHaveBeenCalledWith(expect.objectContaining({ ok: false, reason: 'held' }));
    clearHeldWeek();
    expect(sponsorsNow().signed).toEqual(['shedsFm']);
  });

  it('refuses while a parked match owns the career', () => {
    const { bytes } = setup({ sponsors: { signed: ['shedsFm'] } });
    const preview = capture('shedsFm');
    bytes.set(liveMatchKey(1), fixture('live-matches/v32-au-week-6.json'));
    expect(parkedLeagueFixture(getState())).toBe(true);
    expect(confirmSignDown(preview)).toMatchObject({ ok: false, reason: 'held', message: 'Finish the current match and week before taking a sign down.' });
    expect(sponsorsNow().signed).toEqual(['shedsFm']);
  });
});
