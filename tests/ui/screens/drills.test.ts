// tests/ui/screens/drills.test.ts — the Drills screen (#965) on the stand-in DOM: opened
// as the TRAINING tab (#1377) with the weekly focus and the bank, locked and unaffordable drills that say why, players who
// can't be picked and why, before and after to one decimal, and the gains
// applied and saved. And the Build copy that replaces the XP bonus in the club loop.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../../src/core/events';
import { __setStorage, __unlockSaves, installImportedSave, loadSlot, setActiveSlot } from '../../../src/core/save';
import { getState, loadState, newCardWeek, setState, type GameState } from '../../../src/core/state';
import { slotKey } from '../../../src/core/storageKeys';
import { clearHeldWeek, clearTickHooks } from '../../../src/core/time';
import { FACILITY_CATALOG } from '../../../src/data/facility';
import { drillDef, type DrillId } from '../../../src/data/drills';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { facilityBlurb, openBuildScreen, openFacilityPopup } from '../../../src/ui/screens/build';
import { DRILL_DURATION_MS } from '../../../src/ui/screens/drillScenes';
import { openDrillsScreen } from '../../../src/ui/screens/drills';
import { openSquadScreen } from '../../../src/ui/screens/squad';
import { openTrainingScreen, TRAINING_NO_DRILLS } from '../../../src/ui/screens/training';
import { focusLine, pointsWaiting, waitingLine } from '../../../src/ui/trainingFocus';
import { setSpendPointsMyself } from '../../../src/systems/training';
import { CLUB_PAGES, guidePageForCareer } from '../../../src/ui/guide/pages';
import { StubNode, stubDocument } from '../stubDom';

const fixture = readFileSync(new URL('../../fixtures/saves/league-career/v32-au-week-6.json', import.meta.url), 'utf8');
const bytes = new Map<string, string>();
const body = (): StubNode => document.body as unknown as StubNode;
const amount = (n: StubNode, currency: string): string | undefined =>
  n.querySelector(`[data-currency="${currency}"]`)?.querySelector('.nrl-num')?.textContent;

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

function openDrills(): StubNode {
  return openDrillsScreen(() => openSquadScreen()) as unknown as StubNode;
}

