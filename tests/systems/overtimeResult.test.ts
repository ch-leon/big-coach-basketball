// Matchday's side of overtime: there are no draws, so a match that is level after four
// quarters is won in overtime and the result toast says so. Only a final is a knockout.
import { describe, it, expect, beforeEach } from 'vitest';
import { bus, type LiveMatchData } from '../../src/core/events';
import { createNewGame, getState, setState, type Fixture } from '../../src/core/state';
import { advanceWeek, clearHeldWeek, clearTickHooks, clearSeasonHooks, resumeWeek } from '../../src/core/time';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { SEASON_ROUNDS } from '../../src/config';
import type { MatchResult } from '../../src/sim/events';
import { EMPTY_MATCH } from '../helpers/result';

function kickOff(): { fixture: Fixture; live: LiveMatchData } {
  let got: { fixture: Fixture; live: LiveMatchData } | null = null;
  const off = bus.on('match:started', (e) => void (got = { fixture: e.fixture, live: e.live! }));
  advanceWeek();
  off();
  expect(got).not.toBeNull();
  return got!;
}

function toastsFor(fixture: Fixture, result: MatchResult): string[] {
  const toasts: string[] = [];
  bus.on('ui:notify', (n) => void toasts.push(n.text));
  bus.emit('match:finished', { fixture, result });
  return toasts;
}

describe('overtime at matchday', () => {
  beforeEach(() => {
    bus.clear(); clearTickHooks(); clearSeasonHooks(); clearHeldWeek();
    createNewGame('Finalists', 5);
    initLeague(getState());
    registerPlayerMatchSystem();
  });

  it('flags neither a trial nor a regular round as a knockout', () => {
    const trial = kickOff();
    expect(trial.fixture.round).toBeLessThanOrEqual(0);
    expect(trial.live.knockout).toBeUndefined();
    resumeWeek();
    clearHeldWeek();
    setState({ preseason: 0, week: 1 });
    const round = kickOff();
    expect(round.fixture.round).toBe(1);
    expect(round.live.knockout).toBeUndefined();
  });

  it.each([[1, 'in overtime'], [2, 'after 2 overtimes']])('a round won after %i overtimes is a win on the ladder and says so', (extra, words) => {
    setState({ preseason: 0 });
    const { fixture } = kickOff();
    const quarters = (last: number) => [10, 10, 10, 10, ...Array.from({ length: extra }, (_, i) => i === extra - 1 ? last : 4)];
    const total = 40 + 4 * (extra - 1);
    const toasts = toastsFor(fixture, { ...EMPTY_MATCH, homeScore: total + 6, awayScore: total + 3,
      periods: { home: quarters(6), away: quarters(3) }, events: [], injuries: [] });
    const row = (id: string) => getState().league.ladder.find((r) => r.clubId === id)!;
    expect(row(fixture.homeId)).toMatchObject({ played: 1, wins: 1, draws: 0, points: 2 });
    expect(row(fixture.awayId)).toMatchObject({ played: 1, losses: 1, draws: 0, points: 0 });
    expect(toasts.some((t) => t.endsWith(words))).toBe(true);
  });

  it('plays a final as a knockout', () => {
    const s = getState();
    const rival = s.league.clubs.find((c) => c.id !== PLAYER_ID)!.id;
    const final: Fixture = { round: SEASON_ROUNDS + 1, homeId: PLAYER_ID, awayId: rival };
    setState({ week: SEASON_ROUNDS + 1, preseason: 0, league: { ...s.league, fixtures: [...s.league.fixtures, final] } });
    const { fixture, live } = kickOff();
    expect(fixture.round).toBe(SEASON_ROUNDS + 1);
    expect(live.knockout).toBe(true);
    const toasts = toastsFor(fixture, { ...EMPTY_MATCH, homeScore: 47, awayScore: 40, events: [], injuries: [] });
    expect(toasts.some((t) => /47–40$/.test(t))).toBe(true);
  });
});
