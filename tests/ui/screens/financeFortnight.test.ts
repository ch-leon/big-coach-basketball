// #1643: Finance → This week's Net against the bank over a real League fortnight.
// The match hooks, settlement and receipts are real; the scores are controlled.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewGame, getState, loadState } from '../../../src/core/state';
import { __setStorage, __unlockSaves } from '../../../src/core/save';
import { bus, type Events } from '../../../src/core/events';
import { preparePack, selectPack } from '../../../src/content';
import { AU_CAREER_PROFILE } from '../../../src/content/career/au';
import { setupStructuralDivisionCareer } from '../../../src/systems/divisionCareer';
import { setCareerNamespace } from '../../../src/core/storage/local';
import { DEV_TEST_PREFIX } from '../../../src/core/storageKeys';
import { acceptLeagueEntry, previewLeagueEntry } from '../../../src/systems/leagueEntry';
import { leagueSeasonView } from '../../../src/systems/leagueSeasonView';
import { registerAllSystems } from '../../../src/qa/soak';
import * as time from '../../../src/core/time';
import { financeSummary } from '../../../src/ui/screens/finance';
import { closeModal, closeScreen } from '../../../src/ui/dom';
import { stubDocument } from '../stubDom';

async function admitted() {
  setCareerNamespace(DEV_TEST_PREFIX); await preparePack('au');
  createNewGame('Real League', 573);
  const s = structuredClone(setupStructuralDivisionCareer(AU_CAREER_PROFILE, 573, undefined, { enterOpenCup: false }));
  const c = s.competitions!;
  c.leagueCareer = { version: 1, scheduleSeed: 573, clubId: s.clubId, phase: 'initial-choice', access: [{ leagueId: AU_CAREER_PROFILE.startingDivisionId }],
    initialFields: Object.fromEntries(c.world!.divisions.map(d => [d.id, c.instances.find(i => i.id === d.instanceId)!.entrantIds.slice()])) };
  const p = previewLeagueEntry(s, AU_CAREER_PROFILE.startingDivisionId); if (!p.ok) throw new Error(p.message);
  const a = acceptLeagueEntry(s, p.preview); if (!a.ok) throw new Error(a.message);
  return a.state;
}

/** One week; a match in it is won at home and lost away. Returns whether a match was played. */
function playWeek(): boolean {
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  time.advanceWeek(); off();
  if (!match) return false;
  const home = match.fixture.homeId === getState().clubId;
  const result: Events['match:finished']['result'] = { homeScore: home ? 24 : 0, awayScore: home ? 0 : 24, events: [], injuries: [],
    stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] }, weather: 'clear', momentumTimeline: [] };
  bus.emit('match:finished', { fixture: match.fixture, result });
  return true;
}

/** Does the club play in calendar week `week`? */
function playsIn(week: number): boolean {
  const s = getState();
  return leagueSeasonView(s)!.fixtures.some(f => f.slot === week && f.status === 'scheduled'
    && (f.fixture.homeId === s.clubId || f.fixture.awayId === s.clubId));
}

beforeEach(() => { const bytes = new Map<string, string>(); const storage = { getItem: (key: string) => bytes.get(key) ?? null, setItem: (key: string, value: string) => { bytes.set(key, value); }, removeItem: (key: string) => { bytes.delete(key); } }; __setStorage(storage); __unlockSaves(); vi.stubGlobal('localStorage', storage); bus.clear(); stubDocument(); vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {}); });
afterEach(() => { __setStorage(null); closeScreen(); closeModal(); bus.clear(); time.clearHeldWeek(); time.clearTickHooks(); time.clearSeasonHooks(); setCareerNamespace(null); selectPack('au'); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Finance → This week (#1643)', () => {
  // The League calendar plays two rounds, then rests a week. Net is a run-rate over
  // the weeks left, quiet ones included (as the home gates already were), so it is
  // checked against one whole cycle: the two-match fortnight and its quiet week.
  it("Net is within 20% of the bank's real change over a normal two-match fortnight and its quiet week", async () => {
    loadState(await admitted()); registerAllSystems();
    const cycleStarts = (w: number) => w > 8 && playsIn(w) && playsIn(w + 1) && !playsIn(w + 2);
    time.withFastForward(() => { for (let n = 0; n < 40 && !cycleStarts(getState().week); n++) playWeek(); });
    const before = getState();
    expect(cycleStarts(before.week)).toBe(true);
    const summary = financeSummary(before);
    expect(summary.matchPaymentWeekly).toBeGreaterThan(0);
    expect([playWeek(), playWeek(), playWeek()]).toEqual([true, true, false]);
    const banked = getState().money - before.money;
    expect(banked).toBeGreaterThan(0);
    expect(Math.abs(3 * summary.netWeekly - banked) / banked).toBeLessThanOrEqual(0.2);
    // Before #1643 the Net was the home-gate average alone: far below what came in.
    expect(3 * summary.gateWeekly).toBeLessThan(banked / 2);
  }, 60_000);
});
