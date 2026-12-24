import { PixelBuffer, mix, shade } from '../pixel';
import type { HeadLook } from '../prototype/head';
import { cutOf, type Cut, type FaceDetails } from '../prototype/details';
import { complexion, dye, palette } from '../../labs/art/chibi/ink';
import { littleHead } from '../../labs/art/chibi/mini';
import { head } from '../../labs/art/chibi/head';
import { reduce } from '../../labs/art/chibi/scale';
import { buildKit } from '../match/kit';
import type { Flair } from '../prototype/flair';
import { CHAR_W } from './figure';
import { OUTLINE } from './palette';

/** A supporter's or staff member's peaked cap. A player's own headwear comes with the match head. */
export interface PeakedCap {
  color: number;
  badge?: number;
}

const CAP_FRONT = [
  '....ddddddd....',
  '...dllllcccd...',
  '..dllccccccsd..',
  '.dllccccbbccsd.',
  '.dlcccccbbccsd.',
  '.dccccccccsssdd',
  '..ddllllllllccd',
  '....ddddddddddd',
];
const CAP_BACK = [
  '....ddddddd....',
  '...dllccccsd...',
  '..dllcccccccsd.',
  '.dllccccccccsd.',
  '.dlcccccccccsd.',
  '.dccccccccccsd.',
  '.dscccssssccsd.',
  '..ddddd..dddd..',
];

/**
 * The finer cuts (#1616) on the match's small head, in its own palette letters:
 * o outline, d/b/B/h hair edge, shade, base and light, k/K lifted hair on the back, S/s/L/H skin.
 * Each crown is eight rows from the top; each back is eight rows from row 6.
 */
const CUT_FRONT: Record<Cut, readonly string[]> = {
  // Blunt, choppy fringe over faded sides.
  crop: [
    '...............',
    '.....dddddd....',
    '...ddbBBbbBdd..',
    '..dbBhhBBbbbBd.',
    '.dsBBbbbbBbbBsd',
    '.dsbbBdbBdbBdsd',
    '.dSsdsLLLLLsdSd',
    '.dSsLLLLLLLLLLd',
  ],
  // A neat side part, combed over to the right.
  parted: [
    '...............',
    '.....ddddddd...',
    '...ddbbsbBBBdd.',
    '..dbBBbsbBBBBBd',
    '.dBBbbbbsBBBBBd',
    '.dbbbBbdssLLLsd',
    '.dbdsLLLLLLLLLd',
    '.dbdsLLLLLLLLLd',
  ],
  // Parted in the middle, falling either side of the face.
  curtains: [
    '...............',
    '.....ddddddd...',
    '...ddbBBsBBBdd.',
    '..dbBBhBsBBbbBd',
    '.dBBbbBBsBBbbBd',
    '.dbbBBsLLsBBbbd',
    '.dbbBsLLLLLsBbd',
    '.dbbdsLLLLLLsdd',
  ],
  // Peroxide over the buzz cut, with dark roots.
  bleach: [
    '...............',
    '......ddddd....',
    '....ddbBBbbd...',
    '...dbBhhBBBbd..',
    '..dbBBBBBBBBBd.',
    '..dbBBBssLLssd.',
    '.dbdsLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
  ],
  // Loose curls, falling past the ears.
  perm: [
    '.......dd......',
    '....dddbbdd....',
    '..ddBbbBbbBdd..',
    '.dBbdbbBdbbBbd.',
    '.dbbBbbbbbdbbd.',
    'dbbddbdsLssdbbd',
    'dbbdLLLLLLLLdbd',
    '.dbdLLLLLLLLdbd',
  ],
  // A big round afro.
  afro: [
    '....ddddddd....',
    '..ddbBBbbBBbdd.',
    '.dbBhhBBbbBbbBd',
    'dbBbbBbbBBbbbBd',
    'dBbbBbbBbbBbbBd',
    'dbbBbbbBBbbBbbd',
    '.dbbdLLLLLLdbbd',
    '.dbdsLLLLLLLLd.',
  ],
  // Curls on top, faded close at the sides.
  curlFade: [
    '...............',
    '......dddd.....',
    '....ddbBbbdd...',
    '...dbBbBBbbBd..',
    '...dBbBbbBBbd..',
    '...dsbbBbBbssd.',
    '.dSsLLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
  ],
  // Thick twisted ropes.
  locs: [
    '...d..d..d..d..',
    '..dbdBbdBbdBbd.',
    '.dbBdBbdBbdBbBd',
    '.dBbdBbdbBdbBbd',
    'dbBdbBdbBdbBdbd',
    'dBbdBbdsLLdBdbd',
    'dbBdbLLLLLLdbBd',
    'dBbdLLLLLLLdbBd',
  ],
  // Tight rows running back, with small ends at the nape.
  cornrows: [
    '...............',
    '.....dddddd....',
    '...ddbBbBbBbd..',
    '..dbBbBbBbBbbd.',
    '.dBbBbBbBbBbbBd',
    '.dbBbBbBbBbBbd.',
    '.dbdsLLLLLLLLd.',
    '.dbdsLLLLLLLLd.',
  ],
  // A curly strip down the middle, faded at the sides.
  frohawk: [
    '......dd.dd....',
    '.....dbBdbBd...',
    '....dBbdBbbd...',
    '....dbBbdBbd...',
    '...dsBbbBbBsd..',
    '...dssbBbbssd..',
    '.dSsLLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
  ],
  // Bald on top, hair round the sides and back.
  horseshoe: [
    '...............',
    '......ddddd....',
    '....ddssLLsd...',
    '...dssLLHHLsd..',
    '..dSsLLHLLLLsd.',
    '..dSsLLLLLLLLd.',
    '.dbdsLLLLLLLLd.',
    '.dbbsLLLLLLLbd.',
  ],
  // Faded sides with a knot of hair on top.
  topknot: [
    '......dddd.....',
    '.....dbBBbd....',
    '.....dBbhBd....',
    '....ddbbbBdd...',
    '...dssbbbbssd..',
    '...dssLLLLssd..',
    '.dSsLLLLLLLLLd.',
    '.dSsLLLLLLLLLd.',
  ],
  // A flat top that rises toward the right.
  slant: [
    '.........dddddd',
    '.....ddddhhBBBd',
    '...ddbBBBbBBbbd',
    '..dbBBbBBbBbbbd',
    '.dbbbdbdddddddd',
    '.dbbdsLLLLLLLsd',
    '.dbbsLLLLLLLLLd',
    '.dbdsLLLLLLLLLd',
  ],
};

