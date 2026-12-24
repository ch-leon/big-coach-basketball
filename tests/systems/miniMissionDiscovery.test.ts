import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { applyTuning } from '../../src/match/league/tuning';
import { advanceUntil } from '../../src/core/advance';
import { migrateState } from '../../src/core/save';
import { getState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import type { MiniMissionTerms } from '../../src/data/miniMissions';
import { awardReplayCeilings } from '../../src/systems/assignmentTraining';
import { captureChallengeAction, confirmChallengeAction } from '../../src/systems/individualChallengeCommit';
import { challengeEntryPreview, currentIndividualChallenge } from '../../src/systems/individualChallenges';
import { changeCampBooking, currentSkillsCamp } from '../../src/systems/playerAssignments';
import { signingFee } from '../../src/systems/freeagency';
import { chooseEvent } from '../../src/systems/events';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { commitLineup, effectiveRating, placeAt } from '../../src/systems/lineup';
import { captureMiniMissionAbandon, captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { miniMissionBooking } from '../../src/systems/miniMissions/settle';
import { miniMissionRisk } from '../../src/systems/miniMissions/advance';
import { discovery } from '../../src/systems/miniMissions/discovery';
import { miniMissionDiscoveryRoll } from '../../src/systems/miniMissions/offers';
import { validMiniMissions } from '../../src/systems/miniMissions/validation';
import { archiveRetirees } from '../../src/systems/playerCareer';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { discoveryUpgrade, potentialStars } from '../../src/systems/potential';
import { setSpendPointsMyself, spendSquadPoint } from '../../src/systems/training';
import { playSlot } from '../helpers/clubLoopCareer';
import { accept, active, cash, draw, event, ezra, preview, reload, start } from '../helpers/miniMissionDiscovery';
import { clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

describe('Give me three games (#1358)', () => {
  it('draws the fit youngster on two real benches, even with healthy morale, opposite the regular second row', async () => {
    const s = await draw();
    expect(miniMissionDiscoveryRoll(s,ezra().id)).toBeCloseTo(.012706);
    expect(ezra().morale).toBeGreaterThanOrEqual(45);
    expect(s.miniMissions.sheets.map(f => [f.slot,f.bench.includes(ezra().id),f.starters[8] === cash().id]))
      .toEqual([[6,true,true],[8,true,true]]);
    expect(s.miniMissions.invitation?.terms).toMatchObject({kind:'unhappyTalk', profile:'forwards', cost:0,
      people:[{id:ezra().id},{id:cash().id}]});
    expect(s.eventDeck.pending.find(e => e.id === event)).toMatchObject({subjectId:ezra().id,subjectName:ezra().name});
    const first = active(accept());
    expect(first).toMatchObject({earned:0,remaining:4,positions:['prop','second-row'],spendsSpare:true});
    expect(first.comparison).toContain('Cash Trylingham 42');
    expect(first.reward).toMatch(/permanent ability and potential/i);
  });

  it('requires the last two actual sheets, a regular incumbent, room for the full reward and the live gap', async () => {
    const s = await draw();
    const t = s.miniMissions.invitation!.terms;
    const options = (state: GameState) => discovery.options(state,t).filter(option => option.people[0]?.id === ezra(s).id);
    expect(options(s)).toMatchObject([{slot:8}]);
    for (const change of [
      (v: GameState) => { ezra(v).age = 22; },
      (v: GameState) => { ezra(v).injuredWeeks = 1; },
      (v: GameState) => { v.squad = v.squad.map(p => p === ezra(v) ? {...p,ceilings:{...p.ceilings,footyIQ:81}} : p); },
      (v: GameState) => { v.miniMissions.sheets[0].bench = []; },
      (v: GameState) => { v.miniMissions.sheets[0].slot--; },
      (v: GameState) => { v.miniMissions.sheets[1].fixtureId = 'missing'; },
      (v: GameState) => { v.miniMissions.sheets[0].starters.fill(null); },
      (v: GameState) => { ezra(v).stats = {...ezra(v).stats, strength:62, footyIQ:57, stamina:54}; },
    ]) {
      const v = clone(s);
      change(v);
      expect(options(v),String(change)).toEqual([]);
    }
  });

  it('re-quotes a stat spend and bases the reward on the actual bars at completion', async () => {
    await draw();
    const old = preview();
    expect(spendSquadPoint(ezra().id,'footyIQ')).toBe(true);
    expect(confirmMiniMission(old)).toMatchObject({ok:false,reason:'changed'});
    accept();
    expect(spendSquadPoint(ezra().id,'footyIQ')).toBe(true);
    const unspent = ezra().unspentPoints!;
    start(ezra().id);
    while (getState().week <= 12) playSlot();
    const s = reload();
    expect(s.miniMissions.discoveries?.[0]?.before.stats.footyIQ).toBe(37);
    expect(ezra(s).stats.footyIQ).toBe(55);
    expect(ezra(s).unspentPoints).toBeGreaterThanOrEqual(unspent);
  });

  it('does not pick Ezra when his career roll fails, even when another reserve qualifies', async () => {
    const s = await draw(105);
    expect(miniMissionDiscoveryRoll(s,ezra().id)).toBeCloseTo(.889,2);
    expect(s.miniMissions.invitation?.terms.people[0]?.id).not.toBe(ezra().id);
    expect(s.miniMissions.invitation?.terms.people[0]?.name).toBe('Rafe Penhallow');
  });

  it.each([0,1])('keeps ordinary answer %i and drops the invitation without starting', async choice => {
    const s = await draw();
    const quote = preview();
    expect(chooseEvent(event,choice)).toBe(true);
    expect(ezra().morale).toBe(ezra(s).morale + (choice ? 5 : 12));
    expect(s.miniMissions.offered).toContain('unhappyTalk');
    expect(getState().miniMissions).toMatchObject({active:null, invitation:null, offered:s.miniMissions.offered});
    expect(confirmMiniMission(quote).ok).toBe(false);
  });

  it.each([true,false])('settles only accepted starts and saves the exact reward once (fix final selection = %s)', async fix => {
    await draw();
    const initial = accept();
    const original = clone(ezra());
    start(ezra().id);
    playSlot();
    expect(active(reload())).toMatchObject({earned:1,remaining:3,status:'Paused'});
    playSlot();
    start(cash().id);
    expect(active().spendsSpare).toBe(true);
    playSlot();
    expect(active(reload())).toMatchObject({earned:1,remaining:2,irreversible:true});
    start(ezra().id);
    playSlot();
    expect(active(reload())).toMatchObject({earned:2,remaining:1,status:'Paused'});
    playSlot();
    start(cash().id);
    expect(active()).toMatchObject({earned:2,remaining:1,irreversible:true});
    if (fix) {
      start(ezra().id);
      expect(active()).toMatchObject({projected:3,irreversible:false});
    }
    playSlot();
    const s = reload();
    const result = s.miniMissions.results[0]!;
    expect(result).toMatchObject({phase:fix ? 'complete':'ended',won:fix ? 3:2,used:4});
    expect(result.log.filter(e => e.proof === 'start').map(e => e.slot)).toEqual(fix ? [9,12,14] : [9,12]);
    expect(s.miniMissions.active).toBeNull();
    expect(ezra().unspentPoints).toBeGreaterThanOrEqual(original.unspentPoints!);
    expect(ezra().stats).toEqual(fix ? {...original.stats,strength:46,stamina:47,footyIQ:53} : original.stats);
    expect(ezra().ceilings).toEqual(fix ? {...original.ceilings,strength:76,stamina:66,footyIQ:78} : original.ceilings);
    expect([effectiveRating(ezra(),'second-row'),potentialStars(ezra())]).toEqual(fix ? [43,4.5] : [35,3.5]);
    expect(ezra(initial)).toEqual(original);
    expect(migrateState(clone(s)).ok).toBe(true);
    expect(ezra(reload())).toEqual(ezra(s));
    expect(result.reason).toMatch(fix ? /hidden talent uncovered/i : /bench.*start/i);
  });
});

describe('hidden talent profiles', () => {
  it('keeps gains on the three shown bars for each role, without rounding or clamping', async () => {
    const stats = {speed:30,handling:30,footyIQ:30.5,stamina:30,kicking:30,strength:30};
    const ceilings = {speed:60,handling:60,footyIQ:60,stamina:60,kicking:60,strength:60};
    for (const [position,a,b,c] of [['lock','footyIQ','stamina','strength'],['halfback','kicking','footyIQ','handling'],
      ['centre','speed','handling','strength'],['hooker','handling','footyIQ','stamina']] as const) {
      const player = {stats, ceilings, position};
      expect(discoveryUpgrade(player)).toEqual({
        stats:{...stats,[a]:stats[a]+18,[b]:stats[b]+12,[c]:stats[c]+6},
        ceilings:{...ceilings,[a]:80,[b]:72,[c]:68},
      });
      expect(discoveryUpgrade({...player,ceilings:{...ceilings,[a]:81}})).toBeNull();
      expect(discoveryUpgrade({...player,ceilings:{...ceilings,[a]:80}})?.ceilings[a]).toBe(100);
      expect(discoveryUpgrade({...player,stats:{...stats,[a]:83}})).toBeNull();
    }
  });
});

describe('discovery protection', () => {
  it('requires the comparison slot from the invitation through acceptance, progress and closure', async () => {
    const terms = ({miniMissions:m}: GameState) => (m.invitation ?? m.active ?? m.results[0]).terms;
    function check(state: GameState) {
      expect(terms(state)).toMatchObject({kind:'unhappyTalk', profile:'forwards', slot:8});
      expect(migrateState(clone(state)).ok).toBe(true);
      const damaged = clone(state);
      Reflect.deleteProperty(terms(damaged), 'slot');
      expect(validMiniMissions(damaged)).toBe(false);
      expect(migrateState(damaged)).toMatchObject({ok:false, reason:'corrupt'});
    }
    check(await draw());
    check(accept());
    start(ezra().id);
    playSlot();
    check(reload());
    playSlot();
    playSlot();
    check(reload());
    playSlot();
    const completed = reload();
    expect(completed.miniMissions.results[0]).toMatchObject({phase:'complete', won:3});
    check(completed);
    const noReceipt = clone(completed);
    delete noReceipt.miniMissions.discoveries;
    expect(migrateState(noReceipt).ok).toBe(false);
  });

  it.each([0,1])('rejects a current-season discovery with only %i saved sheets', async count => {
    const offered = await draw();
    const accepted = accept();
    start(ezra().id);
    playSlot();
    const progressed = reload();
    while (getState().week <= 12) playSlot();
    const completed = reload();
    expect(completed.miniMissions.results[0].phase).toBe('complete');
    for (const state of [offered, accepted, progressed, completed]) {
      expect(state.miniMissions.sheets).toHaveLength(2);
      const damaged = clone(state);
      const m = damaged.miniMissions;
      m.sheets = m.sheets.slice(2 - count);
      expect(validMiniMissions(damaged)).toBe(false);
      expect(migrateState(clone(damaged)).ok).toBe(false);
      Object.assign((m.invitation ?? m.active ?? m.results[0]).terms, {slot:7});
      expect(migrateState(damaged).ok).toBe(false);
    }
  });

  it('checks the slot, incumbent and bench against only the sheets retained from the offer', async () => {
    const offered = await draw();
    const accepted = accept();
    start(ezra().id);
    playSlot();
    const progressed = reload();
    expect(progressed.miniMissions.sheets.map(f => f.slot)).toEqual([8,9]);
    const harley = offered.squad.find(p => p.name === 'Harley Fonoti')!;
    for (const state of [offered, accepted, progressed]) {
      expect(migrateState(clone(state)).ok).toBe(true);
      for (const change of [
        (t: MiniMissionTerms) => Object.assign(t, {slot:7}),
        (t: MiniMissionTerms) => { t.people[1] = {id:harley.id, name:harley.name}; },
      ]) {
        const broken = clone(state);
        const m = broken.miniMissions;
        change((m.invitation ?? m.active!).terms);
        expect(migrateState(broken).ok,String(change)).toBe(false);
      }
      for (const sheet of state.miniMissions.sheets.filter(f => f.slot <= 8)) {
        const broken = clone(state);
        const original = broken.miniMissions.sheets.find(f => f.slot === sheet.slot)!;
        original.bench = original.bench.filter(id => id !== ezra(state).id);
        expect(migrateState(broken).ok).toBe(false);
      }
    }
    // Cash could play any starting role in the earlier game, but had to start.
    const moved = clone(offered);
    const first = moved.miniMissions.sheets[0].starters;
    [first[7],first[8]] = [first[8],first[7]];
    expect(first[7]).toBe(cash(moved).id);
    expect(migrateState(clone(moved)).ok).toBe(true);
    first[7] = null;
    expect(validMiniMissions(moved)).toBe(false);
    expect(migrateState(moved).ok).toBe(false);
  });

  it('keeps a delayed invitation when the next match changes the starting side', async () => {
    await draw();
    start(ezra().id);
    playSlot();
    const delayed = reload();
    expect(delayed.miniMissions.invitation).toMatchObject({offeredAt:8});
    expect(delayed.miniMissions.sheets[1].starters[8]).toBe(ezra().id);
    expect(migrateState(clone(delayed)).ok).toBe(true);
  });

  it('rejects an over-age subject after the two original bench sheets have rolled off', async () => {
    await draw();
    accept();
    while (getState().week <= 11) playSlot();
    const ended = reload();
    expect(ended.miniMissions.sheets.map(f => f.slot)).toEqual([9,11]);
    expect(ended.miniMissions.results[0].phase).toBe('ended');
    const mick = ended.squad.find(p => p.name === 'Mick Barrow')!;
    expect(mick.age).toBe(28);
    expect(miniMissionDiscoveryRoll(ended,mick.id)).toBeLessThan(.1);
    const forged = clone(ended);
    forged.miniMissions.results[0].terms.people[0] = {id:mick.id,name:mick.name};
    expect(migrateState(clone(forged)).ok).toBe(false);
    Object.assign(forged.squad.find(p => p.id === mick.id)!, {retiredAt:{season:8,week:1}});
    expect(validMiniMissions(forged)).toBe(false);
    expect(migrateState(forged).ok).toBe(false);
  });

  it('checks both participants and the frozen role even on an ended run without a discovery', async () => {
    await draw();
    const accepted = accept();
    const abandon = captureMiniMissionAbandon(accepted.miniMissions.active!.terms.runKey);
    if (!abandon.ok) throw Error(abandon.message);
    expect(confirmMiniMission(abandon.preview).ok).toBe(true);
    const ended = reload();
    expect(ended.miniMissions.results[0]).toMatchObject({phase:'ended', used:0, log:[]});
    const rival = ended.league.clubs.find(c => c.id !== ended.clubId && c.squad?.length)!.squad![0];
    for (const change of [
      (t: MiniMissionTerms) => Reflect.deleteProperty(t, 'slot'),
      (t: MiniMissionTerms) => Object.assign(t, {slot:7}),
      (t: MiniMissionTerms) => Object.assign(t, {slot:6}),
      (t: MiniMissionTerms) => Object.assign(t, {slot:6, profile:'hooker'}),
      (t: MiniMissionTerms) => { t.people[0]!.id = 'absent'; },
      (t: MiniMissionTerms) => { t.people[1]!.id = 'absent'; },
      (t: MiniMissionTerms) => { t.people[1] = { id:rival.id, name:rival.name }; },
      (t: MiniMissionTerms) => { t.cost = 1; },
    ]) {
      const broken = clone(ended);
      change(broken.miniMissions.results[0].terms);
      expect(migrateState(broken).ok,String(change)).toBe(false);
    }
  });

  it('stops a bulk run before spending the last spare game and before the match that breaks the promise', async () => {
    await draw();
    accept();
    const advance = () => advanceUntil({kind:'weeks',weeks:4},async () => {});
    expect(await advance()).toMatchObject({weeksPlayed:0,stop:{kind:'mini-mission',text:expect.stringMatching(/spare/i)}});
    playSlot();
    playSlot();
    expect(active().irreversible).toBe(true);
    expect(await advance()).toMatchObject({weeksPlayed:0,stop:{kind:'mini-mission',text:expect.stringMatching(/ends/i)}});
    playSlot();
    expect(reload().miniMissions.results[0]).toMatchObject({phase:'ended',won:0,used:2});
  });

  it('waives only the reviewed match and stops again at the next risk after a bye', async () => {
    // Keep the original seeded match and its uninterrupted path to the bye.
    onTestFinished(applyTuning({ 'live.holdGoalLine': 0, 'live.shortLineBust': 0, 'dhCover.on': 0 }));
    await draw();
    const s = accept();
    const approval = miniMissionRisk(s,true);
    expect(approval).toBeDefined();
    const run = () => advanceUntil({kind:'weeks',weeks:4},async () => {},new Set(),undefined,approval);
    expect(await run()).toMatchObject({weeksPlayed:2,stop:{kind:'mini-mission',text:expect.stringMatching(/ends/i)}});
    expect(active()).toMatchObject({earned:0,remaining:3,irreversible:true});
    expect(await run()).toMatchObject({weeksPlayed:0,stop:{kind:'mini-mission'}});
  });

  it('retains the permanent source into next season alongside the dated opponents', async () => {
    await draw();
    accept();
    start(ezra().id);
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const closed = reload();
    const pick = previewLeagueEntry(closed,closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!pick.ok) throw Error(pick.message);
    const next = acceptLeagueEntry(closed,pick.preview);
    if (!next.ok) throw Error(next.message);
    expect(next.state.miniMissions.discoveries).toHaveLength(1);
    expect(next.state.miniMissions.discoveries).toEqual(closed.miniMissions.discoveries);
    expect(next.state.miniMissions.results[0].log[0].opponent).toBe('Bundaberg Cane Cutters');
    expect(migrateState(clone(next.state)).ok).toBe(true);
    const older = clone(next.state);
    const subject = ezra(older);
    subject.age = 22; // 21 in the offer season
    expect(validMiniMissions(older)).toBe(true);
    // A player who already retired at 22 in the offer season was too old.
    const retired = archiveRetirees({...older, squad:older.squad.filter(p => p.id !== subject.id)},
      [subject], {season:1, week:13});
    expect(validMiniMissions(retired)).toBe(false);
    retired.playerPopulation.retired.find(p => p.id === subject.id)!.age = 21;
    expect(validMiniMissions(retired)).toBe(true);
    subject.age = 23;
    expect(validMiniMissions(older)).toBe(false);
  });

  it('keeps extra legacy stats on the player and freezes only the six stats in the discovery', async () => {
    await draw();
    const s = accept();
    Object.assign(ezra().stats,{legacy:1});
    expect(migrateState(clone(s)).ok).toBe(true);
    start(ezra().id);
    while (getState().week < 13) playSlot();
    const done = reload();
    expect(ezra(done).stats).toMatchObject({legacy:1});
    expect(done.miniMissions.discoveries![0].before.stats).not.toHaveProperty('legacy');
    const bad = clone(done);
    Object.assign(bad.miniMissions.discoveries![0].before.stats,{legacy:1});
    expect(migrateState(bad).ok).toBe(false);
  });

  it('keeps the source through a sale and return, with an independent copy of the bars before the reward', async () => {
    await draw();
    const terms = accept().miniMissions.active!.terms;
    start(ezra().id,7);
    const before = clone(ezra());
    while (getState().week <= 12) playSlot();
    const s = reload();
    const proof = s.miniMissions.discoveries?.[0];
    expect(proof).toMatchObject({playerId:ezra().id, season:1,week:12, slot:8,runKey:terms.runKey,
      before:{position:'lock',stats:before.stats,ceilings:before.ceilings}});
    expect(s.miniMissions.results[0].log.filter(r => r.proof === 'start')).toHaveLength(3);
    const sold = transferBetweenClubs(s, s.clubId, 'rival-scorpions', ezra().id, 100);
    if (!sold.ok) throw Error(sold.message);
    expect(migrateState(sold.state).ok).toBe(true);
    const bought = transferBetweenClubs(sold.state,'rival-scorpions',s.clubId,ezra().id,100);
    if (!bought.ok) throw Error(bought.message);
    expect(migrateState(bought.state).ok).toBe(true);
    expect(ezra(bought.state).ceilings).toEqual(ezra().ceilings);
    expect(bought.state.miniMissions.discoveries).toEqual([proof]);
    for (const bad of [[],[proof!, proof!],[{...proof!,playerId:cash().id}],[{...proof!,week:9}],
      [{...proof!,before:{...proof!.before,ceilings:ezra().ceilings}}]]) {
      expect(migrateState({...s,miniMissions:{...s.miniMissions,discoveries:bad}}).ok).toBe(false);
    }
    const older = {...s,version:63};
    expect(migrateState(older).ok).toBe(false);
  });
});

it('logs a quiet date without spending a start and preserves the opponent on a dated receipt', async () => {
  await draw();
  accept();
  start(ezra().id);
  playSlot();
  playSlot();
  const s = reload();
  expect(s.miniMissions.active).toMatchObject({won:1, used:1,log:[
    {slot:9,proof:'start',opponent:'Bundaberg Cane Cutters'},
    {slot:10,proof:'pause',reason:expect.stringMatching(/bye|quiet|no League game/i)},
  ]});
});

async function showground(action: 'start' | 'finish' | {participantId:string}) {
  const pick = captureChallengeAction('showground',typeof action === 'string' ? {kind:action} : {kind:'book',...action});
  if (!pick.ok) throw Error(pick.message);
  const result = await confirmChallengeAction(pick.selection);
  if (!result.ok) throw Error(result.message);
}

it('protects the Week 14 start from a new Invitational booking after a Showground win', async () => {
  const opening = await draw(151,5);
  const winner = opening.squad.find(p => p.name === 'Kane Ashgrove')!;
  await showground({participantId:winner.id});
  playSlot();
  await showground('start');
  await showground('finish');
  while (getState().week < 9) playSlot();
  expect(currentIndividualChallenge(getState(),'showground')!.contest!.progress.result).toBe('won');
  accept();
  playSlot();
  playSlot();
  start(ezra().id);
  playSlot();
  playSlot();
  const s = reload();
  expect(s.week).toBe(13);
  expect(active()).toMatchObject({earned:2,remaining:1});
  const participantId = ezra().id;
  expect(miniMissionBooking(s,participantId,[14])).toEqual({title:'Give me three games',week:14});
  const blocked = {ok:false,reason:'ineligible',message:expect.stringMatching(/Give me three games.*Week 14/)};
  expect(challengeEntryPreview(s,'invitational',participantId)).toMatchObject(blocked);
  expect(captureChallengeAction('invitational',{kind:'book',participantId})).toMatchObject(blocked);
  expect(challengeEntryPreview(s,'invitational',winner.id).ok).toBe(true);
  expect(getState()).toBe(s);
  playSlot();
  playSlot();
  expect(reload().miniMissions.discoveries?.[0]).toMatchObject({playerId:participantId,week:14});
});

describe('development receipts before a discovery', () => {
  it.each(['camp','challenge'] as const)('replays an earlier auto-spent %s award with its original ceilings', async kind => {
    await draw(151,4);
    setSpendPointsMyself(false);
    const participantId = ezra().id;
    if (kind === 'camp') {
      const camp = currentSkillsCamp(getState())!;
      const booked = changeCampBooking(getState(),camp.id,camp.revision,{kind:'book',participantId,focus:'balanced'});
      if (!booked.ok) throw Error(booked.message);
      setState(booked.state);
    }
    playSlot();
    if (kind === 'challenge') await showground({participantId});
    playSlot();
    if (kind === 'challenge') {
      await showground('start');
      await showground('finish');
      playSlot();
    }
    const receipt = (s:GameState) => kind === 'camp' ? currentSkillsCamp(s)!.award! : currentIndividualChallenge(s,'showground')!.award!.xp;
    const earlier = receipt(reload());
    expect(earlier.mode).toBe('auto');
    expect(earlier.statGains).toEqual(kind === 'camp' ? {speed:1} : {strength:1,speed:1});
    setSpendPointsMyself(true);
    // Showground takes the Week 6 bench away. The next natural invitation
    // comes later in that career, once two more real sheets are on file.
    while (getState().week < (kind === 'camp' ? 9 : 14)) playSlot();
    const terms = getState().miniMissions.invitation!.terms;
    expect(terms.people[0]?.id).toBe(participantId);
    const quote = captureMiniMissionPreview(terms.eventId);
    if (!quote.ok) throw Error(quote.message);
    expect(confirmMiniMission(quote.preview).ok).toBe(true);
    start(participantId);
    while (getState().week <= quote.preview.dates[2].week) playSlot();
    const s = reload();
    expect(s.miniMissions.discoveries).toHaveLength(1);
    expect(receipt(s)).toEqual(earlier);
    const d = s.miniMissions.discoveries![0];
    expect(awardReplayCeilings(s,ezra(),d.season,d.week)).toEqual(d.before.ceilings);
    expect(awardReplayCeilings(s,ezra(),d.season,d.week+1)).toEqual(ezra().ceilings);
    expect(awardReplayCeilings(s,ezra(),d.season+1,1)).toEqual(ezra().ceilings);
    expect(awardReplayCeilings(s,cash(),d.season,d.week)).toEqual(cash().ceilings);
    expect(migrateState(clone(s)).ok).toBe(true);
    const forged = clone(s);
    receipt(forged).statGains = {footyIQ:earlier.pointsSpent};
    expect(migrateState(forged).ok).toBe(false);
    for (const bad of [42,[null],[{playerId:participantId,season:1,week:12,before:{}}]]) {
      expect(migrateState({...s,miniMissions:{...s.miniMissions,discoveries:bad}}).ok).toBe(false);
    }
  });
});

/** Ezra's required start with the spare game gone, and Lenny Scrumworth signed to the bench as rival cover. */
async function lennyOnBench() {
  await draw();
  accept();
  playSlot();
  playSlot();
  const s = getState();
  const seller = s.league.clubs.find(c => c.id === 'rival-mariners')!;
  const lenny = seller.squad!.find(p => p.name === 'Lenny Scrumworth')!;
  const sale = transferBetweenClubs(s,seller.id,s.clubId,lenny.id,signingFee(s,lenny));
  if (!sale.ok) throw Error(sale.message);
  setState(sale.state);
  commitLineup(placeAt(getState().lineup,{kind:'bench',index:1},lenny.id));
}

function injure(...ids: (string | null)[]) {
  setState({squad:getState().squad.map(p => ids.includes(p.id) ? {...p,injuredWeeks:3} : p)});
}

it('sees no risk from automatic spending when joint cover keeps the required start with two starters injured', async () => {
  await lennyOnBench();
  injure(getState().lineup.starters[6],getState().lineup.starters[8]);
  expect(active()).toMatchObject({subject:{position:'second-row'},projected:1,irreversible:false});
  setSpendPointsMyself(false);
  const before = clone(getState());
  expect(migrateState(before).ok).toBe(true);
  expect(ezra().unspentPoints).toBe(3);
  // Matchday cover now maximises combined fit across both vacancies (#1451), so
  // automatic spending no longer moves Ezra off his required start. The forecast
  // still matches settlement exactly.
  expect(active()).toMatchObject({subject:{position:'second-row'},projected:1,irreversible:false});
  expect(miniMissionRisk(getState(),false)).toBeUndefined();
  expect(getState()).toEqual(before);
  playSlot();
  const saved = reload();
  expect(saved.miniMissions.active).toMatchObject({won:1,used:2});
});

it('forecasts automatic spending when it wins the required start from the other bench cover', async () => {
  await lennyOnBench();
  injure(getState().lineup.starters[8]);
  expect(ezra().unspentPoints).toBe(3);
  // His points banked, Lenny covers the vacancy and the mission would end.
  setSpendPointsMyself(true);
  expect(active()).toMatchObject({subject:{position:'bench'},projected:0,irreversible:true});
  expect(miniMissionRisk(getState(),false)).toMatchObject({lineup:true,irreversible:true});
  // Spent before kick-off, they make Ezra the better fit.
  setSpendPointsMyself(false);
  const before = clone(getState());
  expect(active()).toMatchObject({subject:{position:'second-row'},projected:1,irreversible:false});
  expect(miniMissionRisk(getState(),false)).toBeUndefined();
  expect(getState()).toEqual(before);
  playSlot();
  expect(reload().miniMissions.active).toMatchObject({won:1,used:2});
});
