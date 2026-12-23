// Two Weeks on the Bush Bus (#998, docs/specs/club-loop-stage-3a.md: The first set,
// Send and return, Save section): a best-nine player away for two weeks comes back
// with one recruit in the group asked for, signable as anyone is; the same save finds
// the same man and the shared dice never move; a level-3 Scout Office finds him young;
// he is pinned until the next yearly list; called home, nobody; refused without the
// Scout Office or the Electrolytes; and a failed save at the return makes him once.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { installImportedSave, loadSlot, pendingLeagueSaveProblem, retryPendingLeagueSave } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, setState, type GameState, type MissionOut, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, failedIntervalProblem, weekHeld } from '../../src/core/time';
import { MISSIONS } from '../../src/data/missions';
import { freeAgentRange, overallRating, POSITION_GROUPS, type PositionGroup } from '../../src/data/player';
import { poolTarget, signPlayer } from '../../src/systems/freeagency';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { missionNow } from '../helpers/missionSend';
import { firstGradeIds, missionReturnText, settleMissions, MISSION_ASKS } from '../../src/systems/missions';
import { awayPlayerIds } from '../../src/systems/playerAvailability';
import { discoveredFreeAgents, missionFinds } from '../../src/systems/playerCareer';
import { applyRefresh, previewRefresh } from '../../src/systems/recruitRefresh';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const count = (): number => getState().competitions!.calendar!.elapsedIntervals;
const saved = (): GameState => JSON.parse(bytes.get(slotKey(1))!) as GameState;
const missions = () => getState().clubLoop.missions;
const BUS = MISSIONS.bushBus.name;

/** A Scout Office at `level` (0: none) and `smarts` in the bank. */
function club(level: 0 | 1 | 2 | 3, smarts: number): void {
  const s = getState();
  const others = s.facilities.filter(f => f.defId !== 'scoutOffice');
  setState({ facilities: level ? [...others, { id: 'scout-test', defId: 'scoutOffice', level, x: 9, y: 0 } as GameState['facilities'][number]] : others,
    clubLoop: { ...s.clubLoop, smarts } });
}

/** Put the Bush Bus on offer from the week the career is on, as #996 would. */
function offerBus(): void {
  const s = getState();
  const now = count();
  const m = s.clubLoop.missions;
  setState({ clubLoop: { ...s.clubLoop, missions: { ...m,
    offers: [...m.offers.filter(o => o.missionId !== 'bushBus'), { missionId: 'bushBus', offeredAt: now, lapsesAfter: now + 2, why: 'random' }],
    lastOffered: { ...m.lastOffered, bushBus: { season: s.season, elapsedIntervals: now } } } } });
}

const ace = (s: GameState = getState()) => s.squad.find(p => firstGradeIds(s.squad).has(p.id))!;

function onSheet(match: Events['match:started']): string[] {
  const own = match.home.clubId === getState().clubId ? match.home : match.away;
  return [...(own.roster ?? []), ...(own.bench ?? [])].flatMap(p => p.id ? [p.id] : []);
}

/** Settle one slot, finishing the club's match (if any) at 24–0. Returns the match. */
function playWeek(): Events['match:started'] | undefined {
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  if (match) bus.emit('match:finished', { fixture: match.fixture, result: { homeScore: 24, awayScore: 0, events: [], injuries: [],
    weather: 'clear', momentumTimeline: [], stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } } });
  expect(failedIntervalProblem()).toBeNull();
  expect(weekHeld()).toBe(false);
  return match;
}

/** The bus's News lines and toasts. */
function listen(): { lines: string[]; off: () => void } {
  const lines: string[] = [];
  const off = bus.on('ui:notify', n => { if (n.text.startsWith(BUS) && !n.text.includes('lapsed') && !n.text.includes('Take it by')) lines.push(n.text); });
  return { lines, off };
}

async function careerAt(week: number, seed = 42): Promise<void> {
  await leagueCareer(seed);
  while (getState().week < week) playSlot();
}

/** The recruit a receipt names. */
function recruitOf(s: GameState = getState()): Player {
  const log = s.clubLoop.missions.log;
  const reward = log[log.length - 1]?.reward;
  if (reward?.kind !== 'recruit') throw Error('expected a recruit');
  return s.freeAgents.find(p => p.id === reward.playerId) ?? s.squad.find(p => p.id === reward.playerId)!;
}

