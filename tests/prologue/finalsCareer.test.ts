// The launch demo's two club weeks (#1321): the authored club, then the real
// weekly tick, live match and settlement. No seed or score is pinned, so a
// change to the match engine cannot break these.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoBlocked } from '../../src/commercial/demo';
import { __setCommercial } from '../../src/commercial/flags';
import { bus } from '../../src/core/events';
import { loadSlot, save } from '../../src/core/save';
import { getState, loadState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { FINALS_PREFIX, FINALS_RUN_KEY, liveMatchKey, PROLOGUE_KEY, slotKey } from '../../src/core/storageKeys';
import { advanceWeek, clearHeldWeek } from '../../src/core/time';
import {
  clearFinals, FINAL_WEEK, FINALS_EVENT, FINALS_KEYS, finalsStage, openFinalsCareer, readFinals, SEMI_WEEK, TRIAL_SEASON, trialOver,
} from '../../src/prologue/finalsTrial';
import { finishFinal, readPrologue, retryFinals, startPrologue, type Prologue } from '../../src/prologue/session';
import { controlledSportingInterval } from '../../src/qa/leagueCareer';
import { advanceWeekAsTapped, registerAllSystems } from '../../src/qa/soak';
import { cardById } from '../../src/data/events';
import { chooseEvent } from '../../src/systems/events';
import { getCurrentFixture } from '../../src/systems/fixtures';
import { leagueCareerStateProblem } from '../../src/systems/leagueEntryValidation';
import { finalsPrompt } from '../../src/ui/prologue/finalsGuide';
import type { MemStorage } from '../commercial/memStorage';
import { localStore } from './local';

let storage: MemStorage;
beforeEach(() => { bus.clear(); storage = localStore(); });
afterEach(() => {
  clearHeldWeek();
  setCareerNamespace(null);
  __setCommercial(null);
  bus.clear();
  vi.unstubAllGlobals();
});

const ok = <T>(r: { ok: true } & T | { ok: false; message: string }): T => { if (!r.ok) throw new Error(r.message); return r; };
const start = (): Prologue => ok(startPrologue(null, 'Sam', false)).run;
async function open(run: Prologue) {
  setCareerNamespace(FINALS_PREFIX);
  loadState(ok(await openFinalsCareer(run)).state);
  bus.clear();
  registerAllSystems();
  return getState();
}
/** Close the page and come back through the title. */
async function reload(run: Prologue) {
  save(getState());
  setCareerNamespace(null);
  const from = readFinals(run).at;
  clearHeldWeek();
  await open(run);
  return from;
}
const own = () => getState().competitions!.instances.find(i => i.season === TRIAL_SEASON
  && i.definition.format.kind === 'league' && i.entrantIds.includes('player'))!;

describe('the finals club (#1321)', () => {
  it('is a sound, established Premier club on the eve of a home semi', async () => {
    const run = start(), s = await open(run);
    expect(leagueCareerStateProblem(s)).toBeNull();
    expect([s.season, s.week, s.clubName, s.coachName]).toEqual([TRIAL_SEASON, SEMI_WEEK, 'Redcliffe Reapers', 'Sam']);
    expect(getCurrentFixture(s, 'player')).toMatchObject({ homeId: 'player', awayId: 'rival-thunder' });
    expect(getCurrentFixture(s, 'player')!.result).toBeFalsy();
    expect(s.history.map(h => h.premiership)).toEqual([true, true]);
    expect(s.facilities.length).toBeGreaterThan(6);
    expect(s.squad.length).toBeGreaterThanOrEqual(13);
    expect(s.lineup.starters.every(id => s.squad.some(p => p.id === id && p.injuredWeeks === 0))).toBe(true);
    expect(s.lineup.captain && s.lineup.kicker).toBeTruthy();
    // Nobody is in two clubs, and the coach's old side has not kept its name as a rival.
    const ids = [...s.squad, ...s.freeAgents, ...s.league.clubs.flatMap(c => c.squad ?? [])].map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(s.league.clubs.filter(c => c.name === 'Redcliffe Reapers').map(c => c.id)).toEqual(['player']);
    expect(own().fixtures.filter(f => f.slot! >= SEMI_WEEK && f.status === 'completed')).toEqual([]);
    expect(demoBlocked(s)).toBe(false);
    // Only the checkpoint and the finals club's own keys were written.
    expect([...storage.map.keys()].filter(k => k !== PROLOGUE_KEY && !k.startsWith(FINALS_PREFIX) && !k.includes('commercial'))).toEqual([]);
    expect([...storage.map.keys()].filter(k => k.startsWith(FINALS_PREFIX) && !FINALS_KEYS.includes(k))).toEqual([]);
  });

  it('gives a new attempt the same club and its own match', async () => {
    const run = start(), first = await open(run);
    setCareerNamespace(null);
    const second = await open(ok(retryFinals(run)).run);
    expect(second.squad).toEqual(first.squad);
    expect(second.competitions!.instances).toEqual(first.competitions!.instances);
    expect(second.rngSeed).not.toBe(first.rngSeed);
  });

  it('wins through to a grand final, surviving a reload at each step, and pays each week once', async () => {
    const run = start();
    await open(run);
    expect(finalsPrompt(getState())!.screen).toBe('squad');
    expect(await reload(run)).toBe('semi');
    controlledSportingInterval(true);
    const after = getState();
    expect([after.week, finalsStage(after)!.at, trialOver(after)]).toEqual([FINAL_WEEK, 'final', null]);
    expect(['rival-stingrays', 'rival-wolves']).toContain(own().fixtures.find(f => f.slot === FINAL_WEEK && [f.homeId, f.awayId].includes('player'))!
      [getCurrentFixture(after, 'player')!.homeId === 'player' ? 'awayId' : 'homeId']);
    const { money, rngSeed, reputation } = after;
    expect(await reload(run)).toBe('final');
    expect(await reload(run)).toBe('final');
    expect(getState()).toMatchObject({ week: FINAL_WEEK, money, rngSeed, reputation });
    expect(demoBlocked()).toBe(false);
    controlledSportingInterval(true);
    expect(trialOver(getState())).toMatchObject({ scored: 24, conceded: 0, won: true });
    const spent = getState().money;
    expect(await reload(run)).toBe('over');
    expect(getState().money).toBe(spent);
    setCareerNamespace(null);
    const stage = readFinals(run);
    if (stage.at !== 'over') throw new Error('not over');
    const done = ok(finishFinal(run, stage.result)).run;
    expect(finishFinal(run, stage.result).ok).toBe(false);
    expect(ok(readPrologue()).run).toEqual(done);
    expect(done.result).toMatchObject({ won: true });
  });

  it.each([true, false])('loses a grand final it reached and leaves the result standing (semi first: %s)', async semiWon => {
    const run = start();
    await open(run);
    controlledSportingInterval(semiWon);
    if (semiWon) controlledSportingInterval(false);
    expect(trialOver(getState())).toMatchObject({ scored: 0, conceded: 24, won: false, ...(semiWon ? {} : { semi: true }) });
    expect(finalsPrompt(getState())).toBeNull();
    expect(await reload(run)).toBe('over');
  });

  it('replays a lost semi without touching a career slot, and drops the old attempt', async () => {
    storage.setItem(slotKey(1), '{"mine":true}');
    storage.setItem(liveMatchKey(1), 'my match');
    const run = start();
    await open(run);
    controlledSportingInterval(false);
    save(getState());
    setCareerNamespace(null);
    const next = ok(retryFinals(run)).run;
    expect(next).toMatchObject({ coachName: 'Sam', replay: false });
    expect(retryFinals(run).ok).toBe(false);
    expect(readFinals(next).at).toBe('fresh');
    const s = await open(next);
    expect(finalsStage(s)!.at).toBe('semi');
    expect(storage.getItem(slotKey(1))).toBe('{"mine":true}');
    expect(storage.getItem(liveMatchKey(1))).toBe('my match');
  });

  it('builds again when the page closed before the run was marked, and says so when storage refuses', async () => {
    const run = start();
    await open(run);
    storage.map.delete(FINALS_RUN_KEY);
    setCareerNamespace(null);
    expect(readFinals(run).at).toBe('fresh');
    expect(finalsStage(await open(run))!.at).toBe('semi');
    clearFinals(storage);
    vi.mocked(storage.setItem).mockImplementation(() => { throw new Error('full'); });
    expect((await openFinalsCareer(run)).ok).toBe(false);
  });

  it('calls a damaged club unreadable, never finished', async () => {
    const run = start();
    await open(run);
    storage.map.set(FINALS_PREFIX + slotKey(1), '{');
    setCareerNamespace(null);
    expect(readFinals(run).at).toBe('unreadable');
  });

  it.each([0, 1])('has one club event waiting, and its answer counts once (choice %s)', async index => {
    const run = start(), before = await open(run);
    expect(before.eventDeck.pending.map(e => e.cardId)).toEqual([FINALS_EVENT]);
    const { id } = before.eventDeck.pending[0]!;
    const marked = { ...before.settings, hintsSeen: ['finals-squad', 'finals-side'] };
    expect(finalsPrompt({ ...before, settings: marked })!.decision).toBe(true);
    expect(chooseEvent(id, index)).toBe(true);
    const facts = () => { const s = getState(); return [s.reputation, s.boardPatience, s.squad.map(p => p.morale), s.eventDeck]; };
    const after = facts();
    if (index === 0) expect(getState().reputation).toBe(before.reputation + 2);
    else expect(getState().squad.map(p => p.morale)).toEqual(before.squad.map(p => p.morale + 7));
    expect(finalsPrompt({ ...getState(), settings: marked })!.decision).toBeUndefined();
    expect(chooseEvent(id, index)).toBe(false);
    await reload(run);
    expect(chooseEvent(id, 1 - index)).toBe(false);
    expect(facts()).toEqual(after);
  });

  it('takes the default for an unanswered event by the semi, and draws no other', async () => {
    const run = start(), { reputation } = await open(run);
    const news: string[] = [];
    bus.on('ui:notify', n => { news.push(n.text); });
    controlledSportingInterval(true);
    expect(getState().eventDeck.pending).toEqual([]);
    expect(news.filter(n => n.includes('No answer, so:'))).toHaveLength(1);
    expect(cardById(FINALS_EVENT)!.defaultChoice).toBe(0);
    expect(getState().reputation).toBeGreaterThanOrEqual(reputation);
    controlledSportingInterval(true);
    expect(getState().eventDeck.pending).toEqual([]);
  });

  it('promises BIFF in the semi, leaves the final and every career on the ordinary odds', async () => {
    const mode = () => {
      let seen: string | undefined;
      const off = bus.on('match:started', m => { seen = m.live.scuffles?.mode; });
      advanceWeek();
      off();
      return seen;
    };
    const run = start();
    await open(run);
    expect(mode()).toBe('certain');
    clearHeldWeek();
    setCareerNamespace(null);
    await open(run);
    controlledSportingInterval(true);
    expect(mode()).toBe('occasional');
    // The same club in an ordinary slot gets no special treatment.
    clearHeldWeek();
    setCareerNamespace(null);
    const semi = await open(ok(retryFinals(run)).run);
    setCareerNamespace(null);
    __setCommercial(false); // An unowned career would stop at the demo gate instead of kicking off.
    loadState(semi);
    expect(mode()).toBe('occasional');
  }, 30_000);

  it('plays the semi on the real match engine and resumes a held week as the same match', async () => {
    const run = start();
    await open(run);
    let first = 0;
    const off = bus.on('match:started', m => { first = m.live.seed; });
    advanceWeek();
    off();
    expect(getState().week).toBe(SEMI_WEEK);
    // Closed mid-match: the save is still the week's start.
    clearHeldWeek();
    setCareerNamespace(null);
    await open(run);
    let again = 0;
    const offAgain = bus.on('match:started', m => { again = m.live.seed; });
    advanceWeekAsTapped({ playerAiCoach: true });
    offAgain();
    expect(again).toBe(first);
    const stage = finalsStage(getState())!;
    expect(getState().week).toBe(FINAL_WEEK);
    expect(own().fixtures.filter(f => f.slot === SEMI_WEEK && f.status === 'completed')).toHaveLength(2);
    expect(['final', 'over']).toContain(stage.at);
    expect(loadSlot(1).status).toBe('ok');
  }, 30_000);
});
