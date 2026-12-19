// FIN v1: kickoff promises and ordinary match receipts share the result boundary.
import { SEASON_ROUNDS } from '../config';
import { bus } from '../core/events';
import { emptyFinance, getState, setState, type Fixture, type GameState } from '../core/state';
import { isExecutableCompetitionRewardPolicy, isOpenCupDefinitionId } from '../data/competition';
import { DEFERRED_TRIAL_PAY_WEEK, isChampionsSeries } from '../data/championsSeries';
import { cardFor } from '../data/rogueliteDeck';
import { FINANCE_TIERS, matchCashQuote, type FinanceLevel, type MatchCashInput, type MatchCashQuote } from '../data/financeRules';
import { AI_OPENING_CASH } from './cap';
import { clubLoopOn } from './clubLoopRules';
import { matchIncomeTier } from './matchIncomeTier';
import { isCashSponsorId, payingSponsors, sponsorMatchElectrolytes, sponsorPayments, sponsorUnlockNotices, type SponsorPayment } from './sponsors';
import { SPONSOR_IDS, type SponsorId } from '../data/sponsors';
import { BOOT_DEAL_RATE } from '../data/gear';
import { CompetitionRewardError, freezeCompetitionRewards, pruneCompetitionRewards, reconcileCompetitionRewards } from './competitionRewards';

export { matchIncomeTier };

export function hasExecutableCupRewards(state: GameState): boolean {
  return !!state.competitions?.instances.some(instance => isOpenCupDefinitionId(instance.definition.id)
    && instance.definition.rewards.some(isExecutableCompetitionRewardPolicy));
}

export interface MatchIncomeRecord {
  id: string;
  season: number;
  fixture: Fixture;
  matchBase: number;
  kind: MatchCashInput['kind'];
  neutral: boolean;
  homeSponsor: FinanceLevel;
  awaySponsor: FinanceLevel;
  homeStand: FinanceLevel;
  /** Club loop (#1020): the named sponsors paying at this kick-off, in signing order. Absent when none were. */
  sponsors?: SponsorId[];
  /** Present together with the cash credit. Named sponsors and the boot deal are paid
   *  to the player's club on top of `home` / `away`. */
  receipt?: { home: MatchCashQuote; away: MatchCashQuote; sponsors?: SponsorPayment[]; bootDeal?: number };
}

type MatchResultView = { homeScore: number; awayScore: number } | undefined;

/** How the match went for one side. A saved tie winner settles a level score. */
function sideResult(fixture: Fixture, result: MatchResultView, winner: string | undefined, home: boolean): 'win' | 'draw' | 'loss' {
  return winner ? winner === (home ? fixture.homeId : fixture.awayId) ? 'win' : 'loss'
    : !result || result.homeScore === result.awayScore ? 'draw' : (result.homeScore > result.awayScore) === home ? 'win' : 'loss';
}

/** What the named sponsors paid `clubId` for this match. Nothing for a trial, forfeit or cancelled match, or a club outside it. */
function receiptSponsors(record: MatchIncomeRecord, result: MatchResultView, winner: string | undefined,
  unplayed: boolean, clubId: string): SponsorPayment[] {
  const fixture = record.fixture;
  if (unplayed || record.kind !== 'played' || !record.sponsors?.length) return [];
  if (clubId !== fixture.homeId && clubId !== fixture.awayId) return [];
  const home = clubId === fixture.homeId;
  return sponsorPayments(record.sponsors, record.matchBase, record.neutral ? 'neutral' : home ? 'home' : 'away',
    sideResult(fixture, result, winner, home));
}

function incomeReceipt(record: MatchIncomeRecord, result: MatchResultView,
  winner: string | undefined, unplayed: boolean): { home: MatchCashQuote; away: MatchCashQuote } {
  const fixture = record.fixture;
  const quote = (home: boolean): MatchCashQuote => matchCashQuote({
    matchBase: record.matchBase, kind: unplayed ? 'unplayed' : record.kind,
    venue: record.neutral ? 'neutral' : home ? 'home' : 'away',
    result: sideResult(fixture, result, winner, home),
    sponsorLevel: home ? record.homeSponsor : record.awaySponsor, grandstandLevel: home ? record.homeStand : 0,
  });
  return {home: quote(true), away: quote(false)};
}