/** A career on the bus's last week: `out` with one week to go, as settleMissions takes it. */
function lastWeek(s: GameState, ask: PositionGroup, patch: Partial<MissionOut> = {}): GameState {
  const goer = ace(s);
  return { ...s, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, offers: [], out: { missionId: 'bushBus', playerId: goer.id,
    playerName: goer.name, season: s.season, leftAt: count() - 1, weeksToGo: 1, ask, smartsPaid: 16, ...patch } } } };
}

const withScout = (s: GameState, level: 0 | 1 | 2 | 3): GameState => ({ ...s, facilities: [...s.facilities.filter(f => f.defId !== 'scoutOffice'),
  ...(level ? [{ id: 'scout-test', defId: 'scoutOffice', level, x: 9, y: 0 } as GameState['facilities'][number]] : [])] });
const withSeed = (s: GameState, scheduleSeed: number): GameState =>
  ({ ...s, competitions: { ...s.competitions!, leagueCareer: { ...s.competitions!.leagueCareer!, scheduleSeed } } });

describe('Two Weeks on the Bush Bus, end to end', () => {
  it('a club with a Scout Office and 16 Electrolytes loses a best-nine player for two weeks and gets one recruit in the group asked for, signed under the usual rules', async () => {
    await careerAt(6);
    club(1, 16);
    offerBus();
    const goer = ace();
    const pool = getState().freeAgents.length;
    const sent = missionNow.send('bushBus', goer.id, 'halves');
    if (!sent.ok) throw Error(sent.message);
    expect(sent.preview).toMatchObject({ weeks: [6, 7], backWeek: 8, cost: { smarts: 16 }, balanceAfter: { smarts: 0 },
      reward: { kind: 'recruit', group: 'halves', maxAge: null } });
    // The preview never says who: no id or name of the recruit in it.
    expect(Object.keys(sent.preview.reward).sort()).toEqual(['group', 'kind', 'maxAge', 'rating']);
    expect(getState().clubLoop.smarts).toBe(0);
    expect(saved().clubLoop.missions.out).toMatchObject({ missionId: 'bushBus', playerId: goer.id, ask: 'halves', weeksToGo: 2, smartsPaid: 16,
      recruitTerms: { target: Math.round(poolTarget(getState())), maxAge: null } });
    const { lines, off } = listen();

    // Away for both weeks' matches.
    const played = [playWeek(), playWeek()].filter(m => !!m);
    expect(played).toHaveLength(sent.preview.matches.length);
    expect(played.length).toBeGreaterThan(0);
    for (const m of played) expect(onSheet(m!)).not.toContain(goer.id);
    expect(getState().week).toBe(8);

    // Back for the third, with one recruit, a half, in the open pool and on the Recruit list.
    expect(awayPlayerIds(getState()).has(goer.id)).toBe(false);
    expect(missions().out).toBeNull();
    const recruit = recruitOf();
    expect(missions().log).toEqual([{ missionId: 'bushBus', playerId: goer.id, playerName: goer.name, season: getState().season,
      leftAt: 5, backAt: 7, calledHome: false, reward: { kind: 'recruit', playerId: recruit.id, playerName: recruit.name } }]);
    expect(getState().freeAgents).toHaveLength(pool + 1);
    expect(POSITION_GROUPS[recruit.position]).toBe('halves');
    expect(recruit.id).toMatch(/^career-person:\d+$/);
    expect(recruit.catalogueId).toMatch(/^v1-market-intake-/);
    expect(saved().playerPopulation.catalogue?.admittedIds).toContain(recruit.catalogueId);
    const { low, high } = freeAgentRange(poolTarget(getState()));
    expect(overallRating(recruit)).toBeGreaterThanOrEqual(low);
    expect(overallRating(recruit)).toBeLessThanOrEqual(high);
    expect(discoveredFreeAgents(getState()).map(p => p.id)).toContain(recruit.id);
    expect(missionFinds(getState()).get(recruit.id)).toBe(goer.name);
    expect(lines).toEqual([`${BUS}: ${goer.name} is home with a sunburn, a casserole dish and a half called ${recruit.name}, `
      + `who just kept getting on the bus. He's on the Recruit list.`]);
    expect(lines[0]).toBe(missionReturnText(missions().log[0]!, getState()));
    expect(saved().clubLoop).toEqual(getState().clubLoop);
    expect(saved().freeAgents.find(p => p.id === recruit.id)).toEqual(recruit);
    expect(validateInput(saved() as never, saved().version)).toBeNull();
    expect(onSheet(playWeek() ?? playWeek()!)).toContain(goer.id);
    off();

    // Signed like anyone else: the usual fee comes out of the bank, and the pin goes.
    setState({ money: getState().money + 1_000_000 });
    const before = getState();
    expect(signPlayer(getState(), recruit.id)).toEqual({ ok: true });
    expect(getState().squad.map(p => p.id)).toContain(recruit.id);
    expect(getState().money).toBeLessThan(before.money);
    expect(getState().freeAgents.some(p => p.id === recruit.id)).toBe(false);
    expect(discoveredFreeAgents(getState()).some(p => p.id === recruit.id)).toBe(false);
    expect(lines).toHaveLength(1);
  });

  it('refuses without a Scout Office, or with 15 Electrolytes, and spends nothing', async () => {
    await careerAt(6);
    for (const [level, smarts, reason] of [[0, 40, 'locked'], [1, 15, 'short']] as const) {
      club(level, smarts);
      offerBus();
      const slot = bytes.get(slotKey(1));
      expect(missionNow.send('bushBus', ace().id, 'forwards')).toMatchObject({ ok: false, reason });
      expect(getState().clubLoop.smarts).toBe(smarts);
      expect(missions().out).toBeNull();
      expect(missions().offers.map(o => o.missionId)).toContain('bushBus');
      expect(bytes.get(slotKey(1))).toBe(slot);
    }
  });

  it('called home early brings no recruit, and the Electrolytes stay spent', async () => {
    await careerAt(6);
    club(1, 16);
    offerBus();
    const goer = ace();
    expect(missionNow.send('bushBus', goer.id, 'forwards').ok).toBe(true);
    playWeek();
    const pool = clone(getState().freeAgents);
    const ordinal = getState().playerPopulation.nextPlayerOrdinal;
    const smarts = getState().clubLoop.smarts;
    const toasts: string[] = [];
    const off = bus.on('ui:notify', n => { toasts.push(n.text); });
    expect(missionNow.callHome().ok).toBe(true);
    off();
    expect(missions()).toMatchObject({ out: null, log: [{ missionId: 'bushBus', playerId: goer.id, calledHome: true, reward: null }] });
    expect(getState().clubLoop.smarts).toBe(smarts);
    expect(getState().freeAgents).toEqual(pool);
    expect(getState().playerPopulation.nextPlayerOrdinal).toBe(ordinal);
    expect(missionFinds(getState()).size).toBe(0);
    expect(toasts).toEqual([`${BUS}: ${goer.name} got off the bus early. No casserole, no recruit, and the Electrolytes stay spent.`]);
    playWeek();
    expect(getState().freeAgents).toHaveLength(pool.length);
    expect(missions().log).toHaveLength(1);
  });
});