beforeEach(() => {
  stubDocument();
  vi.stubGlobal('HTMLElement', StubNode);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('TRAINING opens Drills (#1377)', () => {
  it('is the TRAINING tab: Drills and Kit bag segments, the bank without Snags, and no way back but the dock', () => {
    install({ electrolytes: 12, smarts: 5 });
    const screen = openTrainingScreen() as unknown as StubNode;
    expect(screen.attrs['data-drills-screen']).toBe('');
    expect(screen.querySelector('[data-back]')).toBeNull();
    expect(screen.querySelectorAll('[data-dock-seg]').map((b) => [b.attrs['data-dock-seg'], b.textContent])).toEqual([['training', 'Drills'], ['kitbag', 'Kit bag']]);
    expect(screen.querySelector('[data-dock-seg="training"]')!.attrs['aria-pressed']).toBe('true');
    const bank = screen.querySelector('[data-loop-balance]')!;
    expect(amount(bank, 'electrolytes')).toBe('12');
    expect(amount(bank, 'smarts')).toBe('5');
    expect(bank.querySelector('[data-currency="snags"]')).toBeNull();
  });

  it('leads with the free weekly focus, saved at once, apart from the paid drills', () => {
    install({ electrolytes: 8, smarts: 0 });
    const screen = openTrainingScreen() as unknown as StubNode;
    const strip = screen.querySelector('[data-training-focus-strip]')!;
    expect(strip.words()).toContain('Weekly focus · free');
    expect(strip.querySelectorAll('[data-training-focus]').filter((b) => b.attrs['aria-pressed'] === 'true')).toHaveLength(1);
    const pick = strip.querySelectorAll('[data-training-focus]').find((b) => b.attrs['aria-pressed'] !== 'true')!;
    pick.click();
    const focus = pick.attrs['data-training-focus'];
    expect(getState().training?.focus).toBe(focus);
    expect(JSON.parse(bytes.get(slotKey(1))!).training.focus).toBe(focus);
    expect(pick.attrs['aria-pressed']).toBe('true');
    // A League career spends points by hand unless Settings says otherwise (#1642).
    expect(strip.querySelector('[data-focus-note]')!.words()).toContain('You spend stat points yourself');
    expect(getState().clubLoop.electrolytes).toBe(8);
  });

  it('points from the first Paddock to Chase the Ute before and after the bank reaches 8', () => {
    install({ electrolytes: 4, smarts: 0 });
    const paddock = getState().facilities[0]!;
    openFacilityPopup(paddock);
    expect(body().querySelector('[data-paddock-training]')!.words()).toContain('Chase the Ute costs 8 Protein per session. Bank: 4.');
    closeModal();
    setState({ clubLoop: { ...getState().clubLoop, electrolytes: 8 } });
    openFacilityPopup(paddock);
    expect(body().querySelector('[data-paddock-training]')!.words()).toContain('Bank covers Chase the Ute: 8 Protein per session.');
    body().querySelector('[data-paddock-drills]')!.click();
    const tile = body().querySelector('[data-drill="chaseTheUte"]')!;
    expect(tile.attrs['aria-pressed']).toBe('true');
    expect(tile.querySelector('[data-drill-why]')).toBeNull();
    // Back returns to the Paddock it came from, not to Squad.
    const back = body().querySelector('[data-drills-screen]')!.querySelector('[data-back]')!;
    expect(back.textContent).toBe('◂ Paddock');
    back.click();
    expect(body().querySelector('[data-drills-screen]')).toBeNull();
    expect(body().querySelector(`[data-facility-popup="${paddock.id}"]`)).not.toBeNull();
  });

  it('quotes the sponsor price at the Paddock and charges once for two players', () => {
    install({ electrolytes: 6, smarts: 0 });
    const s = getState();
    const paddock = s.facilities[0]!;
    const board = { id: 'drill-board', defId: 'sponsorBoard' as const, level: 1 as const, x: 4, y: 0 };
    install({ electrolytes: 6, smarts: 0 }, { facilities: [paddock, board],
      clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed: ['dazzasUtes'], renewed: { dazzasUtes: s.season } } } });
    openFacilityPopup(paddock);
    expect(body().querySelector('[data-paddock-training]')!.words()).toContain('Bank covers Chase the Ute: 6 Protein per session.');
    body().querySelector('[data-paddock-drills]')!.click();
    const screen = body().querySelector('[data-drills-screen]')!;
    const players = screen.querySelectorAll('[data-drill-player]').filter(n => !('data-drill-block' in n.attrs)).slice(0, 2);
    expect(players).toHaveLength(2);
    for (const player of players) player.click();
    screen.querySelector('[data-drills-run]')!.click();
    expect(getState().clubLoop.electrolytes).toBe(0);
    expect(JSON.parse(bytes.get(slotKey(1))!).clubLoop.electrolytes).toBe(0);
  });

  it('a Card Week career has no Drills: TRAINING is the focus and a line saying so', () => {
    install({ electrolytes: 12, smarts: 5 });
    setState({ cardWeek: newCardWeek(5) });
    expect(openDrillsScreen()).toBeNull();
    const screen = openTrainingScreen() as unknown as StubNode;
    expect(screen.attrs['data-training-screen']).toBe('');
    expect(screen.querySelector('[data-training-focus-strip]')).not.toBeNull();
    expect(screen.words()).toContain(TRAINING_NO_DRILLS);
    expect(screen.querySelectorAll('[data-dock-seg]').map((b) => b.textContent)).toEqual(['Training']);
  });
});

