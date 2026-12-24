import { createHash } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { AU_CAREER_PROFILE } from '../../src/content/career/au';
import { createNewGame, openClubLoop, openMiniMissions } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { DEV_TEST_PREFIX } from '../../src/core/storageKeys';
import { setupStructuralDivisionCareer } from '../../src/systems/divisionCareer';
afterEach(() => { setCareerNamespace(null); });
// Captured from immutable main 03812a1618b80fbc1348bd6b0966b3df704e9b7a, then
// re-captured once when the Premier Big Three changed the authored world (#840), and again on 4 Dec 2026
// when a new career's own club started with 10 players (au was 54aa6992…, uk was 7ee60842…).
// The AU digest was recomputed on main at 544b2bf with retired rival coordinates removed.
// Re-captured on 19 Dec 2026 when strong rivals' best men got their Gold star trait (Specials 5/6, #1584;
// au was 562bcb58…, uk was 48909775…).
// Re-captured on 24 Dec 2026 when the club game moved to basketball: positions, squads of 12, height, no uk pack.
// Again that day when the rivals took the basketball clubs' names and colours (#90; au was bc64b97b…).
// With the older names and colours put back it was the same world to the byte.
// Re-captured on 25 Dec 2026 when salaries went up and new careers opened with $90,000 (#102; au was 37764545…).
// At the old salary rate and $60,000 it was the same world to the byte.
// Includes people, fixture IDs/pairings, frozen tie orders, trials, cup and RNG.
// Check the save format separately. New reward, club and mission records must start empty.
const baseline = {
  au: 'bc62264a33878de17a33176eb6d2d0a9111b0bf85726d7ee8579d5fdab14ac2d',
};
it.each(['au'] as const)('preserves the complete %s developer world during schedule extraction', pack => {
  setCareerNamespace(DEV_TEST_PREFIX);
  createNewGame('Schedule witness', 574);
  const state = setupStructuralDivisionCareer(AU_CAREER_PROFILE, 574);
  const { version: _version, competitionRewards, clubLoop, miniMissions, ...unchanged } = state;
  expect(competitionRewards).toEqual([]);
  expect(clubLoop).toEqual(openClubLoop(1));
  expect(miniMissions).toEqual(openMiniMissions(1));
  expect(createHash('sha256').update(JSON.stringify(unchanged)).digest('hex')).toBe(baseline[pack]);
});
