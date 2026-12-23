// tests/ui/matchIntroView.test.ts — which matches get the full intro, and what its cards say (docs/specs/match-intros.md).
import { beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, type Fixture, type GameState } from '../../src/core/state';
import { competitions, progress } from '../data/leagueCareerFixtures';
import { careerFixture } from '../helpers/playerCareer';
import { rivalMatchSheet } from '../../src/systems/matchday';
import { playerRivalContext } from '../../src/systems/rivalRound';
import { resolveLineup } from '../../src/systems/lineup';
import { teamSheetFromSquad } from '../../src/match/league/sheets';
import { leagueSeasonView, nextSeasonFixture } from '../../src/systems/leagueSeasonView';
import { MUSIC_CUES } from '../../src/fx/audio';
import { introMs, introsOn } from '../../src/ui/matchIntro';
import { INTRO_MS, MICK_INTRO, bigGame, halfLine, keyMan, matchIntroView, metBefore } from '../../src/ui/matchIntroView';
import { introKeys } from '../../src/match/view/introKeys';
import { overallRating } from '../../src/data/player';

let state: GameState;
let fixture: Fixture;
beforeEach(() => {
  state = careerFixture(7);
  fixture = nextSeasonFixture(state)!;
});
const kickoffSheets = () => {
  const rival = state.league.clubs.find((c) => c.id === (fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId))!;
  const mine = teamSheetFromSquad(state.squad, state.clubId, state.clubName, ['#000000', '#ffffff'], resolveLineup(state.lineup, state.squad));
  const theirs = rivalMatchSheet(rival, playerRivalContext(state));
  return fixture.homeId === state.clubId ? { home: mine, away: theirs } : { home: theirs, away: mine };
};
const match = (over: object = {}) => {
  const { home, away } = kickoffSheets();
  return { fixture, home, away, mine: fixture.homeId === state.clubId ? 'home' as const : 'away' as const, weather: 'clear' as const, knockout: false, ...over };
};

describe('match intros', () => {
  it('a club never met is a big game; a final always is', () => {
    const m = match();
    expect(metBefore(state, m.mine === 'home' ? m.away.clubId : m.home.clubId, fixture)).toBe(false);
    expect(bigGame(state, m)).toBe(true);
    expect(bigGame(state, match({ knockout: true }))).toBe(true);
  });

  it('a club played this season, or in a league from an earlier one, has been met', () => {
    const rival = state.clubId === fixture.homeId ? fixture.awayId : fixture.homeId;
    const later = structuredClone(state);
    later.league.fixtures.find((f) => f.homeId === fixture.homeId && f.awayId === fixture.awayId)!.result = { homeScore: 1, awayScore: 0 };
    expect(metBefore(later, rival, fixture)).toBe(true);
    expect(bigGame(later, match({ fixture: { ...fixture, round: 5 } }))).toBe(false);
    expect(bigGame(later, match({ fixture: { ...fixture, round: 1 } }))).toBe(true);
    expect(metBefore({ ...state, season: 2 }, rival, fixture)).toBe(true);
    // A League career: this season's results, then the leagues it has finished a season in.
    const career = createNewGame('Read FC', 574);
    career.competitions = competitions(1, false);
    career.competitions.leagueCareer = { ...progress(), phase: 'active' };
    const view = leagueSeasonView(career)!;
    const next = view.next!.fixture; const them = next.homeId === view.clubId ? next.awayId : next.homeId;
    const bridge = { ...view.next!.bridge, id: next.id };
    expect(metBefore(career, them, bridge)).toBe(false);
    career.history = [{ league: { leagueId: view.division.id } }] as unknown as GameState['history'];
    expect(metBefore(career, them, bridge)).toBe(true);
  });

  it('writes the cards off the sheets', () => {
    const v = matchIntroView(state, match({ weather: 'wind' }));
    expect(v.full).toBe(true);
    expect(v.home.name).not.toBe(v.away.name);
    expect(v.home.place).toBe('First hit-out');
    expect(v.occasion).toMatch(/ · (Home|Away|Neutral ground) · Windy$/);
    expect(v.keys).toHaveLength(3);
    expect(Object.values(MICK_INTRO).flat()).toContain(v.mick);
  });

  it('the key man is the best rated of the men on the sheet', () => {
    const { home } = kickoffSheets();
    const squad = home.clubId === state.clubId ? state.squad : state.league.clubs.find((c) => c.id === home.clubId)!.squad!;
    const top = Math.max(...home.roster!.map((e) => overallRating(squad.find((p) => p.id === e.id)!)));
    expect(keyMan(state, home)!.rating).toBe(Math.round(top));
    expect(keyMan(state, { ...home, roster: [] })).toBeNull();
  });

  it('reads the plans off the counter matrix', () => {
    const keys = introKeys({ attack: 'grind', defence: 'slide' }, { attack: 'expansive', defence: 'compressed' }, 'rain', null);
    expect(keys).toEqual(['With the ball: their Compressed is set up for your Tight.', 'Without it: your Slide has the answer to their Expansive.', 'It’s wet. Hang on to the ball.']);
  });

  it('the second half has one thing to say', () => {
    const n = (errors: number, breaks: number) => [{ label: 'Breaks', count: breaks, target: 2 }, { label: 'Errors', count: errors, target: 2 }];
    expect(halfLine(6, 0, n(3, 1))).toBe('3 errors in the first half. Hang on to it.');
    expect(halfLine(0, 6, n(1, 0))).toBe('No line breaks yet. Move them around.');
    expect(halfLine(12, 6, n(1, 0))).toBe('Up by 6. Now go and win it again.');
    expect(halfLine(0, 6, n(1, 1))).toBe('Down by 6. Plenty of footy left.');
    expect(halfLine(6, 6, n(1, 1))).toBe('All square. Next try’s worth plenty.');
  });

  it('the full cards last the build of the music, near enough', () => {
    const full = introMs({ full: true, keyMen: {} as never });
    expect(Math.abs(full / 1000 - MUSIC_CUES.runout.hit!)).toBeLessThan(0.1);
    expect(introMs({ full: false, keyMen: null })).toBe(INTRO_MS.short);
    expect(INTRO_MS.half / 1000).toBeLessThan(MUSIC_CUES.restart.hit!);
  });

  it('stays out of the way with no page to show on', () => {
    expect(introsOn({ webdriver: true })).toBe(false);
  });
});