// #1642: the focus row says whether stat points spend themselves, so Training alone tells you.
describe('TRAINING says who spends stat points (#1642)', () => {
  const strip = (): StubNode => (openTrainingScreen() as unknown as StubNode).querySelector('[data-training-focus-strip]')!;
  const note = (n: StubNode): string => n.querySelector('[data-focus-note]')!.textContent;
  const spendRow = (n: StubNode): StubNode => n.querySelector('[data-focus-spend]')!;
  /** Give the first two players 3 and 1 banked points. */
  const bank = (): void => {
    const squad = getState().squad.map((p, i) => ({ ...p, unspentPoints: i === 0 ? 3 : i === 1 ? 1 : 0 }));
    setState({ squad });
  };

  it('spending by hand (the League default): no auto-spend claim, the points waiting, and a link to Settings', () => {
    install({ electrolytes: 0, smarts: 0 });
    expect(getState().settings.spendPointsMyself).toBeUndefined();
    bank();
    const n = strip();
    expect(note(n)).toBe('You spend stat points yourself on each player’s Stats tab, so your focus spends none.');
    expect(n.words()).not.toContain('Auto-spends');
    expect(n.querySelector('[data-focus-note]')!.attrs['data-spend']).toBe('hand');
    expect(spendRow(n).hidden).toBe(false);
    expect(n.querySelector('[data-focus-waiting]')!.textContent).toBe('4 points waiting across 2 players.');
    for (const b of n.querySelectorAll('[data-training-focus]')) expect(b.attrs.title ?? (b as unknown as HTMLElement).title).not.toContain('Auto-spends');
    const opened: string[] = [];
    bus.on('ui:openScreen', ({ id }) => { opened.push(id); });
    n.querySelector('[data-focus-settings]')!.click();
    expect(opened).toEqual(['settings']);
  });

  it('with Spend points myself off: the focus auto-spends and the hand-spending row is gone', () => {
    install({ electrolytes: 0, smarts: 0 });
    setSpendPointsMyself(false);
    bank();
    const n = strip();
    expect(note(n)).toBe('Balanced: Auto-spends stat points where there’s the most room to grow.');
    expect(n.querySelector('[data-focus-note]')!.attrs['data-spend']).toBe('focus');
    expect(spendRow(n).hidden).toBe(true);
  });

  it('follows the switch while TRAINING is open', () => {
    install({ electrolytes: 0, smarts: 0 });
    const n = strip();
    expect(note(n)).toContain('You spend stat points yourself');
    setSpendPointsMyself(false);
    expect(note(n)).toContain('Auto-spends');
    expect(spendRow(n).hidden).toBe(true);
    setSpendPointsMyself(true);
    expect(note(n)).toContain('You spend stat points yourself');
    expect(n.querySelector('[data-focus-waiting]')!.textContent).toBe('No points waiting.');
  });

  it('a Card Week career auto-spends by default, and says so', () => {
    install({ electrolytes: 0, smarts: 0 });
    setState({ cardWeek: newCardWeek(5) });
    expect(note(strip())).toContain('Auto-spends stat points');
  });

  it('words the lines for any focus and count', () => {
    expect(focusLine('kicking')).toBe('Auto-spends stat points on Kicking first when it can.');
    expect(focusLine('kicking', true)).toBe('You spend stat points yourself on each player’s Stats tab, so your focus spends none.');
    expect(waitingLine({ points: 1, players: 1 })).toBe('1 point waiting across 1 player.');
    expect(waitingLine({ points: 0, players: 0 })).toBe('No points waiting.');
    const p = { departed: false, junior: false, unspentPoints: 2 };
    expect(pointsWaiting({ squad: [p, { ...p, junior: true }, { ...p, departed: true }, { ...p, unspentPoints: -1 }] } as never)).toEqual({ points: 2, players: 1 });
  });
});

