// Mission offers as League slots settle (#996, docs/specs/club-loop-stage-3a.md: How
// a mission turns up): a played season, the long-injury trigger, lapsing with a News
// line, the same offers however the weeks are played or reloaded, the closing
// reminder in a run, and a season that closes with an offer open.
import { beforeEach, describe, expect, it } from 'vitest';
import { advanceUntil } from '../../src/core/advance';
import { bus, type Events } from '../../src/core/events';
import { loadSlot } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState, type MissionOffer } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, advanceWeeks, failedIntervalProblem, registerTickHook, TICK_ORDER, unregisterTickHook, weekHeld } from '../../src/core/time';
import { addFacility } from '../../src/data/club';
import { MISSION_OFFER_RULES, MISSIONS, type MissionId } from '../../src/data/missions';
import { closingEventOpportunities } from '../../src/systems/eventOpportunities';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { missionOfferRoll } from '../../src/systems/missionOffers';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
// startLeagueCareer writes the player's own slot (no developer namespace), as clubLoopPayout.test.ts does.
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const offers = (): MissionOffer[] => getState().clubLoop.missions.offers;
const count = (): number => getState().competitions!.calendar!.elapsedIntervals;
const active = (): boolean => getState().competitions!.leagueCareer!.phase === 'active';
const saved = (): GameState => JSON.parse(bytes.get(slotKey(1))!) as GameState;

/** A career with a Scout Office placed (`scout`), or none. */
async function career(seed: number, scout: boolean): Promise<void> {
  await leagueCareer(seed);
  setState({ facilities: getState().facilities.filter(f => f.defId !== 'scoutOffice') });
  if (scout) expect(addFacility('scoutOffice', 9, 0, 1)).not.toBeNull();
}

/** Every News line and toast the missions post, stamped with the week it lands in. */
function newsLog(): { lines: string[]; off: () => void } {
  const lines: string[] = [];
  const names = Object.values(MISSIONS).map(m => m.name);
  const off = bus.on('ui:notify', n => { if (names.some(name => n.text.startsWith(name))) lines.push(`W${getState().week}: ${n.text}`); });
  return { lines, off };
}

/** Settle one slot as a watched match ends, or a skipped one: full time with this score and no injuries. */
function playSlotEnding(homeScore: number, awayScore: number): void {
  const before = count();
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  if (match) bus.emit('match:finished', { fixture: match.fixture, result: { homeScore, awayScore, events: [], injuries: [],
    weather: 'clear', momentumTimeline: [], stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } } });
  expect(failedIntervalProblem()).toBeNull();
  expect(weekHeld()).toBe(false);
  expect(count()).toBe(before + 1);
}

/** The offers and the marks they leave, for comparing two ways of playing the same weeks. */
const missions = () => clone(getState().clubLoop.missions);

describe('over a played season', () => {
  it('a club with no Scout Office is offered the Roundabout and never the Bush Bus, each by the rules', async () => {
    await career(42, false);
    const seen: { missionId: MissionId; week: number; offeredAt: number; lapsesAfter: number }[] = [];
    let open = new Map<string, number>();
    for (let guard = 0; active() && guard < 60; guard++) {
      playSlot();
      const now = count();
      const next = new Map<string, number>();
      for (const o of offers()) {
        const key = `${o.missionId}:${o.offeredAt}`;
        next.set(key, getState().week);
        if (!open.has(key)) seen.push({ missionId: o.missionId, week: getState().week, offeredAt: o.offeredAt, lapsesAfter: o.lapsesAfter });
        // Open three weeks at most: the week it turned up and the next two.
        expect(now - o.offeredAt).toBeLessThanOrEqual(2);
        expect(getState().week).toBeGreaterThanOrEqual(5);
        expect(getState().week).toBeLessThanOrEqual(23);
      }
      open = next;
    }
    expect(active()).toBe(false);
    expect(seen.some(o => o.missionId === 'roundabout')).toBe(true);
    expect(seen.some(o => o.missionId === 'bushBus')).toBe(false);
    // Not within four weeks of the last one.
    const weeks = seen.filter(o => o.missionId === 'roundabout').map(o => o.offeredAt);
    for (let i = 1; i < weeks.length; i++) expect(weeks[i]! - weeks[i - 1]!).toBeGreaterThanOrEqual(MISSION_OFFER_RULES.roundabout.gapWeeks);
    // Kev's Specialist Session (#1583) is random too, with its own gap.
    const kev = seen.filter(o => o.missionId === 'kevSession').map(o => o.offeredAt);
    for (let i = 1; i < kev.length; i++) expect(kev[i]! - kev[i - 1]!).toBeGreaterThanOrEqual(MISSION_OFFER_RULES.kevSession.gapWeeks);
    // The season closes with nothing on offer, and saves.
    expect(offers()).toEqual([]);
    expect(validateInput(getState() as never, getState().version)).toBeNull();
  }, 30_000);
});