const CUT_BACK: Record<Cut, readonly string[]> = {
  crop: [
    '.dbbBBBbbBBbbd.',
    '.dSbbbSbbbSbSs.',
    '.dSsSsssSssSLs.',
    '.dSssssssssSLs.',
    '.dSsssLLsssSSd.',
    '..dSssLLssSd...',
    '...dSsLLsSd....',
    '...............',
  ],
  parted: [
    '.dbbBBBbbBBbbd.',
    '.dbBBbbbBBbbbd.',
    '.dbbBBbbbBbbSs.',
    '.dbbBbbbBbbSLs.',
    '.dbbbBbbbbbsLs.',
    '..dbbddbbddsd..',
    '...dbdddsLsd...',
    '...............',
  ],
  curtains: [
    '.dbbBBBbbBBbbd.',
    '.dbBBbbbBBbbbd.',
    '.dbbBBbbbBbbSs.',
    '.dbbBbbbBbbSLs.',
    'dbbbBbbbbbsLsbd',
    'dbbddbbddssdbd.',
    '.dbd........dbd',
    '...............',
  ],
  bleach: [
    '.dbbBBBbbBBbbd.',
    '.dbbBbbbBBbbbd.',
    '.dbbbBbbbbbSLs.',
    '.dSsssSsssSSLs.',
    '.dSssssssssSSd.',
    '..dSssLLssSd...',
    '...dSsLLsSd....',
    '...............',
  ],
  perm: [
    '.dkKdkKdkKdkkd.',
    '.dKkkdKkkdKkkd.',
    'dkdKkdKkdkdSskd',
    'dKkdkKkdkKdksKd',
    'dkKdkKdkKdkdKkd',
    '.ddkdKkdkdkkd..',
    '..dd.dddd.dd...',
    '...............',
  ],
  afro: [
    'dkKkKkKkKkKkKkd',
    'dKkkdKkkdKkkdKd',
    'dkdKkdKkdKkdkkd',
    'dKkdKkdKkdKkdKd',
    'dkKkdkKkdkKkdKd',
    '.dkkdKkdKkdkkd.',
    '..dddddddddd...',
    '...............',
  ],
  curlFade: [
    '.dkKdkKdkKdkkd.',
    '.dSSksSkskSSSs.',
    '.dSssSsssSssSs.',
    '.dSssssssssSLs.',
    '.dSsssLLsssSSd.',
    '..dSssLLssSd...',
    '...dSsLLsSd....',
    '...............',
  ],
  locs: [
    'dkkdkKKdkKKkkd.',
    'dkdkKKdkKKdkkd.',
    'dkKdkKdkKdkKdkd',
    'dkKdkKdkKdkKdkd',
    'dkKdkKdkKdkKdSd',
    'dkKdkKdkKdkKd..',
    '.dd.dd.dd.dd...',
    '...............',
  ],
  cornrows: [
    'dkkdkKKdkKKkkd.',
    'dkdkKKdkKKdkkd.',
    '.ddkKdkKKdkKSs.',
    '.dkKdkKdkKdSLs.',
    '.dkKdkKdkKdSSs.',
    '.dkKkdSsssSSSd.',
    '.dKkKdLLssSd...',
    '..dd.dd.dd.....',
  ],
  frohawk: [
    '.dSSSkKKkSSSSd.',
    '.dSssdKKdssssd.',
    '.dSssdKkdsssSs.',
    '.dSssdKKdssSLs.',
    '.dSsssdkdssSLs.',
    '.dSsssdkdssSSd.',
    '..dSsssdssSd...',
    '...............',
  ],
  horseshoe: [
    '.dSsLLLLLLLLLd.',
    '.dSsLLLLLLLLsd.',
    '.dbbssLLLLssbd.',
    '.dbBBssssBbbbd.',
    '.dbbBBbbbbbSSd.',
    '..dbbBbbbbSd...',
    '...dbbbbsSd....',
    '...............',
  ],
  topknot: [
    '.dSsssSsssSSSd.',
    '.dSssssssssSLs.',
    '.dSssssssssSLs.',
    '.dSssssssssSSd.',
    '.dSsssLLsssSSd.',
    '..dSssLLssSd...',
    '...dSsLLsSd....',
    '...............',
  ],
  slant: [
    '.dkKkKkKkKkKkd.',
    '.dkkdkkdkkdkkd.',
    '.dkkkkkkkkkkSs.',
    '.dkkkkkkkkkSLs.',
    '.dSdddddddsSLs.',
    '.dSsssLLsssSSd.',
    '..dSssLLssSd...',
    '...dSsLLsSd....',
  ],
};

