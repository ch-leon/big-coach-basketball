import type { PersonaConfig } from '../types';
export default {
  id: 'min-maxer', label: 'Min-maxer', goals: ['Win', 'Grow the best nine', 'Keep spending reserves'],
  difficulties: ['easy', 'normal', 'hard'], mistakeRate: 0.03,
  events: 'value', training: 'weakest',
  // Nothing charges a club by the week, so the reserves cover a bad event card, not a wage bill (#1769).
  facilities: { policy: 'invest', builds: ['trainingPaddock', 'weightsRoom', 'videoRoom', 'teamGym', 'scoutOffice', 'coachsOffice', 'academy', 'grandstand'], reserve: 15_000 },
  recruits: { policy: 'improve', floor: 17, reserve: 10_000, cardReserve: 30_000, wageWeeks: 8, renewStars: true },
  staff: { roles: ['assistantCoach', 'analyst', 'welfare'], fromWeek: 1, reserve: 15_000 },
  tactics: 'counter-fit', attackCoach: 'fit', setPlays: 'strongest',
  points: { policy: 'optimal', hold: 0 }, calling: 'ai', releases: 'none',
} satisfies PersonaConfig;
