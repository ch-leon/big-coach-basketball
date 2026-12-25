// tests/ui/screens/awardsNight.test.ts — the season's stats on screen (#111): the averages on a
// player's page, the leaders, and awards night from the first award to the last.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewGame, getState, setState, type SeasonStats } from '../../../src/core/state';
import { bus } from '../../../src/core/events';
import { initLeague } from '../../../src/systems/fixtures';
import { seasonAwards } from '../../../src/systems/awards';
import { closeTopMost } from '../../../src/ui/back';
import { closeModal } from '../../../src/ui/dom';
import { openAwardsNight } from '../../../src/ui/screens/awardsNight';
import { openLeadersScreen } from '../../../src/ui/screens/leaders';
import { openPlayerPage } from '../../../src/ui/screens/player';
import { stubDocument, type StubNode } from '../stubDom';

const season = (games: number, points: number): SeasonStats =>
  ({ season: 1, games, points: points * games, rebounds: games, assists: games, steals: games, blocks: games, threes: games, floor: [games, 0, games * 270, 45, 100, 7, 20, 3, 4] });

beforeEach(() => {
  bus.clear();
  stubDocument();
  setState(createNewGame('Test FC', 11));
  initLeague(getState());
  const s = getState();
  const rival = s.league.clubs.find((c) => c.id !== s.clubId && c.squad?.length)!;
  setState({ ...s, squad: s.squad.map((p, i) => (i === 0 ? { ...p, seasonStats: season(10, 6) } : p)),
    league: { ...s.league, clubs: s.league.clubs.map((c) => (c === rival ? { ...c, squad: c.squad!.map((p, i) => (i === 0 ? { ...p, seasonStats: season(10, 9) } : p)) } : c)) } });
});
afterEach(() => {
  closeModal();
  bus.clear();
  vi.unstubAllGlobals();
});

const rivalClub = () => getState().league.clubs.find((c) => c.squad?.[0]?.seasonStats)!;

describe('the season on screen', () => {
  it('shows averages and percentages on the page of a rival as well as our own man', () => {
    for (const [player, context, points] of [[getState().squad[0]!, { kind: 'squad' }, '6.0'], [rivalClub().squad![0]!, { kind: 'rival', club: rivalClub() }, '9.0']] as const) {
      const page = openPlayerPage(player, context) as unknown as StubNode;
      page.querySelector('[data-player-tab="record"]')!.click();
      for (const text of [points, '4.5', '45%', '35%', '75%']) expect(page.words()).toContain(text);
      closeModal();
    }
  });

  it('lists the leaders of five categories, the rivals\' man above ours', () => {
    const screen = openLeadersScreen() as unknown as StubNode;
    expect(screen.querySelectorAll('[data-leaders]')).toHaveLength(5);
    const rows = screen.querySelector('[data-leaders="points"]')!.querySelectorAll('[data-leader]');
    expect(rows.map((r) => r.getAttribute('data-leader'))).toEqual([rivalClub().squad![0]!.id, getState().squad[0]!.id]);
  });

  it('reads out one award at a time, then hands over once', () => {
    const s = getState();
    const awards = seasonAwards(s, s.league.clubs.map((c) => c.id))!;
    const done = vi.fn();
    const night = openAwardsNight({ season: 1, awards } as Parameters<typeof openAwardsNight>[0], done) as unknown as StubNode;
    const seen: string[] = [];
    for (let i = 0; i < 10 && done.mock.calls.length === 0; i++) {
      seen.push(night.querySelector('[data-award]')!.getAttribute('data-award')!);
      night.querySelector('[data-awards-next]')!.click();
    }
    expect(seen).toEqual([...Object.keys(awards.winners), 'five']);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it.each(['Skip', 'Back'])('%s goes on to the review', (way) => {
    const s = getState();
    const done = vi.fn();
    const night = openAwardsNight({ season: 1, awards: seasonAwards(s, s.league.clubs.map((c) => c.id))! } as Parameters<typeof openAwardsNight>[0], done) as unknown as StubNode;
    if (way === 'Skip') night.querySelector('[data-awards-skip]')!.click();
    else expect(closeTopMost()).toBe(true);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
