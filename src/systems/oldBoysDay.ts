// One conditional wage grant. The play's own history row is the only promise
// and becomes the receipt, so it can't pay twice or occupy a sponsor slot.
import type { CardHistoryEntry, Fixture, GameState } from '../core/state';
import { CARD_WEEK } from '../data/cards';
import { contribution, type ExpenseReceipt } from '../data/clubExpenses';
import type { CompetitionFixture } from '../data/competition';
import { FINANCE_TIERS } from '../data/financeRules';
import { cardFor } from '../data/rogueliteDeck';
import { currentDecree } from './cardBonuses';
import { weeklyWages } from './economy';
import { matchIncomeTier } from './matchIncome';
import { bookPlayerMovement } from './playerCareer';
import { isLeagueMatch, ownLeague, ownsFixture, playedResult } from './sponsorFixture';
import { staffWages } from './staff';

export function pendingOldBoysDay(state: GameState): CardHistoryEntry | undefined {
  if (!state.cardWeek || cardFor(state, 'oldBoysDay')?.kind !== 'clubExpense') return;
  return state.cardWeek?.history.find(entry => entry.season === state.season && entry.cardId === 'oldBoysDay'
    && entry.action === 'play' && entry.expense?.status === 'pending');
}

/** If the scheduled match becomes a walkover, retain the grant for the next
 * played League match. Cup, trial and other competition matches never qualify. */
function nextLeagueFixture(state: GameState, since: number, includePlayed = false): CompetitionFixture | undefined {
  const league = ownLeague(state);
  if (!league || state.competitions?.leagueCareer?.phase !== 'active') return;
  return league.fixtures.filter(f => f.slot != null && f.slot >= since && ownsFixture(state, f) && isLeagueMatch(league, f)
    && (f.status === 'scheduled' || includePlayed && f.status === 'completed' && f.result && playedResult(f.result)))
    .sort((a, b) => a.slot! - b.slot!)[0];
}

function wageReceipt(state: GameState, fixture: CompetitionFixture, status: 'pending' | 'missed' | 'granted'): ExpenseReceipt | undefined {
  const def = cardFor(state, 'oldBoysDay');
  if (def?.kind !== 'clubExpense') return;
  const rival = fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId;
  const opponent = state.league.clubs.find(c => c.id === rival)?.name ?? rival;
  // #557 retired cash payroll. Use the same weekly bill as Tight Ship,
  // after its saving, without adding a recurring expense to a League career.
  const normal = weeklyWages(state) + staffWages(state);
  const otherDiscount = currentDecree(state) === 'tightShip' ? Math.round(normal * CARD_WEEK.WAGE_SAVING_RATE) : 0;
  const limit = FINANCE_TIERS[matchIncomeTier(state)].matchBase;
  const saving = status === 'missed' ? 0 : contribution(normal - otherDiscount, def.percent, limit);
  return { status, targetId: fixture.id, fixtureSlot: fixture.slot!, label: `League week ${fixture.slot} v ${opponent}`,
    normal, otherDiscount, limit, saving, due: 0 };
}

export function nextWageQuote(state: GameState): ExpenseReceipt | undefined {
  if (!state.cardWeek || cardFor(state, 'oldBoysDay')?.kind !== 'clubExpense') return;
  const fixture = nextLeagueFixture(state, state.week);
  return fixture?.status === 'scheduled' ? wageReceipt(state, fixture, 'pending') : undefined;
}

function replaceReceipt(state: GameState, entry: CardHistoryEntry, receipt: ExpenseReceipt): GameState {
  const cw = state.cardWeek!;
  return { ...state, cardWeek: { ...cw, history: cw.history.map(row => row === entry ? { ...row, expense: receipt } : row) } };
}

/** Called only with the newly accepted result and the frozen starting nine. */
export function settleOldBoysDay(state: GameState, fixture: Fixture, starters: readonly string[]): GameState {
  const pending = pendingOldBoysDay(state);
  if (!pending?.expense || pending.week > state.week) return state;
  const league = ownLeague(state);
  if (!league || fixture.competitionId !== league.id) return state;
  const booked = league.fixtures.find(f => f.id === pending.expense!.targetId);
  if (!booked || booked.slot == null || booked.slot !== pending.expense.fixtureSlot || booked.slot < pending.week
    || !ownsFixture(state, booked) || !isLeagueMatch(league, booked)) return state;
  const next = nextLeagueFixture(state, booked.slot, true);
  if (!next || next.id !== fixture.id || next.status !== 'completed' || next.slot !== state.week) return state;
  const veteran = state.squad.find(p => p.age >= 30 && starters.includes(p.id));
  const receipt = wageReceipt(state, next, veteran ? 'granted' : 'missed');
  if (!receipt) return state;
  if (veteran) receipt.label += ` · ${veteran.name} started`;
  const settled = replaceReceipt(state, pending, receipt);
  return receipt.saving ? bookPlayerMovement(settled, receipt.saving, 'wages') : settled;
}

export function expireOldBoysDay(state: GameState): GameState {
  const entry = pendingOldBoysDay(state);
  return entry ? replaceReceipt(state, entry, { ...entry.expense!, status: 'expired', saving: 0 }) : state;
}