/** Cuts whose skin on the crown is bare or clippered scalp, not forehead, so it stays skin from behind. */
const KEEPS_SCALP: ReadonlySet<Cut> = new Set<Cut>(['horseshoe', 'topknot', 'curlFade', 'frohawk', 'crop']);

/**
 * Paint a cut in place of the haircut under it. `sprite` leaves `.` cells alone, so the old crown would
 * still show through wherever the cut is empty. Clear those cells first, as the match draws the cut instead
 * of the crown.
 */
function erase(out: PixelBuffer, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= out.w || y >= out.h) return;
  out.data.fill(0, (y * out.w + x) * 4, (y * out.w + x) * 4 + 4);
}

function paintCut(out: PixelBuffer, rows: readonly string[], palette: Record<string, number>, ox: number, oy: number): void {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== '.') continue;
      const px = ox + x, py = oy + y;
      erase(out, px, py);
    }
  });
  out.sprite(rows, palette, ox, oy);
}

/** The headband or ear tape, drawn last as `littleHead` draws it, so a cut never paints over it. */
function paintGear(out: PixelBuffer, look: HeadLook, front: boolean): void {
  const gear = look.headwear;
  if (!gear || gear.kind === 'cap') return;
  const [edge, shade, colour, shine] = dye(gear.color);
  out.sprite(['....hhhhhhh', 'cccchcccccc', 'cddd.......'], { h: shine, c: colour, d: shade }, 3, 4);
  out.fillRect(2, 6, 4, 1, colour);
  if (gear.kind === 'tape') {
    out.sprite(['.ccc.', 'chhcd', 'chccd', 'dccd.'], { h: shine, c: colour, d: edge }, front ? 1 : 11, 7);
  }
}

