// #1025: the sponsors' season table (docs/specs/club-loop-stage-3b-sponsors.md, Season
// table). A scripted club on the real rules, with no career, no store and no dice: each
// week the coach has a sit-down with the cheapest sponsor one can run with, then books
// the cheapest outreach day that can run (what the QA coaches do, src/qa/personas/policy.ts),
// the week's match pays, and the slot settles. `npm run qa:sponsors` prints the tables;
// tests/systems/sponsorSeasonTable.test.ts checks them against the spec.
//
// What is scripted: the League calendar (trials in Weeks 1 and 4, the 14 rounds in the
// weeks a career plays them, no Open Cup and no finals), odd rounds at home, the home
// side winning (seven wins). Supporters
// move by outreach alone: results, cups, titles, News and the off-season are left out,
// as in Stage 2's table. Bring Your Nan Day never runs here (a scripted club has no
// fixture list for its home-game check); it is never the cheapest day anyway.
import { ECON } from '../config';
import { openClubLoop, type GameState, type PlacedFacility } from '../core/state';
import { FINANCE_TIERS, matchCashQuote, type FinanceLevel, type FinanceTier } from '../data/financeRules';
import { OUTREACH_DAYS } from '../data/outreach';
import { SPONSOR_IDS, SPONSORS, sponsorQuestFull, type SponsorId } from '../data/sponsors';
import type { SupporterMilestoneId } from '../data/supporters';
import { payClubLoopSlot, weeklyClubIncome } from '../systems/clubLoop';
import { applyOutreach, cheapestOutreach, previewOutreach } from '../systems/outreach';
import {
  applySitDown, cheapestSitDown, payingSponsors, previewSitDown, signSpaces, sponsorOptions, sponsorPayments,
} from '../systems/sponsors';
import { supporterCount } from '../systems/supporters';
import { fmtMoney } from '../utils/money';

export const TABLE_WEEKS = 25;
/** The weeks a League career plays its 14 rounds in (Weeks 7, 10, 13, 16 and 19 are the cup's; 24 and 25 the finals'). */
export const TABLE_ROUND_WEEKS = [5, 6, 8, 9, 11, 12, 14, 15, 17, 18, 20, 21, 22, 23] as const;
export const TABLE_TRIAL_WEEKS = [1, 4] as const;
/** A club that has not filled its board by now is reported as it stands. */
const MAX_SEASONS = 12;

export const TABLE_TIERS = ['local', 'championship', 'premier'] as const satisfies readonly FinanceTier[];
const TIER_NAMES: Record<FinanceTier, string> = { local: 'Local', championship: 'Championship', premier: 'Premier' };

export type TableClubId = 'boardOnly' | 'canteenAndBoard' | 'built';
export interface TableClub {
  id: TableClubId;
  name: string;
  supporters: number;
  facilities: { defId: PlacedFacility['defId']; level: 1 | 2 | 3 }[];
  /** Milestones already marked before Week 1, so their gifts are not in the table. */
  reached: SupporterMilestoneId[];
}

/** The three clubs of the table. The first two are Stage 2's new clubs; the third is its built-up club with a Physio Centre. */
export const TABLE_CLUBS: readonly TableClub[] = [
  { id: 'boardOnly', name: 'A level-1 Sponsor Board only', supporters: 1200, reached: [],
    facilities: [{ defId: 'sponsorBoard', level: 1 }] },
  { id: 'canteenAndBoard', name: 'Canteen and Sponsor Board at level 1', supporters: 1200, reached: [],
    facilities: [{ defId: 'canteen', level: 1 }, { defId: 'sponsorBoard', level: 1 }] },
  { id: 'built', name: 'Fully built', supporters: 2400, reached: ['regulars', 'standingRoom', 'gotASong', 'awayBus'],
    facilities: [{ defId: 'canteen', level: 3 }, { defId: 'grandstand', level: 3 }, { defId: 'sponsorBoard', level: 3 }, { defId: 'physioCentre', level: 3 }] },
];