export function incomeIdentity(state: GameState, fixture: Fixture): string {
  return JSON.stringify(['ordinary', state.season, fixture.competitionId ?? 'league', fixture.id ?? '', fixture.round, fixture.homeId, fixture.awayId]);
}

/** Add the worn-in starter's deal to the completed receipt when the slot settles. */
export function payBootDeal(state: GameState, fixture: Fixture): { state: GameState; amount: number } {
  const id = incomeIdentity(state, fixture);
  const record = state.matchIncome.find(r => r.id === id);
  if (!record?.receipt || record.receipt.bootDeal !== undefined) return { state, amount: 0 };
  const amount = record.matchBase * BOOT_DEAL_RATE;
  const money = state.money + amount;
  const finance = state.finance.map(book => book.season === state.season ? { ...book, other: book.other + amount } : book);
  if (!Number.isSafeInteger(money) || finance.some(book => !Number.isSafeInteger(book.other))) {
    throw new Error('Boot deal exceeds safe cash or season book total');
  }
  const receipt = { ...record.receipt, bootDeal: amount };
  return { amount, state: { ...state, money, finance,
    matchIncome: state.matchIncome.map(r => r === record ? { ...r, receipt } : r),
  } };
}

function level(state: GameState, club: string, def: 'sponsorBoard' | 'grandstand'): FinanceLevel {
  return (club === state.clubId ? Math.max(0, ...state.facilities.filter(f => f.defId === def).map(f => f.level)) : 0) as FinanceLevel;
}

/** Shared by kickoff promises and hypothetical gate projections. */
export function fixtureMatchBase(state: GameState, fixture: Fixture, neutral: boolean): number {
  const host = FINANCE_TIERS[matchIncomeTier(state, fixture.homeId)].matchBase;
  return neutral ? Math.min(host, FINANCE_TIERS[matchIncomeTier(state, fixture.awayId)].matchBase) : host;
}

/** Shared by the kickoff promise and the match-day income forecast. */
export function fixtureIncomeKind(context: NonNullable<GameState['competitions']>['instances'][number] | undefined,
  fixture: Fixture): MatchCashInput['kind'] {
  if (isChampionsSeries(context)) return fixture.round === 3 ? 'unplayed' : 'trial';
  return context?.definition.format.kind === 'exhibition' || (!context && fixture.round <= 0) ? 'trial' : 'played';
}

/** Snapshot before play. Completed old fixtures without a promise gain no claim. */
export function freezeMatchIncome(state: GameState, fixture: Fixture): GameState {
  const id = incomeIdentity(state, fixture);
  if (fixture.result || state.matchIncome.some(r => r.id === id)) return state;
  const context = state.competitions?.instances.find(i => i.id === fixture.competitionId);
  const actual = context?.fixtures.find(f => f.id === fixture.id);
  if (context && (!actual || actual.status !== 'scheduled')) return state;
  const neutral = actual?.neutral ?? false;
  const kind = fixtureIncomeKind(context, fixture);
  // Club loop: the named sponsors paying are fixed here, like the Sponsor Board's level. One signed
  // later, or a board changed later, changes the next match, not this one.
  const sponsors = kind === 'played' && clubLoopOn(state) && (fixture.homeId === state.clubId || fixture.awayId === state.clubId)
    ? payingSponsors(state) : [];
  const record: MatchIncomeRecord = {
    id, season: state.season, fixture: { ...fixture },
    matchBase: fixtureMatchBase(state, fixture, neutral),
    kind, neutral, ...(sponsors.length ? { sponsors } : {}),
    homeSponsor: level(state, fixture.homeId, 'sponsorBoard'), awaySponsor: level(state, fixture.awayId, 'sponsorBoard'),
    homeStand: level(state, fixture.homeId, 'grandstand'),
  };
  // Keep the current and immediately preceding season for result/review recovery.
  // Older fixtures are no longer in the sporting state; their totals remain in
  // the season books. Retaining every full receipt would grow saves indefinitely.
  return { ...state, matchIncome: [...state.matchIncome.filter(r => r.season >= state.season - 1), record] };
}

