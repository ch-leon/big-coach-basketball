// src/match/hoops/words/eventsPlayers.ts — weekly event cards about the people in the
// squad: juniors, imports, old legs, shooting slumps and the group chat. See events.ts.
//
// Two facts about a named player are off limits here. His height is fixed when he is made
// (spec §3.1), so it is always "a junior" who grows, never {player}. And the deck
// has no way to pick an import, so import cards are about visitors, not our own squad.
import type { EventCardDef } from '../../../data/events';

export const PLAYER_EVENTS: readonly EventCardDef[] = [
  {
    id: 'hoopsGrowthSpurt',
    title: 'Ten centimetres since summer',
    text: 'One of our juniors has shot up 10 cm and nobody has told his feet. He tripped on the three-point line. It\'s painted on.',
    weight: 8, cooldown: 24, subject: 'youngster',
    choices: [
      { label: 'Keep up the guard skills', effects: [{ kind: 'trainingXp', group: 'under21', amount: 18 }, { kind: 'squadMorale', amount: -1 }], outcome: '{player} ran dribbling drills with the new giant all week. The big kid lost the ball a lot. He lost it less by Friday.' },
      { label: 'Go easy while he grows', effects: [{ kind: 'squadMorale', amount: 3 }, { kind: 'reputation', amount: 1 }], outcome: 'He\'s on light work until his knees settle. His dad says thanks, and does anyone have a longer bed.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsOutgrownShoes',
    title: 'Three pairs since March',
    text: 'The juniors are growing out of their shoes faster than their families can buy them. $1,000 would fit out the ones who are going without.',
    weight: 6, cooldown: 26,
    choices: [
      { label: 'Buy the shoes', effects: [{ kind: 'money', amount: -1_000 }, { kind: 'reputation', amount: 4 }], outcome: 'The shoes went out in plain bags with no fuss. One kid wore his home, and to bed, we\'re told.' },
      { label: 'Start a shoe swap', effects: [{ kind: 'squadMorale', amount: 3 }, { kind: 'reputation', amount: 1 }], outcome: 'The squad filled a table with old pairs. A twelve-year-old is now walking around in our centre\'s shoes from when he was nine.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsExamWeek',
    title: 'Homework on the bench',
    text: '{player} has a big exam this week. He\'s been revising in the drinks breaks and there\'s orange cordial on chapter four.',
    weight: 6, cooldown: 24, subject: 'youngster',
    choices: [
      { label: 'Two nights off to study', effects: [{ kind: 'playerMorale', amount: 12 }, { kind: 'squadMorale', amount: -2, exceptSubject: true }], outcome: '{player} walked out of the exam grinning. The others did his share of the sprints and have sent him the bill.' },
      { label: 'Quiz him on the bus', effects: [{ kind: 'playerMorale', amount: 4 }, { kind: 'squadMorale', amount: 3, exceptSubject: true }], outcome: 'The whole squad quizzed {player}. He feels ready. Our power forward has found out he likes chemistry.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsVisitingImport',
    title: 'An import between clubs',
    text: 'An import is in town for a week between contracts. He\'ll train with us all week if we cover an $800 room, or do one open session for free.',
    weight: 7, cooldown: 26,
    choices: [
      { label: 'Cover the room', effects: [{ kind: 'money', amount: -800 }, { kind: 'trainingXp', group: 'squad', amount: 14 }], outcome: 'He guarded our lot full court for five days. They\'re better for it. They\'re also lying down.' },
      { label: 'Just the open session', effects: [{ kind: 'reputation', amount: 3 }], outcome: 'Two hundred people came to watch him shoot. He stayed until every kid had a turn passing him the ball.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsAgentReel',
    title: 'Four minutes of dunks',
    text: 'An agent has an import for us and a video to prove it. It\'s four minutes of dunks. Nobody is guarding him. A week\'s trial is $4,000.',
    weight: 6, cooldown: 30, when: { minMoney: 4_000 },
    choices: [
      { label: 'Fly him in to train', effects: [{ kind: 'money', amount: -4_000 }, { kind: 'trainingXp', group: 'squad', amount: 12 }, { kind: 'reputation', amount: 4 }], outcome: 'He can really jump. The gym was packed all week. He\'s off to a bigger club now, and he hugged everyone on the way out.' },
      { label: 'Ask for a full game', effects: [{ kind: 'squadMorale', amount: 3 }], outcome: 'The full game arrived. Lovely passer, never dunks. The dunks were from a trampoline place.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsHolidayTable',
    title: 'Two extra chairs',
    text: 'Two imports from a rival club have nowhere to go on the long weekend. Their families are a day\'s flight away. We could put on a lunch for $700.',
    weight: 5, cooldown: 36,
    choices: [
      { label: 'Put on the lunch', effects: [{ kind: 'money', amount: -700 }, { kind: 'squadMorale', amount: 4 }, { kind: 'reputation', amount: 2 }], outcome: 'They brought a dish from home and rang their mums from the table. They still plan to beat us. Fair enough.' },
      { label: 'Drop round some plates', effects: [{ kind: 'reputation', amount: 1 }], outcome: 'The captain dropped off two plates with foil on top. The plates came back washed, with a note.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsFreeThrowSlump',
    title: 'Fifteen feet, all alone',
    text: '{player} can\'t make a free throw at training. He\'s changed his routine four times. The latest one has a little hop in it.',
    weight: 7, cooldown: 18, subject: 'any',
    choices: [
      { label: 'Everyone shoots 200', effects: [{ kind: 'trainingXp', group: 'squad', amount: 10 }, { kind: 'playerMorale', amount: -5 }], outcome: 'Two hundred each, every night. The numbers are coming up. {player} would rather it hadn\'t been about him.' },
      { label: 'Leave him alone with it', effects: [{ kind: 'playerMorale', amount: 7 }], outcome: 'Nobody said a word about it. {player} dropped the hop on Thursday and made eleven in a row.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsOldKnees',
    title: 'Knees that know the weather',
    text: '{player} says his knees can feel rain coming. They\'ve been right three times. He\'d like Thursdays off his feet.',
    weight: 6, cooldown: 24, subject: 'veteran',
    choices: [
      { label: 'Give him Thursdays', effects: [{ kind: 'playerMorale', amount: 10 }, { kind: 'squadMorale', amount: -2, exceptSubject: true }], outcome: '{player} has Thursdays off. He still turns up, sits in the stand and says "too slow" at a normal volume.' },
      { label: 'Coach from a chair', effects: [{ kind: 'trainingXp', group: 'under21', amount: 15 }, { kind: 'playerMorale', amount: -2 }], outcome: '{player} ran the young group from a folding chair. They learned plenty. He says the chair is worse than the running.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsLoudShoes',
    title: 'Shoes you can hear',
    text: '{player} has turned up in shoes brighter than the exit sign. Club rule is plain white. The rest of the squad is waiting to see what you do.',
    weight: 6, cooldown: 26, subject: 'star',
    choices: [
      { label: 'Let him wear them', effects: [{ kind: 'playerMorale', amount: 9 }, { kind: 'squadMorale', amount: -2, exceptSubject: true }], outcome: '{player} is wearing the shoes. We\'ve saved a bit on lighting.' },
      { label: 'Plain white, same as all', effects: [{ kind: 'playerMorale', amount: -6 }, { kind: 'squadMorale', amount: 3, exceptSubject: true }], outcome: '{player} is back in white. The bright pair is in his locker. You can tell which locker.' },
      { label: 'All paint a pair ($900)', effects: [{ kind: 'money', amount: -900 }, { kind: 'squadMorale', amount: 5 }], outcome: 'We bought plain pairs and paint and let them all have a go. Some lovely work. Our centre did a horse. He says it\'s a dog.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsNumberOnTheWall',
    title: 'The number on the wall',
    text: '{player} wants the number that hangs framed in the foyer. It belonged to a club captain, who still comes to every home game.',
    weight: 4, cooldown: 40, subject: 'youngster',
    choices: [
      { label: 'Ask the old captain', effects: [{ kind: 'playerMorale', amount: 12 }, { kind: 'reputation', amount: -1 }], outcome: 'The old captain said yes and took it out of the frame himself. Some regulars think it should have stayed on the wall.' },
      { label: 'Leave it up there', effects: [{ kind: 'reputation', amount: 3 }, { kind: 'playerMorale', amount: -5 }], outcome: 'The number stays in its frame. {player} stops and looks at it on his way in. Could be sulking. Could be planning.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsLeakedChat',
    title: 'It was in the group chat',
    text: 'Someone in the squad called this week\'s opponents "a warm-up with a scoreboard". It was in the group chat. Now it\'s everywhere.',
    weight: 6, cooldown: 20, when: { nextMatch: 'any' },
    choices: [
      { label: 'Say sorry, mean it', effects: [{ kind: 'reputation', amount: 2 }, { kind: 'squadMorale', amount: -3 }], outcome: 'The captain rang their captain. It took four minutes and one of them was silence. It\'s done.' },
      {
        label: 'Let the game answer',
        effects: [
          { kind: 'squadMorale', amount: 3 },
          { kind: 'modifier', label: 'We backed up the group chat', trigger: 'win', weeks: 1, effects: [{ kind: 'reputation', amount: 4 }] },
          { kind: 'modifier', label: 'The group chat got read back to us', trigger: 'loss', weeks: 1, effects: [{ kind: 'reputation', amount: -2 }] },
        ],
        outcome: 'We\'ve said nothing. The opponents have printed it out and stuck it up in their locker room.',
      },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsNanInHospital',
    title: 'He says he\'s fine',
    text: '{player}\'s nan is in hospital, a few hours away. He says he\'s right to train. He put his shoes on the wrong feet. A train and a room is $500.',
    weight: 4, cooldown: 40, subject: 'any',
    choices: [
      { label: 'Get him on the train', effects: [{ kind: 'money', amount: -500 }, { kind: 'playerMorale', amount: 14 }, { kind: 'squadMorale', amount: -1, exceptSubject: true }], outcome: '{player} sat with her for two days. She\'s on the mend. She wants to know why he doesn\'t box out.' },
      { label: 'Let him choose', effects: [{ kind: 'playerMorale', amount: 5 }, { kind: 'squadMorale', amount: 2, exceptSubject: true }], outcome: '{player} wanted to be around the team. Someone sat with him each night while he rang her. She did most of the talking.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsFirstToLeave',
    title: 'The first one out',
    text: '{player} used to be the last one shooting. This week he\'s been gone before the balls are in the rack.',
    weight: 7, cooldown: 16, subject: 'unhappy',
    choices: [
      { label: 'Go for a walk with him', effects: [{ kind: 'playerMorale', amount: 12 }, { kind: 'squadMorale', amount: -2, exceptSubject: true }], outcome: 'Two laps of the car park, and basketball never came up. Meanwhile the rest of the squad ran their own session, badly.' },
      { label: 'Get the team onto it', effects: [{ kind: 'playerMorale', amount: 5 }, { kind: 'squadMorale', amount: 2, exceptSubject: true }], outcome: 'Someone started a shooting game and needed one more. {player} stayed for it. Then he stayed for another.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsBigsVersusGuards',
    title: 'Bigs against guards',
    text: 'The big men say they can outshoot the guards. Losers wash the bibs. The bibs have not been washed in some time.',
    weight: 8, cooldown: 16,
    choices: [
      { label: 'Let them settle it', effects: [{ kind: 'squadMorale', amount: 4 }], outcome: 'The big men won by one, off the glass, from a place nobody would shoot from on purpose. The guards are on laundry.' },
      { label: 'Swap jobs for a session', effects: [{ kind: 'trainingXp', group: 'squad', amount: 12 }, { kind: 'squadMorale', amount: -1 }], outcome: 'The guards did post work and the bigs brought the ball up. Everyone learned something. Mostly respect.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsMascotDunk',
    title: 'Over the mascot',
    text: '{player} wants to dunk over the mascot and film it. The mascot has asked who else is on the list. A proper crash mat is $1,000.',
    weight: 5, cooldown: 26, subject: 'star',
    choices: [
      {
        label: 'Get the mat, film it',
        effects: [
          { kind: 'money', amount: -1_000 }, { kind: 'reputation', amount: 4 }, { kind: 'playerMorale', amount: 5 },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'playerMorale', amount: -7 }],
            hitNews: ['{player} cleared the mascot but not the ears. The slow-motion version is out and he\'s asked people to stop sending it.'],
            missNews: '{player} went over with room to spare. The mascot had its eyes shut the whole time, which is hard to do in that costume.',
          },
        ],
        outcome: 'The clip is up. The mascot is the one getting the fan mail.',
      },
      { label: 'Dunk over a chair', effects: [{ kind: 'playerMorale', amount: 4 }, { kind: 'squadMorale', amount: 2, exceptSubject: true }], outcome: '{player} dunked over a chair. Then everyone wanted a go. The chair won twice.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsBenchDance',
    title: 'The bench has a routine',
    text: 'The end of the bench has worked out a celebration for every kind of basket. There\'s a chart. The one for a corner three needs six people.',
    weight: 6, cooldown: 20, when: { nextMatch: 'any' },
    choices: [
      {
        label: 'Go for it',
        effects: [
          { kind: 'squadMorale', amount: 6 },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'boardPatience', amount: -1 }],
            hitNews: ['The bench routine went on so long that play had restarted. The board has seen the footage and the chart.'],
            missNews: 'The officials had a quiet word about staying behind the line. Then one of them asked to see the chart.',
          },
        ],
        outcome: 'The bench is in full voice. Our starters have asked to be subbed off so they can join in.',
      },
      { label: 'Save it for a win', effects: [{ kind: 'squadMorale', amount: 1 }, { kind: 'modifier', label: 'The bench did the whole routine for the crowd', trigger: 'win', weeks: 1, effects: [{ kind: 'reputation', amount: 4 }] }], outcome: 'The routine is on hold until there\'s a win to go with it. They\'re rehearsing in the car park.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsQuietDefender',
    title: 'Not a word on defence',
    text: '{player} doesn\'t talk on defence. Yesterday he let a teammate run flat into a screen, then said sorry. That was the first we\'d heard from him.',
    weight: 7, cooldown: 20, subject: 'youngster',
    choices: [
      { label: 'Make him call the screens', effects: [{ kind: 'trainingXp', group: 'squad', amount: 10 }, { kind: 'playerMorale', amount: -5 }], outcome: 'The whole group is sharper for it. {player} has a voice after all. He didn\'t enjoy having everyone listen for it.' },
      { label: 'Pair him with a talker', effects: [{ kind: 'playerMorale', amount: 7 }], outcome: '{player} spent the week next to the loudest bloke in the squad. On Friday he said "left" and got a round of applause.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsLateGaming',
    title: 'Up until three',
    text: '{player} was up until 3 am playing a video game online with some supporters. He lost to a dentist. He\'d like a rematch.',
    weight: 6, cooldown: 20, subject: 'any',
    choices: [
      { label: 'Early session tomorrow', effects: [{ kind: 'trainingXp', group: 'squad', amount: 8 }, { kind: 'playerMorale', amount: -5 }], outcome: 'Everyone was in at seven. {player} did the warm-up with his hood on and his eyes shut. Good session, though.' },
      { label: 'Host a games night ($600)', effects: [{ kind: 'money', amount: -600 }, { kind: 'reputation', amount: 3 }, { kind: 'playerMorale', amount: 4 }], outcome: 'Games night was full and finished at nine sharp. {player} got his rematch. The dentist beat him again.' },
    ],
    defaultChoice: 0,
  },
];
