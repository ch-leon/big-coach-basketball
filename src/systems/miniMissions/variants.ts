// A story joins the weekly draw only once its rules and outcome are playable.
import type { GameState } from '../../core/state';
import type { ImmediateEffect } from '../../data/events';
import type { MiniMissionHeader, MiniMissionKind, MiniMissionTerms } from '../../data/miniMissions';

export interface MiniMissionVariant {
  /** Enumerate the real options once. At draw time the two latest sheets include today's match. */
  options(s: GameState, base: MiniMissionHeader): MiniMissionTerms[];
  /** Recheck the selected people, roles and benefits, without resampling the menu. */
  problem(s: GameState, terms: MiniMissionTerms, fromWeek: number): string | null;
  /** Replacement offers pay their own price. Existing paid replies keep their ordinary effects. */
  immediate?(s: GameState, terms: MiniMissionTerms): Exclude<ImmediateEffect, { kind: 'money' | 'signSubject' }>[];
}

const stories: Partial<Record<MiniMissionKind, MiniMissionVariant>> = {};
export function miniMissionVariant(kind: MiniMissionKind): MiniMissionVariant | undefined {
  return stories[kind];
}
