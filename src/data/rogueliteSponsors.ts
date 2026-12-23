// #1300. Terms of the match-pick sponsors in the expanded Roguelite deck.
// Their payout uses the club's League match base when the coach signs.
import type { SponsorCardDef } from './cards';

export const ROGUELITE_SPONSORS = {
  cleanSheet: {
    title: 'Clean Sheet', matches: 3, payoutMultiple: 2.5,
    condition: 'Concede zero in one of your next 3 League matches.',
  },
  travellingFans: {
    title: 'Travelling Fans', matches: 2, payoutMultiple: 1.5,
    condition: 'Win one of your next 2 away League matches. Neutral grounds don’t count.',
  },
  packedHill: {
    title: 'Packed Hill', matches: 2, payoutMultiple: 2,
    condition: 'Win your next 2 home League matches. Neutral grounds don’t count.',
  },
  keepThemQuiet: {
    title: 'Keep Them Quiet', matches: 2, payoutMultiple: 1.5,
    condition: 'Concede 12 or fewer in each of your next 2 League matches.',
  },
  acrossThePark: {
    title: 'Across the Park', matches: 3, payoutMultiple: 2,
    condition: 'Get 3 different try scorers in one of your next 3 League matches.',
  },
  benchSpark: {
    title: 'Bench Spark', matches: 3, payoutMultiple: 2,
    condition: 'Get a try off the bench in one of your next 3 League matches.',
  },
  localDerby: {
    title: 'The Local Derby', matches: 1, payoutMultiple: 1.5,
    condition: 'Win your next League derby.',
  },
  steadyHands: {
    title: 'Steady Hands', matches: 3, payoutMultiple: 1.5,
    condition: 'Start the same halfback and five-eighth in your next 3 League matches.',
  },
} as const;

// The Brollys are the existing authored derby rival. With no town selection
// there is no geographic fallback, even if we change divisions.
export const LOCAL_DERBY_RIVAL = 'rival-brollys';
export type RogueliteSponsorId = keyof typeof ROGUELITE_SPONSORS;
export const isRogueliteSponsor = (id: string): id is RogueliteSponsorId =>
  Object.prototype.hasOwnProperty.call(ROGUELITE_SPONSORS, id);

export const ROGUELITE_SPONSOR_CARDS: readonly SponsorCardDef[] =
  (Object.keys(ROGUELITE_SPONSORS) as RogueliteSponsorId[]).map(id => ({
    id, title: ROGUELITE_SPONSORS[id].title, kind: 'sponsor', family: 'Club', type: 'Sponsor', tier: 'common', weight: 3,
  }));

/** Only the pinned calendar and the progress we can't read from its scores. */
export interface SponsorWindow {
  acceptedWeek: number;
  fixtureIds: string[];
  /** Starting halfback then five-eighth from the frozen first team sheet. */
  halves?: [string, string];
  bestScorers?: number;
}
