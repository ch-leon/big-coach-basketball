// tests/ui/screens/sponsors.test.ts — Office ▸ Sponsors (#1023) on the stand-in DOM, on a
// saved week-6 Local League career: the sign spaces and what the next board level adds,
// the Snags and this week's sit-down, the eight cards with dollars, perk and state;
// the greyed list with no board; each reason in plain words; two sit-downs that sign
// Dazza's, with Cancel, the News line and a reload; what the sponsors have paid and Big
// Reg's Electrolytes; Card Week careers with no screen; the Build copy and the Guide; and
// taking a sign down (#1062) with Cancel, the space it frees or who goes up, and a reload.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState, type PlacedFacility, type SponsorsState } from '../../../src/core/state';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../../src/core/time';
import { advanceWeekAsTapped, registerAllSystems } from '../../../src/qa/soak';
import { FACILITY_CATALOG } from '../../../src/data/facility';
import { SPONSOR_GAGS } from '../../../src/data/sponsorCopy';
import { SPONSOR_IDS, SPONSORS } from '../../../src/data/sponsors';
import { settleMissionOffers } from '../../../src/systems/missionOffers';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { CLUB_PAGES, guidePageForCareer } from '../../../src/ui/guide/pages';
import { facilityBlurb, openFacilityPopup, signSpacesCopy } from '../../../src/ui/screens/build';
import { milestoneBrings } from '../../../src/ui/screens/supporters';
import { SUPPORTER_MILESTONES } from '../../../src/data/supporters';
import {
  BOARD_FULL_TEXT, NO_BOARD_TEXT, clubMatchBase, openSponsorsScreen, signSpaceLines, sponsorPayText, sponsorPerkText, sponsorsStatus,
} from '../../../src/ui/screens/sponsors';
import { setActiveGroundsScene } from '../../../src/world/placement';
import { StubNode, stubDocument } from '../stubDom';

const fixture = readFileSync(new URL('../../fixtures/saves/league-career/v32-au-week-6.json', import.meta.url), 'utf8');
const bytes = new Map<string, string>();
const body = (): StubNode => document.body as unknown as StubNode;
const q = (sel: string): StubNode | null => body().querySelector(sel);
const text = (sel: string): string => q(sel)?.textContent ?? '';
const row = (id: string): StubNode => q(`[data-sponsor="${id}"]`)!;
const why = (id: string): string | undefined => row(id).querySelector('[data-sponsor-why]')?.textContent;
const sitButton = (): HTMLButtonElement => q('[data-sponsors-sit]') as unknown as HTMLButtonElement;
const ALL_MILESTONES = ['regulars', 'standingRoom', 'gotASong', 'awayBus', 'wholeTown'] as const;
const repFor = (count: number): number => (count - 300) / 30;

interface Opts { snags?: number; boardLevel?: 0 | 1 | 2 | 3; sponsors?: Partial<SponsorsState>; unlockAll?: boolean; extra?: Partial<GameState>; physio?: boolean }

