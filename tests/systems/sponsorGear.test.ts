// Sponsor gear (#1014, docs/specs/club-loop-stage-4.md, Where gear comes from) on a
// saved week-6 League career: Studs & Duds Sports hands over Sports Store Specials
// and Crackin' Backs Physio hands over Industrial Strapping Tape, each once, in the
// save that signs it; the preview names the item first; the club keeps it when the
// sign loses its space; and a career that signed before this landed gets it when it
// is opened, with a News line.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, newCardWeek, setState, type GameState, type PlacedFacility, type SponsorsState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { GEAR, GEAR_SOURCE_TEXT, gearDef } from '../../src/data/gear';
import { SPONSOR_IDS, SPONSORS, type SponsorId } from '../../src/data/sponsors';
import { grantGear } from '../../src/systems/gear';
import { captureSitDownPreview, confirmSitDown } from '../../src/systems/sponsorCommit';
import {
  addSponsorSteps, handOverSignedSponsorGear, sponsorDrillPrices, sponsorGearOnSigning, sponsorPerkOn, sponsorSigned, type SitDownPreview,
} from '../../src/systems/sponsors';

const fixture = readFileSync(new URL('../fixtures/saves/league-career/v32-au-week-6.json', import.meta.url), 'utf8');
const board = (level: 1 | 2 | 3): PlacedFacility => ({ id: 'gear-board', defId: 'sponsorBoard', level, x: 0, y: 14 });
const ALL_MILESTONES = ['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown'] as const;
const SPECIALS = 'Mick put Sports Store Specials in the kit bag. A boot deal: 2.5% of the league\'s match base for every League match the wearer starts.';
const TAPE = 'Mick put Industrial Strapping Tape in the kit bag. An injured wearer heals one extra week each week.';

