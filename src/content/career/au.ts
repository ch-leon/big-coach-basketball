// Additional fictional clubs and prototype tier targets only (#573). The
// supported single-league AU pack and its existing clubs are unchanged.
import { AU_PACK } from '../au';
import type { RegionalCareerProfile } from '../../data/divisions';
import { INITIAL_CALENDAR, INITIAL_FINALS_SLOTS, INITIAL_REGULAR_SLOTS, INITIAL_TRIAL_SLOTS } from './calendar';
import { BIG_THREE } from './bigThree';

// The Premier League's Big Three (#840) read their levels from one list. The
// Premier ratingMean (61) is the five ordinary clubs' average, which is what
// the league anchor holds; each Big Three club is anchored to its own level.
const big = BIG_THREE['au-career-3x8']!;

// Version-one hypotheses: 44/54/61 tier centres overlap at their edges, with
// the Premier Big Three (74/76/78) above them; the
// player's 41 target leaves room for original young recruits to reach the top.
// Stars/XP still belong to the progression tuning pass, annual caps to finance.
export const AU_CAREER_PROFILE: RegionalCareerProfile = {
  id: 'au-career-3x8', version: 1, pack: 'au', slotCount: 25,
  calendarSlots: INITIAL_CALENDAR, trialSlots: INITIAL_TRIAL_SLOTS,
  startingDivisionId: 'au-local', startingSquad: { firstGrade: 41, depthGap: 8, heroes: 1, size: 10 },
  clubs: [
    ...AU_PACK.clubs.map(c => ({ id: c.id, name: c.name, colors: [...c.colors] as [string, string] })),
    { id: 'rival-au-bellbirds', name: 'Orange Pips', colors: ['#ff8a1f', '#1f5c2e'] },
    { id: 'rival-au-cutters', name: 'Bundaberg Barrels', colors: ['#6a2bb0', '#ffcf4a'] },
    { id: 'rival-au-saltbush', name: 'Longreach Longnecks', colors: ['#5b3415', '#f2b45a'] },
    { id: 'rival-au-fireflies', name: 'Mildura Mozzies', colors: ['#7a1f4f', '#c9e265'] },
    { id: 'rival-au-breakers', name: 'Warrnambool Wharfies', colors: ['#1c2f5c', '#ff7a3d'] },
    { id: 'rival-au-timberjacks', name: 'Echuca Paddlers', colors: ['#c2185b', '#fff0f5'] },
    { id: 'rival-au-sandpipers', name: 'Wyong Bin Chickens', colors: ['#2b2b30', '#ff9eb5'] },
    { id: 'rival-au-miners', name: 'Kalgoorlie Pickaxes', colors: ['#4a4e57', '#ffd447'] },
  ],
  divisions: [
    { id: 'au-local', name: 'Local League', rank: 0, regularRounds: 14, regularSlots: INITIAL_REGULAR_SLOTS, finalsSlots: INITIAL_FINALS_SLOTS, finalsSize: 4, ratingMean: 44, entrants: [
      { clubId: 'player', strength: 44 },
      { clubId: 'rival-au-bellbirds', strength: 38 },
      { clubId: 'rival-larrikins', strength: 40 },
      { clubId: 'rival-brollys', strength: 42 },
      { clubId: 'rival-au-cutters', strength: 44 },
      { clubId: 'rival-scorpions', strength: 46 },
      { clubId: 'rival-au-saltbush', strength: 48 },
      { clubId: 'rival-diggers', strength: 50 },
    ] },
    { id: 'au-championship', name: 'Championship', rank: 1, regularRounds: 14, regularSlots: INITIAL_REGULAR_SLOTS, finalsSlots: INITIAL_FINALS_SLOTS, finalsSize: 4, ratingMean: 54, entrants: [
      { clubId: 'rival-au-fireflies', strength: 47 },
      { clubId: 'rival-gulls', strength: 49 },
      { clubId: 'rival-mariners', strength: 51 },
      { clubId: 'rival-au-breakers', strength: 53 },
      { clubId: 'rival-swagmen', strength: 55 },
      { clubId: 'rival-au-timberjacks', strength: 57 },
      { clubId: 'rival-brumbies', strength: 59 },
      { clubId: 'rival-drovers', strength: 61 },
    ] },
    { id: 'au-premier', name: 'Premier League', rank: 2, regularRounds: 14, regularSlots: INITIAL_REGULAR_SLOTS, finalsSlots: INITIAL_FINALS_SLOTS, finalsSize: 4, ratingMean: 61, entrants: [
      { clubId: 'rival-au-sandpipers', strength: 57 },
      { clubId: 'rival-crocs', strength: 59 },
      { clubId: 'rival-cyclones', strength: 61 },
      { clubId: 'rival-au-miners', strength: 63 },
      { clubId: 'rival-thunder', strength: 65 },
      { clubId: 'rival-stingrays', strength: big['rival-stingrays']! },
      { clubId: 'rival-wolves', strength: big['rival-wolves']! },
      { clubId: 'rival-reapers', strength: big['rival-reapers']! },
    ] },
  ],
};
