// The gear a session leaves beside the pitch. A new club has it before its first building.
import { PixelBuffer } from '../pixel';
import { OUTLINE } from './palette';

const SHADOW = 0x162621;

/** Rows are drawn upward from the last one, which rests on the turf. */
function item(rows: readonly string[], colours: Record<string, number>): PixelBuffer {
  const w = Math.max(...rows.map(r => r.length)) + 2;
  const b = new PixelBuffer(w, rows.length + 3);
  b.sprite(rows, colours, 1, 1);
  b.outline(OUTLINE);
  for (let x = 1; x < w; x++) if (!b.get(x, b.h - 1).alpha) b.set(x, b.h - 1, SHADOW, 0.24);
  return b;
}

/** A net of match balls. */
export function ballBagArt(): PixelBuffer {
  return item([
    '......nn......',
    '.....n..n.....',
    '....nwwwnn....',
    '...nwoowwwn...',
    '..nwwwwnwoown.',
    '.nwoownwwwwwn.',
    '.nwwwwwnwoownn',
    'nwwoowwwnwwwwn',
    'nnwwwwnwoowwnn',
    '.nnnnnnnnnnnn.',
  ], { n: 0x5c6675, w: 0xd9792f, o: 0x7a3a16 });
}

/** The esky and a rack of water bottles, where the physio stands. */
export function eskyArt(): PixelBuffer {
  return item([
    '...hhhhhh..........',
    '..h......h.........',
    '.wwwwwwwwww.k.k.k..',
    'wwwwwwwwwwwsgsgsgs.',
    'rrrrrrrrrrrdgsgsgs.',
    'rlrrrrrrrrrdgsgsgs.',
    'rlrrrwwrrrrdbbbbbbb',
    'rlrrrwwrrrrdb.b.b.b',
    'rrrrrrrrrrrdbbbbbbb',
    '.dddddddddd........',
  ], { h: 0x8b94a0, w: 0xf3eee2, r: 0x3f8fae, l: 0x86c6d8, d: 0x2b6480, k: 0xe4573d, g: 0x9fd6e4, s: 0x5fa6bd, b: 0x59606e });
}

/** Low agility hurdles in a row across the turf. */
export function hurdlesArt(): PixelBuffer {
  return item([
    '.yyyyyyy...................',
    '.y.....y...................',
    '.o.....o..yyyyyyy..........',
    '.y.....y..y.....y..........',
    'oo....oo..o.....o..yyyyyyy.',
    '..........y.....y..y.....y.',
    '.........oo....oo..o.....o.',
    '...................y.....y.',
    '..................oo....oo.',
  ], { y: 0xf0c645, o: 0xd0713a });
}
