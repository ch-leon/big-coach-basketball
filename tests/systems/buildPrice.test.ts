// Bolts & All Hardware's building discount (#1022, docs/specs/club-loop-stage-3b-sponsors.md,
// Perks): one build-price read model, used by the Build screen, the facility card,
// the placement bar, the purchase, its Undo and the "can't afford" reason, so the
// price shown is the price charged and refunded.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { createNewGame, getState, setState, type GameState, type PlacedFacility } from '../../src/core/state';
import { FACILITY_CATALOG, upgradeCost, type FacilityDef, type FacilityDefId } from '../../src/data/facility';
import type { SponsorId } from '../../src/data/sponsors';
import { GROUNDS } from '../../src/config';
import { generateObjectives } from '../../src/systems/board';
import { buildDiscountPercent, buildPrice, buildPriceView } from '../../src/systems/buildPrice';
import { commitUndo, undoNow } from '../../src/systems/undo';
import { buildFacility, demolishFacility, demolishRefund, moveFee, upgradeFacility, validatePlacement, validCells } from '../../src/world/placement';
import { placementBarModel } from '../../src/ui/placementBar';
import { buildBlocker, openBuildScreen, openFacilityPopup } from '../../src/ui/screens/build';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { fmtMoney } from '../../src/utils/money';
import { competitions, progress } from '../data/leagueCareerFixtures';
import { stubDocument, type StubNode } from '../ui/stubDom';

const gym = FACILITY_CATALOG.teamGym;
const sponsorBoard = (level: 1 | 2 | 3 = 1): PlacedFacility => ({ id: 'board', defId: 'sponsorBoard', level, x: 0, y: 0 });
const body = (): StubNode => document.body as unknown as StubNode;

/** A League career with the club loop on, the given sponsors signed and a Sponsor Board placed. */
function career(signed: SponsorId[], opts: { board?: boolean; cardWeek?: boolean; money?: number } = {}): GameState {
  const s = createNewGame('Bolts FC', 1022);
  s.competitions = competitions(1, false);
  s.competitions.leagueCareer = { ...progress(), phase: 'active' };
  delete s.cardWeek;
  s.unlocks = undefined;
  s.facilities = opts.board === false ? [] : [sponsorBoard()];
  s.clubLoop = { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed, renewed: Object.fromEntries(signed.map(id => [id, s.season])) } };
  s.money = opts.money ?? 500_000;
  return s;
}

/** The first open building plot for `defId`. */
function freeSpot(s: GameState, defId: FacilityDefId): { x: number; y: number } {
  const spot = validCells(s, defId)[0];
  if (!spot) throw new Error(`no spot for ${defId}`);
  return spot;
}

beforeEach(() => { bus.clear(); commitUndo(); stubDocument(); });
afterEach(() => { closeModal(); closeScreen(); commitUndo(); bus.clear(); vi.unstubAllGlobals(); });

