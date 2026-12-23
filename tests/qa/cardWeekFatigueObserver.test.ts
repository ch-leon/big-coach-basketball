import { expect, it } from 'vitest';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { plantCard, playPickCard } from '../../src/systems/cardWeek';
import { createFatigueObserver } from '../../src/qa/personas/fatigueObserver';
import { runLeaguePersona } from '../../src/qa/personas/league';

it('separates stored fatigue, projected kickoff and injury recovery for each exact card', async () => {
  const base = await prepareLeagueCareer({clubName:'Observer QA',seed:7919,cardWeek:true});
  const choice = previewLeagueEntry(base,base.competitions!.world!.profile.startingDivisionId);
  if (!choice.ok) throw new Error(choice.message);
  const entered = acceptLeagueEntry(base,choice.preview);
  if (!entered.ok) throw new Error(entered.message);
  const starter = entered.state.lineup.starters[0]!;
  const bench = entered.state.lineup.bench[0]!;
  // A 10-player start has no spare man outside the lineup, so add one (4 Dec 2026).
  const { catalogueId: _catalogueId, ...source } = entered.state.squad.find(p => p.id !== starter && p.id !== bench)!;
  const spare = { ...source, id: 'qa-reserve', name: 'QA Reserve' };
  const reserve = spare.id;
  const state = {...entered.state,squad:[...entered.state.squad,{...spare,injuredWeeks:3}],
    cardWeek:{...entered.state.cardWeek!,weeklyFatigue:{[starter]:81,[bench]:35}}};
  const observer = createFatigueObserver();
  observer.begin(state);
  observer.capture('beforeOffers',state);
  for (const [id,target] of [['fatigueWipe',starter],['iceBaths',undefined],['injuryRepair',reserve]] as const) {
    const offered = plantCard(state,id);
    if (typeof offered==='string') throw new Error(offered);
    const played = playPickCard(offered,0,target);
    if (typeof played==='string') throw new Error(played);
    observer.cardPlayed(id,offered,played.state);
  }
  const observation = observer.snapshot()[0]!;
  expect(observation.projections.beforeOffers?.players).toContainEqual({
    id:starter,role:'starter',at:0,storedFatigue:81,fatigue:61,
  });
  const [wipe,ice,injury] = observation.recovery;
  expect(wipe?.id).toBe('fatigueWipe');
  expect(wipe?.changes).toMatchObject([{playerId:starter,roleBefore:'starter',storedBefore:81,storedAfter:0,
    projectedBefore:61,projectedAfter:0,injuredWeeksBefore:0,injuredWeeksAfter:0}]);
  expect(ice?.id).toBe('iceBaths');
  expect(ice?.changes).toEqual(expect.arrayContaining([expect.objectContaining({
    playerId:bench,storedBefore:35,storedAfter:5,projectedBefore:15,projectedAfter:0,
  })]));
  expect(injury?.id).toBe('injuryRepair');
  expect(injury?.changes).toMatchObject([{playerId:reserve,storedBefore:0,storedAfter:0,
    projectedBefore:0,projectedAfter:0,injuredWeeksBefore:3,injuredWeeksAfter:1}]);
});

it('joins opt-in projections to real Cup and League kickoff without changing any settled outcome', async () => {
  // This canonical opening holds and plays a Level III card within twelve weeks.
  const common = {seed:87208,seasons:1,weeks:12,mode:'persona' as const,persona:'min-maxer',
    difficulty:'normal' as const,pack:'au' as const,careerMode:'league' as const,bonusEvents:'cup-showground' as const,cardWeek:true};
  const unchanged = await runLeaguePersona(common);
  const result = await runLeaguePersona({...common,observeFatigue:true});
  expect(unchanged.problems).toEqual([]);
  expect(result.problems).toEqual([]);
  expect(result.seasons).toHaveLength(1);
  const {observeFatigue,seasons,...rest} = result;
  expect({...rest,seasons:seasons.map(({fatigueDiagnostics,...s})=>s)}).toEqual(unchanged);
  const rows = seasons[0]!.fatigueDiagnostics!.intervals;
  expect(rows).toHaveLength(common.weeks);
  expect(rows.some(r=>!r.match)).toBe(true);
  const played = rows.filter(r=>r.match);
  const fixtures = seasons[0]!.fixtures.filter(r=>r.decider!=='forfeit');
  expect(fixtures.map(f=>f.kind)).toEqual(expect.arrayContaining(['regular','cup']));
  expect(new Set(played.map(r=>r.match!.fixtureId))).toEqual(new Set(fixtures.map(r=>r.fixtureId)));
  for (const r of played) {
    expect(r.match!.fixtureMismatch).toBe(false);
    expect(r.match!.fatigueMismatches).toEqual([]);
    expect(r.match!.sameRole).toBeGreaterThanOrEqual(9);
    expect(r.match!.actual.filter(p=>p.role==='starter')).toHaveLength(9);
  }
  const level = seasons[0]!.fatigueDiagnostics!.levelIII;
  expect(level.activated.length).toBeGreaterThan(0);
  expect(new Set([...level.held,...level.activated].map(l=>l.cardId))).toEqual(new Set(seasons[0]!.levelIII.map(l=>l.cardId)));
}, 90_000);
