import { describe, expect, it } from 'vitest';
import { midseasonAdvanceNote, rivalEntrySigningsNote } from '../../scripts/e2e-rival-entry.mjs';
import type { ClubSpell } from '../../src/data/playerCareer';

const signing = (clubId: string, season = 2, week = 1): ClubSpell =>
  ({ clubId, start: { season, week }, arrival: 'signing' });
const player = (...spells: ClubSpell[]) => ({ clubHistory: { spells, academyDiscountUsed: false } });

describe('season browser recruitment report', () => {
  it('reports the weeks actually advanced when three advance calls stop short of 12 weeks', () => {
    const progress = (week: number, elapsedIntervals: number) => ({
      season: 1, week, competitions: { calendar: { elapsedIntervals } },
    });
    expect(midseasonAdvanceNote(progress(2, 1), progress(12, 11))).toBe('S1 W2 → S1 W12 (10 weeks advanced)');
  });

  it('counts current Week 1 signings on the two owning rival squads', () => {
    const previousClub = { ...signing('bears', 1), end: { season: 2, week: 1 }, departure: 'expiry' as const };
    const clubs = [
      { id: 'bears', squad: [player(signing('bears'))] },
      { id: 'magpies', squad: [player(previousClub, signing('magpies'))] },
    ];
    expect(rivalEntrySigningsNote({ season: 2, clubId: 'player', league: { clubs } }))
      .toBe('2 rival signings recorded at S2 W1');
  });

  it('reports a valid zero when the squads have no qualifying signings', () => {
    const bears = signing('bears');
    const renewed = { ...player(signing('bears', 1)), deal: { startSeason: 2 } };
    const clubs = [
      { id: 'player', squad: [player(signing('player'))] },
      { id: 'bears', squad: [
        renewed,
        player(signing('bears', 2, 2)),
        player(signing('magpies')),
        player({ ...bears, end: { season: 2, week: 1 }, departure: 'release' }),
        player({ ...bears, arrival: 'opening' }),
        player({ ...bears, arrival: 'emergency' }),
        { ...player(bears), junior: true },
        player({ ...bears, end: { season: 2, week: 1 } }, { ...bears, arrival: 'observed' }),
        {},
      ] },
    ];
    expect(rivalEntrySigningsNote({ season: 2, clubId: 'player', league: { clubs } }))
      .toBe('0 rival signings recorded at S2 W1');
  });
});