/** What the coach was waiting for in a week with no sit-down. */
export type TableWait = 'snags' | 'supporters' | 'quest' | 'board';
const noWaits = (): Record<TableWait, number> => ({ snags: 0, supporters: 0, quest: 0, board: 0 });

export interface TableCash {
  /** Base, home games, wins and trials. */
  matchIncome: number;
  /** The Sponsor Board's own cash. */
  board: number;
  sponsors: Record<SponsorId, number>;
  allSponsors: number;
}

export interface TableSeason {
  season: number;
  cash: Record<FinanceTier, TableCash>;
  /** Played matches each sponsor paid at this season. */
  paidMatches: Record<SponsorId, number>;
  snags: { start: number; weekly: number; gifts: number; sitDowns: number; outreach: number; end: number };
  /** A week's Snags when the season started. */
  snagsAWeek: number;
  sitDowns: number;
  outreachDays: number;
  supportersEnd: number;
  /** The sponsors signed this season, with the week. */
  signed: { id: SponsorId; week: number }[];
  signedAtEnd: number;
}

export interface TableMilestone {
  sponsors: number;
  season: number;
  week: number;
  /** Weeks with no sit-down since the last milestone (or Week 1), by what the coach was waiting for. */
  waits: Record<TableWait, number>;
  /** Weeks with a sit-down since the last milestone. */
  sitDowns: number;
}

export interface TableClubRun {
  club: TableClub;
  signSpaces: number;
  seasons: TableSeason[];
  /** Reaching three, five and eight sponsors, where the board has the spaces and the run got there. */
  milestones: TableMilestone[];
  /** The first whole season with the board's spaces full, if the run reached one. */
  fullSeason: TableSeason | null;
}

interface TableMatch { kind: 'played' | 'trial'; venue: 'home' | 'away'; result: 'win' | 'loss' }

/** The scripted club's match in a week, or null. */
export function tableMatch(week: number): TableMatch | null {
  if ((TABLE_TRIAL_WEEKS as readonly number[]).includes(week)) return { kind: 'trial', venue: week === 4 ? 'home' : 'away', result: 'loss' };
  const round = (TABLE_ROUND_WEEKS as readonly number[]).indexOf(week) + 1;
  if (!round) return null;
  const home = round % 2 === 1;
  return { kind: 'played', venue: home ? 'home' : 'away', result: home ? 'win' : 'loss' };
}

/** `base` with the table club's buildings, supporters and an untouched club loop, on Week 1 of season 1. */
function tableState(base: GameState, club: TableClub): GameState {
  const loop = openClubLoop(1);
  const { ...career } = base;
  return { ...career, season: 1, week: 1,
    facilities: club.facilities.map((f, i) => ({ id: `table-${f.defId}`, defId: f.defId, level: f.level, x: i * 4, y: 0 })),
    reputation: (club.supporters - ECON.ATTEND_BASE) / ECON.ATTEND_PER_REP,
    competitions: { leagueCareer: { phase: 'active' }, calendar: { elapsedIntervals: 0 } } as unknown as NonNullable<GameState['competitions']>,
    clubLoop: { ...loop, supporters: { ...loop.supporters, reached: [...club.reached], seasonStart: club.supporters } } };
}

const level = (state: GameState, defId: PlacedFacility['defId']): FinanceLevel =>
  Math.max(0, ...state.facilities.filter(f => f.defId === defId).map(f => f.level)) as FinanceLevel;

const noCash = (): TableCash => ({ matchIncome: 0, board: 0, allSponsors: 0,
  sponsors: Object.fromEntries(SPONSOR_IDS.map(id => [id, 0])) as Record<SponsorId, number> });

