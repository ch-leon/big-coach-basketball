// src/match/view/tryCheer.ts — which reaction the try scorer gives the crowd (#1615).
// Picked from who he is and when he scored, by hash: no dice, so the sim's own rolls and the
// match are the same for a seed. Each of the four reactions the game has always picked has a
// cheekier twin; the second bit of the same hash chooses between them. The original renderer
// draws the base action, so it is unchanged; the match art draws the twin.
import { hashString } from '../../art/match/kit';

/** The reactions the scorer has always had, in their original pick order. */
export const SCORER_CHEERS = ['fistPump', 'point', 'celebrate', 'kneeSlide'] as const;
export type ScorerCheer = typeof SCORER_CHEERS[number];

/**
 * The twin of each: kiss the gun show, cup an ear to the outer, ride the jet ski home,
 * take a bow. Each keeps the ball tucked and both boots on the grass.
 */
export const CHEER_TWIN = {
  fistPump: 'flex',
  point: 'cupEar',
  celebrate: 'jetSki',
  kneeSlide: 'bow',
} as const satisfies Record<ScorerCheer, string>;
export type TryCheer = typeof CHEER_TWIN[ScorerCheer];
export const TRY_CHEERS: readonly TryCheer[] = SCORER_CHEERS.map(action => CHEER_TWIN[action]);

/** His reaction: the same man and try always give the same one. */
export function scorerCheer(who: string, celebrationTick: number): { action: ScorerCheer; cheer?: TryCheer } {
  const h = hashString(`${who}/${celebrationTick}`);
  const action = SCORER_CHEERS[h % 4]!;
  return (h >>> 2) % 2 ? { action, cheer: CHEER_TWIN[action] } : { action };
}

/** The base action each twin is drawn over. */
export const CHEER_BASE = Object.fromEntries(SCORER_CHEERS.map(action => [CHEER_TWIN[action], action])) as Record<TryCheer, ScorerCheer>;
