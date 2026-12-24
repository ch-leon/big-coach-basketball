import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameState } from '../../src/core/state';
import { closedGatesFlag } from '../../src/data/events';
import { homeGate } from '../../src/systems/economy';
import { getCurrentFixture } from '../../src/systems/fixtures';
import { groundsMatchWeek } from '../../src/world/groundsMatchWeek';

function homeCareer(): GameState {
  return JSON.parse(readFileSync(new URL('../fixtures/saves/league-career/week-6.json', import.meta.url), 'utf8')) as GameState;
}

function currentTie(state: GameState) {
  const competitions = state.competitions!;
  const ref = getCurrentFixture(state, state.clubId)!;
  const instance = competitions.instances.find(i => i.id === ref.competitionId)!;
  return { instance, saved: instance.fixtures.find(f => f.id === ref.id)!, ref };
}

describe('Club match weeks', () => {
  it('reads the current structural home game and mirrors the match-day occupancy', () => {
    const s = homeCareer();
    const { ref } = currentTie(s);
    const expected = homeGate(s, ref);
    expect(groundsMatchWeek(s)).toEqual({ kind: 'home', opponentId: ref.awayId, occupancy: expected.attendance / expected.capacity });
    s.eventDeck.flags.push(closedGatesFlag(s.season, s.week));
    expect(groundsMatchWeek(s)).toMatchObject({ kind: 'home', occupancy: 0 });
  });

  it('uses the actual home and away teams, and leaves neutral and rest weeks on training', () => {
    const s = homeCareer();
    const { saved } = currentTie(s);
    [saved.homeId, saved.awayId] = [saved.awayId, saved.homeId];
    expect(groundsMatchWeek(s)).toEqual({ kind: 'away', opponentId: saved.homeId });
    saved.neutral = true;
    expect(groundsMatchWeek(s)).toEqual({ kind: 'training' });
    s.week += 1;
    expect(groundsMatchWeek(s)).toEqual({ kind: 'training' });
  });

  it('uses the saved league stage for a home final, not the round number of the tie', () => {
    const s = homeCareer();
    const { instance, saved } = currentTie(s);
    const stage = instance.definition.stages.find(stage => stage.kind === 'knockout')!;
    saved.stageId = stage.id;
    saved.round = 1;
    expect(groundsMatchWeek(s)).toMatchObject({ kind: 'final', opponentId: saved.awayId });
    saved.status = 'completed';
    expect(groundsMatchWeek(s)).toEqual({ kind: 'training' });
  });
});
