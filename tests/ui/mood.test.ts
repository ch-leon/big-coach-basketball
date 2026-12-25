import { beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { createNewGame, getState, type Fixture, type GameState, type Player } from '../../src/core/state';
import { marketWage } from '../../src/data/player';
import { moodReasons, moodText, promiseText, resultRun } from '../../src/ui/mood';

beforeEach(() => { bus.clear(); createNewGame('Mood Test', 600); });
const settled = (): Player => { const p = getState().squad[0]!; return { ...p, wage: marketWage(p), contractWeeks: 40 }; };
const told = (recentMinutes: number[]): Player => { const p = settled(); return { ...p, deal: { ...p.deal!, promise: 'starter' }, recentMinutes }; };

describe('a mood and its reasons', () => {
  it('worst first, good news last', () => {
    expect(moodText('Filthy', moodReasons(told([31, 31, 31]), -3))).toBe('Filthy. Promised a start, playing 31%. Lost three in a row.');
    expect(moodReasons({ ...told([31, 31, 31]), contractWeeks: 2 }, 2)).toEqual(['Promised a start, playing 31%', 'Contract running down', 'Won two in a row']);
    expect(moodReasons(told([70, 70, 70]))).toEqual(['Promised a start, playing 70%']);
    expect(moodReasons(settled(), 1)).toEqual([]);
  });

  it('tells his promise in full, and when it is too early to judge', () => {
    expect(promiseText(settled())).toBeNull();
    expect(promiseText(told([70]))).toBe('Promised a start: 55% or more of the match, judged after three league matches.');
    expect(promiseText(told([60, 60, 60, 64]))).toBe('Promised a start: 55% or more of the match, over his last five league matches.');
  });

  it('reads the run of results, trials left out', () => {
    const s = getState();
    const played = (round: number, us: number, them: number): Fixture =>
      ({ round, homeId: s.clubId, awayId: 'x', result: { homeScore: us, awayScore: them } }) as Fixture;
    const after = (...fixtures: Fixture[]): GameState => {
      const { competitions: _, ...rest } = s;
      return { ...rest, league: { ...s.league, fixtures } } as GameState;
    };
    expect(resultRun(after())).toBe(0);
    expect(resultRun(after(played(0, 1, 2), played(1, 9, 2), played(2, 9, 2)))).toBe(2);
    expect(resultRun(after(played(1, 9, 2), played(2, 1, 2), played(3, 1, 2), played(4, 1, 2)))).toBe(-3);
  });
});
