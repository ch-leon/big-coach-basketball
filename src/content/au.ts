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

  // The 15 fictional rival clubs (BAK-184, WU-7). Invented Aussie
  // flavour ONLY: no real club names or trademarks, and no nickname another
  // code's club is known by (#398: the Brumbies and the Mariners became the
  // Bushrangers and the Marlins; their ids stay, as saves and seeds key on them;
  // tests/content/names.test.ts blocks the NRL nicknames). Each club carries two hex
  // kit colours (cosmetic) and a `strength` baseline (42–70, spread around
  // LEAGUE.MEAN) that seeds each rival's squad at a new game (systems/rivals.ts),
  // rival team sheets (src/match/league/sheets.ts teamSheetFromRival) and the
  // cheap round sim. `strength` is spread across the 42–70 band, two points apart
  // and centred on LEAGUE.MEAN (a mix of cellar-dwellers, mid-table sides and
  // title contenders) so the ladder has a believable shape before the player's
  // results land: a 35 side lost every week and a 78 side ran away (#140). ids
  // are stable, kebab-case, and prefixed `rival-` so they never collide with the
  // player's `'player'` id. New games only — a save's rivals keep the strength
  // their squads give them.
  clubs: [
    { id: 'rival-reapers', name: 'Redcliffe Reapers', colors: ['#8e1c1c', '#f2c14e'], strength: 70 },
    { id: 'rival-wolves', name: 'Woolloomooloo Wolves', colors: ['#37474f', '#b0bec5'], strength: 68 },
    { id: 'rival-thunder', name: 'Toowoomba Thunder', colors: ['#1a237e', '#ffd54f'], strength: 63 },
    { id: 'rival-cyclones', name: 'Cairns Cyclones', colors: ['#00695c', '#e0f2f1'], strength: 61 },
    { id: 'rival-brumbies', name: 'Ballarat Bushrangers', colors: ['#4e342e', '#d7a86e'], strength: 56 },
    { id: 'rival-mariners', name: 'Mackay Marlins', colors: ['#01579b', '#4fc3f7'], strength: 52 },
    { id: 'rival-diggers', name: 'Dubbo Diggers', colors: ['#5d4037', '#a1887f'], strength: 48 },
    { id: 'rival-scorpions', name: 'Shellharbour Scorpions', colors: ['#212121', '#ff7043'], strength: 46 },
    { id: 'rival-crocs', name: 'Katherine Crocs', colors: ['#33691e', '#aed581'], strength: 59 },
    { id: 'rival-swagmen', name: 'Wagga Swagmen', colors: ['#4a148c', '#ce93d8'], strength: 54 },
    { id: 'rival-gulls', name: 'Geelong Gulls', colors: ['#0d47a1', '#ffffff'], strength: 50 },
    { id: 'rival-brollys', name: 'Broken Hill Brollys', colors: ['#bf360c', '#ffcc80'], strength: 44 },
    { id: 'rival-stingrays', name: 'Southport Stingrays', colors: ['#006064', '#80deea'], strength: 65 },
    { id: 'rival-drovers', name: 'Darwin Drovers', colors: ['#3e2723', '#ffb300'], strength: 57 },
    { id: 'rival-larrikins', name: 'Launceston Larrikins', colors: ['#1b5e20', '#c5e1a5'], strength: 42 },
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
