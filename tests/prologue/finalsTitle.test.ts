// Getting into the finals club and out the other end, from the title (#1321).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetDemo } from '../../src/commercial/demo';
import { __resetEntitlementService, getEntitlementService } from '../../src/commercial/entitlements';
import { __setCommercial } from '../../src/commercial/flags';
import { bus } from '../../src/core/events';
import { save } from '../../src/core/save';
import { getState, loadState, SAVE_VERSION } from '../../src/core/state';
import { careerNamespace, setCareerNamespace } from '../../src/core/storage/local';
import { FINALS_PREFIX, PROLOGUE_KEY, slotKey } from '../../src/core/storageKeys';
import { clearHeldWeek } from '../../src/core/time';
import { resetPrologueAndPurchase } from '../../src/labs/prologueMode';
import { openFinalsCareer } from '../../src/prologue/finalsTrial';
import { readPrologue, type Prologue } from '../../src/prologue/session';
import { controlledSportingInterval } from '../../src/qa/leagueCareer';
import { registerAllSystems } from '../../src/qa/soak';
import { showTitleFlow, type TitleChoice } from '../../src/ui/title';
import type { MemStorage } from '../commercial/memStorage';
import { StubNode, stubDocument } from '../ui/stubDom';
import { localStore } from './local';

let storage: MemStorage;
beforeEach(() => { bus.clear(); storage = localStore(); stubDocument(); });
afterEach(async () => {
  await vi.dynamicImportSettled();
  clearHeldWeek();
  setCareerNamespace(null);
  __setCommercial(null);
  __resetDemo();
  __resetEntitlementService();
  bus.clear();
  vi.unstubAllGlobals();
});

function title() {
  const root = new StubNode('div');
  const picked: { choice?: TitleChoice } = {};
  void showTitleFlow(root as unknown as HTMLElement).then(choice => { picked.choice = choice; });
  return { root, picked, tap: (attr: string) => root.querySelector(`[data-nrl-${attr}]`)!.click(), has: (sel: string) => !!root.querySelector(sel) };
}
const saved = (): Prologue => {
  const r = readPrologue();
  if (!r.ok || !r.run) throw new Error('no run');
  return r.run;
};
/** Start or continue from the title, then play the given results in the club and quit to the title. */
async function play(...wins: boolean[]) {
  const t = title();
  if (t.has('[data-nrl-prologue-entry]')) t.tap('prologue-entry');
  t.tap(t.has('[data-nrl-finals-again]') ? 'finals-again' : 'prologue-start');
  await vi.waitFor(() => expect(t.picked.choice).toBeTruthy());
  expect(t.picked.choice!.mode).toBe('finals');
  expect(careerNamespace()).toBe(FINALS_PREFIX);
  const club = await openFinalsCareer(t.picked.choice!.prologue!);
  if (!club.ok) throw new Error(club.message);
  loadState(club.state);
  bus.clear();
  registerAllSystems();
  for (const won of wins) controlledSportingInterval(won);
  save(getState());
  clearHeldWeek();
  setCareerNamespace(null);
}