/** Play the table club until its board is full and one whole season after, or `MAX_SEASONS`. */
export function runTableClub(base: GameState, club: TableClub): TableClubRun {
  let s = tableState(base, club);
  const spaces = signSpaces(s);
  const targets = [3, 5, 8].filter(n => n <= spaces);
  const seasons: TableSeason[] = [];
  const milestones: TableMilestone[] = [];
  let waits = noWaits();
  let sitDownsSince = 0;
  // Weeks spent with every unsigned sponsor locked, until the next sit-down says what they were waiting for.
  let lockedWeeks = 0;
  let fullFrom: number | null = null;
  let fullSeason: TableSeason | null = null;
  for (let season = 1; season <= MAX_SEASONS && !fullSeason; season++) {
    const row: TableSeason = {
      season, cash: { local: noCash(), championship: noCash(), premier: noCash() },
      paidMatches: Object.fromEntries(SPONSOR_IDS.map(id => [id, 0])) as Record<SponsorId, number>,
      snags: { start: s.clubLoop.snags, weekly: 0, gifts: 0, sitDowns: 0, outreach: 0, end: 0 },
      snagsAWeek: weeklyClubIncome(s).total.snags, sitDowns: 0, outreachDays: 0, supportersEnd: 0, signed: [], signedAtEnd: 0,
    };
    for (let week = 1; week <= TABLE_WEEKS; week++) {
      // The calendar count carries on across seasons, as a career's does.
      const count = (season - 1) * TABLE_WEEKS + week - 1;
      s = { ...s, season, week, competitions: { ...s.competitions!, calendar: { ...s.competitions!.calendar!, elapsedIntervals: count } } } as GameState;
      // The week's sit-down, with the cheapest sponsor one can run with.
      const sponsor = cheapestSitDown(s);
      if (sponsor) {
        const preview = previewSitDown(s, sponsor.id);
        if (!preview.ok) throw new Error(preview.message);
        if (lockedWeeks) {
          waits[sponsor.unlock.kind === 'quest' ? 'quest' : 'supporters'] += lockedWeeks;
          lockedWeeks = 0;
        }
        s = applySitDown(s, preview.preview);
        row.sitDowns++; sitDownsSince++;
        row.snags.sitDowns += sponsor.price;
        if (preview.preview.signs) {
          row.signed.push({ id: sponsor.id, week });
          const held = s.clubLoop.sponsors.signed.length;
          if (targets.includes(held)) {
            milestones.push({ sponsors: held, season, week, waits, sitDowns: sitDownsSince });
            waits = noWaits(); sitDownsSince = 0;
          }
          if (held === spaces) fullFrom = season + 1;
        }
      } else {
        const open = sponsorOptions(s).filter(o => !o.signed);
        if (open.some(o => o.block?.reason === 'short')) waits.snags++;
        else if (open.some(o => o.block?.reason === 'no-space')) waits.board++;
        else if (open.length) lockedWeeks++;
      }
      // Then the cheapest outreach day that can run, on the Snags left.
      const day = cheapestOutreach(s);
      if (day) {
        const preview = previewOutreach(s, day.id);
        if (!preview.ok) throw new Error(preview.message);
        const before = s.clubLoop.snags;
        s = applyOutreach(s, preview.preview);
        row.outreachDays++;
        row.snags.outreach += OUTREACH_DAYS[day.id].cost;
        // A day that reaches a milestone pays its gift in the same change.
        row.snags.gifts += s.clubLoop.snags - before + OUTREACH_DAYS[day.id].cost;
      }
      // The match: the sponsors paying are the ones signed at kick-off.
      const match = tableMatch(week);
      if (match) {
        const paying = match.kind === 'played' ? payingSponsors(s) : [];
        for (const tier of TABLE_TIERS) {
          const matchBase = FINANCE_TIERS[tier].matchBase;
          const quote = matchCashQuote({ matchBase, kind: match.kind, venue: match.venue, result: match.result,
            sponsorLevel: level(s, 'sponsorBoard'), grandstandLevel: level(s, 'grandstand') });
          const cash = row.cash[tier];
          cash.matchIncome += quote.base + quote.home + quote.performance;
          cash.board += quote.sponsor;
          for (const paid of sponsorPayments(paying, matchBase, match.venue, match.result)) {
            cash.sponsors[paid.id] += paid.amount;
            cash.allSponsors += paid.amount;
            if (tier === 'local') row.paidMatches[paid.id]++;
          }
        }
        // The scripted table has no fixture objects. Record its played league wins directly.
        if (match.kind === 'played' && match.result === 'win') {
          const sponsors = s.clubLoop.sponsors;
          const wins = Math.min(sponsors.quests.winDerby + 1, sponsorQuestFull('winDerby'));
          s = { ...s, clubLoop: { ...s.clubLoop, sponsors: { ...sponsors, quests: { ...sponsors.quests, winDerby: wins } } } };
        }
      }
      // The slot settles: the week's Snags, and any milestone with its gift.
      const weekly = weeklyClubIncome(s).total.snags;
      const before = s.clubLoop.snags;
      s = payClubLoopSlot(s, { season, elapsedIntervals: count + 1 });
      row.snags.weekly += weekly;
      row.snags.gifts += s.clubLoop.snags - before - weekly;
    }
    row.snags.end = s.clubLoop.snags;
    row.supportersEnd = supporterCount(s.reputation);
    row.signedAtEnd = s.clubLoop.sponsors.signed.length;
    seasons.push(row);
    if (fullFrom === season) fullSeason = row;
  }
  return { club, signSpaces: spaces, seasons, milestones, fullSeason };
}

