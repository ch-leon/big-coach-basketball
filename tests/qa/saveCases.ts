export const classicFinanceCases = [
  {
    file: 'v28-finance-opening.json', version: 28, journey: 'loads and plays four managed weeks',
    weeks: 4, completedSeasons: [], finish: { season: 1, week: 3, preseason: 0 },
  },
  {
    file: 'v29-finance-settled.json', version: 29, journey: 'loads and rolls over after one full managed season',
    weeks: undefined, completedSeasons: [1], finish: { season: 2, week: 1 },
  },
] as const;

export const leagueCases = [
  { pack: 'au', rollover: 'week-19.json', parked: 'week-6.json' },
  { pack: 'uk', rollover: 'week-19.json', parked: 'week-6.json' },
] as const;

export const cardWeekPickFile = 'v40-card-week-half-pick.json.gz';
