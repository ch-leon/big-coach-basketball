import { createHash } from 'node:crypto';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { preparePack, selectPack } from '../../src/content';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import { UK_CAREER_PROFILE } from '../../src/content/career/uk';
import { createNewGame, openClubLoop, openMiniMissions } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX } from '../../src/core/storageKeys';
import { setupStructuralDivisionCareer } from '../../src/systems/divisionCareer';
beforeAll(async () => { await preparePack('uk'); });
afterEach(() => { setCareerNamespace(null); selectPack('au'); });
// Captured from immutable main 03812a1618b80fbc1348bd6b0966b3df704e9b7a, then
// re-captured once when the Premier Big Three changed the authored world (#840), and again on 4 Dec 2026
// when a new career's own club started with 10 players (au was 54aa6992…, uk was 7ee60842…).
// The AU digest was recomputed on main at 544b2bf with retired rival coordinates removed.
// Includes people, fixture IDs/pairings, frozen tie orders, trials, cup and RNG.
// Check the save format separately. New reward, club and mission records must start empty.
const baseline = {
  au: '562bcb58487136006cb1b1a66c00f18b1fedd679bfbb6a335042befe28a6f632',
  uk: '489097758958db9ada0d96d512549e34ba34d21566eebadd3dd5f6b5e5f3b44c',
};
it.each(['au', 'uk'] as const)('preserves the complete %s developer world during schedule extraction', pack => {
  selectPack(pack); setCareerNamespace(DEV_TEST_PREFIX);
  createNewGame('Schedule witness', 574, pack === 'uk' ? { pack: 'uk', home: { town: 'Here', country: 'GB' } } : {});
  const state = setupStructuralDivisionCareer(pack === 'uk' ? UK_CAREER_PROFILE : AU_CAREER_PROFILE, 574);
  const { version: _version, competitionRewards, clubLoop, miniMissions, ...unchanged } = state;
  expect(competitionRewards).toEqual([]);
  expect(clubLoop).toEqual(openClubLoop(1));
  expect(miniMissions).toEqual(openMiniMissions(1));
  expect(createHash('sha256').update(JSON.stringify(unchanged)).digest('hex')).toBe(baseline[pack]);
});
