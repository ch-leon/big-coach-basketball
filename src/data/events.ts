// src/data/events.ts — the random events deck (GitHub #75). Pure data: each card
// says when it can turn up, who it is about and what each choice does. The rules
// that draw, resolve and expire cards live in src/systems/events.ts. No Phaser,
// no store.
//
// Text placeholders: {player} = the card's subject (a squad player, or a rival's
// player for 'rivalStar'), {club} = the player's club name; rival-player cards
// also have {rival}, {ovr}, {position} and {fee}. A chance that picks its own
// player fills {player} with him. Money is in dollars; morale and reputation
// in points.
//
// The weekly draw deals WEEKLY_CARDS, the basketball deck in src/match/hoops/words/
// (docs/specs/basketball-event-cards.md). The cards written in this file come up only
// as a mini mission's invitation or at season's end; the rest are kept so one already
// waiting in a save is answered as written.
import type { TraitId } from './traits';
import { activePack } from '../content';
import { HOOPS_EVENT_CARDS } from '../match/hoops/words/events';
import type { CardText } from '../content/pack';
import type { OutreachDayId } from './outreach';
import type { SponsorId } from './sponsors';

/** Where a ban came from. #328's Club Lawyer will tell these apart. */
export type BanSource = 'event' | 'trip' | 'judiciary';
export type SponsorFollowUpId = 'sponsorJitters' | 'baliHangover';

/** A certain effect. "The player" is the card's subject, or the player a chance picked. */
export type ImmediateEffect =
  | { kind: 'money'; amount: number }
  | { kind: 'reputation'; amount: number }
  | { kind: 'squadMorale'; amount: number; exceptSubject?: true }
  | { kind: 'playerMorale'; amount: number }
  /** Legacy saved modifiers may still change the weekly wage estimate. */
  | { kind: 'playerWage'; pct: number }
  | { kind: 'trainingXp'; amount: number; group: 'squad' | 'under21' }
  /** Adds the trait at level I, or raises it one level (never above III). */
  | { kind: 'playerTrait'; trait: TraitId }
  /** Sign the card's rival-player subject for the fee quoted on the card (#74). */
  | { kind: 'signSubject' }
  /** Unavailable for this many weeks (or a rolled inclusive range). Not an injury. */
  | { kind: 'suspend'; weeks: number | readonly [number, number]; source: BanSource }
  /** The board's patience, clamped to 0..MAX. A season review still does the sacking. */
  | { kind: 'boardPatience'; amount: number }
  /** Keep an incident marker for older saved careers. */
  | { kind: 'flag'; id: string }
  | { kind: 'sponsorFollowUp'; cardId: SponsorFollowUpId; incident: string }
  /** No crowd at the fixture this card was drawn for. */
  | { kind: 'closeGates' };

/** What a temporary modifier may fire. A ban is not one of these. */
export type ModifierEffect = Exclude<ImmediateEffect, { kind: 'suspend' | 'boardPatience' | 'flag' | 'closeGates' | 'sponsorFollowUp' }>;

/** A roll on the events deck's own rng. `risk` is halved while a Welfare Manager is hired. */
export interface ChanceEffect {
  kind: 'chance';
  /** Probability in 0..1 before the Welfare Manager. */
  p: number;
  /** The Welfare Manager halves this (#324, #325). */
  risk?: boolean;
  /** Who it lands on. 'incident' weighs hotheads and low morale, and can be a star. */
  pick?: 'incident';
  hit: ImmediateEffect[];
  /** One line is posted when it hits. {player} is who it landed on. */
  hitNews: readonly string[];
  /** Posted when it doesn't. */
  missNews?: string;
}

/** One thing a choice does. Effects on "the player" target the card's subject. */
export type EventEffect =
  | ImmediateEffect
  /** A temporary modifier: `effects` fire on each matching week for `weeks` weeks. */
  | { kind: 'modifier'; label: string; trigger: ModifierTrigger; weeks: number; effects: ModifierEffect[] }
  | ChanceEffect;

/** When a modifier's effects fire: every week, or only on a week the club wins / loses. */
export type ModifierTrigger = 'weekly' | 'win' | 'loss';

export interface EventChoice {
  /** Button label, short enough for a phone. */
  label: string;
  effects: EventEffect[];
  /** News line once chosen (placeholders allowed). */
  outcome: string;
}

