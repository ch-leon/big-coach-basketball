// The spec's season table (#989, docs/specs/club-loop-stage-2.md, Season table): three
// clubs play 25 slots, booking the cheapest outreach day that can run (the QA coaches'
// choice) and collecting each slot's Snags. Supporters from results, cups and News are
// left out, as in the table.
import { describe, expect, it } from 'vitest';
import { createNewGame, type GameState, type PlacedFacility } from '../../src/core/state';
import { payClubLoopSlot } from '../../src/systems/clubLoop';
import { applyOutreach, cheapestOutreach, previewOutreach } from '../../src/systems/outreach';
import { supporterCount } from '../../src/systems/supporters';
import type { SupporterMilestoneId } from '../../src/data/supporters';
import type { OutreachDayId } from '../../src/data/outreach';

const SLOTS = 25;
const placed = (defId: PlacedFacility['defId'], level: 1 | 2 | 3, x = 0): PlacedFacility => ({ id: `${defId}-${x}`, defId, level, x, y: 0 });
const repFor = (count: number): number => (count - 300) / 30;

/** A League career on calendar count 0 with no Snags banked. */
function club(supporters: number, facilities: PlacedFacility[], reached: SupporterMilestoneId[]): GameState {
  const s = createNewGame('Table FC', 9);
  return { ...s, facilities, reputation: repFor(supporters),
    competitions: { leagueCareer: { phase: 'active' }, calendar: { elapsedIntervals: 0 } } as unknown as NonNullable<GameState['competitions']>,
    clubLoop: { ...s.clubLoop, snags: 0, lastPaidSlot: { season: 1, elapsedIntervals: 0 },
      supporters: { ...s.clubLoop.supporters, reached }, outreach: { ...s.clubLoop.outreach, lastRun: {} } } };
}

/** Play `SLOTS` slots: book the cheapest day that can run, then settle the slot. */
function playSeason(start: GameState) {
  let s = start;
  const days: OutreachDayId[] = [];
  const snagsAWeek: number[] = [];
  let regularsAt: number | null = null;
  for (let n = 1; n <= SLOTS; n++) {
    s = { ...s, competitions: { ...s.competitions!, calendar: { ...s.competitions!.calendar!, elapsedIntervals: n } } } as GameState;
    const day = cheapestOutreach(s);
    if (day) {
      const preview = previewOutreach(s, day.id);
      if (!preview.ok) throw Error(preview.message);
      s = applyOutreach(s, preview.preview);
      days.push(day.id);
    }
    const before = s.clubLoop.snags;
    s = payClubLoopSlot(s, { season: 1, elapsedIntervals: n });
    snagsAWeek.push(s.clubLoop.snags - before);
    if (regularsAt === null && s.clubLoop.supporters.reached.includes('regulars') && !start.clubLoop.supporters.reached.includes('regulars')) regularsAt = n;
  }
  return { days, gained: supporterCount(s.reputation) - supporterCount(start.reputation), snagsLeft: s.clubLoop.snags,
    reached: s.clubLoop.supporters.reached, snagsAWeek, regularsAt };
}

// The figures here are the spec's table. Change one only with the spec.
describe('the season table, 25 slots on outreach alone', () => {
  it('no Snags buildings, 1,200 supporters: 3 a week, 2 days, +60, 3 left', () => {
    const r = playSeason(club(1200, [], []));
    expect(new Set(r.snagsAWeek)).toEqual(new Set([3]));
    expect(r.days).toEqual(['chaosHour', 'chaosHour']);
    expect(r.gained).toBe(60);
    expect(r.snagsLeft).toBe(3);
    expect(r.reached).toEqual([]);
  });

  it('Canteen and Sponsor Board at level 1, 1,200 supporters: 10 a week, 8 days, +240, 30 left with the Regulars gift', () => {
    const r = playSeason(club(1200, [placed('canteen', 1), placed('sponsorBoard', 1, 4)], []));
    expect(new Set(r.snagsAWeek)).toEqual(new Set([10]));
    expect(r.days).toEqual(Array.from({ length: 4 }, () => ['sausageSizzle', 'autographs']).flat());
    expect(r.gained).toBe(240);
    expect(r.snagsLeft).toBe(25 * 10 - 8 * 30 + 20);
    expect(r.snagsLeft).toBe(30);
    expect(r.reached).toEqual(['regulars']);
    expect(r.regularsAt).toBe(16);
  });

  it('all three at level 3, 2,400 supporters, Karaoke open: 24 a week, 8 days, +240, 400 left', () => {
    const r = playSeason(club(2400, [placed('canteen', 3), placed('grandstand', 3, 4), placed('sponsorBoard', 3, 8)],
      ['regulars', 'standingRoom', 'gotASong', 'awayBus']));
    expect(new Set(r.snagsAWeek)).toEqual(new Set([24]));
    expect(r.days).toEqual(Array.from({ length: 4 }, () => ['karaoke', 'sausageSizzle']).flat());
    expect(r.gained).toBe(240);
    expect(r.snagsLeft).toBe(25 * 24 - 4 * 20 - 4 * 30);
    expect(r.snagsLeft).toBe(400);
  });

  it('a club that opens the season with Snags in the bank runs the ninth day in slot 1', () => {
    const start = club(2400, [placed('canteen', 3), placed('grandstand', 3, 4), placed('sponsorBoard', 3, 8)],
      ['regulars', 'standingRoom', 'gotASong', 'awayBus']);
    const r = playSeason({ ...start, clubLoop: { ...start.clubLoop, snags: 20 } });
    expect(r.days).toHaveLength(9);
    expect(r.gained).toBe(270);
  });
});