describe('the read model', () => {
  it('uses the signed discount when the board prices a new building', () => {
    const goal = (s: GameState) => generateObjectives({ ...s, reputation: 40, money: 36_000,
      unlocks: { facilities: ['teamGym'] } }).find(o => o.kind === 'build');
    expect(goal(career([]))).toBeUndefined();
    const discounted = career(['boltsAndAll']);
    expect(goal(discounted)?.target).toBe(2);
    // Annual entry prices a detached candidate before its first payout.
    const next = { ...discounted, season: discounted.season + 1 };
    expect(buildPrice(next, gym)).toBe(40_000);
    expect(goal(next)).toBeUndefined();
  });

  it('a level-1 Team Gym is $36,000 with the perk on and $40,000 with it off', () => {
    expect(buildPrice(career(['boltsAndAll']), gym, 1)).toBe(36_000);
    expect(buildPrice(career([]), gym, 1)).toBe(40_000);
    expect(buildPrice(career(['boltsAndAll']), gym)).toBe(36_000);
  });

  it('takes the percentage from the sponsor list, and the same off an upgrade into each level', () => {
    expect(buildDiscountPercent(career(['boltsAndAll']))).toBe(10);
    expect(buildPrice(career(['boltsAndAll']), gym, 2)).toBe(upgradeCost(gym, 2) * 0.9);
    expect(buildPrice(career(['boltsAndAll']), gym, 3)).toBe(upgradeCost(gym, 3) * 0.9);
    expect(buildPrice(career([]), gym, 3)).toBe(upgradeCost(gym, 3));
  });

  it('rounds to the nearest $100', () => {
    const odd = { ...gym, cost: 12_345 } as FacilityDef;
    expect(buildPrice(career(['boltsAndAll']), odd, 1)).toBe(11_100); // 11,110.5
    expect(buildPrice(career(['boltsAndAll']), { ...gym, cost: 12_390 } as FacilityDef, 1)).toBe(11_200); // 11,151
    expect(buildPrice(career([]), odd, 1)).toBe(12_345); // no discount, no rounding
  });

  it('lapses before the first slot pays and resumes immediately on renewal', () => {
    const s = career(['boltsAndAll']);
    setState({ season: s.season + 1 });
    expect(buildDiscountPercent(getState())).toBe(0);
    setState({ clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, renewed: { boltsAndAll: s.season + 1 } } } });
    expect(buildDiscountPercent(getState())).toBe(10);
  });

  it('the perk is off when the sponsor is not signed, has no sign space, or the board is gone', () => {
    expect(buildDiscountPercent(career(['dazzasUtes']))).toBe(0);
    expect(buildDiscountPercent(career(['boltsAndAll'], { board: false }))).toBe(0);
    // A level-1 board holds three signs: Bolts & All fourth in the order has none.
    expect(buildDiscountPercent(career(['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza', 'boltsAndAll']))).toBe(0);
    expect(buildDiscountPercent(career(['dazzasUtes', 'wanderingDimSim', 'boltsAndAll']))).toBe(10);
  });

  it('a Card Week career and a non-League career pay full price', () => {
    const cardWeek = { ...career(['boltsAndAll']), cardWeek: {} as NonNullable<GameState['cardWeek']> };
    expect(buildPrice(cardWeek, gym, 1)).toBe(40_000);
    const open = career(['boltsAndAll']);
    open.competitions = competitions(1, false);
    expect(buildPrice(open, gym, 1)).toBe(40_000);
  });

  it('a bare state with no career still prices', () => {
    expect(buildPrice({}, gym, 1)).toBe(40_000);
    expect(buildPrice({ facilities: [] }, gym, 2)).toBe(80_000);
  });

  it('shows the usual price beside the new one only while it is lower', () => {
    expect(buildPriceView(career(['boltsAndAll']), gym)).toEqual({ price: 36_000, was: 40_000 });
    expect(buildPriceView(career([]), gym)).toEqual({ price: 40_000, was: null });
  });
});

