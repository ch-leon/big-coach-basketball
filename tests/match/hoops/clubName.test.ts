import { describe, expect, it } from 'vitest';
import { CLUBS, clubName } from '../../../src/match/hoops/words/clubs';
import { clubNickname, splitClubName } from '../../../src/match/hoops/words/clubName';

describe('a club’s name in two halves', () => {
  it('comes apart between the town and the nickname, for every club', () => {
    for (const c of CLUBS) expect(splitClubName(clubName(c)), clubName(c)).toEqual({ place: c.town, nickname: c.nickname });
  });

  it('takes the last word of anybody else’s, and a one-word name whole', () => {
    expect(splitClubName(' Broken Hill  Brollys ')).toEqual({ place: 'Broken Hill', nickname: 'Brollys' });
    expect(splitClubName('Crushers')).toEqual({ place: 'Crushers', nickname: 'Crushers' });
    expect(splitClubName('Road Trains')).toEqual({ place: 'Road Trains', nickname: 'Road Trains' });
    expect(clubNickname('Phone Test FC')).toBe('Test FC');
    expect(clubNickname('Wyong Bin Chickens')).toBe('Bin Chickens');
  });
});