describe('the same save, the same recruit', () => {
  it('makes the same man from the same save, never touching rngSeed: the matches and dice match a career that sent nobody', async () => {
    await careerAt(6);
    club(1, 16);
    offerBus();
    const start = clone(getState());
    const results = (): unknown => {
      const s = getState();
      return { rng: s.rngSeed, fixtures: s.competitions!.instances.flatMap(i => i.fixtures.filter(f => f.result).map(f => [f.id, f.result!.homeScore, f.result!.awayScore])) };
    };
    // A control that sends nobody.
    playWeek(); playWeek();
    const nobody = results();
    const trip = (): Player => {
      loadState(clone(start));
      expect(missionNow.send('bushBus', ace().id, 'outside-backs').ok).toBe(true);
      expect(getState().rngSeed).toBe(start.rngSeed);
      playWeek(); playWeek();
      expect(results()).toEqual(nobody);
      return recruitOf();
    };
    const first = trip();
    expect(trip()).toEqual(first);
    // A reload in the middle of the trip finds him too.
    loadState(clone(start));
    expect(missionNow.send('bushBus', ace().id, 'outside-backs').ok).toBe(true);
    playWeek();
    const reloaded = loadSlot(1);
    if (reloaded.status !== 'ok') throw Error('expected the career');
    loadState(reloaded.state);
    playWeek();
    expect(recruitOf()).toEqual(first);
    expect(results()).toEqual(nobody);
  });

  // Two played careers with different seeds, sending the same way: one test each, as each starts its own career.
  const careers: { scheduleSeed: number; recruit: Player }[] = [];
  for (const seed of [42, 7]) {
    it(`a played career on seed ${seed} sends the bus for forwards`, async () => {
      await careerAt(6, seed);
      club(1, 16);
      offerBus();
      expect(missionNow.send('bushBus', ace().id, 'forwards').ok).toBe(true);
      playWeek(); playWeek();
      careers.push({ scheduleSeed: getState().competitions!.leagueCareer!.scheduleSeed, recruit: recruitOf() });
    });
  }
  it('and the two careers find different men', () => {
    expect(careers).toHaveLength(2);
    const [a, b] = careers as [typeof careers[0], typeof careers[0]];
    expect(a.scheduleSeed).not.toBe(b.scheduleSeed);
    const look = (p: Player) => ({ name: p.name, age: p.age, stats: p.stats });
    expect(look(b.recruit)).not.toEqual(look(a.recruit));
  });

  it('two careers with different seeds get different recruits; settling never moves rngSeed', async () => {
    await careerAt(6);
    const s = withScout(clone(getState()), 1);
    const made = new Map<number, Player>();
    for (const seed of [1, 2, 3, 4, 5]) {
      const career = lastWeek(withSeed(s, seed), 'forwards');
      const back = settleMissions(career);
      expect(back.state.rngSeed).toBe(career.rngSeed);
      expect(settleMissions(career)).toEqual(back);
      made.set(seed, recruitOf(back.state));
    }
    const look = (p: Player) => JSON.stringify({ name: p.name, age: p.age, position: p.position, stats: p.stats });
    expect(new Set([...made.values()].map(look)).size).toBe(made.size);
    // And from the same career, a different slot left in finds someone else.
    const a = recruitOf(settleMissions(lastWeek(s, 'forwards')).state);
    const b = recruitOf(settleMissions(lastWeek(s, 'forwards', { leftAt: count() - 2 })).state);
    expect(look(a)).not.toBe(look(b));
  });
});

