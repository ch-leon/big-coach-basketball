// tests/ui/screens/supporters.test.ts — Office ▸ Supporters (#987) on the stand-in DOM, on
// a saved week-6 League career: the count, the change since the season started, the next
// milestone, the week's Snags split, the five days with price, gain and why one can't
// run; booking with Cancel and Confirm, saved through a reload; a milestone's name and
// gift shown once; Card Week careers with no screen; the Build copy and the Guide.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState, type PlacedFacility } from '../../../src/core/state';
import { slotKey } from '../../../src/core/storageKeys';
import { clearHeldWeek, clearTickHooks } from '../../../src/core/time';
import { FACILITY_CATALOG } from '../../../src/data/facility';
import { milestoneNotices, payClubLoopSlot } from '../../../src/systems/clubLoop';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { CLUB_PAGES, guidePageForCareer } from '../../../src/ui/guide/pages';
import { facilityBlurb } from '../../../src/ui/screens/build';
import { openSupportersScreen, outreachMissionForecast, supportersStatus } from '../../../src/ui/screens/supporters';
import { StubNode, stubDocument } from '../stubDom';

const fixture = readFileSync(new URL('../../fixtures/saves/league-career/v32-au-week-6.json', import.meta.url), 'utf8');
const bytes = new Map<string, string>();
const body = (): StubNode => document.body as unknown as StubNode;
const q = (sel: string): StubNode | null => body().querySelector(sel);
const text = (sel: string): string => q(sel)?.textContent ?? '';
const building = (defId: PlacedFacility['defId'], i: number): PlacedFacility => ({ id: `sup-${defId}`, defId, level: 1, x: i * 4, y: 14 });
/** Reputation for a head count: 300 + 30 a point. */
const repFor = (count: number): number => (count - 300) / 30;

/** A saved week-6 League career (1,200 supporters) with the buildings and Snags given. */
function install(snags: number, buildings: PlacedFacility['defId'][] = ['canteen'], extra: Partial<GameState> = {}): void {
  const result = installImportedSave(fixture, 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const saved: GameState = { ...s, facilities: buildings.map(building), clubLoop: { ...s.clubLoop, snags }, ...extra };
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
  clearHeldWeek();
  clearTickHooks();
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
});

describe('the screen', () => {
  it('shows the count, the change since the season started, the next milestone and the week\'s Snags split', () => {
    install(30);
    expect(getState().reputation).toBe(30);
    expect(supportersStatus(getState())).toBe('1,200 supporters · 30 Snags');
    expect(openSupportersScreen()).not.toBeNull();
    expect(text('[data-supporters-count]')).toBe('1,200');
    expect(text('[data-supporters-change]')).toBe('Level with the start of the season');
    expect(text('[data-supporters-next]')).toBe('Next: The Hill Has Regulars at 1,350, 150 short. Brings 20 Snags from the supporters\' club, and The Wandering Dim Sim will take a sit-down.');
    expect(text('[data-supporters-reached]')).toBe('None reached yet.');
    expect(q('[data-supporters-snags]')!.querySelector('.nrl-num')!.textContent).toBe('30');
    expect(text('[data-supporters-weekly]')).toBe('Each week: 4 from buildings and 3 from the supporters (1 for every 400), 7 in all.');
    expect(text('[data-supporters-does]')).toContain('The board: ');
  });

  it('lists the five days with price and gain, and says in plain words why one can\'t run', () => {
    install(30);
    openSupportersScreen();
    const days = body().querySelectorAll('[data-outreach-day]');
    expect(days.map(d => d.attrs['data-outreach-day'])).toEqual(['chaosHour', 'sausageSizzle', 'autographs', 'nanDay', 'karaoke']);
    const why = (id: string): string | undefined => q(`[data-outreach-day="${id}"]`)!.querySelector('[data-outreach-why]')?.textContent;
    expect(why('chaosHour')).toBe('Need 6 more Snags');
    expect(why('sausageSizzle')).toBeUndefined();
    expect(why('autographs')).toBe('Needs a Sponsor Board');
    expect(why('nanDay')).toBe('Needs a Grandstand');
    expect(why('karaoke')).toBe('Needs 1,800 supporters');
    expect(q('[data-outreach-day="nanDay"]')!.textContent).toContain('+60 supporters');
    const autographs = q('[data-outreach-day="autographs"]')!;
    expect(autographs.attrs['aria-label']).toBe('Outreach day, Autographs at the Servo, 30 Snags');
    expect(autographs.attrs['aria-disabled']).toBe('true');
    autographs.click();
    expect(autographs.attrs['aria-pressed']).toBe('true');
    expect(q('[data-supporters-book]')!.disabled).toBe(true);
    expect(text('[data-supporters-status]')).toBe('Needs a Sponsor Board');
  });

  it('a resting day says for how long', () => {
    install(100);
    const s = getState();
    const count = s.competitions!.calendar!.elapsedIntervals;
    install(100, ['canteen'], { clubLoop: { ...s.clubLoop, snags: 100, outreach: { lastRun: { sausageSizzle: count - 3 } } } });
    openSupportersScreen();
    expect(q('[data-outreach-day="sausageSizzle"]')!.querySelector('[data-outreach-why]')!.textContent).toBe('Resting 3 more weeks');
    expect(q('[data-outreach-day="chaosHour"]')!.querySelector('[data-outreach-why]')).toBeNull();
  });

  it('a Card Week career has no Supporters screen', () => {
    install(30);
    setState({ cardWeek: newCardWeek(5) });
    expect(openSupportersScreen()).toBeNull();
    expect(q('[data-supporters-screen]')).toBeNull();
  });
});