/** A saved week-6 League career (calendar count 5) with a level-1 Sponsor Board, every sponsor unlocked, and this sponsor data. */
function setup(sponsors: Partial<SponsorsState> = {}, snags = 200) {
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
  const result = installImportedSave(fixture, 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const loop = s.clubLoop;
  const installed: GameState = { ...s, facilities: [...s.facilities, board(1)], clubLoop: { ...loop, snags,
    supporters: { ...loop.supporters, reached: [...ALL_MILESTONES] },
    sponsors: { ...loop.sponsors, quests: { winDerby: 3, outreachDays: 3, physioCentre: 1 }, ...sponsors } } };
  const reinstalled = installImportedSave(JSON.stringify(installed), 1);
  if (!reinstalled.ok) throw Error(reinstalled.message);
  reload();
  return { bytes, store };
}

function reload(): GameState {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
  return loaded.state;
}

function capture(id: SponsorId): SitDownPreview {
  const r = captureSitDownPreview(id);
  if (!r.ok) throw Error(r.message);
  return r.preview;
}

const owned = (s: GameState = getState()) => s.clubLoop.gear.owned;
function notices(): Events['ui:notify'][] {
  const seen: Events['ui:notify'][] = [];
  bus.on('ui:notify', n => { seen.push(n); });
  return seen;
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

describe('which sponsor hands over what', () => {
  it('the sports store is Studs & Duds Sports and the physio clinic is Crackin\' Backs Physio', () => {
    expect(SPONSOR_IDS.filter(id => SPONSORS[id].gear).map(id => [id, SPONSORS[id].what, SPONSORS[id].gear])).toEqual([
      ['crackinBacks', 'Physio clinic', 'strappingTape'], ['studsAndDuds', 'Sports store', 'sportsStoreSpecials'],
    ]);
    // Each item's catalogue source is its sponsor, by Stage 3b's name.
    expect(gearDef('sportsStoreSpecials').source).toBe('sportsStoreSponsor');
    expect(gearDef('strappingTape').source).toBe('physioClinicSponsor');
    expect(GEAR_SOURCE_TEXT.sportsStoreSponsor).toBe('Sign Studs & Duds Sports');
    expect(GEAR_SOURCE_TEXT.physioClinicSponsor).toBe('Sign Crackin\' Backs Physio');
    // No other item comes from a sponsor.
    expect(GEAR.filter(g => /Sponsor$/.test(g.source)).map(g => g.id)).toEqual(['sportsStoreSpecials', 'strappingTape']);
  });
});

describe('the step that signs', () => {
  it('names the item in the preview, and only on the step that signs', () => {
    setup({ steps: { studsAndDuds: 3, crackinBacks: 2, dazzasUtes: 1 } });
    expect(capture('studsAndDuds').signs).toEqual({ pay: { percent: 3, when: 'match' }, perk: { kind: 'boots' }, gear: 'sportsStoreSpecials' });
    expect(capture('crackinBacks').signs).toBeNull();
    // A sponsor with no gear hands over none.
    expect(capture('dazzasUtes').signs).toMatchObject({ gear: null });
    expect(owned()).toEqual([]);
  });

  it('Studs & Duds Sports hands over Sports Store Specials once, in the save that signs it', () => {
    const { bytes } = setup({ steps: { studsAndDuds: 3 } }, 40);
    const seen = notices();
    const preview = capture('studsAndDuds');
    // Looking changes nothing.
    expect(owned()).toEqual([]);
    expect(confirmSitDown(preview).ok).toBe(true);
    expect(sponsorSigned(getState(), 'studsAndDuds')).toBe(true);
    expect(getState().clubLoop.snags).toBe(10);
    expect(owned()).toEqual([{ gearId: 'sportsStoreSpecials', season: getState().season, elapsedIntervals: 5, source: 'sportsStoreSponsor' }]);
    expect(getState().clubLoop.gear.worn).toEqual({});
    // The signing and the item are one write.
    const saved = JSON.parse(bytes.get(slotKey(1))!) as GameState;
    expect(saved.clubLoop.sponsors.signed).toEqual(['studsAndDuds']);
    expect(saved.clubLoop.gear.owned).toEqual(owned());
    expect(validateInput(JSON.parse(JSON.stringify(getState())), getState().version)).toBeNull();
    expect(reload().clubLoop.gear.owned).toEqual(saved.clubLoop.gear.owned);
    expect(seen.map(n => n.text)).toEqual(['Studs & Duds Sports signed. The sports store\'s sign is up. Half of it is a boot.', SPECIALS]);
    // A second confirm of the same preview is refused and hands over nothing more.
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason: 'signed' });
    expect(owned()).toHaveLength(1);
  });

  it('Crackin\' Backs Physio hands over Industrial Strapping Tape, on top of its ice baths', () => {
    setup({ steps: { crackinBacks: 3 } });
    const seen = notices();
    const preview = capture('crackinBacks');
    expect(preview.signs).toEqual({ pay: { percent: 2, when: 'match' }, perk: { kind: 'drillPrice', drill: 'iceBaths', electrolytes: 4 }, gear: 'strappingTape' });
    expect(confirmSitDown(preview).ok).toBe(true);
    expect(owned()).toEqual([{ gearId: 'strappingTape', season: getState().season, elapsedIntervals: 5, source: 'physioClinicSponsor' }]);
    expect(sponsorDrillPrices(getState())).toEqual({ iceBaths: 4 });
    expect(seen.map(n => n.text)).toEqual(['Crackin\' Backs Physio signed. The physio\'s sign is up. It\'s on a bit of a lean, which seems right.', TAPE]);
  });

  it('a sponsor with no gear signs and the kit bag stays as it was', () => {
    setup({ steps: { dazzasUtes: 1 } });
    const seen = notices();
    const bag = getState().clubLoop.gear;
    expect(confirmSitDown(capture('dazzasUtes')).ok).toBe(true);
    expect(getState().clubLoop.gear).toEqual(bag);
    expect(seen).toHaveLength(1);
  });

  it('a failed save signs nobody and hands over nothing', () => {
    const { bytes, store } = setup({ steps: { studsAndDuds: 3 } });
    const original = bytes.get(slotKey(1))!;
    const preview = capture('studsAndDuds');
    const seen = notices();
    store.setItem.mockImplementation((k, v) => {
      if (k === slotKey(1) && v !== original) throw Error('quota');
      bytes.set(k, v);
    });
    expect(confirmSitDown(preview)).toMatchObject({ ok: false, reason: 'storage' });
    expect(sponsorSigned(getState(), 'studsAndDuds')).toBe(false);
    expect(owned()).toEqual([]);
    expect(seen.map(n => n.text)).toEqual(['Save failed: storage full']);
    expect(reload().clubLoop.gear.owned).toEqual([]);
  });

  it('an item the club already owns is not handed over twice, and the preview says none', () => {
    setup({ steps: { studsAndDuds: 3 } });
    const had = grantGear(getState(), 'sportsStoreSpecials', 'sportsStoreSponsor').state;
    setState({ clubLoop: had.clubLoop });
    expect(sponsorGearOnSigning(getState(), 'studsAndDuds')).toBeNull();
    const seen = notices();
    const preview = capture('studsAndDuds');
    expect(preview.signs).toMatchObject({ gear: null });
    expect(confirmSitDown(preview).ok).toBe(true);
    expect(owned()).toEqual(had.clubLoop.gear.owned);
    expect(seen).toHaveLength(1);
  });

  it('steps that sign without a sit-down hand the item over too (The Long Lunch, #1002)', () => {
    setup({ steps: { crackinBacks: 2 } });
    const after = addSponsorSteps(getState(), 'crackinBacks', 2);
    expect(after.clubLoop.sponsors.signed).toEqual(['crackinBacks']);
    expect(owned(after).map(o => [o.gearId, o.source])).toEqual([['strappingTape', 'physioClinicSponsor']]);
    // One step short signs nobody and hands over nothing.
    expect(owned(addSponsorSteps(getState(), 'crackinBacks', 1))).toEqual([]);
    expect(validateInput(JSON.parse(JSON.stringify(after)), after.version)).toBeNull();
  });
});

