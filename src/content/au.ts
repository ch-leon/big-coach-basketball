// src/content/au.ts — the league's own content: an invented Aussie competition. config.ts and
// src/data/* re-export these values under their own names.
//
// The league and the words are exported on their own as well: workers read only those, so the
// clubs, names and card text stay out of their bundles.
import type { ContentPack, LeagueShape, Vocabulary } from './pack';

export const AU_LEAGUE: LeagueShape = {
  seasonRounds: 24,  // home & away vs 15 rivals + repeats
  finalsWeeks: 3,    // weeks 25-27 if qualified
  onField: 5,
  forfeitScore: 20,
  squadMin: 10,
  squadCap: 12,
  // config.ts LEAGUE (N5, #140; #148) says what each of these does.
  rating: {
    MEAN: 55,
    START_STARS: 1,
    START_FIRST_GRADE: 52,
    START_DEPTH_GAP: 8,
    POOL_BELOW: 3,
  },
};

export const AU_VOCAB: Vocabulary = {
  iqStat: 'Hoops IQ',
  sport: 'hoops',
  stadiumSigns: {
    food: 'MEAT PIES',
    sport: 'HOOPS',
    home: 'GO TEAM',
    snack: 'SNAGS',
    score: 'FROM DOWNTOWN',
    away: 'WELCOME',
    cheer: 'GO HARD',
  },
};