describe('booking a day', () => {
  it('runs Sausage Sizzle Open Day: 1,200 becomes 1,230, Cancel spends nothing, and the reload finds it saved', () => {
    install(30);
    openSupportersScreen();
    const book = q('[data-supporters-book]')!;
    expect((book as unknown as HTMLButtonElement).disabled).toBe(true);
    q('[data-outreach-day="sausageSizzle"]')!.click();
    expect(text('[data-supporters-after]')).toBe('1,200 → 1,230');
    expect((q('[data-supporters-book]') as unknown as HTMLButtonElement).disabled).toBe(false);
    q('[data-supporters-book]')!.click();
    expect(q('[data-outreach-dialog]')!.querySelector('[data-outreach-supporters]')!.textContent).toContain('1,200 → 1,230');
    q('[data-outreach-cancel]')!.click();
    expect(q('[data-outreach-dialog]')).toBeNull();
    expect(getState().clubLoop.snags).toBe(30);
    q('[data-supporters-book]')!.click();
    q('[data-outreach-confirm]')!.click();
    expect(q('[data-outreach-applied]')).not.toBeNull();
    expect(getState().clubLoop.snags).toBe(0);
    q('[data-outreach-done]')!.click();
    expect(text('[data-supporters-count]')).toBe('1,230');
    expect(text('[data-supporters-change]')).toBe('+30 since the season started');
    reload();
    expect(getState().reputation).toBe(31);
    expect(getState().clubLoop.snags).toBe(0);
    expect(JSON.parse(bytes.get(slotKey(1))!).clubLoop.outreach.lastRun.sausageSizzle).toBe(getState().competitions!.calendar!.elapsedIntervals);
    expect(toasts).toEqual([]);
  });

  it('forecasts the school visit, separately from booking the outreach day', () => {
    install(30);
    openSupportersScreen();
    q('[data-outreach-day="sausageSizzle"]')!.click();
    q('[data-supporters-book]')!.click();
    const forecast = text('[data-outreach-mission-forecast]');
    expect(forecast).toContain('can lead to Show and Tell in Week 7');
    expect(forecast).toContain('visit itself costs 45 Snags');
    expect(forecast).toContain('45 short before any weekly income');
    expect(forecast).toContain("Nan's Scarf");
    expect(getState().clubLoop.snags).toBe(30);
    const state = getState();
    const early = outreachMissionForecast({ ...state, week: 3, facilities: [] }, 44);
    expect(early).toMatch(/too early.*Week 5.*No Canteen is placed.*1 short/);
    expect(outreachMissionForecast({ ...state, week: 4 }, 45)).toContain('can lead to Show and Tell in Week 5');
    expect(outreachMissionForecast({ ...state, week: 23 }, 50)).toContain('too late');
  });

  it('reaching 1,350 shows the milestone\'s name and gift once', () => {
    install(30, ['canteen'], { reputation: repFor(1320) });
    openSupportersScreen();
    q('[data-outreach-day="sausageSizzle"]')!.click();
    q('[data-supporters-book]')!.click();
    expect(q('[data-outreach-dialog]')!.querySelector('[data-outreach-milestone="regulars"]')!.textContent).toBe('The Hill Has Regulars: +20 Snags from the supporters\' club');
    q('[data-outreach-confirm]')!.click();
    expect(q('[data-outreach-applied]')!.querySelector('[data-outreach-milestone="regulars"]')!.textContent)
      .toBe('1,350 supporters. The Hill Has Regulars. The supporters\' club passed the hat: 20 Snags.');
    // The milestone, then the sponsor it opens (#1023).
    expect(toasts).toEqual([{ text: '1,350 supporters. The Hill Has Regulars. The supporters\' club passed the hat: 20 Snags.', kind: 'success' },
      { text: 'The Wandering Dim Sim will take a sit-down now, coach. Office ▸ Sponsors, and bring a tray of snags.', kind: 'success', from: 'coach' }]);
    expect(getState().clubLoop.snags).toBe(20);
    q('[data-outreach-done]')!.click();
    expect(text('[data-supporters-reached]')).toBe('Reached: The Hill Has Regulars.');
    // Nothing new to say the next time the state changes.
    expect(milestoneNotices(getState(), getState())).toEqual([]);
  });

  it('shows why a blocked day cannot be booked without projecting a spend', () => {
    install(15);
    openSupportersScreen();
    const book = q('[data-supporters-book]') as unknown as HTMLButtonElement;
    q('[data-outreach-day="chaosHour"]')!.click();
    expect(book.disabled).toBe(true);
    expect(text('[data-supporters-status]')).toBe('Need 21 more Snags');
    expect(text('[data-supporters-summary]')).not.toContain('Left after');
  });

  it('shows the booked result and cooldown in the footer after Done', () => {
    install(51);
    openSupportersScreen();
    const book = q('[data-supporters-book]') as unknown as HTMLButtonElement;
    q('[data-outreach-day="chaosHour"]')!.click();
    expect(book.disabled).toBe(false);
    expect(q('[data-supporters-left]')!.querySelector('.nrl-num')!.textContent).toBe('15');
    book.click();
    q('[data-outreach-confirm]')!.click();
    q('[data-outreach-done]')!.click();

    expect(book.disabled).toBe(true);
    expect(getState().clubLoop.snags).toBe(15);
    expect(text('[data-supporters-summary]')).toContain('Under-9s Chaos Hour done');
    expect(text('[data-supporters-summary]')).toContain('1,200 → 1,230 supporters');
    expect(text('[data-supporters-status]')).toBe('Next outreach day in 3 more weeks');
    expect(text('[data-supporters-summary]')).not.toContain('Left after');
    expect(text('[data-supporters-after]')).toBe('');

    q('[data-outreach-day="sausageSizzle"]')!.click();
    expect(book.disabled).toBe(true);
    expect(text('[data-supporters-summary]')).toContain('1,200 → 1,230 supporters');
    expect(text('[data-supporters-summary]')).not.toContain('Left after');
  });
});

