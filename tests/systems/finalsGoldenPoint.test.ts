// tests/systems/finalsGoldenPoint.test.ts — matchday's side of golden point (N9.4;
// checker note on #221): the player's league rounds and finals are played with golden
// point, a pre-season trial without it; only a final is flagged as a knockout; a final
// won in golden point says so in the result toast, and a league round still level after
// it is a draw on the ladder.
import { describe, it, expect, beforeEach } from 'vitest';
import { bus, type LiveMatchData } from '../../src/core/events';
import { createNewGame, getState, setState, type Fixture } from '../../src/core/state';
import { advanceWeek, clearHeldWeek, clearTickHooks, clearSeasonHooks, resumeWeek } from '../../src/core/time';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { SEASON_ROUNDS } from '../../src/config';
import type { MatchResult } from '../../src/sim/events';
import { EMPTY_MATCH } from '../helpers/result';

function newGame(): void {
  bus.clear();
  clearTickHooks();
  clearSeasonHooks();
  clearHeldWeek();
  createNewGame('Finalists', 5);
  initLeague(getState());
  registerPlayerMatchSystem();
}

/** Kick off the player's match this week; what matchday hands the Match scene. */
function kickOff(): { fixture: Fixture; live: LiveMatchData } {
  let got: { fixture: Fixture; live: LiveMatchData } | null = null;
  const off = bus.on('match:started', (e) => void (got = { fixture: e.fixture, live: e.live! }));
  advanceWeek();
  off();
  expect(got).not.toBeNull();
  return got!;
}

describe('golden point at matchday (N9.4)', () => {
  beforeEach(() => newGame());

  it('a pre-season trial is played without golden point, and can end level', () => {
    const { fixture, live } = kickOff();
    expect(fixture.round).toBeLessThanOrEqual(0);
    expect(live.goldenPoint).toBeUndefined();
    expect(live.knockout).toBeUndefined();
    resumeWeek();
  });

  it('a regular round is played with golden point, not as a final', () => {
    setState({ preseason: 0 });
    const { fixture, live } = kickOff();
    expect(fixture.round).toBe(1);
    expect(live.goldenPoint).toBe(true);
    expect(live.knockout).toBeUndefined();
    resumeWeek();
  });

  it('a regular round still level after golden point is a draw: a ladder point each', () => {
    setState({ preseason: 0 });
    const { fixture } = kickOff();
    const toasts: string[] = [];
    bus.on('ui:notify', (n) => void toasts.push(n.text));
    // Two half-time whistles: the second is the break before golden point; nobody scored in it.
    const result: MatchResult = {
      homeScore: 12,
      awayScore: 12,
      events: [{ t: 7, kind: 'half-time', teamId: PLAYER_ID }, { t: 14, kind: 'half-time', teamId: PLAYER_ID }, { t: 18, kind: 'full-time', teamId: PLAYER_ID }],
      ...EMPTY_MATCH,
      injuries: [],
    };
    bus.emit('match:finished', { fixture, result });
    const row = (id: string) => getState().league.ladder.find((r) => r.clubId === id)!;
    for (const id of [fixture.homeId, fixture.awayId]) {
      expect(row(id)).toMatchObject({ played: 1, wins: 0, draws: 1, losses: 0, points: 1, pointsFor: 12, pointsAgainst: 12 });
    }
    expect(getState().league.fixtures.find((f) => f.round === 1 && f.homeId === fixture.homeId)!.result).toEqual({ homeScore: 12, awayScore: 12 });
    expect(toasts.some((t) => /DRAW 12–12 after golden point/.test(t))).toBe(true);
  });

  it('the player’s final is played with golden point, and a win in it says so', () => {
    const s = getState();
    const rival = s.league.clubs.find((c) => c.id !== PLAYER_ID)!.id;
    const final: Fixture = { round: SEASON_ROUNDS + 1, homeId: PLAYER_ID, awayId: rival };
    setState({ week: SEASON_ROUNDS + 1, league: { ...s.league, fixtures: [...s.league.fixtures, final] } });
    const { fixture, live } = kickOff();
    expect(fixture.round).toBe(SEASON_ROUNDS + 1);
    expect(live.goldenPoint).toBe(true);
    expect(live.knockout).toBe(true);
    // Full time: won in golden point.
    const toasts: string[] = [];
    bus.on('ui:notify', (n) => void toasts.push(n.text));
    const result: MatchResult = {
      homeScore: 17,
      awayScore: 16,
      events: [{ t: 19, kind: 'field-goal', teamId: PLAYER_ID, detail: 'good' }, { t: 19, kind: 'full-time', teamId: PLAYER_ID, detail: 'golden-point' }],
      ...EMPTY_MATCH,
      injuries: [],
    };
    bus.emit('match:finished', { fixture, result });
    expect(toasts.some((t) => /WIN 17–16 in golden point/.test(t))).toBe(true);
  });
});