describe('a level-3 Scout Office', () => {
  it('finds him 21 or under, in the group asked for and within the preview\'s range, on every seed and ask', async () => {
    await careerAt(6);
    const s = clone(getState());
    const ages: number[] = [];
    for (const level of [1, 3] as const) {
      const at = withScout(s, level);
      const { low, high } = freeAgentRange(poolTarget(at));
      for (const seed of [11, 22, 33, 44, 55, 66]) for (const ask of MISSION_ASKS) {
        const back = settleMissions(lastWeek(withSeed(at, seed), ask)).state;
        const recruit = recruitOf(back);
        expect(POSITION_GROUPS[recruit.position]).toBe(ask);
        expect(overallRating(recruit)).toBeGreaterThanOrEqual(low);
        expect(overallRating(recruit)).toBeLessThanOrEqual(high);
        if (level === 3) expect(recruit.age).toBeLessThanOrEqual(21);
        else ages.push(recruit.age);
      }
    }
    // Below level 3 there is no cap.
    expect(Math.max(...ages)).toBeGreaterThan(21);
  });
});

describe('pinned until the next yearly list', () => {
  it('stays listed, marked by who found him, through the season and a scouts\' refresh, then is an ordinary pool player', async () => {
    await careerAt(6);
    club(1, 16);
    offerBus();
    const goer = ace();
    expect(missionNow.send('bushBus', goer.id, 'hooker').ok).toBe(true);
    playWeek(); playWeek();
    const recruit = recruitOf();
    // Nobody signs him: he stays on the list, off the shortlist, all season, and a
    // scouts' refresh (#993) leaves him where he is.
    expect(getState().playerPopulation.shortlistIds).not.toContain(recruit.id);
    setState({ clubLoop: { ...getState().clubLoop, smarts: 40 } });
    const refresh = previewRefresh(getState());
    if (!refresh.ok) throw Error(refresh.message);
    loadState(applyRefresh(getState(), refresh.preview));
    expect(refresh.preview.shortlistIds).not.toContain(recruit.id);
    while (getState().competitions!.leagueCareer!.phase === 'active') {
      expect(discoveredFreeAgents(getState()).map(p => p.id)).toContain(recruit.id);
      expect(missionFinds(getState()).get(recruit.id)).toBe(goer.name);
      playSlot();
    }
    expect(getState().competitions!.leagueCareer!.phase).toBe('next-season-choice');
    expect(discoveredFreeAgents(getState()).map(p => p.id)).toContain(recruit.id);
    const season = getState().season;
    const preview = previewLeagueEntry(getState(), getState().competitions!.leagueCareer!.access[0]!.leagueId);
    if (!preview.ok) throw Error(preview.message);
    expect(confirmLeagueEntry(preview.preview).ok).toBe(true);
    expect(getState().season).toBe(season + 1);
    // The receipt is last season's: no pin, no mark. He is listed only if the yearly list drew him, or gone to a rival.
    const s = getState();
    expect(missionFinds(s).size).toBe(0);
    expect(s.clubLoop.missions.log).toHaveLength(1);
    const still = s.freeAgents.some(p => p.id === recruit.id);
    expect(discoveredFreeAgents(s).some(p => p.id === recruit.id)).toBe(still && s.playerPopulation.shortlistIds.includes(recruit.id));
    expect(validateInput(s as never, s.version)).toBeNull();
  }, 30_000);
});