describe('the finals from the title (#1321)', () => {
  it('starts, resumes and names where the coach is up to', async () => {
    const first = title();
    expect(first.has('[data-nrl-prologue-name]')).toBe(true);
    expect(first.root.querySelector('[data-nrl-prologue-start]')!.textContent).toContain('Play the semi');
    await play();
    expect(saved()).toMatchObject({ version: 2, choices: [], replay: false });
    expect(title().root.querySelector('.gf-kicker')!.textContent).toBe('Saved game  /  Semi-final');
    const { id } = saved();
    await play(true);
    expect(title().root.querySelector('.gf-kicker')!.textContent).toBe('Saved game  /  Grand Final');
    expect(saved().id).toBe(id);
  });

  it.each([true, false])('goes from the grand final to the ending and the licence, won=%s', async won => {
    await play(true, won);
    expect(saved().result).toBeUndefined();
    const t = title();
    await vi.dynamicImportSettled();
    expect(t.root.querySelector('[data-nrl-gf-result]')!.getAttribute('data-nrl-gf-result')).toBe(won ? 'champion' : 'sacked');
    expect(saved().result).toMatchObject({ won, scored: won ? 24 : 0 });
    t.tap('gf-board');
    expect(t.root.textContent).toContain('Big Kev’s Discount Caravans');
    expect(t.root.textContent).toContain(won ? 'car-park remote' : 'tipping spreadsheet');
    expect(t.root.textContent).not.toContain(won ? 'tipping spreadsheet' : 'car-park remote');
    // Closed before the call: the verdict and the board are still there to see.
    const back = title();
    if (back.has('[data-nrl-prologue-start]')) back.tap('prologue-start');
    await vi.dynamicImportSettled();
    back.tap('gf-board');
    back.tap('gf-answer');
    expect(back.root.textContent).toContain('one working floodlight');
    expect(back.has('.nrl-paywall')).toBe(false);
    back.tap('gf-licence');
    expect(saved().accepted).toBe(true);
    // Nothing was offered, charged or written to a career slot along the way.
    expect(back.has('.nrl-paywall')).toBe(false);
    expect(storage.getItem(slotKey(1))).toBeNull();
  });

  it('lets a lost semi stand, replays it as often as asked, or takes it to the ending', async () => {
    await play(false);
    const t = title();
    expect(t.root.querySelector('[data-nrl-finals-over]')!.getAttribute('data-nrl-finals-over')).toBe('semi');
    expect(saved().result).toBeUndefined();
    const { id } = saved();
    await play(false);
    expect(saved().id).not.toBe(id);
    const again = title();
    again.tap('finals-verdict');
    await vi.dynamicImportSettled();
    expect(saved().result).toMatchObject({ won: false, semi: true, opponent: 'Toowoomba Thunder' });
    expect(again.has('[data-nrl-gf-result]')).toBe(true);
    again.tap('gf-board');
    again.tap('gf-answer');
    expect(again.has('[data-nrl-gf-licence]')).toBe(true);
  });

  it('gives an owner an isolated replay that cannot claim a club', async () => {
    await getEntitlementService().purchase('standard');
    storage.setItem(PROLOGUE_KEY, JSON.stringify({ version: 1, id: 'c'.repeat(32), coachName: '', replay: true, choices: [0, 0, 0, 0, 0],
      result: { scored: 8, conceded: 4, won: true }, answered: true }));
    const t = title();
    expect(t.has('[data-nrl-start]')).toBe(true); // Straight to a new club: the trial is skippable.
    vi.stubGlobal('location', { hash: '#replay-prologue', pathname: '/', search: '' });
    vi.stubGlobal('history', { replaceState: () => {} });
    const replay = title();
    replay.tap('prologue-start');
    await vi.waitFor(() => expect(replay.picked.choice?.mode).toBe('finals'));
    setCareerNamespace(null);
    expect(saved()).toMatchObject({ version: 2, replay: true });
  });

  it('leaves a club from a newer version alone and asks for an update', async () => {
    await play();
    const key = FINALS_PREFIX + slotKey(1);
    const newer = JSON.stringify({ ...JSON.parse(storage.map.get(key)!), version: SAVE_VERSION + 1 });
    // A page drawn before the newer version saved: its Continue must not replace it either.
    const stale = title();
    if (stale.has('[data-nrl-prologue-entry]')) stale.tap('prologue-entry');
    storage.map.set(key, newer);
    const before = new Map(storage.map);
    stale.tap('prologue-start');
    const fresh = title();
    if (fresh.has('[data-nrl-prologue-entry]')) fresh.tap('prologue-entry');
    for (const t of [stale, fresh]) {
      expect(t.root.querySelector('.gf-error')!.textContent).toContain('Update the game');
      expect(t.has('[data-nrl-prologue-start]')).toBe(false);
      expect(t.picked.choice).toBeUndefined();
    }
    const run = saved();
    setCareerNamespace(FINALS_PREFIX);
    expect(await openFinalsCareer(run)).toMatchObject({ ok: false, message: expect.stringContaining('Update the game') });
    setCareerNamespace(null);
    expect(storage.map).toEqual(before);
  });

  it('says a club is damaged before it starts again, even if it broke after the page was drawn', async () => {
    await play();
    const { id } = saved();
    const t = title();
    if (t.has('[data-nrl-prologue-entry]')) t.tap('prologue-entry');
    expect(t.has('[data-nrl-finals-damaged]')).toBe(false);
    storage.map.set(FINALS_PREFIX + slotKey(1), '{');
    t.tap('prologue-start');
    expect(t.root.querySelector('.gf-pitch')!.textContent).toContain('damaged');
    expect(saved().id).toBe(id);
    expect(t.picked.choice).toBeUndefined();
    t.tap('prologue-start');
    await vi.waitFor(() => expect(t.picked.choice?.mode).toBe('finals'));
    setCareerNamespace(null);
    expect(saved().id).not.toBe(id);
  });

  it('starts again on a club that cannot be read, and Reset forgets it all but the careers', async () => {
    storage.setItem(slotKey(2), 'mine');
    await play();
    storage.map.set(FINALS_PREFIX + slotKey(1), '{');
    const { id } = saved();
    await play();
    expect(saved().id).not.toBe(id);
    resetPrologueAndPurchase({ probe: { held: false, parked: false, resumable: false, advancing: false, matchScene: false },
      save: () => true, storage, persist: () => true, forgetEntitlements: () => {}, reload: () => {} });
    expect([...storage.map.keys()].filter(k => k.startsWith(FINALS_PREFIX) || k === PROLOGUE_KEY)).toEqual([]);
    expect(storage.getItem(slotKey(2))).toBe('mine');
  });
});
