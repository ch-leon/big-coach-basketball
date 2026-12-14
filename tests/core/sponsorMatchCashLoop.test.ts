// Signed sponsors pay at each match, through the real League loop (#1020): a held (parked) match,
// a reload, and a settlement whose save failed and is retried never pay a sponsor twice.
// The unit rules are in tests/systems/sponsorMatchCash.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { installImportedSave, loadSlot, pendingLeagueSaveProblem, retryPendingLeagueSave } from '../../src/core/save';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, weekHeld } from '../../src/core/time';
import { addFacility } from '../../src/data/club';
import type { SponsorId } from '../../src/data/sponsors';
import { captureRenewalPreview, confirmRenewal } from '../../src/systems/sponsorCommit';
import { weeklyClubIncome } from '../../src/systems/clubLoop';
import { finishMatch, leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const THREE: SponsorId[] = ['dazzasUtes', 'wanderingDimSim', 'dummyHalfPizza'];

/** A League career with a level-1 Sponsor Board (three sign spaces) and these sponsors signed. */
async function careerWith(signed: SponsorId[]): Promise<void> {
  await leagueCareer(43);
  expect(addFacility('sponsorBoard', 0, 0, 1)).not.toBeNull();
  const s = getState();
  setState({ clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed, renewed: Object.fromEntries(signed.map(id => [id, s.season])) } } });
}
function isMatchWeek(): boolean {
  const s = getState(); const c = s.competitions!;
  const kind = c.calendar!.slots.find(sl => sl.id === s.week)!.kind;
  return kind === 'competition' && c.instances.some(i => i.season === s.season && i.fixtures.some(f => f.slot === s.week && (f.homeId === s.clubId || f.awayId === s.clubId)));
}
/** Settle slots until the next one holds a League match for the club. */
function toMatchWeek(): void { for (let n = 0; n < 12 && !isMatchWeek(); n++) playSlot(); expect(isMatchWeek()).toBe(true); }

/** The club's own match records: the AI clubs' matches are kept beside them. */
const mine = (s: GameState = getState()) => s.matchIncome.filter(r => r.fixture.homeId === s.clubId || r.fixture.awayId === s.clubId);
const named = (s: GameState = getState()) => mine(s).flatMap(r => r.receipt?.sponsors ?? []);
const sum = (p: { amount: number }[]) => p.reduce((t, x) => t + x.amount, 0);
/** The Sponsor Board's cash in the season's books, apart from the named sponsors. */
const boardCash = (s: GameState) => mine(s).reduce((t, r) => t + (r.receipt ? (r.fixture.homeId === s.clubId ? r.receipt.home.sponsor : r.receipt.away.sponsor) : 0), 0);
const sponsorLine = (s: GameState) => s.finance.find(b => b.season === s.season)!.sponsor;
/** What a 24–0 home win's finishMatch gives the player: the club's venue decides which sponsors pay. */
const owed = (s: GameState) => {
  const home = mine(s).find(r => r.receipt)!.fixture.homeId === s.clubId;
  return home ? [160, 320, 400] : [160];
};

describe('sponsor perks in the League loop (#1021)', () => {
  it('a settled week pays the pizza shop\'s 3 Protein with its cash and the Dim Sim\'s 2 Snags, once, and the squad is as it was', async () => {
    await careerWith(THREE);
    toMatchWeek();
    // The same week played twice from one saved state: once with the sponsors, once with none signed.
    const week = JSON.parse(JSON.stringify(getState())) as GameState;
    playSlot();
    const paid = getState();
    loadState({ ...week, clubLoop: { ...week.clubLoop, sponsors: { ...week.clubLoop.sponsors, signed: [], renewed: {} } } });
    playSlot();
    const plain = getState();
    const fed = named(paid).some(p => p.id === 'dummyHalfPizza') ? 3 : 0;
    expect(paid.clubLoop.electrolytes - plain.clubLoop.electrolytes).toBe(fed);
    expect(paid.clubLoop.snags - plain.clubLoop.snags).toBe(2);
    expect(paid.clubLoop.smarts).toBe(plain.clubLoop.smarts);
    // Prices and currency only: the same result, squad and dice either way.
    expect(paid.squad).toEqual(plain.squad);
    expect(paid.league.ladder).toEqual(plain.league.ladder);
    expect(paid.rngSeed).toBe(plain.rngSeed);
    // The week with nobody signed saved exactly what it holds.
    const saved = JSON.parse(bytes.get(slotKey(1))!) as GameState;
    expect(saved.clubLoop.electrolytes).toBe(plain.clubLoop.electrolytes);
  });

  it('the pizza shop feeds the club at every win across the weeks, and never twice for one match', async () => {
    await careerWith(THREE);
    const start = getState().clubLoop.electrolytes;
    let made = 0;
    for (let n = 0; n < 6; n++) {
      const before = getState();
      playSlot();
      made += getState().clubLoop.electrolytes - before.clubLoop.electrolytes;
    }
    const wins = named().filter(p => p.id === 'dummyHalfPizza').length;
    const s = getState();
    const none = { ...s, clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, signed: [], renewed: {} } } };
    expect(wins).toBeGreaterThan(0);
    expect(s.clubLoop.electrolytes - start).toBe(made);
    // Six weeks of what the buildings make, plus 3 for each win the pizza shop paid.
    expect(made).toBe(3 * wins + 6 * weeklyClubIncome(none).total.electrolytes);
  });
});

