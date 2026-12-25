// src/data/imports.ts — import spots (docs/specs/basketball-club-features.md §4). A squad may hold
// two imports, in every division, rivals included. Every way into a squad asks importRoom here.
// Pure: no state, no dice of its own.
import type { Player, Position } from '../core/state';
import { heightBand } from '../match/hoops/sheets';
import type { Rng } from '../utils/rng';

/** Imports a squad of 12 may hold. */
export const IMPORT_SPOTS = 2;
/** What an import asks on top of a local's salary. */
export const IMPORT_SALARY = 1.15;
/** Unsigned imports the scouts know of as a season starts: the longest list, and two to replace the men you sign from it. */
export const IMPORT_POOL = 6;
/** How far an import's target sits above the free agents', and above the average side in your division: whichever is higher. */
export const IMPORT_ABOVE_POOL = 8;
export const IMPORT_ABOVE_DIVISION = 4;
export const IMPORT_AGES = [22, 30] as const;

type Flagged = Pick<Player, 'import'>;

/** The men holding a squad's import spots. */
export const importsIn = <T extends Flagged>(squad: readonly T[]): T[] => squad.filter((p) => p.import === true);

/** Whether `p` can join `squad` under the import limit. A local always can. */
export const importRoom = (squad: readonly Flagged[], p: Flagged): boolean => p.import !== true || importsIn(squad).length < IMPORT_SPOTS;

/** Imports on the Recruit list by Scout Office level (basketball-grounds.md §2): 1 with none, then 2, 3 and 4. */
export const importListSize = (scoutLevel: number): number => 1 + Math.max(0, Math.min(3, Math.trunc(scoutLevel)));

/** "Both import spots are taken: Vane and Okafor." */
export function importsFullText(squad: readonly Pick<Player, 'import' | 'name'>[]): string {
  return `Both import spots are taken: ${importsIn(squad).map((p) => p.name).join(' and ')}.`;
}

/** "Imports 1 of 2: Vane.", for the count's label on every screen that shows it. */
export function importCountText(squad: readonly Pick<Player, 'import' | 'name'>[]): string {
  const men = importsIn(squad);
  return `Imports ${men.length} of ${IMPORT_SPOTS}${men.length ? `: ${men.map((p) => p.name).join(' and ')}` : ''}.`;
}

/** "Imports 1/2 (Vane)", where there is room for a line and not a sentence. */
export function importCountShort(squad: readonly Pick<Player, 'import' | 'name'>[]): string {
  const men = importsIn(squad);
  return `Imports ${men.length}/${IMPORT_SPOTS}${men.length ? ` (${men.map((p) => p.name.split(' ').pop()).join(', ')})` : ''}`;
}

/** What taking one more import means: "Import spot 2 of 2, beside Vane". */
export function importSpotText(squad: readonly Pick<Player, 'import' | 'name'>[]): string {
  const men = importsIn(squad);
  return `Import spot ${men.length + 1} of ${IMPORT_SPOTS}${men.length ? `, beside ${men.map((p) => p.name).join(' and ')}` : ''}`;
}

/** An import comes in the sizes a town does not produce: the top half of his position's heights. */
export function importHeights(position: Position): [number, number] {
  const [low, high] = heightBand(position);
  return [Math.ceil((low + high) / 2), high];
}
export const importHeight = (rng: Rng, position: Position): number => rng.int(...importHeights(position));