describe('keeping the item', () => {
  it('the club keeps it, and whoever wears it keeps it on, when the sign loses its space', () => {
    setup({ signed: ['studsAndDuds'], renewed: { studsAndDuds: 1 } });
    const kitted = handOverSignedSponsorGear(getState()).state;
    const wearer = kitted.squad.find(p => !p.junior && !p.departed)!;
    const worn = { sportsStoreSpecials: { playerId: wearer.id, season: kitted.season, elapsedIntervals: 5 } };
    const withBoard: GameState = { ...kitted, clubLoop: { ...kitted.clubLoop, gear: { ...kitted.clubLoop.gear, worn } } };
    expect(sponsorPerkOn(withBoard, 'studsAndDuds')).toBe(true);
    const lapsed = { ...withBoard, season: withBoard.season + 1 };
    expect(sponsorPerkOn(lapsed, 'studsAndDuds')).toBe(false);
    expect(handOverSignedSponsorGear(lapsed).state.clubLoop.gear).toEqual(withBoard.clubLoop.gear);
    // The board goes: the sponsor stops paying, and the boots stay.
    const noBoard: GameState = { ...withBoard, facilities: withBoard.facilities.filter(f => f.defId !== 'sponsorBoard') };
    expect(sponsorPerkOn(noBoard, 'studsAndDuds')).toBe(false);
    expect(sponsorSigned(noBoard, 'studsAndDuds')).toBe(true);
    expect(noBoard.clubLoop.gear).toEqual(withBoard.clubLoop.gear);
    expect(handOverSignedSponsorGear(noBoard)).toEqual({ state: noBoard, notices: [] });
    expect(validateInput(JSON.parse(JSON.stringify(noBoard)), noBoard.version)).toBeNull();
  });
});

describe('a career that signed a gear sponsor before #1014', () => {
  it('finds both items in the kit bag when it is opened, each with a News line, and only once', () => {
    setup({ signed: ['dazzasUtes', 'studsAndDuds', 'crackinBacks'] });
    const before = getState();
    expect(owned(before)).toEqual([]);
    const { state, notices: lines } = handOverSignedSponsorGear(before);
    // In signing order, at the slot the career is on.
    expect(owned(state)).toEqual([
      { gearId: 'sportsStoreSpecials', season: before.season, elapsedIntervals: 5, source: 'sportsStoreSponsor' },
      { gearId: 'strappingTape', season: before.season, elapsedIntervals: 5, source: 'physioClinicSponsor' },
    ]);
    expect(lines).toEqual([{ text: SPECIALS, kind: 'success' }, { text: TAPE, kind: 'success' }]);
    // Nothing else moved.
    expect({ ...state, clubLoop: { ...state.clubLoop, gear: before.clubLoop.gear } }).toEqual(before);
    expect(validateInput(JSON.parse(JSON.stringify(state)), state.version)).toBeNull();
    // Owning the item is the receipt.
    const again = handOverSignedSponsorGear(state);
    expect(again.state).toBe(state);
    expect(again.notices).toEqual([]);
  });

  it('hands over only what is missing', () => {
    setup({ signed: ['studsAndDuds', 'crackinBacks'] });
    const had = grantGear(getState(), 'strappingTape', 'physioClinicSponsor').state;
    const { state, notices: lines } = handOverSignedSponsorGear(had);
    expect(owned(state).map(o => o.gearId)).toEqual(['strappingTape', 'sportsStoreSpecials']);
    expect(lines.map(n => n.text)).toEqual([SPECIALS]);
  });

  it('a part-courted gear sponsor, a career with none signed and a Card Week career get nothing', () => {
    setup({ signed: ['dazzasUtes'], steps: { studsAndDuds: 3 } });
    const s = getState();
    expect(handOverSignedSponsorGear(s)).toEqual({ state: s, notices: [] });
    expect(handOverSignedSponsorGear(s).state).toBe(s);
    const cardWeek: GameState = { ...s, cardWeek: newCardWeek(5),
      clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed: ['studsAndDuds'], steps: {} } } };
    expect(handOverSignedSponsorGear(cardWeek).state).toBe(cardWeek);
  });
});