describe('a failed save at the return', () => {
  it('leaves him away with no recruit in the slot; the retry makes him once, and so does replaying the old slot', async () => {
    await careerAt(6);
    club(1, 16);
    offerBus();
    const goer = ace();
    expect(missionNow.send('bushBus', goer.id, 'forwards').ok).toBe(true);
    playWeek();
    const key = slotKey(1);
    const before = bytes.get(key)!;
    const pool = saved().freeAgents.length;
    let fail = true;
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (fail && k === key) throw new Error('quota'); bytes.set(k, v); });
    let match: Events['match:started'] | undefined;
    const off = bus.on('match:started', m => { match = m; });
    advanceWeek();
    off();
    if (match) bus.emit('match:finished', { fixture: match.fixture, result: { homeScore: 24, awayScore: 0, events: [], injuries: [],
      weather: 'clear', momentumTimeline: [], stats: { possession: [50, 50], tackles: [0, 0], errors: [0, 0], tries: [0, 0] } } });
    expect(pendingLeagueSaveProblem()).not.toBeNull();
    // The slot still has him away, and no recruit.
    expect(bytes.get(key)).toBe(before);
    expect(saved().clubLoop.missions).toMatchObject({ out: { playerId: goer.id, weeksToGo: 1 }, log: [] });
    expect(saved().freeAgents).toHaveLength(pool);
    advanceWeek();
    expect(missions().log).toHaveLength(1);
    fail = false;
    expect(retryPendingLeagueSave()).toBeNull();
    vi.restoreAllMocks();
    const recruit = recruitOf();
    expect(saved().clubLoop.missions).toMatchObject({ out: null, log: [{ reward: { kind: 'recruit', playerId: recruit.id } }] });
    expect(saved().freeAgents).toHaveLength(pool + 1);
    expect(saved().freeAgents.filter(p => p.id === recruit.id)).toHaveLength(1);
    // Had the app closed before the retry, the old slot makes the same man, once.
    expect(installImportedSave(before, 1).ok).toBe(true);
    const old = loadSlot(1);
    if (old.status !== 'ok') throw Error('expected the career');
    loadState(old.state);
    playWeek();
    expect(missions().log).toHaveLength(1);
    expect(recruitOf()).toEqual(recruit);
    expect(getState().freeAgents).toHaveLength(pool + 1);
    playWeek();
    expect(getState().freeAgents.filter(p => p.id === recruit.id)).toHaveLength(1);
    expect(missions().log).toHaveLength(1);
  });
});
