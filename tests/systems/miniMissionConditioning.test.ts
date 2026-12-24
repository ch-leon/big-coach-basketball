import { beforeEach, describe, expect, it } from 'vitest';
import { migrateState } from '../../src/core/save';
import { getState, loadState, setState, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { cardById } from '../../src/data/events';
import { miniMissionRunKey } from '../../src/data/miniMissions';
import { traitLevel, withTrait } from '../../src/data/traits';
import { chooseEvent } from '../../src/systems/events';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { commitLineup, placeAt } from '../../src/systems/lineup';
import { miniMissionRisk } from '../../src/systems/miniMissions/advance';
import { miniMissionFixtureFact } from '../../src/systems/miniMissions/facts';
import { miniMissionCandidates } from '../../src/systems/miniMissions/offers';
import { miniMissionBooking, settleMiniMissions } from '../../src/systems/miniMissions/settle';
import { validMiniMissions } from '../../src/systems/miniMissions/validation';
import { developRivalsWeek, rivalMeanStrength } from '../../src/systems/rivals';
import { makeRng } from '../../src/utils/rng';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { captureMiniMissionAbandon, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { lessonXp } from '../../src/systems/training';
import { playSlot } from '../helpers/clubLoopCareer';
import { acceptConditioning, active, bench, conditioningQuote, drawConditioning, game, nextGame, start, dane } from '../helpers/miniMissionConditioning';
import { reload } from '../helpers/miniMissionMentoring';
import { clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

function editPlayer(change: Partial<Player>, id = dane().id) {
  setState({squad:getState().squad.map(p => p.id === id ? {...p,...change} : p)});
}
function transferOut() {
  const s = getState();
  const buyer = s.league.clubs.find(c => c.id !== s.clubId && c.squad!.length < 12)!.id;
  const move = transferBetweenClubs(s,s.clubId,buyer,dane().id,14500);
  if (!move.ok) throw Error(move.message);
  return move.state;
}

const workhorse = () => traitLevel(dane().traits,'workhorse');

describe('Two weeks on the stairs (#1362)', () => {
  it.each([0,1,'timeout'] as const)('still offers the ordinary answer %s without a bench commitment', async choice => {
    const s = await drawConditioning();
    const q = conditioningQuote();
    if (choice === 'timeout') {
      for (let i = 0; i < 2; i++) playSlot();
    } else {
      expect(chooseEvent(q.eventId,choice)).toBe(true);
      expect(getState().money).toBe(s.money-(choice ? 0 : 8000));
    }
    expect(getState().miniMissions).toMatchObject({invitation:null,active:null});
    expect(confirmMiniMission(q).ok).toBe(false);
    expect(workhorse()).toBe(choice === 0 ? 1 : 0);
    expect(lessonXp(getState(),dane())).toBe(choice === 0 ? 18 : 15);
  });

  it('charges once and upgrades only on the second settled bench sheet', async () => {
    const s = await drawConditioning();
    const q = conditioningQuote();
    expect(q.terms).toMatchObject({cost:8000,stamina:28,ceiling:47});
    expect(q.conditioning).toMatchObject({weekly:15,paid:18,finished:19.8,starter:72,bench:36});
    expect(workhorse()).toBe(0);
    const paid = acceptConditioning();
    expect(paid.money).toBe(s.money-8000);
    expect(paid.finance[0].events).toBe(s.finance[0].events-8000);
    expect(workhorse()).toBe(1);
    bench();
    expect(active()).toMatchObject({earned:0,projected:1});
    expect(game().miniMissions.active).toMatchObject({won:1,used:1});
    expect(dane().stats.stamina).toBe(28);
    expect(workhorse()).toBe(1);
    const end = game();
    expect(end.miniMissions.active).toBeNull();
    expect(end.miniMissions.results[0]).toMatchObject({phase:'complete',won:2,used:2});
    expect(workhorse()).toBe(2);
    expect(dane().stats.stamina).toBe(34);
    expect(lessonXp(end,dane())).toBeCloseTo(19.8);
    const before = dane().level! * 100 + dane().xp!;
    playSlot();
    const saved = reload();
    expect(saved.miniMissions.conditioning?.[0].training).toMatchObject({week:end.week,level:2,xp:expect.closeTo(19.8)});
    const appearance = saved.miniMissions.sheets[1].slot === end.week ? 39.6 : 0;
    expect(dane().level! * 100 + dane().xp! - before).toBeCloseTo(19.8+appearance);
  });

  it('requires two actual starts, an unused Workhorse slot and six shown Stamina points', async () => {
    const s = clone(await drawConditioning());
    s.miniMissions.invitation = null;
    s.miniMissions.offered = [];
    s.miniMissions.lastOfferedAt = null;
    const p = dane(s);
    const eligible = () => miniMissionCandidates(s,s.week,[cardById('specialistCoach')!])
      .some(c => c.options.some(t => t.people[0]?.id === p.id));
    expect(eligible()).toBe(true);
    for (const change of [{age:22},{junior:true},{departed:true},{injuredWeeks:1},{suspendedWeeks:1},
      {position:'SG'},{ceilings:{}},{traits:withTrait([],'workhorse')},
      {stats:{...p.stats,stamina:42}},{stats:{...p.stats,stamina:47}}]) {
      const index = s.squad.indexOf(p);
      Object.assign(s.squad[index] = {...p},change);
      expect(eligible(),JSON.stringify(change)).toBe(false);
      s.squad[index] = p;
    }
    p.stats.stamina = 41;
    expect(eligible()).toBe(true);
    s.miniMissions.sheets[0].starters[4] = null;
    expect(eligible()).toBe(false);
  });

  it('shows the actual paid side when a starter returns before kick-off', async () => {
    const s = await drawConditioning();
    const id = s.lineup.starters[0]!;
    editPlayer({injuredWeeks:1},id);
    const q = conditioningQuote();
    expect(q.starters[0]?.id).toBe(id);
    expect(q.conditioning!.cover).toContain(s.squad.find(p => p.id === s.lineup.bench[0])!.name);
  });

  it('refuses a stale preview after a point cuts the reward or someone else grants Workhorse', async () => {
    const s = await drawConditioning();
    const q = conditioningQuote();
    editPlayer({stats:{...dane().stats,stamina:42}});
    expect(confirmMiniMission(q).ok).toBe(false);
    editPlayer({stats:s.squad.find(p => p.id === dane().id)!.stats,traits:withTrait([],'workhorse')});
    expect(confirmMiniMission(q).ok).toBe(false);
    expect(getState().money).toBe(s.money);
    expect(chooseEvent(q.eventId,1)).toBe(true);
  });

  it('warns before spending a spare and before the last miss, leaving the paid session intact', async () => {
    await drawConditioning();
    const s = acceptConditioning();
    const id = dane().id;
    const weeks = active().dates.map(d => d.week);
    expect(miniMissionBooking(s,id,[weeks[0]])).toBeTruthy();
    expect(miniMissionBooking(s,id,[weeks[1]])).toBeTruthy();
    expect(miniMissionBooking(s,id,[weeks[2]])).toBeUndefined();
    expect(miniMissionRisk(s,true)?.text).toMatch(/spare.*bench/i);
    const miss = game();
    expect(miss.miniMissions.active).toMatchObject({won:0,used:1});
    expect(active().last?.reason).toMatch(/started/i);
    nextGame();
    expect(miniMissionRisk(getState(),false)).toMatchObject({lineup:true,irreversible:true,text:expect.stringMatching(/ends.*Workhorse I/i)});
    const run = getState().miniMissions.active!;
    const standing = miss.miniMissions.sheets[1];
    const reserves = [...standing.bench];
    const starters = standing.starters.map(p => p === id ? reserves.shift()! : p);
    const sheet = {...standing,starters,bench:reserves};
    expect(miniMissionFixtureFact(run,{sheet,season:1,home:true,clubId:s.clubId,unavailable:[]})).toMatchObject({proof:'miss',reason:expect.stringMatching(/left out/i)});
    const end = game();
    expect(end.miniMissions.results[0]).toMatchObject({phase:'ended',won:0,used:2});
    expect(workhorse()).toBe(1);
    expect(dane().stats.stamina).toBe(28);
  });

  it('retains a paid session and the first bench appearance after abandonment or sale', async () => {
    await drawConditioning();
    acceptConditioning();
    bench();
    const first = game();
    const sale = transferOut();
    expect(sale.miniMissions.results[0]).toMatchObject({phase:'ended',won:1,reason:expect.stringContaining('Dane')});
    expect(validMiniMissions(sale)).toBe(true);
    const q = captureMiniMissionAbandon(first.miniMissions.active!.terms.runKey);
    if (!q.ok) throw Error(q.message);
    expect(confirmMiniMission(q.preview).ok).toBe(true);
    const end = reload();
    expect(end.money).toBe(first.money);
    expect(dane(end)).toEqual(dane(first));
    expect(workhorse()).toBe(1);
    expect(end.miniMissions.results[0].phase).toBe('ended');
  });

  it('pauses for forced cover, including a saved bench player needed in a five-man side', async () => {
    await drawConditioning();
    acceptConditioning();
    bench();
    const s = getState();
    const others = s.squad.filter(p => p.id !== dane().id).slice(0,s.squad.length-5);
    for (const p of others) editPlayer({injuredWeeks:2},p.id);
    expect(active().blocked).toMatch(/no bench/i);
    playSlot();
    expect(reload().miniMissions.active).toMatchObject({won:0,used:0,log:[{proof:'pause',reason:expect.stringMatching(/no bench/i)}]});
    nextGame();
    editPlayer({suspendedWeeks:1});
    expect(active().blocked).toMatch(/suspended/i);
    playSlot();
    expect(reload().miniMissions.active).toMatchObject({won:0,used:0});
  });

  it('recommends another reserve when automatic cover promotes the trainee off the bench', async () => {
    await drawConditioning();
    acceptConditioning();
    bench();
    const s = getState();
    const id = dane().id;
    // He is the only named substitute. The spare reserve can still
    // fill the gap if the coach explicitly picks him in the starting five.
    // Auto-fill picks the best rating (#1451). Keep the spare reserves below him so he is promoted.
    setState({lineup:{...s.lineup,bench:[id]},squad:s.squad.map(p => s.lineup.starters.includes(p.id) || p.id === id ? p
      : {...p,stats:Object.fromEntries(Object.entries(p.stats).map(([k,v]) => [k,Math.max(1,v-25)])) as unknown as Player['stats']})});
    const vacancy = 4;
    editPlayer({injuredWeeks:2},s.lineup.starters[vacancy]!);
    const v = active();
    expect(v.spot).toEqual({kind:'starter',slot:vacancy});
    expect(v.cover!.id).not.toBe(id);
    expect(v.projected).toBe(0);
    commitLineup(placeAt(getState().lineup,v.spot!,v.cover!.id));
    expect(active().projected).toBe(1);
    expect(game().miniMissions.active?.won).toBe(1);
  });

  it('calculates the appearance gap with Young Gun and keeps a higher independently earned trait', async () => {
    await drawConditioning();
    editPlayer({traits:withTrait(dane().traits,'youngGun')});
    expect(conditioningQuote().conditioning?.gap).toBeCloseTo(46.8);
    acceptConditioning();
    bench();
    game();
    editPlayer({traits:withTrait(dane().traits,'workhorse',3),stats:{...dane().stats,stamina:44}});
    start();
    // Spending the spare, then starting again, would risk the Stamina bonus alone.
    game();
    nextGame();
    expect(miniMissionRisk(getState(),true)?.text).toContain('keeps Workhorse III');
    bench();
    expect(active().reward).toMatch(/Workhorse III.*\+3 Stamina/);
    const end = game();
    expect(dane().stats.stamina).toBe(47);
    expect(workhorse()).toBe(3);
    expect(settleMiniMissions(end,{}).squad).toEqual(end.squad);
    const id = dane().id;
    const sale = transferOut();
    const moved = sale.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === id)!;
    expect(moved.stats.stamina).toBe(47);
    expect(traitLevel(moved.traits,'workhorse')).toBe(3);
    expect(migrateState(sale).ok).toBe(true);
  });

  it('keeps the original bars after a rival reduces a young player’s Stamina, including a return transfer', async () => {
    await drawConditioning();
    acceptConditioning();
    bench();
    game();
    editPlayer({stats:{...dane().stats,stamina:41}});
    const finished = game();
    const id = dane().id;
    const changed = clone(finished);
    dane(changed).stats.stamina--;
    expect(validMiniMissions(changed)).toBe(false);
    const sale = transferOut();
    const club = sale.league.clubs.find(c => c.squad?.some(p => p.id === id))!;
    const rng = makeRng(7);
    const target = rivalMeanStrength([club])-4;
    // The rival league anchor can pull a 19-year-old down at his new club.
    let developed = club;
    for (let i = 0; i < 100 && developed.squad!.find(p => p.id === id)!.stats.stamina === 47; i++)
      developed = developRivalsWeek([developed],rng,sale.clubId,target)[0];
    const moved = developed.squad!.find(p => p.id === id)!;
    expect(moved.stats.stamina).toBeLessThan(47);
    sale.league.clubs = sale.league.clubs.map(c => c === club ? developed : c);
    expect(validMiniMissions(sale)).toBe(true);
    const returned = transferBetweenClubs(sale,club.id,sale.clubId,id,14500);
    if (!returned.ok) throw Error(returned.message);
    expect(validMiniMissions(returned.state)).toBe(true);
    expect(dane(returned.state).stats.stamina).toBe(moved.stats.stamina);
    expect(returned.state.miniMissions.conditioning).toEqual(finished.miniMissions.conditioning);
  });

  it('reports actual pre-recovery XP and keeps a single award through annual entry', async () => {
    await drawConditioning();
    acceptConditioning();
    bench();
    game();
    const end = game();
    editPlayer({injuredWeeks:1});
    playSlot();
    const after = reload();
    const receipt = after.miniMissions.conditioning![0];
    expect(receipt.training).toMatchObject({week:end.week,level:2,injured:true,xp:expect.closeTo(5.94)});
    const altered = clone(after);
    altered.miniMissions.conditioning![0].youngGun = true;
    expect(validMiniMissions(altered)).toBe(false);
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const closed = reload();
    const pick = previewLeagueEntry(closed,closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!pick.ok) throw Error(pick.message);
    const next = acceptLeagueEntry(closed,pick.preview);
    if (!next.ok) throw Error(next.message);
    expect(next.state.miniMissions.conditioning).toEqual([receipt]);
    expect(migrateState(clone(next.state)).ok).toBe(true);
    const history = clone(next.state);
    history.miniMissions.conditioning![0].training!.xp = 19.8;
    expect(validMiniMissions(history)).toBe(false);
    // An archived appointment could never have been offered during trials.
    const result = history.miniMissions.results.find(r => r.terms.runKey === receipt.runKey)!;
    delete history.miniMissions.conditioning;
    history.miniMissions.results = [result];
    Object.assign(result,{phase:'ended',acceptedAt:2,closedAt:2,won:0,used:0,log:[]});
    result.terms.eventId = 'specialistCoach-s1w2';
    result.terms.runKey = miniMissionRunKey(1,history.clubId,result.terms.eventId);
    expect(validMiniMissions(history)).toBe(false);
    loadState(next.state);
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const second = reload();
    const entry = previewLeagueEntry(second,second.competitions!.leagueCareer!.accepted!.leagueId);
    if (!entry.ok) throw Error(entry.message);
    const third = acceptLeagueEntry(second,entry.preview);
    if (!third.ok) throw Error(third.message);
    expect(third.state.miniMissions.conditioning).toEqual([receipt]);
    expect(migrateState(clone(third.state)).ok).toBe(true);
  },120_000);

  it('warns on the real auto-spend threshold for the guaranteed weekly and bench awards', async () => {
    await drawConditioning();
    const s = acceptConditioning();
    bench();
    setState({settings:{...s.settings,spendPointsMyself:false},training:{focus:'stamina'}});
    editPlayer({stats:{...dane().stats,stamina:41},unspentPoints:0,xp:45});
    expect(miniMissionRisk(getState(),false)).toBeUndefined();
    editPlayer({xp:46});
    expect(miniMissionRisk(getState(),false)).toMatchObject({lineup:false,text:expect.stringMatching(/Stamina.*\+6 → \+5/)});
    start();
    expect(miniMissionRisk(getState(),true)).toMatchObject({lineup:true,text:expect.stringMatching(/bench.*Stamina.*\+6 → \+5/i)});
  });

  it('validates the invitation, paid trait, actual sheets, every dated row and permanent receipt', async () => {
    const offered = clone(await drawConditioning());
    const terms = offered.miniMissions.invitation!.terms;
    Object.assign(terms,{cost:0});
    expect(validMiniMissions(offered)).toBe(false);
    Object.assign(terms,{cost:8000,stamina:42});
    expect(validMiniMissions(offered)).toBe(false);
    const paid = clone(acceptConditioning());
    dane(paid).traits = [];
    expect(validMiniMissions(paid)).toBe(false);
    bench();
    const first = clone(game());
    first.miniMissions.active!.log = [];
    first.miniMissions.active!.won = first.miniMissions.active!.used = 0;
    expect(validMiniMissions(first)).toBe(false);
    const end = clone(game());
    expect(validMiniMissions(end)).toBe(true);
    const bad = clone(end);
    delete bad.miniMissions.conditioning;
    expect(validMiniMissions(bad)).toBe(false);
    const sheet = end.miniMissions.sheets[1];
    [sheet.bench[0],sheet.starters[4]] = [sheet.starters[4]!,sheet.bench[0]];
    expect(validMiniMissions(end)).toBe(false);
  });
});