/** Which squad player a card is about. Cards with a subject skip when nobody fits. */
export type SubjectRule =
  | 'star'       // the best fit player by overall
  | 'youngster'  // the youngest fit player aged 21 or under
  | 'workhorseTrainee' // the youngest fit player aged 21 or under who can improve Workhorse
  | 'veteran'    // the oldest fit player aged 30 or over
  | 'unhappy'    // the lowest-morale fit player, if under 45
  | 'any'        // any fit player (seeded pick)
  | 'rivalStar'; // a rival club's best player, if they'd walk into your side (#74)

/** Conditions for a card to be drawn. Every listed condition must hold. */
export interface EventConditions {
  /**
   * Inclusive season-week range on the Classic calendar (AU regular season is
   * 1–24, finals 25–27). A League career maps that scale onto its 25-week year,
   * so 1–4 stays the pre-season block and 1–24 stays outside the finals.
   */
  weeks?: [number, number];
  /** Inclusive reputation range. */
  reputation?: [number, number];
  minMoney?: number;
  minFacilities?: number;
  /** The club must have a match next week (and, if set, at home / away). */
  nextMatch?: 'any' | 'home' | 'away';
  /**
   * 'rollover' cards are offered by the season hook, once, and never by the
   * weekly draw. Unanswered, the default is taken before that week's match.
   * 'followUp' cards are offered by the choice that caused the incident.
   */
  offer?: 'rollover' | 'followUp';
}

export interface EventCardDef {
  id: string;
  title: string;
  text: string;
  /** Relative draw weight among the eligible cards. */
  weight: number;
  /** Weeks before this card can be drawn again. */
  cooldown: number;
  when?: EventConditions;
  subject?: SubjectRule;
  choices: EventChoice[];
  /** Index into `choices` taken if the card is left unanswered. */
  defaultChoice: number;
  /**
   * Stage 2 (#988): the coach books this as an outreach day instead, so a club loop
   * career never draws it. The card and its id stay, so one already waiting in a save
   * is answered as written.
   */
  bookedAsOutreach?: OutreachDayId;
  /**
   * Stage 3b (#1024): the coach signs this business as a named sponsor instead, so a
   * club loop career never draws it. The card and its id stay, so one already waiting
   * in a save is answered as written, and a payment already running finishes its weeks.
   */
  signedAsSponsor?: SponsorId;
}

