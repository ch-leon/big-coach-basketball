import { beforeEach, describe, expect, it } from 'vitest';
import { advanceUntil } from '../../src/core/advance';
import { migrateState, saveIfChanged } from '../../src/core/save';
import { careerActionClock } from '../../src/core/season';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { overallRating, shownStats } from '../../src/data/player';
import { traitLevel } from '../../src/data/traits';
import { cardById } from '../../src/data/events';
import { renewedAgreement } from '../../src/systems/cap';
import { renewEarly } from '../../src/systems/contracts';
import { closingEventOpportunities } from '../../src/systems/eventOpportunities';
import { chooseEvent, plantPending, rivalStars } from '../../src/systems/events';
import { autoPick, commitLineup, effectiveRating, placeAt, positionFit, resolveLineup, statsAt } from '../../src/systems/lineup';
import { captureMiniMissionAbandon, captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { canLearnProp, markFormerClubStart } from '../../src/systems/miniMissions/conversion';
import { miniMissionCandidates } from '../../src/systems/miniMissions/offers';
import { validMiniMissions } from '../../src/systems/miniMissions/validation';
import { archiveRetirees } from '../../src/systems/playerCareer';
import { miniMissionRisk } from '../../src/systems/miniMissions/advance';
import { regularMiniMissionGames } from '../../src/systems/miniMissions/facts';
import { miniMissionMember } from '../../src/systems/miniMissions/participants';
import { miniMissionBooking, settleMiniMissions } from '../../src/systems/miniMissions/settle';
import { boosterMatch, boosterTargets } from '../../src/systems/matchBoosters';
import { playerRivalContext } from '../../src/systems/rivalRound';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';
import { awardAppearanceXp, trainedSquad } from '../../src/systems/training';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { accept, active, draw, event, focusStrength, game, hunter, hunterId, mick, mickId, nextGame, opening, quote, reload, start } from '../helpers/miniMissionConversion';
import { clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

function matchProp() {
  const s = getState();
  const side = resolveLineup(s.lineup,s.squad);
  const entry = playerMatchSheet(s,side,new Set()).roster!.find(p => p.position === 'prop')!;
  return { ...entry, stats:entry.stats! };
}

describe('Make me a prop (#1360)', () => {
  it.each([[141,15200],[1348,15300]])('publishes the actual post-training shortlist price in career %i', async (seed,price) => {
    const s = await draw(seed);
    const star = rivalStars(s).find(r => r.player.id === hunterId())!;
    expect(star.fee).toBe(price);
    expect(star.player.deal!.salary).toBe(15200);
    expect(s.eventDeck.pending.find(e => e.id === event)).toMatchObject({subjectId:hunterId(),fee:price,rivalId:star.club.id});
    const preview = quote();
    expect(preview.dates).toHaveLength(4);
    expect(preview.terms).toMatchObject({cost:price,deal:star.player.deal,position:'lock'});
    expect(preview.people[0].ratings[7]).toBe(seed === 141 ? 38 : 39);
    expect(preview.people[1].ratings[7]).toBe(42);
    const saved = accept();
    expect(saved.squad.filter(p => p.id === hunterId())).toHaveLength(1);
    expect(saved.league.clubs.flatMap(c => c.squad ?? []).some(p => p.id === hunterId())).toBe(false);
    expect(saved.money).toBe(s.money-price);
    expect(hunter(saved).deal).toEqual(star.player.deal);
    expect(saved.finance.slice(-1)[0]!.transfers).toBe(s.finance.slice(-1)[0]!.transfers-price);
    expect(hunter(saved).clubHistory!.spells.slice(-1)[0]).toMatchObject({arrival:'transfer',transferFee:price});
  });

  it.each([0,1,'timeout'] as const)('retains the ordinary answer %s, without starting the mission', async choice => {
    const s = await draw();
    const terms = quote();
    if (choice === 'timeout') {
      while (getState().week < 5) playSlot();
    } else {
      expect(chooseEvent(event,choice)).toBe(true);
      expect(getState().money).toBe(s.money - (choice ? 0 : 15200));
    }
    expect(!!hunter()).toBe(choice === 0);
    expect(hunter()?.learnedProp).toBeUndefined();
    expect(getState().miniMissions).toMatchObject({invitation:null,active:null});
    expect(confirmMiniMission(terms).ok).toBe(false);
  });

  it.each([true,false])('uses the kickoff roster for scouting and stat previews when learning is %s', async learning => {
    await draw();
    if (learning) accept();
    else expect(chooseEvent(event,0)).toBe(true);
    start(hunterId(),'prop');
    const s = getState();
    const kickoff = playerMatchSheet(s,resolveLineup(s.lineup,s.squad),new Set()).roster!;
    const prop = kickoff.find(p => p.id === hunterId())!;
    expect(prop.stats!.strength).toBe(learning ? 46 * .92 : 42);
    expect.soft(playerRivalContext(s).playerRoster).toEqual(kickoff);
    const targets = boosterTargets(s,boosterMatch(s)!,'strength');
    expect(targets.find(t => t.player.id === hunterId())!.before).toBe(prop.stats!.strength);
  });

  it('names the recruit when only the teacher is in the wrong spot', async () => {
    const s = await draw();
    const other = s.miniMissions.invitation!.alternatives![0].people[1]!;
    accept();
    start(hunterId(),'second-row');
    start(other.id,'prop');
    nextGame();
    expect(active().subject?.id).toBe(mickId());
    const spare = miniMissionRisk(getState(),true)!;
    expect.soft(spare.text).toMatch(/spare.*Hunter Vaitohi must start/i);
    expect.soft(spare.fix).toMatch(/first.*Hunter Vaitohi.*second-row.*Mick Barrow.*prop/i);
    game();
    nextGame();
    const last = miniMissionRisk(getState(),false)!;
    expect(last.text).toMatch(/ends.*Hunter Vaitohi stays signed/i);
    expect(last.fix).toMatch(/first.*Hunter Vaitohi.*second-row.*Mick Barrow.*prop/i);
    start(mickId(),'prop');
    game();
    nextGame();
    const prop = miniMissionRisk(getState(),false)!;
    expect(prop.fix).toMatch(/Hunter Vaitohi at prop/);
    expect(prop.text + prop.fix).not.toContain('Mick');
  });

  it.each([[1,0],[0,99]])('warns before automatic spending on a bye with %i banked and %i XP', async (points,xp) => {
    await draw();
    accept();
    const s = focusStrength(points,xp);
    expect(active().dates[0].week).toBeGreaterThan(s.week);
    const before = hunter().stats.strength;
    expect(miniMissionRisk({...s,settings:{...s.settings,spendPointsMyself:true}},false)).toBeUndefined();
    expect(miniMissionRisk({...s,training:{focus:'speed'}},true)).toBeUndefined();
    for (const bulk of [false,true]) {
      const risk = miniMissionRisk(s,bulk);
      expect(risk?.text).toMatch(/auto.*Hunter Vaitohi.*Strength.*\+4 → \+3/i);
      expect(risk?.fix).toMatch(/Spend points myself/);
    }
    expect(hunter().stats.strength).toBe(before);
    expect(playSlot()).toBe(false);
    expect(hunter(reload()).stats.strength).toBe(before+1);
    expect(active().reward).toContain('+3 Strength');
    expect(miniMissionRisk(getState(),true)).toBeUndefined();
  });

  it('stops a bulk run in the week automatic spending becomes certain', async () => {
    await draw();
    accept();
    const initial = focusStrength(0,0);
    const weekly = trainedSquad(initial,new Set()).find(p => p.id === hunterId())!.xp!;
    const s = focusStrength(0,100 - weekly - 1);
    expect(miniMissionRisk(s,true)).toBeUndefined();
    const advance = () => advanceUntil({kind:'weeks',weeks:2},async () => {});
    expect(await advance()).toMatchObject({weeksPlayed:1,stop:{kind:'mini-mission',text:expect.stringMatching(/Strength.*\+4 → \+3/)}});
    expect(getState().week).toBe(s.week+1);
    expect(hunter().stats.strength).toBe(hunter(s).stats.strength);
  });

  it.each(['second-row','bench'])('includes guaranteed XP from %s and excludes walkovers', async role => {
    await draw();
    accept();
    if (role === 'bench') commitLineup(placeAt(getState().lineup,{kind:'bench',index:0},hunterId()));
    else start(hunterId(),'second-row');
    nextGame();
    expect(active().people[0].position).toBe(role);
    const initial = focusStrength(0,0);
    const weekly = trainedSquad(initial,new Set()).find(p => p.id === hunterId())!.xp!;
    const s = focusStrength(0,100 - weekly - 1);
    expect(trainedSquad(s,new Set()).find(p => p.id === hunterId())!.stats.strength).toBe(hunter().stats.strength);
    const walkover = clone(s);
    const opponent = walkover.league.clubs.find(c => c.id === active(s).dates[0].opponentId)!;
    opponent.squad!.forEach(p => { p.injuredWeeks = 2; });
    expect(active(walkover).blocked).toMatch(/walkover/i);
    expect(miniMissionRisk(walkover,true)).toBeUndefined();
    expect(miniMissionRisk(s,false)?.text).toMatch(/Strength.*\+4 → \+3/);
    game();
    expect(active().reward).toContain('+3 Strength');
  });

  it('includes training from an expiring default only when it reduces the reward this week', async () => {
    await draw();
    accept();
    expect(plantPending('preseasonCamp')).toBe(true);
    const initial = focusStrength(0);
    const trained = trainedSquad(initial,new Set()).find(p => p.id === hunterId())!;
    expect(miniMissionRisk(focusStrength(0,99-trained.xp!),true)).toBeUndefined();
    playSlot();
    focusStrength(0);
    playSlot();
    expect(getState().week).toBe(4);
    expect(miniMissionRisk(getState(),true)).toBeUndefined();
    // The W4 fixture awards a bench appearance before the default. Together
    // with training this leaves him one XP short until the paddock session.
    expect(active().people[0].position).toBe('bench');
    const s = focusStrength(0,99-awardAppearanceXp(trained,false,[],'strength',true).xp!);
    expect(miniMissionRisk({...s,eventDeck:{...s.eventDeck,pending:[]}},false)).toBeUndefined();
    expect(miniMissionRisk(s,false)?.text).toMatch(/default.*Hunter Vaitohi.*Strength bonus.*\+4 → \+3/i);
    const acknowledged = new Set(closingEventOpportunities(s,1).map(e => e.key));
    const result = await advanceUntil({kind:'weeks',weeks:1},async () => {},acknowledged);
    expect(result).toMatchObject({weeksPlayed:0,stop:{kind:'mini-mission'}});
    expect(playSlot()).toBe(true);
    const saved = reload();
    expect(hunter(saved).stats.strength).toBe(hunter(s).stats.strength+1);
    expect(saved.eventDeck.pending.some(e => e.cardId === 'preseasonCamp')).toBe(false);
    expect(active().reward).toContain('+3 Strength');
  });

  it('counts a prop start too early as a miss, then awards the earned position and two gains once', async () => {
    await draw();
    const signed = accept();
    const original = hunter(signed);
    expect(original.position).toBe('lock');
    expect(traitLevel(original.traits,'hothead')).toBe(2);
    expect(positionFit('lock','prop')).toBe(.92);
    start(hunterId(),'prop');
    expect(matchProp().stats).toEqual(statsAt(original,'prop',hunterId()));
    expect(statsAt(original,'prop').strength).toBe(Math.round(original.stats.strength*.92));
    expect([matchProp().id,Math.round(overallRating(matchProp()))]).toEqual([hunterId(),38]);
    nextGame();
    expect(active()).toMatchObject({stage:'beside',projected:0,spendsSpare:true});
    expect(miniMissionRisk(getState(),true)?.text).toMatch(/spare/);
    game();
    nextGame();
    expect(active()).toMatchObject({stage:'beside',earned:0,remaining:3,irreversible:true});
    expect(miniMissionRisk(getState(),false)?.text).toMatch(/ends/);
    expect(miniMissionBooking(getState(),mickId(),[getState().week])).toBeTruthy();
    start(mickId(),'prop');
    start(hunterId(),'second-row');
    expect(active()).toMatchObject({earned:0,projected:1});
    game();
    expect(active()).toMatchObject({stage:'prop',earned:1,remaining:2});
    expect(miniMissionBooking(getState(),mickId(),active().dates.map(d => d.week))).toBeUndefined();
    start(hunterId(),'prop');
    game();
    expect(active()).toMatchObject({earned:2,remaining:1});
    const fakePause = clone(getState());
    const paused = fakePause.miniMissions.active!;
    paused.log[paused.log.length - 1].proof = 'pause';
    paused.won--;
    paused.used--;
    expect(migrateState(fakePause).ok).toBe(false);
    expect(hunter().stats).toEqual(original.stats);
    const done = game();
    const result = done.miniMissions.results[0];
    expect(result).toMatchObject({phase:'complete',won:3,used:4});
    expect(result.log.filter(row => row.proof !== 'pause').map(e => e.proof)).toEqual(['miss','beside','prop','prop']);
    const player = hunter(done);
    expect(player.learnedProp).toMatchObject({runKey:result.terms.runKey});
    expect(player.position).toBe('lock');
    expect(player.traits).toEqual(original.traits);
    expect(player.ceilings).toEqual(original.ceilings);
    expect(shownStats(player.position).map(key => player.stats[key])).toEqual([50,41,42,42]);
    expect(overallRating(player)).toBe(43.75);
    expect(effectiveRating(player,'prop')).toBe(44);
    expect(effectiveRating(player,'lock')).toBe(44);
    expect(effectiveRating(player,'second-row')).toBe(40);
    expect(effectiveRating(mick(),'prop')).toBe(42);
    expect(autoPick(done.squad).starters[7]).toBe(hunterId());
    expect(statsAt(player,'prop')).toEqual(player.stats);
    expect(matchProp()).toMatchObject({id:hunterId(),stats:player.stats,traits:player.traits});
    expect(Math.round(overallRating(matchProp()))).toBe(44);
    expect(hunter(reload())).toEqual(player);
    const transfer = done.league.clubs.map(c => transferBetweenClubs(done,done.clubId,c.id,hunterId(),0)).find(r => r.ok);
    if (!transfer?.ok) throw Error('No buyer');
    const sold = transfer.state.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === hunterId())!;
    expect(effectiveRating(sold,'prop')).toBe(44);
    expect(migrateState(transfer.state).ok).toBe(true);
  });

  it('ends after two misses and keeps an abandoned signing, charge and normal gains', async () => {
    await draw();
    const s = accept();
    start(hunterId(),'prop');
    game();
    const before = getState();
    const abandon = captureMiniMissionAbandon(before.miniMissions.active!.terms.runKey);
    if (!abandon.ok) throw Error(abandon.message);
    expect(confirmMiniMission(abandon.preview).ok).toBe(true);
    const ended = reload();
    expect(ended.money).toBe(before.money);
    expect(hunter(ended)).toEqual(hunter(before));
    const badFee = clone(ended);
    badFee.miniMissions.results[0].terms.cost++;
    expect(migrateState(badFee).ok).toBe(false);
    const badTeacher = clone(ended);
    badTeacher.miniMissions.results[0].terms.people[1]!.id = 'missing';
    expect(migrateState(badTeacher).ok).toBe(false);
    const badRole = clone(ended);
    Object.assign(hunter(badRole), {learnedProp:{runKey:before.miniMissions.active!.terms.runKey}});
    expect(migrateState(badRole).ok).toBe(false);
    expect(ended.miniMissions.results[0]).toMatchObject({phase:'ended',used:1,won:0});
    expect(migrateState(clone(ended)).ok).toBe(true);
    setState(before);
    const failed = game();
    expect(failed.miniMissions.results[0]).toMatchObject({phase:'ended',used:2,won:0});
    expect(hunter(failed).stats).toEqual(hunter(s).stats);
    expect(hunter(failed).learnedProp).toBeUndefined();
  });
});

describe('real eligibility and the signed agreement', () => {
  it('uses only the ordinary shortlist, with room for both gains and real starting forwards', async () => {
    await leagueCareer(1);
    const s = getState();
    const options = (v: GameState) => miniMissionCandidates(v,1,[cardById('rivalUnsettled')!])[0]?.options ?? [];
    const stars = rivalStars(s);
    const natural = options(s);
    expect(natural.length).toBeGreaterThan(0);
    for (const t of natural) {
      const player = stars.find(r => r.player.id === t.people[0]!.id && t.cost === r.fee)!.player;
      expect(['second-row','lock']).toContain(player.position);
      expect(s.lineup.starters).toContain(t.people[1]!.id);
      for (const stat of ['strength','stamina'] as const) {
        const v = clone(s);
        const same = v.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === player.id)!;
        same.stats[stat] = same.ceilings[stat]! - 3;
        expect(options(v).some(option => option.people[0]!.id === player.id)).toBe(false);
      }
    }
    expect(options({...s,money:0})).toEqual([]);
  });

  it('allows four points of headroom on a fractional veteran rating', async () => {
    const s = await draw();
    const recruit = rivalStars(s).find(r => r.player.id === hunterId())!.player;
    const veteran = {...recruit,age:32,stats:{...recruit.stats,stamina:63.6},ceilings:{...recruit.ceilings,stamina:70}};
    expect(canLearnProp(veteran)).toBe(true);
  });

  it('warns on a price change, requires another confirmation and never changes the ordinary reply', async () => {
    const s = await draw();
    const old = quote();
    const star = rivalStars(s).find(r => r.player.id === hunterId())!;
    star.player.stats.speed++;
    const nextFee = rivalStars(s).find(r => r.player.id === hunterId())!.fee;
    expect(nextFee).toBe(15300);
    const changed = confirmMiniMission(old);
    expect(changed).toMatchObject({ok:false,reason:'changed',preview:{cost:nextFee}});
    expect(getState().money).toBe(s.money);
    expect(s.eventDeck.pending.find(e => e.id === event)?.fee).toBe(15200);
    if (changed.ok || changed.reason !== 'changed') throw Error('Missing revised quote');
    expect(confirmMiniMission(changed.preview).ok).toBe(true);
    const saved = reload();
    expect(saved.money).toBe(s.money-nextFee);
    expect(saved.miniMissions.active!.terms.cost).toBe(nextFee);
  });

  it('retires the invitation if delayed rival training consumes headroom, leaving the ordinary replies', async () => {
    const s = await draw();
    const recruit = rivalStars(s).find(r => r.player.id === hunterId())!.player;
    recruit.stats.strength = recruit.ceilings.strength! - 3;
    const updated = settleMiniMissions(s,{});
    expect(updated.miniMissions.invitation).toBeNull();
    expect(updated.eventDeck).toEqual(s.eventDeck);
    expect(updated.miniMissions.offered).toEqual(s.miniMissions.offered);
    expect(migrateState(updated).ok).toBe(true);
  });

  it('keeps an unaffordable fresh quote out of the ledger', async () => {
    const s = await draw();
    const preview = quote();
    setState({money:preview.cost});
    const recruit = rivalStars(getState()).find(r => r.player.id === hunterId())!.player;
    recruit.stats.speed++;
    expect(confirmMiniMission(preview).ok).toBe(false);
    expect(captureMiniMissionPreview(event).ok).toBe(false);
    expect(hunter()).toBeUndefined();
    expect(getState().money).toBe(preview.cost);
    expect(getState().finance).toEqual(s.finance);
    expect(getState().eventDeck.pending).toEqual(s.eventDeck.pending);
  });

  it.each(['zero salary','zero renewal','extra fields'])('keeps an ordinary deal with %s playable through the transfer', async shape => {
    const initial = await opening();
    const candidate = initial.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === hunterId())!;
    if (shape === 'zero salary') candidate.deal!.salary = 0;
    else candidate.deal = renewedAgreement(candidate.deal,1,shape === 'zero renewal' ? 0 : 15900);
    const promised = clone(candidate.deal!);
    if (shape === 'extra fields') {
      Object.assign(candidate.deal!,{legacy:'kept'});
      Object.assign(candidate.deal!.renewal!,{source:'old agreement'});
    }
    expect(migrateState(clone(initial)).ok).toBe(true);
    playSlot();
    const offered = reload();
    const invite = offered.miniMissions.invitation!;
    for (const t of [invite.terms,...invite.alternatives ?? []]) {
      if (t.kind !== 'rivalUnsettled') throw Error('Expected transfer');
      expect(t.deal).toEqual(promised);
    }
    const saved = accept();
    expect(hunter(saved).deal).toEqual(candidate.deal);
    expect(saved.money).toBe(offered.money - invite.terms.cost);
    for (const edit of [{salary:-1},{legacy:'invalid on the receipt'}]) {
      const bad = clone(saved);
      const t = bad.miniMissions.active!.terms;
      if (t.kind !== 'rivalUnsettled') throw Error('Expected transfer');
      Object.assign(t.deal,edit);
      expect(migrateState(bad).ok).toBe(false);
    }
  });

  it('keeps legacy player stats out of the strict learned position receipt', async () => {
    await draw();
    const signed = accept();
    Object.assign(hunter().stats,{legacy:1});
    expect(migrateState(clone(signed)).ok).toBe(true);
    start(hunterId(),'second-row');
    game();
    start(hunterId(),'prop');
    game();
    const done = game();
    expect(hunter(done).stats).toMatchObject({legacy:1});
    expect(hunter(done).learnedProp!.before.stats).not.toHaveProperty('legacy');
    const bad = clone(done);
    Object.assign(hunter(bad).learnedProp!.before.stats,{legacy:1});
    expect(migrateState(bad).ok).toBe(false);
  });

  it('rejects missing or corrupt signed terms and a change to the current salary without a transfer', async () => {
    const s = await draw();
    const old = quote();
    const star = rivalStars(s).find(r => r.player.id === hunterId())!;
    const changed = clone(s);
    changed.miniMissions.invitation!.alternatives![0].people[1] = {id:mickId(),name:'another'};
    expect(validMiniMissions(changed)).toBe(false);
    star.player.deal!.salary++;
    expect(confirmMiniMission(old).ok).toBe(false);
    expect(captureMiniMissionPreview(event).ok).toBe(false);
    expect(getState().money).toBe(s.money);
    expect(hunter()).toBeUndefined();
    reload();
    const signed = accept();
    for (const state of [signed,game()]) {
      for (const field of ['deal','cost','rivalId','position']) {
        const broken = clone(state);
        Reflect.deleteProperty(broken.miniMissions.active!.terms,field);
        expect(migrateState(broken).ok,field).toBe(false);
      }
      const invalid = clone(state);
      const t = invalid.miniMissions.active!.terms;
      if (t.kind !== 'rivalUnsettled') throw Error('Expected transfer');
      t.deal.salary++;
      expect(migrateState(invalid).ok).toBe(false);
    }
  });

  it('pauses a forced absence, requires the chosen teacher and releases him only after the first step', async () => {
    await draw();
    const signed = accept(1);
    const teacher = signed.miniMissions.active!.terms.people[1]!.id;
    expect(teacher).not.toBe(mickId());
    start(hunterId(),'second-row');
    nextGame();
    setState({squad:getState().squad.map(p => p.id === teacher ? {...p,suspendedWeeks:1} : p)});
    expect(active().absent).toBe(true);
    playSlot();
    expect(active(reload())).toMatchObject({earned:0,remaining:4});
    expect(active().last?.proof).toBe('pause');
    game();
    expect(active().last?.proof).toBe('miss');
    start(teacher,'prop');
    game();
    expect(active().earned).toBe(1);
    start(hunterId(),'prop');
    nextGame();
    setState({squad:getState().squad.map(p => p.id === teacher ? {...p,injuredWeeks:5} : p)});
    game();
    expect(active().earned).toBe(2);
    expect(game().miniMissions.results[0]).toMatchObject({phase:'complete',used:4});
  });
});

