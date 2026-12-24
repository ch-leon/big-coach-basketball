import { beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateState } from '../../src/core/save';
import { bus, type Events } from '../../src/core/events';
import { advanceWeek, clearHeldWeek } from '../../src/core/time';
import { runMatch } from '../../src/match/club/match';
import { slotKey } from '../../src/core/storageKeys';
import { CURFEW_EXCHANGES, type CurfewSource } from '../../src/data/miniMissions';
import { traitLevel, TRAITS } from '../../src/data/traits';
import { releasedState } from '../../src/systems/freeagency';
import { getState, setState } from '../../src/core/state';
import { chooseEvent, eventChoiceProblem } from '../../src/systems/events';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { captureMiniMissionAbandon, chooseCurfewTrait, confirmMiniMission, setCurfewOmission } from '../../src/systems/miniMissionCommit';
import { miniMissionRisk } from '../../src/systems/miniMissions/advance';
import { miniMissionSelectionView } from '../../src/systems/miniMissions/selection';
import { withSuspension } from '../../src/systems/suspension';
import { active, curfewQuote, drawCurfew, earnCurfew, guard, kid, nextRegular, pick, startCurfew } from '../helpers/miniMissionCurfew';
import { playerBox } from '../helpers/result';
import { setCareerNamespace } from '../../src/core/storage/local';
import { miniMissionVariant } from '../../src/systems/miniMissions/variants';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { reload } from '../helpers/miniMissionMentoring';
import { bytes, clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

function kickOff() {
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started',m => {match=m;});
  advanceWeek();
  off();
  if (!match) throw Error('Expected a regular game');
  const {home,away,fixture,live} = match;
  return {home,away,fixture,live,own:home.clubId === getState().clubId ? home : away};
}

describe('Earn the jumper back (#1361)', () => {
  it('rejects a missing final week that would reopen a missed curfew step',async () => {
    await drawCurfew('hothead',true);
    const original = startCurfew().miniMissions.active!;
    playSlot();
    const ended = reload();
    expect(ended.miniMissions.results[0]).toMatchObject({phase:'ended',log:[{proof:'miss'}]});
    const forged = clone(ended);
    forged.miniMissions.results = [];
    forged.miniMissions.active = original;
    expect.soft(migrateState(clone(forged)).ok).toBe(false);
    const saved = bytes.get(slotKey(1));
    setState(forged);
    expect.soft(setCurfewOmission(original.terms.runKey,true)).toBeTruthy();
    expect(bytes.get(slotKey(1)) === saved).toBe(true);
    expect(reload().miniMissions.active).toBeNull();
  });

  it('requires every settled week, including forced pauses and byes, but no row for the live game',async () => {
    await drawCurfew('hothead',true);
    startCurfew();
    expect(setCurfewOmission(active().terms.runKey,true)).toBeNull();
    const {live} = kickOff();
    expect(live.onProgress?.(25,[])).toBe(true);
    clearHeldWeek();
    expect(reload().miniMissions.active?.log).toEqual([]);
    playSlot();
    const first = reload();
    const short = clone(first);
    Object.assign(short.miniMissions.active!,{log:[],used:0,won:0});
    expect.soft(migrateState(short).ok).toBe(false);
    setState(withSuspension(first,kid().id,1).state);
    for (const week of [6,7]) {
      playSlot();
      const settled = reload();
      const missing = clone(settled);
      expect(missing.miniMissions.active!.log.pop()).toMatchObject({slot:week,proof:'pause'});
      expect.soft(migrateState(missing).ok).toBe(false);
    }
    expect(active()).toMatchObject({won:1,used:1,log:[{proof:'out'},{proof:'pause'},{proof:'pause'}]});
  });

  it('quotes the substitute who recovers before kickoff and really takes the empty spot',async () => {
    const s = await drawCurfew();
    const sub = s.squad.find(p => p.id === s.lineup.bench[0])!;
    const others = s.squad.filter(p => p !== sub && !s.lineup.starters.includes(p.id)).map(p => p.id);
    setState({squad:s.squad.map(p => p.id === sub.id ? {...p,injuredWeeks:1} : others.includes(p.id) ? {...p,injuredWeeks:9} : p)});
    const q = curfewQuote();
    expect(q.cover).toMatchObject({short:false,starter:{id:sub.id,injuredWeeks:0}});
    expect(q.bench.map(p => p.id)).toContain(sub.id);
    expect(getState().squad.find(p => p.id === sub.id)!.injuredWeeks).toBe(1);
    const started = startCurfew();
    const selection = miniMissionSelectionView(started,active());
    expect(selection.starters[q.cover!.slot]).toBe(sub.id);
    playSlot();
    const sheet = reload().miniMissions.sheets.slice(-1)[0];
    expect(sheet.starters.filter(Boolean)).toHaveLength(5);
    expect(sheet.starters[q.cover!.slot]).toBe(sub.id);
  });

  it('excludes an already-owned destination and refuses incomplete invitations and active rulings',async () => {
    const s = await drawCurfew();
    const t = s.miniMissions.invitation!.terms;
    const variant = miniMissionVariant('missedCurfew')!;
    const options = (candidate: typeof s) => variant.options(candidate,t).filter(x => x.people[0]?.id === kid().id);
    expect(options(s)).toHaveLength(1);
    const both = clone(s);
    kid(both).traits.push({id:'lastLine',level:1});
    expect(options(both)).toEqual([]);
    expect(migrateState(both).ok).toBe(false);
    const older = clone(s);
    kid(older).age = 22;
    expect(options(older)).toEqual([]);
    for (const field of ['to','level','from']) {
      const bad = clone(s);
      Reflect.deleteProperty(bad.miniMissions.invitation!.terms,field);
      expect(migrateState(bad).ok).toBe(false);
    }
    const begun = startCurfew();
    for (const field of ['slot','incidentId','ruling']) {
      const bad = clone(begun);
      Reflect.deleteProperty(bad.miniMissions.active!.curfew!,field);
      expect(migrateState(bad).ok).toBe(false);
    }
  });

  it('pauses a voluntary omission when he is the only player who could take the field',async () => {
    await drawCurfew('hothead',true);
    const s = startCurfew();
    setState({squad:s.squad.map(p => p === kid() ? p : {...p,injuredWeeks:3})});
    expect(miniMissionSelectionView(getState(),active()).blocked).toMatch(/only fit/i);
    expect(miniMissionRisk(getState(),false)).toBeUndefined();
    playSlot();
    expect(reload().miniMissions.active).toMatchObject({won:0,used:0,log:[{proof:'pause'}]});
  });

  it('blocks legacy grants for a reserved skill and never offers him a second ruling',async () => {
    const s = await earnCurfew('razzleDazzle');
    const event = {id:'another',season:1,week:8,expiresAt:10,cardId:'specialistCoach',subjectId:kid().id};
    const problem = (trait:'razzleDazzle'|'playmaker'|'workhorse') => eventChoiceProblem(getState(),event,[{kind:'playerTrait',trait}]);
    expect(problem('razzleDazzle')).toMatch(/singlet/i);
    expect(problem('playmaker')).toMatch(/singlet/i);
    expect(problem('workhorse')).toBeUndefined();
    expect(chooseCurfewTrait(s.miniMissions.choices[0].runKey,'swap')).toBeNull();
    const saved = reload();
    expect(problem('razzleDazzle')).toMatch(/exchanged/i);
    expect(miniMissionVariant('missedCurfew')!.options(saved,s.miniMissions.results[0].terms).some(t => t.people[0]?.id === kid().id)).toBe(false);
  });

  it('retains the signed exchange and its source incident after season entry',async () => {
    const s = await earnCurfew();
    expect(chooseCurfewTrait(s.miniMissions.choices[0].runKey,'swap')).toBeNull();
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const closed = reload();
    const choice = previewLeagueEntry(closed,closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!choice.ok) throw Error(choice.message);
    const next = acceptLeagueEntry(closed,choice.preview);
    if (!next.ok) throw Error(next.message);
    expect(next.state.miniMissions.exchanges).toEqual(closed.miniMissions.exchanges);
    expect(next.state.miniMissions.results[0].curfew).toEqual(closed.miniMissions.results[0].curfew);
    expect(migrateState(clone(next.state)).ok).toBe(true);
  },120_000);

  it.each([false, true])('saves only the actual replacement’s match on the bench step (namesake: %s)', async (namesake) => {
    await drawCurfew();
    startCurfew();
    const {slot} = active().curfew!;
    playSlot();
    pick({kind:'bench',index:0});
    const { lineup, squad } = getState();
    const id = lineup.starters[slot]!;
    const name = squad.find(p => p.id === id)!.name;
    const otherId = lineup.starters.find(p => p && p !== id)!;
    if (namesake) setState({ squad: squad.map(p => p.id === otherId ? { ...p, name } : p) });
    const {home,away,fixture,live,own} = kickOff();
    expect(own.mission?.coverId).toBe(id);
    const result = runMatch(home,away,live);
    result.players = [playerBox({teamId:own.clubId,name,playerId:id,points:11,rebounds:4,assists:3}),
      playerBox({teamId:own.clubId,name:'Someone else',playerId:otherId,points:9}),
      playerBox({teamId:'opponents',name,playerId:id,points:20})];
    bus.emit('match:finished',{fixture,result});
    const s = reload();
    expect(active().curfew!.replacement).toEqual({id,name,points:11,rebounds:4,assists:3});
    const bad = clone(s);
    bad.miniMissions.active!.curfew!.replacement!.id = kid().id;
    expect(migrateState(bad).ok).toBe(false);
  });

  it('records his first steal or block after the exchange and rejects another man’s',async () => {
    const s = await earnCurfew();
    expect(chooseCurfewTrait(s.miniMissions.choices[0].runKey,'swap')).toBeNull();
    nextRegular();
    pick({kind:'starter',slot:4});
    const {home,away,fixture,live,own} = kickOff();
    const result = runMatch(home,away,live);
    expect(own.mission?.walls?.map(w => w.actorId)).toContain(kid().id);
    result.events = [{t:30,quarter:1,kind:'steal',teamId:own.clubId,player:'Someone else',playerId:'someone-else'},
      {t:90,quarter:1,kind:'block',teamId:own.clubId,player:kid().name,playerId:kid().id}];
    bus.emit('match:finished',{fixture,result});
    const after = reload();
    const play = after.miniMissions.exchanges![0].firstUse;
    expect(play).toMatchObject({skill:'brickWall',kind:'block',actorId:kid().id,quarter:1,t:90});
    const bad = clone(after);
    bad.miniMissions.exchanges![0].firstUse!.actorId = 'someone-else';
    expect(migrateState(bad).ok).toBe(false);
  },120_000);

  it.each([[349,'gambler','lastLine'],[133,'hothead','brickWall']] as const)(
    'offers the existing risky trait in an unmodified Australian career %i', async (seed,from,to) => {
      await leagueCareer(seed);
      const s = getState();
      expect(s.squad).toHaveLength(10);
      expect(s.squad.some(p => p.age <= 21 && p.traits.some(t => t.id === from))).toBe(true);
      playSlot();
      const state = reload();
      expect(miniMissionVariant('missedCurfew')).toBeDefined();
      expect(state.miniMissions.invitation?.terms).toMatchObject({kind:'missedCurfew',from,to,cost:0});
    });

  it.each([0,1,'default'] as const)('keeps ordinary reply %s with no mission',async answer => {
    const s = await drawCurfew();
    const event = s.miniMissions.invitation!.terms.eventId;
    if (answer === 'default') { playSlot(); playSlot(); }
    else chooseEvent(event,answer);
    const now = getState();
    expect(now.miniMissions).toMatchObject({active:null,invitation:null,choices:[],results:[]});
    expect(kid().suspendedWeeks ?? 0).toBe(answer === 1 ? 1 : 0);
    if (answer !== 'default') expect(kid().morale).toBe(kid(s).morale + (answer ? -5 : 8));
  });

  it('uses the existing stand-down once, pauses a later ban and fails an early start without a new ban',async () => {
    const s = await drawCurfew();
    const q = curfewQuote();
    startCurfew();
    expect(active().curfew).toMatchObject({ruling:'ban',incidentId:q.eventId});
    expect(kid().suspendedWeeks).toBe(1);
    expect(kid().morale).toBe(kid(s).morale - 5);
    expect(miniMissionSelectionView(getState(),active())).toMatchObject({projected:1,proof:'out'});
    expect(miniMissionRisk(getState(),false)).toBeUndefined();
    playSlot();
    reload();
    expect(kid().suspendedWeeks).toBe(0);
    expect(active()).toMatchObject({won:1,used:1,curfew:{servedAt:5},log:[{proof:'out',reason:expect.stringMatching(/ban/i)}]});
    setState(withSuspension(getState(),kid().id,1).state);
    expect(miniMissionRisk(getState(),false)).toBeUndefined();
    playSlot();
    reload();
    expect(active()).toMatchObject({won:1,used:1,log:[{proof:'out'},{proof:'pause'}]});
    nextRegular();
    expect(miniMissionRisk(getState(),false)).toMatchObject({lineup:true,irreversible:true,fix:expect.stringMatching(/bench/)});
    playSlot();
    const after = reload();
    expect(after.miniMissions).toMatchObject({active:null,choices:[],results:[{phase:'ended',won:1,used:2}]});
    expect(kid().suspendedWeeks).toBe(0);
  });

  it('saves the actual mouthguard ruling, pauses a different ban and omits a fit player from the whole ten-man side once',async () => {
    await drawCurfew('hothead',true);
    const s = startCurfew();
    const {runKey,eventId} = active().terms;
    expect(active().curfew).toMatchObject({ruling:'mouthguard',incidentId:eventId});
    expect(kid().suspendedWeeks ?? 0).toBe(0);
    expect(miniMissionRisk(s,false)).toMatchObject({irreversible:true,lineup:true});
    setState(withSuspension(s,kid().id,1).state);
    playSlot();
    reload();
    expect(active()).toMatchObject({won:0,used:0,log:[{proof:'pause'}]});
    expect(setCurfewOmission(runKey,true)).toBeNull();
    reload();
    expect(miniMissionSelectionView(getState(),active())).toMatchObject({projected:1,proof:'out'});
    expect(miniMissionSelectionView(getState(),active()).bench).not.toContain(kid().id);
    expect(setCurfewOmission(runKey,false)).toBeNull();
    expect(miniMissionRisk(getState(),true)?.irreversible).toBe(true);
    expect(setCurfewOmission(runKey,true)).toBeNull();
    playSlot();
    const after = reload();
    const sheet = after.miniMissions.sheets.slice(-1)[0];
    expect(sheet.starters).not.toContain(kid().id);
    expect(sheet.starters.filter(Boolean)).toHaveLength(5);
    expect(sheet.bench).not.toContain(kid().id);
    expect(active()).toMatchObject({won:1,used:1});
    expect(setCurfewOmission(runKey,true)).toBeTruthy();
    nextRegular();
    pick({kind:'bench',index:0});
    playSlot();
    expect(reload().miniMissions.sheets.slice(-1)[0].bench).toContain(kid().id);
    expect(active().won).toBe(2);
  });

  it('allows the same voluntary omission after a trial has served the ban early',async () => {
    await leagueCareer(133);
    playSlot();
    startCurfew();
    nextRegular();
    expect(active().won).toBe(0);
    expect(active().curfew?.servedAt).toBeTruthy();
    expect(miniMissionRisk(getState(),false)?.lineup).toBe(true);
    expect(setCurfewOmission(active().terms.runKey,true)).toBeNull();
    playSlot();
    expect(reload().miniMissions.active?.won).toBe(1);
  });

  it('rechecks stale gear, changed skills and the original ban on abandonment',async () => {
    await drawCurfew();
    const stale = curfewQuote();
    guard();
    expect(confirmMiniMission(stale)).toMatchObject({ok:false,reason:'changed'});
    const s = getState();
    const q = curfewQuote();
    setState({squad:s.squad.map(p => p === kid() ? {...p,traits:[]} : p)});
    expect(confirmMiniMission(q).ok).toBe(false);
    setState({squad:s.squad});
    startCurfew();
    const end = captureMiniMissionAbandon(active().terms.runKey);
    if (!end.ok) throw Error(end.message);
    expect(confirmMiniMission(end.preview).ok).toBe(true);
    expect(kid(reload()).suspendedWeeks).toBe(1);
  });

  it.each(Object.keys(CURFEW_EXCHANGES) as CurfewSource[])('exchanges %s once at its signed level, including reloads',async from => {
    const s = await earnCurfew(from);
    const [claim] = s.miniMissions.choices;
    const to = CURFEW_EXCHANGES[from];
    const {runKey} = claim;
    expect(traitLevel(kid().traits,from)).toBe(2);
    expect(s.miniMissions.results[0].curfew?.decision).toBe('pending');
    expect(miniMissionRisk(s,true)).toMatchObject({choice:true,runKey});
    expect(chooseCurfewTrait(runKey,'swap')).toBeNull();
    const saved = reload();
    expect(kid().traits).toEqual([{id:to,level:2}]);
    expect(saved.miniMissions.choices).toEqual([]);
    expect(saved.miniMissions.exchanges).toMatchObject([{runKey,player:{id:kid().id},from,to,level:2,week:8,season:1}]);
    expect(saved.miniMissions.results[0].reason).toContain(TRAITS[from].name + ' II');
    expect(saved.miniMissions.results[0].reason).toContain(TRAITS[to].name + ' II');
    expect(chooseCurfewTrait(runKey,'swap')).toBeTruthy();
    expect(chooseCurfewTrait(runKey,'keep')).toBeTruthy();
    expect(kid(reload()).traits).toEqual([{id:to,level:2}]);
    const sale = releasedState(saved,kid().id);
    if (!('state' in sale)) throw Error('Expected a release');
    expect(sale.released.traits).toEqual(kid().traits);
    expect(migrateState(clone(sale.state)).ok).toBe(true);
    for (const change of [
      (v:typeof s) => { delete v.miniMissions.exchanges; },
      (v:typeof s) => { v.miniMissions.exchanges![0].level = 1; },
      (v:typeof s) => { v.miniMissions.results[0].curfew!.incidentId = 'karaoke'; },
      (v:typeof s) => { v.miniMissions.results[0].log[1].proof = 'start'; },
      (v:typeof s) => { kid(v).traits.push({id:from,level:2}); },
      (v:typeof s) => { v.miniMissions.choices.push(claim); },
      (v:typeof s) => { delete v.miniMissions.results[0].curfew; },
    ]) {
      const forged = clone(saved);
      change(forged);
      expect(migrateState(forged).ok,String(change)).toBe(false);
    }
  });

  it('preserves historical wording but still checks the recorded decision against its claim and receipt',async () => {
    const earned = await earnCurfew();
    expect(chooseCurfewTrait(earned.miniMissions.choices[0].runKey,'swap')).toBeNull();
    for (const state of [earned,reload()]) {
      const old = clone(state);
      const result = old.miniMissions.results[0];
      const reason = result.curfew!.decision === 'pending' ? 'Earned a trait choice.' : 'Traded Hothead for Brick Wall.';
      result.reason = reason;
      const migrated = migrateState(clone(old));
      expect.soft(migrated.ok && migrated.state.miniMissions.results[0].reason).toBe(reason);
      result.reason = ' ';
      expect(migrateState(clone(old)).ok).toBe(false);
      result.reason = reason;
      result.curfew!.decision = 'keep';
      expect(migrateState(clone(old)).ok).toBe(false);
    }
  });

  it.each(['keep','default','left'] as const)('leaves both names on the record after %s without changing the trait',async decision => {
    const s = await earnCurfew();
    const {runKey} = s.miniMissions.choices[0];
    if (decision === 'default') playSlot();
    if (decision === 'keep') expect(chooseCurfewTrait(runKey,'keep')).toBeNull();
    const departed = decision === 'left' && releasedState(s,kid().id);
    const saved = departed && 'state' in departed ? departed.state : reload();
    const result = saved.miniMissions.results[0];
    expect(result.curfew?.decision).toBe(decision);
    expect(result.reason).toContain('Hothead II');
    expect(result.reason).toContain('Brick Wall II');
    expect(saved.miniMissions.choices).toEqual([]);
    expect(saved.miniMissions.exchanges).toBeUndefined();
    expect(migrateState(clone(saved)).ok).toBe(true);
    if (decision !== 'left') expect(kid().traits).toEqual([{id:'hothead',level:2}]);
  });

  it('requires the original source level and a durable write to consume the earned choice',async () => {
    const s = await earnCurfew();
    const {runKey} = s.miniMissions.choices[0];
    for (const change of [
      (v:typeof s) => { kid(v).traits[0].level = 3; },
      (v:typeof s) => { kid(v).traits.push({id:'brickWall',level:1}); },
      (v:typeof s) => { v.miniMissions.choices = []; },
      (v:typeof s) => { v.miniMissions.results[0].curfew!.servedAt = 7; },
      (v:typeof s) => { v.miniMissions.results[0].log.splice(2,1); },
      (v:typeof s) => { delete v.miniMissions.results[0].curfew!.replacement; },
      (v:typeof s) => { v.miniMissions.results[0].curfew!.replacement!.points = -1; },
    ]) {
      const forged = clone(s);
      change(forged);
      expect(migrateState(forged).ok,String(change)).toBe(false);
      setState(forged);
      expect(chooseCurfewTrait(runKey,'swap')).toBeTruthy();
      reload();
    }
    const previous = bytes.get(slotKey(1));
    const fail = vi.spyOn(localStorage, 'setItem').mockImplementation((key,value) => {
      if (key === slotKey(1)) throw Error('quota');
      bytes.set(key,value);
    });
    expect(chooseCurfewTrait(runKey,'swap')).toMatch(/save/i);
    expect(getState().miniMissions.choices).toEqual(s.miniMissions.choices);
    expect(previous).toBe(bytes.get(slotKey(1)));
    fail.mockRestore();
    reload();
    expect(chooseCurfewTrait(runKey,'swap')).toBeNull();
    expect(kid(reload()).traits).toEqual([{id:'brickWall',level:2}]);
  });

  it('pauses an impossible bench step when automatic cover pulls the last fit reserve off the bench', async () => {
    await drawCurfew();
    startCurfew();
    playSlot();
    pick({kind:'bench',index:0});
    const s = getState();
    setState({squad:s.squad.map(p => p.id === s.lineup.starters[1] || p !== kid() && !s.lineup.starters.includes(p.id) ? {...p,injuredWeeks:3} : p)});
    expect(miniMissionRisk(getState(),false)).toBeUndefined();
    expect(miniMissionSelectionView(getState(),active()).blocked).toMatch(/bench/i);
    playSlot();
    const saved = reload();
    expect(saved.miniMissions.sheets[1].starters).toContain(kid().id);
    expect(saved.miniMissions.active).toMatchObject({won:1,used:1,log:[{proof:'out'},{proof:'pause',reason:expect.stringMatching(/bench/i)}]});
    nextRegular();
    playSlot();
    expect(reload().miniMissions.active?.won).toBe(2);
  });
});
