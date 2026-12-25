import { beforeEach, describe, expect, it } from 'vitest';
import { PROGRESSION, RETIRE_HARD_AGE } from '../../src/config';
import { migrateState } from '../../src/core/save';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { awardXp } from '../../src/systems/training';
import { traitLevel, withTrait } from '../../src/data/traits';
import { chooseEvent, eventChoiceProblem } from '../../src/systems/events';
import { captureMiniMissionAbandon, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { closeMiniMission } from '../../src/systems/miniMissions/participants';
import { miniMissionVariant } from '../../src/systems/miniMissions/variants';
import { miniMissionView } from '../../src/systems/miniMissions/view';
import { transferBetweenClubs } from '../../src/systems/playerTransfers';
import { classicBlock } from '../../src/systems/classic';
import { classicOwner, confirmClassic } from '../../src/systems/classicCommit';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { drawLesson, eventId, previewLesson, pupil, reload, startLesson, teacher } from '../helpers/miniMissionMentoring';
import { clone, installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

describe('Pass it on (#1359)', () => {
  it('waits a week when the pupil is at the Concrete Classic, and says so', async () => {
    await drawLesson();
    const run = startLesson().miniMissions.active!;
    expect(miniMissionView(getState(),run).dates.map(d => d.week)).toEqual([2,3]);
    const s = getState();
    const men = [pupil().id,...s.squad.filter(p => p.id !== pupil().id && p.id !== teacher().id && !classicBlock(s,p)).slice(0,3).map(p => p.id)];
    expect(confirmClassic(classicOwner(),{kind:'enter',men,style:'fast'}).ok).toBe(true);
    const view = miniMissionView(getState(),getState().miniMissions.active!);
    expect(view.dates.map(d => d.week)).toEqual([3,4]);
    expect(view.blocked).toContain('at the Concrete Classic');
    playSlot();
    expect(reload().miniMissions.active).toMatchObject({won:0,used:0});
    playSlot();
    expect(reload().miniMissions.active).toMatchObject({won:1,used:1});
  });

  it('quotes actual XP and the missed level, then awards only level I after two saved pre-season lessons', async () => {
    const offered = await drawLesson();
    const preview = previewLesson();
    expect(preview.terms).toMatchObject({
      eventId,kind:'veteranMentor',cost:3000,skill:'playmaker',teacherLevel:1,
      people:[{id:teacher().id},{id:pupil().id}],
    });
    expect(preview.lesson).toEqual({weeklyXp:15,totalXp:30,level:1,ordinaryLevel:2});
    expect(preview.dates.map(d => d.week)).toEqual([2,3]);
    expect(getState()).toBe(offered);
    const accepted = startLesson();
    expect(accepted.money).toBe(89000);
    expect(accepted.squad).toEqual(offered.squad);
    expect(playSlot()).toBe(false);
    const one = reload();
    expect(one.miniMissions.active).toMatchObject({won:1,used:1,log:[{proof:'lesson',xp:15}]});
    expect(miniMissionView(one,one.miniMissions.active!).forgoneXp).toBe(15);
    expect(pupil().xp).toBe(75);
    expect(traitLevel(pupil().traits,'playmaker')).toBe(0);
    expect(playSlot()).toBe(false);
    const saved = reload();
    expect(saved.miniMissions.active).toBeNull();
    expect(saved.miniMissions.results[0]).toMatchObject({phase:'complete',won:2,reason:expect.stringContaining('Playmaker I')});
    expect(saved.miniMissions.lessons).toEqual([{
      runKey:preview.terms.runKey,season:1,week:3,skill:'playmaker',teacher:preview.terms.people[0],
      pupil:preview.terms.people[1],xp:30,
    }]);
    expect(pupil()).toMatchObject({xp:75,level:1,unspentPoints:0});
    expect(traitLevel(pupil().traits,'playmaker')).toBe(1);
    expect(traitLevel(teacher().traits,'playmaker')).toBe(1);
    expect(migrateState(clone(saved)).ok).toBe(true);
    for (const change of [
      (v: typeof saved) => { v.miniMissions.lessons!.push(v.miniMissions.lessons![0]); },
      (v: typeof saved) => { v.miniMissions.lessons![0].xp++; },
      (v: typeof saved) => { v.miniMissions.lessons![0].teacher.name = 'Impostor'; },
      (v: typeof saved) => { delete v.miniMissions.lessons; },
      (v: typeof saved) => { v.miniMissions.results[0].log[0].xp = -1; },
      (v: typeof saved) => { pupil(v).traits = []; },
    ]) {
      const copy = clone(saved);
      change(copy);
      expect(migrateState(copy).ok,String(change)).toBe(false);
    }
    playSlot();
    expect(reload().miniMissions.lessons).toEqual(saved.miniMissions.lessons);
    expect(pupil()).toMatchObject({level:2,xp:50,unspentPoints:1});
  });

  it('keeps an open lesson valid when the teacher improves the skill mid-lesson', async () => {
    await drawLesson();
    startLesson();
    expect(playSlot()).toBe(false);
    const one = reload();
    setState({squad:one.squad.map(p => p.id === teacher(one).id ? {...p,traits:withTrait(p.traits,'playmaker',3)} : p)});
    expect(migrateState(clone(getState())).ok).toBe(true);
    expect(playSlot()).toBe(false);
    const saved = reload();
    expect(saved.miniMissions.results[0]).toMatchObject({phase:'complete',won:2});
    expect(saved.miniMissions.lessons).toHaveLength(1);
    expect(traitLevel(pupil().traits,'playmaker')).toBe(1);
  });

  it('replays both weekly awards at a fractional level boundary', async () => {
    const s = await drawLesson();
    setState({squad:s.squad.map(p => p === pupil() ? {...p,traits:withTrait(p.traits,'workhorse',2),
      level:9,xp:60.39999999999999} : p)});
    const one = awardXp(pupil(),PROGRESSION.WEEKLY_XP);
    const two = awardXp(one,PROGRESSION.WEEKLY_XP);
    expect(two).toMatchObject({level:9,xp:99.99999999999999});
    expect(previewLesson().lesson?.ordinaryLevel).toBe(two.level);
  });

  it('allows a different training rate each week but rejects impossible XP, even on the first payment', async () => {
    await drawLesson();
    startLesson();
    playSlot();
    const one = reload();
    const forged = clone(one);
    forged.miniMissions.active!.log[0].xp = 1_000_000_000;
    expect.soft(migrateState(forged).ok).toBe(false);
    setState({squad:one.squad.map(p => p === pupil() ? {...p,traits:withTrait(p.traits,'workhorse',2)} : p)});
    playSlot();
    const two = reload();
    const log = two.miniMissions.results[0].log;
    expect(log[0].xp).toBe(15);
    expect(log[1].xp).toBeCloseTo(19.8);
    expect(two.miniMissions.lessons![0].xp).toBeCloseTo(34.8);
    const altered = clone(two);
    altered.miniMissions.results[0].log[0].xp = 1_000_000_000;
    altered.miniMissions.lessons![0].xp = 1_000_000_000 + log[1].xp!;
    expect(migrateState(altered).ok).toBe(false);
  });

  it('checks both ages and the signed skill against the players even after closing the story', async () => {
    await drawLesson();
    startLesson();
    playSlot();
    const halfway = clone(reload());
    const ended = closeMiniMission(halfway,halfway.miniMissions.active!,'Ended early');
    playSlot();
    const completed = reload();
    for (const s of [completed,ended]) {
      const upgraded = clone(s);
      teacher(upgraded).traits = withTrait(teacher(upgraded).traits,'playmaker',3);
      expect(migrateState(upgraded).ok).toBe(true);
      for (const change of [
        (v: typeof s) => { teacher(v).age = 29; },
        (v: typeof s) => { pupil(v).age = 22; },
        (v: typeof s) => { Object.assign(teacher(v),{age:29,retiredAt:{season:0,week:1}}); },
        (v: typeof s) => { Object.assign(pupil(v),{age:25,retiredAt:{season:5,week:1}}); },
        (v: typeof s) => { teacher(v).traits = []; },
        (v: typeof s) => { Object.assign(v.miniMissions.results[0].terms,{teacherLevel:3}); },
        (v: typeof s) => {
          const {id,name} = v.squad.find(p => p.age < 21 && p.id !== pupil(v).id)!;
          v.miniMissions.results[0].terms.people[0] = {id,name};
          if (v.miniMissions.lessons) v.miniMissions.lessons[0].teacher = {id,name};
        },
      ]) {
        const copy = clone(s);
        change(copy);
        expect.soft(migrateState(copy).ok,s.miniMissions.results[0].phase + String(change)).toBe(false);
      }
    }
  });

  it('rejects incomplete terms at invitation, half-way and after either outcome', async () => {
    const invitation = clone(await drawLesson());
    startLesson();
    playSlot();
    const halfway = clone(reload());
    expect(halfway.miniMissions.active?.won).toBe(1);
    playSlot();
    const completed = clone(reload());
    const ended = closeMiniMission(halfway,halfway.miniMissions.active!,'Ended early');
    for (const s of [halfway,invitation,completed,ended]) {
      expect(migrateState(clone(s)).ok).toBe(true);
      for (const change of ['level','cost'] as const) {
        const copy = clone(s);
        const m = copy.miniMissions;
        const t = (m.invitation ?? m.active ?? m.results[0]).terms;
        if (change === 'level') Reflect.deleteProperty(t,'teacherLevel');
        else t.cost = 0;
        expect(migrateState(copy).ok,change).toBe(false);
      }
    }
  });

  it('keeps the lesson and its signed name when the mentor retires without a credited match', async () => {
    await drawLesson();
    const accepted = startLesson();
    const mentor = teacher();
    setState({squad:accepted.squad.map(p => p === mentor ? {...p, age:RETIRE_HARD_AGE - 1} : p === pupil() ? {...p,age:21,deal:{...p.deal!,endSeason:2}} : p)});
    while (getState().competitions!.leagueCareer!.phase === 'active') playSlot();
    const closed = reload();
    const pick = previewLeagueEntry(closed,closed.competitions!.leagueCareer!.accepted!.leagueId);
    if (!pick.ok) throw Error(pick.message);
    const next = acceptLeagueEntry(closed,pick.preview);
    if (!next.ok) throw Error(next.message);
    expect(next.state.playerPopulation.retired.some(p => p.id === mentor.id)).toBe(true);
    expect(next.state.miniMissions.lessons).toEqual(closed.miniMissions.lessons);
    expect(next.state.miniMissions.lessons![0].teacher).toEqual({id:mentor.id,name:mentor.name});
    expect(next.state.miniMissions.lessons![0].firstUse).toBeUndefined();
    expect(pupil(next.state).age).toBe(22);
    expect(migrateState(clone(next.state)).ok).toBe(true);
  },120_000);

  it('pauses for an injured teacher, retaining normal weekly XP, points and match gains', async () => {
    await drawLesson();
    const s = startLesson();
    setState({squad:s.squad.map(p => p === teacher() ? {...p,injuredWeeks:1} : p === pupil() ? {...p,unspentPoints:3} : p)});
    playSlot();
    expect(reload().miniMissions.active).toMatchObject({won:0,used:0,log:[{proof:'pause'}]});
    expect(pupil()).toMatchObject({xp:90,unspentPoints:3});
    playSlot();
    expect(reload().miniMissions.active?.won).toBe(1);
    expect(playSlot()).toBe(true);
    expect(reload().miniMissions.lessons?.[0]).toMatchObject({xp:30,week:4});
    expect((pupil().level! - 1) * 100 + pupil().xp!).toBeGreaterThan(90);
    expect(pupil().unspentPoints!).toBeGreaterThanOrEqual(3);
  });

  it('requires a re-quote for Workhorse and never removes other gains when a pupil leaves', async () => {
    const s = await drawLesson();
    const old = previewLesson();
    setState({squad:s.squad.map(p => p === pupil() ? {...p,traits:withTrait(p.traits,'workhorse',2)} : p)});
    expect(confirmMiniMission(old)).toMatchObject({ok:false,reason:'changed'});
    expect(previewLesson().lesson?.weeklyXp).toBeCloseTo(19.8);
    startLesson();
    playSlot();
    const one = reload();
    expect(one.miniMissions.active?.log[0].xp).toBeCloseTo(19.8);
    const move = transferBetweenClubs(one,one.clubId,one.league.clubs.find(c => c.id !== one.clubId && c.squad!.length < 12)!.id,pupil().id,0);
    if (!move.ok) throw Error(move.message);
    expect(move.state.miniMissions.results[0]).toMatchObject({won:1,phase:'ended',reason:expect.stringContaining(pupil().name)});
    expect(move.state.money).toBe(one.money);
    expect(move.state.miniMissions.lessons).toBeUndefined();
    expect(migrateState(clone(move.state)).ok).toBe(true);
  });

  it('blocks only another grant of the same trait until the coach ends the lesson', async () => {
    await drawLesson();
    const s = startLesson();
    const other = {id:'another',season:1,week:1,expiresAt:3,cardId:'specialistCoach',subjectId:pupil().id};
    const problem = () => eventChoiceProblem(getState(),other,[{kind:'playerTrait',trait:'playmaker'}]);
    expect(problem()).toMatch(/end.*lesson/i);
    expect(eventChoiceProblem(s,other,[{kind:'playerTrait',trait:'workhorse'}])).toBeUndefined();
    const abandon = captureMiniMissionAbandon(s.miniMissions.active!.terms.runKey);
    if (!abandon.ok) throw Error(abandon.message);
    expect(confirmMiniMission(abandon.preview).ok).toBe(true);
    expect(reload().money).toBe(s.money);
    expect(problem()).toBeUndefined();
  });

  it.each([0,1,null])('keeps the ordinary reply or default (%s)', async choice => {
    const s = await drawLesson();
    expect(s.miniMissions.invitation?.terms.kind).toBe('veteranMentor');
    const before = teacher().morale;
    if (choice === null) {
      playSlot();
      playSlot();
    } else expect(chooseEvent(eventId,choice)).toBe(true);
    const current = getState();
    expect(current.miniMissions).toMatchObject({invitation:null,active:null,offered:['veteranMentor']});
    expect(current.miniMissions.lessons).toBeUndefined();
    expect(teacher().morale).toBe(Math.min(100,before + (choice === 0 ? 5 : choice === 1 ? 4 : 2)));
    if (choice === 0) expect(pupil()).toMatchObject({xp:5,level:2});
  });

  it.each([[33,'brickWall'],[103,'brickWall'],[125,'playmaker']] as const)('offers only suitable pairs and skills in career %i', async (seed,skill) => {
    await leagueCareer(seed);
    const s = getState();
    const options = miniMissionVariant('veteranMentor')?.options(s,{eventId,runKey:'test',ruleVersion:1,season:1,clubId:s.clubId});
    expect(options?.some(t => t.kind === 'veteranMentor' && t.skill === skill)).toBe(true);
    if (seed === 33) expect(options?.map(t => t.people[1]!.name.split(' ')[0]).sort()).toEqual(['Darcy','Rafe']);
    if (seed === 125) {
      playSlot();
      expect(reload().miniMissions.invitation?.terms.people.map(p => p.name)).toEqual(['Brayden Fastbrook','Tane Binnington']);
    }
  });
});

describe('choosing the teacher', () => {
  it('binds the chosen veteran to the card, ordinary replies and frozen pupil combinations across reload', async () => {
    await leagueCareer(243);
    const s = getState();
    setState({eventDeck:{...s.eventDeck,rng:7},miniMissions:{...s.miniMissions,eligibleDrawsPassed:2}});
    playSlot();
    const offer = reload().miniMissions.invitation!;
    expect(offer?.terms.kind).toBe('veteranMentor');
    const other = offer.otherMentors![0].people[0];
    const broken = clone(getState());
    broken.miniMissions.invitation!.otherMentors![0].people[0].id = offer.terms.people[0]!.id;
    expect(migrateState(broken).ok).toBe(false);
    const forged = clone(getState());
    const invitation = forged.miniMissions.invitation!;
    const duplicate = clone(invitation.terms);
    duplicate.people[0]!.name = 'Fake';
    invitation.alternatives = [...(invitation.alternatives ?? []),duplicate];
    expect(migrateState(forged).ok).toBe(false);
    const original = previewLesson();
    const { selectMiniMissionMentor } = await import('../../src/systems/miniMissionCommit');
    expect(selectMiniMissionMentor(eventId,other.id)).toBeNull();
    expect(confirmMiniMission(original).ok).toBe(false);
    const saved = reload();
    expect(saved.miniMissions.invitation).toMatchObject({offeredAt:offer.offeredAt,terms:{people:[other,expect.anything()]}});
    expect(saved.eventDeck.pending[0]).toMatchObject({subjectId:other.id,subjectName:other.name,expiresAt:3});
    expect(previewLesson().options.every(t => t.people[0]?.id === other.id)).toBe(true);
    expect(saved.money).toBe(s.money + 2000);
    const morale = saved.squad.find(p => p.id === other.id)!.morale;
    expect(chooseEvent(eventId,0)).toBe(true);
    expect(getState().squad.find(p => p.id === other.id)?.morale).toBe(Math.min(100,morale+5));
  });
});
