// tests/ui/recruitScouts.test.ts — SEND THE SCOUTS on the Recruit screen (#994) on the
// stand-in DOM, on a saved League career: the button only in the club loop, off with its
// reason, a confirm that names no one, Cancel that spends nothing, a confirm that spends
// the Electrolytes, marks the new faces and survives a reload, and the Build, facility card and
// Guide lines that say what the scouts do.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState } from '../../src/core/state';
import { liveMatchKey, RECRUIT_VIEW_KEY, slotKey } from '../../src/core/storageKeys';
import { clearHeldWeek, clearTickHooks } from '../../src/core/time';
import { FACILITY_CATALOG } from '../../src/data/facility';
import { signPlayer } from '../../src/systems/freeagency';
import { previewRefresh } from '../../src/systems/recruitRefresh';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { CLUB_PAGES, guidePageForCareer } from '../../src/ui/guide/pages';
import { facilityBlurb, openBuildScreen, openFacilityPopup } from '../../src/ui/screens/build';
import { openRecruitScreen, scoutsBackText, scoutsCountText } from '../../src/ui/screens/recruit';
import { StubNode, stubDocument } from './stubDom';

const fixture = (path: string) => readFileSync(new URL(`../fixtures/saves/league-career/${path}`, import.meta.url), 'utf8');
const bytes = new Map<string, string>();
const body = (): StubNode => document.body as unknown as StubNode;
const screen = (): StubNode => body().querySelector('[data-screen-key="recruit"]') ?? body();
const scoutsHelp = () => screen().querySelector('.nrl-recruit-scouts-help')!;
const scouts = (): StubNode => body().querySelector('[data-recruit-scouts]')!;
const dialog = (): StubNode | null => body().querySelector('[data-scouts-dialog]');
const amount = (n: StubNode): string | undefined => n.querySelector('[data-currency="smarts"]')?.querySelector('.nrl-num')?.textContent;
const rows = (): string[] => body().querySelectorAll('[data-row-player]').map(r => r.attrs['data-row-player']!);

