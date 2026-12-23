// src/ui/openers/cast.ts — the men an opener puts on screen, as they come in from the painter (castPainter.ts).
// Anyone not painted yet is simply not there: the beat never waits for him.
import type { TeamSheet } from '../../sim/events';
import type { Opener } from './beats';

export type Side = 'home' | 'away';
export interface Cast {
  /** Man `i` of a side (0 is the key man), at `frame` of his stride when he runs. */
  man(side: Side, i: number, frame: number): HTMLCanvasElement | null;
  count(side: Side): number;
  /** The key man's head and shoulders. */
  face(side: Side, shouting: boolean): HTMLCanvasElement | null;
  close(): void;
}
const NOBODY: Cast = { man: () => null, count: () => 0, face: () => null, close: () => {} };

export function openCast(look: Opener, sheets: Record<Side, TeamSheet>, keyMen: Record<Side, string> | null, faces: boolean): Cast {
  let cast = NOBODY; let over = false;
  import('./castPainter')
    .then(({ paintCast }) => { if (!over) cast = paintCast(look, sheets, keyMen, faces); })
    .catch((err: unknown) => console.warn('match opener art', err)); // the names and the doors still play
  return {
    man: (side, i, frame) => cast.man(side, i, frame),
    count: (side) => cast.count(side),
    face: (side, shouting) => cast.face(side, shouting),
    close: () => { over = true; cast.close(); cast = NOBODY; },
  };
}