describe('role proof on the player', () => {
  async function completed() {
    await draw();
    accept();
    start(hunterId(),'second-row');
    game();
    start(hunterId(),'prop');
    game();
    return game();
  }

  it('marks the first settled League start against the selling club', async () => {
    const signed = await completed();
    const t = signed.miniMissions.results[0].terms;
    if (t.kind !== 'rivalUnsettled') throw Error('Expected transfer');
    const dates = regularMiniMissionGames(signed).filter(f => f.homeId === t.rivalId || f.awayId === t.rivalId);
    expect(dates.length,regularMiniMissionGames(signed).map(f => f.homeId === signed.clubId ? f.awayId : f.homeId).join(',')).toBeGreaterThan(0);
    while (getState().week <= dates[0].slot!) playSlot();
    const saved = reload();
    expect(saved.miniMissions.results[0]).toMatchObject({
      firstAgainst:{season:1,week:dates[0].slot,fixtureId:dates[0].id,competitionId:dates[0].competitionId},
    });
    const stopped = clone(saved);
    const result = stopped.miniMissions.results[0];
    Object.assign(result,{phase:'ended',log:[],won:0,used:0,closedAt:result.acceptedAt});
    delete hunter(stopped).learnedProp;
    expect(migrateState(clone(stopped)).ok).toBe(false);
    delete result.firstAgainst;
    expect(migrateState(clone(stopped)).ok).toBe(true);
    const altered = clone(saved);
    Object.assign(altered.miniMissions.results[0],{firstAgainst:{week:1}});
    expect(migrateState(altered).ok).toBe(false);
  });

  it('checks every recruit independently when two starters used to play at the same club', async () => {
    const s = await completed();
    const t = s.miniMissions.results[0].terms;
    if (t.kind !== 'rivalUnsettled') throw Error('Expected transfer');
    const date = regularMiniMissionGames(s).find(f => f.homeId === t.rivalId || f.awayId === t.rivalId)!;
    const {id,name} = s.squad.find(p => p.catalogueId === 'v1-local-041')!;
    // Exercise the note in isolation with both real transfers. In the
    // draw itself there is only one prop story per season.
    const sheet = {slot:date.slot!,competitionId:date.competitionId,fixtureId:date.id,
      starters:[id,hunterId()],bench:[],captain:id};
    const current = {...s,week:date.slot!};
    for (const rivalId of ['another-club',t.rivalId]) {
      current.miniMissions.active = {terms:{...t,rivalId,people:[{id,name},t.people[1]]},
        acceptedAt:0,phase:'active',won:0,used:0,log:[]};
      const marked = markFormerClubStart(current,sheet);
      expect(!!marked.active?.firstAgainst).toBe(rivalId === t.rivalId);
      expect(marked.results[0].firstAgainst?.week).toBe(date.slot);
      expect(s.miniMissions.results[0].firstAgainst).toBeUndefined();
    }
    const absent = markFormerClubStart(current,{...sheet,starters:[id],bench:[hunterId()]});
    expect(absent.results[0].firstAgainst).toBeUndefined();
  });

  it('rejects a missing, forged or transplanted role, including on older saves', async () => {
    const s = await completed();
    for (const edit of [
      (v: GameState) => { delete hunter(v).learnedProp; },
      (v: GameState) => { hunter(v).learnedProp!.teacher.id = 'absent'; },
      (v: GameState) => { hunter(v).learnedProp!.week++; },
      (v: GameState) => { hunter(v).learnedProp!.before.stats.strength = 120; },
      (v: GameState) => { hunter(v).learnedProp!.rivalId = 'absent'; },
      (v: GameState) => { Reflect.deleteProperty(hunter(v).learnedProp!, 'before'); },
      (v: GameState) => { mick(v).learnedProp = clone(hunter(v).learnedProp!); },
      (v: GameState) => { v.miniMissions.choices.push({kind:'junior',runKey:hunter(v).learnedProp!.runKey,picksLeft:2}); },
    ]) {
      const copy = clone(s);
      edit(copy);
      expect(migrateState(copy).ok,String(edit)).toBe(false);
    }
    const old = {...clone(s),version:63};
    Reflect.deleteProperty(old,'miniMissions');
    expect(migrateState(old).ok).toBe(false);
  });

  it.each([false,true])('reloads a renewal at next-season choice with an existing promise of %s', async queued => {
    const initial = await opening();
    const id = hunterId();
    const candidate = initial.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === id)!;
    expect(candidate.deal).toMatchObject({startSeason:1,endSeason:1});
    if (queued) candidate.deal = renewedAgreement(candidate.deal,1,15900);
    playSlot();
    reload();
    const signed = accept();
    const key = signed.miniMissions.active!.terms.runKey;
    if (queued) {
      start(id,'second-row');
      game();
      start(id,'prop');
      game();
      game();
    } else {
      const stop = captureMiniMissionAbandon(key);
      if (!stop.ok) throw Error(stop.message);
      expect(confirmMiniMission(stop.preview).ok).toBe(true);
    }
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const planning = reload();
    expect(planning.season).toBe(1);
    expect(careerActionClock(planning)).toMatchObject({phase:'next-season-choice',season:2});
    expect(renewEarly(planning,id)).toEqual({ok:true});
    const renewed = getState();
    const deal = hunter(renewed).deal!;
    expect(deal).toMatchObject({startSeason:2,endSeason:2});
    if (queued) expect(deal).toMatchObject({salary:15900,renewal:{startSeason:3,endSeason:3}});
    else expect(deal.renewal).toBeUndefined();
    expect(validMiniMissions(renewed)).toBe(true);
    expect(saveIfChanged(renewed,true)).toBe(true);
    const saved = reload();
    expect(saved.season).toBe(1);
    expect(hunter(saved).deal).toEqual(deal);
    expect(hunter(saved).clubHistory).toEqual(hunter(planning).clubHistory);
    expect(saved.miniMissions.results.find(r => r.terms.runKey === key)?.phase).toBe(queued ? 'complete' : 'ended');
    if (queued) {
      for (const state of [planning,saved]) {
        const altered = clone(state);
        const t = altered.miniMissions.results.find(r => r.terms.runKey === key)!.terms;
        if (t.kind !== 'rivalUnsettled') throw Error('Expected transfer');
        t.deal.renewal!.salary++;
        expect(migrateState(altered).ok).toBe(false);
      }
    }
  },20000);

  it('keeps a dated role through decline, retirement and annual entry after the original starters have gone', async () => {
    const s = await completed();
    const role = hunter(s).learnedProp;
    const id = hunterId();
    const signed = [hunter(s),mick(s)];
    const retired = archiveRetirees({...s,squad:s.squad.filter(p => !signed.includes(p))},signed,s);
    expect(retired.playerPopulation.retired.find(p => p.id === id)?.learnedProp).toEqual(role);
    expect(validMiniMissions(retired)).toBe(true);
    const invalid = clone(retired);
    invalid.playerPopulation.retired.find(p => p.id === id)!.learnedProp!.week++;
    expect(validMiniMissions(invalid)).toBe(false);
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const closed = reload();
    const pick = previewLeagueEntry(closed,closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!pick.ok) throw Error(pick.message);
    const next = acceptLeagueEntry(closed,pick.preview);
    if (!next.ok) throw Error(next.message);
    const person = miniMissionMember(next.state,id)!;
    expect(person.learnedProp).toEqual(role);
    const first = next.state.miniMissions.results.find(r => r.terms.runKey === role!.runKey)?.firstAgainst;
    expect(first).toMatchObject({season:1,week:14});
    const archived = clone(next.state);
    archived.miniMissions.results.find(r => r.terms.runKey === role!.runKey)!.firstAgainst!.competitionId = 'another-league';
    expect(migrateState(archived).ok).toBe(false);
    const {competitionId} = first!;
    for (const fixtureId of ['not-a-fixture',`${competitionId}:f99999`,`${competitionId}:f0`,`${competitionId}:f25`]) {
      const bad = clone(next.state);
      bad.miniMissions.results.find(r => r.terms.runKey === role!.runKey)!.firstAgainst!.fixtureId = fixtureId;
      expect(migrateState(bad).ok,fixtureId).toBe(false);
    }
    person.stats.stamina -= 7;
    expect(effectiveRating(person,'prop')).toBe(Math.round(overallRating(person)));
    expect(migrateState(clone(next.state)).ok).toBe(true);

    loadState(next.state);
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const second = reload();
    const entry = previewLeagueEntry(second,second.competitions!.leagueCareer!.accepted!.leagueId);
    if (!entry.ok) throw Error(entry.message);
    const third = acceptLeagueEntry(second,entry.preview);
    if (!third.ok) throw Error(third.message);
    expect(third.state.competitions!.instances.some(i => i.id === competitionId)).toBe(false);
    expect(migrateState(clone(third.state)).ok).toBe(true);
    for (const fixtureId of ['not-a-fixture',`${competitionId}:f99999`,`${competitionId}:f0`]) {
      const bad = clone(third.state);
      bad.miniMissions.results.find(r => r.terms.runKey === role!.runKey)!.firstAgainst!.fixtureId = fixtureId;
      expect(migrateState(bad).ok,fixtureId).toBe(false);
    }
  },20000);
});
