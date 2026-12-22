import type { CardBase } from './cards';

export type ClubExpenseId = 'workingBee' | 'localTradies' | 'coachingClinic' | 'juniorScholarship' | 'farewellFund' | 'oldBoysDay';

export interface ClubExpenseCardDef extends CardBase {
  id: ClubExpenseId;
  kind: 'clubExpense';
  percent: number;
  effect: string;
  unavailable: string;
}

export const CLUB_EXPENSES: readonly ClubExpenseCardDef[] = ([
  { id: 'workingBee', title: 'Working Bee', percent: 25, effect: 'off one new building. Blueprint rules still apply.',
    unavailable: 'You need an unlocked, unbuilt facility, a clear plot and cash for your share.' },
  { id: 'localTradies', title: 'Local Tradies', percent: 20, effect: 'off one facility upgrade.',
    unavailable: 'You need a level 1 or 2 facility and cash for your share.' },
  { id: 'coachingClinic', title: 'Coaching Clinic', percent: 50, effect: 'off one play your current attack coach teaches.',
    unavailable: 'Your attack coach must be able to teach you a new play you can afford.' },
  { id: 'juniorScholarship', title: 'Junior Scholarship', percent: 50, effect: 'off one signing fee at 21 or under. Full salary on the cap.',
    unavailable: 'You need a listed player aged 21 or under, squad and cap room, and cash for your share.' },
  { id: 'farewellFund', title: 'Farewell Fund', percent: 30, effect: 'off one release payout at 30+. Keep at least nine players.',
    unavailable: 'You need a releasable player aged 30+, nine others and cash for your share.' },
  { id: 'oldBoysDay', title: 'Old Boys’ Day', percent: 25, effect: 'of a week’s wages if a 30+ player starts your next played League match.',
    unavailable: 'You need a player aged 30+ and a League match left this season. One grant at a time.' },
] satisfies Pick<ClubExpenseCardDef, 'id' | 'title' | 'percent' | 'effect' | 'unavailable'>[]).map(def => ({
  ...def, kind: 'clubExpense', family: 'Club', type: 'Club expense', tier: 'common', weight: 3,
  effect: `${def.percent}% ${def.effect}`,
}));

/** Stored with the corresponding play in the card history. A pending wage
 * grant is a quote only. The actual starters and bill settle that row once. */
export interface ExpenseReceipt {
  status: 'spent' | 'pending' | 'granted' | 'missed' | 'expired';
  targetId: string;
  label: string;
  normal: number;
  otherDiscount: number;
  limit: number;
  saving: number;
  due: number;
  fixtureSlot?: number;
}

export function contribution(net: number, percent: number, limit: number): number {
  return Math.max(0, Math.min(net, limit, Math.floor(net * percent / 100)));
}
