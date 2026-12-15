// A story joins the weekly draw only once its rules and outcome are playable.
import type { GameState, PlayerStats } from '../../core/state';
import type { ImmediateEffect } from '../../data/events';
import type { MiniMissionHeader, MiniMissionKind, MiniMissionRun, MiniMissionTerms } from '../../data/miniMissions';
import { conversion } from './conversion';
import { conditioning } from './conditioning';
import { curfew } from './curfew';
import { mentoring } from './mentoring';
import { discovery } from './discovery';
import type { MiniMissionMatch } from './facts';

export interface MiniMissionVariant {
  /** Enumerate the real options once. At draw time the two latest sheets include today's match. */
  options(s: GameState, base: MiniMissionHeader): MiniMissionTerms[];
  /** Recheck the selected people, roles and benefits, without resampling the menu. */
  problem(s: GameState, terms: MiniMissionTerms, fromWeek: number): string | null;
  /** Only the owning story knows which bookings have actually been made. */
  commitments?(s: GameState, run: MiniMissionRun): Pick<MiniMissionMatch, 'leave' | 'crew' | 'standDown' | 'film'>;
  /** Capped gains for the named subject. Warn before spending that room. */
  statGains?: Partial<PlayerStats>;
  /** The promise at stake. Completed results use their own saved receipt. */
  reward?(s: GameState, terms: MiniMissionTerms): string;
  /** Replacement offers pay their own price. Existing paid replies keep their ordinary effects. */
  immediate?(s: GameState, terms: MiniMissionTerms): Exclude<ImmediateEffect, { kind: 'money' | 'signSubject' }>[];
}

// Booking checks can load a story before the registry. Read its binding on
// demand so startup never captures a partially initialized story.
export function miniMissionVariant(kind: MiniMissionKind): MiniMissionVariant | undefined {
  switch (kind) {
    case 'unhappyTalk': return discovery;
    case 'veteranMentor': return mentoring;
    case 'rivalUnsettled': return conversion;
    case 'missedCurfew': return curfew;
    case 'specialistCoach': return conditioning;
    default: return undefined;
  }
}
