// The persona seed's season (bench, results) was recorded on the 100m field.
import '../helpers/stagedReplay';
import { expect, it } from 'vitest';
import { CHALLENGE_EDITIONS } from '../../src/data/individualChallengeRules';
import { runLeaguePersona } from '../../src/qa/personas/league';

const seedCase = { seed:7919, seasons:1, weeks:9, mode:'persona' as const, persona:'min-maxer',
  difficulty:'normal' as const, pack:'au' as const, careerMode:'league' as const };

it('runs the same lawful Open Cup and Showground gates in both matched arms', async () => {
  const arms = [];
  for (const cardWeek of [false,true]) arms.push(await runLeaguePersona({...seedCase,cardWeek,bonusEvents:'cup-showground'}));
  for (const r of arms) {
    expect(r.problems).toEqual([]);
    expect(r.intervals).toBe(9);
    expect(r.saves).toEqual(['initial-choice','season-1-entry','season-1-partial']);
    expect(r.bonusEvents).toBe('cup-showground');
    const season = r.seasons[0]!;
    const bonus = season.bonusEvents!;
    expect(bonus).toMatchObject({cupEnteredWeek:6, openCupTiesPlayed:1, showground:{outcome:'completed',bookingWeek:5}});
    expect(season.fixtures.filter(m=>m.kind==='cup').map(m=>m.week)).toEqual([7]);
    const eventMatch = season.fixtures.find(f=>f.week===CHALLENGE_EDITIONS.showground.eventWeek)!;
    const awayId = bonus.showground.booked?.playerId;
    expect(eventMatch.kind).toBe('regular');
    expect(awayId).toEqual(expect.any(String));
    expect(eventMatch.starters).toHaveLength(9);
    // A 10-17 player club with the camper away has a thin bench: at most one man (4 Dec 2026; was exactly 4).
    expect(eventMatch.benchIds!.length).toBeLessThanOrEqual(1);
    expect([...eventMatch.starters.map(p=>p.id),...eventMatch.benchIds!]).not.toContain(awayId);
    expect(season.bonusEventsEntered).toBe(3); // Skills Camp, showground, one Cup tie.
    expect(bonus.showground.fatigueAfterReturn).toBe(r.cardWeek ? 20 : 0);
  }
}, 30_000);

it('keeps Cup-only separate from the unchanged camp-only baseline', async () => {
  const cup = await runLeaguePersona({...seedCase,weeks:8,bonusEvents:'cup'});
  const baseline = await runLeaguePersona({...seedCase,weeks:8});
  expect(cup.problems).toEqual([]);
  expect(baseline.problems).toEqual([]);
  expect(cup.seasons[0]?.bonusEvents).toMatchObject({
    cupEnteredWeek:6,openCupTiesPlayed:1,showground:{outcome:'not-in-cohort'},
  });
  expect(baseline.seasons[0]?.bonusEvents).toBeUndefined();
  expect(baseline.seasons[0]?.fixtures.some(f=>f.kind==='cup')).toBe(false);
  expect(baseline.seasons[0]?.bonusEventsEntered).toBe(1);
}, 30_000);
