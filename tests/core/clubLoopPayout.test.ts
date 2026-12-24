// The club loop's weekly payout as League slots settle (#965): trial, rest and
// bye slots, fast-forward, a failed settlement, a held (parked) match, a failed
// save and its retry, a reload, the final slot, the season rollover, building
// between slots, and no back-pay.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { installImportedSave, loadSlot, pendingLeagueSaveProblem, retryPendingLeagueSave } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { createNewGame, getState, loadState, openGear, openMissions, openOutreach, openSponsors, openSupporters, setState, type ClubLoopState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, advanceWeeks, failedIntervalProblem, registerTickHook, TICK_ORDER, unregisterTickHook, weekHeld } from '../../src/core/time';
import { addFacility } from '../../src/data/club';
import { entrySnapshots } from '../data/leagueCareerFixtures';
import { competitions, progress, profile, clubIds } from '../data/leagueCareerFixtures';
import { leagueEntryReceiptId } from '../../src/data/leagueCareer';
import { campMatchesLeft } from '../../src/systems/campWeek';
import { renewalsDue } from '../../src/systems/sponsors';
import { freshCapAccount } from '../../src/systems/cap';
import { competitionLadder } from '../../src/systems/competitionCalendar';
import { registerAllSystems } from '../../src/qa/soak';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { supporterSnags } from '../../src/systems/clubLoop';
import { supporterCount } from '../../src/systems/supporters';
import { finishMatch, leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { isolateMiniatureLeagueProgression } from '../helpers/miniatureLeague';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
// startLeagueCareer writes the player's own slot (no developer namespace), as clubLoopSave.test.ts does.
beforeEach(() => setCareerNamespace(null));

const saved = (): GameState => JSON.parse(bytes.get(slotKey(1))!) as GameState;
const loop = (): ClubLoopState => getState().clubLoop;
const elapsed = (): number => getState().competitions!.calendar!.elapsedIntervals;
/** Stage 3a's parts (#992), Stage 4's kit bag (#1006) and Stage 3b's sponsors (#1017), untouched by the payout. */
const stage3a = { missions: openMissions(), recruitRefresh: { season: 1, used: 0 }, gear: openGear(1), sponsors: openSponsors(), camp: { season: 1, used: 0, startedAt: null },
  supporters: openSupporters(), outreach: openOutreach() };
/** What the player has in slot `id` this season: a trial, a rest, a bye, or a League match. */
function slotKind(id: number): 'trial' | 'rest' | 'bye' | 'match' {
  const s = getState(); const c = s.competitions!;
  const kind = c.calendar!.slots.find(sl => sl.id === id)!.kind;
  if (kind === 'preseason') return 'trial';
  if (kind === 'rest') return 'rest';
  return c.instances.some(i => i.season === s.season && i.fixtures.some(f => f.slot === id && (f.homeId === s.clubId || f.awayId === s.clubId))) ? 'match' : 'bye';
}

/** A fresh League career with a level-1 Paddock (4 Protein), Film Room (4 Electrolytes) and Canteen (4 Snags), at 1,200 supporters. */
async function builtCareer(): Promise<void> {
  await leagueCareer(43);
  expect(addFacility('trainingPaddock', 0, 0, 1)).not.toBeNull();
  expect(addFacility('videoRoom', 3, 0, 1)).not.toBeNull();
  expect(addFacility('canteen', 6, 0, 1)).not.toBeNull();
  expect(loop()).toEqual({ electrolytes: 0, smarts: 0, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 0 }, ...stage3a });
}

/** A level-1 Canteen (4) and 1 Snag for every 400 supporters (#986); reputation only moves at the season close. */
const paidFor = (slots: number) => ({ electrolytes: 4 * slots, smarts: 4 * slots, snags: (4 + supporterSnags(getState().reputation)) * slots });

