// src/match/hoops/words/eventsTown.ts — weekly event cards about everyone else: referees,
// sponsors, the internet, the board and the town. See events.ts. Businesses are described,
// never named, so none of them can turn out to be real.
import type { EventCardDef } from '../../../data/events';

export const TOWN_EVENTS: readonly EventCardDef[] = [
  {
    id: 'hoopsRefNight',
    title: 'The refs need a gym',
    text: 'The local referees want our court for a training night. They\'d like some players to practise on, or they\'ll pay $900 for the empty hall.',
    weight: 7, cooldown: 24,
    choices: [
      { label: 'Lend them the squad', effects: [{ kind: 'trainingXp', group: 'squad', amount: 8 }, { kind: 'reputation', amount: 2 }, { kind: 'squadMorale', amount: -2 }], outcome: 'They called 41 travels in an hour. Our lot have been staring at their own feet ever since.' },
      { label: 'Hire out the hall', effects: [{ kind: 'money', amount: 900 }], outcome: 'The refs paid up and brought their own whistles. The caretaker says it was like being inside a kettle.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsYoungRef',
    title: 'She\'s fifteen',
    text: 'One of our supporters shouted at a junior referee on Saturday. She\'s fifteen. She finished the game, then cried in the car.',
    weight: 5, cooldown: 36,
    choices: [
      { label: 'Ban him for the season', effects: [{ kind: 'squadMorale', amount: 5 }, { kind: 'reputation', amount: -1 }], outcome: 'He\'s out. A few of his mates have gone with him. The squad lined up to shake her hand before her next game.' },
      { label: 'He says sorry, then works', effects: [{ kind: 'reputation', amount: 2 }], outcome: 'He said sorry to her and her parents. He\'s on the canteen roster at senior games now, and he stays away from the junior ones.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsWrongCall',
    title: 'The refs say sorry',
    text: 'The referees have written to say a travel they called on us in pre-season was not a travel. Nothing changes. It\'s a very nice letter.',
    weight: 5, cooldown: 30,
    choices: [
      { label: 'Frame the letter', effects: [{ kind: 'squadMorale', amount: 5 }], outcome: 'The letter is up in the locker room. Players touch it on the way out. It has become a whole thing.' },
      { label: 'Ask for a rules session', effects: [{ kind: 'trainingXp', group: 'squad', amount: 10 }, { kind: 'squadMorale', amount: -1 }], outcome: 'A referee took us through the footwork rules. It turns out that one was fine and about nine others weren\'t.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsSlowClap',
    title: 'The slow clap',
    text: '{player} gave a referee a slow clap in a pre-season game. It was a good call, too. The referee hasn\'t reported it yet.',
    weight: 5, cooldown: 20, subject: 'star',
    choices: [
      { label: 'He writes to the ref', effects: [{ kind: 'playerMorale', amount: -5 }, { kind: 'reputation', amount: 2 }], outcome: '{player} wrote the letter by hand. The ref wrote back: apology accepted, and it was a travel as well.' },
      {
        label: 'Deal with it ourselves',
        effects: [
          { kind: 'playerMorale', amount: 6 },
          { kind: 'squadMorale', amount: 2, exceptSubject: true },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'suspend', weeks: 1, source: 'event' }],
            hitNews: ['A parent had filmed {player}\'s slow clap. The league watched it, and it was slower than we\'d said.'],
            missNews: 'The referee let it go. {player} carried the ref\'s bag to the car without being asked.',
          },
        ],
        outcome: '{player} ran the lines after training. The squad gave him a slow clap for every one.',
      },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsMissedLayup',
    title: 'Nobody near him',
    text: '{player} missed an open layup at training and it\'s online. It has more views than everything the club has ever posted. Added together.',
    weight: 7, cooldown: 22, subject: 'any',
    choices: [
      { label: 'Post it ourselves', effects: [{ kind: 'reputation', amount: 4 }, { kind: 'playerMorale', amount: -6 }], outcome: 'We put it up with a drum roll. The town loved it. {player} says he loved it too, looking at the floor.' },
      { label: 'Let it blow over', effects: [{ kind: 'playerMorale', amount: 5 }], outcome: 'We said nothing. By Thursday the internet had moved on to a goat on a skateboard. {player} sent the goat a thank-you.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsElevenYearOldScout',
    title: 'Someone knows our plays',
    text: 'Someone online has been picking our offence apart. They\'re annoyingly right. Their mum has just emailed. They\'re eleven.',
    weight: 6, cooldown: 30,
    choices: [
      { label: 'Invite them both in', effects: [{ kind: 'reputation', amount: 4 }, { kind: 'squadMorale', amount: -2 }], outcome: 'The kid sat with mum in the front row and brought a folder. Our guards got told about spacing by someone with a juice box.' },
      { label: 'Fix what they spotted', effects: [{ kind: 'trainingXp', group: 'squad', amount: 10 }], outcome: 'We worked on the weak side all week and sent a thank-you card. The reply had two more things to fix.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsPodcast',
    title: 'Live from the ball cupboard',
    text: '{player} wants to start a podcast from the ball cupboard. Someone to edit it costs $1,000. He says it won\'t need editing.',
    weight: 5, cooldown: 32, subject: 'star',
    choices: [
      { label: 'Pay for an editor', effects: [{ kind: 'money', amount: -1_000 }, { kind: 'reputation', amount: 3 }, { kind: 'playerMorale', amount: 5 }], outcome: 'Episode one ran twenty minutes. The editor says it arrived as three hours, one of them about sandwiches.' },
      {
        label: 'Let him loose',
        effects: [
          { kind: 'playerMorale', amount: 10 },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'reputation', amount: -2 }],
            hitNews: ['{player} rated every canteen in the league, out of ten. Four clubs have been in touch. So have four canteens.'],
            missNews: '{player}\'s first guest was the team bus driver. It\'s the best thing anyone has heard in months.',
          },
        ],
        outcome: 'The podcast is live. You can hear the balls falling off the shelf.',
      },
      { label: 'Not during the season', effects: [{ kind: 'playerMorale', amount: -4 }, { kind: 'squadMorale', amount: 2, exceptSubject: true }], outcome: 'The podcast can wait. The squad is relieved. {player} had already written questions for all of them.' },
    ],
    defaultChoice: 2,
  },
  {
    id: 'hoopsStreamDog',
    title: 'One camera and a dog',
    text: 'Our live stream is one volunteer, one camera and the volunteer\'s dog. The dog gets in shot. A better camera, higher up, is $2,200.',
    weight: 6, cooldown: 28, when: { nextMatch: 'home' },
    choices: [
      { label: 'Buy the camera', effects: [{ kind: 'money', amount: -2_200 }, { kind: 'reputation', amount: 4 }], outcome: 'You can see all ten players now. Most of the comments are asking where the dog went.' },
      { label: 'Keep the dog', effects: [{ kind: 'reputation', amount: 1 }, { kind: 'squadMorale', amount: 3 }], outcome: 'The dog stays. It slept through the first half and stood up for the last two minutes. It knows the game.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsNightHoop',
    title: 'The hoop outside',
    text: 'The neighbours say kids are on our outside hoop until ten at night. Some of those kids have nowhere better to be. A quieter backboard is $1,600.',
    weight: 5, cooldown: 36,
    choices: [
      { label: 'Fit the quiet one', effects: [{ kind: 'money', amount: -1_600 }, { kind: 'reputation', amount: 3 }], outcome: 'The new backboard goes "tup". The neighbours are sleeping. One of them came down to shoot a few.' },
      { label: 'Open the gym till eight', effects: [{ kind: 'reputation', amount: 2 }, { kind: 'squadMorale', amount: -3 }], outcome: 'The squad takes turns to run the evening session. They\'re tired and they grumble. Not one of them has missed his turn.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsSnoozeDome',
    title: 'Naming rights',
    text: 'A mattress shop will pay $6,000 to rename our home court the Snooze Dome. They\'ve done a drawing. The roof is a pillow.',
    weight: 7, cooldown: 40,
    choices: [
      { label: 'Welcome to the Dome', effects: [{ kind: 'money', amount: 6_000 }, { kind: 'reputation', amount: -2 }], outcome: 'The sign is up. Visiting supporters have started bringing pyjamas.' },
      { label: 'Keep our name', effects: [{ kind: 'reputation', amount: 3 }, { kind: 'squadMorale', amount: 2 }], outcome: 'The old name stays over the door. The mattress shop has gone to the library. The library is thinking about it.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsGiantTeeth',
    title: 'Teeth behind the hoop',
    text: 'A dentist will pay $300 a week for 10 weeks to hang a giant smile behind the basket, or $1,000 once to put it in the foyer.',
    weight: 6, cooldown: 30,
    choices: [
      { label: 'Behind the basket', effects: [{ kind: 'modifier', label: 'Dentist banner', trigger: 'weekly', weeks: 10, effects: [{ kind: 'money', amount: 300 }] }, { kind: 'squadMorale', amount: -2 }], outcome: 'The smile is up. Our shooters say it watches them. Visiting shooters will have to find out for themselves.' },
      { label: 'In the foyer', effects: [{ kind: 'money', amount: 1_000 }], outcome: 'The teeth are in the foyer. Small children have started using the side door.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsPlungerBonus',
    title: 'The plunger celebration',
    text: 'A plumber will pay $1,500 for every win over four weeks. All we have to do is hold a plunger in the team photo afterwards.',
    weight: 7, cooldown: 22, when: { weeks: [1, 20] },
    choices: [
      { label: 'Hold the plunger', effects: [{ kind: 'modifier', label: 'Plumber\'s win bonus', trigger: 'win', weeks: 4, effects: [{ kind: 'money', amount: 1_500 }] }, { kind: 'reputation', amount: -1 }], outcome: 'The plunger has its own seat on the bus. It\'s never been used. We asked twice.' },
      { label: 'Photos without plumbing', effects: [{ kind: 'reputation', amount: 2 }], outcome: 'No plunger. The plumber took it well and fixed the tap in the locker room anyway.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsFreeShoes',
    title: 'Free shoes, mostly',
    text: 'A new shoe company will pay us $3,000 to wear its first ever pair. Nobody has played in them yet. The box says "probably".',
    weight: 6, cooldown: 30,
    choices: [
      { label: 'Lace them up', effects: [{ kind: 'money', amount: 3_000 }, { kind: 'squadMorale', amount: -3 }], outcome: 'The money\'s in. The shoes squeak on every step, including on carpet. Nobody can sneak up on anybody.' },
      { label: 'Stay in the old pairs', effects: [{ kind: 'squadMorale', amount: 3 }], outcome: 'The old shoes stay. The company thanked us for our honesty and has changed the box to "nearly".' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsRunOutKid',
    title: 'The baker\'s boy',
    text: 'The baker will give us $2,000 if his son can run out with the starting five. Forty other kids would also like to run out with the starting five.',
    weight: 6, cooldown: 26, when: { nextMatch: 'home' },
    choices: [
      { label: 'Let the boy run out', effects: [{ kind: 'money', amount: 2_000 }, { kind: 'reputation', amount: -1 }], outcome: 'He ran out with the starters and high-fived a referee. He was lovely. The other forty watched him do it.' },
      { label: 'All forty or nobody', effects: [{ kind: 'reputation', amount: 3 }], outcome: 'All forty ran out. It took eleven minutes to get them off. The baker\'s son is in there somewhere, having a great time.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsEnergyDrink',
    title: 'It glows a bit',
    text: 'An energy drink will pay $2,000 for a logo on the seniors\' singlets, or $5,000 to wrap the seniors\' bus as well. The juniors stay out of it either way.',
    weight: 6, cooldown: 36,
    choices: [
      { label: 'Singlets and the bus', effects: [{ kind: 'money', amount: 5_000 }, { kind: 'reputation', amount: -2 }, { kind: 'squadMorale', amount: -2 }], outcome: 'The bus is now bright green and you can see it from the next suburb. Some regulars have asked us to park it around the corner.' },
      { label: 'Just the singlets', effects: [{ kind: 'money', amount: 2_000 }, { kind: 'reputation', amount: -1 }], outcome: 'There\'s a small green logo on the seniors\' singlets. A few people still aren\'t keen. They\'ve got a point.' },
      { label: 'Not for us', effects: [{ kind: 'reputation', amount: 3 }], outcome: 'We said no thanks. A parent who runs the fruit shop dropped off a box of oranges and didn\'t say why.' },
    ],
    defaultChoice: 2,
  },
  {
    id: 'hoopsStoryTime',
    title: 'The book is about a duck',
    text: 'The primary school wants us in for reading week. They\'ll take the whole squad for the day, or just {player} for an hour. The book is about a duck.',
    weight: 6, cooldown: 24, subject: 'any',
    choices: [
      { label: 'Take the whole squad', effects: [{ kind: 'reputation', amount: 4 }, { kind: 'squadMorale', amount: -2 }], outcome: 'Every class got a player. Everyone sat on very small chairs. Two of our big men are still folded up.' },
      { label: 'Send just the one', effects: [{ kind: 'playerMorale', amount: 7 }, { kind: 'reputation', amount: 1 }], outcome: '{player} did a voice for the duck. By lunch he was doing it for the whole school. He\'s still doing it.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsWheelchairGame',
    title: 'A challenge, on wheels',
    text: 'The local wheelchair basketball side wants a game against us, in chairs. Hiring ours is $1,000. Or we could open up the court and watch them play.',
    weight: 5, cooldown: 36,
    choices: [
      { label: 'Take the challenge', effects: [{ kind: 'money', amount: -1_000 }, { kind: 'squadMorale', amount: 6 }, { kind: 'reputation', amount: 3 }], outcome: 'They beat us by 38. Their point guard went past our captain so often that he started to wave. We\'ve asked for a rematch.' },
      { label: 'Host their next game', effects: [{ kind: 'reputation', amount: 3 }], outcome: 'A tight one, settled in the last minute. Our squad sat courtside taking notes, and the good seats had gone by noon.' },
    ],
    defaultChoice: 1,
  },
  {
    id: 'hoopsCentreCourt',
    title: 'Behind the curtain',
    text: 'Our under-14 girls have won eleven straight on court three, behind the curtain. They\'d like a go on centre court. So would their eleven victims.',
    weight: 6, cooldown: 30, when: { nextMatch: 'home' },
    choices: [
      { label: 'Swap our warm-up for it', effects: [{ kind: 'reputation', amount: 3 }, { kind: 'squadMorale', amount: -2 }], outcome: 'They played before us with the good lights on. Twelve straight. Our lot warmed up in the corridor and kept sneaking out to look.' },
      { label: 'Make a night of it ($800)', effects: [{ kind: 'money', amount: -800 }, { kind: 'reputation', amount: 4 }, { kind: 'squadMorale', amount: 2 }], outcome: 'Two games, one ticket, names read out properly. Their captain signed more singlets than ours did.' },
    ],
    defaultChoice: 0,
  },
  {
    id: 'hoopsNapkinPlay',
    title: 'A play from upstairs',
    text: 'The club chair has drawn us a play on a napkin. It\'s got a lot of arrows. It also uses six players.',
    weight: 6, cooldown: 28,
    choices: [
      { label: 'Run it once at training', effects: [{ kind: 'squadMorale', amount: 4 }], outcome: 'We ran it with six. Everyone was open. The chair watched from the door and has gone off to draw another one.' },
      {
        label: 'Explain the five-man rule',
        effects: [
          { kind: 'trainingXp', group: 'squad', amount: 12 },
          {
            kind: 'chance', p: 0.2, risk: true,
            hit: [{ kind: 'boardPatience', amount: -1 }],
            hitNews: ['The chair took the napkin back. The next board meeting had an item called "tone".'],
            missNews: 'The chair laughed, rubbed out one player and asked what the other arrows did.',
          },
        ],
        outcome: 'You talked the chair through it and got on with a proper session. Under the sauce there was half an idea.',
      },
    ],
    defaultChoice: 0,
  },
];
