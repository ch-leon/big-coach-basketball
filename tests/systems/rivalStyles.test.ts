// tests/systems/rivalStyles.test.ts — a rival plays its club's own style (#90), and one with
// none plays what the five it fields suit (match/club/sheets.ts rivalTactics): the sheet it
// plays from and the screens say the same, and plans vary across a league.
import { describe, it, expect } from 'vitest';
import { DEFENCES, isPlayBook, OFFENCES } from '../../src/match/club/plans';
import { hoopsSides, rivalPlan, rivalTactics } from '../../src/match/club/sheets';
import { createNewGame, type PlayerStats, type Position } from '../../src/core/state';
import { rivalClubStyle } from '../../src/data/rivalClubs';
import { BEHIND_BY } from '../../src/match/hoops/words/styles';
import { initLeague } from '../../src/systems/fixtures';
import { LINEUP_SLOTS } from '../../src/systems/lineup';
import { rivalSheet, rivalStyle } from '../../src/systems/rivalRound';
import { rivalMatchSheet } from '../../src/systems/matchday';
import type { RosterEntry } from '../../src/sim/events';

const FLAT: PlayerStats = { speed: 60, strength: 60, stamina: 60, handling: 60, shooting: 60, hoopsIQ: 60 };

/** A flat five at 60, with a few changes by position. */
const five = (change: (position: Position) => Partial<PlayerStats> = () => ({})): RosterEntry[] =>
  LINEUP_SLOTS.map((position, i) => ({ name: `Player ${i}`, position, stats: { ...FLAT, ...change(position) } }));
const big = (p: Position): boolean => p === 'PF' || p === 'C';
const club = { id: 'rival-x' };

describe('rival plans', () => {
  it('attacks with what the five is best at', () => {
    expect(rivalTactics(club, five(p => big(p) ? { strength: 95 } : {})).offence).toBe('inside');
    expect(rivalTactics(club, five(p => big(p) ? {} : { shooting: 95 })).offence).toBe('perimeter');
    expect(rivalTactics(club, five(() => ({ speed: 90 }))).offence).toBe('gun');
    expect(rivalTactics(club, five(() => ({ hoopsIQ: 90 }))).offence).toBe('motion');
  });

  it('defends with a zone behind strong bigs and a press with quick legs', () => {
    expect(rivalTactics(club, five(p => big(p) ? { strength: 95 } : {})).defence).toBe('zone');
    expect(rivalTactics(club, five(() => ({ speed: 95 }))).defence).toBe('press');
  });

  it('without a five the plan is the club\'s own habit, the same every time', () => {
    expect(rivalTactics(club, [])).toEqual(rivalTactics(club));
    expect(OFFENCES).toContain(rivalTactics(club).offence);
    expect(DEFENCES).toContain(rivalTactics(club).defence);
  });

  it('the sheet a rival plays from carries its plan, and the screens read the same', () => {
    const league = initLeague(createNewGame('X', 11));
    for (const c of league.clubs.filter((c) => c.id !== 'player')) {
      const sheet = rivalSheet(c);
      expect(sheet).toMatchObject(rivalPlan(c));
      expect(sheet.behind).toEqual({ ...rivalClubStyle(c.id)!.behind, by: BEHIND_BY });
      expect(rivalStyle(c)).toEqual(sheet.tactics);
      expect(isPlayBook(sheet.plays) && sheet.plays.length).toBeGreaterThanOrEqual(2);
      expect(hoopsSides(sheet, sheet).home.plays).toEqual(sheet.plays);
    }
  });

  it('plans vary across a league', () => {
    const offences = new Set<string>(), defences = new Set<string>();
    for (const seed of [1, 2, 3]) {
      for (const c of initLeague(createNewGame('X', seed)).clubs.filter((x) => x.id !== 'player')) {
        offences.add(rivalStyle(c).offence);
        defences.add(rivalStyle(c).defence);
      }
    }
    expect(offences.size).toBeGreaterThanOrEqual(4);
    expect(defences.size).toBe(3);
  });

  it('a rival short of a fit five still plays the plan the screens show', () => {
    const rivals = initLeague(createNewGame('X', 5)).clubs.filter((c) => c.id !== 'player');
    for (const c of rivals) {
      expect(rivalMatchSheet(c).tactics, c.id).toEqual(rivalStyle(c));
      const crocked = { ...c, squad: (c.squad ?? []).map((p) => ({ ...p, injuredWeeks: 3 })) };
      expect(rivalMatchSheet(crocked).tactics, `${c.id} crocked`).toEqual(rivalStyle(crocked));
    }
  });
});
