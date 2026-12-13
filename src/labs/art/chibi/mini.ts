import { PixelBuffer, type Colour, ink, chalk } from './ink';
import type { Appearance } from '../../../art/prototype/player';

// The four heads get their own 15 x 16 artwork for the 44 x 42 experiment.
const crowns = {
  mullet: [
    '......ddd..d...',
    '...ddbbBhddbd..',
    '.dbbBhhBBBBBbd.',
    '..dBBbbbbbBBbd.',
    '.dbbbbBbhbbBbd.',
    'dbbddbdsLssdbd.',
    '.ddbdsLLLLLLsd.',
    '.dbdsLLLLLLLLd.',
  ],
  curls: [
    '.......dd......',
    '....dddbbdd....',
    '..ddBbbBbbBdd..',
    '.dBbdbbBdbbBbd.',
    '.dbbBbbbbbdbbd.',
    '.dbbdddbddbbdd.',
    '.dddsLLLLLLLsd.',
    '.dbdsLLLLLLLLd.',
  ],
  braids: [
    '...d...d.......',
    '.dbbd.dbddd....',
    '.dbBbddBbbddd..',
    '.ddbbBbbBbbBbd.',
    'dbbbdbbbdbbBbd.',
    '.dbbdTTTTTTTTd.',
    '.dTTTtttsLLLsd.',
    '.dttsLLLLLLLLd.',
  ],
  headgear: [
    '......dddd.....',
    '....ddbbhBdd...',
    '..ddBdbBBbdBd..',
    '.dbBbdBbbbdBbd.',
    '.dbdddbdddBbbd.',
    '.dbbBBBBBBBBBd.',
    '.dBBTTTTTTTTTd.',
    '.dbdsLLLLLLLLd.',
  ],
};
const face = [
  '.wSsLddLLLddsd.',
  '.sLsLwIDsswDsd.',
  '.ssLLwDDLLwDsd.',
  '.dssLLLIIssLLd.',
  '..dssLDwwwwDs..',
  '...dssLDRDDs...',
  '....ddssssd....',
  '.......ddd.....',
];
export function littleHead(a: Appearance, c: Colour) {
  const b = new PixelBuffer(15, 16);
  const top = crowns[a.head as keyof typeof crowns] ?? crowns.mullet;
  const [d, brown, base, light] = a.head === 'headgear' ? [ink, 0x333553, 0x687ca1, 0xadbbda] : c.hair;
  const palette = {
    d,
    R: 0xef6868,
    b: brown,
    B: base,
    h: light,
    D: 0x281b2b,
    s: c.skin[2],
    S: c.skin[1],
    L: c.skin[3],
    w: 0xfffef9,
    t: c.trim[2],
    T: c.pipe[2],
    I: chalk,
  };
  b.sprite([...top, ...face], palette);
  b.set(9, 11, c.skin[4]);
  b.set(8, 11, c.skin[2]);
  b.set(6, 9, 0xa38d81);
  if (a.head === 'mullet') b.sprite(['.wI', 'wL.'], palette, 4, 11);
  if (a.beard) {
    b.sprite(['.bbs.....sbb', '..bbDwwwwDbd', '...bbDDDDbd.', '....dbbbbd..', '......ddd...'], palette, 2, 11);
    b.sprite(['DLLLLL', 'LDDDDL'], palette, 6, 12);
  }
  if (a.head === 'headgear') b.sprite(['dbBd', 'dbbd', 'dBbd', '.dbd', '..dbd', '...dbd'], palette, 0, 7);
  return b;
}
