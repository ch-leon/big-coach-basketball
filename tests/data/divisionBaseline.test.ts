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
// Re-captured on 19 Dec 2026 when strong rivals' best men got their Gold star trait (Specials 5/6, #1584;
// au was 562bcb58…, uk was 48909775…).
// Includes people, fixture IDs/pairings, frozen tie orders, trials, cup and RNG.
// Check the save format separately. New reward, club and mission records must start empty.
const baseline = {
  au: '685a0cb10bbe443489a0ebab831853e73f05d0a9a57303f314e4be0c778117df',
  uk: 'cdc482f25437400c5d3c2a02f87e9c6846a390d2a842e5512e91c1d49ea5b09f',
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
