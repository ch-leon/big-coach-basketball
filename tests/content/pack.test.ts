import { describe, it, expect } from 'vitest';
import { AU_PACK, activeLeague, activePack, activeVocab, type ContentPack } from '../../src/content';
import { MIN_NAMES, inlineIqStat, validatePack } from '../../src/content/pack';
import * as config from '../../src/config';
import { RIVAL_CLUBS } from '../../src/data/league';
import { FIRST_NAMES, SURNAMES } from '../../src/data/names';
import { EVENT_CARDS, cardById, withCardText } from '../../src/data/events';

// Content packs (GitHub #361). The AU pack is today's game: these are the values
// the game shipped with before packs, written out so a slip in the move shows.

describe('AU pack', () => {
  it('is the active pack', () => {
    expect(activePack()).toBe(AU_PACK);
    expect(AU_PACK.id).toBe('au');
  });

  it("holds today's league shape and rating block", () => {
    expect(AU_PACK.league).toEqual({
      seasonRounds: 24,
      finalsWeeks: 3,
      onField: 5,
      forfeitScore: 20,
      squadMin: 10,
      squadCap: 12,
      rating: { MEAN: 55, START_STARS: 1, START_FIRST_GRADE: 52, START_DEPTH_GAP: 8, POOL_BELOW: 3 },
    });
  });

  it("holds today's 15 clubs with their ids, colours and strengths", () => {
    // Home coordinates are additive; the original identities and balance stay pinned.
    expect(AU_PACK.clubs.map(({ id, name, colors, strength }) => ({ id, name, colors, strength }))).toEqual([
      { id: 'rival-reapers', name: 'Alice Road Trains', colors: ['#8c2f1b', '#ffc23d'], strength: 70 },
      { id: 'rival-wolves', name: 'Deniliquin Doughnuts', colors: ['#e0479e', '#fff1d6'], strength: 68 },
      { id: 'rival-thunder', name: 'Kingaroy Peanuts', colors: ['#a4642c', '#ffe9c2'], strength: 63 },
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
      { id: 'rival-drovers', name: 'Ballina Big Prawns', colors: ['#e8552d', '#ffe3cf'], strength: 57 },
      { id: 'rival-larrikins', name: 'Tamworth Twangers', colors: ['#b8860b', '#2a1a08'], strength: 42 },
    ]);
  });

  it("holds today's name pools, in order (#398: invented, 60 × 60)", () => {
    expect(AU_PACK.names.first).toEqual([
      'Jarrah', 'Kobi', 'Reece', 'Tane', 'Bailey', 'Cooper', 'Kade', 'Jaxon',
      'Ryder', 'Hayden', 'Brayden', 'Lachie', 'Beau', 'Digger', 'Macca',
      'Nash', 'Zane', 'Corey', 'Blake', 'Darcy', 'Flynn', 'Hunter', 'Jett',
      'Kane', 'Levi', 'Marley', 'Nate', 'Ollie', 'Rhys', 'Sonny', 'Tyrese',
      'Wade', 'Xavier', 'Zeke', 'Angus', 'Bodhi', 'Cruz', 'Deakin', 'Ezra',
      'Finn', 'Archie', 'Brodie', 'Cash', 'Dane', 'Eli', 'Fletcher', 'Harley',
      'Isaac', 'Jed', 'Koa', 'Lenny', 'Mitch', 'Rafe', 'Rocco', 'Sione',
      'Taj', 'Toby', 'Wiremu', 'Sully', 'Tama',
    ]);
    expect(AU_PACK.names.last).toEqual([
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
    ]);
  });

  it("holds today's words", () => {
    expect(AU_PACK.vocab.iqStat).toBe('Hoops IQ');
    expect(inlineIqStat(AU_PACK)).toBe('hoops IQ');
    expect(AU_PACK.vocab.sport).toBe('hoops');
    expect(AU_PACK.vocab.stadiumSigns).toEqual({
      food: 'MEAT PIES', sport: 'HOOPS', home: 'GO TEAM', snack: 'SNAGS', score: 'FROM DOWNTOWN', away: 'WELCOME', cheer: 'GO HARD',
    });
  });

  it('passes its own checks', () => {
    expect(validatePack(AU_PACK)).toEqual([]);
  });
});

describe('the season-end trip card', () => {
  it('keeps its card ids and flag id (saves store them)', () => {
    const trip = cardById('baliTrip')!;
    expect(trip).toBeDefined();
    expect(cardById('baliHangover')?.when?.offer).toBe('followUp');
    const chance = trip.choices[0]!.effects.find((e) => e.kind === 'chance');
    expect(chance && chance.kind === 'chance' && chance.hit).toContainEqual({ kind: 'flag', id: 'baliIncident' });
  });

  it("reads today's text from the pack", () => {
    const trip = cardById('baliTrip')!;
    expect(trip.title).toBe('Bali with the boys');
    expect(trip.text).toBe(AU_PACK.events.trip.text);
    expect(trip.choices[0]!.outcome).toBe(AU_PACK.events.trip.outcome);
    const chance = trip.choices[0]!.effects.find((e) => e.kind === 'chance');
    expect(chance?.kind === 'chance' && chance.hitNews).toEqual(AU_PACK.events.trip.hitNews);
    expect(chance?.kind === 'chance' && chance.missNews).toBe(AU_PACK.events.trip.missNews);
    expect(AU_PACK.events.trip.destination).toBe('Bali');
  });

  it('leaves the deck as it is when the pack overrides no card', () => {
    expect(AU_PACK.events.cardText).toEqual({});
    expect(withCardText(EVENT_CARDS, {})).toBe(EVENT_CARDS);
  });

  it("puts a pack's text on a card and leaves its id, effects and the rest of the deck", () => {
    const deck = withCardText(EVENT_CARDS, { baliTrip: { title: 'Trip to Magaluf' } });
    const trip = deck.find((c) => c.id === 'baliTrip')!;
    expect(trip.title).toBe('Trip to Magaluf');
    expect(trip.text).toBe(cardById('baliTrip')!.text);
    expect(trip.choices).toBe(cardById('baliTrip')!.choices);
    expect(deck.filter((c) => c.id !== 'baliTrip')).toEqual(EVENT_CARDS.filter((c) => c.id !== 'baliTrip'));
  });
});