export interface SponsorSeasonReport { clubs: TableClubRun[] }

/** Every table club, played from `base` (any new game's state: only its shape is used). */
export function runSponsorSeasonTable(base: GameState): SponsorSeasonReport {
  return { clubs: TABLE_CLUBS.map(club => runTableClub(base, club)) };
}

/** A markdown table; columns after the first are right-aligned unless named in `left`. */
const table = (header: string[], rows: string[][], left: readonly string[] = []): string => [
  `| ${header.join(' | ')} |`,
  `| ${header.map((h, i) => (i === 0 || left.includes(h) ? '---' : '---:')).join(' | ')} |`,
  ...rows.map(r => `| ${r.join(' | ')} |`),
].join('\n');

const percent = (part: number, whole: number): string => `${(100 * part / whole).toFixed(1)}%`;
const weeks = (n: number): string => `${n} ${n === 1 ? 'week' : 'weeks'}`;

/** One season's cash for one club: a line a row, a league a column. */
export function cashTableMarkdown(season: TableSeason): string {
  const cells = (pick: (cash: TableCash) => string): string[] => TABLE_TIERS.map(tier => pick(season.cash[tier]));
  const signedIn = new Map(season.signed.map(x => [x.id, x.week]));
  const rows = [
    ['Match income (base, home games, wins, trials)', ...cells(c => fmtMoney(c.matchIncome))],
    ['Sponsor Board', ...cells(c => fmtMoney(c.board))],
    ...SPONSOR_IDS.filter(id => season.paidMatches[id] > 0 || signedIn.has(id)).map(id => {
      const def = SPONSORS[id];
      const when = signedIn.has(id) ? `signed Week ${signedIn.get(id)}, ` : '';
      const paid = def.pay ? `${when}paid at ${season.paidMatches[id]} ${season.paidMatches[id] === 1 ? 'match' : 'matches'}` : `${when}no cash`;
      return [`${def.name} (${paid})`, ...cells(c => fmtMoney(c.sponsors[id]))];
    }),
    ['**All sponsors**', ...cells(c => `**${fmtMoney(c.allSponsors)}**`)],
    ['All sponsors, against match income', ...cells(c => percent(c.allSponsors, c.matchIncome))],
    ['Sponsor Board and all sponsors', ...cells(c => `${fmtMoney(c.board + c.allSponsors)} (${percent(c.board + c.allSponsors, c.matchIncome)})`)],
  ];
  return table(['A season pays', ...TABLE_TIERS.map(t => TIER_NAMES[t])], rows);
}

/** The first season's Snags and signings, a club a row. The same in every league. */
export function snagsTableMarkdown(report: SponsorSeasonReport): string {
  return table(['Club', 'Snags a week at the start', 'Snags made (with gifts)', 'On sit-downs', 'On outreach', 'Left over', 'Sit-downs', 'Outreach days', 'Supporters at the end', 'Signed (week)'],
    report.clubs.map(({ club, seasons }) => {
      const s = seasons[0]!;
      return [`${club.name}, ${club.supporters.toLocaleString('en-US')} supporters`, String(s.snagsAWeek),
        `${s.snags.weekly + s.snags.gifts}${s.snags.gifts ? ` (${s.snags.gifts})` : ''}`, String(s.snags.sitDowns), String(s.snags.outreach), s.snags.end.toLocaleString('en-US'),
        String(s.sitDowns), String(s.outreachDays), s.supportersEnd.toLocaleString('en-US'),
        s.signed.map(x => `${SPONSORS[x.id].name} (${x.week})`).join(', ') || 'None'];
    }), ['Signed (week)']);
}