describe('the Drills screen', () => {
  it('renders the drill catalogue as untiered Matchday cards with the action in the bar', () => {
    install({ electrolytes: 20, smarts: 14 });
    const screen = openDrills();
    const hotPotato = screen.querySelector('[data-drill="hotPotato"]')!;
    expect(hotPotato.tagName).toBe('BUTTON');
    expect(hotPotato.attrs['data-family']).toBe('Matchday');
    expect(hotPotato.attrs['data-tier']).toBeUndefined();
    expect(hotPotato.attrs['aria-label']).toBe('Drill, Hot Potato, 4 Protein and 4 Electrolytes');
    // The venue goes in the band, so nothing covers the still from the drill (#1722).
    expect(hotPotato.querySelector('.nrl-cardpart-band-word')!.textContent).toBe('Training Paddock');
    expect(hotPotato.querySelector('.nrl-cardpart-art')!.children.map(node => node.attrs['data-picture'])).toEqual(['drill:hotPotato']);
    expect(screen.querySelector('[data-drill="iceBaths"]')!.querySelector('.nrl-cardpart-effect')!.textContent).toBe('1 week off an injury');
    expect(screen.querySelector('.nrl-drills-bar')!.querySelector('[data-drills-run]')).not.toBeNull();
  });

  it('shows each drill’s cost, and why a locked or unaffordable one can’t run', () => {
    install({ electrolytes: 20, smarts: 0 });
    const screen = openDrills();
    expect(amount(screen.querySelector('[data-loop-balance]')!, 'electrolytes')).toBe('20');
    const tile = (id: string) => screen.querySelector(`[data-drill="${id}"]`)!;
    expect(amount(tile('chaseTheUte'), 'electrolytes')).toBe('8');
    expect(amount(tile('hotPotato'), 'smarts')).toBe('4');
    expect(tile('chaseTheUte').querySelector('[data-drill-why]')).toBeNull();
    expect(tile('milkCrateMaxOut').querySelector('[data-drill-why]')!.textContent).toBe('Needs a Weights Room');
    expect(tile('iceBaths').querySelector('[data-drill-why]')!.textContent).toBe('Needs a Physio Centre');
    expect(tile('hotPotato').querySelector('[data-drill-why]')!.textContent).toBe('Need 4 more Electrolytes');
    // A locked drill can't be picked; it says what to build.
    tile('milkCrateMaxOut').click();
    expect(screen.querySelector('[data-drills-status]')!.textContent).toMatch(/build a Weights Room/);
    expect(screen.querySelector('[data-drill-player]')).toBeNull();
    // An unaffordable one shows its players, but RUN DRILL stays off and says why.
    tile('hotPotato').click();
    expect(screen.querySelector('[data-drill-player]')).not.toBeNull();
    screen.querySelectorAll('[data-drill-player]').find(n => !('data-drill-block' in n.attrs))!.click();
    expect((screen.querySelector('[data-drills-run]') as unknown as { disabled: boolean }).disabled).toBe(true);
    expect(screen.querySelector('[data-drills-status]')!.textContent).toBe('Need 4 more Electrolytes');
  });

  it('with Dazza\'s signed, Chase the Ute shows 8 struck through beside 6 on the tile and the bar, and Run drill debits 6 (#1021)', () => {
    const paddock = { id: 'drill-paddock', defId: 'trainingPaddock' as const, level: 1 as const, x: 0, y: 0 };
    const board = { id: 'drill-board', defId: 'sponsorBoard' as const, level: 1 as const, x: 4, y: 0 };
    install({ electrolytes: 20, smarts: 0 });
    const s = getState();
    install({ electrolytes: 20, smarts: 0 }, { facilities: [paddock, board],
      clubLoop: { ...s.clubLoop, electrolytes: 20, smarts: 0, sponsors: { ...s.clubLoop.sponsors, signed: ['dazzasUtes'], renewed: { dazzasUtes: s.season } } } });
    const screen = openDrills();
    const was = (n: StubNode): string | undefined => n.querySelector('.nrl-loop-was')?.textContent;
    const tile = (id: string) => screen.querySelector(`[data-drill="${id}"]`)!;
    expect(amount(tile('chaseTheUte'), 'electrolytes')).toBe('6');
    expect(was(tile('chaseTheUte'))).toBe('8');
    expect(tile('chaseTheUte').words()).toContain('Usually 8');
    // Hot Potato is nobody's perk: its price shows alone.
    expect(amount(tile('hotPotato'), 'electrolytes')).toBe('4');
    expect(was(tile('hotPotato'))).toBeUndefined();
    tile('chaseTheUte').click();
    const summary = screen.querySelector('[data-drills-summary]')!;
    expect(amount(summary, 'electrolytes')).toBe('6');
    expect(was(summary)).toBe('8');
    expect(amount(screen.querySelector('[data-drills-left]')!, 'electrolytes')).toBe('14');
    screen.querySelectorAll('[data-drill-player]').find(n => !('data-drill-block' in n.attrs))!.click();
    screen.querySelector('[data-drills-run]')!.click();
    expect(getState().clubLoop.electrolytes).toBe(14);
    expect(JSON.parse(bytes.get(slotKey(1))!).clubLoop.electrolytes).toBe(14);
  });

  it('with no sponsor signed no price is struck through', () => {
    install({ electrolytes: 20, smarts: 0 });
    const screen = openDrills();
    expect(screen.querySelector('.nrl-loop-was')).toBeNull();
    expect(screen.querySelector('[data-loop-was]')).toBeNull();
  });

  it('says why a player can’t be picked, at his ceiling included', () => {
    install({ electrolytes: 20, smarts: 0 });
    const s = getState();
    const fit = s.squad.filter(p => p.injuredWeeks === 0 && p.ceilings.speed !== undefined);
    const capped = fit[0]!; const hurt = fit[1]!;
    setState({ squad: s.squad.map(p => p.id === capped.id ? { ...p, stats: { ...p.stats, speed: p.ceilings.speed! } }
      : p.id === hurt.id ? { ...p, injuredWeeks: 2 } : p) });
    const screen = openDrills();
    screen.querySelector('[data-drill="chaseTheUte"]')!.click();
    const row = (id: string) => screen.querySelector(`[data-drill-player="${id}"]`)!;
    expect(row(capped.id).attrs['data-drill-block']).toBe('at-ceiling');
    expect(row(capped.id).words()).toMatch(/At his Speed ceiling/);
    expect(row(hurt.id).attrs['data-drill-block']).toBe('injured');
    expect(row(hurt.id).words()).toMatch(/Injured/);
    row(capped.id).click();
    expect(row(capped.id).attrs['aria-checked']).toBe('false');
    expect(screen.querySelector('[data-drills-status]')!.textContent).toMatch(new RegExp(`${capped.name}: At his Speed ceiling`));
  });

  it('Run drill starts the scene for exactly three players, charges once, and saves their gains', () => {
    install({ electrolytes: 20, smarts: 0 });
    const before = getState();
    const screen = openDrills();
    screen.querySelector('[data-drill="chaseTheUte"]')!.click();
    const four = screen.querySelectorAll('[data-drill-player]').filter(n => !('data-drill-block' in n.attrs)).slice(0, 4).map(n => n.attrs['data-drill-player']!);
    const ids = four.slice(0, 3);
    // Each tap redraws the list: tap the row as it is now.
    for (const id of four) screen.querySelector(`[data-drill-player="${id}"]`)!.click();
    // A fourth is refused: a session takes three.
    expect(screen.querySelector(`[data-drill-player="${four[3]}"]`)!.attrs['aria-checked']).toBe('false');
    expect(screen.querySelectorAll('[data-drill-player]').filter(n => n.attrs['aria-checked'] === 'true')).toHaveLength(3);
    expect(screen.querySelector('[data-drills-status]')!.textContent).toMatch(/3 is the most a session takes/);
    for (const id of ids) {
      const p = before.squad.find(x => x.id === id)!;
      expect(screen.querySelector(`[data-drill-player="${id}"]`)!.querySelector('[data-drill-change]')!.textContent)
        .toMatch(new RegExp(`^${(Math.round(p.stats.speed * 10) / 10).toFixed(1)} → \\d+\\.\\d \\+0\\.\\d+`));
    }
    expect(amount(screen.querySelector('[data-drills-left]')!, 'electrolytes')).toBe('12');
    expect(getState().clubLoop.electrolytes).toBe(20);
    const run = screen.querySelector('[data-drills-run]')!;
    run.click();
    expect(Boolean(body().querySelector('[data-drills-dialog]'))).toBe(false);
    run.click();
    const animation = body().querySelector('[data-drill-animation="chaseTheUte"]')!;
    expect(animation.querySelectorAll('[data-drill-actor]').map(n => n.attrs['data-drill-actor'])).toEqual(ids);
    expect(animation.words()).toContain(before.squad.find(p => p.id === ids[0])!.name);
    expect(body().querySelector('[data-drills-applied]')).toBeNull();
    expect(JSON.parse(bytes.get(slotKey(1))!).clubLoop.electrolytes).toBe(12);
    animation.querySelector('[data-drill-skip]')!.click();
    const applied = body().querySelector('[data-drills-applied]')!;
    expect(applied.querySelectorAll('[data-drill-applied]').map(n => n.attrs['data-drill-applied'])).toEqual(ids);
    expect(applied.words()).toMatch(/Speed \d+\.\d → \d+\.\d\s+\+0\.\d+/);
    const after = getState();
    expect(after.clubLoop.electrolytes).toBe(12);
    for (const id of ids) expect(after.squad.find(p => p.id === id)!.stats.speed).toBeGreaterThan(before.squad.find(p => p.id === id)!.stats.speed);
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the saved career');
    expect(reloaded.state.clubLoop.electrolytes).toBe(12);
    expect(reloaded.state.squad).toEqual(after.squad);
    // The screen shows the new bank, and the picks are cleared.
    expect(amount(screen.querySelector('[data-loop-balance]')!, 'electrolytes')).toBe('12');
    expect(screen.querySelectorAll('[data-drill-player]').filter(n => n.attrs['aria-checked'] === 'true')).toHaveLength(0);
  });
});