describe('named sponsors in the League loop', () => {
  it('pay at the first match, once, and the season books hold the cash', async () => {
    await careerWith(THREE);
    toMatchWeek();
    playSlot();
    const s = getState();
    expect(named(s).map(p => p.amount)).toEqual(owed(s));
    expect(sponsorLine(s)).toBe(boardCash(s) + sum(named(s)));
    // The next slot settles without paying the same match again.
    const before = sum(named(s));
    playSlot();
    expect(sum(named(getState()).slice(0, owed(s).length))).toBe(before);
  });

  it('give a career with no sponsors the cash it had, and add exactly their pay when signed', async () => {
    await careerWith(THREE);
    toMatchWeek();
    // The same week played twice from one saved state: once with the sponsors, once with none signed.
    const week = JSON.parse(JSON.stringify(getState())) as GameState;
    const before = week.money;
    playSlot();
    const paid = getState();
    expect(named(paid).length).toBeGreaterThan(0);
    loadState({ ...week, clubLoop: { ...week.clubLoop, sponsors: { ...week.clubLoop.sponsors, signed: [], renewed: {} } } });
    playSlot();
    const plain = getState();
    expect(named(plain)).toEqual([]);
    expect(mine(plain).every(r => !('sponsors' in r) && !('sponsors' in (r.receipt ?? {})))).toBe(true);
    expect(plain.money - before).toBeGreaterThan(0);
    expect(paid.money - plain.money).toBe(sum(named(paid)));
    expect(sponsorLine(paid) - sponsorLine(plain)).toBe(sum(named(paid)));
  });
});

describe('nothing pays twice', () => {
  it('a held match pays nothing until it finishes, a reload replays it, and it pays once', async () => {
    await careerWith(THREE);
    toMatchWeek();
    const start = getState().money;
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    // The kick-off promise is recorded, and nothing is paid while it is held.
    const records = mine();
    expect(records[records.length - 1]!.sponsors).toEqual(THREE);
    expect(getState().money).toBe(start);
    expect(named()).toEqual([]);
    // Parked: the app closes mid-match and the slot reloads at the week's start, with no promise and no cash.
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the career');
    expect(reloaded.state.matchIncome.every(r => !r.sponsors?.length || r.receipt)).toBe(true);
    loadState(reloaded.state);
    match = undefined;
    advanceWeek();
    off();
    finishMatch(match!);
    const s = getState();
    expect(named(s).map(p => p.amount)).toEqual(owed(s));
    expect(sponsorLine(s)).toBe(boardCash(s) + sum(named(s)));
    // The saved slot holds the same receipt.
    const saved = JSON.parse(bytes.get(slotKey(1))!) as GameState;
    expect(named(saved)).toEqual(named(s));
  });

  it('a settlement whose save failed is retried without paying again; a reload of the old slot pays it once', async () => {
    await careerWith(THREE);
    toMatchWeek();
    const key = slotKey(1);
    const before = bytes.get(key)!;
    let fail = true;
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (fail && k === key) throw new Error('quota'); bytes.set(k, v); });
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    off();
    finishMatch(match!);
    expect(pendingLeagueSaveProblem()).not.toBeNull();
    const paid = named();
    expect(paid.map(p => p.amount)).toEqual(owed(getState()));
    expect(bytes.get(key)).toBe(before);
    fail = false;
    expect(retryPendingLeagueSave()).toBeNull();
    expect(named()).toEqual(paid);
    expect(named(JSON.parse(bytes.get(key)!) as GameState)).toEqual(paid);
    const cash = getState().money;
    // Had the app closed before the retry, the slot would hold the old week: the match pays then, once.
    expect(installImportedSave(before, 1).ok).toBe(true);
    const old = loadSlot(1);
    if (old.status !== 'ok') throw Error('expected the career');
    loadState(old.state);
    expect(named()).toEqual([]);
    playSlot();
    expect(named()).toEqual(paid);
    expect(getState().money).toBe(cash);
  });
});

it('keeps old receipts valid, omits lapsed deals and resumes without back pay', async () => {
  await careerWith(THREE);
  toMatchWeek();
  playSlot();
  const s = getState();
  const original = named(s);
  expect(original.length).toBeGreaterThan(0);
  setState({ clubLoop: { ...s.clubLoop, snags: 200, sponsors: { ...s.clubLoop.sponsors, renewed: {} } } });
  expect(weeklyClubIncome(getState()).sponsors.snags).toBe(0);
  toMatchWeek();
  playSlot();
  expect(mine().slice(-1)[0]?.sponsors).toBeUndefined();
  expect(named()).toEqual(original);
  expect(loadSlot(1).status).toBe('ok');
  const result = captureRenewalPreview('all');
  if (!result.ok) throw Error(result.message);
  expect(result.preview.price).toBe(40);
  expect(confirmRenewal(result.preview).ok).toBe(true);
  expect(confirmRenewal(result.preview).ok).toBe(false);
  expect(getState().clubLoop.snags).toBe(result.preview.snagsAfter);
  expect(weeklyClubIncome(getState()).sponsors.snags).toBe(2);
  expect(named()).toEqual(original);
  toMatchWeek();
  playSlot();
  expect(named().length).toBeGreaterThan(original.length);
  expect(loadSlot(1).status).toBe('ok');
});
