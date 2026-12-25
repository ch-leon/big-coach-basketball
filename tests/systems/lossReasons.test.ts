// "Why did I lose?" on the match report: each rule, on a result made by hand.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  FITNESS_GAP, FLAT_MORALE_GAP, lossReasons, MAX_REASONS, MIN_REASONS, OUTGUNNED_GAP, REBOUND_GAP, TURNOVER_GAP,
} from '../../src/systems/lossReasons';
import { MORALE } from '../../src/config';
import { bus } from '../../src/core/events';
import { createNewGame, getState, type GameState, type PlacedFacility } from '../../src/core/state';
import { initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import type { MatchResult, TeamBox, TeamSheet } from '../../src/sim/events';

beforeEach(() => bus.clear());

/** A club with a strong training base, so "behind the league" stays quiet. */
const club = (): GameState => {
  createNewGame('Test FC', 11);
  initLeague(getState());
  const court = (i: number): PlacedFacility => ({ id: `p${i}`, defId: 'trainingPaddock', level: 3, x: i * 2, y: 0 });
  return { ...getState(), facilities: [court(0), court(1)] };
};
const rivalId = (s: GameState): string => s.league.clubs.find((c) => c.id !== PLAYER_ID)!.id;
const sheet = (clubId: string, over: Partial<TeamSheet> = {}): TeamSheet =>
  ({ clubId, name: clubId, attack: 60, defense: 60, fitness: 60, colors: ['#000', '#fff'], ...over }) as TeamSheet;
/** The picked five, each at his own position, and a full bench. */
const ours = (s: GameState, over: Partial<TeamSheet> = {}): TeamSheet => {
  const five = s.lineup.starters.map((id) => s.squad.find((p) => p.id === id)!);
  const entry = (p: GameState['squad'][number]) => ({ id: p.id, name: p.name, position: p.position });
  return sheet(PLAYER_ID, { roster: five.map(entry), bench: s.squad.filter((p) => !five.includes(p)).slice(0, 5).map(entry), rotation: 'standard', ...over });
};
const box = (over: Partial<TeamBox> = {}): TeamBox =>
  ({ turnovers: 5, rebounds: 10, threesMade: 3, threesTaken: 9, freeMade: 4, freeTaken: 6, ...over }) as TeamBox;
const result = (mine: Partial<TeamBox> = {}, theirs: Partial<TeamBox> = {}, over: Partial<MatchResult> = {}): MatchResult => ({
  homeScore: 30, awayScore: 40, periods: { home: [8, 8, 7, 7], away: [10, 10, 10, 10] }, events: [], players: [], injuries: [],
  stats: { home: box(mine), away: box(theirs) }, ...over,
});
const why = (s: GameState, r = result(), us = ours(s), them = sheet(rivalId(s))) =>
  lossReasons(r, { homeId: PLAYER_ID, awayId: rivalId(s) }, { home: us, away: them }, s);

describe('when the report gives reasons', () => {
  it('gives none for a win, or for a match the club was not in', () => {
    const s = club();
    expect(why(s, result({}, {}, { homeScore: 41 }))).toEqual([]);
    expect(lossReasons(result(), { homeId: 'a', awayId: 'b' }, { home: ours(s), away: sheet('b') }, s)).toEqual([]);
  });

  it('gives two plain ones for a loss with nothing in it, and three at most', () => {
    const s = club();
    expect(why(s).map((r) => r.screen)).toEqual(['lineup', 'recruit']);
    expect(MIN_REASONS).toBe(2);
    const all = why(s, result({ turnovers: 20, threesMade: 0, freeMade: 0 }), ours(s, { bench: [] }), sheet(rivalId(s), { attack: 90 }));
    expect(all).toHaveLength(MAX_REASONS);
  });

  it('reads the right side when the club is away', () => {
    const s = club();
    const r = lossReasons(result({ turnovers: 2 }, { turnovers: 12 }, { homeScore: 50 }), { homeId: rivalId(s), awayId: PLAYER_ID },
      { home: sheet(rivalId(s)), away: ours(s) }, s);
    expect(r[0]!.text).toBe('You turned it over 12 times to their 2');
  });
});

describe('each reason', () => {
  it('out-rated', () => {
    const s = club();
    expect(why(s, result(), ours(s), sheet(rivalId(s), { attack: 60 + OUTGUNNED_GAP }))[0]).toEqual({ text: 'Their attack rated 66 to your 60', screen: 'recruit', cta: 'Find a scorer' });
    expect(why(s, result(), ours(s), sheet(rivalId(s), { defense: 60 + OUTGUNNED_GAP }))[0]).toMatchObject({ text: 'Their defence rated 66 to your 60', cta: 'Find a stopper' });
  });

  it('turnovers and rebounds', () => {
    const s = club();
    expect(why(s, result({ turnovers: 5 + TURNOVER_GAP }))[0]).toMatchObject({ text: 'You turned it over 9 times to their 5', screen: 'lineup' });
    expect(why(s, result({}, { rebounds: 10 + REBOUND_GAP }))[0]).toMatchObject({ text: 'They won the boards 16 to 10', screen: 'recruit' });
  });

  it('threes and free throws', () => {
    const s = club();
    expect(why(s, result({ threesMade: 1 }))[0]).toMatchObject({ text: 'You hit 1 of 9 threes, they hit 3 of 9', cta: 'Find a shooter' });
    expect(why(s, result({ freeMade: 0, freeTaken: 8 }, { freeMade: 8, freeTaken: 8 }))[0]).toMatchObject({ text: 'You made 0 of 8 free throws, they made 8 of 8', screen: 'lineup' });
  });

  it('legs: the coach\'s own minutes say who was run into the ground, not the preset he left behind', () => {
    const s = club(), faded = result({}, {}, { periods: { home: [10, 8, 7, 4], away: [8, 10, 10, 12] } });
    const text = (over: Partial<TeamSheet>): string => why(s, faded, ours(s, over)).map((r) => r.text).join();
    expect(text({ rotation: 'standard', minutes: [420, 420, 420, 420, 420] })).toContain('ran out of legs');
    expect(text({ rotation: 'tight', minutes: [270, 270, 270, 270, 270] })).not.toContain('ran out of legs');
  });

  it('legs: a short bench, or their fitness', () => {
    const s = club();
    expect(why(s, result(), ours(s, { bench: ours(s).bench!.slice(0, 2) }))[0]!.text).toBe('Only 2 on the bench to rotate');
    expect(why(s, result(), ours(s), sheet(rivalId(s), { fitness: 60 + FITNESS_GAP }))[0]!.text).toBe('Their fitness rated 68 to your 60');
  });

  it('a starter who missed it', () => {
    const s0 = club();
    const id = s0.lineup.starters[4]!;
    const s = { ...s0, squad: s0.squad.map((p) => (p.id === id ? { ...p, injuredWeeks: 2 } : p)) };
    const us = ours(s);
    const name = s.squad.find((p) => p.id === id)!.name;
    const r = why(s, result(), { ...us, roster: us.roster!.filter((m) => m.id !== id) })[0]!;
    expect(r.text).toContain(`${name}, missed it injured`);
    expect(r.screen).toBe('lineup');
  });

  it('low morale sends you to the Canteen', () => {
    const s = club();
    const us = ours(s);
    const morale = MORALE.NEUTRAL - FLAT_MORALE_GAP;
    expect(why(s, result(), { ...us, roster: us.roster!.map((m) => ({ ...m, morale })) })[0]).toMatchObject({ screen: 'build', cta: 'Build a Canteen' });
  });
});
