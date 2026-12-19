import type { DecreeCardDef } from './cards';
import type { GameState } from '../core/state';

export type StrategyId = 'entertainingFooty' | 'youthRevolution' | 'superSub' | 'oneLastDance'
  | 'kickAndChase' | 'lockTheGates' | 'freshLegs' | 'holdTheLine';

export const STRATEGY = {
  entertainingFooty: { handling: 3, strength: -1 },
  youthRevolution: { starters: 3, footyIQ: 2 },
  superSub: { speed: 5, strength: 3 },
  oneLastDance: { age: 30, stamina: 4, footyIQ: 2, fatigue: 5 },
  kickAndChase: { kicking: 3, speed: 2 },
  lockTheGates: { strength: 3, speed: -2 },
  freshLegs: { stamina: 3 },
  holdTheLine: { footyIQ: 3, strength: -1 },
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

export const DECREES_TWO = [
  { ...decree, id: 'kickAndChase', title: 'Kick and Chase',
    effect: 'Kick-chase with Big Boot in the halves gives that half +3 kicking and starting wingers +2 speed. Halfback first.' },
  { ...decree, id: 'lockTheGates', title: 'Lock the Gates',
    effect: 'Compressed gives the starting hooker, prop and second-rower +3 strength. Starting wingers lose 2 speed.' },
  { ...decree, id: 'freshLegs', title: 'Fresh Legs',
    effect: 'Start a sub who got on last League game. Each promoted sub gets +3 stamina in the next League game.' },
  { ...decree, id: 'holdTheLine', title: 'Hold the Line',
    effect: 'Slide with Last Line at fullback gives the starting fullback and centres +3 Footy IQ, −1 strength.' },
] as const satisfies readonly DecreeCardDef[];

export function isStrategy(id: string): id is StrategyId {
  return Object.hasOwnProperty.call(STRATEGY, id);
}

/** Matchday validates the completed score before recording the current sheet's appearances. */
export function validLeagueBench(state: GameState): boolean {
  const last = state.cardWeek?.lastLeagueBench;
  if (!last) return true;
  const instance = state.competitions?.instances.find(i => i.id === last.competitionId);
  if (last.season !== state.season || instance?.season !== state.season || instance.definition.format.kind !== 'league') return false;
  const played = instance.fixtures.filter(f => f.status === 'completed' && f.result && f.result.decider !== 'forfeit'
    && (f.homeId === state.clubId || f.awayId === state.clubId));
  const saved = played.find(f => f.id === last.fixtureId);
  return !!saved?.slot && !played.some(f => f.slot && f.slot > saved.slot! && f.slot < state.week);
}

export function needsNominee(id: unknown): id is 'superSub' | 'oneLastDance' {
  return id === 'superSub' || id === 'oneLastDance';
}
