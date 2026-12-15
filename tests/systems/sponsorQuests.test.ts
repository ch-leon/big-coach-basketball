// The sponsor quests, counted (#1018, docs/specs/club-loop-stage-3b-sponsors.md, Quests):
// a played league or finals win, an outreach day and
// a Physio Centre each count in the change that makes them; a done quest stays done;
// and Card Week careers count nothing. The saved shape is in tests/core/sponsorsSave.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { preparePack } from '../../src/content';
import { bus, type Events } from '../../src/core/events';
import { loadSlot, pendingLeagueSaveProblem, retryPendingLeagueSave } from '../../src/core/save';
import { validateInput } from '../../src/core/saveValidation';
import { getState, loadState, newCardWeek, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek } from '../../src/core/time';
import { addFacility } from '../../src/data/club';
import type { CompetitionFixture, CompetitionInstance, CompetitionResult } from '../../src/data/competition';
import { SPONSOR_IDS, SPONSOR_QUESTS, sponsorQuestFull } from '../../src/data/sponsors';
import { registerAllSystems } from '../../src/qa/soak';
import { payClubLoopSlot } from '../../src/systems/clubLoop';
import { startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { previewLeagueEntry } from '../../src/systems/leagueEntry';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { captureOutreachPreview, confirmOutreach } from '../../src/systems/outreachCommit';
import { isLeagueMatch, ownLeague } from '../../src/systems/sponsorFixture';
import {
  countSponsorQuestFixture, countSponsorQuestOutreach, settleSponsorQuestSlot, sponsorQuestDone, sponsorQuestProgress,
} from '../../src/systems/sponsorQuests';
import { sponsorUnlocked } from '../../src/systems/sponsors';
import { isOpenCupInstance } from '../../src/systems/openCup';
import { demolishWithUndo } from '../../src/systems/undo';
import { enterOpenCup, finishMatch, playSlot } from '../helpers/clubLoopCareer';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const SYDNEY = { town: 'Sydney', country: 'AU', lat: -33.8688, lon: 151.2093 };

/** A club loop career opening in the bottom league. */
async function career(seed = 42): Promise<GameState> {
  await preparePack('au');
  const started = await startLeagueCareer({ clubName: 'Quest FC', seed });
  if (!started.ok) throw Error(started.message);
  const s = getState();
  const preview = previewLeagueEntry(s, s.competitions!.world!.divisions[0]!.id);
  if (!preview.ok) throw Error(preview.message);
  const entered = confirmLeagueEntry(preview.preview);
  if (!entered.ok) throw Error(entered.message);
  registerAllSystems();
  return getState();
}

const quests = (s: GameState = getState()) => s.clubLoop.sponsors.quests;
const league = (s: GameState): CompetitionInstance => ownLeague(s)!;
function completed(fixture: CompetitionFixture, winnerId?: string, decider: CompetitionResult['decider'] = 'score'): CompetitionFixture {
  return { ...fixture, status: 'completed', result: { homeScore: winnerId ? 24 : 12, awayScore: winnerId ? 0 : 12, ...(winnerId ? { winnerId } : {}), decider } };
}
/** The same career with Card Week on. */
const cardWeekOn = (s: GameState): GameState => ({ ...s, cardWeek: newCardWeek(s.rngSeed) });

it('keeps the three-win quest even if an old save still carries coordinates', async () => {
  const opening = await career();
  const s = { ...opening, home: SYDNEY };
  expect(sponsorQuestProgress(s, 'winDerby')).toMatchObject({
    name: 'Win three league or finals matches', count: 0, target: 3, done: false,
  });
});

describe('win three league or finals matches', () => {
  const ownLeagueGames = (s: GameState) => league(s).fixtures.filter(f =>
    isLeagueMatch(league(s), f) && [f.homeId, f.awayId].includes(s.clubId));

  it('counts a played finals win as one win', async () => {
    const s = await career();
    const finals = league(s).definition.stages.find(st => st.kind === 'knockout')!;
    const final = { ...ownLeagueGames(s)[0]!, id: 'quest-final', stageId: finals.id, round: 1 };
    const next = countSponsorQuestFixture(s, league(s), completed(final, s.clubId));
    expect(sponsorQuestProgress(next, 'winDerby')).toMatchObject({ count: 1, target: 3, done: false });
  });

  it('ignores games between other clubs', async () => {
    const s = await career();
    const theirs = league(s).fixtures.find(f => ![f.homeId, f.awayId].includes(s.clubId))!;
    expect(countSponsorQuestFixture(s, league(s), completed(theirs, theirs.homeId))).toBe(s);
  });

  it('preserves a completed historical quest', async () => {
    const s = await career();
    const won = { ...s, clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors,
      quests: { ...quests(s), winDerby: 3 },
    } } };
    expect(sponsorQuestDone(won, 'winDerby')).toBe(true);
    expect(sponsorUnlocked(won, 'dummyHalfPizza')).toBe(true);
    expect(validateInput(JSON.parse(JSON.stringify(won)), won.version)).toBeNull();
  });

  it('counts nothing for a trial or a Cup tie regardless of opponent', async () => {
    await career();
    enterOpenCup();
    // The Open Cup's ties are drawn during the season.
    const drawn = (i: CompetitionInstance) => isOpenCupInstance(i) && i.fixtures.length > 0;
    for (let n = 0; n < 12 && !getState().competitions!.instances.some(drawn); n++) playSlot();
    const s = getState();
    const rival = league(s).entrantIds.find(id => id !== s.clubId)!;
    const instances = s.competitions!.instances.filter(i => i.season === s.season);
    const trial = instances.find(i => i.definition.format.kind === 'exhibition')!;
    const cup = instances.find(drawn)!;
    for (const instance of [trial, cup]) {
      // Any of its fixtures, made a played win over a club: the competition is what rules it out.
      const tie: CompetitionFixture = { ...instance.fixtures[0]!, homeId: s.clubId, awayId: rival };
      expect(countSponsorQuestFixture(s, instance, completed(tie, s.clubId))).toBe(s);
    }
    // A trial is not a league match even if it were filed under the league's own id.
    const tie: CompetitionFixture = { ...trial.fixtures[0]!, homeId: s.clubId, awayId: rival };
    expect(countSponsorQuestFixture(s, { ...trial, id: league(s).id }, completed(tie, s.clubId))).toBe(s);
    expect(quests(s).winDerby).toBe(0);
  });

  it('three played league wins complete the quest, and a fourth adds nothing', async () => {
    const s = await career();
    const own = league(s).fixtures.filter(f => isLeagueMatch(league(s), f) && [f.homeId, f.awayId].includes(s.clubId));
    const other = (f: CompetitionFixture) => f.homeId === s.clubId ? f.awayId : f.homeId;
    let next = countSponsorQuestFixture(s, league(s), completed(own[0]!, s.clubId));
    expect(sponsorQuestProgress(next, 'winDerby')).toMatchObject({ count: 1, target: 3, done: false });
    // A loss, a draw and a forfeit win are not league wins.
    for (const played of [completed(own[1]!, other(own[1]!)), completed(own[1]!), completed(own[1]!, s.clubId, 'forfeit')])
      expect(countSponsorQuestFixture(next, league(s), played)).toBe(next);
    next = countSponsorQuestFixture(next, league(s), completed(own[1]!, s.clubId));
    expect(sponsorUnlocked(next, 'dummyHalfPizza')).toBe(false);
    next = countSponsorQuestFixture(next, league(s), completed(own[2]!, s.clubId));
    expect(sponsorQuestProgress(next, 'winDerby')).toMatchObject({ count: 3, target: 3, done: true });
    expect(sponsorUnlocked(next, 'dummyHalfPizza')).toBe(true);
    expect(countSponsorQuestFixture(next, league(s), completed(own[3]!, s.clubId))).toBe(next);
  });

});

