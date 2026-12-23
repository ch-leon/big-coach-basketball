import { PixelBuffer, type Colour, ink, chalk, cloth, dye, mix, studyBand, studyPearl } from './ink';
import type { ChibiLook } from './identity';
import { rearColour } from './rearHair';
import type { HeadLook } from '../../../art/prototype/head';
import type { Facing } from '../../../art/prototype/player';

// Native 15 × 16 drawings. Each crown has eight rows above the shared eye line.
const crowns: Record<ChibiLook['head'], readonly string[]> = {
  short: [
    '...............',
    '....dd.ddd.....',
    '..ddbbdbBBddd..',
    '..dbBhhBBbbbBd.',
    '.dBBbbbbBbbBbd.',
    '.dbbbBdssLLsdd.',
    '.dbbddsLLLLLsd.',
    '.dbdsLLLLLLLLd.',
  ],
  buzz: [
    '...............',
    '......ddddd....',
    '....ddbbBbbd...',
    '...dbbBbBBbbd..',
    '..dbbBbBbbBbbd.',
    '..dbbddssLLssd.',
    '.dbdsLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
  ],
  bald: [
    '...............',
    '......ddddd....',
    '....ddssLLsd...',
    '...dssLLHHLsd..',
    '..dSsLLHLLLLsd.',
    '..dSsLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
  ],
  flatTop: [
    '....dddddddd...',
    '...dbhhhhBBBd..',
    '..dbBBbBBbBBbd.',
    '..dbbbbBbBbbbd.',
    '..dbbdbddddddd.',
    '..dbdsLLLLLLsd.',
    '.dbbsLLLLLLLLd.',
    '.dbdsLLLLLLLLd.',
  ],
  mohawk: [
    '......d.dd.dd..',
    '.....dbdbBdbd..',
    '....dbBhBhBbd..',
    '...dBhhBbbBbd..',
    '..dbbbddbBBbbd.',
    '..dbbsLsbddssd.',
    '.dbdsLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
  ],
  ponytail: [
    '...............',
    '.....dddddd....',
    '...ddbBhhBBdd..',
    '..dbBhBbbBBbbd.',
    '.dbBbbbBBbbbbd.',
    'dbbBdssLLLLssd.',
    'dbbdsLLLLLLLLd.',
    'dbdsLLLLLLLLLd.',
  ],
  headband: [
    '......ddd.d....',
    '....ddbbBdBd...',
    '...dbhhBBBBBdd.',
    '..dBbbbBbBBBbd.',
    '.dbbbbdttttttd.',
    '.dbdtttTTTTTTd.',
    '.dttTTssLLLLsd.',
    '.dTsLLLLLLLLLd.',
  ],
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
// Rows 8–15 share the same eye line. The rear has a shaded nape, no eyes.
const profile = [
  '.dbbbsLLLddds..',
  '.dbsLsLLLwIDsd.',
  '.dbsSsLLLwDDsd.',
  '.dbbssLLLLLLsLd',
  '..dbssLLLDDDDs.',
  '...dssLLLLwws..',
  '.....dsssLLsd..',
  '.......ddddd...',
];
// Keep the cheek and iris rows fixed. Only two rows are available to turn the chin.
const chin: Record<NonNullable<ChibiLook['jaw']>, readonly [string, string]> = {
  round:  ['....ddssssd....', '.......ddd.....'],
  square: ['....dSssssSd...', '.....dddddd....'],
  narrow: ['.....dSsssd....', '.......dd......'],
  broad:  ['...dSSsssssSd..', '....dddddddd...'],
  long:   ['.....dSsssd....', '......dssdd....'],
  soft:   ['....ddSsssdd...', '......dddd.....'],
};
// Row five is the forehead on most front views. Extend the hair behind it on a turn.
const rearCrown: Partial<Record<ChibiLook['head'], string>> = {
  short:    '.dbbbBdbBBbbbd.',
  buzz:     '..dbbBBbbBBbbd.',
  mullet:   'dbbdbBBbbBBdbd.',
  flatTop:  '..dbBBBBBbbbbd.',
  mohawk:   '..dbbBbbBdbbbd.',
  ponytail: 'dbbBdBBBbbbBbd.',
  braids:   '.dbbdBbdBbdBbd.',
};
const nape = [
  '.dbbBBbbbBbbSs.',
  '.dbbBbbbBbbSLs.',
  '.dbbbBbbbbbsLs.',
  '.dbbbbdbbbbsSd.',
  '..dbbddbbddsd..',
  '...dbdddsLsd...',
];
// Rows 6–13 for cuts with their own neckline. The rest keep the plain tapered nape.
const rearCut: Partial<Record<ChibiLook['head'], readonly string[]>> = {
  buzz: [
    '.dbbBBBbbBBbbd.', '.dbbBbbbBBbbbd.',
    '.dSbbbSbbbSbSs.', '.dSsSsssSssSLs.', '.dSssssssssSLs.',
    '.dSsssLLsssSSd.', '..dSssLLssSd...', '...dSsLLsSd....',
  ],
  mohawk: [
    '.dSSSkKKkSSSSd.', '.dSssdKKdssssd.',
    '.dSssdKkdsssSs.', '.dSssdKKdssSLs.', '.dSsssdkdssSLs.',
    '.dSsssdkdssSSd.', '..dSsssdssSd...', '...dSsLLsSd....',
  ],
  flatTop: [
    '.dkKkKkKkKkKkd.', '.dkkdkkdkkdkkd.',
    '.dkkkkkkkkkkSs.', '.dkkkkkkkkkSLs.', '.dSdddddddsSLs.',
    '.dSsssLLsssSSd.', '..dSssLLssSd...', '...dSsLLsSd....',
  ],
  headband: [
    '.dtttTTTTTTTtd.', '.TdkKkdKkdKkkd.',
    '.TdkKkdKkdKkSs.', '.ddkKkdKkdKSLs.', '.ddkKkdKkdkSLs.',
    '.dSdkdSdkdSSSd.', '..dSdssSdsSd...', '...dSsLLsSd....',
  ],
  ponytail: [
    'dkkdkKKKKKKkkd.', 'dkkkddkkkkkkkd.',
    '.dkkKKKkkkddSs.', '.dkddddddsSSLs.', '.dSssssssssSLs.',
    '.dSsssLLsssSSd.', '..dSssLLssSd...', '...dSsLLsSd....',
  ],
  curls: [
    '.dkKdkKdkKdkkd.', '.dKkkdKkkdKkkd.',
    '.dkdKkdKkdkdSs.', '.dkKkdkKkdkSLs.', '.ddkdKkdKkdSLs.',
    '.dkkKkdkKkdSSd.', '..dkdkkdkdSd...', '...dddddsSd....',
  ],
  braids: [
    'dkkdkKKdkKKkkd.', 'dkdkKKdkKKdkkd.',
    '.ddkKdkKKdkKSs.', '.dkKdkKdkKdSLs.', '.dTTTdkddsSSLs.',
    '.dkKkdSsssSSSd.', '.dKkKdLLssSd...', '.dkKkdsLsSd....',
  ],
};
const lowerNape: Record<NonNullable<ChibiLook['jaw']>, readonly [string, string]> = {
  round:  ['....dssLLsd....', '......ddd......'],
  square: ['....dSsLLssd...', '.....dddddd....'],
  narrow: ['.....dsLLd.....', '.......dd......'],
  broad:  ['...dSssLLssSd..', '....dddddddd...'],
  long:   ['.....dsLLsd....', '......dssd.....'],
  soft:   ['....dSsLLsd....', '.....dddd......'],
};

/** The parts of a look a head shows. */
type LittleLook = HeadLook & Pick<ChibiLook, 'noseTape' | 'cheekTape' | 'reference'>;

export function littleHead(a: LittleLook, c: Pick<Colour, 'skin' | 'hair'>, facing: Facing = 'front', blink = false, brace = false) {
  const b = new PixelBuffer(15, 16);
  const cap = a.headwear?.kind === 'cap' ? dye(a.headwear.color) : undefined;
  const cut = cap ? 'headgear' : a.head;
  const rear = facing === 'back', side = facing === 'side';
  const demo = a.reference && facing === 'front';
  const faded = cut === 'buzz' || cut === 'mohawk';
  const [d, brown, base, light] = cut === 'headgear'
    ? cap ?? [ink, 0x333553, 0x687ca1, 0xadbbda]
    : c.hair;
  const palette = {
    d: rear && cut === 'bald' ? c.skin[0] : d, b: brown, B: base, h: light, D: 0x281b2b, R: 0xef6868,
    S: c.skin[1], s: c.skin[2], L: c.skin[3], H: c.skin[4], w: 0xfffef9, I: chalk,
    t: demo ? studyBand[2] : cut === 'headgear' ? brown : cloth[1],
    T: demo ? studyPearl : cut === 'headgear' ? light : cloth[3],
  };
  b.sprite(crowns[cut], palette);
  if (cut === 'braids' && !demo && !rear) {
    b.sprite(['dbBbbBbbBbBd', 'bBbBbsssLLsd', 'bbdsLLLLLLLd'], palette, 1, 5);
  }

  if (rear) {
    const bare = cut === 'bald';
    const neck = { ...palette,
      b: faded ? mix(brown, c.skin[2], 0.44) : brown,
      B: faded ? mix(base, c.skin[2], 0.56) : base,
    };
    const back = rearCrown[cut];
    if (back) b.sprite([back], neck, 0, 5);
    const cutRows = a.reference ? undefined : rearCut[cut];
    if (cutRows) {
      // k and K stay hair-coloured where b and B are clippered down to the scalp.
      const lifted = rearColour(c).hair;
      b.sprite(cutRows, { ...neck, k: lifted[1], K: lifted[2] }, 0, 6);
    } else if (bare) {
      b.sprite([
        '.dSsLLLLLLLLLd.', '.dSsLLLLLLLLsd.',
        '.dSssLLLLLssSs.', '.dSsssLLsssSLs.',
        '.dSsssssssssLs.', '.dSSsssssssSSd.',
        '..dSSsssssSsd..', '...dSSsssLsd...',
      ], neck, 0, 6);
    } else {
      b.sprite(['.dbbBBBbbBBbbd.', '.dbBBbbbBBbbbd.'], neck, 0, 6);
      b.sprite(nape, neck, 0, 8);
    }
    b.sprite(lowerNape[a.jaw ?? 'round'], neck, 0, 14);
    if (cut === 'mullet' || cut === 'braids' && a.reference) {
      b.sprite(['dbBbbBbbBbbd','dbdbBbbdbBbd','.bbdbbbBbbd.','.dbbdbbdbbd.', '..dbbdbdbd..'], palette, 1, 9);
      if (cut === 'braids') for (const x of [3,6,9]) b.set(x, 11, a.hairTie ?? cloth[2]);
    }
    if (cut === 'braids' && !a.reference) b.fillRect(2, 10, 3, 1, a.hairTie ?? cloth[2]);
    if (cut === 'headgear') b.sprite(['dbBdbBdbBdbBd','dbBdbBdbBdbhd','dbBdbBdbBdbBd','.dbdbbdbbdbd.', '..ddddddddd..'], palette, 1, 8);
    if (a.beard) b.sprite(['bbd', 'bd.'], { b: c.hair[1], d: c.hair[0] }, 10, 12);
    else if (a.facialHair === 'stubble') {
      b.set(11, 12, mix(c.skin[2], c.hair[0], 0.5));
      b.set(10, 13, mix(c.skin[1], c.hair[0], 0.45));
    }
  } else {
    const rows = side ? profile : face;
    const skin = side && cut === 'bald' ? { ...palette, b: c.skin[2] } : palette;
    if (demo || !a.jaw) b.sprite(rows, skin, 0, 8);
    else {
      b.sprite(rows.slice(0, 6), skin, 0, 8);
      b.sprite(chin[a.jaw], skin, side ? 1 : 0, 14);
    }
    if (!side) {
      // In the original halfback the bridge is a single ivory pixel beside the catchlight.
      if (!demo || a.noseTape === false) b.set(7, 11, c.skin[3]);
      b.set(9, 11, c.skin[4]);
      b.set(8, 11, c.skin[2]);
      b.set(6, 9, 0xa38d81);
    }
    // Two authored rows cover only the whites and irises. Keep the nose and brows.
    if (blink) b.sprite(side ? ['sss', 'sDD'] : ['sss..ss', 'sDD..DD'], skin, side ? 9 : 5, 9);
    if (!demo) {
      if (a.features === 'strong') b.fillRect(side ? 9 : 5, 7, 3, 1, c.hair[0]);
      if (a.features === 'fine') b.set(side ? 10 : 6, 8, c.skin[2]);
      if (a.jaw === 'square' || a.jaw === 'broad') b.fillRect(4, 13, 2, 1, c.skin[1]);
    }
    if (a.beard) {
      const beard = { ...palette, d: c.hair[0], b: c.hair[1] };
      if (side) b.sprite(['bb.....bb','bbbDDDDDb','dbbLLwwbd','.dbbbbbd.','...dddd..'], beard, 5, 11);
      else {
        b.sprite(['.bbs.....sbb', '..bbDwwwwDbd', '...bbDDDDbd.', '....dbbbbd..', '......ddd...'], beard, 2, 11);
        b.sprite(['DLLLLL', 'LDDDDL'], beard, 6, 12);
      }
    } else if (!demo && a.facialHair === 'moustache') {
      b.sprite(side ? ['.bbbd', 'b....'] : ['.bb.bb.', 'b.....b'], { b: c.hair[1], d: c.hair[0] }, side ? 9 : 6, 11);
    } else if (!demo && a.facialHair === 'stubble') {
      for (const [x, y] of [[5,12],[6,13],[7,14],[10,14],[12,13]]) b.set(x, y, mix(c.skin[2], c.hair[1], 0.56));
    }
    if (brace && !side && !a.beard) b.sprite(['.DDD.', 'DwwwD', 'sLLLs'], palette, 7, 12);
    if (cut === 'headgear') b.sprite(['dbBd', 'dbbd', 'dBbd', '.dbd', '..dbd', '...dbd'], palette, 0, 7);
    if (!demo && (cut === 'mullet' || cut === 'braids')) {
      b.sprite(['dbb','dbd','dbd','bBd','dbd'], palette, 0, 7);
      if (cut === 'braids') b.set(1, 8, a.hairTie ?? cloth[2]);
    }
    if (a.cheekTape) b.sprite(['.wI', 'wL.'], palette, side ? 8 : 4, 11);
    if (a.noseTape && !demo) b.fillRect(side ? 12 : 8, side ? 11 : 10, 2, 1, cloth[3]);
  }

  if (cut === 'ponytail') {
    b.sprite(['dbBd', 'dBbd', '.dbd', '.dbd', 'dbBd', 'dBd.', 'dd..'], palette, 0, 7);
    b.fillRect(1, 8, 2, 1, a.hairTie ?? cloth[2]);
  }
  const gear = a.headwear;
  if (gear && gear.kind !== 'cap') {
    const [edge, shade, colour, shine] = dye(gear.color);
    b.sprite(['....hhhhhhh', 'cccchcccccc', 'cddd.......'], { h: shine, c: colour, d: shade }, 2, 4);
    b.fillRect(1, 6, 4, 1, colour);
    if (gear.kind === 'tape') {
      b.sprite(['.ccc.', 'chhcd', 'chccd', 'dccd.'], { h: shine, c: colour, d: edge }, rear ? 10 : side ? 3 : 0, 7);
    }
  }
  return b;
}
