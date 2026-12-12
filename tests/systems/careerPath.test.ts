import { describe, expect, it } from 'vitest';
import { createNewGame, newCardWeek } from '../../src/core/state';
import { buildChampionsSeries } from '../../src/data/championsSeries';
import { careerPath } from '../../src/systems/careerPath';
import { competitions, progress } from '../data/leagueCareerFixtures';

function career(cardWeek = false) {
  const state = createNewGame('Career Path FC', 574);
  if (cardWeek) state.cardWeek = newCardWeek(574);
  const saved = competitions(1, false);
  saved.leagueCareer = { ...progress(), phase: 'active' };
  state.competitions = saved;
  return { state, saved, leagues: saved.world!.divisions, progress: saved.leagueCareer };
}

describe('career path', () => {
  it('shows finals goals, the quoted title prize and permanent access without changing the save', () => {
    const { state, leagues, progress } = career();
    const [local, championship] = leagues;
    const before = JSON.stringify(state);
    expect(careerPath(state)).toMatchObject({
      next: `Win the ${local!.name} finals title to unlock ${championship!.name} permanently.`,
      prize: { amount: 40_000, reason: 'first-title' },
      steps: [
        { detail: 'Current league', current: true },
        { detail: `Win ${local!.name} finals` },
        { detail: `Win ${championship!.name} finals` },
        { name: 'Champions Series' },
      ],
    });
    expect(JSON.stringify(state)).toBe(before);
    progress.access.push({ leagueId: championship!.id });
    expect(careerPath(state)?.next).toBe(`${championship!.name} unlocked. Choose it at season end.`);
    progress.phase = 'next-season-choice';
    expect(careerPath(state)?.next).toBe(`${championship!.name} unlocked. Choose it for next season.`);
    expect(careerPath(state)?.steps[1]?.detail).toBe('Unlocked permanently');
  });

  it('uses saved statuses for the live tally, decider, loss and return to the title goal', () => {
    const { state, saved, leagues } = career();
    const premier = saved.instances.find(i => i.id === leagues[2]!.instanceId)!;
    const rival = premier.entrantIds[0]!;
    const series = buildChampionsSeries(premier, state.clubId, rival, false);
    saved.instances.push(series);
    const play = (index: number, winnerId: string) => {
      const fixture = series.fixtures[index]!;
      fixture.status = 'completed';
      fixture.result = { homeScore: 12, awayScore: 0, winnerId, decider: 'score' };
    };
    expect(careerPath(state)?.seriesLine).toContain('0–0 · Game 1, Week 1 home');
    play(0, rival);
    state.week = 2;
    series.status = 'active';
    expect(careerPath(state)?.seriesLine).toContain('0–1 · Game 2, Week 3 away');
    play(1, state.clubId);
    state.week = 4;
    expect(careerPath(state)?.seriesLine).toContain('1–1 · Game 3, Week 4 home');
    play(2, rival);
    state.week = 5;
    series.status = 'completed';
    expect(careerPath(state)).toMatchObject({ next: `Win ${leagues[2]!.name} finals for another try.` });
    expect(careerPath(state)?.seriesLine).toContain('Lost 1–2');
    expect(careerPath(state)?.firstWinSeason).toBeUndefined();
  });

  it('shows only league steps in Card Week', () => {
    const { state } = career(true);
    expect(careerPath(state)?.steps).toHaveLength(3);
    expect(careerPath(state)?.steps.some(step => step.name === 'Champions Series')).toBe(false);
  });
});