describe('three outreach days', () => {
  it('counts each confirmed day up to three, and is then done', async () => {
    let s = await career();
    for (const n of [1, 2, 3]) {
      expect(sponsorUnlocked(s, 'shedsFm')).toBe(false);
      s = countSponsorQuestOutreach(s);
      expect(sponsorQuestProgress(s, 'outreachDays')).toMatchObject({ count: n, target: 3, done: n === 3 });
    }
    expect(sponsorUnlocked(s, 'shedsFm')).toBe(true);
    const fixture = league(s).fixtures.find(f => isLeagueMatch(league(s), f) && [f.homeId, f.awayId].includes(s.clubId))!;
    const won = countSponsorQuestFixture(s, league(s), completed(fixture, s.clubId));
    expect(quests(won)).toMatchObject({ outreachDays: 3, winDerby: 1 });
    expect(countSponsorQuestOutreach(s)).toBe(s);
  });

  it('a confirmed day saves the count with the day, and a failed save counts nothing', async () => {
    await career();
    setState({ clubLoop: { ...getState().clubLoop, snags: 100 } });
    const key = slotKey(1);
    let fail = true;
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (fail && k === key) throw new Error('quota'); bytes.set(k, v); });
    const refused = captureOutreachPreview('chaosHour');
    if (!refused.ok) throw Error(refused.message);
    expect(confirmOutreach(refused.preview)).toMatchObject({ ok: false, reason: 'storage' });
    expect(quests().outreachDays).toBe(0);
    expect(getState().clubLoop.snags).toBe(100);
    fail = false;
    const preview = captureOutreachPreview('chaosHour');
    if (!preview.ok) throw Error(preview.message);
    expect(confirmOutreach(preview.preview)).toMatchObject({ ok: true });
    expect(quests().outreachDays).toBe(1);
    expect(quests(JSON.parse(bytes.get(key)!) as GameState).outreachDays).toBe(1);
    expect(Object.keys(getState().clubLoop.outreach.lastRun)).toEqual(['chaosHour']);
  });
});

