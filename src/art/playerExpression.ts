import { hashString } from './match/kit';

export const MOUTHS = ['closed', 'smirk', 'parted', 'smile'] as const;
export type Mouth = typeof MOUTHS[number];

/** Keep the original portrait choice across shirt changes, transfers and old saves. */
export function mouthForPlayer(playerKey: string): Mouth {
  return MOUTHS[(hashString(`${playerKey}/portrait-mouth`) >>> 8) % MOUTHS.length]!;
}