/** Reconcile only accepted results with a saved kickoff promise, without replaying sport. */
export function reconcileMatchIncome(state: GameState, settlingWeek?: number): GameState {
  let next = state;
  for (const record of state.matchIncome) {
    if (record.receipt || record.season !== state.season) continue;
    const fixture = record.fixture;
    const context = state.competitions?.instances.find(i => i.id === fixture.competitionId);
    if (fixture.competitionId && !context) continue;
    if (!fixture.competitionId && fixture.id) continue;
    const actual = context?.fixtures.find(f => f.id === fixture.id && f.homeId === fixture.homeId && f.awayId === fixture.awayId && f.round === fixture.round && f.stageId === fixture.stageId && f.slot === fixture.slot);
    const legacy = state.league.fixtures.find(f => f.round === fixture.round && f.homeId === fixture.homeId && f.awayId === fixture.awayId);
    const result = context ? actual?.result : legacy?.result;
    // Cancellations settle a canonical saved promise through the existing zero
    // unplayed quote, without manufacturing a sporting result or winner.
    const cancelled = !!context && actual?.status === 'cancelled';
    if (!cancelled && (!result || (context && actual?.status !== 'completed'))) continue;
    const unplayed = cancelled || (context ? actual?.result?.decider === 'forfeit' : legacy?.unplayed === true);
    // Game 2 is played on Week 3 but replaces the Week 4 trial payment.
    if (!unplayed && isChampionsSeries(context) && fixture.round === 2 && settlingWeek !== DEFERRED_TRIAL_PAY_WEEK) continue;
    const winner = context ? actual?.result?.winnerId : result?.homeScore === result?.awayScore && fixture.round > SEASON_ROUNDS ? fixture.homeId : undefined;
    const quotes = incomeReceipt(record, result, winner, unplayed);
    const named = receiptSponsors(record, result, winner, unplayed, state.clubId);
    const receipt = { ...quotes, ...(named.length ? { sponsors: named } : {}) };
    const namedTotal = named.reduce((sum, p) => sum + p.amount, 0);
    const playerQuote = fixture.homeId === state.clubId ? receipt.home : fixture.awayId === state.clubId ? receipt.away : undefined;
    const money = next.money + (playerQuote?.total ?? 0) + namedTotal;
    const clubs = next.league.clubs.map(club => {
      if (cancelled) return club;
      if (club.id === state.clubId || (club.id !== fixture.homeId && club.id !== fixture.awayId)) return club;
      const cash = (club.cash ?? AI_OPENING_CASH) + (club.id === fixture.homeId ? receipt.home.total : receipt.away.total);
      if (!Number.isSafeInteger(cash)) throw new Error('Match income exceeds safe cash balance');
      return { ...club, cash };
    });
    if (!Number.isSafeInteger(money)) throw new Error('Match income exceeds safe cash balance');
    const books = next.finance.some(f => f.season === record.season) ? next.finance : [...next.finance, emptyFinance(record.season)];
    const finance = playerQuote && !cancelled ? books.map(book => {
      if (book.season !== record.season) return book;
      const lines = { grant: book.grant + playerQuote.base, gate: book.gate + playerQuote.home,
        sponsor: book.sponsor + playerQuote.sponsor + namedTotal, other: book.other + playerQuote.performance };
      if (!Object.values(lines).every(Number.isSafeInteger)) throw new Error('Match income exceeds safe season book total');
      return { ...book, ...lines };
    }) : next.finance;
    // Dummy-Half Pizza's feed (#1021): Protein with its cash, in the change that settles the receipt.
    const feed = sponsorMatchElectrolytes(named);
    next = { ...next, money, league: { ...next.league, clubs }, finance,
      ...(feed ? { clubLoop: { ...next.clubLoop, electrolytes: next.clubLoop.electrolytes + feed } } : {}),
      matchIncome: next.matchIncome.map(r => r.id === record.id ? { ...r, receipt } : r),
    };
  }
  return next;
}