describe('a Physio Centre', () => {
  it('is done when a slot settles with one placed, and stays done when it is removed', async () => {
    await career();
    expect(playSlot()).toBeDefined();
    expect(quests().physioCentre).toBe(0);
    const physio = addFacility('physioCentre', 0, 0, 1)!;
    expect(physio).not.toBeNull();
    // Placing it is not enough: the slot has to settle.
    expect(quests().physioCentre).toBe(0);
    expect(sponsorUnlocked(getState(), 'crackinBacks')).toBe(false);
    playSlot();
    expect(sponsorQuestProgress(getState(), 'physioCentre')).toMatchObject({ count: 1, target: 1, done: true });
    const saved = loadSlot(1);
    if (saved.status !== 'ok') throw Error('expected the career');
    expect(quests(saved.state).physioCentre).toBe(1);
    expect(demolishWithUndo(physio.id)).not.toBeNull();
    playSlot();
    expect(getState().facilities.some(f => f.defId === 'physioCentre')).toBe(false);
    expect(sponsorUnlocked(getState(), 'crackinBacks')).toBe(true);
  });

  it('counts with the slot\'s payout only: a slot already paid settles nothing', async () => {
    const s = { ...await career(), facilities: [{ id: 'quest-physio', defId: 'physioCentre' as const, level: 1 as const, x: 0, y: 0 }] };
    expect(payClubLoopSlot(s, s.clubLoop.lastPaidSlot)).toBe(s);
    const due = { season: s.season, elapsedIntervals: s.clubLoop.lastPaidSlot.elapsedIntervals + 1 };
    expect(quests(payClubLoopSlot(s, due)).physioCentre).toBe(1);
    expect(settleSponsorQuestSlot({ ...s, facilities: [] })).toMatchObject({ clubLoop: s.clubLoop });
  });
});

