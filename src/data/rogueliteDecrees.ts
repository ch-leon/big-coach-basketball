import type { DecreeCardDef } from './cards';

export type StrategyId = 'entertainingFooty' | 'youthRevolution' | 'superSub' | 'oneLastDance';

export const STRATEGY = {
  entertainingFooty: { handling: 3, strength: -1 },
  youthRevolution: { starters: 3, footyIQ: 2 },
  superSub: { speed: 5, strength: 3 },
  oneLastDance: { age: 30, stamina: 4, footyIQ: 2, fatigue: 5 },
} as const;

const decree = { kind: 'decree', family: 'Special', type: 'Decree', tier: 'gold', weight: 0 } as const;

export const DECREES_ONE = [
  { ...decree, id: 'entertainingFooty', title: 'Entertaining Footy',
    effect: 'Expansive with a Playmaker at halfback gives starting centres and wingers +3 handling, −1 strength.' },
  { ...decree, id: 'youthRevolution', title: 'Youth Revolution',
    effect: 'Start at least three aged 21 or under. Each young starter gets +2 Footy IQ this game.' },
  { ...decree, id: 'superSub', title: 'Super Sub',
    effect: 'Nominate one player. He gets +5 speed and +3 strength only when named on the bench.' },
  { ...decree, id: 'oneLastDance', title: 'One Last Dance',
    effect: 'Nominate a veteran aged 30+. Each start gives him +4 stamina, +2 Footy IQ and 5 extra fatigue afterwards.' },
] as const satisfies readonly DecreeCardDef[];

export function needsNominee(id: unknown): id is 'superSub' | 'oneLastDance' {
  return id === 'superSub' || id === 'oneLastDance';
}
