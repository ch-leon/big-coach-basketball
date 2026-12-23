// src/match/hoops/words/eventsStadium.ts — weekly event cards about the building: the
// floor, the rims, the canteen, the volunteers and the trips away. See events.ts.
import type { EventCardDef } from '../../../data/events';

export const STADIUM_EVENTS: readonly EventCardDef[] = [
  {
    id: 'hoopsStickyFloor',
    title: 'The floor is winning',
    text: 'There was a kids\' party on the court and the cordial lost. One corner now holds on to your shoe. A proper clean is $2,500.',
    weight: 8, cooldown: 20,
    choices: [
      { label: 'Pay for the clean', effects: [{ kind: 'money', amount: -2_500 }, { kind: 'squadMorale', amount: 5 }], outcome: 'The floor squeaks again. Two players slid the whole way to the baseline just to check.' },
      { label: 'Mop it ourselves', effects: [{ kind: 'squadMorale', amount: -2 }, { kind: 'reputation', amount: 1 }], outcome: 'The squad mopped and a few regulars brought buckets. There\'s still one spot by the corner three that wants your shoelace.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsLeakyRoof',
    title: 'Rain on the baseline',
    text: 'The roof is dripping on the left corner. It only leaks when it rains, says the landlord. Fixing it properly is $6,000.',
    weight: 6, cooldown: 30, when: { minMoney: 6_000 },
    choices: [
      { label: 'Fix the roof', effects: [{ kind: 'money', amount: -6_000 }, { kind: 'squadMorale', amount: 5 }, { kind: 'reputation', amount: 2 }], outcome: 'The corner is dry. Our shooters are out of excuses and have asked for a week to find new ones.' },
      { label: 'Put a bucket there', effects: [{ kind: 'squadMorale', amount: -3 }], outcome: 'The bucket is in the left corner. It hasn\'t moved its feet all week and it\'s already drawn two charges.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsDoubleBooked',
    title: 'Badminton got here first',
    text: 'The stadium has booked us and the badminton club for the same night. They brought nets. We brought a strongly worded email.',
    weight: 8, cooldown: 16,
    choices: [
      { label: 'Share the hall', effects: [{ kind: 'reputation', amount: 2 }, { kind: 'squadMorale', amount: 2 }], outcome: 'We took one half and they took the other. The badminton club stayed to watch, then beat our guards at badminton.' },
      { label: 'Train at 6 am instead', effects: [{ kind: 'trainingXp', group: 'squad', amount: 12 }, { kind: 'squadMorale', amount: -3 }], outcome: 'It was a sharp session once everyone had both eyes open. Nobody has forgiven the badminton club.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsShotClock',
    title: 'Stuck on seven',
    text: 'The shot clock at one end says 7 and has done since Tuesday. A new pair is $3,500. A volunteer with a very big voice is free.',
    weight: 6, cooldown: 30, when: { minMoney: 3_500 },
    choices: [
      { label: 'Buy new clocks', effects: [{ kind: 'money', amount: -3_500 }, { kind: 'squadMorale', amount: 3 }, { kind: 'reputation', amount: 2 }], outcome: 'The new clocks are up. The squad had got used to seven and spent a whole session shooting too early.' },
      { label: 'Use the big voice', effects: [{ kind: 'reputation', amount: 1 }, { kind: 'squadMorale', amount: -1 }], outcome: 'The volunteer counted down every possession. The crowd joined in from five. So did the visitors, which didn\'t help them.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsKindRim',
    title: 'The friendly rim',
    text: 'One training rim is so loose that everything drops in. The squad loves it. A new one that tells the truth is $1,500.',
    weight: 7, cooldown: 26,
    choices: [
      { label: 'Fit an honest rim', effects: [{ kind: 'money', amount: -1_500 }, { kind: 'trainingXp', group: 'squad', amount: 14 }, { kind: 'squadMorale', amount: -2 }], outcome: 'The new rim gives nothing away. The first ten shots sounded like someone dropping cutlery.' },
      { label: 'Keep the friendly one', effects: [{ kind: 'squadMorale', amount: 4 }], outcome: 'The friendly rim stays. Confidence is up. So is the queue at that end.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsHeatwave',
    title: 'Hot as a toastie press',
    text: 'It\'s a scorcher and the stadium has one fan. It\'s pointed at the scorer. The pool down the road has lanes for $600.',
    weight: 5, cooldown: 20,
    choices: [
      { label: 'Train in the pool', effects: [{ kind: 'money', amount: -600 }, { kind: 'trainingXp', group: 'squad', amount: 8 }, { kind: 'squadMorale', amount: 2 }], outcome: 'Good work in the water. Our tallest bloke did the deep end standing up.' },
      { label: 'Call it off', effects: [{ kind: 'squadMorale', amount: 5 }], outcome: 'Training was called off and everyone went home to lie on the tiles. Smart. We go again when the floor cools down.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsCanteenQueue',
    title: 'The toastie queue',
    text: 'The canteen queue is so long that people miss the second quarter. Another toastie press is $1,800. Cold sandwiches would clear $700.',
    weight: 7, cooldown: 24, when: { nextMatch: 'home' },
    choices: [
      { label: 'Buy the press', effects: [{ kind: 'money', amount: -1_800 }, { kind: 'reputation', amount: 4 }], outcome: 'Two presses, half the queue. The canteen has named them Offence and Defence. Offence burns the edges.' },
      { label: 'Go with cold ones', effects: [{ kind: 'money', amount: 700 }, { kind: 'reputation', amount: -1 }], outcome: 'The queue moved. A man in row three held up his egg sandwich and looked at it for most of the third quarter.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsChipsBeforeTip',
    title: 'Chips before tip-off',
    text: 'Half the squad has been getting hot chips from the canteen before warm-ups. The ball has started to smell of chicken salt.',
    weight: 7, cooldown: 18, when: { nextMatch: 'home' },
    choices: [
      { label: 'Fruit until full time', effects: [{ kind: 'trainingXp', group: 'squad', amount: 10 }, { kind: 'squadMorale', amount: -3 }], outcome: 'The chips are off until full time. Someone put a banana on the coach\'s chair with a sad face drawn on it.' },
      { label: 'One bucket, shared', effects: [{ kind: 'squadMorale', amount: 4 }], outcome: 'One bucket between the lot of them. It was the best ball movement we\'ve seen from this group.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsDrumKid',
    title: 'The kid with the drum',
    text: 'A ten-year-old has been drumming right behind the visitors\' bench. The visitors have complained. The kid has excellent timing.',
    weight: 6, cooldown: 24, when: { nextMatch: 'home' },
    choices: [
      { label: 'Move the drum upstairs', effects: [{ kind: 'reputation', amount: 1 }, { kind: 'squadMorale', amount: 1 }], outcome: 'The drum is up the back with the rest of the noise. The kid waved the sticks at our bench and got a wave back.' },
      {
        label: 'Leave the kid be',
        effects: [
          { kind: 'reputation', amount: 4 },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'boardPatience', amount: -1 }],
            hitNews: ['The league wrote to the board about the drum. The board would like fewer letters.'],
            missNews: 'The visiting coach asked the kid for a go at full time. No rhythm at all.',
          },
        ],
        outcome: 'The drum stays put. Three more kids turned up with saucepans.',
      },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsHalfTimeAct',
    title: 'Half-time needs an act',
    text: 'The half-time juggler has pulled out. A dance school will do it for $700. The under-8s will do it for orange quarters.',
    weight: 7, cooldown: 16, when: { nextMatch: 'home' },
    choices: [
      { label: 'Book the dancers', effects: [{ kind: 'money', amount: -700 }, { kind: 'reputation', amount: 3 }], outcome: 'The dancers were brilliant. Forty families came to watch and most of them stayed for the second half.' },
      { label: 'Send on the under-8s', effects: [{ kind: 'squadMorale', amount: 4 }, { kind: 'reputation', amount: 1 }], outcome: 'Nine kids chased one ball for six minutes. It finished 2-0 and our whole bench was standing for the two.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsScoreboard',
    title: 'Somebody else\'s scoreboard',
    text: 'A stadium up the road is selling its electronic scoreboard for $5,000. Ours is flip cards and a lady who has never got one wrong.',
    weight: 5, cooldown: 36, when: { minMoney: 5_000 },
    choices: [
      { label: 'Buy the scoreboard', effects: [{ kind: 'money', amount: -5_000 }, { kind: 'reputation', amount: 4 }], outcome: 'The new board looks a treat. It\'s got us down as the visitors. Someone is reading the manual.' },
      { label: 'Stick with the cards', effects: [{ kind: 'squadMorale', amount: 3 }], outcome: 'The flip cards stay. She got a cheer when she sat down, and she still hasn\'t got one wrong.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsLastScoresheet',
    title: 'The last scoresheet',
    text: 'Our scorer is putting the pencil down after 31 years at score tables. A proper farewell is $1,200. There\'s also a junior who\'d love to learn the job.',
    weight: 4, cooldown: 40, when: { nextMatch: 'home' },
    choices: [
      { label: 'Throw the farewell', effects: [{ kind: 'money', amount: -1_200 }, { kind: 'reputation', amount: 4 }, { kind: 'squadMorale', amount: 2 }], outcome: 'People came who hadn\'t been in for years. They\'d all been written down by the same hand.' },
      { label: 'Teach the junior first', effects: [{ kind: 'reputation', amount: 2 }], outcome: 'They sat side by side all game. At full time the pencil changed hands. Nobody at the table said much.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsBusNoise',
    title: 'The bus is making a noise',
    text: 'The team bus has a new noise. The driver has turned the radio up. A hire bus for the away game is $2,000, or the parents can drive.',
    weight: 7, cooldown: 18, when: { nextMatch: 'away' },
    choices: [
      { label: 'Hire a bus', effects: [{ kind: 'money', amount: -2_000 }, { kind: 'squadMorale', amount: 5 }], outcome: 'The hire bus has seats that lean back. Two players leaned back and have not been heard from since the servo.' },
      {
        label: 'Take the parents\' cars',
        effects: [
          { kind: 'squadMorale', amount: 2 },
          { kind: 'reputation', amount: 1 },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'squadMorale', amount: -3 }],
            hitNews: ['One car followed the wrong minibus and spent an hour at a choir festival. They said the second half was very good.'],
            missNews: 'Every car got there. The one with the snacks got there last, which is being looked into.',
          },
        ],
        outcome: 'Five cars, one map and a lot of opinions about the turn-off.',
      },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsShortBeds',
    title: 'Short beds',
    text: 'The motel for the away trip has beds made for ordinary-sized people. Longer beds across town are $1,800. We could also drive up on the day.',
    weight: 6, cooldown: 20, when: { nextMatch: 'away' },
    choices: [
      { label: 'Pay for the long beds', effects: [{ kind: 'money', amount: -1_800 }, { kind: 'squadMorale', amount: 6 }], outcome: 'Everybody slept with their feet indoors. The big men came down to breakfast looking like new people.' },
      { label: 'Drive up on the day', effects: [{ kind: 'squadMorale', amount: -2 }], outcome: 'We left in the dark. The captain ran the scouting report off the back of a cereal box.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsNeighbourGym',
    title: 'Water in the gym next door',
    text: 'The club across town has had its gym flooded. They need a floor for a week and they\'d hate to ask. They\'re asking.',
    weight: 5, cooldown: 30,
    choices: [
      { label: 'Give them our mornings', effects: [{ kind: 'reputation', amount: 4 }, { kind: 'squadMorale', amount: -3 }], outcome: 'They trained at ours all week and left the place cleaner than they found it. Our lot had to train around them and let us know.' },
      { label: 'Lend them balls and bibs', effects: [{ kind: 'reputation', amount: 1 }, { kind: 'squadMorale', amount: 1 }], outcome: 'We sent over a bag of balls and every bib we could find. They sent back a photo from a school hall. All smiles.' },
    ],
    defaultChoice: 1,
  },
];