describe('the weekly payout\'s milestone notice', () => {
  it('names each milestone newly marked, in ladder order, with its gift', () => {
    install(0);
    const before = getState();
    const after = { ...before, clubLoop: { ...before.clubLoop, supporters: { ...before.clubLoop.supporters, reached: ['regulars', 'standingRoom'] as const } } } as unknown as GameState;
    expect(milestoneNotices(before, after).map(n => n.text)).toEqual([
      '1,350 supporters. The Hill Has Regulars. The supporters\' club passed the hat: 20 Snags.',
      '1,500 supporters. Standing Room Only. The supporters\' club passed the hat: 20 Snags.',
    ]);
    expect(milestoneNotices(after, after)).toEqual([]);
  });
});

describe('Build and the Guide', () => {
  it('the Canteen, Grandstand and Sponsor Board say what they make a week and the day they open', () => {
    const blurb = (id: 'canteen' | 'grandstand' | 'sponsorBoard') => facilityBlurb(FACILITY_CATALOG[id], { level: 1, reputation: 30, loop: true });
    expect(blurb('canteen')).toContain('Makes 4 Snags a week');
    expect(blurb('canteen')).toContain('Opens Sausage Sizzle Open Day (Office ▸ Supporters)');
    expect(blurb('grandstand')).toContain('Makes 5 Snags a week');
    expect(blurb('grandstand')).toContain('Opens Bring Your Nan Day');
    expect(blurb('sponsorBoard')).toContain('Makes 3 Snags a week');
    expect(blurb('sponsorBoard')).toContain('Opens Autographs at the Servo');
    const tile = facilityBlurb(FACILITY_CATALOG.canteen, { level: 1, reputation: 30, loop: true, tile: true });
    expect(tile).toContain('4 Snags a week');
    expect(tile).not.toContain('Sausage Sizzle Open Day'); // the facility card names it; the tile stays one line
  });

  it('the Guide has outreach, milestones and Snags under Supporters and the board, and the three Snags buildings on Grounds', () => {
    install(0);
    const ladder = guidePageForCareer(CLUB_PAGES.find(p => p.id === 'ladder')!, getState());
    const section = ladder.sections.find(s => s.heading === 'Supporters and the board')!;
    const words = JSON.stringify(section);
    expect(words).toContain('Outreach days');
    expect(words).toContain('The Hill Has Regulars');
    expect(words).toContain('1 Snag for every 400');
    const grounds = JSON.stringify(guidePageForCareer(CLUB_PAGES.find(p => p.id === 'grounds')!, getState()));
    for (const name of ['Canteen', 'Grandstand', 'Sponsor Board']) expect(grounds).toMatch(new RegExp(`${name}[^"]*Snags a week by level`));
  });
});