// A financial error in a paid cup must never be recovered as a sporting forfeit.
function ordinaryEffects(state: GameState, work: () => GameState): GameState {
  try { return work(); }
  catch (error) {
    if (!hasExecutableCupRewards(state)) throw error;
    throw new CompetitionRewardError(error instanceof Error ? error.message : 'Invalid ordinary match income');
  }
}

export function freezeMatchEffects(state: GameState, fixture: Fixture): GameState {
  const ordinary = ordinaryEffects(state, () => freezeMatchIncome(state, fixture));
  return freezeCompetitionRewards(ordinary, fixture);
}

/** Both ledgers and wallets are detached until the result owner commits them. */
export function reconcileMatchEffects(state: GameState, settlingWeek?: number): GameState {
  const ordinary = ordinaryEffects(state, () => reconcileMatchIncome(state, settlingWeek));
  return pruneCompetitionRewards(reconcileCompetitionRewards(ordinary));
}

/** Week settlement publishes this receipt instead of the match-result commit. */
export function deferredTrialGrant(source: GameState, settled: GameState): number {
  if (source.week !== DEFERRED_TRIAL_PAY_WEEK) return 0;
  const series = settled.competitions?.instances.find(i => i.season === source.season && isChampionsSeries(i));
  if (!series) return 0;
  const prior = source.matchIncome.find(r => r.fixture.competitionId === series.id && r.fixture.round === 2);
  if (!prior || prior.receipt) return 0;
  const receipt = settled.matchIncome.find(r => r.id === prior.id)?.receipt;
  return (prior.fixture.homeId === source.clubId ? receipt?.home.base : receipt?.away.base) ?? 0;
}

/** Include this patch whenever a result owner commits its returned state. */
export function matchIncomePatch(state: GameState): Pick<GameState, 'money' | 'finance' | 'matchIncome' | 'competitionRewards' | 'reputation'> {
  return { money: state.money, finance: state.finance, matchIncome: state.matchIncome,
    competitionRewards: state.competitionRewards, reputation: state.reputation };
}