export const AU_PACK: ContentPack = {
  id: 'au',
  league: AU_LEAGUE,

  // The 15 fictional rival clubs (BAK-184, WU-7), under the basketball clubs' names
  // and home colours (#90; match/hoops/words/clubs.ts). Invented Aussie flavour ONLY:
  // no real club names or trademarks. The ids are older than the names and stay, as
  // saves and seeds key on them; data/rivalClubs.ts says which club each one is, and
  // tests/data/rivalClubs.test.ts keeps the two lists the same. Each club carries two hex
  // kit colours (cosmetic) and a `strength` baseline (42–70, spread around
  // LEAGUE.MEAN) that seeds each rival's squad at a new game (systems/rivals.ts),
  // rival team sheets (src/match/club/sheets.ts teamSheetFromRival) and the
  // cheap round sim. `strength` is spread across the 42–70 band, two points apart
  // and centred on LEAGUE.MEAN (a mix of cellar-dwellers, mid-table sides and
  // title contenders) so the ladder has a believable shape before the player's
  // results land: a 35 side lost every week and a 78 side ran away (#140). ids
  // are stable, kebab-case, and prefixed `rival-` so they never collide with the
  // player's `'player'` id. New games only — a save's rivals keep the strength
  // their squads give them.
  clubs: [
    { id: 'rival-reapers', name: 'Ballina Big Prawns', colors: ['#e8552d', '#ffe3cf'], strength: 70 },
    { id: 'rival-wolves', name: 'Kingaroy Peanuts', colors: ['#a4642c', '#ffe9c2'], strength: 68 },
    { id: 'rival-thunder', name: 'Deniliquin Doughnuts', colors: ['#e0479e', '#fff1d6'], strength: 63 },
    { id: 'rival-cyclones', name: 'Mount Gambier Sinkholes', colors: ['#123c7a', '#7fe0ff'], strength: 61 },
    { id: 'rival-brumbies', name: 'Innisfail Cassowaries', colors: ['#1494c4', '#c81d25'], strength: 56 },
    { id: 'rival-mariners', name: 'Kiama Blowholes', colors: ['#0f6f8c', '#e6fbff'], strength: 52 },
    { id: 'rival-diggers', name: 'Coober Pedy Burrowers', colors: ['#a8752e', '#4ff0dc'], strength: 48 },
    { id: 'rival-scorpions', name: 'Burnie Blowflies', colors: ['#0d6b52', '#d6a8ff'], strength: 46 },
    { id: 'rival-crocs', name: 'Ceduna Oysters', colors: ['#6d6a8a', '#f5eefc'], strength: 59 },
    { id: 'rival-swagmen', name: 'Yeppoon Yabbies', colors: ['#5d7a1f', '#ffe9c7'], strength: 54 },
    { id: 'rival-gulls', name: 'Byron Bay Bluebottles', colors: ['#2f4fd0', '#c9f2ff'], strength: 50 },
    { id: 'rival-brollys', name: 'Tully Gumboots', colors: ['#1f7a3a', '#ffe14d'], strength: 44 },
    { id: 'rival-stingrays', name: 'Birdsville Mirages', colors: ['#b3401f', '#ffe08a'], strength: 65 },
    { id: 'rival-drovers', name: 'Alice Road Trains', colors: ['#8c2f1b', '#ffc23d'], strength: 57 },
    { id: 'rival-larrikins', name: 'Tamworth Twangers', colors: ['#b8860b', '#2a1a08'], strength: 42 },
  ],

  // Fictional name pools (BAK-166; #398). Invented surnames only: Anglo-Australian,
  // Pacific- and Māori-sounding, and sport-flavoured ones for fun. None is a
  // current NRL or NRLW player's surname, a pun or a clip of one, or a well-known
  // sporting name, past or from another code (tests/content/names.test.ts holds
  // the block list; replace a name in its place, so no other name moves). Order
  // matters: the seeded picker indexes into them, so reordering renames every
  // generated player in a new career (a save keeps the names it has).
  names: {
    first: [
      'Jarrah', 'Kobi', 'Reece', 'Tane', 'Bailey', 'Cooper', 'Kade', 'Jaxon',
      'Ryder', 'Hayden', 'Brayden', 'Lachie', 'Beau', 'Digger', 'Macca',
      'Nash', 'Zane', 'Corey', 'Blake', 'Darcy', 'Flynn', 'Hunter', 'Jett',
      'Kane', 'Levi', 'Marley', 'Nate', 'Ollie', 'Rhys', 'Sonny', 'Tyrese',
      'Wade', 'Xavier', 'Zeke', 'Angus', 'Bodhi', 'Cruz', 'Deakin', 'Ezra',
      'Finn', 'Archie', 'Brodie', 'Cash', 'Dane', 'Eli', 'Fletcher', 'Harley',
      'Isaac', 'Jed', 'Koa', 'Lenny', 'Mitch', 'Rafe', 'Rocco', 'Sione',
      'Taj', 'Toby', 'Wiremu', 'Sully', 'Tama',
    ],
    last: [
      'Pembrook', 'Dribbleford', 'Mauafetu', 'Thornwell', 'Bumpus', 'Faleupolu',
      'Gallagan', 'Chargeworth', 'Fonoti', 'Wexbury', 'Rimmerton', 'Vaitohi',
      'Cobbleton', 'Courtworth', 'Tavaleosa', 'Brackenby', 'Hoopworth', 'Lefaga',
      'Quartermaine', 'Bootle', 'Moengaroa', 'Radbourne', 'Steplock', 'Haumate',
      'Whitbread', 'Draymore', 'Whakarua', 'Yeomans', 'Muddock', 'Ngatoro',
      'Wolstenby', 'Binnington', 'Tamihana', 'Iliffe', 'Fastbrook', 'Kahutia',
      'Edmunds', 'Swisher', 'Hetaraka', 'Kestwick', 'Ironbark', 'Sefoleva',
      'Addison', 'Ballantry', 'Paewai', 'Ashgrove', 'Wingfield', 'Rewiti',
      'Dunmore', 'Sidestepney', 'Faleolo', 'Bombscombe', 'Bounceby', 'Fenuamea',
      'Wardrop', 'Stampton', 'Penhallow', 'Leggett', 'Threelingham', 'Mudsworth',
    ],
  },

  vocab: AU_VOCAB,

  events: {
    // The end-of-season trip (#324, #325): card `baliTrip`, flag `baliIncident`.
    trip: {
      destination: 'Bali',
      title: 'Bali with the boys',
      text: 'Season\'s done. The boys want Bali. The tour organiser has ordered matching singlets. He\'s still working on the flight home.',
      outcome: 'The boys are off to Bali. The singlets say “Touring Side”. Someone\'s had it printed on the back and front.',
      hitNews: [
        '{player} missed the flight home and put the new fare on the club card. He posted a video asking the boys to hold the plane.',
      ],
      missNews: 'Everyone made it home, including the bloke who bought a second suitcase for the matching singlets.',
    },
    cardText: {},
  },
};
