// tests/ui/screens/kitBag.test.ts — the Kit bag as Squad gear cards (#1105) on the stand-in DOM:
// owned and unowned cards, the bar's Give and Take off, and what a locked card says.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../../src/core/save';
import { getState, loadState, setState, type GameState } from '../../../src/core/state';
import { clearHeldWeek, clearTickHooks } from '../../../src/core/time';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { openKitBagScreen } from '../../../src/ui/screens/kitBag';
import { GEAR, GEAR_IDS } from '../../../src/data/gear';
import { grantGear } from '../../../src/systems/gear';
import { openSquadScreen } from '../../../src/ui/screens/squad';
import { StubNode, stubDocument } from '../stubDom';

const fixture = readFileSync(new URL('../../fixtures/saves/league-career/v32-au-week-6.json', import.meta.url), 'utf8');
const bytes = new Map<string, string>();

/** A saved week-6 League career with one Paddock and the bank given. */
function install(bank: { electrolytes: number; smarts: number }, extra: Partial<GameState> = {}): void {
  const result = installImportedSave(fixture, 1);
  if (!result.ok) throw Error(result.message);
  const s = result.state;
  const saved: GameState = { ...s, facilities: [{ id: 'drill-paddock', defId: 'trainingPaddock', level: 1, x: 0, y: 0 }],
    clubLoop: { ...s.clubLoop, ...bank }, ...extra };
  expect(installImportedSave(JSON.stringify(saved), 1).ok).toBe(true);
  const loaded = loadSlot(1);
  if (loaded.status !== 'ok') throw Error('expected the career');
  loadState(loaded.state);
}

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

function openBag(): StubNode {
  return openKitBagScreen({ back: () => openSquadScreen() }) as unknown as StubNode;
}

describe('the Kit bag screen', () => {
  it('matches each locked and owned card to its gear, even with a repeated grant and reverse inventory order', () => {
    install({ electrolytes: 0, smarts: 0 });
    const screen = openBag();
    const check = (locked: boolean): void => {
      const cards = screen.querySelectorAll('[data-kit-item]');
      expect(cards.map(card => card.attrs['data-kit-item'])).toEqual(GEAR_IDS);
      cards.forEach((card, i) => {
        const item = GEAR[i]!;
        expect(card.querySelector('.nrl-cardpart-title')?.textContent).toBe(item.name);
        expect(card.attrs['aria-label']).toContain(item.name);
        expect(card.attrs['data-state']).toBe(locked ? 'locked' : undefined);
        expect(card.querySelector('.nrl-cardpart-band-word')?.textContent).toBe(locked ? 'Locked' : undefined);
        expect(card.querySelector('[data-gear-icon]')?.attrs).toMatchObject({
          'data-gear-icon': item.id, alt: '', 'aria-hidden': 'true', width: '48',
        });
      });
    };
    check(true);
    const state = [...GEAR].reverse().reduce((state, item) => grantGear(state, item.id, item.source).state, getState());
    setState(grantGear(state, 'goldLaces', 'minorPremiership').state);
    check(false);
    expect(screen.querySelector('.nrl-kit-count')?.textContent).toBe(`${GEAR.length} of ${GEAR.length}`);
  });

  it('shows every piece of gear as a Squad card; unowned ones are locked, selectable and say where to get them', () => {
    install({ electrolytes: 0, smarts: 0 });
    const state = getState();
    setState(grantGear(state, 'strappingTape', 'sportsStoreSponsor').state);
    const screen = openBag();
    const cards = screen.querySelectorAll('[data-kit-item]');
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card.attrs['data-family']).toBe('Squad');
    const owned = screen.querySelector('[data-kit-item="strappingTape"]')!;
    expect(owned.attrs['data-state']).toBeUndefined();
    const locked = cards.find(card => card.attrs['data-state'] === 'locked')!;
    expect(locked.attrs['aria-disabled']).toBe('true');
    expect(locked.querySelector('[data-kit-source]')!.textContent).not.toBe('');
    // Selecting a locked card keeps Give off and shows the source in the bar.
    locked.click();
    const give = screen.all().find(n => n.tagName === 'BUTTON' && n.textContent === 'Give to a player')! as unknown as { disabled: boolean };
    expect(give.disabled).toBe(true);
    expect(screen.all().find(n => n.attrs.id === 'nrl-kit-why')!.textContent).not.toBe('');
    expect(screen.querySelector('[data-kit-player]')).toBeNull();
  });

  it("frames each card in its tier, locked or owned: Rare for Kev's Last Pair, Gold for The Go-Fasters, else Common (#1584)", () => {
    install({ electrolytes: 0, smarts: 0 });
    const tiers = (screen: StubNode) => Object.fromEntries(screen.querySelectorAll('[data-kit-item]').map(card =>
      [card.attrs['data-kit-item'], [card.attrs['data-tier'], card.querySelector('.nrl-cardpart-tag')?.textContent]]));
    const expected = Object.fromEntries(GEAR.map(item => [item.id,
      item.id === 'kevsLastPair' ? ['rare', 'Rare'] : item.id === 'goFasters' ? ['gold', 'Gold'] : ['common', 'Common']]));
    expect(tiers(openBag())).toEqual(expected);
    closeScreen();
    setState(grantGear(getState(), 'goFasters', 'openCupTitle').state);
    const screen = openBag();
    expect(tiers(screen)).toEqual(expected);
    const boots = screen.querySelector('[data-kit-item="goFasters"]')!;
    expect(boots.attrs['data-state']).toBeUndefined();
    expect(boots.attrs['aria-label']).toBe('Gear, Gold, The Go-Fasters');
    expect(boots.querySelector('.nrl-cardpart-foil')).not.toBeNull();
  });

  it('an owned card offers the squad in the bar and keeps Give on', () => {
    install({ electrolytes: 0, smarts: 0 });
    setState(grantGear(getState(), 'strappingTape', 'sportsStoreSponsor').state);
    const screen = openBag();
    screen.querySelector('[data-kit-item="strappingTape"]')!.click();
    const give = screen.all().find(n => n.tagName === 'BUTTON' && n.textContent === 'Give to a player')! as unknown as { disabled: boolean };
    expect(give.disabled).toBe(false);
    expect(screen.querySelector('[data-kit-player]')).not.toBeNull();
  });
});
