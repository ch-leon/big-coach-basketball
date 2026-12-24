// src/data/sponsorCopy.ts — each named sponsor's lines (Stage 3b, #1023,
// docs/specs/club-loop-stage-3b-sponsors.md, On screen): the one-line gag on its
// row of Office ▸ Sponsors, and what News says when its sign goes up. Voice per
// docs/hub/tone.md. Every business is made up.
import type { SponsorId } from './sponsors';

export const SPONSOR_GAGS: Readonly<Record<SponsorId, string>> = {
  dazzasUtes: 'Every ute a bargain. Some of them start.',
  wanderingDimSim: 'Never parked in the same spot twice. Council\'s still looking.',
  noLookPizza: 'Gets it out quick. Not always to the right bloke.',
  shedsFm: 'Three listeners and one of them\'s the coach\'s mum.',
  crackinBacks: 'You\'ll walk out. Eventually.',
  dunksAndDuds: 'Half the shop\'s shoes. The other half\'s regret.',
  boltsAndAll: 'If they don\'t stock it, you didn\'t need it.',
  bigRegs: 'Nobody asked for worms on the singlet. Reg paid anyway.',
};

/** Taking a sign down (#1062): what News, the toast and the confirm say. */
export const SIGN_DOWN_COPY = {
  /** The news itself: "The Buzzer FM sign is down. No hard feelings. Mostly." */
  down: (name: string) => `The ${name} sign is down. No hard feelings. Mostly.`,
  /** The confirm's title. */
  title: (name: string) => `Take the ${name} sign down?`,
  /** What stops, for a sponsor that pays cash and for one that doesn't. */
  stops: (cash: boolean) => cash ? 'Their cash and their perk stop now. It costs nothing to take it down.'
    : 'Their perk stops now. It costs nothing to take it down.',
  /** They can be courted again. */
  back: 'Want them back later? Sit-downs again, from an empty bar.',
  /** Gear they handed over. */
  gear: (item: string) => `The ${item} they handed over stays in the kit bag.`,
  /** A signed sponsor left without a space goes up in its place. */
  slidesIn: (name: string) => `${name} has been waiting for a space. Their sign goes up in its place.`,
  /** The space comes free. */
  frees: 'That frees a space on the board.',
  /** They had no space, so none comes free. */
  noSpace: 'Their sign had no space on the board, so no space comes free.',
  confirm: 'Take it down',
} as const;

export const SPONSOR_SIGNED_LINES: Readonly<Record<SponsorId, string>> = {
  dazzasUtes: 'Dazza\'s sign is up on the back wall. He\'s put the phone number on it twice.',
  wanderingDimSim: 'The Dim Sim\'s sign is up by the gate. The truck has already moved.',
  noLookPizza: 'The pizza sign is up by the locker room. The boys have stopped listening to the dietitian.',
  shedsFm: 'The radio\'s sign is up. They read the frequency out wrong on air.',
  crackinBacks: 'The physio\'s sign is up. It\'s on a bit of a lean, which seems right.',
  dunksAndDuds: 'The sports store\'s sign is up. Half of it is a shoe.',
  boltsAndAll: 'The hardware sign is up. They brought their own bolts. And all.',
  bigRegs: 'Worms on the front of the singlet. Reg teared up at the unveiling.',
};