/** The club game's first deck. Order is irrelevant; ids must be unique and stable (saves keep them). */
const makeDeck = (TRIP = activePack().events.trip): readonly EventCardDef[] => [
  {
    id: 'billboardSponsor',
    title: 'Car yard on the hill',
    text: 'The local car yard has $5,000 for {club} if we give it a billboard on the hill. Reckons it\'ll get a better view than the paying members.',
    weight: 10, cooldown: 20, signedAsSponsor: 'dazzasUtes',
    choices: [
      { label: 'Take the $5k', effects: [{ kind: 'money', amount: 5_000 }, { kind: 'reputation', amount: -1 }], outcome: 'The cheque cleared. The regulars can now see every used ute and one corner of the court.' },
      { label: 'Keep the view', effects: [{ kind: 'reputation', amount: 3 }], outcome: 'The hill kept its view. The regulars brought a banner thanking the club for putting up nothing.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'starPayRise',
    title: 'The star wants a bonus',
    text: '{player} wants a $3,000 bonus for carrying the side. He\'s brought a highlights reel to the meeting. It has credits.',
    weight: 8, cooldown: 30, subject: 'star',
    choices: [
      { label: 'Pay the bonus', effects: [{ kind: 'money', amount: -3_000 }, { kind: 'playerMorale', amount: 15 }], outcome: '{player} got his bonus. For once he left before the credits.' },
      { label: 'Hold firm', effects: [{ kind: 'playerMorale', amount: -7 }], outcome: '{player} left with his reel and the same deal. We heard the soundtrack through the wall.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'tvFeature',
    title: 'Cameras in the locker room',
    text: 'A TV crew wants in this week. Win and we\'re on the highlights. Lose and we\'re still on the highlights.',
    weight: 8, cooldown: 12, when: { nextMatch: 'any', weeks: [1, 24] },
    choices: [
      {
        label: 'Let the crew in',
        effects: [
          { kind: 'modifier', label: 'The dunk replay got a second run on the bulletin', trigger: 'win', weeks: 1, effects: [{ kind: 'reputation', amount: 4 }] },
          { kind: 'modifier', label: 'Our warm-up did a lot of work in the highlights', trigger: 'loss', weeks: 1, effects: [{ kind: 'reputation', amount: -1 }] },
        ],
        outcome: 'The cameras are in. Even the tape jobs are getting close-ups.',
      },
      { label: 'Keep the doors shut', effects: [], outcome: 'The TV crew packed up. The locker room is ours this week.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'fanDay',
    title: 'Put the snags on',
    text: 'The supporters want an open training day. A proper sizzle costs $5,000. The boys can sign singlets at the door for free.',
    weight: 8, cooldown: 16, when: { minMoney: 5_000 }, bookedAsOutreach: 'sausageSizzle',
    choices: [
      { label: 'Fire up the barbecue', effects: [{ kind: 'money', amount: -5_000 }, { kind: 'squadMorale', amount: 6 }, { kind: 'reputation', amount: 4 }], outcome: 'Fan day was a hit. The big men went through the onions before we opened the gates.' },
      { label: 'Sign singlets at the door', effects: [{ kind: 'squadMorale', amount: 2 }, { kind: 'reputation', amount: 1 }], outcome: 'The boys signed every singlet in the queue. The last one was a rival strip. Nobody wanted to be first.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'charityGala',
    title: 'A night for the hospital',
    text: 'The children\'s hospital wants {player} to speak at its gala. It clashes with the last practice. A signed singlet would go down well too.',
    weight: 6, cooldown: 20, subject: 'any',
    choices: [
      { label: 'Send him along', effects: [{ kind: 'playerMorale', amount: 5 }, { kind: 'reputation', amount: 3 }], outcome: '{player} had the whole room with him. The MC flashed the two-minute sign and he asked for overtime.' },
      { label: 'Send a signed singlet', effects: [{ kind: 'squadMorale', amount: 4 }, { kind: 'reputation', amount: 1 }], outcome: 'The whole squad signed a singlet before practice. The hospital asked what the big men had written. So did the big men.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'homesick',
    title: 'A long way from home',
    text: '{player} misses home and he\'s barely sleeping. $2,000 gets his family here for a week.',
    weight: 6, cooldown: 20, subject: 'youngster',
    choices: [
      { label: 'Book the flights', effects: [{ kind: 'money', amount: -2_000 }, { kind: 'playerMorale', amount: 15 }], outcome: '{player} came back smiling. His mum sent leftovers for him and, by the look of it, the entire bench.' },
      { label: 'Set up a regular call', effects: [{ kind: 'playerMorale', amount: 6 }], outcome: '{player} called home after training. His family wanted the whole match report, including the bits the coach left out.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'veteranMentor',
    title: 'The old head offers a hand',
    text: '{player} can run extra sessions for the young fellas for $3,000, or give the whole side a team talk on the court.',
    weight: 5, cooldown: 24, subject: 'veteran', when: { minMoney: 3_000 },
    choices: [
      { label: 'Back the extras', effects: [{ kind: 'money', amount: -3_000 }, { kind: 'trainingXp', group: 'under21', amount: 20 }, { kind: 'playerMorale', amount: 5 }], outcome: '{player} ran out of magnets halfway through the session. The young fellas can now run a block play using meat-tray tickets.' },
      { label: 'Give him the team talk', effects: [{ kind: 'squadMorale', amount: 4 }], outcome: '{player} told his old finals story. This time he gave it a new ending. The boys were listening.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'preseasonCamp',
    title: 'Pre-season by the beach',
    text: 'A beach place wants $7,000 for a proper block of training. Or run a shorter camp at our gym and save the bus fare.',
    weight: 8, cooldown: 27, when: { weeks: [1, 4] },
    choices: [
      { label: 'Book the beach camp', effects: [{ kind: 'money', amount: -7_000 }, { kind: 'trainingXp', group: 'squad', amount: 20 }, { kind: 'squadMorale', amount: 6 }], outcome: 'The boys ran the dunes all week. The stairs back to the bus were the first thing to beat the big men.' },
      { label: 'Train at our gym', effects: [{ kind: 'trainingXp', group: 'squad', amount: 8 }, { kind: 'squadMorale', amount: 3 }], outcome: 'Same old line sprints. The coach put a beach towel on the ring to make it official.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'radioGaffe',
    title: 'A spray before breakfast',
    text: '{player} called in to give the traffic report and gave the refs a serve. The station wants an apology before the next bulletin.',
    weight: 6, cooldown: 20, subject: 'any',
    choices: [
      { label: 'Player reads the apology', effects: [{ kind: 'playerMorale', amount: -4 }, { kind: 'reputation', amount: 1 }], outcome: '{player} read the apology straight. There was a long pause where he\'d crossed out “having said that”.' },
      { label: 'Coach takes the mic', effects: [{ kind: 'playerMorale', amount: 8 }, { kind: 'reputation', amount: -1 }, { kind: 'sponsorFollowUp', cardId: 'sponsorJitters', incident: 'the breakfast-radio apology' }], outcome: 'The coach took the heat. The station finally got to the traffic, which had cleared while we were on air.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'merchDeal',
    title: 'Singlets for sale',
    text: 'A merch mob wants the {club} singlet. Take $7,000 now or $900 a week for 12 weeks. The eighth payment puts the royalties ahead.',
    weight: 6, cooldown: 40, when: { reputation: [30, 100] },
    choices: [
      { label: 'Bank $7k now', effects: [{ kind: 'money', amount: 7_000 }], outcome: 'The $7,000 landed before the first singlet. A centre has already asked about an extra size.' },
      { label: 'Take $900 a week', effects: [{ kind: 'modifier', label: 'Merch royalties', trigger: 'weekly', weeks: 12, effects: [{ kind: 'money', amount: 900 }] }], outcome: 'The club took the royalties. The merch mob sold out of medium at the first two names on the team sheet.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'stormDamage',
    title: 'The storm got in',
    text: 'The kit room roof went in the storm. There\'s a dry patch under the light fitting. A proper roof is $6,000.',
    weight: 5, cooldown: 30, when: { minFacilities: 1 },
    choices: [
      { label: 'Put a roof on it', effects: [{ kind: 'money', amount: -6_000 }, { kind: 'squadMorale', amount: 5 }, { kind: 'reputation', amount: 2 }], outcome: 'The gear came out dry for the open session. The boys finally stopped warming up with one foot in a bucket.' },
      { label: 'Throw a tarp over it', effects: [{ kind: 'squadMorale', amount: -3 }], outcome: 'The tarp held. It\'s now the only part of the kit room with its own guy ropes and a team talk.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'councilClinics',
    title: 'Juniors on the court',
    text: 'Council\'s offering $3,000 for the boys to run junior clinics. It\'s on their day off.',
    weight: 6, cooldown: 24, bookedAsOutreach: 'chaosHour',
    choices: [
      { label: 'Coach the kids', effects: [{ kind: 'money', amount: 3_000 }, { kind: 'squadMorale', amount: -3 }, { kind: 'reputation', amount: 1 }], outcome: 'The juniors wanted another game. The boys wanted a sit-down. One of the juniors asked if they could sub the boys off.' },
      { label: 'Keep the day off', effects: [{ kind: 'squadMorale', amount: 4 }], outcome: 'The boys got a day off. One of them rang to ask if he needed to be in early for it.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'specialistCoach',
    title: 'A week with the fitness guru',
    text: 'A big-name conditioning coach is in town. He\'ll give {player} a week of one-on-one work for $8,000.',
    weight: 4, cooldown: 40, subject: 'workhorseTrainee', when: { minMoney: 8_000 },
    choices: [
      { label: 'Book the coach', effects: [{ kind: 'money', amount: -8_000 }, { kind: 'playerTrait', trait: 'workhorse' }], outcome: 'The guru packed up. {player} was still jogging while he read the invoice.' },
      { label: 'Save the cash', effects: [], outcome: 'The club passed on the fitness guru. The regular whistle will do.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'shortsSponsor',
    title: 'Pizza on the shorts',
    text: 'A pizza chain wants its logo on the shorts. Win any of the next four matches and it pays $2,000 a win. The members reckon plain shorts are the last bit of the strip they recognise.',
    weight: 7, cooldown: 20, when: { weeks: [1, 20] }, signedAsSponsor: 'noLookPizza',
    choices: [
      { label: 'Wear the logo', effects: [{ kind: 'modifier', label: 'Pizza win bonus', trigger: 'win', weeks: 4, effects: [{ kind: 'money', amount: 2_000 }] }], outcome: 'The pizza logo\'s on the shorts. The big men have started calling left and right Supreme and Hawaiian.' },
      { label: 'Keep the shorts plain', effects: [{ kind: 'reputation', amount: 2 }], outcome: 'The members cheered when the old shorts came out. They still booed the first air ball.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'unhappyTalk',
    title: 'A word in the locker room',
    text: '{player} is still sitting in the locker room after training. He wants a proper chat. The seniors are already out setting up the next drill.',
    weight: 7, cooldown: 12, subject: 'unhappy',
    choices: [
      { label: 'Hear him out yourself', effects: [{ kind: 'playerMorale', amount: 12 }, { kind: 'squadMorale', amount: -3, exceptSubject: true }], outcome: '{player} finally got it off his chest. By the time we got out, the rest of the boys had packed up the cones twice.' },
      { label: 'Ask a senior to check in', effects: [{ kind: 'playerMorale', amount: 5 }], outcome: 'A senior sat down with {player}. Turns out they\'d been stewing over the same thing.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'foodTruck',
    title: 'A feed by the gate',
    text: 'A food truck wants a spot at home games. It\'ll pay $250 a week for 8 weeks. The canteen\'s already heard.',
    weight: 6, cooldown: 30, when: { nextMatch: 'home' }, signedAsSponsor: 'wanderingDimSim',
    choices: [
      { label: 'Give it a spot', effects: [{ kind: 'modifier', label: 'Food truck rent', trigger: 'weekly', weeks: 8, effects: [{ kind: 'money', amount: 250 }] }], outcome: 'Match day has a food truck. That\'s $250 a week for 8 weeks.' },
      { label: 'Back the canteen', effects: [{ kind: 'squadMorale', amount: 2 }, { kind: 'reputation', amount: 2 }], outcome: 'The club canteen kept the trade. They put up a new menu. Same gear, bigger chalk.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'rivalUnsettled',
    title: 'A rival wants out',
    text: '{player}, a {ovr}-rated {position}, wants out of {rival}. A {fee} signing fee gets him to {club}.',
    weight: 6, cooldown: 30, subject: 'rivalStar', when: { weeks: [1, 24] },
    choices: [
      { label: 'Bring him over', effects: [{ kind: 'signSubject' }], outcome: '{player} has swapped {rival} colours for {club}. That\'ll get a run in both group chats.' },
      { label: 'Leave him there', effects: [], outcome: '{player} is still in {rival} colours. For now.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'nightOut',
    title: 'Karaoke before tip-off',
    text: '{player} booked the boys an early karaoke slot. He\'s promised to be out by curfew. The bar has just offered him another song.',
    weight: 5, cooldown: 18, subject: 'star', when: { nextMatch: 'any' },
    choices: [
      { label: 'Sing in the locker room', effects: [{ kind: 'playerMorale', amount: 8 }, { kind: 'squadMorale', amount: 2, exceptSubject: true }], outcome: '{player} sang into a strapping-tape roll. The boys held up a phone torch when he got to the chorus.' },
      {
        label: 'Keep the early booking',
        effects: [
          { kind: 'squadMorale', amount: 6 },
          { kind: 'reputation', amount: 2 },
          {
            kind: 'chance', p: 0.15, risk: true,
            hit: [{ kind: 'suspend', weeks: 1, source: 'event' }],
            hitNews: ['{player} stayed for the encore and missed curfew. His excuse was “the key change took longer than expected.”'],
            missNews: '{player} made curfew. The borrowed hat stayed on for the whole song and got most of the applause.',
          },
        ],
        outcome: 'The boys did one song each. The local paper ran a photo of their biggest centre singing into the wrong end of the mic.',
      },
    ],
    defaultChoice: 0,
  },
  {
    id: 'pressSpray',
    title: 'A fight over the tongs',
    text: 'The coach across town told breakfast radio our captain couldn\'t run a sausage sizzle. The canteen crew wants to know if he takes onions.',
    weight: 4, cooldown: 16,
    choices: [
      { label: 'Send him a snag', effects: [{ kind: 'reputation', amount: 2 }], outcome: 'The captain dropped a snag off at the station. The host ate the evidence before the traffic.' },
      {
        label: 'Go on the radio',
        effects: [
          { kind: 'squadMorale', amount: 7 },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'boardPatience', amount: -1 }],
            hitNews: ['The other coach rang back. By the third ad break the board was trying to get both of them off the air.'],
            missNews: 'The host asked who turns the sausages. “The side that can finish a layup,” said the captain.',
          },
        ],
        outcome: 'The captain offered the other coach a trial on the tongs. The locker room is still laughing.',
      },
    ],
    defaultChoice: 0,
  },
  {
    id: 'sponsorJitters',
    title: 'The sponsor\'s on the phone',
    text: '{sponsor} heard about {incident}. The owner wants a call and a good reason to visit the ground this weekend.',
    weight: 4, cooldown: 20, when: { offer: 'followUp' },
    choices: [
      { label: 'Ring them back', effects: [{ kind: 'reputation', amount: 1 }], outcome: '{sponsor} took the call. Mick made his whole apology without giving out the traffic.' },
      { label: 'Host the juniors', effects: [{ kind: 'money', amount: -2_000 }, { kind: 'reputation', amount: 3 }], outcome: '{sponsor} brought the juniors down. One of the kids asked if the radio bloke could come on at point guard.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'matchDayStorm',
    title: 'Bring your gumboots',
    text: '{fixture}. The roof has passed inspection. The car park has ducks in it. Chip in for refunds to play behind closed gates.',
    weight: 5, cooldown: 20, when: { nextMatch: 'any' },
    choices: [
      { label: 'Open the gates', effects: [{ kind: 'squadMorale', amount: -3 }, { kind: 'reputation', amount: 1 }], outcome: 'The diehards waded in. They stayed for the whole game and asked for a boat ramp on the way out.' },
      { label: 'Chip in for refunds', effects: [{ kind: 'closeGates' }, { kind: 'money', amount: -4_000 }, { kind: 'squadMorale', amount: 2 }, { kind: 'reputation', amount: 3 }], outcome: 'The club put $4,000 towards refunds. The treasurer asked if the ducks counted as walk-ups.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'captainFuming',
    title: 'The bin was set',
    text: '{player} has recreated last week\'s charge call with two cones and a wheelie bin. The local paper wants to film it.',
    weight: 5, cooldown: 18, subject: 'star', when: { nextMatch: 'any' },
    choices: [
      { label: 'Keep it in the locker room', effects: [{ kind: 'playerMorale', amount: 10 }], outcome: '{player} made his case in the locker room. The bin was benched by the door. He finally got on with training.' },
      {
        label: 'Film the replay',
        effects: [
          { kind: 'squadMorale', amount: 7 },
          { kind: 'reputation', amount: 3 },
          {
            kind: 'chance', p: 0.15, risk: true,
            hit: [{ kind: 'suspend', weeks: 1, source: 'event' }],
            hitNews: ['{player} went off script and called the ref a cheat. The league panel only needed the audio.'],
            missNews: 'The ref shared the replay and asked to borrow the bin for Saturday.',
          },
        ],
        outcome: 'The paper ran the replay. Half the town has an opinion on the bin now.',
      },
    ],
    defaultChoice: 0,
  },
  {
    id: 'jetSki',
    title: 'The club cap went boating',
    text: '{player} posted a jet-ski photo in his club cap. The media volunteer wants it on the club feed. It was meant for his mates.',
    weight: 4, cooldown: 22, subject: 'any',
    choices: [
      { label: 'Keep it personal', effects: [{ kind: 'playerMorale', amount: 6 }, { kind: 'reputation', amount: 1 }], outcome: 'The photo stayed on {player}\'s page. The mates who liked it now want to know where he got the cap.' },
      { label: 'Share it on the club feed', effects: [{ kind: 'reputation', amount: 3 }, { kind: 'playerMorale', amount: -4 }], outcome: 'The club posted the shot. Half the comments want to know if the jet ski can play centre. {player} has stopped tagging us.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'missedCurfew',
    title: 'Curfew went missing',
    text: '{player} missed curfew. He says he stayed back to stack chairs at the club raffle. The raffle was Tuesday.',
    weight: 5, cooldown: 16, subject: 'youngster',
    choices: [
      { label: 'Talk it through', effects: [{ kind: 'playerMorale', amount: 8 }], outcome: 'After a quiet word, {player} turned up first for training. He brought a folding chair.' },
      {
        label: 'Stand him down',
        effects: [
          { kind: 'suspend', weeks: 1, source: 'event' },
          { kind: 'playerMorale', amount: -5 },
          { kind: 'squadMorale', amount: 5, exceptSubject: true },
          { kind: 'reputation', amount: 2 },
        ],
        outcome: '{player} will sit out a week. The seniors put a folding chair next to the trainer so he\'s got somewhere to start.',
      },
    ],
    defaultChoice: 0,
  },
  {
    id: 'dodgyTattoo',
    title: 'Crest the wrong way up',
    text: '{player} got the club crest on his shoulder. It\'s upside down. Someone\'s already flipped the photo in the group chat.',
    weight: 4, cooldown: 24, subject: 'any',
    choices: [
      { label: 'Keep the ink', effects: [{ kind: 'playerMorale', amount: -3 }, { kind: 'squadMorale', amount: 4, exceptSubject: true }], outcome: 'The crest stayed upside down. The boys kept asking him to do a handstand.' },
      { label: 'Fix the ink ($1,200)', effects: [{ kind: 'money', amount: -1_200 }, { kind: 'playerMorale', amount: 8 }], outcome: '$1,200 and the crest is the right way up. {player} can take his singlet off again.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'baliTrip',
    title: TRIP.title,
    text: TRIP.text,
    weight: 1, cooldown: activePack().league.seasonRounds + activePack().league.finalsWeeks, when: { offer: 'rollover' },
    choices: [
      {
        label: 'Give them the trip',
        effects: [
          { kind: 'squadMorale', amount: 8 },
          {
            kind: 'chance', p: 0.2, risk: true, pick: 'incident',
            hit: [
              { kind: 'suspend', weeks: 1, source: 'trip' },
              { kind: 'money', amount: -2_500 },
              { kind: 'reputation', amount: -2 },
              // The old closed-season repair still recognises this incident flag.
              { kind: 'flag', id: 'baliIncident' },
              { kind: 'sponsorFollowUp', cardId: 'baliHangover', incident: 'the clip of {player} missing the ride home' },
            ],
            hitNews: TRIP.hitNews,
            missNews: TRIP.missNews,
          },
        ],
        outcome: TRIP.outcome,
      },
      { label: 'Have a club send-off', effects: [{ kind: 'squadMorale', amount: 3 }], outcome: 'The boys stayed local and brought their own feed. The night ran long because the captain brought the season highlights on a USB.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'baliHangover',
    title: 'The sponsor got the video',
    text: '{sponsor} saw {incident}. They\'d like the next clip to show a ball and five blokes who know where they\'re meant to be.',
    weight: 8, cooldown: 40, when: { offer: 'followUp' },
    choices: [
      { label: 'Put on an open session', effects: [{ kind: 'money', amount: -3_000 }, { kind: 'reputation', amount: 3 }, { kind: 'squadMorale', amount: 2 }], outcome: '{sponsor} came down to watch. This time the boys got back on defence before anyone started filming.' },
      { label: 'Front up in person', effects: [{ kind: 'reputation', amount: 1 }], outcome: 'Mick took the captain to {sponsor}. They made him hand over the receipt for the whole trip. It unfolded all the way to the door.' },
    ],
    defaultChoice: 1,
  },
];

/** A deck with the pack's text in place of the cards' own; the same deck when the pack changes none. */
export function withCardText(deck: readonly EventCardDef[], text: Readonly<Record<string, CardText>>): readonly EventCardDef[] {
  if (Object.keys(text).length === 0) return deck;
  return deck.map((c) => {
    const t = text[c.id];
    return t ? { ...c, ...(t.title !== undefined ? { title: t.title } : {}), ...(t.text !== undefined ? { text: t.text } : {}) } : c;
  });
}

/** The club game's first deck in the active pack's words: mini mission invitations, the season-end trip
 *  and its call, and cards no longer dealt. None of them is in the weekly draw. */
export const STORY_CARDS: readonly EventCardDef[] = withCardText(makeDeck(), activePack().events.cardText);

/** The cards the weekly draw deals. */
export const WEEKLY_CARDS: readonly EventCardDef[] = HOOPS_EVENT_CARDS;

/** Every card the game can show or answer. */
export const EVENT_CARDS: readonly EventCardDef[] = [...STORY_CARDS, ...WEEKLY_CARDS];

/** Card by id (undefined for an id no longer in the deck, e.g. from an old save). */
export function cardById(id: string): EventCardDef | undefined {
  return EVENT_CARDS.find((c) => c.id === id);
}

/** Structural fixtures share the legacy date prefix and add their identity. */
export const closedGatesFlag = (season: number, round: number, fixtureId?: string): string =>
  `gatesClosed:s${season}w${round}${fixtureId ? `:${fixtureId}` : ''}`;
