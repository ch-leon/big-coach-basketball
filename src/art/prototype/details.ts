// Finer drawing details for a face that already has a skin, hair colour and haircut (#1616).
// Each one comes from its own hash of the art key, so nothing here enters a save, moves the
// match RNG or changes the recipe that chose the player's haircut.
import { colorDistance, hashString, luminance } from '../match/kit';
import { PROFILE_APPEARANCE_V1 } from '../../data/playerAppearance';
import type { Head, HeadLook } from './head';

/** Variations within a haircut. A renderer that does not know one draws the haircut itself. */
export const CUTS = {
  short: ['crop', 'parted', 'curtains'],
  buzz: ['bleach'],
  mullet: ['perm'],
  curls: ['afro', 'curlFade'],
  braids: ['locs', 'cornrows'],
  mohawk: ['frohawk'],
  bald: ['horseshoe'],
  ponytail: ['topknot'],
  flatTop: ['slant'],
} as const satisfies Partial<Record<Head, readonly string[]>>;
export type Cut = typeof CUTS[keyof typeof CUTS][number];

export const EYES = ['round', 'narrow', 'heavy'] as const;
export const NOSES = ['button', 'broad', 'bent', 'long'] as const;
export const MARKS = ['freckles', 'scar', 'ear', 'gap'] as const;
export const CAP_PANELS = ['plain', 'crown', 'ear', 'stripe', 'halves'] as const;

export interface FaceDetails {
  cut?: Cut;
  eyes?: typeof EYES[number];
  /** Eye colour, dark then light. Brown when absent. */
  iris?: readonly [number, number];
  nose?: typeof NOSES[number];
  /** Freckles, a scar through the brow, a cauliflower ear or a missing tooth. */
  mark?: typeof MARKS[number];
  /** A shape within the player's beard or moustache. */
  whiskers?: 'goatee' | 'chops' | 'handlebar';
  capPanel?: typeof CAP_PANELS[number];
  capAccent?: number;
  /** Long hair that hangs out from under a scrum cap. */
  capHair?: 'mullet' | 'braids';
  bandStripe?: boolean;
}

/** Mick Barrow is on the title screen and in the brand captures. He keeps the face he has there. */
export const FIXED: ReadonlySet<string> = new Set([PROFILE_APPEARANCE_V1 + 'v1-captain-mick-barrow']);

const IRIS = [[0x2f6790, 0x86c8e6], [0x3f6b3a, 0x9ac06a], [0x5b6472, 0xaebccb]] as const;
const ACCENTS = [0xf2efe4, 0xe2b44a, 0x23252f, 0x9bd6b0, 0x7fb7d6, 0xd8743a] as const;

/** The cut only applies to the haircut it varies, so a changed haircut never keeps the old one's. */
export function cutOf(look: Pick<HeadLook, 'head'> & FaceDetails): Cut | undefined {
  const family: readonly Cut[] = CUTS[look.head as keyof typeof CUTS] ?? [];
  return look.cut && family.includes(look.cut) ? look.cut : undefined;
}

export function faceDetails(id: string, look: HeadLook): FaceDetails {
  // The hash's low bits barely change between salts. Stir it so each detail is chosen on its own.
  const pick = (salt: string, n: number) => {
    let h = hashString(`${id}/${salt}-v2`);
    h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
    h = Math.imul(h ^ h >>> 12, 0x297a2d39);
    return ((h ^ h >>> 15) >>> 0) % n;
  };
  const cap = look.head === 'headgear';
  // The scrum cap's panel predates the other details. Two patterns join the original three.
  const original = look.headwear?.kind === 'cap' ? CAP_PANELS[hashString(id + '/cap-v1') % 3]! : undefined;
  if (FIXED.has(id)) return original ? { capPanel: original } : {};

  const family: readonly Cut[] = CUTS[look.head as keyof typeof CUTS] ?? [];
  const cut = family[pick('cut', family.length + 1)];
  const pale = luminance(look.skin) > 165;
  const iris = pale && pick('iris', 2) ? IRIS[pick('iris-shade', IRIS.length)] : undefined;
  const mark = MARKS[pick('mark', MARKS.length * 2)];
  const whiskers = look.beard ? ([undefined, 'goatee', 'chops'] as const)[pick('beard', 3)]
    : look.facialHair === 'moustache' && pick('moustache', 2) ? 'handlebar' as const : undefined;
  // A second colour close to the cap's own would vanish at match size.
  const accents = ACCENTS.filter(c => colorDistance(c, look.headwear?.color ?? 0x414763) > 150);
  const capHair = cap ? ([undefined, 'mullet', 'braids'] as const)[pick('cap-hair', 3)] : undefined;
  return {
    eyes: EYES[pick('eyes', EYES.length)]!,
    nose: NOSES[pick('nose', NOSES.length)]!,
    ...(cut ? { cut } : {}),
    ...(iris ? { iris } : {}),
    // Freckles are lost on darker skin at this scale. Those players keep a clear face.
    ...(mark && (mark !== 'freckles' || pale) ? { mark } : {}),
    ...(whiskers ? { whiskers } : {}),
    ...(cap ? {
      capPanel: ([original ?? 'plain', 'stripe', 'halves'] as const)[pick('cap', 3)]!,
      capAccent: accents[pick('cap-accent', accents.length)]!,
    } : {}),
    ...(capHair ? { capHair } : {}),
    ...(look.headwear?.kind === 'band' && pick('band', 2) ? { bandStripe: true } : {}),
  };
}
