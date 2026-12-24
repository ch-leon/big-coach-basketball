// What a BIFF impact feels like on a phone. The buzz itself, and what turns it off, is ui/haptics.ts.
import type { Haptic } from '../../ui/haptics';
import type { Fight } from './fight';

/** The buzz for the fight's latest impact: one pulse for a hit landed, two for one taken. Null on a miss. */
export function buzzFor({ effect: impact, you, cpu }: Pick<Fight, 'effect' | 'you' | 'cpu'>): Haptic | null {
  if (!impact || impact.effect === 'Miss') return null;
  if (!you.balance || !cpu.balance) return 'knockdown';
  const landed = impact.side === 1;
  switch (impact.effect) {
    case 'Block': case 'Parry': case 'Guard down': return 'block';
    case 'Counter': case 'Boom!': return landed ? 'bigHit' : 'bigHurt';
    default: return landed ? 'hit' : 'hurt';
  }
}
