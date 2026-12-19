import { afterEach, beforeAll, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import { acquireSlotWriterSession } from '../../src/core/storage/writerSession';
import { installLocks } from '../helpers/writerLocks';
import { stubLocalStorage } from '../commercial/memStorage';
import { __setStorage, __unlockSaves, importSave, setActiveSlot } from '../../src/core/save';
import { validDeckForWrite } from '../../src/core/saveValidation';
import { getState, loadState, type Fixture, type GameState } from '../../src/core/state';
import { advanceWeek, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks, weekHeld } from '../../src/core/time';
import { newFacility } from '../../src/data/club';
import { CLUB_EXPENSES, contribution } from '../../src/data/clubExpenses';
import { FINANCE_TIERS } from '../../src/data/financeRules';
import { deckCards } from '../../src/data/rogueliteDeck';
import { runMatch } from '../../src/match/league/match';
import { commitment, publishedCap, salaryDemand } from '../../src/systems/cap';
import { cardHandView, cardOfferView, drawOffer, plantCard, playCard, playPickCard, takeCard } from '../../src/systems/cardWeek';
import { clubExpenseOptions } from '../../src/systems/clubExpenses';
import { classifyReason, financeNet } from '../../src/systems/economy';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { signingFee } from '../../src/systems/freeagency';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { expireOldBoysDay, nextWageQuote, pendingOldBoysDay, settleOldBoysDay } from '../../src/systems/oldBoysDay';
import { ownLeague } from '../../src/systems/sponsorFixture';
import { newStaffMember } from '../../src/systems/staff';
import { allowed, weeklyRoguelite } from '../helpers/weeklyRoguelite';

const BASE = FINANCE_TIERS.local.matchBase;
let local: GameState;
beforeAll(async () => { local = await weeklyRoguelite(12); });
afterEach(() => {
  __setStorage(null);
  clearHeldWeek();
  clearTickHooks();
  clearSeasonHooks();
  bus.clear();
});

function play(state: GameState, id: string): GameState {
  const pick = allowed(plantCard(state, id));
  return allowed(playPickCard(pick, 0, cardOfferView(pick).cards[0]!.expenses![0]!.key)).state;
}

function clubFor(id: string): GameState {
  const state = structuredClone(local);
  if (id === 'localTradies') return play(state, 'workingBee');
  if (id === 'coachingClinic') state.staff.push(newStaffMember(state, { attackCoach: 'direct' }, 'Pat'));
  return state;
}

function reload(state: GameState): GameState {
  const loaded = importSave(JSON.stringify(state));
  if (!loaded.ok) throw new Error(loaded.message);
  return loaded.state;
}

it.each(CLUB_EXPENSES)('draws, quotes, confirms and reloads $title only in an eligible career', ({ id, percent }) => {
  const state = clubFor(id);
  const exclude = deckCards(12, 'match').filter(d => d.id !== id).map(d => d.id);
  expect(drawOffer(state, 'match', [], { size: 1, exclude }).offer?.cards).toEqual([{ kind: 'clubExpense', cardId: id }]);
  for (const source of ['founding', 'library', 'decree'] as const)
    expect(deckCards(12, source).some(d => d.id === id)).toBe(false);
  const offered = allowed(plantCard(state, id));
  const face = cardOfferView(offered).cards[0]!;
  expect(face.refusal).toBeNull();
  expect(face.takeRefusal).toBeNull();
  const option = face.expenses![0]!;
  const { normal, otherDiscount, saving, limit, due, targetId } = option;
  expect(limit).toBe(BASE);
  expect(saving).toBe(Math.min(BASE, Math.floor((normal - otherDiscount) * percent / 100)));
  expect(due).toBe(id === 'oldBoysDay' ? 0 : normal - otherDiscount - saving);
  expect(playPickCard(offered, 0)).toEqual(expect.any(String));
  const held = reload(allowed(takeCard(offered, 0)));
  expect(cardHandView(held)[0]!.expenses![0]).toEqual(option);
  expect(playCard(held, 0, 'wrong target')).toEqual(expect.any(String));
  expect(playCard({ ...held, money: held.money - 1 }, 0, option.key)).toEqual(expect.any(String));
  const { state: after, money } = allowed(playCard(held, 0, option.key));
  const immediate = allowed(playPickCard(offered, 0, option.key)).state;
  expect(after.money).toBe(held.money - due);
  expect(immediate.money).toBe(after.money);
  expect(immediate.finance).toEqual(after.finance);
  expect(financeNet(after.finance[0]!) - financeNet(held.finance[0]!)).toBe(due ? -due : 0);
  expect(money).toHaveLength(due ? 1 : 0);
  if (due) {
    expect(money[0]).toMatchObject({ amount: -due, booked: true });
    const line = classifyReason(money[0]!.reason);
    expect(after.finance[0]![line] - held.finance[0]![line]).toBe(-due);
  }
  expect(after.cardWeek!.history.slice(-1)[0]).toMatchObject({ action: 'play', cardId: id,
    expense: { normal, otherDiscount, saving, due, limit, targetId } });
  expect(after.cardWeek!.hand).toEqual([]);
  expect(after.cardWeek!.active).toEqual([]);
  expect(playCard(after, 0, option.key)).toEqual(expect.any(String));
  const saved = reload(after);
  expect(saved.cardWeek).toEqual(after.cardWeek);
  expect(saved.finance).toEqual(after.finance);
  expect(saved.money).toBe(after.money);
  switch (id) {
    case 'workingBee':
      expect(saved.facilities[0]).toMatchObject({ defId: targetId, level: 1, constructionSpend: due });
      expect(saved.rngSeed).not.toBe(state.rngSeed);
      break;
    case 'localTradies':
      expect(saved.facilities[0]).toMatchObject({ id: targetId, level: 2, constructionSpend: state.facilities[0]!.constructionSpend! + due });
      break;
    case 'coachingClinic': expect(saved.playbook.owned).toContain(targetId); break;
    case 'juniorScholarship':
      expect(saved.freeAgents.some(agent => agent.id === targetId)).toBe(false);
      expect(saved.squad.find(p => p.id === targetId)?.deal?.salary).toBe(normal);
      break;
    case 'farewellFund':
      expect(saved.squad.some(p => p.id === targetId)).toBe(false);
      expect(saved.freeAgents.find(p => p.id === targetId)?.departed).toBe(true);
      expect(saved.lineup.starters).not.toContain(targetId);
      break;
    case 'oldBoysDay':
      expect(pendingOldBoysDay(saved)?.expense).toMatchObject({ targetId, status: 'pending' });
      expect(saved.cardWeek!.sponsorDeal).toBeUndefined();
      expect(clubExpenseOptions(saved, id)).toEqual([]);
      break;
  }
  const forged = structuredClone(saved);
  forged.cardWeek!.history.slice(-1)[0]!.expense!.saving++;
  expect(importSave(JSON.stringify(forged)).ok).toBe(false);
  const { roguelite, ...ordinary } = held;
  const { deckVersion: _pin, ...old } = roguelite!;
  for (const excluded of [ordinary, { ...ordinary, roguelite: old }]) {
    expect(clubExpenseOptions(excluded, id)).toEqual([]);
    expect(cardHandView(excluded)).toEqual([]);
    expect(playCard(excluded, 0, option.key)).toEqual(expect.any(String));
    expect(importSave(JSON.stringify(excluded)).ok).toBe(false);
  }
});

it('caps the first build at one match base and needs the blueprint, a plot and the final cash', () => {
  expect(contribution(0, 25, BASE)).toBe(0);
  expect(contribution(19, 25, BASE)).toBe(4);
  const state = clubFor('workingBee');
  const academy = (s: GameState) => clubExpenseOptions(s, 'workingBee').find(o => o.targetId === 'academy');
  expect(academy(state)).toBeUndefined();
  state.unlocks!.facilities.push('academy');
  state.money = 60_000 - BASE;
  expect(academy({ ...state, money: state.money - 1 })).toBeUndefined();
  const chosen = academy(state)!;
  expect(chosen).toMatchObject({ normal: 60_000, saving: BASE, due: state.money });
  const pick = allowed(plantCard(state, 'workingBee'));
  const placed = allowed(playPickCard(pick, 0, chosen.key));
  expect(placed.state.money).toBe(0);
  expect(placed.built).toMatchObject({ defId: 'academy', constructionSpend: state.money });
  const rich = { ...placed.state, money: 1_000_000 };
  expect(academy(rich)).toBeUndefined();
  const upgrade = clubExpenseOptions(rich, 'localTradies')[0]!;
  expect(upgrade.saving).toBe(BASE);
  const final = play(play(rich, 'localTradies'), 'localTradies');
  expect(final.facilities[0]!.level).toBe(3);
  expect(clubExpenseOptions(final, 'localTradies')).toEqual([]);
  expect(plantCard(final, 'localTradies')).toEqual(expect.any(String));
});

it('requires a serving coach with a teachable, unowned set play and enough reputation', () => {
  expect(plantCard(local, 'coachingClinic')).toEqual(expect.any(String));
  const state = clubFor('coachingClinic');
  const pick = allowed(plantCard(state, 'coachingClinic'));
  const chosen = clubExpenseOptions(pick, 'coachingClinic')[0]!;
  expect(chosen.detail).toContain('Pat');
  expect(playPickCard({ ...pick, staff: [] }, 0, chosen.key)).toEqual(expect.any(String));
  const bought = allowed(playPickCard(pick, 0, chosen.key)).state;
  expect(clubExpenseOptions(bought, 'coachingClinic').some(o => o.targetId === chosen.targetId)).toBe(false);
  state.staff = [newStaffMember(state, { attackCoach: 'razzle' }, 'Ron')];
  state.reputation = 0;
  expect(clubExpenseOptions(state, 'coachingClinic')).toEqual([]);
});

it('stacks a Scholarship after existing discounts, rechecking age, funds and the full salary cap', () => {
  const state = clubFor('juniorScholarship');
  const id = clubExpenseOptions(state, 'juniorScholarship')[0]!.targetId;
  const agent = state.freeAgents.find(p => p.id === id)!;
  agent.age = 21;
  state.facilities = [newFacility(state.rngSeed, 'scoutOffice', 1, 13, 2, 30_000).facility];
  const salary = salaryDemand(agent);
  const fee = signingFee(state, agent);
  expect(fee).toBeLessThan(salary);
  state.money = fee - Math.floor(fee / 2);
  const pick = allowed(plantCard(state, 'juniorScholarship'));
  const option = clubExpenseOptions(pick, 'juniorScholarship').find(o => o.targetId === id)!;
  expect(option).toMatchObject({ normal: salary, otherDiscount: salary - fee, saving: Math.floor(fee / 2), due: state.money });
  const after = allowed(playPickCard(pick, 0, option.key)).state;
  expect(after.money).toBe(0);
  expect(commitment(after.squad, state.season) - commitment(state.squad, state.season)).toBe(salary);
  agent.age = 22;
  expect(playPickCard(pick, 0, option.key)).toEqual(expect.any(String));
  agent.age = 21;
  state.squad[0]!.deal!.salary = publishedCap(state.capAccount);
  expect(clubExpenseOptions(pick, 'juniorScholarship')).toEqual([]);
  expect(playPickCard(pick, 0, option.key)).toEqual(expect.any(String));
});

it('blocks farewell at 29, with a protected, emergency or free exit, and with too few players', () => {
  const state = clubFor('farewellFund');
  const veteran = state.squad.find(player => player.age >= 30)!;
  for (const player of state.squad) player.age = player === veteran ? 30 : 29;
  const pick = allowed(plantCard(state, 'farewellFund'));
  const key = clubExpenseOptions(pick, 'farewellFund')[0]!.key;
  for (const changed of [{ age: 29 }, { emergencyDealEndSeason: state.season }, { deal: { ...veteran.deal!, salary: 0 } }]) {
    const squad = state.squad.map(p => p === veteran ? { ...p, ...changed } : p);
    expect(playPickCard({ ...pick, squad }, 0, key)).toEqual(expect.any(String));
  }
  const nine = [veteran, ...state.squad.filter(p => p !== veteran).slice(0, 8)];
  expect(playPickCard({ ...pick, squad: nine }, 0, key)).toEqual(expect.any(String));
  state.capAccount.protectedIds = [veteran.id];
  expect(playPickCard(pick, 0, key)).toEqual(expect.any(String));
  expect(pick.cardWeek!.offers).toHaveLength(1);
});

it('settles the reloaded wage grant once, through a played fixture and the frozen nine', { timeout: 30_000 }, async () => {
  installLocks();
  await acquireSlotWriterSession(1, null);
  __setStorage(stubLocalStorage());
  __unlockSaves();
  setActiveSlot(1);
  const pending = reload(play(local, 'oldBoysDay'));
  const quote = pendingOldBoysDay(pending)!.expense!;
  loadState(pending);
  registerFixturesSystem();
  registerPlayerMatchSystem();
  const payments: number[] = [];
  bus.on('money:changed', event => { if (event.reason === 'Old Boys’ Day wage grant') payments.push(event.delta); });
  advanceWeeks(quote.fixtureSlot! - pending.week);
  const kickoff = () => {
    let started: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
    const off = bus.on('match:started', match => { started = match; });
    advanceWeek();
    off();
    if (!started || !weekHeld()) throw new Error('Expected a watched League match');
    return started;
  };
  const checkpoint = getState();
  const first = kickoff();
  expect(first.live.onProgress?.([], 5, [])).toBe(true);
  clearHeldWeek();
  loadState(reload(checkpoint));
  const resumed = kickoff();
  expect(resumed.live.resumeAt).toBe(5);
  expect([resumed.home, resumed.away]).toEqual([first.home, first.away]);
  const result = runMatch(resumed.home, resumed.away, resumed.live);
  bus.emit('match:finished', { fixture: resumed.fixture, result });
  bus.emit('match:finished', { fixture: resumed.fixture, result });
  expect(weekHeld()).toBe(false);
  const after = getState();
  expect(after.week).toBe(quote.fixtureSlot! + 1);
  const receipt = after.cardWeek!.history.find(entry => entry.cardId === 'oldBoysDay' && entry.expense)?.expense!;
  expect(receipt.status).toBe('granted');
  expect(receipt.label).toContain('started');
  expect(payments).toEqual([receipt.saving]);
  expect(after.finance[0]!.wages - pending.finance[0]!.wages).toBe(receipt.saving);
  expect(pendingOldBoysDay(reload(after))).toBeUndefined();
  expect(financeNet(after.finance[0]!) - financeNet(pending.finance[0]!)).toBe(after.money - pending.money);
});

it('ignores a walkover and other competitions, expires unpaid, and never rewards a bench veteran', () => {
  const pending = play(clubFor('oldBoysDay'), 'oldBoysDay');
  const booked = pendingOldBoysDay(pending)!.expense!;
  const league = ownLeague(pending)!;
  const first = league.fixtures.find(f => f.id === booked.targetId)!;
  first.status = 'completed';
  first.result = { decider: 'forfeit', homeScore: 0, awayScore: 0, winnerId: first.homeId };
  const veteran = pending.squad.find(p => p.age >= 30)!;
  const starters = pending.squad.filter(p => p !== veteran);
  for (const p of starters) p.age = 29;
  const forfeit = { ...pending, week: first.slot! };
  expect(settleOldBoysDay(forfeit, { ...first, competitionId: league.id }, [veteran.id])).toBe(forfeit);
  const next = league.fixtures.find(f => f.id === nextWageQuote(forfeit)!.targetId)!;
  expect(next.id).not.toBe(booked.targetId);
  const expired = expireOldBoysDay(forfeit);
  expect(expired.cardWeek!.history.slice(-1)[0]!.expense).toMatchObject({ status: 'expired', saving: 0 });
  expect(expired.money).toBe(pending.money);
  next.status = 'completed';
  next.result = { decider: 'score', homeScore: 8, awayScore: 0, winnerId: next.homeId };
  const state = { ...pending, week: next.slot! };
  const fixture: Fixture = { ...next, competitionId: league.id };
  expect(settleOldBoysDay(state, { ...fixture, competitionId: 'other' }, [veteran.id])).toBe(state);
  const missed = settleOldBoysDay(state, fixture, starters.map(p => p.id));
  expect(missed.cardWeek!.history.slice(-1)[0]!.expense).toMatchObject({ targetId: next.id, status: 'missed', saving: 0 });
  expect(missed.money).toBe(state.money);
  expect(settleOldBoysDay(missed, fixture, [veteran.id])).toBe(missed);
  const won = settleOldBoysDay(state, fixture, [veteran.id]);
  expect(won.money - state.money).toBe(booked.saving);
  expect(settleOldBoysDay(won, fixture, [veteran.id])).toBe(won);
  const { roguelite: _, ...ordinary } = state;
  expect(settleOldBoysDay(ordinary, fixture, [veteran.id])).toBe(ordinary);
});

it('rechecks this week’s discounted wages and rejects forged promises, duplicates and skipped matches', () => {
  const state = clubFor('oldBoysDay');
  state.cardWeek!.decree = { id: 'tightShip', season: state.season };
  state.cardWeek!.active.push({ kind: 'decree', cardId: 'tightShip', season: state.season, week: state.week, level: 1 });
  const booked = reload(play(state, 'oldBoysDay'));
  const pending = pendingOldBoysDay(booked)!;
  const receipt = pending.expense!;
  expect(receipt.otherDiscount).toBe(Math.round(receipt.normal * 0.05));
  expect(receipt.saving).toBe(Math.floor((receipt.normal - receipt.otherDiscount) / 4));
  const duplicate = structuredClone(booked);
  duplicate.cardWeek!.history.push(pending);
  expect(importSave(JSON.stringify(duplicate)).ok).toBe(false);
  const later = nextWageQuote({ ...booked, week: receipt.fixtureSlot! + 1 })!;
  expect(later.targetId).not.toBe(receipt.targetId);
  const skipped = structuredClone(booked);
  pendingOldBoysDay(skipped)!.expense = later;
  expect(importSave(JSON.stringify(skipped)).ok).toBe(false);
  expect(validDeckForWrite(booked)).toBe(true);
  expect(validDeckForWrite(duplicate)).toBe(false);
  expect(validDeckForWrite(skipped)).toBe(false);
  const changed = structuredClone(booked);
  changed.staff.push(newStaffMember(changed, { attackCoach: 'width' }, 'Phil'));
  const billed = nextWageQuote(changed)!;
  expect(billed.normal).toBeGreaterThan(receipt.normal);
  const league = ownLeague(changed)!;
  const game = league.fixtures.find(f => f.id === billed.targetId)!;
  game.status = 'completed';
  game.result = { decider: 'score', homeScore: 6, awayScore: 0, winnerId: game.homeId };
  const veteran = changed.squad.find(p => p.age >= 30)!;
  const settled = settleOldBoysDay({ ...changed, week: game.slot! }, game, [veteran.id]);
  expect(settled.money - changed.money).toBe(billed.saving);
  expect(settled.finance[0]!.wages - changed.finance[0]!.wages).toBe(billed.saving);
});
