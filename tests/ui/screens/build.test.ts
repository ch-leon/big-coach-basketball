// tests/ui/screens/build.test.ts — the Build menu's and the facility popup's
// blurbs say the real numbers (N12, #247). The DOM screen is not rendered here
// (the vitest env is 'node'); facilityBlurb is plain text.
import { describe, it, expect } from 'vitest';
import { createNewGame } from '../../../src/core/state';
import { placementBarModel } from '../../../src/ui/placementBar';
import { validatePlacement } from '../../../src/world/placement';
import { buildBlocker, buildCardOffer, facilityBlurb, facilityCategory } from '../../../src/ui/screens/build';
import { FACILITY_CATALOG } from '../../../src/data/facility';
import { competitions, progress } from '../../data/leagueCareerFixtures';

const board = FACILITY_CATALOG.sponsorBoard;

describe('Build cards', () => {
  it('shows weekly output and drills in a League career, with the same sponsored price as placement', () => {
    const s = createNewGame('Test', 1101);
    s.competitions = { ...competitions(1, false), leagueCareer: { ...progress(), phase: 'active' } };
    s.facilities = [{ id: 'board', defId: 'sponsorBoard', level: 2, x: 0, y: 0 }];
    s.clubLoop = { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed: ['boltsAndAll'], renewed: { boltsAndAll: s.season } } };
    s.money = 10_000;
    const paddock = buildCardOffer(FACILITY_CATALOG.trainingPaddock, s);
    expect(paddock.blocked).toBeNull();
    expect(paddock.face).toMatchObject({
      artTag: 'One only', level: { current: 0 }, picture: { slot: 'facility:trainingPaddock', version: '1' },
      price: { kind: 'cash', amount: 7_200, was: 8_000 },
      facts: [[{ kind: 'currency', amount: 4, currency: 'electrolytes', suffix: ' a week' }]],
      hint: 'Opens Chase the Ute and Hot Potato.',
    });
    expect(placementBarModel({ kind: 'build', defId: 'trainingPaddock' }, null, s.money, s).action).toBe('Build here · $7,200');
    const owned = buildCardOffer(board, s);
    expect(owned.face).toMatchObject({
      artTag: 'One only', level: { current: 2 }, picture: { slot: 'facility:sponsorBoard', version: '2' }, promise: 'Built',
      availability: { reason: 'Built · L2 · tap it on the grounds' },
      facts: [[{ kind: 'currency', amount: 4, currency: 'snags' }]],
    });
    expect(owned.cash).toBeUndefined();
  });

  it('keeps Card Week blueprint locks and its XP rules', () => {
    const s = createNewGame('Test', 1101);
    s.cardWeek = {} as NonNullable<typeof s.cardWeek>;
    const gym = buildCardOffer(FACILITY_CATALOG.teamGym, s);
    expect(gym.face.availability).toEqual({ kind: 'locked', reason: 'Needs its blueprint card' });
    expect(gym.face.price).toBeUndefined();
    expect(gym.face.facts).toEqual([]);
    expect(gym.face.hint).toContain('+10% XP');
  });
});

describe('the Sponsor Board blurb', () => {
  it('quotes played matches by tier, not passive weekly reputation income', () => {
    expect(facilityBlurb(board, { level: 1, reputation: 30, tier: 'local' })).toContain('+$240 per played non-trial match');
    expect(facilityBlurb(board, { level: 2, reputation: 100 })).toContain('+$1,620 per played non-trial match');
    expect(facilityBlurb(board, { level: 3, reputation: 0 })).toContain('+$3,240 per played non-trial match');
    expect(facilityBlurb(board)).toContain('No income while idle. One only');
  });
});

describe('the scouting blurbs (N12)', () => {
  it('say how much a level lifts the free-agent pool, in overall points', () => {
    expect(facilityBlurb(FACILITY_CATALOG.scoutOffice)).toBe('Better free-agent pool (+3 overall per level); signing fees 10% cheaper per level');
    expect(facilityBlurb(FACILITY_CATALOG.academy)).toContain('Better free-agent pool (+2.5 overall per level)');
  });
});

describe('the Build menu (3c)', () => {
  it('TRAINING is every facility that trains a stat; CLUB the rest', () => {
    expect(facilityCategory(FACILITY_CATALOG.trainingPaddock)).toBe('training');
    expect(facilityCategory(FACILITY_CATALOG.academy)).toBe('training');
    expect(facilityCategory(FACILITY_CATALOG.canteen)).toBe('club');
    expect(facilityCategory(FACILITY_CATALOG.grandstand)).toBe('club');
  });

  it.each([
    [-45_000, 'Need $53,000 more'],
    [0, 'Need $8,000 more'],
    [5_500, 'Need $2,500 more'],
    [7_999, 'Need $1 more'],
    [8_000, null],
    [8_001, null],
  ])('quotes the same shortfall as placement at a bank of %s (#624)', (money, message) => {
    const state = { ...createNewGame('Test', 624), money, facilities: [] };
    const paddock = FACILITY_CATALOG.trainingPaddock;
    const v = validatePlacement(state, paddock.id, 0, 0);
    expect(v).toEqual(message ? { ok: false, reason: 'insufficient-funds' } : { ok: true });
    expect(placementBarModel({ kind: 'build', defId: paddock.id }, { x: 0, y: 0, v, home: false }, money))
      .toMatchObject({ why: message ?? '', disabled: message !== null });
    expect(buildBlocker(paddock, state)).toBe(message);
  });

  it('keeps every facility disabled when already built', () => {
    const paddock = FACILITY_CATALOG.trainingPaddock;
    expect(buildBlocker(board, { money: 1e7, facilities: [{ defId: 'sponsorBoard' }] })).toBe('Built: upgrade it on the grounds');
    expect(buildBlocker(paddock, { money: 1e7, facilities: [{ defId: 'trainingPaddock' }] })).toBe('Built: upgrade it on the grounds');
  });
});

describe('closed facility tiles (#481)', () => {
  it('gives the opening reason before the money reason', () => {
    const s = createNewGame('Test', 481);
    s.money = 0;
    expect(buildBlocker(FACILITY_CATALOG.teamGym, s)).toBe('Opens at round 8');
    expect(buildBlocker(FACILITY_CATALOG.trainingPaddock, s)).toMatch(/^Need \$/);
    s.unlocks = undefined;
    expect(buildBlocker(FACILITY_CATALOG.teamGym, s)).toMatch(/^Need \$/);
  });
});


describe('generic facility XP copy (#539)', () => {
  it('shows the same XP percentage and cap for every training building, scaled by level', () => {
    for (const def of Object.values(FACILITY_CATALOG).filter(d => d.training)) {
      expect(facilityBlurb(def)).toContain('+10% XP (total cap 50%)');
      expect(facilityBlurb(def, { level: 3, reputation: 30 })).toContain('+22% XP (total cap 50%)');
      expect(facilityBlurb(def)).not.toMatch(/Trains|adjacen/i);
    }
  });
});