describe('the purchase and its Undo', () => {
  it('charges $36,000 with the perk on, and the Undo refunds $36,000', () => {
    const s = career(['boltsAndAll']);
    setState(s);
    const at = freeSpot(s, 'teamGym');
    expect(buildFacility('teamGym', at.x, at.y)).not.toBeNull();
    expect(getState().money).toBe(500_000 - 36_000);
    expect(getState().facilities.find((f) => f.defId === 'teamGym')!.constructionSpend).toBe(36_000);
    expect(undoNow()).toBe(true);
    expect(getState().money).toBe(500_000);
    expect(getState().facilities.some((f) => f.defId === 'teamGym')).toBe(false);
  });

  it('charges $40,000 with the perk off, and the Undo refunds $40,000', () => {
    const s = career([]);
    setState(s);
    const at = freeSpot(s, 'teamGym');
    buildFacility('teamGym', at.x, at.y);
    expect(getState().money).toBe(500_000 - 40_000);
    expect(undoNow()).toBe(true);
    expect(getState().money).toBe(500_000);
  });

  it('a building bought at the discount and undone after the perk stops refunds what was paid', () => {
    const s = career(['boltsAndAll']);
    setState(s);
    const at = freeSpot(s, 'teamGym');
    buildFacility('teamGym', at.x, at.y);
    expect(getState().money).toBe(464_000);
    // The sponsor goes (the board is demolished, say): the price is full again, the refund is not.
    setState({ facilities: getState().facilities.filter((f) => f.defId !== 'sponsorBoard') });
    expect(buildPrice(getState(), gym, 1)).toBe(40_000);
    expect(undoNow()).toBe(true);
    expect(getState().money).toBe(500_000);
  });

  it('refuses a purchase the club cannot afford at the discounted price, and takes one it can', () => {
    const s = career(['boltsAndAll'], { money: 35_999 });
    setState(s);
    const at = freeSpot(s, 'teamGym');
    expect(validatePlacement(s, 'teamGym', at.x, at.y)).toEqual({ ok: false, reason: 'insufficient-funds' });
    expect(buildFacility('teamGym', at.x, at.y)).toBeNull();
    setState({ money: 36_000 });
    expect(validatePlacement(getState(), 'teamGym', at.x, at.y).ok).toBe(true);
    expect(buildFacility('teamGym', at.x, at.y)).not.toBeNull();
    expect(getState().money).toBe(0);
  });

  it('a purchase with no sponsor is refused at $39,999 and the old price', () => {
    const s = career([], { money: 39_999 });
    setState(s);
    const at = freeSpot(s, 'teamGym');
    expect(buildFacility('teamGym', at.x, at.y)).toBeNull();
  });
});

describe('an upgrade', () => {
  const placed = (level: 1 | 2): PlacedFacility => ({ id: 'gym', defId: 'teamGym', level, x: 5, y: 5, constructionSpend: 0 });

  it('charges the discounted price into the level and records what was paid', () => {
    setState({ ...career(['boltsAndAll']), facilities: [sponsorBoard(), placed(1)] });
    expect(upgradeFacility('gym')).toBe(true);
    expect(getState().money).toBe(500_000 - 72_000);
    expect(getState().facilities.find((f) => f.id === 'gym')).toMatchObject({ level: 2, constructionSpend: 72_000 });
  });

  it('charges the usual price with the perk off', () => {
    setState({ ...career([]), facilities: [sponsorBoard(), placed(1)] });
    expect(upgradeFacility('gym')).toBe(true);
    expect(getState().money).toBe(500_000 - 80_000);
  });

  it('is refused when the discounted price is out of reach by a dollar', () => {
    setState({ ...career(['boltsAndAll'], { money: 71_999 }), facilities: [sponsorBoard(), placed(1)] });
    expect(upgradeFacility('gym')).toBe(false);
  });
});

describe('what the discount leaves alone', () => {
  it('the move fee and the demolish refund keep their own rules', () => {
    expect(moveFee(gym)).toBe(Math.round(40_000 * GROUNDS.MOVE_FEE_RATE)); // still the catalogue price
    // Demolish refunds a share of what was paid, as it always did: the discount shows only through the recorded spend.
    setState({ ...career(['boltsAndAll']), facilities: [sponsorBoard(), { id: 'gym', defId: 'teamGym', level: 1, x: 5, y: 5, constructionSpend: 36_000 }] });
    const before = getState().money;
    const refund = demolishFacility('gym')!;
    expect(refund).toBe(demolishRefund(gym, 1, 36_000));
    expect(getState().money).toBe(before + refund);
  });

  it('Card Week blueprints keep the catalogue price', () => {
    expect(FACILITY_CATALOG.teamGym.cost).toBe(40_000); // blueprints read def.cost (systems/cardWeek.ts)
  });
});