/** The finer cut, whiskers and loose hair under a scrum cap (#1616), at the grounds' scale. */
function paintDetails(out: PixelBuffer, look: HeadLook & FaceDetails, front: boolean): void {
  if ((look as { reference?: boolean }).reference) return;
  const c = complexion(look);
  const [edge, lo, mid, hi] = c.hair;
  const cap = look.headwear?.kind === 'cap';
  const cut = cap ? undefined : cutOf(look);
  const put = (x: number, y: number, color: number) => { if (x >= 0 && y >= 0 && x < out.w && y < out.h) out.set(x, y, color); };

  if (cut) {
    const hair = cut === 'bleach' ? [shade(0xf0d680, 0.55), shade(0xf0d680, 0.78), 0xf0d680, mix(0xf0d680, 0xfff6df, 0.5)] : [edge, lo, mid, hi];
    const lifted = [mix(hair[1]!, c.skin[2]!, 0.25), mix(hair[2]!, c.skin[3]!, 0.2)];
    const palette: Record<string, number> = {
      o: OUTLINE, d: hair[0]!, b: hair[1]!, B: hair[2]!, h: hair[3]!,
      k: lifted[0]!,
      K: lifted[1]!,
      S: c.skin[1]!, s: c.skin[2]!, L: c.skin[3]!, H: c.skin[4]!,
    };
    if (front) paintCut(out, CUT_FRONT[cut], palette, 1, 0);
    else {
      // Rows 0–5 from behind are the crown. The little head draws the same crown there as in front, over the
      // haircut's own back-of-crown row, so the cut's crown goes there too, with any forehead turned to hair.
      for (let y = 0; y < 6; y++) {
        const row = CUT_FRONT[cut][y] ?? '';
        for (let x = 0; x < 15; x++) {
          const px = 1 + x;
          if (row[x] === undefined || row[x] === '.') { erase(out, px, y); continue; }
          const ch = row[x]!;
          const colour = 'SsLH'.includes(ch) && !KEEPS_SCALP.has(cut) ? hair[ch === 'S' ? 1 : 2]! : palette[ch];
          if (colour !== undefined) { erase(out, px, y); out.set(px, y, colour); }
        }
      }
      // The beard and stubble show past the jaw from behind, drawn after the nape, so the cut's empty cells
      // must not wipe them.
      const jawHair = [[11, 12], [12, 12], [13, 12], [11, 13], [12, 13]].map(([x, y]) => ({ x: x!, y: y!, p: out.get(x!, y!) }));
      paintCut(out, CUT_BACK[cut], palette, 1, 6);
      // Only the cells the beard or stubble actually draws there; the others can hold the old nape.
      const facial = look.beard
        ? jawHair
        : look.facialHair === 'stubble' ? jawHair.filter(({ x, y }) => (x === 12 && y === 12) || (x === 11 && y === 13)) : [];
      for (const { x, y, p } of facial) {
        const row = CUT_BACK[cut][y - 6] ?? '';
        if (p.alpha && (row[x - 1] === undefined || row[x - 1] === '.') && !out.get(x, y).alpha) out.set(x, y, p.color);
      }
    }
  }
  // Long hair that hangs out from under a scrum cap.
  if (cap && look.capHair === 'mullet') {
    if (front) out.sprite(['dbb', 'dbd', 'dbd', 'bBd', 'dbd'], { d: edge, b: lo, B: mid }, 1, 7);
    else out.sprite(['dbBbbBbbBbbd', 'dbdbBbbdbBbd', '.bbdbbbBbbd.', '.dbbdbbdbbd.', '..dbbdbdbd..'], { d: edge, b: lo, B: mid }, 2, 9);
  } else if (cap && look.capHair === 'braids') {
    if (front) {
      out.sprite(['dbb', 'dbd', 'dbd', 'bBd', 'dbd'], { d: edge, b: lo, B: mid }, 1, 7);
      put(2, 8, look.hairTie ?? 0xcbb997);
    } else {
      for (const x of [3, 6, 9]) {
        out.sprite(['bB', 'Bb', 'bB', 'Bb', 'dd'], { d: edge, b: lo, B: mid }, x, 9);
        put(x, 11, look.hairTie ?? 0xcbb997);
      }
    }
  }

  paintGear(out, look, front);
  if (!front) return;
  // A shape within the beard or moustache. The beard sits at x4–14, rows 11–14, and the moustache at x7–13, rows 11–12.
  // Only beard pixels turn back to skin. The mouth and the outlines drawn over the beard stay.
  const beardColours = new Set<number>([lo, mid, mix(lo, c.skin[3]!, 0.45), mix(mid, c.skin[3]!, 0.45)]);
  const skinAt = (x: number, y: number) => {
    const p = out.get(x, y);
    if (p.alpha && beardColours.has(p.color)) put(x, y, c.skin[2]!);
  };
  if (look.beard && look.whiskers === 'goatee') {
    // Keep the chin, lose the sides.
    for (const [x, y] of [[4, 11], [5, 11], [13, 11], [14, 11], [5, 12], [6, 12], [13, 12], [6, 13], [7, 13], [13, 13]] as const) skinAt(x, y);
  } else if (look.beard && look.whiskers === 'chops') {
    // Keep the sideburns, lose the chin.
    for (let x = 6; x <= 13; x++) skinAt(x, 12);
    for (let x = 6; x <= 12; x++) skinAt(x, 13);
    for (let x = 8; x <= 11; x++) skinAt(x, 14);
  }
  if (!look.beard && look.facialHair === 'moustache' && look.whiskers === 'handlebar') {
    put(6, 12, mid);
    put(14, 12, mid);
  }
}