describe('the long-injury trigger', () => {
  it('a three-week injury puts the Bush Bus on offer the week it happens, and not again within six weeks', async () => {
    await career(42, true);
    const seed = getState().competitions!.leagueCareer!.scheduleSeed;
    while (getState().week < 6) playSlot();
    // A week the dice alone would not offer the Bush Bus: the injury is what does it.
    for (let g = 0; missionOfferRoll(seed, getState().season, getState().week + 1, 'bushBus') < MISSION_OFFER_RULES.bushBus.chance; g++) { expect(g).toBeLessThan(6); playSlot(); }
    const W = getState().week;
    expect(W).toBeLessThanOrEqual(12);
    const clean = { ...getState().clubLoop.missions, offers: offers().filter(o => o.missionId !== 'bushBus'), lastOffered: {} };
    setState({ clubLoop: { ...getState().clubLoop, missions: clean } });
    // A control: the same week with nobody hurt offers no Bush Bus.
    const before = clone(getState());
    playSlot();
    expect(offers().some(o => o.missionId === 'bushBus')).toBe(false);
    loadState(before);

    let hurt = false;
    registerTickHook('test-long-injury', TICK_ORDER.match + 1, () => {
      if (!hurt) return;
      const s = getState();
      const victim = s.squad.find(p => p.injuredWeeks === 0)!;
      setState({ squad: s.squad.map(p => p === victim ? { ...p, injuredWeeks: 3 } : p) });
    }, { trials: true });
    const { lines, off } = newsLog();
    hurt = true;
    playSlot();
    const bushBus = (): MissionOffer[] => offers().filter(o => o.missionId === 'bushBus');
    const first = { missionId: 'bushBus', offeredAt: W, lapsesAfter: W + 2, why: 'longInjury' };
    expect(bushBus()).toEqual([first]);
    expect(getState().week).toBe(W + 1);
    expect(lines).toContain(`W${W + 1}: Two Weeks on the Bush Bus: A bush club heard we're short. They'll put one of ours on the bus for a fortnight and reckon he won't come home alone. Take it by Week ${W + 3}.`);
    // Another long injury every week: the same offer, then lapsed, and nothing new within six weeks.
    for (let k = 1; k <= 5; k++) {
      playSlot();
      expect(bushBus()).toEqual(k < 3 ? [first] : []);
    }
    expect(lines.filter(l => l.includes(`Two Weeks on the Bush Bus, offered in Week ${W + 1}, has lapsed`))).toHaveLength(1);
    playSlot();
    expect(count()).toBe(W + 6);
    expect(bushBus()).toEqual([{ missionId: 'bushBus', offeredAt: W + 6, lapsesAfter: W + 8, why: 'longInjury' }]);
    off();
    unregisterTickHook('test-long-injury');
  });
});