// Sponsor perks on this screen (#1021): the Dim Sim's weekly Snags and Sheds FM's extra
// supporters. Last in the file, because the screen keeps the day last picked.
describe('sponsor perks', () => {
  const signed = (ids: string[]): Partial<GameState> => {
    const loop = getState().clubLoop;
    return { clubLoop: { ...loop, snags: 30, sponsors: { ...loop.sponsors, renewed: Object.fromEntries(ids.map(id => [id, getState().season])), signed: ids as GameState['clubLoop']['sponsors']['signed'] } } };
  };

  it('with no sponsor signed no gain is struck through and the dialog has no sponsor line', () => {
    install(30);
    openSupportersScreen();
    expect(q('.nrl-loop-was')).toBeNull();
    q('[data-outreach-day="sausageSizzle"]')!.click();
    q('[data-supporters-book]')!.click();
    expect(q('[data-outreach-dialog]')!.querySelector('[data-outreach-sponsor]')).toBeNull();
  });

  it('with the Dim Sim signed the weekly line has 2 from the sponsors, and the slot pays the figure shown', () => {
    install(30);
    install(30, ['canteen', 'sponsorBoard'], signed(['wanderingDimSim']));
    openSupportersScreen();
    // Canteen 4 and Sponsor Board 3 from buildings, 3 from 1,200 supporters, 2 from the Dim Sim.
    expect(text('[data-supporters-weekly]')).toBe('Each week: 7 from buildings, 3 from the supporters (1 for every 400) and 2 from the sponsors, 12 in all.');
    const s = getState();
    const paid = payClubLoopSlot(s, { season: s.season, elapsedIntervals: s.clubLoop.lastPaidSlot.elapsedIntervals + 1 });
    expect(paid.clubLoop.snags - s.clubLoop.snags).toBe(12);
  });

  it('with the board gone the Dim Sim\'s 2 leave the line', () => {
    install(30);
    install(30, ['canteen'], signed(['wanderingDimSim']));
    openSupportersScreen();
    expect(text('[data-supporters-weekly]')).toBe('Each week: 4 from buildings and 3 from the supporters (1 for every 400), 7 in all.');
  });

  it('with Sheds FM signed each day shows its old gain struck through beside the new, and the booking adds 60', () => {
    install(30);
    install(30, ['canteen', 'sponsorBoard'], signed(['shedsFm']));
    openSupportersScreen();
    const tile = q('[data-outreach-day="sausageSizzle"]')!;
    expect(tile.querySelector('[data-outreach-gain]')!.attrs['data-outreach-gain']).toBe('60');
    expect(tile.querySelector('.nrl-loop-was')!.textContent).toBe('+30');
    expect(tile.textContent).toContain('+60 supporters');
    expect(q('[data-outreach-day="nanDay"]')!.textContent).toContain('+90 supporters');
    tile.click();
    expect(text('[data-supporters-after]')).toBe('1,200 → 1,260');
    q('[data-supporters-book]')!.click();
    const dialog = q('[data-outreach-dialog]')!;
    expect(dialog.querySelector('[data-outreach-supporters]')!.textContent).toContain('1,200 → 1,260');
    expect(dialog.querySelector('[data-outreach-sponsor]')!.textContent).toContain('Sheds FM gave it a plug');
    expect(dialog.querySelector('[data-outreach-sponsor]')!.textContent).toContain('+30');
    q('[data-outreach-confirm]')!.click();
    q('[data-outreach-done]')!.click();
    expect(text('[data-supporters-count]')).toBe('1,260');
    reload();
    expect(getState().reputation).toBe(32);
  });
});
