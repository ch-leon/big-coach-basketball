// tests/match/hoops/clubs.test.ts — the basketball league's clubs and nicknames: all there, all
// different, none of them real, every pairing in kits that can be told apart, and any two of
// them playable in the lab without moving a result.
import { describe, expect, it } from 'vitest';
import { AU_PACK } from '../../../src/content/au';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { labSides, parseTeamId } from '../../../src/match/hoops/sheets';
import { CLUBS, clubById, clubName, clubSides, colourGap, KIT_GAP, kitsFor, LAB_TEAMS, withTeam } from '../../../src/match/hoops/words/clubs';
import { NICKNAMES, nicknamesFor } from '../../../src/match/hoops/words/nicknames';

/**
 * Names that must not turn up: the clubs of the big basketball leagues here and overseas, the
 * Australian second tier, the national teams, and the football and netball clubs everybody
 * knows. Nicknames, as one word each where they have one.
 */
const REAL = [
  // Australia: the men's and women's national leagues, past and present.
  '36ers', 'Bullets', 'Taipans', 'Hawks', 'United', 'Breakers', 'Wildcats', 'Phoenix', 'Kings', 'JackJumpers', 'Jack Jumpers', 'Tigers', 'Crocodiles', 'Crocs', 'Blaze', 'Razorbacks', 'Pirates', 'Giants', 'Magic', 'Titans', 'Dragons', 'Cannons', 'Supercats', 'Falcons', 'Spectres', 'Devils',
  'Lightning', 'Capitals', 'Spirit', 'Boomers', 'Flyers', 'Fire', 'Lynx', 'Flames', 'Rangers', 'Slammers', 'Bluebirds',
  // National teams.
  'Opals', 'Emus', 'Gems', 'Crocs', 'Sapphires', 'Rollers', 'Gliders', 'Goannas', 'Tall Blacks', 'Tall Ferns', 'Pearls',
  // The Australian second tier and the bigger country associations.
  'Meteors', 'Heat', 'Rockets', 'Rays', 'Seahawks', 'Phantoms', 'Force', 'Thunder', 'Power', 'Marlins', 'Dolphins', 'Clippers', 'Suns', 'Mermaids', 'Pioneers', 'Miners', 'Braves', 'Warriors', 'Bandits', 'Cobras', 'Eagles', 'Sharks', 'Buccaneers', 'Redbacks', 'Senators', 'Wolves', 'Lakers', 'Bearcats', 'Rebels', 'Thunderbolts', 'Beez', 'Mavericks', 'Chargers', 'Huskies', 'Tornadoes', 'Rush', 'Panthers', 'Vikings', 'Pearlers',
  // North America.
  'Celtics', 'Nets', 'Knicks', 'Knickerbockers', 'Sixers', '76ers', 'Raptors', 'Bulls', 'Cavaliers', 'Pistons', 'Pacers', 'Bucks', 'Hornets', 'Wizards', 'Nuggets', 'Timberwolves', 'Trail Blazers', 'Blazers', 'Jazz', 'Grizzlies', 'Pelicans', 'Spurs', 'SuperSonics', 'Bobcats', 'Dream', 'Sky', 'Sun', 'Fever', 'Aces', 'Sparks', 'Liberty', 'Mercury', 'Storm', 'Wings', 'Mystics', 'Valkyries', 'Globetrotters',
  // The other codes.
  'Broncos', 'Raiders', 'Bulldogs', 'Sea Eagles', 'Knights', 'Cowboys', 'Eels', 'Rabbitohs', 'Roosters', 'Crows', 'Lions', 'Blues', 'Magpies', 'Bombers', 'Dockers', 'Cats', 'Demons', 'Kangaroos', 'Saints', 'Swans', 'Brumbies', 'Reds', 'Waratahs', 'Firebirds', 'Vixens', 'Swifts', 'Socceroos', 'Matildas', 'Wallabies',
];
const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