/** Bounded, plain-data persistence validation; malformed receipts cannot mint cash. */
export function validMatchIncome(value: unknown, state?: { season: number; week?: number; league: GameState['league']; competitions?: GameState['competitions']; clubId?: string; cardWeek?: unknown }): boolean {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
  const integer = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
  for (const r of value) {
    if (!object(r) || typeof r.id !== 'string' || ids.has(r.id) || !integer(r.season, 1) || !object(r.fixture)
      || !integer(r.fixture.round, -1) || typeof r.fixture.homeId !== 'string' || typeof r.fixture.awayId !== 'string'
      || r.fixture.homeId === r.fixture.awayId || ![8_000, 12_000, 18_000].includes(Number(r.matchBase))
      || !['played', 'trial', 'unplayed'].includes(String(r.kind)) || typeof r.neutral !== 'boolean'
      || !['homeSponsor', 'awaySponsor', 'homeStand'].every(k => integer(r[k], 0, 3))) return false;
    if (state && r.season > state.season) return false;
    // Club loop (#1020): the named sponsors paying at kick-off. Only a League career with Card Week off has them,
    // and only for a match the player's club is in. Older saves simply lack the field.
    if (r.sponsors !== undefined && (!Array.isArray(r.sponsors) || r.sponsors.length < 1 || r.sponsors.length > SPONSOR_IDS.length
      || !r.sponsors.every(isCashSponsorId) || new Set(r.sponsors).size !== r.sponsors.length
      || r.kind !== 'played'
      || (state && (!state.competitions?.leagueCareer || state.cardWeek
        || (state.clubId !== undefined && r.fixture.homeId !== state.clubId && r.fixture.awayId !== state.clubId))))) return false;
    const f = r.fixture;
    if ((!f.competitionId && (f.id !== undefined || f.stageId !== undefined || f.slot !== undefined))
      || (f.competitionId && (typeof f.id !== 'string' || typeof f.stageId !== 'string' || !integer(f.slot, 1)))) return false;
    if (state && r.season === state.season) {
      const canonical = f.competitionId
        ? state.competitions?.instances.find(i => i.id === f.competitionId)?.fixtures.find(x => x.id === f.id && x.stageId === f.stageId && x.slot === f.slot)
        : state.league.fixtures.find(x => x.round === f.round && x.homeId === f.homeId && x.awayId === f.awayId);
      if (!canonical || canonical.round !== f.round || canonical.homeId !== f.homeId || canonical.awayId !== f.awayId) return false;
    }
    if (r.id !== JSON.stringify(['ordinary', r.season, f.competitionId ?? 'league', f.id ?? '', f.round, f.homeId, f.awayId])) return false;
    if (r.receipt !== undefined) {
      if (!object(r.receipt) || Object.keys(r.receipt).some(k => !['home', 'away', 'sponsors', 'bootDeal'].includes(k))) return false;
      if (r.receipt.bootDeal !== undefined && (!integer(r.receipt.bootDeal, 1) || r.receipt.bootDeal !== Number(r.matchBase) * BOOT_DEAL_RATE
        || r.kind !== 'played' || !f.competitionId || (state && (!state.competitions?.leagueCareer || state.cardWeek
          || (state.clubId !== undefined && f.homeId !== state.clubId && f.awayId !== state.clubId))))) return false;
      const named = r.receipt.sponsors;
      if (named !== undefined && (!Array.isArray(named) || named.length < 1 || !Array.isArray(r.sponsors)
        || !named.every(p => object(p) && Object.keys(p).length === 2 && (r.sponsors as unknown[]).includes(p.id) && integer(p.amount, 1))
        || new Set(named.map(p => (p as Record<string, unknown>).id)).size !== named.length)) return false;
      for (const side of ['home', 'away']) {
        const q = r.receipt[side];
        if (!object(q) || !['base', 'home', 'performance', 'sponsor', 'total'].every(k => integer(q[k]))
          || q.total !== (q.base as number) + (q.home as number) + (q.performance as number) + (q.sponsor as number)) return false;
      }
    }
    if (state?.competitions?.leagueCareer) {
      // Marked careers never import a legacy promise or a receipt detached from
      // the exact retained source fixture. Check quotes as well as arithmetic.
      if (r.season < state.season - 1 || !f.competitionId) return false;
      const instance = state.competitions.instances.find(i => i.id === f.competitionId && i.season === r.season);
      const actual = instance?.fixtures.find(x => x.id === f.id && x.stageId === f.stageId && x.slot === f.slot
        && x.round === f.round && x.homeId === f.homeId && x.awayId === f.awayId);
      if (!actual || actual.neutral !== r.neutral) return false;
      if (isChampionsSeries(instance)) {
        if (r.kind !== (actual.round === 3 ? 'unplayed' : 'trial')) return false;
        if (r.season === state.season && state.week !== undefined && actual.round === 2 && actual.status === 'completed'
          && actual.result?.decider !== 'forfeit' && (state.week < DEFERRED_TRIAL_PAY_WEEK ? r.receipt !== undefined : state.week > DEFERRED_TRIAL_PAY_WEEK && r.receipt === undefined)) return false;
      }
      if (r.receipt !== undefined) {
        if (actual.status !== 'completed' && actual.status !== 'cancelled') return false;
        const unplayed = actual.status === 'cancelled' || actual.result?.decider === 'forfeit';
        if ((r.receipt as Record<string, unknown>).bootDeal !== undefined && (unplayed || instance?.definition.format.kind !== 'league')) return false;
        const expected = incomeReceipt(r as unknown as MatchIncomeRecord, actual.result, actual.result?.winnerId, unplayed);
        for (const side of ['home', 'away'] as const) {
          const q = (r.receipt as Record<string, unknown>)[side] as Record<string, unknown>;
          if (Object.keys(q).some(k => !['base', 'home', 'performance', 'sponsor', 'total'].includes(k))
            || Object.entries(expected[side]).some(([key, n]) => q[key] !== n)) return false;
        }
        // What each named sponsor paid must be what its rule says for this result, and nothing paid must be missing.
        if (state.clubId !== undefined) {
          const owed = receiptSponsors(r as unknown as MatchIncomeRecord, actual.result, actual.result?.winnerId, unplayed, state.clubId);
          if (JSON.stringify(owed) !== JSON.stringify((r.receipt as Record<string, unknown>).sponsors ?? [])) return false;
        }
      }
    }
    ids.add(r.id);
  }
  return true;
}