describe('Build and the facility card in the club loop', () => {
  it('opens in Cards for a coach who never picked a view, and keeps an explicit List (#1115)', () => {
    install({ electrolytes: 0, smarts: 0 });
    const pressed = (id: string): string | undefined => body().querySelector(`[data-build-layout="${id}"]`)!.attrs['aria-pressed'];
    openBuildScreen(null);
    expect(pressed('cards')).toBe('true');
    expect(body().querySelector('[data-build-card="trainingPaddock"]')).not.toBeNull();
    expect(body().querySelector('.nrl-build-row')).toBeNull();
    body().querySelector('[data-build-layout="list"]')!.click();
    expect(bytes.get('nrlsim.buildView')).toBe('list');
    closeScreen();
    openBuildScreen(null);
    expect(pressed('list')).toBe('true');
    expect(body().querySelector('[data-build-card="trainingPaddock"]')).toBeNull();
    closeScreen();
    bytes.set('nrlsim.buildView', 'cards');
    openBuildScreen(null);
    expect(pressed('cards')).toBe('true');
    closeScreen();
  });

  it('a training building shows its production and drills, not an XP bonus; Card Week keeps the bonus', () => {
    install({ electrolytes: 0, smarts: 0 });
    const def = FACILITY_CATALOG.trainingPaddock;
    expect(facilityBlurb(def, { level: 2, reputation: 30, loop: true })).toBe('Makes 5 Protein a week. Unlocks Chase the Ute (Speed) and Hot Potato (Handling)');
    expect(facilityBlurb(FACILITY_CATALOG.physioCentre, { level: 1, reputation: 30, loop: true })).toMatch(/^Unlocks Ice baths \(injuries\)\. Injured players recover/);
    // Snags since Stage 2 (#987): the Canteen says what it makes and the outreach day it opens.
    expect(facilityBlurb(FACILITY_CATALOG.canteen, { level: 1, reputation: 30, loop: true })).toMatch(/^Makes 4 Snags a week\. Opens Sausage Sizzle Open Day/);
    expect(facilityBlurb(def, { level: 1, reputation: 30 })).toMatch(/^\+10% XP/);

    openBuildScreen(null);
    body().querySelector('[data-build-layout="list"]')!.click(); // these check the List rows' copy
    const tile = body().querySelector('[data-build-tile="trainingPaddock"]')!;
    expect(tile.words()).toMatch(/4 Protein a week · Chase the Ute, Hot Potato/);
    expect(tile.words()).not.toMatch(/XP/);
    closeScreen();

    openFacilityPopup(getState().facilities[0]!);
    const card = body().querySelector('[data-facility-popup]')!;
    const [now, next] = card.querySelectorAll('[data-facility-loop]');
    expect(amount(now!, 'electrolytes')).toBe('4');
    expect(amount(next!, 'electrolytes')).toBe('5');
    expect(now!.words()).toMatch(/Unlocks Chase the Ute \(Speed\) and Hot Potato \(Handling\)/);
    expect(card.words()).not.toMatch(/XP/);
    closeModal();

    setState({ cardWeek: newCardWeek(5) });
    openFacilityPopup(getState().facilities[0]!);
    expect(body().querySelector('[data-facility-popup]')!.querySelector('.nrl-facility-box-big')!.textContent).toBe('+10% XP');
  });
});