/**
 * His hat, glasses, piercings or paint. Shrink the match head with and without them, and stamp whatever
 * they change onto the crisper small head. The match head is 60 × 64, four times this one.
 */
function paintFlair(
  out: PixelBuffer, look: HeadLook & FaceDetails & { flair?: Flair }, front: boolean, blink: boolean,
  club: { jersey: number; trim: number },
): void {
  const { flair, ...bare } = look;
  if (!flair) return;
  const body = { build: 'athletic', tape: false, boots: 0, stature: 0 } as const;
  const colour = palette({ ...bare, ...body }, buildKit(club.jersey, club.trim, 'plain'));
  const view = front ? 'front' : 'back';
  const before = reduce(head({ ...bare, ...body }, colour, view, 0, blink), 4);
  const after = reduce(head({ ...bare, ...body, flair }, colour, view, 0, blink), 4);
  for (let y = 0; y < after.h; y++) for (let x = 0; x < after.w; x++) {
    const was = before.get(x, y), now = after.get(x, y);
    if (was.alpha === now.alpha && (!now.alpha || was.color === now.color)) continue;
    if (now.alpha) out.set(x + 1, y, now.color);
    else erase(out, x + 1, y);
  }
}

/**
 * The match's small head at the grounds' scale: the same hair, brows, eyes and beard, facing
 * three quarters toward or away from the camera. It is mirrored for the other two directions.
 */
export function groundsHead(
  look: HeadLook & FaceDetails & { flair?: Flair }, front: boolean, blink: boolean, cap?: PeakedCap,
  club = { jersey: 0x4a769b, trim: 0xf2efe4 },
): PixelBuffer {
  const out = new PixelBuffer(CHAR_W, 16);
  // A topknot replaces the ponytail, as it does in the match, so the tail and its tie are never drawn.
  // Cornrows drop the braid and its tie, and a perm drops the mullet tail, the same way.
  const cutBase = cutOf(look);
  const swap: Partial<Record<Cut, HeadLook['head']>> = { topknot: 'short', cornrows: 'short', perm: 'short' };
  const base = !(look as { reference?: boolean }).reference && look.headwear?.kind !== 'cap' && cutBase && swap[cutBase]
    ? { ...look, head: swap[cutBase]! }
    : look;
  out.blit(littleHead(base, complexion(look), front ? 'front' : 'back', blink), 1);
  if (!cap) paintDetails(out, look, front);
  paintFlair(out, look, front, blink, club);
  if (cap) {
    // A cap sits a row lower than hair, with its peak over the brow.
    out.sprite(front ? CAP_FRONT : CAP_BACK, {
      c: cap.color, l: mix(cap.color, 0xf8eddd, 0.27), s: shade(cap.color, 0.72),
      b: cap.badge ?? cap.color, d: OUTLINE,
    }, 1, 0);
  }
  return out;
}
