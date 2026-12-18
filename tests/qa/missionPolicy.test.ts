// #1000: the QA coaches' mission and scouts policy (src/qa/personas/missions.ts).
// The season table and the three-season run are in tests/qa/soak.test.ts (the CI
// part for slow QA tests); these are the quick checks.
import { describe, expect, it } from 'vitest';
import type { PlacedFacility, Player } from '../../src/core/state';
import { overallRating } from '../../src/data/player';
import { PERSONAS } from '../../src/qa/personas';
import { runLeaguePersona } from '../../src/qa/personas/league';
import {
  busReserve, chooseMissionPlayer, emptyMissionStats, missionSeasonMarkdown, missionSeasonRow, missionStyle, thinnestGroup,
} from '../../src/qa/personas/missions';

const player = (id: string, position: Player['position'], rating: number): Player =>
  ({ id, name: id, position, stats: { speed: rating, strength: rating, handling: rating, kicking: rating, footyIQ: rating, stamina: rating } }) as unknown as Player;

describe('QA coaches on missions (#1000)', () => {
  it('gives each persona the style it already decides with', () => {
    expect(Object.fromEntries(PERSONAS.map(p => [p.id, missionStyle(p)]))).toEqual({
      careless: 'random', 'casual-weekly': 'first', 'min-maxer': 'cheapest', newcomer: 'first',
    });
  });

  it('picks who goes by style, and asks for the thinnest group', () => {
    const eligible = [player('a', 'prop', 60), player('b', 'halfback', 50), player('c', 'winger', 55)];
    expect(overallRating(eligible[1]!)).toBeLessThan(overallRating(eligible[2]!));
    const never = { int: () => { throw new Error('no dice'); } };
    expect(chooseMissionPlayer('first', eligible, never)!.id).toBe('a');
    expect(chooseMissionPlayer('cheapest', eligible, never)!.id).toBe('b');
    expect(chooseMissionPlayer('random', eligible, { int: (_min, max) => max })!.id).toBe('c');
    expect(chooseMissionPlayer('cheapest', [], never)).toBeNull();
    // Two outside backs, one half, no hooker, three forwards: the hooker.
    expect(thinnestGroup([player('1', 'winger', 50), player('2', 'centre', 50), player('3', 'halfback', 50),
      player('4', 'prop', 50), player('5', 'lock', 50), player('6', 'second-row', 50)])).toBe('hooker');
    // A tie goes to the screen's order: outside backs first.
    expect(thinnestGroup([])).toBe('outside-backs');
  });

  it('keeps the bus fare back only while a Bush Bus could still leave', () => {
    const office = [{ id: 'f', defId: 'scoutOffice', level: 1, x: 0, y: 0 }] as PlacedFacility[];
    expect(busReserve({ week: 10, facilities: office })).toBe(16);
    expect(busReserve({ week: 22, facilities: office })).toBe(16);
    expect(busReserve({ week: 23, facilities: office })).toBe(0);
    expect(busReserve({ week: 10, facilities: [] })).toBe(0);
  });

  it('averages seasons into the table', () => {
    const a = emptyMissionStats();
    a.offered.roundabout.random = 3; a.taken.roundabout = 3; a.roundaboutCash = 9000; a.smartsMade = 75;
    const b = emptyMissionStats();
    b.offered.roundabout.random = 2; b.taken.roundabout = 1; b.lapsed.roundabout = 1; b.roundaboutCash = 3000; b.smartsMade = 75;
    b.offered.bushBus.longInjury = 1; b.taken.bushBus = 1; b.smartsOnBus = 16;
    const row = missionSeasonRow('Office', [a, b]);
    expect(row).toMatchObject({ seasons: 2, smartsMade: 75, roundabout: { offered: 2.5, taken: 2, lapsed: 0.5, cash: 6000 },
      bushBus: { offered: 0.5, afterInjury: 0.5, taken: 0.5, smarts: 8 } });
    expect(missionSeasonMarkdown([row])).toContain('| Office | 2 | 75.0 | 2.5 / 2.0 | $6,000 | 0.5 (0.5) / 0.5 | 8.0 |');
  });

  it('takes offers through the screens\' preview and confirm, and only when asked to', async () => {
    const spec = { seed: 7919, seasons: 1, weeks: 12, mode: 'persona' as const, persona: 'casual-weekly',
      difficulty: 'normal' as const, pack: 'au' as const, careerMode: 'league' as const };
    const withMissions = await runLeaguePersona({ ...spec, missions: true, buildings: [{ defId: 'scoutOffice', level: 1 }] });
    expect(withMissions.problems).toEqual([]);
    const m = withMissions.seasons[0]!.missions!;
    expect(m.failures).toEqual([]);
    expect(m.taken.roundabout + m.taken.bushBus).toBeGreaterThan(0);
    expect(withMissions.missions).toBe(true);
    // Without the option the coach never sends anyone: the career reports nothing.
    const without = await runLeaguePersona(spec);
    expect(without.problems).toEqual([]);
    expect(without.seasons[0]!.missions).toBeUndefined();
    expect(without.missions).toBeUndefined();
    // Card Week on is not the club loop: the policy does nothing.
    const cards = await runLeaguePersona({ ...spec, cardWeek: true, missions: true });
    expect(cards.problems).toEqual([]);
    expect(cards.seasons[0]!.missions!.taken).toEqual({ roundabout: 0, bushBus: 0, longLunch: 0, showAndTell: 0, kevSession: 0 });
    expect(cards.seasons[0]!.missions!.scoutsSent).toBe(0);
  }, 120_000);

  it('does not count a man still away when a run is cut short mid-season', async () => {
    // Seed 15838 sends the Bush Bus in Week 7, so a 7-week run stops with him away.
    const r = await runLeaguePersona({ seed: 15838, seasons: 1, weeks: 7, mode: 'persona', persona: 'casual-weekly',
      difficulty: 'normal', pack: 'au', careerMode: 'league', missions: true, buildings: [{ defId: 'scoutOffice', level: 1 }] });
    expect(r.seasons[0]!.status).toBe('partial');
    expect(r.seasons[0]!.missions!.outAtEnd).toBe(true);
    expect(r.problems).toEqual([]);
  }, 60_000);
});