describe('the Guide in the club loop', () => {
  it('describes drills and production in the club loop and training XP in Card Week', () => {
    install({ electrolytes: 0, smarts: 0 });
    const page = (id: string, state: GameState) => guidePageForCareer(CLUB_PAGES.find(p => p.id === id)!, state);
    const words = (id: string, state: GameState) => JSON.stringify(page(id, state).sections);
    const loop = getState();
    expect(words('squad', loop)).toContain('Buildings give no XP bonus.');
    expect(words('squad', loop)).toContain('Training ▸ Drills');
    expect(words('grounds', loop)).toMatch(/Training Paddock \(\$8,000\): 4 \/ 5 \/ 6 Protein a week by level; unlocks Chase the Ute and Hot Potato/);
    expect(words('grounds', loop)).toMatch(/Physio Centre \(\$22,000\): unlocks Ice baths/);
    expect(words('grounds', loop)).toMatch(/Canteen \(\$12,000\): 4 \/ 5 \/ 6 Snags a week by level; opens Sausage Sizzle Open Day/);
    expect(words('grounds', loop)).not.toMatch(/trains 25% harder|speed and stamina/);
    const cardWeek = { ...loop, cardWeek: newCardWeek(5) };
    expect(words('squad', cardWeek)).not.toContain('Buildings give no XP bonus.');
    expect(words('grounds', cardWeek)).toContain('boost weekly and match XP');
    expect(words('grounds', cardWeek)).not.toMatch(/Protein|Electrolytes/);
  });

  it('no Guide page claims a building trains stats or adds XP in a club loop career; Card Week keeps every line', () => {
    install({ electrolytes: 0, smarts: 0 });
    const loop = getState();
    const cardWeek = { ...loop, cardWeek: newCardWeek(5) };
    const iq = 'footy IQ|IQ';
    // A building named with its price, then a stat it trains; the old XP bonus and its pairing.
    const trains = new RegExp(`\\(\\$[\\d,]+(?:, one only)?\\): (?:speed|strength|stamina|handling|kicking|${iq})\\b`, 'i');
    const claims = [trains, /\+\d+% XP/, /trains? (?:particular stats|25% harder)/, /Training boost/, /total cap \d+%/];
    for (const page of CLUB_PAGES) {
      const text = JSON.stringify(guidePageForCareer(page, loop).sections);
      for (const claim of claims) expect(text, `${page.id}: ${claim}`).not.toMatch(claim);
    }
    // What the buildings still do stays.
    const grounds = JSON.stringify(guidePageForCareer(CLUB_PAGES.find(p => p.id === 'grounds')!, loop).sections);
    expect(grounds).toMatch(/Physio Centre \(\$22,000\): injuries heal a week faster\. Medical Bay/);
    expect(grounds).toMatch(/Academy \(\$60,000\): more and better juniors each pre-season\. Scout Office/);
    expect(grounds).toMatch(/Coach’s Office \(\$30,000\) boosts morale and unlocks coach calls/);
    expect(grounds).toMatch(/Canteen \(\$12,000\): morale\. Sponsor Board/);
    expect(grounds).toMatch(/Grandstand \(one only\)/);
    // Card Week shows the authored XP bonuses, while the club loop describes drills.
    const section = (id: string, heading: string, state: GameState | null) =>
      (state ? guidePageForCareer(CLUB_PAGES.find(p => p.id === id)!, state) : CLUB_PAGES.find(p => p.id === id)!).sections.find(x => x.heading === heading)!;
    expect(section('grounds', 'What each one does', cardWeek).bullets).toEqual(section('grounds', 'What each one does', null).bullets);
    const development = section('squad', 'Player development', loop).bullets!;
    expect(development.join(' ')).toContain('Spend points myself');
    expect(development.join(' ')).toContain('Buildings give no XP bonus.');
    expect(section('squad', 'Player development', cardWeek).bullets).toEqual(section('squad', 'Player development', null).bullets);
    expect(JSON.stringify(section('grounds', 'What each one does', cardWeek))).toMatch(/Physio Centre \(\$22,000\): boosts XP/);
    expect(JSON.stringify(section('grounds', 'What each one does', cardWeek))).toMatch(/boosts XP and morale/);
  });
});

