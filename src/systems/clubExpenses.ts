// Each option quotes a real transaction. Generate it again on confirmation,
// then save both the changed club and its receipt through the card action.
import { ON_FIELD, SQUAD_CAP } from '../config';
import { careerActionClock } from '../core/season';
import type { GameState, PlacedFacility } from '../core/state';
import { newFacility } from '../data/club';
import { contribution, type ExpenseReceipt } from '../data/clubExpenses';
import { FACILITY_CATALOG } from '../data/facility';
import { FINANCE_TIERS } from '../data/financeRules';
import { FACILITY_PLOTS, groundSites } from '../data/grounds';
import { positionLabel } from '../data/player';
import { PLAY_IDS, PLAYS_BY_ID } from '../data/plays';
import { cardFor } from '../data/rogueliteDeck';
import { fmtMoney } from '../utils/money';
import { validatePlotPlacement } from '../world/placement';
import { buildPriceView } from './buildPrice';
import { capRoomFor, releaseTerms, salaryDemand } from './cap';
import type { CardTake } from './cardWeek';
import { releasedState, signedState, signingFee } from './freeagency';
import { resolveLineup } from './lineup';
import { matchIncomeTier } from './matchIncome';
import { nextWageQuote, pendingOldBoysDay } from './oldBoysDay';
import { buyRefusal, ownedPlays, playReason } from './playbook';
import { awayPlayerIds, campDisposalProblem } from './playerAssignments';
import { bookPlayerMovement, discoveredFreeAgents } from './playerCareer';
import { attackCoach, razzleCoachOpen } from './staff';
import { isFacilityOpen } from './unlocks';

export interface ExpenseOption extends ExpenseReceipt {
  key: string;
  action: string;
  detail: string;
}
type Purchase = { state: GameState; reason: string; joined?: CardTake['joined']; built?: PlacedFacility };
interface Plan {
  option: ExpenseOption;
  receipt: ExpenseReceipt;
  buy: () => Purchase | string;
}

export function expenseSummary(r: ExpenseReceipt): string {
  switch (r.status) {
    case 'spent': return `${r.label} · paid ${fmtMoney(r.due)}, saved ${fmtMoney(r.saving)}`;
    case 'pending': return `${r.label} · start a player aged 30+ for a wage grant. Expires this season.`;
    case 'granted': return `${r.label} · wage grant ${fmtMoney(r.saving)}`;
    case 'missed': return `${r.label} · no 30+ starter, no wage grant.`;
    case 'expired': return `${r.label} · wage grant expired.`;
  }
}