describe('sponsorUnlocked', () => {
  it('is always true for Dazza, and waits for a milestone or a quest for the rest', async () => {
    const s = await career();
    expect(SPONSOR_IDS.filter(id => sponsorUnlocked(s, id))).toEqual(['dazzasUtes']);
    const reached: GameState = { ...s, clubLoop: { ...s.clubLoop, supporters: { ...s.clubLoop.supporters, reached: ['regulars', 'gotASong'] } } };
    expect(SPONSOR_IDS.filter(id => sponsorUnlocked(reached, id))).toEqual(['dazzasUtes', 'wanderingDimSim', 'studsAndDuds']);
    const full = Object.fromEntries(Object.keys(quests(s)).map(q => [q, sponsorQuestFull(q as keyof typeof SPONSOR_QUESTS)]));
    const done: GameState = { ...s, clubLoop: { ...s.clubLoop, sponsors: { ...s.clubLoop.sponsors, quests: full as GameState['clubLoop']['sponsors']['quests'] } } };
    expect(SPONSOR_IDS.filter(id => sponsorUnlocked(done, id))).toEqual(['dazzasUtes', 'dummyHalfPizza', 'shedsFm', 'crackinBacks']);
  });
});

describe('a Card Week career', () => {
  it('counts nothing', async () => {
    const loop = await career();
    const s = cardWeekOn({ ...loop, facilities: [...loop.facilities, { id: 'quest-physio', defId: 'physioCentre', level: 1 as const, x: 0, y: 0 }] });
    expect(countSponsorQuestOutreach(s)).toBe(s);
    expect(settleSponsorQuestSlot(s)).toBe(s);
    const due = { season: s.season, elapsedIntervals: s.clubLoop.lastPaidSlot.elapsedIntervals + 1 };
    expect(payClubLoopSlot(s, due)).toBe(s);
  });
});

describe('the league-wins quest in the League loop', () => {
  /** The slot the club's next match is in, if it is this week. */
  const thisWeek = (s: GameState) => s.competitions!.instances.filter(i => i.season === s.season)
    .flatMap(instance => instance.fixtures.filter(f => f.slot === s.week && [f.homeId, f.awayId].includes(s.clubId)).map(fixture => ({ instance, fixture })));
  function toThirdHomeWin(): CompetitionFixture {
    const nextHome = () => thisWeek(getState()).find(({ instance, fixture }) =>
      instance.id === league(getState()).id && fixture.homeId === getState().clubId)?.fixture;
    for (let n = 0; n < 25; n++) {
      const home = nextHome();
      if (home && quests().winDerby === 2) return home;
      playSlot();
    }
    throw Error('Could not reach the third home league win');
  }

  it('counts the win when the result is committed, with the result, once', async () => {
    await career();
    toThirdHomeWin();
    // The pizza shop says so once, in News and a toast (#1023).
    const notices: string[] = [];
    const offNotices = bus.on('ui:notify', n => { if (n.text.includes('Dummy-Half Pizza')) notices.push(n.text); });
    playSlot();
    expect(sponsorQuestDone(getState(), 'winDerby')).toBe(true);
    expect(notices).toEqual(['Dummy-Half Pizza will take a sit-down now, coach. Club ▸ Sponsors, and bring a tray of snags.']);
    playSlot();
    expect(notices).toHaveLength(1);
    offNotices();
    const saved = loadSlot(1);
    if (saved.status !== 'ok') throw Error('expected the career');
    expect(sponsorQuestDone(saved.state, 'winDerby')).toBe(true);
    const done = quests();
    playSlot();
    expect(quests()).toEqual(done);
  });

  it('a result whose save failed is not counted in the slot; the retry saves the win and the count together', async () => {
    await career();
    const third = toThirdHomeWin();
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
    expect(bytes.get(key)).toBe(before);
    expect(quests(JSON.parse(before) as GameState).winDerby).toBe(2);
    fail = false;
    expect(retryPendingLeagueSave()).toBeNull();
    const saved = JSON.parse(bytes.get(key)!) as GameState;
    expect(sponsorQuestDone(saved, 'winDerby')).toBe(true);
    expect(league(saved).fixtures.some(f => f.id === third.id && f.result?.winnerId === saved.clubId)).toBe(true);
    // Had the app closed before the retry, the slot holds the old week, with the third win and its count still pending.
    loadState(JSON.parse(before) as GameState);
    expect(quests().winDerby).toBe(2);
    expect(league(getState()).fixtures.some(f => f.id === third.id && f.result)).toBe(false);
  });
});
