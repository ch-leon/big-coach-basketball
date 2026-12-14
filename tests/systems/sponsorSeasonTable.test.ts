// The sponsors' season table (#1025, docs/specs/club-loop-stage-3b-sponsors.md, Season
// table): three scripted clubs on the real rules (src/qa/sponsorSeasonTable.ts, printed
// by `npm run qa:sponsors`). The spec holds each table word for word, so a rule or a
// number that moves a figure fails here until the spec is updated with it.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createNewGame, getState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import {
  cashTableMarkdown, milestoneTableMarkdown, runSponsorSeasonTable, seasonsTableMarkdown, snagsTableMarkdown, sponsorSeasonMarkdown,
  TABLE_ROUND_WEEKS, TABLE_TRIAL_WEEKS, tableMatch, type SponsorSeasonReport, type TableClubId,
} from '../../src/qa/sponsorSeasonTable';
import { sponsorPayments } from '../../src/systems/sponsors';
import { SPONSOR_IDS } from '../../src/data/sponsors';
import { FINANCE_TIERS } from '../../src/data/financeRules';
import { leagueSeasonView } from '../../src/systems/leagueSeasonView';
import { leagueCareer } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

const spec = readFileSync(new URL('../../docs/specs/club-loop-stage-3b-sponsors.md', import.meta.url), 'utf8');
let report: SponsorSeasonReport;
const run = (id: TableClubId) => report.clubs.find(c => c.club.id === id)!;
beforeAll(() => { report = runSponsorSeasonTable(createNewGame('Table FC', 9)); });

describe('the sponsors\' season table', () => {
  it('`npm run qa:sponsors` prints the same report', () => {
    const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    expect(scripts['qa:sponsors']).toBe('vite-node scripts/qa-sponsors.ts --');
    const result = spawnSync(process.execPath, [realpathSync('node_modules/.bin/vite-node'), 'scripts/qa-sponsors.ts', '--'],
      { encoding: 'utf8', timeout: 60_000 });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(`${sponsorSeasonMarkdown(report)}\n`);
  }, 70_000);

  it('the spec holds every table as the command prints it', () => {
    expect(spec).toContain(snagsTableMarkdown(report));
    expect(spec).toContain(milestoneTableMarkdown(report));
    for (const club of report.clubs) {
      expect(spec, club.club.name).toContain(cashTableMarkdown(club.seasons[0]!));
      expect(spec, club.club.name).toContain(seasonsTableMarkdown(club));
      expect(club.fullSeason, club.club.name).not.toBeNull();
      expect(spec, club.club.name).toContain(cashTableMarkdown(club.fullSeason!));
    }
  });

  it('plays the weeks a League career plays: two trials, 14 rounds, seven at home and seven won', async () => {
    await leagueCareer(42);
    const s = getState();
    const own = leagueSeasonView(s)!.fixtures.filter(f => [f.fixture.homeId, f.fixture.awayId].includes(s.clubId));
    expect(own.filter(f => f.stageKind === 'league').map(f => f.slot)).toEqual([...TABLE_ROUND_WEEKS]);
    expect(own.filter(f => f.stageKind === 'exhibition').map(f => f.slot)).toEqual([...TABLE_TRIAL_WEEKS]);
    const matches = Array.from({ length: 25 }, (_, i) => tableMatch(i + 1));
    const played = matches.filter(m => m?.kind === 'played');
    expect(played).toHaveLength(14);
    expect(played.filter(m => m!.venue === 'home')).toHaveLength(7);
    expect(played.filter(m => m!.result === 'win')).toHaveLength(7);
    expect(matches.filter(m => m?.kind === 'trial')).toHaveLength(2);
  });

  it('match income and the board\'s own cash are the spec\'s arithmetic', () => {
    // 14 × base + 7 home × 50% + 7 wins × 10% + 2 trials × 25%, and 3% a played match at level 1.
    for (const id of ['boardOnly', 'canteenAndBoard'] as const) {
      const cash = run(id).seasons[0]!.cash;
      expect([cash.local.matchIncome, cash.championship.matchIncome, cash.premier.matchIncome]).toEqual([149_600, 224_400, 336_600]);
      expect([cash.local.board, cash.championship.board, cash.premier.board]).toEqual([3_360, 5_040, 7_560]);
    }
    // A level-3 Grandstand lifts the home games; a level-3 board pays 18%.
    const built = run('built').seasons[0]!.cash;
    expect([built.local.matchIncome, built.championship.matchIncome, built.premier.matchIncome]).toEqual([200_000, 300_000, 450_000]);
    expect([built.local.board, built.championship.board, built.premier.board]).toEqual([20_160, 30_240, 45_360]);
  });

  it('a full lapsed board pays nothing and renewing all eight pays the spec\'s arithmetic: $22,960 in Local', () => {
    const full = run('built').fullSeason!;
    expect(full.signedAtEnd).toBe(8);
    for (const cash of Object.values(full.cash)) expect(cash.allSponsors).toBe(0);
    const totals = (['local', 'championship', 'premier'] as const).map(tier => {
      const amounts: Record<string, number> = {};
      for (let week = 1; week <= 25; week++) {
        const match = tableMatch(week);
        if (match?.kind !== 'played') continue;
        for (const p of sponsorPayments(SPONSOR_IDS, FINANCE_TIERS[tier].matchBase, match.venue, match.result))
          amounts[p.id] = (amounts[p.id] ?? 0) + p.amount;
      }
      return { shedsFm: 0, ...amounts };
    });
    expect(totals[0]).toEqual({ dazzasUtes: 2_240, wanderingDimSim: 2_240, dummyHalfPizza: 2_800, shedsFm: 0,
      crackinBacks: 2_240, studsAndDuds: 3_360, boltsAndAll: 3_360, bigRegs: 6_720 });
    expect(totals.map(t => Object.values(t).reduce((sum, n) => sum + n, 0))).toEqual([22_960, 34_440, 51_660]);
  });

  it('every season\'s Snags add up, and a sponsor pays only from the kick-off after it signs', () => {
    for (const club of report.clubs) for (const s of club.seasons) {
      expect(s.snags.start + s.snags.weekly + s.snags.gifts - s.snags.sitDowns - s.snags.outreach, `${club.club.name} season ${s.season}`).toBe(s.snags.end);
      expect(s.sitDowns).toBeLessThanOrEqual(25);
      for (const { id, week } of s.signed) {
        const after = Array.from({ length: 25 }, (_, i) => i + 1).filter(w => w >= week && tableMatch(w)?.kind === 'played').length;
        expect(s.paidMatches[id], `${id} season ${s.season}`).toBeLessThanOrEqual(after);
      }
      expect(s.signedAtEnd).toBeLessThanOrEqual(club.signSpaces);
    }
  });
});