function plans(state: GameState, cardId: string): Plan[] {
  const card = cardFor(state, cardId);
  if (!state.cardWeek || card?.kind !== 'clubExpense' || state.competitions?.leagueCareer?.phase !== 'active') return [];
  const result: Plan[] = [];
  const clock = careerActionClock(state);
  const limit = FINANCE_TIERS[matchIncomeTier(state)].matchBase;
  const add = (receipt: ExpenseReceipt, action: string, detail: string, buy: Plan['buy']): void => {
    if (receipt.saving <= 0 || receipt.status === 'spent' && (receipt.due <= 0 || receipt.due > state.money)) return;
    const key = JSON.stringify([card.id, state.season, state.week, state.money, receipt, detail]);
    result.push({ option: { key, action, detail, ...receipt }, receipt, buy });
  };
  const quote = (targetId: string, label: string, normal: number, net = normal): ExpenseReceipt => {
    const saving = contribution(net, card.percent, limit);
    return { status: 'spent', targetId, label, normal, otherDiscount: normal - net, limit, saving, due: net - saving };
  };
  switch (card.id) {
    case 'workingBee':
      for (const def of Object.values(FACILITY_CATALOG)) {
        if (!state.unlocks || !isFacilityOpen(state, def.id) || state.facilities.some(f => f.defId === def.id)) continue;
        const { price, was } = buildPriceView(state, def);
        const cost = quote(def.id, `${def.name} · level 1`, was ?? price, price);
        if (cost.due > state.money) continue;
        const site = groundSites(def.id).find(p => validatePlotPlacement(state, def.id, p.x, p.y, { cost: cost.due }).ok);
        if (!site) continue;
        const plot = def.id === 'grandstand' ? 'Stadium site' : `Plot ${FACILITY_PLOTS.indexOf(site) + 1}`;
        add(cost, 'Build', plot, () => {
          const { facility, rngSeed } = newFacility(state.rngSeed, def.id, site.x, site.y, 1, cost.due);
          const next = { ...state, facilities: [...state.facilities, facility], rngSeed };
          return { state: bookPlayerMovement(next, -cost.due, 'facilities', clock), built: facility, reason: `build:${def.id}` };
        });
      }
      break;
    case 'localTradies':
      for (const facility of state.facilities) {
        if (facility.level >= 3) continue;
        const def = FACILITY_CATALOG[facility.defId];
        const level = (facility.level + 1) as 2 | 3;
        const { price, was } = buildPriceView(state, def, level);
        const cost = quote(facility.id, `${def.name} · level ${facility.level} → ${level}`, was ?? price, price);
        add(cost, 'Upgrade', 'One level at the current site', () => {
          const facilities = state.facilities.map(f => f === facility
            ? { ...f, level, constructionSpend: (f.constructionSpend ?? 0) + cost.due } : f);
          return { state: bookPlayerMovement({ ...state, facilities }, -cost.due, 'facilities', clock), reason: `upgrade:${def.id}` };
        });
      }
      break;
    case 'coachingClinic': {
      const coach = attackCoach(state);
      if (!coach || coach.speciality === 'razzle' && !razzleCoachOpen(state)) break;
      for (const id of PLAY_IDS) {
        const play = PLAYS_BY_ID[id];
        const cost = quote(id, play.name, play.price);
        if (buyRefusal({ ...state, money: state.money + cost.saving }, id)) continue;
        add(cost, 'Buy play', `Taught by ${coach.name} · ${play.blurb}`, () => ({
          state: bookPlayerMovement({ ...state, playbook: { owned: [...ownedPlays(state), id] } }, -cost.due, 'facilities', clock),
          reason: playReason(id),
        }));
      }
      break;
    }
    case 'juniorScholarship':
      if (state.squad.length >= SQUAD_CAP) break;
      for (const agent of discoveredFreeAgents(state)) {
        if (agent.age > 21) continue;
        const salary = salaryDemand(agent);
        if (!capRoomFor(state.squad, state.capAccount, clock.season, salary)) continue;
        const cost = quote(agent.id, `${agent.name} · ${agent.age}`, salary, signingFee(state, agent));
        add(cost, 'Sign', `${positionLabel(agent.position)} · ${fmtMoney(salary)} on the cap · rest of season`, () => {
          // The ordinary signing checks and books the whole fee. Its matching
          // contribution exists only in this candidate and nets on the same line.
          const signed = signedState(bookPlayerMovement(state, cost.saving, 'transfers', clock), agent.id, true);
          if (!('state' in signed)) return signed.message ?? 'The signing could not go ahead.';
          return { state: signed.state, joined: signed.signed, reason: `sign:${agent.id}` };
        });
      }
      break;
    case 'farewellFund':
      if (state.squad.length <= ON_FIELD) break;
      for (const player of state.squad) {
        if (player.age < 30 || campDisposalProblem(state, player.id) || state.capAccount.protectedIds.includes(player.id)
          || state.capAccount.protectedTerms?.some(term => term.playerId === player.id && term.endSeason >= clock.season)
          || (player.emergencyDealEndSeason ?? 0) >= clock.season) continue;
        const terms = releaseTerms(player, clock.season, clock.week, clock.duration);
        const cost = quote(player.id, `${player.name} · ${player.age}`, terms.payout);
        add(cost, 'Release', `Leaves the club now · frees ${fmtMoney(terms.capFreed)} this season · ${state.squad.length - 1} players left`, () => {
          const released = releasedState(bookPlayerMovement(state, cost.saving, 'contracts', clock), player.id);
          if (!('state' in released)) return released.message ?? 'The release could not go ahead.';
          const next = released.state;
          const lineup = resolveLineup(next.lineup, next.squad, awayPlayerIds(next)).lineup;
          return { state: { ...next, lineup }, reason: `release:${player.id}` };
        });
      }
      break;
    case 'oldBoysDay': {
      if (pendingOldBoysDay(state) || !state.squad.some(p => p.age >= 30)) break;
      const quote = nextWageQuote(state);
      if (quote) add(quote, 'Book grant', 'Expires after the next played League fixture or season end. Final grant uses that week’s wages.', () => ({ state, reason: '' }));
      break;
    }
  }
  return result.sort((a, b) => a.receipt.due - b.receipt.due);
}

export function clubExpenseOptions(state: GameState, cardId: string): ExpenseOption[] {
  return plans(state, cardId).map(plan => plan.option);
}

export function applyClubExpense(state: GameState, cardId: string, key?: string): CardTake | string {
  const card = cardFor(state, cardId);
  if (!state.cardWeek || card?.kind !== 'clubExpense') return 'That option is unavailable in this career.';
  const available = plans(state, cardId);
  if (!available.length) return card.unavailable;
  if (!key) return 'Choose a transaction and confirm the amount.';
  const selected = available.find(plan => plan.option.key === key);
  if (!selected) return 'That quote has changed. Check the price and choose again.';
  const bought = selected.buy();
  if (typeof bought === 'string') return bought;
  const { state: next, joined, built, reason } = bought;
  const expense = selected.receipt;
  if (state.money - next.money !== expense.due) return 'The amount changed. Review this expense again.';
  const history = [...next.cardWeek!.history, { cardId, season: state.season, week: state.week, action: 'play' as const, expense }];
  return {
    state: { ...next, cardWeek: { ...next.cardWeek!, history } },
    ...(joined ? { joined } : {}), ...(built ? { built } : {}),
    money: expense.due ? [{ reason, amount: -expense.due, booked: true }] : [],
    news: [{ kind: 'success', text: `${card.title} · ${expenseSummary(expense)}` }],
  };
}
