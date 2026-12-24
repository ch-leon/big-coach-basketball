// src/data/sponsors.ts — the club loop's named sponsors (Stage 3b,
// docs/specs/club-loop-stage-3b-sponsors.md, The list and Quests). Static data
// only: who they are, what unlocks them, what a sit-down costs, what they pay and
// what they give. The rules that read it live in systems/sponsors.ts. The ids are
// saved (#1017) and Stage 4 reads them, so they never change. Playtest defaults:
// #547 owns tuning.
import type { SupporterMilestoneId } from './supporters';
import type { DrillId } from './drills';
import type { GearId } from './gear';

/** The eight sponsors, in the spec's table order. */
export const SPONSOR_IDS = ['dazzasUtes', 'wanderingDimSim', 'noLookPizza', 'shedsFm',
  'crackinBacks', 'dunksAndDuds', 'boltsAndAll', 'bigRegs'] as const;
export type SponsorId = typeof SPONSOR_IDS[number];

/** The three quests, one for each sponsor that wants to see something first. */
export const SPONSOR_QUEST_IDS = ['winDerby', 'outreachDays', 'physioCentre'] as const;
export type SponsorQuestId = typeof SPONSOR_QUEST_IDS[number];

/** What a sponsor wants before it can be approached. A supporter milestone is Stage 2's
 *  (its id and count are copied here from the spec so a sponsor can name it). */
export type SponsorUnlock =
  | { kind: 'board' }
  | { kind: 'supporters'; milestone: SupporterMilestoneId; supporters: number }
  | { kind: 'quest'; quest: SponsorQuestId };

/** When a signed sponsor pays: every played match, home games only, or wins only. */
export type SponsorPayWhen = 'match' | 'home' | 'win';

/** What a signed sponsor with a sign space gives. */
export type SponsorPerk =
  | { kind: 'drillPrice'; drill: DrillId; electrolytes: number }
  | { kind: 'weekly'; currency: 'snags' | 'smarts'; amount: number }
  | { kind: 'winElectrolytes'; amount: number }
  | { kind: 'outreachSupporters'; amount: number }
  | { kind: 'buildDiscount'; percent: number }
  /** The store's perk is its shoes: the item is the sponsor's `gear` (Stage 4, #1014). */
  | { kind: 'boots' };

export interface SponsorDef {
  id: SponsorId;
  name: string;
  /** What kind of business it is. */
  what: string;
  unlock: SponsorUnlock;
  /** The bar: this many sit-downs, each one this many Snags. */
  sitDowns: number;
  price: number;
  /** A percentage of the match's match base, or no cash. */
  pay: { percent: number; when: SponsorPayWhen } | null;
  perk: SponsorPerk;
  /** The gear it hands over when it signs (Stage 4, #1014). The club keeps it whatever happens to the sign. */
  gear?: GearId;
}

export const SPONSORS: Readonly<Record<SponsorId, SponsorDef>> = {
  dazzasUtes: { id: 'dazzasUtes', name: 'Dazza\'s Discount Utes', what: 'Car yard on the hill', unlock: { kind: 'board' },
    sitDowns: 2, price: 15, pay: { percent: 2, when: 'match' }, perk: { kind: 'drillPrice', drill: 'chaseTheUte', electrolytes: 6 } },
  wanderingDimSim: { id: 'wanderingDimSim', name: 'The Wandering Dim Sim', what: 'Food truck', unlock: { kind: 'supporters', milestone: 'regulars', supporters: 1350 },
    sitDowns: 3, price: 20, pay: { percent: 4, when: 'home' }, perk: { kind: 'weekly', currency: 'snags', amount: 2 } },
  noLookPizza: { id: 'noLookPizza', name: 'No-Look Pizza', what: 'Pizza shop', unlock: { kind: 'quest', quest: 'winDerby' },
    sitDowns: 3, price: 20, pay: { percent: 5, when: 'win' }, perk: { kind: 'winElectrolytes', amount: 3 } },
  shedsFm: { id: 'shedsFm', name: 'Buzzer FM', what: 'Local radio', unlock: { kind: 'quest', quest: 'outreachDays' },
    sitDowns: 3, price: 25, pay: null, perk: { kind: 'outreachSupporters', amount: 30 } },
  crackinBacks: { id: 'crackinBacks', name: 'Crackin\' Backs Physio', what: 'Physio clinic', unlock: { kind: 'quest', quest: 'physioCentre' },
    sitDowns: 4, price: 25, pay: { percent: 2, when: 'match' }, perk: { kind: 'drillPrice', drill: 'iceBaths', electrolytes: 4 }, gear: 'strappingTape' },
  dunksAndDuds: { id: 'dunksAndDuds', name: 'Dunks & Duds Sports', what: 'Sports store', unlock: { kind: 'supporters', milestone: 'gotASong', supporters: 1800 },
    sitDowns: 4, price: 30, pay: { percent: 3, when: 'match' }, perk: { kind: 'boots' }, gear: 'sportsStoreSpecials' },
  boltsAndAll: { id: 'boltsAndAll', name: 'Bolts & All Hardware', what: 'Hardware store', unlock: { kind: 'supporters', milestone: 'awayBus', supporters: 2400 },
    sitDowns: 5, price: 40, pay: { percent: 3, when: 'match' }, perk: { kind: 'buildDiscount', percent: 10 } },
  bigRegs: { id: 'bigRegs', name: 'Big Reg\'s Worm Farm', what: 'Front of the singlet', unlock: { kind: 'supporters', milestone: 'wholeTown', supporters: 3000 },
    sitDowns: 6, price: 50, pay: { percent: 6, when: 'match' }, perk: { kind: 'weekly', currency: 'smarts', amount: 3 } },
};

/** The sponsors that can ask for a Long Lunch (#1002): the four longer bars. */
export const LUNCH_SPONSOR_IDS = ['crackinBacks', 'dunksAndDuds', 'boltsAndAll', 'bigRegs'] as const satisfies readonly SponsorId[];

export interface SponsorQuestDef {
  id: SponsorQuestId;
  /** The sponsor it unlocks. */
  sponsor: SponsorId;
  /** What the sponsor wants to see. */
  name: string;
  /** The count that completes it. */
  target: number;
}

export const SPONSOR_QUESTS: Readonly<Record<SponsorQuestId, SponsorQuestDef>> = {
  winDerby: { id: 'winDerby', sponsor: 'noLookPizza', name: 'Win three league or finals matches', target: 3 },
  outreachDays: { id: 'outreachDays', sponsor: 'shedsFm', name: 'Get on the radio\'s good side', target: 3 },
  physioCentre: { id: 'physioCentre', sponsor: 'crackinBacks', name: 'Show them a treatment table', target: 1 },
};

export function sponsorQuestFull(id: SponsorQuestId): number {
  return SPONSOR_QUESTS[id].target;
}

/** What each sponsor's board says beside the court: short, in the arena's pixel capitals. */
export const COURTSIDE_SIGNS: Readonly<Record<SponsorId, string>> = {
  dazzasUtes: 'DAZZA\'S UTES', wanderingDimSim: 'DIM SIMS', noLookPizza: 'NO-LOOK PIZZA', shedsFm: 'BUZZER FM',
  crackinBacks: 'CRACKIN\' BACKS', dunksAndDuds: 'DUNKS N DUDS', boltsAndAll: 'BOLTS N ALL', bigRegs: 'BIG REG\'S',
};

/** Sign spaces by Sponsor Board level: none, then 3, 5 and 8 (decision 1). */
export const SIGN_SPACES: readonly number[] = [0, 3, 5, 8];
