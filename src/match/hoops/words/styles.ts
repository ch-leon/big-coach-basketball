// src/match/hoops/words/styles.ts — how each club plays and who coaches it (#90, spec
// docs/specs/basketball-seasons.md §2). A club keeps its style all season, so a coach who has
// met it once knows what to plan for. `behind` is what it changes to when it is well down at a break.
// The career's rivals play it (src/data/rivalClubs.ts), `behind` too, at the breaks between quarters.
import type { PlayId } from '../plays/book';
import type { Rotation } from '../sheets';
import type { Plan } from '../tactics';

export interface ClubStyle extends Plan {
  rotation: Rotation;
  /** The set plays in its book, up to three. */
  plays: readonly PlayId[];
  /** The plan it turns to at a break it reaches `BEHIND_BY` or more points down, and then keeps. */
  behind: Plan;
  /** Its coach, invented, and what they say: before a match with us, after beating us, after losing to us. */
  coach: string;
  before: string;
  won: string;
  lost: string;
}

/** How far down a club is at a break before it turns to its second plan. */
export const BEHIND_BY = 8;

/** By club id (words/clubs.ts). */
export const CLUB_STYLES: Readonly<Record<string, ClubStyle>> = {
  'bin-chickens': { offence: 'gun', defence: 'press', rotation: 'tight', plays: ['clearout', 'backdoor', 'highscreen'], behind: { offence: 'perimeter', defence: 'press' }, coach: 'Trish Skipworth',
    before: 'We go through everything. Mostly you.',
    won: 'Found that one in the bottom of the bin. Still tasted good.',
    lost: 'We made a mess. That part went to plan.' },
  'big-prawns': { offence: 'perimeter', defence: 'man', rotation: 'standard', plays: ['stagger', 'pop', 'backdoor'], behind: { offence: 'perimeter', defence: 'press' }, coach: 'Darryl Cutlet',
    before: 'All tail, no fear. Bring lemon.',
    won: 'Peeled them. Lovely.',
    lost: 'Left in the sun too long, my lot.' },
  'road-trains': { offence: 'inside', defence: 'man', rotation: 'deep', plays: ['feed', 'highscreen'], behind: { offence: 'inside', defence: 'press' }, coach: 'Big Noel Hitchens',
    before: 'Takes us two kays to stop. You have got 28 metres.',
    won: 'Told you. Get off the road.',
    lost: 'Blew a tyre in the third. It happens.' },
  burrowers: { offence: 'balanced', defence: 'zone', rotation: 'standard', plays: ['feed', 'highscreen', 'stagger'], behind: { offence: 'perimeter', defence: 'zone' }, coach: 'Vera Opalski',
    before: 'It is cool and dark in our paint. Come on down.',
    won: 'Buried them. That is the whole speech.',
    lost: 'Too much daylight in there tonight.' },
  twangers: { offence: 'motion', defence: 'man', rotation: 'standard', plays: ['highscreen', 'clearout', 'backdoor'], behind: { offence: 'perimeter', defence: 'man' }, coach: 'Slim Dusterman',
    before: 'Five blokes, one tune. Try to keep up.',
    won: 'That is a happy verse, for once.',
    lost: 'Verse nine. It is a long album.' },
  blowholes: { offence: 'perimeter', defence: 'zone', rotation: 'standard', plays: ['pop', 'stagger', 'highscreen'], behind: { offence: 'gun', defence: 'press' }, coach: 'Marg Spurling',
    before: 'Nothing to see here. Stand a bit closer.',
    won: 'There she goes. Hope you brought a towel.',
    lost: 'Tide was out. It comes back in.' },
  bluebottles: { offence: 'motion', defence: 'zone', rotation: 'standard', plays: ['clearout', 'highscreen', 'stagger'], behind: { offence: 'perimeter', defence: 'press' }, coach: 'Sunny Driftwell',
    before: 'No stress, mate. Mind where you put your feet.',
    won: 'Vinegar does not help, by the way.',
    lost: 'We flowed. Mostly backwards.' },
  pickaxes: { offence: 'inside', defence: 'man', rotation: 'deep', plays: ['feed', 'highscreen'], behind: { offence: 'inside', defence: 'press' }, coach: 'Reg Quartermain',
    before: 'One basket at a time. We have got all shift.',
    won: 'Struck a bit of colour tonight.',
    lost: 'Dug all night. Found dirt.' },
  longnecks: { offence: 'inside', defence: 'zone', rotation: 'deep', plays: ['feed', 'backdoor'], behind: { offence: 'inside', defence: 'man' }, coach: 'Beryl Ceiling',
    before: 'Yes, he is that tall. No, the door is not getting bigger.',
    won: 'They could not see over us. Nobody can.',
    lost: 'We looked down on them right up to the buzzer.' },
  pips: { offence: 'gun', defence: 'press', rotation: 'tight', plays: ['clearout', 'pop', 'highscreen'], behind: { offence: 'perimeter', defence: 'press' }, coach: 'Nola Seedsman',
    before: 'We are the bit that gets stuck in your teeth.',
    won: 'Small, bitter and one up.',
    lost: 'Spat out. We will grow back.' },
  wharfies: { offence: 'balanced', defence: 'man', rotation: 'deep', plays: ['feed', 'stagger', 'backdoor'], behind: { offence: 'inside', defence: 'man' }, coach: 'Kev Bollard',
    before: 'Everyone does a shift. Nobody does two.',
    won: 'Knock-off time. Good day, that.',
    lost: 'Read the job wrong. Smoko, then we fix it.' },
  blowflies: { offence: 'perimeter', defence: 'press', rotation: 'standard', plays: ['stagger', 'pop', 'clearout'], behind: { offence: 'gun', defence: 'press' }, coach: 'Shazza Buzzwell',
    before: 'You can wave us away. We will be back.',
    won: 'Got in when someone left the door open.',
    lost: 'Somebody found the spray.' },
  mozzies: { offence: 'balanced', defence: 'man', rotation: 'standard', plays: ['stagger', 'clearout', 'backdoor'], behind: { offence: 'gun', defence: 'press' }, coach: 'Dot Repellent',
    before: 'Sleep well. We start late.',
    won: 'Bit them when the lights went down. Every time.',
    lost: 'Swatted. My own fault for buzzing.' },
  oysters: { offence: 'perimeter', defence: 'zone', rotation: 'standard', plays: ['pop', 'stagger'], behind: { offence: 'balanced', defence: 'zone' }, coach: 'Merv Shucksmith',
    before: 'You will need a knife and some patience.',
    won: 'Never opened up. Proud of that.',
    lost: 'They found the hinge.' },
  cassowaries: { offence: 'gun', defence: 'man', rotation: 'standard', plays: ['backdoor', 'clearout'], behind: { offence: 'gun', defence: 'press' }, coach: 'Fern Helmsley',
    before: 'Do not run. It only makes them angrier.',
    won: 'Signs were up. They were warned.',
    lost: 'All feathers tonight. No kick.' },
  yabbies: { offence: 'motion', defence: 'press', rotation: 'tight', plays: ['highscreen', 'clearout'], behind: { offence: 'gun', defence: 'press' }, coach: 'Clawdia Dampier',
    before: 'We go left to go forward. You will see.',
    won: 'Nobody ever watches the sideways ones.',
    lost: 'Lifted the net and there we all were.' },
  paddlers: { offence: 'inside', defence: 'press', rotation: 'standard', plays: ['feed', 'backdoor', 'clearout'], behind: { offence: 'perimeter', defence: 'press' }, coach: 'Cap Steerforth',
    before: 'Full steam from the first whistle. Mind the big wheel.',
    won: 'Never ran out of puff, and only a little late.',
    lost: 'Ran aground in the second. Lovely view, though.' },
  barrels: { offence: 'inside', defence: 'press', rotation: 'standard', plays: ['feed', 'clearout'], behind: { offence: 'balanced', defence: 'press' }, coach: 'Barney Coopersmith',
    before: 'Roll us downhill and see what happens.',
    won: 'Tapped them out. Good drop, that one.',
    lost: 'Sprang a leak. We will bung it.' },
  peanuts: { offence: 'motion', defence: 'man', rotation: 'tight', plays: ['backdoor', 'highscreen', 'clearout'], behind: { offence: 'perimeter', defence: 'press' }, coach: 'Joyce Shellgrove',
    before: 'There are two in every shell. Watch the other one.',
    won: 'They could not crack it. Salted, too.',
    lost: 'Crushed. We make a decent spread, at least.' },
  gumboots: { offence: 'perimeter', defence: 'man', rotation: 'standard', plays: ['stagger', 'pop'], behind: { offence: 'perimeter', defence: 'press' }, coach: 'Wal Puddleford',
    before: 'If it is only raining, we are early.',
    won: 'It bucketed down. All ours.',
    lost: 'Bit dry out there for us.' },
  sinkholes: { offence: 'balanced', defence: 'zone', rotation: 'standard', plays: ['pop', 'feed', 'clearout'], behind: { offence: 'motion', defence: 'press' }, coach: 'Glenys Hollowood',
    before: 'Lovely lawn, that. Go on, take the short cut.',
    won: 'And down they went.',
    lost: 'Somebody put a fence around us.' },
  doughnuts: { offence: 'motion', defence: 'zone', rotation: 'standard', plays: ['stagger', 'clearout', 'pop'], behind: { offence: 'gun', defence: 'man' }, coach: 'Gaz Burnley',
    before: 'Give us room. We need to swing the back out.',
    won: 'That is the smell of a good night.',
    lost: 'Went in circles. In fairness, it is on the sign.' },
  mirages: { offence: 'perimeter', defence: 'press', rotation: 'tight', plays: ['stagger', 'backdoor'], behind: { offence: 'gun', defence: 'press' }, coach: 'Dusty Farrow',
    before: 'He was there a second ago, was he?',
    won: 'They guarded a bloke who was not there.',
    lost: 'Turns out we could be seen after all.' },
};

export const clubStyle = (id: string): ClubStyle | null => CLUB_STYLES[id] ?? null;
