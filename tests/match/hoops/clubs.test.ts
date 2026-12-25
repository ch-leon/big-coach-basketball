// tests/match/hoops/clubs.test.ts — the basketball league's clubs and nicknames: all there, all
// different, none of them real, and any two of
// them playable in the lab without moving a result.
import { isPlayBook, PLAY_IDS } from '../../../src/match/club/plans';
import { describe, expect, it } from 'vitest';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import clubLeagues from '../../../src/match/hoops/balance/club-leagues.json';
import { labSides, parseTeamId, ROTATIONS } from '../../../src/match/hoops/sheets';
import { CLUBS, clubById, clubName, clubSides, LAB_TEAMS, withTeam } from '../../../src/match/hoops/words/clubs';
import { BEHIND_BY, CLUB_STYLES, clubStyle } from '../../../src/match/hoops/words/styles';
import { DEFENCES, OFFENCES } from '../../../src/match/hoops/tactics';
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

  it('is nobody real', () => {
    const real = new Set(REAL.map(plain));
    for (const c of CLUBS) {
      expect(real.has(plain(c.nickname)), c.nickname).toBe(false);
      // Nor the singular, nor one hiding as the last word.
      expect(real.has(plain(c.nickname.split(' ').pop()!)), c.nickname).toBe(false);
    }
  });
});

describe('the styles', () => {
  const styles = CLUBS.map((c) => clubStyle(c.id)!);

  it('gives every club, and nobody else, a plan, a second plan and a named coach', () => {
    // With the coach's own club, three leagues of eight.
    expect(CLUBS).toHaveLength(23);
    expect(Object.keys(CLUB_STYLES).sort()).toEqual(CLUBS.map((c) => c.id).sort());
    expect(new Set(styles.map((s) => plain(s.coach))).size).toBe(CLUBS.length);
    for (const s of styles) {
      expect(OFFENCES).toContain(s.offence);
      expect(DEFENCES).toContain(s.defence);
      expect(ROTATIONS).toContain(s.rotation);
      // What it does when it is behind is a change, or there is nothing to see coming.
      expect({ ...s.behind }, s.coach).not.toEqual({ offence: s.offence, defence: s.defence });
    }
  });

  it('has its own three lines for each coach, short enough for a card', () => {
    const lines = styles.flatMap((s) => [s.before, s.won, s.lost]);
    expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(70);
  });

  it('spreads the plans, so no season is one match repeated', () => {
    const count = (of: (s: (typeof styles)[number]) => string) => styles.reduce<Record<string, number>>((n, s) => ({ ...n, [of(s)]: (n[of(s)] ?? 0) + 1 }), {});
    for (const o of OFFENCES) expect(count((s) => s.offence)[o], o).toBeGreaterThanOrEqual(3);
    for (const d of DEFENCES) expect(count((s) => s.defence)[d], d).toBeGreaterThanOrEqual(5);
    for (const r of ROTATIONS) expect(count((s) => s.rotation)[r], r).toBeGreaterThanOrEqual(4);
    // No offence and defence pair belongs to more than four clubs.
    expect(Math.max(...Object.values(count((s) => `${s.offence}/${s.defence}`)))).toBeLessThanOrEqual(4);
  });

  it('gives each club two or three set plays, and every play to at least four clubs', () => {
    for (const s of styles) expect(isPlayBook([...s.plays]) && s.plays.length, s.coach).toBeGreaterThanOrEqual(2);
    for (const id of PLAY_IDS) expect(styles.filter((s) => s.plays.includes(id)).length, id).toBeGreaterThanOrEqual(4);
  });

  it('is measured as it is: the league balance plan has each club playing its own style', () => {
    const plan = (id: string) => { const s = clubStyle(id)!; return `${s.offence}.${s.defence}.${s.rotation}.down${BEHIND_BY}${s.behind.offence}-${s.behind.defence}.${s.plays.join('.')}`; };
    for (const { name, with: sides } of clubLeagues.scenarios) {
      const [home, away] = name.split(' v ') as [string, string];
      expect(sides, name).toEqual({ home: plan(home), away: plan(away) });
    }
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