describe('re-exported constants', () => {
  it("the workers' accessors give the active pack's own sections", () => {
    expect(activeLeague()).toBe(activePack().league);
    expect(activeVocab()).toBe(activePack().vocab);
  });

  it('config.ts reads the active pack', () => {
    const { league } = activePack();
    expect(config.SEASON_ROUNDS).toBe(league.seasonRounds);
    expect(config.FINALS_WEEKS).toBe(league.finalsWeeks);
    expect(config.WEEKS_PER_SEASON).toBe(league.seasonRounds + league.finalsWeeks);
    expect(config.ON_FIELD).toBe(league.onField);
    expect(config.FORFEIT_SCORE).toBe(league.forfeitScore);
    expect(config.SQUAD_MIN).toBe(league.squadMin);
    expect(config.SQUAD_CAP).toBe(league.squadCap);
    expect(config.LEAGUE).toBe(league.rating);
  });

  it('data/league.ts and data/names.ts read the active pack', () => {
    expect(RIVAL_CLUBS).toBe(activePack().clubs);
    expect(FIRST_NAMES).toBe(activePack().names.first);
    expect(SURNAMES).toBe(activePack().names.last);
  });
});

/** A small pack that is not AU: other clubs, other names, another trip. */
function fakePack(over: Partial<ContentPack> = {}): ContentPack {
  const names = (stem: string): string[] => Array.from({ length: MIN_NAMES }, (_, i) => `${stem}${i}`);
  return {
    id: 'test',
    league: { seasonRounds: 10, finalsWeeks: 2, onField: 13, forfeitScore: 20, squadMin: 17, squadCap: 25, rating: { MEAN: 50, START_STARS: 1, START_FIRST_GRADE: 48, START_DEPTH_GAP: 6, POOL_BELOW: 2 } },
    clubs: [
      { id: 'rival-rovers', name: 'Riverside Rovers', colors: ['#112233', '#ffeedd'], strength: 50 },
      { id: 'rival-saints', name: 'Seaside Saints', colors: ['#aa0000', '#ffffff'], strength: 55 },
    ],
    names: { first: names('First'), last: names('Last') },
    vocab: {
      iqStat: 'Game Sense',
      sport: 'league',
      stadiumSigns: { food: 'PASTIES', sport: 'LEAGUE', home: 'COME ON', snack: 'CHIPS', score: 'FROM DOWNTOWN', away: 'WELCOME', cheer: 'UP THE ROVERS' },
    },
    events: {
      trip: {
        destination: 'Magaluf',
        title: 'Trip to Magaluf',
        text: 'The season is done and the squad wants a week in Magaluf.',
        outcome: 'The squad is off to Magaluf.',
        hitNews: ['{player} missed the flight home. The club has stood him down.'],
        missNews: 'Nothing came back from Magaluf but sunburn.',
      },
      cardText: { baliHangover: { text: 'A sponsor saw the Magaluf footage.' } },
    },
    ...over,
  };
}

describe('validatePack', () => {
  it('accepts a minimal pack with other clubs and other trip text', () => {
    const pack = fakePack();
    expect(validatePack(pack)).toEqual([]);
    expect(inlineIqStat(pack)).toBe('game Sense');
  });

  it('rejects clubs that share an id, or use the player id', () => {
    const [a, b] = fakePack().clubs;
    expect(validatePack(fakePack({ clubs: [a!, { ...b!, id: a!.id }] }))).toEqual([`club id "${a!.id}" is used twice`]);
    expect(validatePack(fakePack({ clubs: [{ ...a!, id: 'player' }] }))).toHaveLength(1);
  });

  it('rejects a club without two hex colours', () => {
    const [a] = fakePack().clubs;
    const bad = { ...a!, colors: ['#112233', 'red'] as [string, string] };
    expect(validatePack(fakePack({ clubs: [bad] }))).toEqual([`club "${a!.id}" needs two hex colours`]);
  });

  it('rejects too few names', () => {
    const pack = fakePack();
    const short = fakePack({ names: { first: pack.names.first.slice(0, MIN_NAMES - 1), last: pack.names.last } });
    expect(validatePack(short)).toEqual([`first names: ${MIN_NAMES - 1} unique, need ${MIN_NAMES}`]);
  });

  it('rejects a season with no rounds', () => {
    const pack = fakePack();
    expect(validatePack(fakePack({ league: { ...pack.league, seasonRounds: 0 } }))).toHaveLength(1);
    expect(validatePack(fakePack({ league: { ...pack.league, seasonRounds: -3 } }))).toHaveLength(1);
  });

  it('rejects a squad that cannot field a side, and an empty league', () => {
    const pack = fakePack();
    expect(validatePack(fakePack({ league: { ...pack.league, squadMin: 12 } }))).toEqual(['squadMin 12 cannot field 13']);
    expect(validatePack(fakePack({ clubs: [] }))).toEqual(['pack has no clubs']);
  });
});