/** Commit the sporting state, receipt, wallets and books before notifying observers. */
export function commitMatchState(next: GameState, extra: Partial<GameState> = {}): void {
  const before = getState();
  const delivered = new Set(before.matchIncome.filter(r => r.receipt).map(r => r.id));
  // The pizza shop's Protein land with the receipt that paid them (#1021): counted from the
  // receipts this commit delivers, so a receipt already installed never pays its feed again.
  const feed = next.matchIncome.reduce((n, r) => n + (r.receipt?.sponsors && !delivered.has(r.id) ? sponsorMatchElectrolytes(r.receipt.sponsors) : 0), 0);
  setState({ league: next.league, ...(next.competitions ? { competitions: next.competitions } : {}),
    ...(next.cardWeek !== before.cardWeek ? { cardWeek: next.cardWeek } : {}),
    // Gear (#1012), the league-wins quest (#1018) and the pizza shop's feed (#1021) are saved with the result that earned them.
    // Only those parts move: a late commit never hands back Protein spent since the result.
    ...(next.clubLoop.sponsors !== before.clubLoop.sponsors || next.clubLoop.gear !== before.clubLoop.gear || feed ? { clubLoop: { ...before.clubLoop,
      sponsors: next.clubLoop.sponsors, gear: next.clubLoop.gear, electrolytes: before.clubLoop.electrolytes + feed } } : {}),
    ...matchIncomePatch(next), ...extra });
  // The league-wins quest is complete: the pizza shop will talk (#1023). A club toast, so it waits for the club while a match is up.
  for (const notice of sponsorUnlockNotices(before, getState())) bus.emit('ui:notify', notice);
  const sponsor = next.cardWeek?.sponsorResult;
  const sponsorDef = sponsor?.payout && sponsor !== before.cardWeek?.sponsorResult && cardFor(next, sponsor.cardId);
  if (sponsorDef) {
    bus.emit('money:changed', { reason: `card: ${sponsorDef.title}`, delta: sponsor.payout,
      balance: next.money, booked: true, stamp: { season: sponsor.season, week: sponsor.week } });
  }
  for (const r of next.matchIncome) {
    if (!r.receipt || delivered.has(r.id)) continue;
    const q = r.fixture.homeId === next.clubId ? r.receipt.home : r.fixture.awayId === next.clubId ? r.receipt.away : undefined;
    if (!q) continue;
    // Named sponsors (club loop) land in the ledger's sponsor line with the Sponsor Board's cash.
    const named = (r.receipt.sponsors ?? []).reduce((sum, p) => sum + p.amount, 0);
    for (const [reason, delta] of [['grant', q.base], ['gate', q.home], ['sponsor', q.sponsor + named], ['match performance', q.performance]] as const) {
      if (delta) bus.emit('money:changed', { reason, delta, balance: getState().money, booked: true, stamp: { season: r.season, week: r.fixture.slot ?? r.fixture.round } });
    }
  }
  const deliveredPrizes = new Set(before.competitionRewards.flatMap(r => r.status === 'settled' ? r.receipts.map(receipt => receipt.id) : []));
  for (const record of next.competitionRewards) {
    if (record.status !== 'settled') continue;
    for (const receipt of record.receipts) {
      if (receipt.kind !== 'cash' || receipt.clubId !== next.clubId || deliveredPrizes.has(receipt.id) || !receipt.delta) continue;
      bus.emit('money:changed', { reason: 'prize', delta: receipt.delta, balance: getState().money,
        booked: true, stamp: { season: record.season, week: record.slot } });
    }
  }
}
