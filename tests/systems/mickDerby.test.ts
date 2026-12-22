import { afterEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { openingLibrary } from '../../src/core/rogueliteProfile';
import { __setStorage, __unlockSaves, importSave, deleteSlot, loadCareer, loadSlot, MIGRATIONS, setActiveSlot, writeSlot } from '../../src/core/save';
import { CLUB_LOOP_SAVE_VERSION, MICK_DERBY_SAVE_VERSION, ROGUELITE_OPENING_SAVE_VERSION } from '../../src/core/saveVersions';
import { getState, loadState, type GameState } from '../../src/core/state';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { CHALLENGE_EDITIONS } from '../../src/data/individualChallengeRules';
import { MICK_CARD, MICK_NAME, mickCardEarned } from '../../src/data/mickDerby';
import { challengeEngines, challengeFixture, type IndividualChallengeRecord } from '../../src/data/individualChallenges';
import { advanceWeekAsTapped, registerAllSystems } from '../../src/qa/soak';
import { drawRogueliteOpening, openingCardAction } from '../../src/systems/cardWeek';
import { changeChallenge, challengeCover, challengeEntryPreview, challengeQualified, currentIndividualChallenge, type ChallengeAction } from '../../src/systems/individualChallenges';
import { ROGUELITE_CARD_PREFIX } from '../../src/core/storageKeys';
import { SQUAD_CAP } from '../../src/config';
import { eventOpportunities } from '../../src/systems/eventOpportunities';
import { challengeAdvanceProblem } from '../../src/systems/individualChallengeCommit';
import { startMickTestCareer as start } from '../data/mickDerbyFixture';
import { asCurrent, withoutClubLoop, withStage1ClubLoop } from '../helpers/clubLoop';

function profile() {
  const map = new Map<string,string>();
  const storage = {
    getItem: (key:string) => map.get(key) ?? null,
    setItem: (key:string,value:string) => { map.set(key,value); },
    removeItem: (key:string) => { map.delete(key); },
  };
  vi.stubGlobal('localStorage',storage);
  __setStorage(storage);
  __unlockSaves();
  setActiveSlot(1);
  return storage;
}
afterEach(() => {
  bus.clear();
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  __setStorage(null);
  vi.unstubAllGlobals();
});
function command(state:GameState, edition:'showground'|'invitational', action: ChallengeAction) {
  const result = changeChallenge(state,edition,action);
  if (!result.ok) throw Error(result.message);
  return result.state;
}
function through(week:number) {
  while (getState().week < week) {
    const before = getState().week;
    advanceWeekAsTapped();
    expect(getState().week).toBe(before + 1);
  }
}
it('starts both clubs with identical offers and different legal derby cover', async () => {
  profile();
  const thin = await start('thin');
  const ready = await start('ready');
  expect(thin.roguelite!.opening.pack.map(c=>c.cardId)).toEqual(ready.roguelite!.opening.pack.map(c=>c.cardId));
  loadState(thin);
  registerAllSystems();
  for (const state of [thin,ready]) {
    const branch = state.roguelite!.mick!;
    const fixture = challengeFixture(state.competitions!,1,state.clubId,'showground')!.fixture;
    expect(fixture.round).toBe(2);
    for (const card of [...state.roguelite!.opening.pack, ...state.roguelite!.opening.library]) {
      if (card.kind !== 'player' || !card.replacesId) continue;
      expect(card.replacesId).not.toBe(branch.participantId);
      expect(state.squad.find(p => p.id === card.replacesId)?.name).toBe(card.replacesName);
    }
    expect([fixture.homeId, fixture.awayId]).toContain('rival-brollys');
    expect(state.home).toBeUndefined();
    expect(state.squad.find(p => p.id === branch.participantId)).toMatchObject({name:MICK_NAME,age:18,position:'halfback'});
    expect(challengeCover(state,'showground',branch.participantId)).toMatchObject({role:'starter',reason:null,
      cover: {position: branch.preset === 'ready' ? 'halfback' : 'prop'}});
    expect(changeChallenge(state,'showground',{kind:'keep'})).toMatchObject({ok:false,reason:'closed'});
    expect(eventOpportunities(state).some(o=>o.id==='showground')).toBe(false);
    loadState(state);
    through(CHALLENGE_EDITIONS.showground.bookingEndWeek);
    const registration = getState();
    const kept = command(registration,'showground',{kind:'keep'});
    expect(importSave(JSON.stringify(kept))).toMatchObject({ok:true});
    expect(challengeEntryPreview(kept,'showground',branch.participantId).ok).toBe(false);
    expect(changeChallenge(kept,'showground',{kind:'keep'}).ok).toBe(false);
    expect(kept.lineup).toEqual(registration.lineup);
    expect(challengeAdvanceProblem(registration)).toContain('derby');
    expect(challengeAdvanceProblem(kept)).toBeNull();
  }
  const prior = await start();
  expect(MIGRATIONS.find(m => m.to === MICK_DERBY_SAVE_VERSION)?.from).toBe(CLUB_LOOP_SAVE_VERSION);
  expect(importSave(JSON.stringify({...withStage1ClubLoop(prior),version:CLUB_LOOP_SAVE_VERSION}))).toMatchObject({ok:true,state:prior});
  expect(prior.roguelite?.mick).toBeUndefined();
  expect(importSave(JSON.stringify({...withStage1ClubLoop(thin),version:CLUB_LOOP_SAVE_VERSION}))).toMatchObject({ok:false,message:expect.stringMatching(/derby camp/)});
  // A v51 roguelite save migrates through the club loop (53), the derby camp (54) and the Academy starts (55).
  const v51 = {...withoutClubLoop(prior),version:ROGUELITE_OPENING_SAVE_VERSION};
  expect(importSave(JSON.stringify(v51))).toMatchObject({ok:true,state:asCurrent(v51)});
  expect(asCurrent(v51)).toEqual(prior);
  expect(importSave(JSON.stringify({...withoutClubLoop(thin),version:ROGUELITE_OPENING_SAVE_VERSION})).ok).toBe(false);
}, 30_000);
it('quotes all opening replacements against the actual full squad and protects the named half', async () => {
  profile();
  const reference = await start();
  for (const preset of ['thin','ready'] as const) {
    const club = await start(preset);
    const finnId = club.roguelite!.mick!.participantId;
    const squad = Array.from({length:SQUAD_CAP},(_,i)=>{
      const p = club.squad[i % club.squad.length]!;
      return {...p, id:i < club.squad.length ? p.id : 'cover-' + i, name:'Roster ' + i,
        deal:{salary:1,startSeason:1,endSeason:1}};
    });
    const full = {...club,squad,money:1000000};
    const draw = drawRogueliteOpening(reference,941,[MICK_CARD],full,finnId);
    const cards = [...draw.pack,...draw.library].filter((c): c is Extract<typeof c,{kind:'player'|'dilemma'}> => c.kind === 'player');
    expect(cards.length).toBeGreaterThan(1);
    for (const card of cards) {
      expect(card.replacesId).toBeTruthy();
      expect(card.replacesId).not.toBe(finnId);
      expect(card.replacesName).toBe(squad.find(p=>p.id===card.replacesId)?.name);
    }
  }
});
it('books the same half, returns him once and runs his personal invitation through a real career', async () => {
  const storage = profile();
  const startState = await start('ready');
  expect(writeSlot(1,startState,null)).toBe(true);
  loadState(startState);
  registerAllSystems();
  const branch = startState.roguelite!.mick!;
  const book = {kind:'book' as const, participantId:branch.participantId};
  expect(changeChallenge(getState(),'showground',book)).toMatchObject({ok:false,reason:'closed'});
  through(CHALLENGE_EDITIONS.showground.bookingEndWeek);
  loadState(command(getState(),'showground',book));
  through(6);
  loadState(command(getState(),'showground',{kind:'start'}));
  for (const call of ['controlled','wrap','controlled','wrap','controlled','wrap'] as const)
    loadState(command(getState(),'showground',{kind:'call',call}));
  expect(currentIndividualChallenge(getState(),'showground')?.award).toBeNull();
  through(9);
  const camp = currentIndividualChallenge(getState(),'showground')!;
  expect(camp.status).toBe('completed');
  expect(camp.contest!.progress.result).toBe('lost');
  expect(camp.award!.xp.effectiveXp).toBeGreaterThan(0);
  expect(challengeQualified(getState())).toBe(true);
  expect(eventOpportunities(getState()).some(o=>o.id==='invitational')).toBe(false);
  expect(changeChallenge(getState(),'invitational',book)).toMatchObject({ok:false,reason:'closed'});
  through(CHALLENGE_EDITIONS.invitational.bookingEndWeek);
  expect(changeChallenge(getState(),'invitational',{kind:'book',participantId:'somebody-else'}).ok).toBe(false);
  const bookedInvitation = command(getState(),'invitational',book);
  const cancelled = command(bookedInvitation,'invitational',{kind:'cancel'});
  expect(eventOpportunities(cancelled).find(o=>o.id==='invitational')?.status).toBe('available');
  loadState(command(cancelled,'invitational',book));
  expect(currentIndividualChallenge(getState(),'invitational')!.bookingRevision).toBe(3);
  expect(importSave(JSON.stringify(getState())).ok).toBe(true);
  through(14);
  loadState(command(getState(),'invitational',{kind:'start'}));
  for (const call of ['controlled','wrap','angle','wrap','angle'] as const)
    loadState(command(getState(),'invitational',{kind:'call',call}));
  const mid = currentIndividualChallenge(getState(),'invitational')!;
  expect(mid.contest!.progress.playerScore).toBeGreaterThanOrEqual(4);
  const engine = challengeEngines[mid.contest!.engineVersion]!;
  const status = engine.status;
  try {
    Object.assign(engine,{status:'retired'});
    const interrupted = command(getState(),'invitational',{kind:'interrupt'});
    expect(currentIndividualChallenge(interrupted,'invitational')).toMatchObject({status:'interrupted',award:null});
    expect(importSave(JSON.stringify(interrupted)).ok).toBe(true);
    expect(mickCardEarned(branch,interrupted.competitions!.individualChallenges)).toBe(false);
  } finally { Object.assign(engine,{status}); }
  loadState(command(getState(),'invitational',{kind:'call',call:'wrap'}));
  if (!currentIndividualChallenge(getState(),'invitational')!.contest!.progress.result)
    loadState(command(getState(),'invitational',{kind:'finish'}));
  let failGrant = true;
  let grantAttempts = 0;
  const rewardKey = ROGUELITE_CARD_PREFIX + MICK_CARD;
  const store = storage.setItem;
  vi.spyOn(storage,'setItem').mockImplementation((key,value)=>{
    if (key === rewardKey) {
      grantAttempts++;
      if (failGrant) throw Error('quota');
    }
    store(key,value);
  });
  through(15);
  expect(grantAttempts).toBeGreaterThan(0);
  expect(storage.getItem(rewardKey)).toBeNull();
  const invitational = currentIndividualChallenge(getState(),'invitational')!;
  expect(invitational).toMatchObject({status:'completed',campInvitation:true,participantId:branch.participantId});
  expect(importSave(JSON.stringify(getState())).ok).toBe(true);
  const result = (won:boolean,points:number): IndividualChallengeRecord => ({...invitational, contest:{...invitational.contest!,
    progress:{...invitational.contest!.progress,playerScore:points,result:won?'won':'lost'}}});
  const earned = result(false,4);
  for (const [won,points,award] of [[true,1,true],[false,3,false],[false,4,true],[false,5,true]] as const)
    expect(mickCardEarned(getState().roguelite!.mick,[result(won,points)])).toBe(award);
  expect(mickCardEarned(getState().roguelite!.mick,[{...earned,status:'ready-for-interval'}])).toBe(false);
  expect(mickCardEarned(getState().roguelite!.mick,[{...earned,participantId:'wrong'}])).toBe(false);
  const career = getState().roguelite!;
  expect(mickCardEarned(career.mick,[invitational])).toBe(true);
  const oldSlot=loadSlot(1);
  expect(oldSlot.status).toBe('ok');
  failGrant = false;
  const recovered = loadCareer(1);
  expect(recovered.status).toBe('ok');
  expect(storage.getItem(rewardKey)).toBe('1');
  const afterRecovery = grantAttempts;
  expect(loadCareer(1).status).toBe('ok');
  expect(grantAttempts).toBe(afterRecovery);
  deleteSlot(1);
  expect(loadSlot(1).status).toBe('empty');
  expect(openingLibrary()).toContain(MICK_CARD);
  const future = await start();
  const opening = future.roguelite!.opening;
  expect(opening.pack.some(c=>c.cardId===MICK_CARD)).toBe(false);
  const face = opening.library.find(c=>c.cardId===MICK_CARD);
  expect(face).toMatchObject({kind:'player',player:{name:MICK_NAME,age:18,xp:0}});
  opening.picks=[MICK_CARD]; opening.remaining=[MICK_CARD];
  // A full squad with no releasable contract cannot spend the saved card.
  const lockedSquad = Array.from({length:SQUAD_CAP},(_,i)=>({...future.squad[i%future.squad.length]!,
    id:'locked-'+i,emergencyDealEndSeason:future.season}));
  const full = {...future,squad:lockedSquad,money:1000000};
  expect(openingCardAction(full,MICK_CARD,'play')).toMatch(/squad is full/i);
  const capped = {...full,squad:lockedSquad.slice(0,-1).map(p=>({...p,deal:{salary:900000,startSeason:1,endSeason:1}}))};
  expect(openingCardAction(capped,MICK_CARD,'play')).toMatch(/cap room/i);
  expect(opening.remaining).toEqual([MICK_CARD]);
  const duplicate = await start('thin');
  const otherOpening = duplicate.roguelite!.opening;
  otherOpening.picks = [MICK_CARD]; otherOpening.remaining = [MICK_CARD];
  expect(openingCardAction(duplicate,MICK_CARD,'play')).toMatch(/already in your squad/i);
  const signed = openingCardAction(future,MICK_CARD,'play');
  if (typeof signed === 'string') throw Error(signed);
  expect(signed.state.squad.find(p=>p.name===MICK_NAME)?.id).not.toBe(branch.participantId);
  expect(importSave(JSON.stringify(signed.state)).ok).toBe(true);
}, 90000);