describe('the screens show the price charged', () => {
  it('the Build screen shows the usual price struck through beside $36,000 on the Team Gym tile', () => {
    setState(career(['boltsAndAll']));
    openBuildScreen(null);
    body().querySelector('[data-build-layout="list"]')!.click(); // these check the List rows' copy
    const cost = body().querySelector('[data-facility="teamGym"]')!.querySelector('.nrl-build-cost')!;
    expect(cost.getAttribute('data-build-discount')).not.toBeNull();
    expect(cost.querySelector('.nrl-build-was')!.textContent).toBe('$40,000');
    expect(cost.textContent).toBe('$40,000 $36,000');
    // Every tile that can be bought shows its own usual price and its discounted one.
    for (const id of Object.keys(FACILITY_CATALOG) as FacilityDefId[]) {
      const row = body().querySelector(`[data-facility="${id}"]`);
      if (!row) continue; // built or locked: no price to pay
      const { price, was } = buildPriceView(getState(), FACILITY_CATALOG[id]);
      expect(row.querySelector('.nrl-build-cost')!.textContent).toBe(`${fmtMoney(was!)} ${fmtMoney(price)}`);
    }
  });

  it('the Build screen shows the plain $40,000, no strike, with the perk off', () => {
    setState(career([]));
    openBuildScreen(null);
    body().querySelector('[data-build-layout="list"]')!.click(); // these check the List rows' copy
    const cost = body().querySelector('[data-facility="teamGym"]')!.querySelector('.nrl-build-cost')!;
    expect(cost.textContent).toBe('$40,000');
    expect(cost.querySelector('.nrl-build-was')).toBeNull();
    expect(cost.getAttribute('data-build-discount')).toBeNull();
  });

  it('the "can\'t afford" reason and the placement bar use the discounted price', () => {
    const s = career(['boltsAndAll'], { money: 30_000 });
    setState(s);
    expect(buildBlocker(gym, s)).toBe('Need $6,000 more');
    expect(buildBlocker(gym, { ...s, money: 36_000 })).toBeNull();
    const at = freeSpot(s, 'teamGym');
    const v = validatePlacement(s, 'teamGym', at.x, at.y);
    const bar = placementBarModel({ kind: 'build', defId: 'teamGym' }, { x: at.x, y: at.y, v, home: false }, s.money, s);
    expect(bar).toMatchObject({ action: 'Build here · $36,000', why: 'Need $6,000 more', disabled: true });
    expect(buildBlocker(gym, career([], { money: 30_000 }))).toBe('Need $10,000 more');
  });

  it('the facility card shows the discounted upgrade price and shortfall', () => {
    const f: PlacedFacility = { id: 'gym', defId: 'teamGym', level: 1, x: 5, y: 5, constructionSpend: 40_000 };
    setState({ ...career(['boltsAndAll'], { money: 70_000 }), facilities: [sponsorBoard(), f] });
    openFacilityPopup(f);
    const card = body().querySelector('[data-facility-popup]')!;
    expect(card.querySelector('.nrl-facility-upgrade')!.textContent).toBe('Upgrade to L2 · $72,000');
    expect(card.querySelector('.nrl-facility-why')!.textContent).toBe('Need $2,000 more to upgrade');
    closeModal();
    setState({ money: 72_000 });
    openFacilityPopup(f);
    const upgrade = body().querySelector('.nrl-facility-upgrade')!;
    expect(upgrade.disabled).toBe(false);
  });

  it('the facility card shows the usual upgrade price with the perk off', () => {
    const f: PlacedFacility = { id: 'gym', defId: 'teamGym', level: 1, x: 5, y: 5, constructionSpend: 40_000 };
    setState({ ...career([]), facilities: [sponsorBoard(), f] });
    openFacilityPopup(f);
    expect(body().querySelector('.nrl-facility-upgrade')!.textContent).toBe('Upgrade to L2 · $80,000');
  });
});