describe('lapsing', () => {
  it('an offer not taken is gone after its third week, with a News line', async () => {
    await career(42, false);
    for (let g = 0; !offers().some(o => o.missionId === 'roundabout'); g++) { expect(g).toBeLessThan(20); playSlot(); }
    const offer = offers().find(o => o.missionId === 'roundabout')!;
    const offeredIn = getState().week;
    expect(offer.lapsesAfter).toBe(offer.offeredAt + 2);
    const { lines, off } = newsLog();
    playSlot(); playSlot();
    expect(offers()).toContainEqual(offer);
    expect(lines).toEqual([]);
    playSlot();
    expect(offers()).not.toContainEqual(offer);
    expect(lines).toEqual([`W${getState().week}: Open the New Roundabout, offered in Week ${offeredIn}, has lapsed. The roundabout opened itself. Nobody noticed.`]);
    expect(saved().clubLoop).toEqual(getState().clubLoop);
    off();
  });
});

describe('the same offers however the weeks are played', () => {
  const WEEKS = 16;

  /** Weeks 1 to WEEKS played one way: the offers left and every News line on the way. */
  async function played(scout: boolean, play: () => Promise<void>): Promise<{ missions: ReturnType<typeof missions>; lines: string[] }> {
    // Seed 43's dice roll the Bush Bus in Weeks 5, 7 and 10, so the Scout Office runs cover both missions.
    await career(scout ? 43 : 42, scout);
    const { lines, off } = newsLog();
    await play();
    off();
    expect(getState().week).toBe(WEEKS + 1);
    return { missions: missions(), lines };
  }
  const watch = async (): Promise<void> => { while (getState().week <= WEEKS) playSlotEnding(24, 0); };

  type Played = Awaited<ReturnType<typeof played>>;
  const runs: Record<string, Played> = {};
  // One career per test (a career can't be started twice in one): each plays the same weeks one way.
  it('watched: every match played to full time', async () => {
    runs.watched = await played(false, watch);
    expect(runs.watched.lines.length).toBeGreaterThan(1);
    expect(runs.watched.missions.lastOffered.roundabout).toBeDefined();
  });
  it('skipped to full time: a different result each week', async () => {
    runs.skipped = await played(false, async () => { while (getState().week <= WEEKS) playSlotEnding(6, 30); });
  });
  it('fast-forwarded: every match simulated', async () => {
    runs.fastForward = await played(false, async () => { advanceWeeks(WEEKS); });
  }, 30_000);
  it('the advance run, carrying on past each reminder', async () => {
    runs.run = await played(false, async () => {
      const ack = new Set<string>();
      for (let guard = 0; getState().week <= WEEKS && guard < 80; guard++) {
        const r = await advanceUntil({ kind: 'weeks', weeks: WEEKS + 1 - getState().week }, async () => {}, ack);
        if (r.stop.kind === 'event-deadline') closingEventOpportunities(getState(), 1, ack).forEach(e => ack.add(e.key));
        else if (r.weeksPlayed === 0) throw Error(`the run stopped: ${r.stop.text}`);
      }
    });
  }, 30_000);
  it('reloaded from the save halfway', async () => {
    runs.reloaded = await played(false, async () => {
      while (getState().week <= 9) playSlotEnding(24, 0);
      const reloaded = loadSlot(1);
      if (reloaded.status !== 'ok') throw Error('expected the career');
      loadState(reloaded.state);
      await watch();
    });
  });
  it('watching, skipping, fast-forwarding, the advance run and a reload give the same offers', () => {
    expect(Object.keys(runs).sort()).toEqual(['fastForward', 'reloaded', 'run', 'skipped', 'watched']);
    for (const way of ['skipped', 'fastForward', 'run', 'reloaded']) expect(runs[way]).toEqual(runs.watched);
  });

  it('with a Scout Office: played straight through', async () => {
    runs.scout = await played(true, watch);
    expect(runs.scout.lines.some(l => l.includes('Two Weeks on the Bush Bus'))).toBe(true);
  });
  it('with a Scout Office, a reload gives the same offers as playing straight through', async () => {
    expect(await played(true, async () => {
      while (getState().week <= 11) playSlotEnding(24, 0);
      const reloaded = loadSlot(1);
      if (reloaded.status !== 'ok') throw Error('expected the career');
      expect(reloaded.state.clubLoop.missions).toEqual(getState().clubLoop.missions);
      loadState(reloaded.state);
      await watch();
    })).toEqual(runs.scout);
  });
});

