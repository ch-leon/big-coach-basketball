// What a player says at renewal about Give me three games (#1777).
import { beforeEach, describe, expect, it } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { migrateState } from '../../src/core/save';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { advanceWeek } from '../../src/core/time';
import { renewalAsk } from '../../src/systems/cap';
import { renewalRefusal, renewEarly } from '../../src/systems/contracts';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { captureMiniMissionAbandon, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { promiseWords, startsPromise } from '../../src/systems/miniMissions/promises';
import { miniMissionDates } from '../../src/systems/miniMissions/settle';
import { finishMatch, playSlot } from '../helpers/clubLoopCareer';
import { accept, cash, draw, ezra, reload, start } from '../helpers/miniMissionDiscovery';
import { clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const promise = (s = getState()) => startsPromise(s,ezra(s).id);
const hurt = (injuredWeeks: number) => setState({squad:getState().squad.map(p => p.id === ezra().id ? {...p,injuredWeeks} : p)});
function playOut() {
  for (let i = 0; getState().miniMissions.active && i < 30; i++) playSlot();
  return reload();
}
/** A match he comes out of with an injury. */
function playAndHurt(weeks: number) {
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  hurt(weeks);
  finishMatch(match!);
}

describe('the outcome he remembers', () => {
  it('says nothing before a promise, while it runs or about anyone else', async () => {
    const s = await draw();
    expect(promise(s)).toBeUndefined();
    expect(promise(accept())).toBeUndefined();
    start(ezra().id);
    const done = playOut();
    expect(done.squad.filter(p => startsPromise(done,p.id)).map(p => p.id)).toEqual([ezra().id]);
  });

  it('remembers three starts as kept, with the week it finished', async () => {
    await draw();
    accept();
    start(ezra().id);
    const s = playOut();
    expect(promise(s)).toEqual({playerId:ezra().id,outcome:'kept',season:1,week:12});
    expect(promiseWords(promise(s)!)).toMatchObject({when:'Season 1 · Week 12',short:'You kept your word'});
  });

  it('remembers a second game on the bench as broken', async () => {
    await draw();
    accept();
    start(cash().id);
    const s = playOut();
    expect(s.miniMissions.results[0]).toMatchObject({phase:'ended',used:2,won:0});
    expect(promise(s)).toMatchObject({outcome:'broken',season:1,week:11});
  });

  it('remembers a promise the coach called off as broken', async () => {
    const quote = (await draw(), captureMiniMissionAbandon(accept().miniMissions.active!.terms.runKey));
    if (!quote.ok) throw Error(quote.message);
    expect(confirmMiniMission(quote.preview).ok).toBe(true);
    expect(promise(reload())).toMatchObject({outcome:'broken',season:1,week:9});
  });

  it('blames nobody when the coach ends a run a long absence had already finished', async () => {
    await draw();
    const {runKey} = accept().miniMissions.active!.terms;
    hurt(40);
    const quote = captureMiniMissionAbandon(runKey);
    if (!quote.ok) throw Error(quote.message);
    expect(confirmMiniMission(quote.preview).ok).toBe(true);
    expect(promise(reload())).toMatchObject({outcome:'interrupted',season:1,week:9});
  });

  it('remembers an injury that ends the run as cut short, even after a game on the bench', async () => {
    await draw();
    accept();
    start(cash().id);
    playSlot();
    hurt(40);
    const s = playOut();
    expect(s.miniMissions.results[0]).toMatchObject({phase:'ended',used:1});
    expect(promise(s)).toMatchObject({outcome:'interrupted',season:1});
  });

  it.each(['start','bench'])('remembers an injury from the match itself as cut short (%s)', async from => {
    await draw();
    accept();
    start(from === 'start' ? ezra().id : cash().id);
    playAndHurt(40);
    const s = reload();
    expect(s.miniMissions.results[0]).toMatchObject({phase:'ended',used:1,won:Number(from === 'start'),
      ...(from === 'bench' ? {reason:'An enforced absence left too few chances this season.'} : {})});
    expect(promise(s)).toMatchObject({outcome:'interrupted'});
  });

  it('remembers a missed start as broken once no spare game is left to make it up', async () => {
    await draw();
    accept();
    // Out hurt until exactly three games are left, then fit and on the bench.
    const dates = () => miniMissionDates(getState(),getState().miniMissions.active!);
    while (dates().length > 3) { hurt(2); playSlot(); hurt(0); }
    while (dates()[0]!.week !== getState().week) playSlot();
    start(cash().id);
    playSlot();
    const s = reload();
    expect(s.miniMissions.results[0]).toMatchObject({phase:'ended',used:1,reason:'A missed start left too few games this season.'});
    expect(promise(s)).toMatchObject({outcome:'broken'});
  }, 120_000);

  it('gives an older save the benefit of the doubt when its reason does not say', async () => {
    await draw();
    accept();
    start(cash().id);
    playAndHurt(40);
    const old = clone(reload());
    old.miniMissions.results[0]!.reason = 'Too few eligible dates remain this season.';
    expect(migrateState(clone(old)).ok).toBe(true);
    expect(promise(old)).toMatchObject({outcome:'interrupted'});
  });

  it('says nothing about a run that ended because he left', async () => {
    await draw();
    accept();
    start(cash().id);
    const s = clone(playOut());
    s.miniMissions.results[0]!.reason = `${ezra().name} left the club.`;
    expect(promise(s)).toBeUndefined();
  });

  it('uses his latest promise', async () => {
    await draw();
    accept();
    start(cash().id);
    const s = clone(playOut());
    const [last] = s.miniMissions.results;
    s.miniMissions.results = [{...last!,phase:'complete'},last!];
    expect(promise(s)?.outcome).toBe('kept');
    // A new one under way speaks for itself.
    const {closedAt:_,reason:__,reviewed:___,...run} = last!;
    s.miniMissions.active = {...run,phase:'active'};
    expect(promise(s)).toBeUndefined();
  });
});

describe('what stays on file', () => {
  it.each([['kept',ezra],['broken',cash]] as const)('carries a %s promise through reloads and into next season', async (outcome, starter) => {
    await draw();
    accept();
    start(starter().id);
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const closed = reload();
    const before = promise(closed);
    expect(before).toMatchObject({outcome,season:1});
    const pick = previewLeagueEntry(closed,closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!pick.ok) throw Error(pick.message);
    const next = acceptLeagueEntry(closed,pick.preview);
    if (!next.ok) throw Error(next.message);
    const loaded = migrateState(clone(next.state));
    if (!loaded.ok) throw Error(loaded.reason);
    expect(loaded.state.season).toBe(2);
    expect(startsPromise(loaded.state,before!.playerId)).toEqual(before);
    // Weeks count from that season's own start, not the career's.
    loaded.state.history.find(h => h.season === 1)!.league!.startInterval = 4;
    expect(startsPromise(loaded.state,before!.playerId)?.week).toBe(before!.week! - 4);
  }, 120_000);

  it('loads a save from before mini missions with nothing to say', async () => {
    await draw();
    const { miniMissions:_, ...old } = clone(getState());
    const s = { ...old, history:[] } as unknown as GameState;
    expect(startsPromise(s,ezra().id)).toBeUndefined();
  });
});

it('changes no price, refusal, match result or money', async () => {
  await draw();
  accept();
  start(cash().id);
  const broken = clone(playOut());
  expect(promise(broken)?.outcome).toBe('broken');
  const forgotten = clone(broken);
  forgotten.miniMissions.results = [];
  const play = (from: GameState) => {
    loadState(clone(from));
    const ask = renewalAsk(ezra(),false);
    const refusal = renewalRefusal(getState(),ezra());
    const renewal = renewEarly(getState(),ezra().id);
    for (let i = 0; i < 4; i++) playSlot();
    const { miniMissions:_, ...rest } = getState();
    return clone({ask,refusal,renewal,rest});
  };
  const withPromise = play(broken);
  const without = play(forgotten);
  expect(withPromise.rest.week).toBe(broken.week + 4);
  expect(withPromise).toEqual(without);
}, 120_000);