describe('Drill playback', () => {
  function runHotPotato(): string {
    install({ electrolytes: 8, smarts: 8 });
    const screen = openDrills();
    screen.querySelector('[data-drill="hotPotato"]')!.click();
    const player = screen.querySelectorAll('[data-drill-player]').find(n => !('data-drill-block' in n.attrs))!;
    player.click();
    screen.querySelector('[data-drills-run]')!.click();
    return player.attrs['data-drill-player']!;
  }

  it.each([
    'milkCrateMaxOut', 'stairwellOfRegret', 'pauseItThereGaz', 'puntItPastTheBins', 'iceBaths',
  ] as const satisfies readonly DrillId[])('runs %s in one tap with the selected squad and skips to their gains', id => {
    vi.useFakeTimers();
    install({ electrolytes: 24, smarts: 24 }, {
      facilities: [{ id: 'animation-facility', defId: drillDef(id)!.building, level: 1, x: 0, y: 0 }],
    });
    if (id === 'iceBaths') {
      setState({ squad: getState().squad.map((player, i) => i < 3 ? { ...player, injuredWeeks: 2 } : player) });
    }
    const screen = openDrillsScreen(undefined, id) as unknown as StubNode;
    const ids = screen.querySelectorAll('[data-drill-player]').filter(row => !('data-drill-block' in row.attrs))
      .slice(0, 3).map(row => row.attrs['data-drill-player']);
    expect(ids).toHaveLength(3);
    for (const playerId of ids) screen.querySelector('[data-drill-player="' + playerId + '"]')!.click();

    screen.querySelector('[data-drills-run]')!.click();

    const scene = body().querySelector('[data-drill-animation="' + id + '"]');
    expect(scene?.querySelectorAll('[data-drill-actor]').map(label => label.attrs['data-drill-actor'])).toEqual(ids);
    expect(body().querySelector('[data-drills-applied]')).toBeNull();
    scene!.querySelector('[data-drill-skip]')!.click();
    expect(body().querySelector('[data-drills-applied]')!.querySelectorAll('[data-drill-applied]')
      .map(row => row.attrs['data-drill-applied'])).toEqual(ids);
    vi.advanceTimersByTime(DRILL_DURATION_MS + 50);
    expect(body().querySelector('[data-drill-animation]')).toBeNull();
  });

  it('keeps the picks and shows the refusal if Run drill cannot save', () => {
    install({ electrolytes: 8, smarts: 8 });
    const screen = openDrills();
    screen.querySelector('[data-drill="hotPotato"]')!.click();
    const player = screen.querySelectorAll('[data-drill-player]').find(n => !('data-drill-block' in n.attrs))!;
    player.click();
    const write = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    screen.querySelector('[data-drills-run]')!.click();
    write.mockRestore();

    expect(screen.querySelector('[data-drills-status]')!.textContent).toBe('The drill could not be saved. Nothing was spent.');
    expect(getState().clubLoop.smarts).toBe(8);
    expect(body().querySelector('[data-drill-animation]')).toBeNull();
    const row = screen.querySelector('[data-drill-player="' + player.attrs['data-drill-player'] + '"]')!;
    expect(row.attrs['aria-checked']).toBe('true');
  });

  it('plays the solo Hot Potato scene once, then reveals the same player’s gain', () => {
    vi.useFakeTimers();
    const id = runHotPotato();
    const animation = body().querySelector('[data-drill-animation="hotPotato"]')!;
    expect(animation.querySelectorAll('[data-drill-actor]').map(n => n.attrs['data-drill-actor'])).toEqual([id]);
    vi.advanceTimersByTime(DRILL_DURATION_MS - 1);
    expect(body().querySelector('[data-drills-applied]')).toBeNull();
    vi.advanceTimersByTime(1);
    expect(body().querySelector('[data-drill-animation]')).toBeNull();
    expect(body().querySelector('[data-drills-applied]')!.querySelector('[data-drill-applied]')!.attrs['data-drill-applied']).toBe(id);
    expect(getState().clubLoop.smarts).toBe(4);
  });

  it('shows the drill gains immediately with reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    const id = runHotPotato();
    expect(body().querySelector('[data-drill-still="hotPotato"]')).not.toBeNull();
    expect(body().querySelector('[data-drill-animation]')).toBeNull();
    expect(body().querySelector('[data-drills-applied]')!.querySelector('[data-drill-applied]')!.attrs['data-drill-applied']).toBe(id);
  });

  it('does not reopen results after the animation dialog is dismissed', () => {
    vi.useFakeTimers();
    runHotPotato();
    expect(body().querySelector('[data-drill-animation]')).not.toBeNull();
    closeModal();
    vi.advanceTimersByTime(DRILL_DURATION_MS + 50);
    expect(body().querySelector('[data-drills-applied]')).toBeNull();
    expect(getState().clubLoop.smarts).toBe(4);
  });

  it('closes the animation when the Drills screen is closed', () => {
    vi.useFakeTimers();
    runHotPotato();
    expect(body().querySelector('[data-drill-animation]')).not.toBeNull();
    closeScreen();
    expect(Boolean(body().querySelector('[data-drill-animation]'))).toBe(false);
    vi.advanceTimersByTime(DRILL_DURATION_MS + 50);
    expect(body().querySelector('[data-drills-applied]')).toBeNull();
  });
});