describe('the clubs', () => {
  it('has a league’s worth, each complete', () => {
    expect(CLUBS.length).toBeGreaterThanOrEqual(16);
    expect(clubName(clubById('pips')!)).toBe('Orange Pips');
    for (const c of CLUBS) {
      expect(c.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      for (const colour of [c.home.jersey, c.home.trim, c.away.jersey, c.away.trim]) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
      // The ticker's and the scoreboard's budget for a side's name.
      expect(c.nickname.length, c.nickname).toBeLessThanOrEqual(12);
      expect(c.character.length, c.character).toBeLessThanOrEqual(70);
      expect(c.stadium).toBeTruthy();
    }
  });

  it('uses no name twice', () => {
    for (const of of [(c: (typeof CLUBS)[number]) => c.id, (c: (typeof CLUBS)[number]) => c.town, (c: (typeof CLUBS)[number]) => c.nickname, (c: (typeof CLUBS)[number]) => c.stadium, (c: (typeof CLUBS)[number]) => c.character]) {
      expect(new Set(CLUBS.map((c) => plain(of(c)))).size).toBe(CLUBS.length);
    }
  });

  it('is nobody real, and not the rugby league game’s', () => {
    const real = new Set(REAL.map(plain));
    for (const c of CLUBS) {
      expect(real.has(plain(c.nickname)), c.nickname).toBe(false);
      // Nor the singular, nor one hiding as the last word.
      expect(real.has(plain(c.nickname.split(' ').pop()!)), c.nickname).toBe(false);
      for (const rival of AU_PACK.clubs) {
        expect(rival.name.startsWith(c.town), rival.name).toBe(false);
        expect(plain(rival.name).endsWith(plain(c.nickname)), rival.name).toBe(false);
      }
    }
  });
});

describe('the kits', () => {
  it('measures colour as the eye does, near enough', () => {
    expect(colourGap('#123456', '#123456')).toBe(0);
    expect(colourGap('#000000', '#ffffff')).toBeCloseTo(100, 0);
    expect(colourGap('#c62828', '#1e4fa8')).toBeGreaterThan(KIT_GAP);
    expect(colourGap('#c62828', '#b02222')).toBeLessThan(KIT_GAP);
  });

  it('tells any two clubs apart, the visitors changing when they must', () => {
    let changed = 0;
    for (const home of CLUBS) {
      for (const away of CLUBS) {
        const k = kitsFor(home, away);
        expect(colourGap(k.home.jersey, k.away.jersey), `${home.id} v ${away.id}`).toBeGreaterThanOrEqual(KIT_GAP);
        expect(k.home).toBe(home.home);
        if (k.changed) changed++;
      }
    }
    // Including a club against its own second string.
    expect(changed).toBeGreaterThanOrEqual(CLUBS.length);
    expect(changed).toBeLessThan(CLUBS.length * CLUBS.length * 0.5);
  });

  it('shows the trim on the singlet', () => {
    for (const c of CLUBS) for (const k of [c.home, c.away]) expect(colourGap(k.jersey, k.trim), c.id).toBeGreaterThan(30);
  });
});

describe('the nicknames', () => {
  it('is a pool of different ones, short, and suited to the position', () => {
    const all = [...NICKNAMES.any, ...NICKNAMES.big, ...NICKNAMES.small];
    expect(all.length).toBeGreaterThanOrEqual(60);
    expect(new Set(all.map(plain)).size).toBe(all.length);
    for (const n of all) expect(n.length, n).toBeLessThanOrEqual(14);
    expect(nicknamesFor('C')).toContain('Fridge');
    expect(nicknamesFor('PG')).not.toContain('Fridge');
    expect(nicknamesFor('SF')).toEqual(NICKNAMES.any);
  });
});

describe('the clubs in the lab', () => {
  it('offers the two plain sides and every club', () => {
    expect(LAB_TEAMS.slice(0, 2).map((t) => t.id)).toEqual(['red', 'blue']);
    expect(LAB_TEAMS).toHaveLength(CLUBS.length + 2);
    for (const c of CLUBS) expect(LAB_TEAMS).toContainEqual({ id: c.id, name: `${c.nickname}, ${c.town}` });
    // Every id survives the address and its rating and options.
    for (const t of LAB_TEAMS) expect(parseTeamId(`${t.id}72.deep`)).toMatchObject({ id: t.id, rating: 72, rotation: 'deep' });
    expect(withTeam('red72.deep.legs40', 'big-prawns')).toBe('big-prawns72.deep.legs40');
    expect(withTeam('red', 'mozzies')).toBe('mozzies');
  });

  it('plays any two, under their nicknames', () => {
    const c = new HoopLabController(parseHoopLabHash('#hooplab?seed=2&home=big-prawns&away=mozzies70&tick=400'));
    expect(c.runner.cur.teams).toEqual({ home: 'Big Prawns', away: 'Mozzies' });
    expect(parseHoopLabHash(c.address())).toMatchObject({ home: 'big-prawns', away: 'mozzies70', tick: 400 });
    expect(clubSides('mozzies', 'mozzies').away.name).toBe('Mozzies B');
    expect(clubById('nobody')).toBeNull();
  });

  it('changes a side’s name and nothing else, so no result moves', () => {
    expect(clubSides('red', 'blue72.deep')).toEqual(labSides('red', 'blue72.deep'));
    const club = clubSides('pips', 'barrels');
    const bare = labSides('pips', 'barrels');
    expect({ ...club.home, name: '' }).toEqual({ ...bare.home, name: '' });
    expect({ ...club.away, name: '' }).toEqual({ ...bare.away, name: '' });
  });
});
