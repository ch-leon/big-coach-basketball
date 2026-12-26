// The drill sprite has room for two extra shin rows. The larger match figure
// uses its own scale, with the same three steps and the same feet on the floor.
import type { RosterEntry } from '../sim/events';
import { appearanceFor } from './prototype/player';
import { hashString } from './match/kit';

/** One permanent drawing choice, independent of position, ratings and the match RNG. */
export function shotFormFor(key?: string) {
  const forms = ['high', 'snap', 'standard'] as const;
  return key ? forms[hashString(`${key}/shot-v1`) % forms.length]! : 'standard';
}

export function statureFor(heightCm?: number): number {
  if (heightCm === undefined || !Number.isFinite(heightCm)) return 0;
  return heightCm < 191 ? -2 : heightCm < 203 ? 0 : 2;
}

export const courtStature = (stature: number): number => stature < 0 ? -3 : stature > 0 ? 6 : 1;

/** Pass the permanent art key, or the career ID for a player without one.
 * Keep the original face, build and shoes for that key, at his recorded height. */
export function playerFigure(key: string, heightCm?: number) {
  return { ...appearanceFor(key), shotForm: shotFormFor(key), stature: statureFor(heightCm) };
}

/** Volunteers use the lab cast. Generated rivals without a person ID keep
 * their original named faces, with a deterministic body from the roster. */
export function sheetFigure(entry?: RosterEntry, rosterKey?: string) {
  if (!entry) return null;
  const key = entry.appearanceKey ?? entry.id;
  if (key) return playerFigure(key, entry.heightCm);
  const { build, boots } = appearanceFor(rosterKey ?? 'legacy');
  return { ...playerFigure(entry.name, entry.heightCm), build, boots };
}