describe('the closing reminder in a run', () => {
  it('an advance that would let an offer lapse stops once; carrying on lets it lapse', async () => {
    await career(42, false);
    for (let g = 0; !offers().some(o => o.missionId === 'roundabout'); g++) { expect(g).toBeLessThan(20); playSlot(); }
    playSlot(); playSlot();
    const offer = offers().find(o => o.missionId === 'roundabout')!;
    expect(count()).toBe(offer.lapsesAfter);
    const before = JSON.stringify(getState());
    const stopped = await advanceUntil({ kind: 'weeks', weeks: 2 }, async () => {});
    expect(stopped).toEqual({ weeksPlayed: 0, stop: { kind: 'event-deadline', text: 'Open the New Roundabout: the offer lapses this week.' } });
    expect(JSON.stringify(getState())).toBe(before);
    const ack = new Set(closingEventOpportunities(getState(), 1).map(e => e.key));
    expect([...ack]).toEqual([`${getState().season}:${getState().clubId}:mission:roundabout:${offer.offeredAt}`]);
    const run = await advanceUntil({ kind: 'weeks', weeks: 1 }, async () => {}, ack);
    expect(run.weeksPlayed).toBe(1);
    expect(run.stop.kind).not.toBe('event-deadline');
    expect(offers()).not.toContainEqual(offer);
  });
});

describe('the season rolls over', () => {
  it('a career that ends a season with an offer open saves, reloads and plays on in the next one', async () => {
    await career(42, true);
    while (active() && getState().week < getState().competitions!.calendar!.slots.length) playSlot();
    expect(active()).toBe(true);
    // An offer still open on the final slot (as a later trigger might leave one), and its marks.
    const now = count();
    const open: MissionOffer = { missionId: 'roundabout', offeredAt: now, lapsesAfter: now + 2, why: 'random' };
    setState({ clubLoop: { ...getState().clubLoop, missions: { ...getState().clubLoop.missions, offers: [open],
      lastOffered: { ...getState().clubLoop.missions.lastOffered, roundabout: { season: getState().season, elapsedIntervals: now } } } } });
    const { lines, off } = newsLog();
    playSlot();
    off();
    expect(getState().competitions!.leagueCareer!.phase).toBe('next-season-choice');
    expect(offers()).toEqual([]);
    // Turned up on the final week: the close moves the calendar count on, not the week.
    expect(lines).toEqual([`W${getState().week}: Open the New Roundabout, offered in Week ${getState().week}, has lapsed. The roundabout opened itself. Nobody noticed.`]);
    expect(saved().clubLoop).toEqual(getState().clubLoop);
    const closed = loadSlot(1);
    if (closed.status !== 'ok') throw Error('expected the closed season to load');
    const season = getState().season;
    const preview = previewLeagueEntry(getState(), getState().competitions!.leagueCareer!.access[0]!.leagueId);
    if (!preview.ok) throw Error(preview.message);
    const entered = confirmLeagueEntry(preview.preview);
    if (!entered.ok) throw Error(entered.message);
    expect(getState().season).toBe(season + 1);
    // The new season starts again at Week 1; the calendar count carries on.
    expect(getState().week).toBe(1);
    expect(count()).toBeGreaterThan(now);
    // Last season's marks stay, and the gaps don't reach across seasons.
    expect(getState().clubLoop.missions.lastOffered.roundabout).toEqual({ season, elapsedIntervals: now });
    expect(validateInput(getState() as never, getState().version)).toBeNull();
    const next = loadSlot(1);
    if (next.status !== 'ok') throw Error('expected the new season to load');
    expect(next.state.season).toBe(season + 1);
    loadState(next.state);
    while (getState().week < 6) playSlot();
    expect(validateInput(saved() as never, saved().version)).toBeNull();
  }, 30_000);
});