describe('each settled League slot pays once', () => {
  it('trial, rest and bye slots pay like match slots, and each saves with its marker', async () => {
    await builtCareer();
    const kinds = new Set<string>();
    let snags = 0;
    let derby = 0;
    for (let n = 1; n <= 7; n++) {
      kinds.add(slotKind(getState().week));
      playSlot();
      // A result can move reputation before the slot pays, so each slot's Snags read the count it settled at.
      snags += 4 + supporterSnags(getState().reputation);
      // A league win counts toward the pizza quest (#1018), with the result and not with the payout.
      // The count only climbs, and stops at the quest's target of 3.
      expect(loop().sponsors.quests.winDerby).toBeGreaterThanOrEqual(derby);
      expect(loop().sponsors.quests.winDerby).toBeLessThanOrEqual(3);
      derby = loop().sponsors.quests.winDerby;
      const sponsors = { ...stage3a.sponsors, quests: { ...stage3a.sponsors.quests, winDerby: loop().sponsors.quests.winDerby } };
      expect(loop()).toEqual({ ...paidFor(n), snags, lastPaidSlot: { season: 1, elapsedIntervals: n }, ...stage3a, sponsors });
      expect(saved().clubLoop).toEqual(loop());
    }
    expect([...kinds].sort()).toEqual(['bye', 'match', 'rest', 'trial']);
  });

  it('announces the actual producers and other income after the balances have settled', async () => {
    await builtCareer();
    const payouts: Events['clubLoop:paid'][] = [];
    const off = bus.on('clubLoop:paid', payment => {
      expect(loop()).toMatchObject(payment.total);
      payouts.push(payment);
    });
    try { playSlot(); } finally { off(); }
    expect(payouts).toHaveLength(1);
    expect(payouts[0]).toMatchObject({
      facilities: [
        { currency: 'electrolytes', amount: 4 },
        { currency: 'smarts', amount: 4 },
        { currency: 'snags', amount: 4 },
      ],
      other: { electrolytes: 0, smarts: 0, snags: supporterSnags(getState().reputation) },
      total: paidFor(1),
    });
  });

  it('fast-forward pays every slot it settles, once', async () => {
    await builtCareer();
    const snagsAt: number[] = [];
    const hook = (): void => { snagsAt.push(supporterSnags(getState().reputation)); };
    bus.on('week:advanced', hook);
    try { advanceWeeks(4); } finally { bus.off('week:advanced', hook); }
    expect(elapsed()).toBe(4);
    expect(snagsAt).toHaveLength(4);
    expect(loop()).toEqual({ ...paidFor(4), snags: snagsAt.reduce((n, s) => n + 4 + s, 0), lastPaidSlot: { season: 1, elapsedIntervals: 4 }, ...stage3a });
    expect(saved().clubLoop).toEqual(loop());
  }, 120_000);

  it('building or upgrading changes the next payout, not the one already paid', async () => {
    await builtCareer();
    playSlot();
    const paddock = getState().facilities.find(f => f.defId === 'trainingPaddock')!;
    setState({ facilities: getState().facilities.map(f => f === paddock ? { ...f, level: 2 as const } : f) });
    expect(addFacility('weightsRoom', 9, 0, 1)).not.toBeNull();
    expect(loop()).toMatchObject(paidFor(1));
    playSlot();
    expect(loop()).toMatchObject({ electrolytes: 4 + 5 + 4, smarts: 8 });
  });

  it('pays nothing earlier than the slot that settled (no back-pay)', async () => {
    await builtCareer();
    playSlot(); playSlot();
    setState({ clubLoop: { electrolytes: 0, smarts: 0, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 0 }, ...stage3a } });
    playSlot();
    expect(loop()).toEqual({ ...paidFor(1), lastPaidSlot: { season: 1, elapsedIntervals: 3 }, ...stage3a });
  });
});