/** A saved week-6 League career with a Scout Office at `level` (0: none) and `smarts` in the bank. */
function install(level: 0 | 1 | 2 | 3, smarts: number, extra: Partial<GameState> = {}): void {
  const result = installImportedSave(fixture('v32-au-week-6.json'), 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const others = s.facilities.filter(f => f.defId !== 'scoutOffice');
  const saved: GameState = { ...s, facilities: level ? [...others, { id: 'scouts-office', defId: 'scoutOffice', level, x: 0, y: 0 }] : others,
    clubLoop: { ...s.clubLoop, smarts }, ...extra };
  expect(installImportedSave(JSON.stringify(saved), 1).ok).toBe(true);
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
  bytes.set(RECRUIT_VIEW_KEY, 'list'); // these read the List rows; Cards is the default (recruitScreen.test.ts)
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

describe('SEND THE SCOUTS on Recruit', () => {
  it('shows in a League career with Card Week off, beside Sort, with its price; a Card Week career has none', () => {
    install(1, 40);
    openRecruitScreen();
    // On the right of the header's second row: Cards / List, Sort, then Send the scouts.
    const tools = screen().querySelector('.nrl-recruit-tools')!.children;
    expect(tools.indexOf(scouts())).toBe(tools.findIndex(n => 'data-sort-menu' in n.attrs) + 1);
    expect(tools.indexOf(scouts())).toBe(tools.length - 1);
    expect(scouts().style.display).toBe('');
    expect(scouts().disabled).toBe(false);
    expect(scouts().words()).toMatch(/Send the scouts/);
    expect(amount(scouts().querySelector('[data-scouts-price]')!)).toBe('40');
    expect(scouts().querySelector('[data-scouts-why]')!.hidden).toBe(true);
    closeScreen();

    setState({ cardWeek: newCardWeek(5) });
    openRecruitScreen();
    expect(scouts().style.display).toBe('none');
    expect(scoutsHelp().hidden).toBe(true);
  });

  it.each([
    ['no Scout Office', 0, 400, 'Needs a Scout Office'],
    ['too little Electrolytes', 1, 28, 'Need 12 more Electrolytes'],
  ] as const)('is off with %s and says why', (_label, level, smarts, why) => {
    install(level, smarts);
    openRecruitScreen();
    expect(scouts().disabled).toBe(true);
    expect(scouts().querySelector('[data-scouts-why]')!.textContent).toBe(why);
    expect(scouts().querySelector('[data-scouts-why]')!.hidden).toBe(false);
    expect(scouts().querySelector('[data-scouts-price]')!.hidden).toBe(true);
    expect(scoutsHelp().hidden).toBe(level !== 0);
  });

  it('shows the Scout Office unlock in Recruit and updates once the building is available', () => {
    install(0, 400, { unlocks: { facilities: [] } });
    openRecruitScreen();
    expect(scouts().disabled).toBe(true);
    expect(scoutsHelp().hidden).toBe(false);
    expect(scoutsHelp().textContent).toBe('Opens at league round 5 in Build.');

    setState({ unlocks: { facilities: ['scoutOffice'] } });
    expect(scoutsHelp().textContent).toBe('Find it in Build.');

    setState({ facilities: [...getState().facilities, { id: 'scouts-office', defId: 'scoutOffice', level: 1, x: 0, y: 0 }] });
    expect(scoutsHelp().hidden).toBe(true);
    expect(scouts().disabled).toBe(false);
  });

  it('is off while a match is parked, and a confirm opened before it spends nothing', () => {
    install(1, 40);
    openRecruitScreen();
    scouts().click();
    expect(dialog()).not.toBeNull();
    bytes.set(liveMatchKey(1), fixture('live-matches/v32-au-week-6.json'));
    const saved = bytes.get(slotKey(1));
    dialog()!.querySelector('[data-scouts-confirm]')!.click();
    expect(dialog()).toBeNull();
    expect(toasts[toasts.length - 1]!.text).toBe('Finish the current match and week before sending the scouts.');
    expect(getState().clubLoop.smarts).toBe(40);
    expect(bytes.get(slotKey(1))).toBe(saved);
    expect(scouts().disabled).toBe(true);
    expect(scouts().querySelector('[data-scouts-why]')!.textContent).toBe('Finish the week first');
  });

  it('the confirm shows the price, the Electrolytes left and how many, and no one by name; Cancel changes nothing', () => {
    install(2, 52);
    openRecruitScreen();
    const before = getState();
    const saved = bytes.get(slotKey(1));
    const listed = rows();
    const preview = previewRefresh(before);
    if (!preview.ok) throw Error(preview.message);
    scouts().click();
    const d = dialog()!;
    expect(amount(d.querySelector('[data-scouts-cost]')!)).toBe('40');
    expect(amount(d.querySelector('[data-scouts-left]')!)).toBe('12');
    expect(d.querySelector('[data-scouts-faces]')!.querySelector('.nrl-num')!.textContent).toBe('6');
    expect(d.words()).toMatch(/Six new faces for the Recruit list/);
    // No peeking: the new faces are not paid for yet.
    expect(preview.preview.players).toHaveLength(6);
    for (const p of preview.preview.players) {
      expect(d.words()).not.toContain(p.name);
      expect(d.words()).not.toContain(p.name.split(' ').pop()!);
    }
    d.querySelector('[data-scouts-cancel]')!.click();
    expect(dialog()).toBeNull();
    expect(getState()).toBe(before);
    expect(bytes.get(slotKey(1))).toBe(saved);
    expect(rows()).toEqual(listed);
    expect(body().querySelector('[data-recruit-new]')).toBeNull();
  });

  it('a confirm spends the Electrolytes, lists the new faces first marked New, counts the trip, and a reload keeps both', () => {
    install(2, 52);
    openRecruitScreen();
    // The trips this season live in the button's title (the old summary line is gone).
    expect(scouts().attrs.title).toContain('Scouts sent 0 this season.');
    expect(screen().querySelector('[data-recruit-which="upgrades"]')!.attrs['aria-pressed']).toBe('true');
    const preview = previewRefresh(getState());
    if (!preview.ok) throw Error(preview.message);
    const faces = preview.preview.players.map(p => p.id);
    scouts().click();
    dialog()!.querySelector('[data-scouts-confirm]')!.click();
    expect(dialog()).toBeNull();
    expect(getState().clubLoop.smarts).toBe(12);
    expect(getState().clubLoop.recruitRefresh).toEqual({ season: getState().season, used: 1 });
    // The whole list, the new faces first and marked.
    expect(screen().querySelector('[data-recruit-which="all"]')!.attrs['aria-pressed']).toBe('true');
    expect(screen().querySelector('[data-sort-menu]')!.textContent).toBe('Sort: OVR ▾');
    expect(rows().slice(0, 6)).toEqual(expect.arrayContaining(faces));
    expect(body().querySelectorAll('[data-recruit-new]').map(n => n.closest('[data-row-player]')!.attrs['data-row-player']).sort()).toEqual([...faces].sort());
    expect(toasts[toasts.length - 1]).toMatchObject({ text: 'Six new names, coach. One of them can apparently catch.', kind: 'success' });
    expect(scouts().attrs.title).toContain('Scouts sent 1 this season.');
    expect(scouts().attrs.title).toContain('The price starts at 40 Electrolytes again next season.');
    // The next trip is dearer, and the bank can't cover it.
    expect(scouts().querySelector('[data-scouts-why]')!.textContent).toBe('Need 68 more Electrolytes');
    // Reload: the Electrolytes stay spent and the new faces stay on the list; the New marks go with the screen.
    closeScreen();
    reload();
    expect(getState().clubLoop.smarts).toBe(12);
    openRecruitScreen();
    expect(body().querySelector('[data-recruit-new]')).toBeNull();
    body().querySelector('[data-recruit-which="all"]')!.click();
    expect(rows()).toEqual(expect.arrayContaining(faces));
    expect(scouts().attrs.title).toContain('Scouts sent 1 this season.');
  });

  it('when the Electrolytes moved under the confirm, it shows the new preview and asks again, spending nothing', () => {
    install(1, 40);
    openRecruitScreen();
    scouts().click();
    setState({ clubLoop: { ...getState().clubLoop, smarts: 50 } });
    const saved = bytes.get(slotKey(1));
    dialog()!.querySelector('[data-scouts-confirm]')!.click();
    expect(getState().clubLoop.smarts).toBe(50);
    expect(bytes.get(slotKey(1))).toBe(saved);
    const d = dialog()!;
    expect(d.querySelector('[data-scouts-confirm-status]')!.textContent).toMatch(/changed\. Check the new preview/);
    expect(amount(d.querySelector('[data-scouts-left]')!)).toBe('10');
    d.querySelector('[data-scouts-confirm]')!.click();
    expect(getState().clubLoop.smarts).toBe(10);
  });

  it('counts the trips in the button\'s title', () => {
    expect(scoutsCountText(0)).toBe('Scouts sent 0 this season.');
    expect(scoutsCountText(2)).toBe('Scouts sent 2 this season.');
    expect(scoutsBackText(4)).toBe('Four new names, coach. One of them can apparently catch.');
    expect(scoutsBackText(8)).toMatch(/^Eight new names/);
  });
});

describe('a Bush Bus recruit on Recruit (#998)', () => {
  /** A saved career whose last receipt, from `season`, names an unsigned man off the shortlist. */
  function found(): { id: string; name: string } {
    const result = installImportedSave(fixture('v32-au-week-6.json'), 1);
    if (!result.ok) throw Error(result.message);
    const s = result.state;
    // An ordinary unsigned man, taken off the shortlist so only the pin can list him.
    const him = s.freeAgents.find(p => !p.junior && !p.departed && !p.clubHistory?.spells.some(c => c.clubId === s.clubId))!;
    const goer = s.squad[0]!;
    const now = s.competitions!.calendar!.elapsedIntervals;
    const back: GameState = { ...s, playerPopulation: { ...s.playerPopulation, shortlistIds: s.playerPopulation.shortlistIds.filter(id => id !== him.id) },
      clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, log: [{ missionId: 'bushBus', playerId: goer.id,
      playerName: 'Gazza McTavish', season: s.season, leftAt: Math.max(0, now - 2), backAt: now, calledHome: false,
      reward: { kind: 'recruit', playerId: him.id, playerName: him.name } }] } } };
    expect(installImportedSave(JSON.stringify(back), 1).ok).toBe(true);
    reload();
    return { id: him.id, name: him.name };
  }
  const chip = (): StubNode | null => body().querySelector('[data-recruit-found]');

  it('pins him at the top of every list he is in, marked "Found by" the player who went', () => {
    const him = found();
    openRecruitScreen();
    // Upgrades lists him only if he would start; Can sign if the club can afford him; All always.
    for (const which of ['upgrades', 'canSign'] as const) {
      body().querySelector(`[data-recruit-which="${which}"]`)!.click();
      if (rows().includes(him.id)) expect(rows()[0]).toBe(him.id);
    }
    body().querySelector('[data-recruit-which="all"]')!.click();
    expect(rows()[0]).toBe(him.id);
    expect(chip()!.textContent).toBe('Found by McTavish');
    expect(chip()!.attrs['data-recruit-found']).toBe('Gazza McTavish');
    expect(chip()!.closest('[data-row-player]')!.attrs['data-row-player']).toBe(him.id);
    expect(body().querySelectorAll('[data-recruit-found]')).toHaveLength(1);
  });

  it('drops the pin once he is signed', () => {
    const him = found();
    setState({ money: getState().money + 1_000_000 });
    openRecruitScreen();
    body().querySelector('[data-recruit-which="all"]')!.click();
    const sign = body().querySelector(`[data-row-player="${him.id}"]`)!.querySelector('.nrl-row-action')!;
    expect(sign.textContent).toBe('SIGN');
    expect(sign.disabled).toBe(false);
    // Signed as anyone is (the button's own call; the stand-in DOM's click carries no event).
    expect(signPlayer(getState(), him.id)).toEqual({ ok: true });
    expect(getState().squad.some(p => p.id === him.id)).toBe(true);
    expect(rows()).not.toContain(him.id);
    expect(chip()).toBeNull();
  });

  it('a receipt from an earlier season pins nobody', () => {
    const him = found();
    const m = getState().clubLoop.missions;
    setState({ clubLoop: { ...getState().clubLoop, missions: { ...m, log: m.log.map(r => ({ ...r, season: r.season - 1 })) } } });
    openRecruitScreen();
    body().querySelector('[data-recruit-which="all"]')!.click();
    expect(chip()).toBeNull();
    expect(rows()).not.toContain(him.id);
  });
});