/** A saved week-6 League career (1,200 supporters, calendar count 5) with a Sponsor Board, Snags and sponsor data. */
function install({ snags = 15, boardLevel = 1, sponsors = {}, unlockAll = false, extra = {}, physio = false }: Opts = {}): void {
  const result = installImportedSave(fixture, 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const loop = s.clubLoop;
  const facilities: PlacedFacility[] = [
    ...(boardLevel ? [{ id: 'spon-board', defId: 'sponsorBoard' as const, level: boardLevel, x: 0, y: 14 }] : []),
    ...(physio ? [{ id: 'spon-physio', defId: 'physioCentre' as const, level: 1 as const, x: 4, y: 14 }] : []),
  ];
  const saved: GameState = { ...s, facilities, clubLoop: { ...loop, snags,
    supporters: unlockAll ? { ...loop.supporters, reached: [...ALL_MILESTONES] } : loop.supporters,
    sponsors: { ...loop.sponsors, renewed: Object.fromEntries((sponsors.signed ?? []).map(id => [id, s.season])),
        ...(unlockAll ? { quests: { winDerby: 3, outreachDays: 3, physioCentre: 1 } } : {}), ...sponsors } }, ...extra };
  const again = installImportedSave(JSON.stringify(saved), 1);
  if (!again.ok) throw Error(again.message);
  reload();
}

function reload(): void {
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
}

let toasts: Events['ui:notify'][] = [];

beforeEach(() => {
  stubDocument();
  Object.assign(document, { createElementNS: (_ns: string, tag: string) => new StubNode(tag) });
  vi.stubGlobal('HTMLElement', StubNode);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  bytes.clear();
  const store = { getItem: (k: string) => bytes.get(k) ?? null, setItem: (k: string, v: string) => { bytes.set(k, v); }, removeItem: (k: string) => { bytes.delete(k); } };
  vi.stubGlobal('localStorage', store);
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  toasts = [];
  bus.on('ui:notify', n => { toasts.push(n); });
});

afterEach(() => {
  closeModal();
  closeScreen();
  setActiveGroundsScene(null);
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
});

describe('the screen', () => {
  it('explains lunch on eligible sponsor rows and opens the invitation from the sponsor that asks', () => {
    install({ snags: 50, unlockAll: true, physio: true, sponsors: { steps: { crackinBacks: 2 } } });
    openSponsorsScreen();
    expect(row('crackinBacks').querySelector('[data-sponsor-lunch]')?.textContent).toContain('half-full bar, at least 2 steps to go and a free sign space');
    expect(row('dazzasUtes').querySelector('[data-sponsor-lunch]')).toBeNull();
    expect(q('[data-sponsor-lunch-offer]')).toBeNull();

    const offered = settleMissionOffers(getState(), { final: false, longInjury: false }).state;
    loadState(offered);
    expect(row('crackinBacks').querySelector('[data-sponsor-lunch]')?.textContent).toBe('The Long Lunch invitation · take it by Week 8 · up to 2 steps');
    expect(row('studsAndDuds').querySelector('[data-sponsor-lunch]')?.textContent).not.toContain('invitation');
    expect(body().querySelectorAll('[data-sponsor-lunch-offer]').map(n => n.attrs['data-sponsor-lunch-offer'])).toEqual(['crackinBacks']);
    q('[data-sponsor-lunch-offer="crackinBacks"]')!.click();
    const card = q('[data-mission-offer="longLunch"]')!;
    expect(card.attrs['aria-pressed']).toBe('true');
    expect(q('[data-mission-offer-line]')!.words()).toContain('Crackin\' Backs Physio has booked a table');
    expect(card.querySelector('[data-term-by]')!.words()).toContain('Week 8');
    expect(q('[data-back]')!.words()).toContain('Sponsors');
    q('[data-back]')!.click();
    expect(row('crackinBacks').attrs['aria-pressed']).toBe('true');

    loadState(settleMissionOffers(offered, { final: true, longInjury: false }).state);
    expect(q('[data-sponsor-lunch-offer]')).toBeNull();
    expect(row('crackinBacks').querySelector('[data-sponsor-lunch]')?.textContent).not.toContain('invitation');
  });

  it('shows the sign spaces, what the next level adds, the Snags and this week\'s sit-down', () => {
    install();
    expect(clubMatchBase(getState())).toBe(8000);
    expect(sponsorsStatus(getState())).toBe('0 of 3 signs up · 15 Snags');
    expect(openSponsorsScreen()).not.toBeNull();
    expect(text('[data-sponsors-spaces]')).toBe('Sign spaces: 0 of 3 used, 3 free.');
    expect(text('[data-sponsors-board]')).toBe('A level 2 board holds 5: 2 more.');
    expect(q('[data-sponsors-snags]')!.querySelector('.nrl-num')!.textContent).toBe('15');
    expect(text('[data-sponsors-week]')).toBe('One sit-down a week, across all sponsors. This week\'s is still to run.');
    expect(text('[data-sponsors-paid]')).toBe('Nobody\'s signed yet, so nobody\'s paid.');
    expect(q('[data-sponsors-weekly]')).toBeNull();
    expect(q('[data-sponsors-noboard]')).toBeNull();
    expect(text('[data-sponsors-info]')).toContain('You turn up with a tray of snags');
  });

  it('lists the eight sponsors with dollars at the club\'s league, the perk and the state', () => {
    install({ sponsors: { quests: { winDerby: 0, outreachDays: 1, physioCentre: 0 } } });
    openSponsorsScreen();
    expect(body().querySelectorAll('[data-sponsor]').map(n => n.attrs['data-sponsor'])).toEqual([...SPONSOR_IDS]);
    const pays = (id: string): string => row(id).querySelector('[data-sponsor-pays]')!.textContent;
    expect(SPONSOR_IDS.map(pays)).toEqual(['$160 a match', '$320 a home game', '$400 a win', 'No cash', '$160 a match', '$240 a match', '$240 a match', '$480 a match']);
    const perk = (id: string): string => row(id).querySelector('[data-sponsor-perk]')!.textContent;
    expect(perk('dazzasUtes')).toBe('Chase the Ute costs 6 Protein, not 8.');
    expect(perk('crackinBacks')).toBe('Ice baths cost 4 Protein, not 8.');
    expect(perk('wanderingDimSim')).toBe('+2 Snags a week.');
    expect(perk('bigRegs')).toBe('+3 Electrolytes a week.');
    // #1014: the two gear sponsors show the item and what it does before anyone signs. The store's perk is its boots.
    const gear = (id: string): string | undefined => row(id).querySelector('[data-sponsor-gear]')?.textContent;
    expect(row('studsAndDuds').querySelector('[data-sponsor-perk]')).toBeNull();
    expect(gear('studsAndDuds')).toBe('Sports Store Specials for the kit bag. A boot deal: 2.5% of the league\'s match base for every League match the wearer starts.');
    expect(gear('crackinBacks')).toBe('Industrial Strapping Tape for the kit bag. An injured wearer heals one extra week each week.');
    expect(SPONSOR_IDS.filter(id => gear(id) !== undefined)).toEqual(['crackinBacks', 'studsAndDuds']);
    expect(row('studsAndDuds').querySelector('[data-gear-icon="sportsStoreSpecials"]')?.attrs['aria-hidden']).toBe('true');
    expect(row('crackinBacks').querySelector('[data-gear-icon="strappingTape"]')?.attrs['aria-hidden']).toBe('true');
    expect(row('studsAndDuds').textContent).not.toContain('on their way');
    // Dazza's is open: its bar and the next sit-down's price.
    expect(row('dazzasUtes').attrs['data-sponsor-state']).toBe('open');
    expect(row('dazzasUtes').querySelector('[data-sponsor-bar]')!.attrs['data-sponsor-bar']).toBe('0/2');
    expect(row('dazzasUtes').textContent).toContain('0 of 2 sit-downs');
    expect(row('dazzasUtes').querySelector('[data-currency="snags"]')!.textContent).toContain('15');
    expect(why('dazzasUtes')).toBeUndefined();
    // The rest say how to unlock, with what is still to go.
    expect(why('wanderingDimSim')).toBe('Opens at 1,350 supporters: 150 to go');
    expect(why('bigRegs')).toBe('Opens at 3,000 supporters: 1,800 to go');
    expect(why('shedsFm')).toBe('Get on the radio\'s good side: 1 of 3 outreach days');
    expect(why('crackinBacks')).toBe('Show them a treatment table: place a Physio Centre (0 of 1)');
    expect(why('dummyHalfPizza')).toBe('Win three league or finals matches (0 of 3)');
    expect(row('shedsFm').querySelector('[data-sponsor-bar]')).toBeNull();
  });

  it('uses shared Club cards and puts the selected sponsor’s gag and full price in the bottom bar', () => {
    install();
    const screen = openSponsorsScreen() as unknown as StubNode;
    const cards = screen.querySelectorAll('[data-sponsor]');
    for (const id of SPONSOR_IDS) {
      const card = row(id);
      expect(card.tagName).toBe('BUTTON');
      expect(card.classList.contains('nrl-cardpart-face')).toBe(true);
      expect(card.attrs['data-family']).toBe('Club');
      expect(card.attrs['data-tier']).toBeUndefined();
      expect(card.querySelector('.nrl-cardpart-tag')?.textContent).toBe(SPONSORS[id].what);
      expect(card.textContent).not.toContain(SPONSOR_GAGS[id]);
    }
    expect(cards).toHaveLength(8);
    const action = screen.querySelector('.nrl-spon-action')!;
    expect(screen.children[screen.children.length - 1]).toBe(action);
    const dazza = row('dazzasUtes');
    expect(dazza.attrs['aria-label']).toContain('15 Snags');
    expect(dazza.querySelector('[data-price-form]')?.attrs['data-price-form']).toBe('short');
    dazza.click();
    expect(row('dazzasUtes').attrs['aria-pressed']).toBe('true');
    expect(action.querySelector('[data-sponsors-gag]')?.textContent).toBe(SPONSOR_GAGS.dazzasUtes);
    expect(action.querySelector('[data-price-form="long"]')?.textContent).toContain('15 Snags');
    expect(sitButton().disabled).toBe(false);

    const sheds = row('shedsFm');
    expect(sheds.attrs['aria-disabled']).toBe('true');
    expect(sheds.querySelector('[data-price-form]')).toBeNull();
    sheds.click();
    expect(row('shedsFm').attrs['aria-pressed']).toBe('true');
    expect(action.querySelector('[data-sponsors-gag]')?.textContent).toBe(SPONSOR_GAGS.shedsFm);
    expect(action.querySelector('[data-sponsors-status]')?.textContent).toBe(why('shedsFm'));
    expect(action.querySelector('[data-price-form]')).toBeNull();
    expect(sitButton().disabled).toBe(true);
  });

  it('with no Sponsor Board the list is greyed under a line saying to build one, and still says how to unlock each', () => {
    install({ boardLevel: 0 });
    expect(sponsorsStatus(getState())).toBe('No Sponsor Board · 15 Snags');
    openSponsorsScreen();
    expect(text('[data-sponsors-noboard]')).toBe(NO_BOARD_TEXT);
    expect(text('[data-sponsors-spaces]')).toBe('No Sponsor Board, so no sign spaces. A level 1 board holds 3 signs.');
    expect(text('[data-sponsors-week]')).toBe('No sit-downs until there\'s a Sponsor Board.');
    for (const id of SPONSOR_IDS) {
      expect(row(id).attrs['data-state']).toBe('refused');
      expect(row(id).attrs['data-sponsor-state']).toBe('no-board');
    }
    expect(why('dazzasUtes')).toBe('Needs a Sponsor Board');
    expect(why('wanderingDimSim')).toBe('Opens at 1,350 supporters: 150 to go');
    expect(why('shedsFm')).toBe('Get on the radio\'s good side: 0 of 3 outreach days');
    row('dazzasUtes').click();
    expect(sitButton().disabled).toBe(true);
    expect(text('[data-sponsors-status]')).toBe(NO_BOARD_TEXT);
  });

  it('a Card Week career has no Sponsors screen', () => {
    install();
    setState({ cardWeek: newCardWeek(5) });
    expect(openSponsorsScreen()).toBeNull();
    expect(q('[data-sponsors-screen]')).toBeNull();
    openFacilityPopup(getState().facilities[0]!);
    expect(q('[data-open-sponsors]')).toBeNull();
  });

  it('opens Sponsors from the placed board and makes signing and sign removal reachable', () => {
    install({ unlockAll: true, sponsors: { signed: ['shedsFm'] } });
    bus.on('ui:openScreen', ({ id }) => {
      if (id === 'sponsors') openSponsorsScreen();
    });
    openFacilityPopup(getState().facilities[0]!);
    q('[data-open-sponsors]')!.click();
    expect(q('[data-facility-popup]')).toBeNull();
    expect(q('[data-sponsors-build]')!.hidden).toBe(true);
    row('dazzasUtes').click();
    expect(sitButton().disabled).toBe(false);
    expect(row('shedsFm').textContent).toContain('Manage sign');
    row('shedsFm').click();
    expect(q('[data-sponsor-drop]')!.hidden).toBe(false);
    q('[data-sponsor-drop]')!.click();
    expect(q('[data-sponsor-drop-dialog]')!.attrs['aria-label']).toBe('Take the Sheds FM sign down?');
  });

  it('opens the Club build category from Sponsors with the normal price and placement flow', () => {
    install({ boardLevel: 0 });
    const enterPlacementMode = vi.fn();
    setActiveGroundsScene({ enterPlacementMode, enterMoveMode: vi.fn(), confirmPlacement: vi.fn(), cancelPlacement: vi.fn() });
    openSponsorsScreen();
    const build = q('[data-sponsors-build]')!;
    expect(build.hidden).toBe(false);
    build.click();
    expect(q('[data-sponsors-screen]')).toBeNull();
    expect(q('[data-screen-key="build"]')).not.toBeNull();
    expect(q('[data-facility="trainingPaddock"]')).toBeNull();
    // Build opens in Cards: pick the board's card, then Place it.
    q('[data-facility="sponsorBoard"]')!.click();
    expect(enterPlacementMode).not.toHaveBeenCalled();
    expect(text('.nrl-build-bar-detail')).toContain('$10,000');
    q('[data-place-facility="sponsorBoard"]')!.click();
    expect(enterPlacementMode).toHaveBeenCalledWith('sponsorBoard');
  });
});

describe('why a sponsor can\'t be approached, in plain words', () => {
  it('too few Snags says how many more', () => {
    install({ snags: 9 });
    openSponsorsScreen();
    expect(why('dazzasUtes')).toBe('Need 6 more Snags');
    row('dazzasUtes').click();
    expect(sitButton().disabled).toBe(true);
    expect(text('[data-sponsors-status]')).toBe('Need 6 more Snags');
  });

  it('a count past a milestone no slot has marked yet says it opens when the week settles', () => {
    install({ extra: { reputation: repFor(1380) } });
    openSponsorsScreen();
    expect(why('wanderingDimSim')).toBe('1,350 supporters reached. Opens when the week settles');
  });

  it('a Physio Centre placed but not yet seen by a slot says the same', () => {
    install({ physio: true });
    openSponsorsScreen();
    expect(why('crackinBacks')).toBe('Show them a treatment table: Physio Centre placed. Opens when the week settles');
  });

  it('a full board says so in Mick\'s words, with the level that holds more', () => {
    install({ snags: 100, unlockAll: true, sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza'] } });
    openSponsorsScreen();
    expect(text('[data-sponsors-spaces]')).toBe('Sign spaces: 3 of 3 used, none free.');
    expect(why('shedsFm')).toBe(`${BOARD_FULL_TEXT} A level 2 board holds 5 signs.`);
    expect(row('dazzasUtes').querySelector('[data-sponsor-signed]')!.textContent).toBe('Renewed for season 1');
    expect(why('dazzasUtes')).toBeUndefined();
  });

  it('a signed sponsor past the last sign space says it pays and gives nothing until there is room', () => {
    install({ unlockAll: true, boardLevel: 1, sponsors: { signed: ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza', 'bigRegs'] } });
    openSponsorsScreen();
    expect(signSpaceLines(getState())).toEqual(['Sign spaces: 3 of 3 used, none free.',
      '1 signed sponsor has no space: no cash and no perk until the board has room.', 'A level 2 board holds 5: 2 more.']);
    expect(row('bigRegs').querySelector('[data-sponsor-signed]')!.textContent).toBe('Renewed for season 1. No sign space: no cash and no perk until the board has room');
    expect(sponsorsStatus(getState())).toBe('3 of 3 signs up · 15 Snags');
    // Reg's Electrolytes wait with him; the Dim Sim's Snags are paid.
    expect(text('[data-sponsors-weekly]')).toBe('Each week the sponsors add 2 Snags.');
  });

  it('a level 3 board says it is as big as the board gets', () => {
    install({ boardLevel: 3 });
    expect(signSpaceLines(getState())).toEqual(['Sign spaces: 0 of 8 used, 8 free.', 'Level 3 is as big as the board gets.']);
  });
});

describe('a sit-down', () => {
  it('two sit-downs a week apart sign Dazza\'s: Cancel spends nothing, the signing shows what it pays and gives, and a reload keeps it', () => {
    install({ snags: 30 });
    registerAllSystems();
    openSponsorsScreen();
    row('dazzasUtes').click();
    expect(sitButton().disabled).toBe(false);
    expect(text('[data-sponsors-after]')).toBe('0 of 2 → 1 of 2');
    expect(q('[data-sponsors-left]')!.querySelector('.nrl-num')!.textContent).toBe('15');
    sitButton().click();
    const dialog = q('[data-sitdown-dialog]')!;
    expect(dialog.textContent).toContain('Sit down with Dazza\'s Discount Utes?');
    expect(dialog.querySelector('[data-sitdown-bar]')!.textContent).toContain('0 of 2 → 1 of 2');
    expect(dialog.querySelector('[data-sitdown-left]')!.querySelector('.nrl-num')!.textContent).toBe('15');
    expect(dialog.querySelector('[data-sitdown-signs]')).toBeNull();
    q('[data-sitdown-cancel]')!.click();
    expect(q('[data-sitdown-dialog]')).toBeNull();
    expect(getState().clubLoop.snags).toBe(30);
    expect(getState().clubLoop.sponsors.steps).toEqual({});
    sitButton().click();
    q('[data-sitdown-confirm]')!.click();
    expect(q('[data-sitdown-applied]')!.attrs['data-sitdown-applied']).toBe('step');
    expect(q('[data-sitdown-applied]')!.textContent).toContain('Dazza\'s Discount Utes: 1 of 2');
    q('[data-sitdown-done]')!.click();
    expect(getState().clubLoop.snags).toBe(15);
    expect(getState().clubLoop.sponsors.steps).toEqual({ dazzasUtes: 1 });
    expect(toasts).toEqual([]);
    // The week's sit-down is used: every sponsor that could be approached says so.
    expect(text('[data-sponsors-week]')).toBe('This week\'s sit-down is done. The next one can run once this week settles.');
    expect(why('dazzasUtes')).toBe('One sit-down a week, coach. Next one once this week settles');
    expect(row('dazzasUtes').querySelector('[data-sponsor-bar]')!.attrs['data-sponsor-bar']).toBe('1/2');
    expect(sitButton().disabled).toBe(true);
    // The week's match and its settled slot: the board and the supporters bank more Snags.
    closeScreen();
    advanceWeekAsTapped();
    const banked = getState().clubLoop.snags;
    expect(banked).toBeGreaterThan(15);
    toasts = [];
    openSponsorsScreen();
    expect(text('[data-sponsors-week]')).toBe('One sit-down a week, across all sponsors. This week\'s is still to run.');
    expect(text('[data-sponsors-after]')).toBe('1 of 2 → 2 of 2 · signs');
    sitButton().click();
    const signing = q('[data-sitdown-dialog]')!;
    expect(signing.querySelector('[data-sitdown-signs]')).not.toBeNull();
    expect(signing.querySelector('[data-sitdown-pays]')!.textContent).toContain('$160 a match, from the next kick-off');
    expect(signing.querySelector('[data-sitdown-gives]')!.textContent).toContain('Chase the Ute costs 6 Protein, not 8');
    q('[data-sitdown-confirm]')!.click();
    expect(q('[data-sitdown-applied]')!.attrs['data-sitdown-applied']).toBe('signed');
    expect(q('[data-sitdown-applied]')!.textContent).toContain('He\'s put the phone number on it twice.');
    expect(toasts.filter(t => t.text.includes('Dazza'))).toEqual([{ text: 'Dazza\'s Discount Utes signed. Dazza\'s sign is up on the hill. He\'s put the phone number on it twice.', kind: 'success' }]);
    q('[data-sitdown-done]')!.click();
    expect(row('dazzasUtes').attrs['data-sponsor-state']).toBe('signed');
    expect(row('dazzasUtes').querySelector('[data-sponsor-signed]')!.textContent).toBe('Renewed for season 1');
    expect(text('[data-sponsors-spaces]')).toBe('Sign spaces: 1 of 3 used, 2 free.');
    expect(text('[data-sponsors-paid]')).toBe('Signed sponsors have paid $0 this season.');
    reload();
    expect(getState().clubLoop.sponsors.signed).toEqual(['dazzasUtes']);
    expect(getState().clubLoop.sponsors.steps).toEqual({});
    expect(getState().clubLoop.snags).toBe(banked - 15);
    expect(sponsorsStatus(getState())).toBe(`1 of 3 signs up · ${banked - 15} Snags`);
  });

  it('a sponsor with no cash says so on the step that signs', () => {
    install({ snags: 25, unlockAll: true, sponsors: { steps: { shedsFm: 2 } } });
    openSponsorsScreen();
    row('shedsFm').click();
    sitButton().click();
    expect(q('[data-sitdown-pays]')!.textContent).toContain('No cash');
    expect(q('[data-sitdown-gives]')!.textContent).toContain('Every outreach day brings 30 more supporters');
    expect(q('[data-sitdown-gear]')).toBeNull();
  });

  it('the step that signs a gear sponsor shows the item first, then puts it in the kit bag with a News line', () => {
    install({ snags: 60, unlockAll: true, sponsors: { steps: { studsAndDuds: 3, crackinBacks: 2 } } });
    openSponsorsScreen();
    // A step short of signing says nothing about the kit bag.
    row('crackinBacks').click();
    sitButton().click();
    expect(q('[data-sitdown-signs]')).toBeNull();
    expect(q('[data-sitdown-gear]')).toBeNull();
    q('[data-sitdown-cancel]')!.click();
    row('studsAndDuds').click();
    sitButton().click();
    const signing = q('[data-sitdown-dialog]')!;
    expect(signing.querySelector('[data-sitdown-pays]')!.textContent).toContain('$240 a match, from the next kick-off');
    // The store's perk is the boots: one line, by name and effect.
    expect(signing.querySelector('[data-sitdown-gives]')).toBeNull();
    expect(signing.querySelector('[data-sitdown-gear]')!.attrs['data-sitdown-gear']).toBe('sportsStoreSpecials');
    expect(signing.querySelector('[data-sitdown-gear]')!.textContent).toBe('Kit bagSports Store Specials. A boot deal: 2.5% of the league\'s match base for every League match the wearer starts.');
    // Cancel hands over nothing.
    q('[data-sitdown-cancel]')!.click();
    expect(getState().clubLoop.gear.owned).toEqual([]);
    sitButton().click();
    toasts = [];
    q('[data-sitdown-confirm]')!.click();
    expect(q('[data-sitdown-applied]')!.attrs['data-sitdown-applied']).toBe('signed');
    expect(q('[data-sitdown-applied]')!.querySelector('[data-sitdown-gear]')!.textContent).toContain('Sports Store Specials');
    expect(q('[data-sitdown-applied]')!.querySelector('[data-gear-icon="sportsStoreSpecials"]')?.attrs.width).toBe('48');
    expect(getState().clubLoop.gear.owned.map(o => [o.gearId, o.source])).toEqual([['sportsStoreSpecials', 'sportsStoreSponsor']]);
    expect(toasts.map(t => t.text)).toEqual([
      'Studs & Duds Sports signed. The sports store\'s sign is up. Half of it is a boot.',
      'Mick put Sports Store Specials in the kit bag. A boot deal: 2.5% of the league\'s match base for every League match the wearer starts.',
    ]);
    q('[data-sitdown-done]')!.click();
    // Signed, the row still names the item.
    expect(row('studsAndDuds').querySelector('[data-sponsor-signed]')!.textContent).toBe('Renewed for season 1');
    expect(row('studsAndDuds').querySelector('[data-sponsor-gear]')!.textContent).toContain('Sports Store Specials for the kit bag');
    reload();
    expect(getState().clubLoop.sponsors.signed).toEqual(['studsAndDuds']);
    expect(getState().clubLoop.gear.owned.map(o => o.gearId)).toEqual(['sportsStoreSpecials']);
  });

  it('the physio\'s signing step shows its ice baths and its tape', () => {
    install({ snags: 25, unlockAll: true, sponsors: { steps: { crackinBacks: 3 } } });
    openSponsorsScreen();
    row('crackinBacks').click();
    sitButton().click();
    expect(q('[data-sitdown-gives]')!.textContent).toContain('Ice baths cost 4 Protein, not 8');
    expect(q('[data-sitdown-gear]')!.textContent).toBe('Kit bagIndustrial Strapping Tape. An injured wearer heals one extra week each week.');
  });
});

describe('taking a sign down (#1062)', () => {
  const dropButton = (): HTMLButtonElement => q('[data-sponsor-drop]') as unknown as HTMLButtonElement;
  const dialogLines = (): Record<string, string> => Object.fromEntries(['stops', 'back', 'gear', 'space']
    .map(k => [k, q('[data-sponsor-drop-dialog]')!.querySelector(`[data-sponsor-drop-${k}]`)?.textContent]).filter(([, v]) => v !== undefined));

  it('Sheds FM: TAKE SIGN DOWN in SIT DOWN\'s place, Cancel keeps it, confirm frees the space, Dazza\'s can be courted, and a reload keeps it', () => {
    install({ snags: 30, unlockAll: true, sponsors: { signed: ['wanderingDimSim', 'bigRegs', 'shedsFm'] } });
    openSponsorsScreen();
    expect(text('[data-sponsors-spaces]')).toBe('Sign spaces: 3 of 3 used, none free.');
    // Nobody picked, or an unsigned sponsor: SIT DOWN only.
    expect(dropButton().hidden).toBe(true);
    row('dazzasUtes').click();
    expect(dropButton().hidden).toBe(true);
    expect(sitButton().hidden).toBe(false);
    expect(why('dazzasUtes')).toBe(`${BOARD_FULL_TEXT} A level 2 board holds 5 signs.`);
    row('shedsFm').click();
    expect(dropButton().hidden).toBe(false);
    expect(dropButton().disabled).toBe(false);
    expect(dropButton().textContent).toBe('Take sign down');
    expect(sitButton().hidden).toBe(true);
    dropButton().click();
    const dialog = q('[data-sponsor-drop-dialog]')!;
    expect(dialog.attrs['aria-label']).toBe('Take the Sheds FM sign down?');
    expect(dialog.textContent.startsWith('Take the Sheds FM sign down?')).toBe(true);
    expect(dialogLines()).toEqual({
      stops: 'Their perk stops now. It costs nothing to take it down.',
      back: 'Want them back later? Sit-downs again, from an empty bar.',
      space: 'That frees a space on the board.',
    });
    expect(q('[data-sponsor-drop-confirm]')!.textContent).toBe('Take it down');
    q('[data-sponsor-drop-cancel]')!.click();
    expect(q('[data-sponsor-drop-dialog]')).toBeNull();
    expect(getState().clubLoop.sponsors.signed).toEqual(['wanderingDimSim', 'bigRegs', 'shedsFm']);
    expect(toasts).toEqual([]);
    dropButton().click();
    q('[data-sponsor-drop-confirm]')!.click();
    expect(q('[data-sponsor-drop-dialog]')).toBeNull();
    expect(getState().clubLoop.sponsors.signed).toEqual(['wanderingDimSim', 'bigRegs']);
    expect(getState().clubLoop.snags).toBe(30);
    expect(toasts).toEqual([{ text: 'The Sheds FM sign is down. No hard feelings. Mostly. A space is free on the board.', kind: 'info' }]);
    // The screen shows the board as it is now: a space free, Sheds FM back to an empty bar.
    expect(text('[data-sponsors-spaces]')).toBe('Sign spaces: 2 of 3 used, 1 free.');
    expect(row('shedsFm').attrs['data-sponsor-state']).toBe('open');
    expect(row('shedsFm').querySelector('[data-sponsor-signed]')).toBeNull();
    expect(row('shedsFm').querySelector('[data-sponsor-bar]')!.attrs['data-sponsor-bar']).toBe('0/3');
    expect(dropButton().hidden).toBe(true);
    expect(sitButton().hidden).toBe(false);
    expect(sitButton().disabled).toBe(false);
    // Start courting another sponsor.
    row('dazzasUtes').click();
    expect(why('dazzasUtes')).toBeUndefined();
    sitButton().click();
    q('[data-sitdown-confirm]')!.click();
    q('[data-sitdown-done]')!.click();
    expect(getState().clubLoop.sponsors.steps).toEqual({ dazzasUtes: 1 });
    reload();
    expect(getState().clubLoop.sponsors.signed).toEqual(['wanderingDimSim', 'bigRegs']);
    expect(getState().clubLoop.sponsors.steps).toEqual({ dazzasUtes: 1 });
    expect(sponsorsStatus(getState())).toBe('2 of 3 signs up · 15 Snags');
  });

  it('says who goes up in its place, and that gear handed over stays', () => {
    install({ unlockAll: true, sponsors: { signed: ['studsAndDuds', 'wanderingDimSim', 'dazzasUtes', 'bigRegs'] } });
    setState({ clubLoop: { ...getState().clubLoop, gear: { ...getState().clubLoop.gear,
      owned: [{ gearId: 'sportsStoreSpecials', season: getState().season, elapsedIntervals: 4, source: 'sportsStoreSponsor' }] } } });
    openSponsorsScreen();
    row('studsAndDuds').click();
    dropButton().click();
    expect(dialogLines()).toEqual({
      stops: 'Their cash and their perk stop now. It costs nothing to take it down.',
      back: 'Want them back later? Sit-downs again, from an empty bar.',
      gear: 'The Sports Store Specials they handed over stays in the kit bag.',
      space: 'Big Reg\'s Worm Farm has been waiting for a space. Their sign goes up in its place.',
    });
    q('[data-sponsor-drop-confirm]')!.click();
    expect(toasts.map(t => t.text)).toEqual(['The Studs & Duds Sports sign is down. No hard feelings. Mostly. Big Reg\'s Worm Farm goes up in its place.']);
    expect(row('bigRegs').querySelector('[data-sponsor-signed]')!.textContent).toBe('Renewed for season 1');
    expect(text('[data-sponsors-weekly]')).toBe('Each week the sponsors add 3 Electrolytes and 2 Snags.');
    expect(getState().clubLoop.gear.owned.map(o => o.gearId)).toEqual(['sportsStoreSpecials']);
  });

  it('a signed sponsor with no space, or with the board gone, can come down too, and frees nothing', () => {
    install({ unlockAll: true, sponsors: { signed: ['wanderingDimSim', 'dazzasUtes', 'dummyHalfPizza', 'shedsFm'] } });
    openSponsorsScreen();
    row('shedsFm').click();
    dropButton().click();
    expect(dialogLines().space).toBe('Their sign had no space on the board, so no space comes free.');
    closeModal();
    closeScreen();
    setState({ facilities: [] });
    openSponsorsScreen();
    row('dazzasUtes').click();
    expect(dropButton().hidden).toBe(false);
    dropButton().click();
    q('[data-sponsor-drop-confirm]')!.click();
    expect(getState().clubLoop.sponsors.signed).toEqual(['wanderingDimSim', 'dummyHalfPizza', 'shedsFm']);
    expect(toasts.map(t => t.text)).toEqual(['The Dazza\'s Discount Utes sign is down. No hard feelings. Mostly.']);
  });

  it('what a sponsor paid before its sign came down stays on the season\'s total', () => {
    install({ unlockAll: true, sponsors: { signed: ['dazzasUtes'] } });
    const s = getState();
    setState({ matchIncome: [...s.matchIncome, { season: s.season, receipt: { sponsors: [{ id: 'dazzasUtes', amount: 160 }] } }] as unknown as GameState['matchIncome'] });
    openSponsorsScreen();
    row('dazzasUtes').click();
    dropButton().click();
    q('[data-sponsor-drop-confirm]')!.click();
    expect(text('[data-sponsors-paid]')).toBe('Signed sponsors have paid $160 this season.');
  });
});

describe('what they bring', () => {
  it('totals what the signed sponsors have paid this season, by name, and shows Big Reg\'s Electrolytes', () => {
    install({ boardLevel: 3, unlockAll: true, sponsors: { signed: ['dazzasUtes', 'dummyHalfPizza', 'bigRegs'] } });
    const s = getState();
    setState({ matchIncome: [...s.matchIncome,
      { season: s.season, receipt: { sponsors: [{ id: 'dazzasUtes', amount: 160 }, { id: 'dummyHalfPizza', amount: 400 }] } },
      { season: s.season, receipt: { sponsors: [{ id: 'dazzasUtes', amount: 160 }] } },
    ] as unknown as GameState['matchIncome'] });
    openSponsorsScreen();
    expect(text('[data-sponsors-paid]')).toBe('Signed sponsors have paid $720 this season.');
    expect(q('[data-sponsors-paid-list]')!.children.map(li => li.textContent)).toEqual(['Dazza\'s Discount Utes: $320', 'Dummy-Half Pizza: $400']);
    expect(row('dazzasUtes').querySelector('[data-sponsor-signed]')!.textContent).toBe('Renewed for season 1 · $320 this season');
    expect(text('[data-sponsors-weekly]')).toBe('Each week the sponsors add 3 Electrolytes.');
  });
});

describe('the copy around it', () => {
  it('pay and perk lines read in dollars and plain words', () => {
    expect(sponsorPayText(SPONSORS.dazzasUtes, 12000)).toBe('$240 a match');
    expect(sponsorPayText(SPONSORS.bigRegs, 18000)).toBe('$1,080 a match');
    expect(sponsorPayText(SPONSORS.shedsFm, 8000)).toBe('No cash');
    expect(sponsorPerkText(SPONSORS.dummyHalfPizza.perk)).toBe('A feed after a win: +3 Protein');
    expect(sponsorPerkText(SPONSORS.boltsAndAll.perk)).toBe('Buildings and upgrades cost 10% less');
  });

  it('the Supporters screen\'s milestone lines name the sponsor each one opens', () => {
    const brings = (id: string): string => milestoneBrings(SUPPORTER_MILESTONES.find(m => m.id === id)!);
    expect(brings('regulars')).toBe('20 Snags from the supporters\' club, and The Wandering Dim Sim will take a sit-down');
    expect(brings('standingRoom')).toBe('20 Snags from the supporters\' club, and the Grandstand opens');
    expect(brings('gotASong')).toContain('Club Song Karaoke Night opens, and Studs & Duds Sports will take a sit-down');
    expect(brings('awayBus')).toContain('and Bolts & All Hardware will take a sit-down');
    expect(brings('wholeTown')).toContain('and Big Reg\'s Worm Farm will take a sit-down');
  });

  it('the Sponsor Board says its sign spaces now and at the next level, on the tile and the card', () => {
    const board = FACILITY_CATALOG.sponsorBoard;
    expect(signSpacesCopy(board, 1)).toBe('Holds 3 sponsors\' signs (Office ▸ Sponsors); 5 at level 2');
    expect(signSpacesCopy(board, 2)).toBe('Holds 5 sponsors\' signs (Office ▸ Sponsors); 8 at level 3');
    expect(signSpacesCopy(board, 3)).toBe('Holds 8 sponsors\' signs (Office ▸ Sponsors)');
    expect(signSpacesCopy(FACILITY_CATALOG.canteen, 1)).toBeNull();
    expect(facilityBlurb(board, { level: 2, reputation: 30, loop: true })).toContain('Holds 5 sponsors\' signs (Office ▸ Sponsors); 8 at level 3');
    expect(facilityBlurb(board, { level: 1, reputation: 30, loop: true, tile: true })).toBe('3 Snags a week · 3 signs, 5 at L2. +$540 a played match. One only');
    // A Card Week career's board has no sign spaces to talk about.
    expect(facilityBlurb(board, { level: 1, reputation: 30 })).not.toContain('sign');
  });

  it('the Guide\'s Money page has a Sponsors section in a club loop career only', () => {
    install();
    const money = CLUB_PAGES.find(p => p.id === 'money')!;
    const section = guidePageForCareer(money, getState()).sections.find(s => s.heading === 'Sponsors')!;
    const words = section.bullets!.join(' ');
    expect(words).toContain('3 / 5 / 8 sign spaces at levels 1 / 2 / 3');
    expect(words).toContain('One sit-down a week');
    expect(words).toContain('Dazza\'s Discount Utes (open with the board; 2 × 15 Snags; 2% of the match base each match; Chase the Ute costs 6 Protein, not 8)');
    expect(words).toContain('Sheds FM (run 3 outreach days; 3 × 25 Snags; no cash; Every outreach day brings 30 more supporters)');
    expect(words).toContain('Big Reg\'s Worm Farm (3,000 supporters; 6 × 50 Snags; 6% of the match base each match; +3 Electrolytes a week)');
    expect(words).toContain('are the usual ones, before any perk');
    // #1014: the two that hand over gear, and that the club keeps it.
    expect(words).toContain('Crackin\' Backs Physio (place a Physio Centre; 4 × 25 Snags; 2% of the match base each match; Ice baths cost 4 Protein, not 8, and Industrial Strapping Tape for the kit bag)');
    expect(words).toContain('Studs & Duds Sports (1,800 supporters; 4 × 30 Snags; 3% of the match base each match; Sports Store Specials for the kit bag)');
    expect(words).toContain('gear a sponsor handed over stays in the kit bag');
    // #1062: taking a sign down.
    expect(words).toContain('A signed sponsor stays signed until you take its sign down: pick it and TAKE SIGN DOWN. It\'s free, any week.');
    expect(words).toContain('Sit-downs again from an empty bar, and no second lot of gear.');
    expect(words).not.toContain('for good');
    setState({ cardWeek: newCardWeek(5) });
    expect(guidePageForCareer(money, getState()).sections.some(s => s.heading === 'Sponsors')).toBe(false);
  });
});