describe('nothing pays twice', () => {
  it('a held match pays nothing until it finishes, a blocked advance pays nothing, and a reload replays the slot once', async () => {
    await builtCareer();
    expect(slotKind(1)).toBe('trial');
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    expect(weekHeld()).toBe(true);
    expect(loop()).toMatchObject(paidFor(0));
    advanceWeek(); advanceWeeks(3);
    expect(loop()).toMatchObject(paidFor(0));
    expect(elapsed()).toBe(0);
    // Parked: the app closes mid-match and the slot reloads at the week's start, unpaid.
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the career');
    expect(reloaded.state.clubLoop).toMatchObject(paidFor(0));
    loadState(reloaded.state);
    match = undefined;
    advanceWeek();
    off();
    finishMatch(match!);
    expect(loop()).toEqual({ ...paidFor(1), lastPaidSlot: { season: 1, elapsedIntervals: 1 }, ...stage3a });
    advanceWeek();
    expect(loop()).toMatchObject(paidFor(2));
  });

  it('a failed settlement pays nothing, and the reloaded slot pays once', async () => {
    await builtCareer();
    playSlot();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    registerTickHook('boom', TICK_ORDER.ladder, () => { throw new Error('boom'); }, { trials: true });
    advanceWeek();
    expect(failedIntervalProblem()).not.toBeNull();
    expect(loop()).toMatchObject(paidFor(1));
    advanceWeek(); advanceWeeks(2);
    expect(loop()).toMatchObject(paidFor(1));
    unregisterTickHook('boom');
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the career');
    loadState(reloaded.state);
    playSlot();
    expect(loop()).toEqual({ ...paidFor(2), lastPaidSlot: { season: 1, elapsedIntervals: 2 }, ...stage3a });
  });

  it('a settlement whose save failed is retried without paying again; a reload of the old slot pays it once', async () => {
    await builtCareer();
    playSlot();
    const key = slotKey(1);
    const before = bytes.get(key)!;
    let fail = true;
    // The test storage is the global one (installCupTestHooks): its slot write fails until `fail` clears.
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (fail && k === key) throw new Error('quota'); bytes.set(k, v); });
    advanceWeek();
    expect(pendingLeagueSaveProblem()).not.toBeNull();
    expect(loop()).toMatchObject(paidFor(2));
    expect(bytes.get(key)).toBe(before);
    advanceWeek();
    expect(loop()).toMatchObject(paidFor(2));
    expect(elapsed()).toBe(2);
    fail = false;
    expect(retryPendingLeagueSave()).toBeNull();
    expect(loop()).toMatchObject(paidFor(2));
    expect(saved().clubLoop).toEqual(loop());
    // Had the app closed before the retry, the slot would hold the old week: it pays that slot once.
    expect(installImportedSave(before, 1).ok).toBe(true);
    const old = loadSlot(1);
    if (old.status !== 'ok') throw Error('expected the career');
    loadState(old.state);
    expect(loop()).toMatchObject(paidFor(1));
    playSlot();
    expect(loop()).toEqual({ ...paidFor(2), lastPaidSlot: { season: 1, elapsedIntervals: 2 }, ...stage3a });
  });
});

