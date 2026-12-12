import { describe, expect, it } from 'vitest';
import { PROGRESSION } from '../../src/config';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import { FACILITY_CATALOG, weeklyProduction } from '../../src/data/facility';
import { overallRating, shownStats } from '../../src/data/player';
import { MISSION_FIRST_WEEK, MISSION_LAST_AWAY_WEEK, MISSIONS } from '../../src/data/missions';
import { missionGrowth, progressionReportMarkdown, runProgressionReport, type ProgressionReport } from '../../src/qa/progressionReport';
import { ageMod, levelPointSpendMode, setSpendMode } from '../../src/systems/training';

// The report is deterministic for a seed, so the tests that only read seed 541's
// share one run: each run takes several seconds on CI.
let seed541: ProgressionReport | undefined;
const report541 = (): ProgressionReport => (seed541 ??= runProgressionReport(541));

describe('three-season progression report (#541)', () => {
  it('replays a full seeded matrix, even with the ambient manual spending flag', () => {
    const auto = report541();
    const prior = levelPointSpendMode();
    try {
      setSpendMode('manual');
      const manual = runProgressionReport(541);
      expect(manual).toEqual(auto);
      expect(progressionReportMarkdown(manual)).toBe(progressionReportMarkdown(auto));
    } finally {
      setSpendMode(prior);
    }
    const different = runProgressionReport(542);
    expect(different.workload).not.toEqual(auto.workload);
    expect(new Set(auto.rows.map(r => [r.ageGroup, r.potential, r.setup].join('/'))).size).toBe(27);
    const shown = shownStats(auto.position);
    const startingOveralls = new Set(auto.rows.map(r => r.initialOverall));
    expect(startingOveralls.size).toBe(1);
    for (const age of [19, 25, 31]) {
      const atAge = auto.rows.filter(r => r.initialAge === age);
      expect(atAge).toHaveLength(9);
      const starters = atAge.filter(r => r.setup === 'none');
      expect(starters[0]!.ceilingOverall).toBeLessThan(starters[1]!.ceilingOverall);
      expect(starters[1]!.ceilingOverall).toBeLessThan(starters[2]!.ceilingOverall);
      for (const row of starters) {
        const matched = atAge.filter(other => other.potential === row.potential);
        expect(matched.map(m => m.statCeilings)).toEqual([row.statCeilings, row.statCeilings, row.statCeilings]);
        expect(matched[0]!.years[2]!.level).toBeLessThan(matched[1]!.years[2]!.level);
        expect(matched[1]!.years[2]!.level).toBeLessThan(matched[2]!.years[2]!.level);
      }
    }
    for (const row of auto.rows) {
      expect(row.years.map(y => y.age)).toEqual([row.initialAge, row.initialAge + 1, row.initialAge + 2]);
      expect(row.overallChange).toBeCloseTo(row.years[2]!.overall - row.initialOverall);
      for (const year of row.years) {
        expect(year.overall).toBe(overallRating({ position: auto.position, stats: year.stats }));
        for (const stat of shown) expect(year.stats[stat]).toBeLessThanOrEqual(row.statCeilings[stat]!);
      }
    }
    expect(auto.rows.find(r => r.ageGroup === 'veteran')!.overallChange).toBeLessThan(0);
    expect(progressionReportMarkdown(auto)).toContain('Weeks to first level');
    expect(progressionReportMarkdown(auto)).toContain('Season 1 | Season 2 | Season 3 | Overall change');
  }, 60_000);

  it('matches the calendar and the starter XP and moment receipts without capping levels at the ceiling', () => {
    const report = report541();
    const starts = report.workload.flatMap(s => s.matches);
    const { calendarSlots, trialSlots, divisions, startingDivisionId } = AU_CAREER_PROFILE;
    const division = divisions.find(d => d.id === startingDivisionId)!;
    expect(report.weeksPerSeason).toBe(calendarSlots.length);
    expect(starts).toHaveLength((trialSlots.length + division.regularSlots.length) * 3);
    expect(starts.some(m => m.tries > 0)).toBe(true);
    expect(starts.some(m => m.lineBreaks > 0)).toBe(true);
    expect(starts.some(m => m.playerOfMatch)).toBe(true);
    expect(report.facilities[2]!.training.map(f => f.defId).sort()).toEqual(
      Object.values(FACILITY_CATALOG).filter(f => f.training).map(f => f.id).sort(),
    );
    expect(report.facilities[2]!.xpMultiplier).toBe(1 + PROGRESSION.FACILITY_XP_CAP);
    for (const year of report.workload) {
      expect(year.matches.filter(m => m.kind === 'trial').map(m => m.slot)).toEqual(trialSlots);
      expect(year.matches.filter(m => m.kind === 'regular').map(m => m.slot)).toEqual(division.regularSlots);
    }
    for (const row of report.rows) {
      const factor = report.facilities.find(f => f.setup === row.setup)!.xpMultiplier;
      let earned = 0;
      let week = 0;
      let first: number | null = null;
      for (const [i, workload] of report.workload.entries()) {
        const year = row.years[i]!;
        const previousLevel = 1 + Math.floor(earned / PROGRESSION.XP_PER_LEVEL + 1e-9);
        for (const slot of calendarSlots) {
          const match = workload.matches.find(m => m.slot === slot.id);
          const matchXP = match ? PROGRESSION.STARTER_XP + PROGRESSION.TRY_XP * match.tries +
            PROGRESSION.LINE_BREAK_XP * match.lineBreaks + PROGRESSION.POTM_XP * Number(match.playerOfMatch) : 0;
          earned += (PROGRESSION.WEEKLY_XP + matchXP) * factor * ageMod(year.age);
          week++;
          if (first === null && earned >= PROGRESSION.XP_PER_LEVEL - 1e-9) first = week;
        }
        const total = (year.level - 1) * PROGRESSION.XP_PER_LEVEL + year.xpTowardNextLevel;
        expect(total).toBeCloseTo(earned, 8);
        expect(year.gained).toBe(year.level - previousLevel);
      }
      expect(row.weeksToFirstLevel).toBe(first);
    }
  }, 60_000);

  it('shows the matchday 13 growing with each of the four drill setups (#964)', () => {
    const report = report541();
    const producing = Object.values(FACILITY_CATALOG).filter(f => f.production).map(f => f.id).sort();
    expect(report.schema).toBe(3);
    expect(report.drills.map(d => d.setup)).toEqual(['none', 'paddock', 'level 1', 'level 3']);
    expect(report.drills[0]!.buildings).toEqual([]);
    expect(report.drills[1]!.buildings).toEqual([{ defId: 'trainingPaddock', level: 1 }]);
    expect(report.drills[2]!.buildings.map(b => b.defId).sort()).toEqual(producing);
    expect(report.drills[3]!.buildings.every(b => b.level === 3)).toBe(true);
    expect(report.drills.map(d => [d.weekly.electrolytes, d.weekly.smarts, d.weekly.snags])).toEqual([[0, 0, 0], [4, 0, 0], [13, 16, 4 + 5 + 3], [19, 24, 6 + 7 + 5]]);
    for (const d of report.drills) {
      expect(d.weekly).toEqual(weeklyProduction(d.buildings));
      for (const y of d.seasons) {
        expect(y.made.electrolytes).toBe(d.weekly.electrolytes * report.weeksPerSeason);
        expect(y.drillPoints).toBeLessThanOrEqual(y.fullRatePoints + 1e-9);
        expect(y.fullRatePoints).toBe(y.sessions * 1.5);
      }
    }
    const [none, paddock, level1, level3] = report.drills.map(d => d.seasons[0]!);
    // No drills: XP alone, about 115 points a season for a matchday 13 (#964).
    expect(none!.sessions).toBe(0);
    expect(none!.drillPoints).toBe(0);
    expect(none!.xpPoints).toBeGreaterThan(90);
    expect(none!.xpPoints).toBeLessThan(130);
    // Drills don't change XP while there is room, and spend every full eight of a season's pay.
    for (const y of [paddock!, level1!, level3!]) {
      expect(y.xpPoints).toBe(none!.xpPoints);
      expect(y.sessions).toBe(Math.floor((y.made.electrolytes + y.made.smarts) / 8));
    }
    // The issue's arithmetic: about 18, 135 and 201 points a season.
    expect(paddock!.drillPoints).toBeCloseTo(18, 6);
    expect(level1!.drillPoints).toBeCloseTo(135, 6);
    expect(level3!.drillPoints).toBeGreaterThan(0.9 * 201);
    expect(level3!.drillPoints).toBeLessThanOrEqual(201);
    const markdown = progressionReportMarkdown(report);
    expect(markdown).toContain('## Drill setups (#964)');
    expect(markdown).toContain('| level 3 | 19 / 24 | 1 | 134 |');
  }, 60_000);
  it('measures the stat drills a worn-in Moon Boot restores during the same injury', () => {
    const report = report541();
    expect(report.moonBoot).toEqual({
      drill: 'Milk Crate Max-Out',
      injuredWeeks: 3,
      withoutBoot: { sessions: 0, points: 0 },
      withBoot: { sessions: 3, points: 1.5 },
    });
    expect(progressionReportMarkdown(report)).toContain('| Worn-in Moon Boot | 3 | +1.50 |');
  });

  it('measures the growth missions cost: the same setups and tape with and without them (#1000)', () => {
    const report = report541();
    expect(report.missions.map(m => `${m.setup}/${m.arm}`)).toEqual(
      ['none', 'paddock', 'level 1', 'level 3'].flatMap(s => [`${s}/without`, `${s}/with`]));
    for (const m of report.missions) {
      for (const y of m.seasons) {
        if (m.arm === 'without') {
          expect(y.trips).toEqual([]);
          expect(y.awayWeeks).toBe(0);
          continue;
        }
        // Offers follow the game's windows: from Week 5, back before the finals; the
        // Bush Bus needs the Scout Office (level 1 and level 3 only) and its fare.
        for (const t of y.trips) {
          expect(t.week).toBeGreaterThanOrEqual(MISSION_FIRST_WEEK);
          expect(t.week + MISSIONS[t.missionId].weeks - 1).toBeLessThanOrEqual(MISSION_LAST_AWAY_WEEK);
        }
        const bus = y.trips.filter(t => t.missionId === 'bushBus').length;
        if (m.setup === 'none' || m.setup === 'paddock') expect(bus).toBe(0);
        expect(y.smartsOnBus).toBe(16 * bus);
        expect(y.awayWeeks).toBe(y.trips.reduce((n, t) => n + MISSIONS[t.missionId].weeks, 0));
        expect(y.trips.length).toBeGreaterThan(0);
      }
    }
    // The same trips in every setup with a Scout Office, since the dice are the career's
    // (who goes can differ, as the drills grow the squad differently).
    const trips = (setup: string) => report.missions.find(m => m.setup === setup && m.arm === 'with')!.seasons
      .map(y => y.trips.map(t => `${t.missionId}@${t.week}`));
    expect(trips('level 1')).toEqual(trips('level 3'));
    // The issue's claim: over three seasons a squad grows no more with missions than without.
    for (const g of missionGrowth(report)) expect(g.with, g.setup).toBeLessThanOrEqual(g.without);
    const markdown = progressionReportMarkdown(report);
    expect(markdown).toContain('## Missions (#1000)');
    expect(markdown).toContain('| Drill setup | Without missions | With missions | Change |');
  }, 60_000);
});