const WAIT_WORDS: Record<TableWait, string> = { snags: 'Snags', supporters: 'supporters', quest: 'a quest', board: 'a bigger board' };

function milestoneCell(run: TableClubRun, sponsors: number): string {
  const m = run.milestones.find(x => x.sponsors === sponsors);
  if (!m) return sponsors > run.signSpaces ? `Never: the board holds ${run.signSpaces}` : `Not in ${run.seasons.length} seasons`;
  const waited = (Object.keys(m.waits) as TableWait[]).filter(k => m.waits[k] > 0).sort((a, b) => m.waits[b] - m.waits[a])
    .map(k => `${weeks(m.waits[k])} on ${WAIT_WORDS[k]}`);
  return `Season ${m.season}, Week ${m.week}. ${m.sitDowns} sit-downs; waited ${waited.join(', ') || 'for nothing'}`;
}

/** When each club holds three, five and eight sponsors, and what the weeks without a sit-down were waiting for. */
export function milestoneTableMarkdown(report: SponsorSeasonReport): string {
  return table(['Club', 'Three sponsors', 'Five', 'Eight'],
    report.clubs.map(run => [run.club.name, ...[3, 5, 8].map(n => milestoneCell(run, n))]), ['Three sponsors', 'Five', 'Eight']);
}

/** Every season of one club's run, a season a row: the long game. */
export function seasonsTableMarkdown(run: TableClubRun): string {
  return table(['Season', 'Snags made (with gifts)', 'On sit-downs', 'On outreach', 'Left over', 'Outreach days', 'Supporters at the end', 'Signed (week)', 'Sponsors held', 'All sponsors, Local', 'Against match income'],
    run.seasons.map(s => [String(s.season), `${s.snags.weekly + s.snags.gifts}${s.snags.gifts ? ` (${s.snags.gifts})` : ''}`, String(s.snags.sitDowns), String(s.snags.outreach),
      s.snags.end.toLocaleString('en-US'), String(s.outreachDays), s.supportersEnd.toLocaleString('en-US'),
      s.signed.map(x => `${SPONSORS[x.id].name} (${x.week})`).join(', ') || 'None', String(s.signedAtEnd),
      fmtMoney(s.cash.local.allSponsors), percent(s.cash.local.allSponsors, s.cash.local.matchIncome)]), ['Signed (week)']);
}

/** The whole report, as `npm run qa:sponsors` prints it. The spec's Season table holds each table word for word. */
export function sponsorSeasonMarkdown(report: SponsorSeasonReport): string {
  const out = ['# Sponsors: the season table (#1025)', '',
    'A scripted club on the real rules: a sit-down with the cheapest sponsor one can run with, then the cheapest outreach day, every week. 14 league rounds, seven at home, seven wins, two trials. The third league win is in Round 5. No finals, no Open Cup, and supporters from outreach alone.', '',
    '## The first season: Snags and signings', '', snagsTableMarkdown(report), ''];
  for (const run of report.clubs) out.push(`## The first season's cash: ${run.club.name}`, '', cashTableMarkdown(run.seasons[0]!), '');
  out.push('## Three, five and eight sponsors', '', milestoneTableMarkdown(report), '');
  for (const run of report.clubs) {
    out.push(`## Season by season: ${run.club.name}`, '', seasonsTableMarkdown(run), '');
    if (run.fullSeason) out.push(`## The first whole season with ${run.signSpaces === 8 ? 'all eight' : `the board's ${run.signSpaces}`} signed: ${run.club.name} (season ${run.fullSeason.season})`, '', cashTableMarkdown(run.fullSeason), '');
  }
  return out.join('\n');
}