describe('the end of the season', () => {
  /** The miniature League at its final slot (slot 5 of 5), every result in, a Paddock built. */
  function finalSlot(): GameState {
    isolateMiniatureLeagueProgression();
    setCareerNamespace(DEV_TEST_PREFIX);
    createNewGame('League close', 573);
    const s = getState(); const c = competitions();
    c.calendar!.status = 'active'; c.calendar!.elapsedIntervals = 4;
    c.leagueCareer = { ...progress(), phase: 'active', accepted: { season: 1, startInterval: 0, leagueId: profile.startingDivisionId,
      ...entrySnapshots(c, 1, profile.startingDivisionId), receiptId: leagueEntryReceiptId(profile.id, 1, 'player', profile.startingDivisionId),
      allocationPolicy: 'adjacent-vacancy-v1', movements: [] } };
    return { ...s, week: 5, preseason: 0 as const, competitions: c,
      facilities: [{ id: 'p', defId: 'trainingPaddock', level: 2, x: 0, y: 0 }],
      clubLoop: { electrolytes: 1, smarts: 0, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 4 }, ...stage3a },
      league: { fixtures: [], ladder: competitionLadder(c.instances[0]!),
        clubs: clubIds.map(id => ({ id, name: id, colors: ['#000000', '#ffffff'] as [string, string], strength: 44,
          ...(id === 'player' ? {} : { squad: [], cash: 60000, capAccount: freshCapAccount('local') }) })) },
      objectives: [{ id: 's1-finals', kind: 'finals' as const, text: 'Finish first', target: 1, status: 'pending' as const }] };
  }

  it('the final slot pays as the season closes, and the closed season saves and validates with it', () => {
    setState(finalSlot());
    advanceWeek();
    const closed = getState();
    expect(closed.competitions!.leagueCareer!.phase).toBe('next-season-choice');
    // The slot pays at 1,200 supporters (3 Snags); the close lifts the count past 1,500,
    // so the check after the close marks Regulars and Standing Room Only (20 + 20, #986).
    expect(supporterCount(closed.reputation)).toBeGreaterThanOrEqual(1500);
    expect(supporterCount(closed.reputation)).toBeLessThan(1800);
    expect(closed.clubLoop).toEqual({ electrolytes: 1 + 5, smarts: 0, snags: 3 + 20 + 20, lastPaidSlot: { season: 1, elapsedIntervals: 5 }, ...stage3a,
      gear: { ...stage3a.gear, owned: [
        { gearId: 'goldLaces', source: 'minorPremiership', season: 1, elapsedIntervals: 4 },
        { gearId: 'scrumCap', source: 'leagueTitle', season: 1, elapsedIntervals: 4 },
      ] },
      supporters: { ...stage3a.supporters, reached: ['regulars', 'standingRoom'] } });
    expect(closed.competitions!.calendar!.elapsedIntervals).toBe(5);
    expect(validateInput(closed as never)).toBeNull();
    // Waiting for next season's choice: no slot settles, nothing pays.
    advanceWeek(); advanceWeeks(3);
    expect(getState()).toBe(closed);
  });

  it('announces outstanding renewals at entry and carries remaining camp games into the new league', () => {
    const fixture = readFileSync(new URL('../fixtures/saves/league-career/next-season-choice.json', import.meta.url), 'utf8');
    const installed = installImportedSave(fixture, 1);
    if (!installed.ok) throw Error(installed.message);
    const s = installed.state;
    const season = s.season;
    const campFrom = (elapsedIntervals: number): GameState => ({ ...s, clubLoop: { ...s.clubLoop,
      sponsors: { ...s.clubLoop.sponsors, signed: ['dazzasUtes'], renewed: { dazzasUtes: season } },
      camp: { season, used: 2, startedAt: { season, elapsedIntervals } } } });
    // The camp that started late enough in the season to have a game left over.
    let from = s.competitions!.calendar!.elapsedIntervals;
    while (from > 0 && campMatchesLeft(campFrom(from)) > 1) from--;
    loadState(campFrom(from));
    const left = campMatchesLeft(getState());
    expect(left).toBe(1);
    const notices: string[] = [];
    bus.on('ui:notify', notice => notices.push(notice.text));
    const quote = previewLeagueEntry(getState(), s.competitions!.leagueCareer!.access[0]!.leagueId);
    if (!quote.ok) throw Error(quote.message);
    const result = confirmLeagueEntry(quote.preview);
    if (!result.ok) throw Error(result.message);
    expect(renewalsDue(getState())).toEqual(['dazzasUtes']);
    expect(notices.filter(n => n === 'Sponsor deals are up for renewal.')).toHaveLength(1);
    expect(campMatchesLeft(getState())).toBe(left);
    registerAllSystems();
    for (let week = 1; week <= 5; week++) playSlot();
    expect(campMatchesLeft(getState())).toBe(left - 1);
  });

  it('a slot of the new season pays after the rollover', async () => {
    const fixture = readFileSync(new URL('../fixtures/saves/league-career/next-season-choice.json', import.meta.url), 'utf8');
    const installed = installImportedSave(fixture, 1);
    if (!installed.ok) throw Error(installed.message);
    const s = installed.state;
    // One level-1 Paddock and no other Protein maker: 4 a slot.
    loadState({ ...s, facilities: [...s.facilities.filter(f => !['trainingPaddock', 'weightsRoom', 'teamGym'].includes(f.defId)),
      { id: 'loop-paddock', defId: 'trainingPaddock', level: 1, x: 0, y: 0 }] });
    const marker = getState().clubLoop.lastPaidSlot;
    expect(marker).toEqual({ season: s.season, elapsedIntervals: elapsed() });
    const preview = previewLeagueEntry(getState(), getState().competitions!.leagueCareer!.access[0]!.leagueId);
    if (!preview.ok) throw Error(preview.message);
    const entered = confirmLeagueEntry(preview.preview);
    if (!entered.ok) throw Error(entered.message);
    expect(getState().season).toBe(s.season + 1);
    expect(loop().lastPaidSlot).toEqual(marker);
    registerAllSystems();
    const before = loop().electrolytes;
    playSlot();
    expect(loop()).toMatchObject({ electrolytes: before + 4, lastPaidSlot: { season: s.season + 1, elapsedIntervals: marker.elapsedIntervals + 1 } });
  });
});
