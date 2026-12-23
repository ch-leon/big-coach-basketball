export const CAMP_BASE_XP = 70;

export const CAMP_RULES = {
  definitionId: 'skills-camp',
  version: 1,
  title: 'Skills Camp',
  // Retained in saved camp rules and used to validate earlier bookings.
  opensWeek: 1,
  closesWeek: 4,
  departureWeek: 5,
  returnWeek: 6,
  minSquad: 13,
  onField: 9,
  bench: 4,
  baseXp: CAMP_BASE_XP,
  fee: 0,
  eligibility: 'owned-fit-unbanned',
  substitution: 'replace-weekly-xp',
  facilities: 'none',
  spending: 'mode-at-return',
  cancellation: 'before-departure'
} as const;
