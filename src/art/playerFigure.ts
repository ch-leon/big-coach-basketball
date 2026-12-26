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

// Use the upper bits for the eight finishes so a given action (four choices)
// does not force a player into the same two dunks.
const FINISHES = ['tomahawk', 'hammer', 'windmill', 'legs', 'twirl', 'star', 'reverse', 'flip'] as const;
export function dunkFor(key?: string) {
  return key ? FINISHES[(hashString(`${key}/dunk-v1`) >>> 16) % FINISHES.length]! : 'tomahawk';
}

// Separate, versioned choices let a player keep a low dribble and a high shot.
// No reroll on a transfer, a new role, a growth spurt or a change of shirt.
export function motionFor(key?: string) {
  const pick = <T extends string>(part: string, options: readonly T[]): T =>
    options[key ? hashString(`${key}/${part}-v1`) % options.length : 0]!;
  return {
    stride: pick('stride', ['standard', 'glide', 'drive']),
    handle: pick('handle', ['standard', 'low', 'hang']),
    dunk: dunkFor(key),
    action: pick('action', ['standard', 'spring', 'spark', 'power']),
  };
}

export function statureFor(heightCm?: number): number {
  if (heightCm === undefined || !Number.isFinite(heightCm)) return 0;
  return heightCm < 191 ? -2 : heightCm < 203 ? 0 : 2;
}

export const courtStature = (stature: number): number => stature < 0 ? -3 : stature > 0 ? 6 : 1;

/** Pass the permanent art key, or the career ID for a player without one.
 * Keep the original face, build and shoes for that key, at his recorded height. */
export function playerFigure(key: string, heightCm?: number) {
  return { ...appearanceFor(key), shotForm: shotFormFor(key), motion: motionFor(key), stature: statureFor(heightCm) };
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
