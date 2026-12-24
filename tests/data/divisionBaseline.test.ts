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
// Re-captured the same day when salaries went up for a squad of 12 (#102; au was bc64b97b…). At the old salary rate
// the digest was unchanged, so only what players are paid moved.
// And again on 25 Dec 2026 when new careers opened with $90,000 (#102; au was 30f5a965…). At $60,000 the digest was unchanged.
// Includes people, fixture IDs/pairings, frozen tie orders, trials, cup and RNG.
// Check the save format separately. New reward, club and mission records must start empty.
const baseline = {
  au: '69270256d7bb5245b919ba7f80dff00dfaf0e5043d7035c469faeee7921a9f84',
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