describe('what the Scout Office and the Guide say about the scouts', () => {
  it('the Build tile and the facility card say it sends the scouts, and how many by level', () => {
    install(1, 0);
    const def = FACILITY_CATALOG.scoutOffice;
    expect(facilityBlurb(def, { level: 2, reputation: 30, loop: true })).toMatch(/^Makes 4 Electrolytes a week\. Sends the scouts from Recruit: 6 new faces from 40 Electrolytes\./);
    expect(facilityBlurb(def, { level: 1, reputation: 30 })).not.toMatch(/scouts/);

    openBuildScreen(null);
    body().querySelector('[data-build-layout="list"]')!.click(); // these check the List rows' copy
    expect(body().querySelector('[data-build-tile="scoutOffice"]')!.words()).toMatch(/3 Electrolytes a week · the scouts: 4 new faces/);
    closeScreen();

    openFacilityPopup(getState().facilities.find(f => f.defId === 'scoutOffice')!);
    const [now, next] = body().querySelector('[data-facility-popup]')!.querySelectorAll('[data-facility-loop]');
    expect(now!.words()).toMatch(/Sends the scouts from Recruit: 4 new faces/);
    expect(next!.words()).toMatch(/Sends the scouts from Recruit: 6 new faces/);
    closeModal();

    setState({ cardWeek: newCardWeek(5) });
    openFacilityPopup(getState().facilities.find(f => f.defId === 'scoutOffice')!);
    expect(body().querySelector('[data-facility-popup]')!.words()).not.toMatch(/scouts/);
  });

  it('the Guide’s Recruiting and Grounds say what the scouts do; a Card Week career reads as before', () => {
    install(1, 0);
    const words = (id: string, state: GameState) => JSON.stringify(guidePageForCareer(CLUB_PAGES.find(p => p.id === id)!, state).sections);
    const loop = getState();
    const recruiting = guidePageForCareer(CLUB_PAGES.find(p => p.id === 'squad')!, loop).sections.find(s => s.heading === 'Recruiting')!;
    expect(recruiting.bullets![recruiting.bullets!.length - 1]).toMatch(/^Send the scouts \(Recruit, beside Sort\).*needs a Scout Office and costs 40 Electrolytes.*4 \/ 6 \/ 8 new faces/);
    expect(words('grounds', loop)).toMatch(/Scout Office \(\$25,000\): 3 \/ 4 \/ 5 Electrolytes a week by level; sends the scouts \(4 \/ 6 \/ 8 new faces by level\)/);
    const cardWeek = { ...loop, cardWeek: newCardWeek(5) };
    expect(words('squad', cardWeek)).not.toMatch(/scouts/i);
  });
});
