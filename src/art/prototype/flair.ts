// Looks from outside the usual rugby gear: hats, glasses, piercings, face paint and wilder hair.
// Leon picked these from the trial lookbook on 23 December 2026, and asked for heaps of them.
// Like the finer face details, each comes from a hash of the art key: nothing here enters a save or
// moves the match RNG. The painter is src/labs/art/chibi/flair.ts.
import { hashString } from '../match/kit';
import { FIXED, type FaceDetails } from './details';
import type { HeadLook } from './head';

export const HATS = ['backwards', 'trucker', 'bucket', 'beanie', 'akubra', 'surf', 'bandana', 'visor', 'paperCrown', 'cone',
  'santa', 'melon', 'headphones'] as const;
export const GLASSES = ['round', 'square', 'aviators', 'servo', 'threeD', 'goggles', 'patch'] as const;
export const PIERCINGS = ['stud', 'diamond', 'hoop', 'double', 'cross', 'tunnel', 'septum', 'brow'] as const;
export const PAINTS = ['eyeBlack', 'zinc', 'stripes', 'halves', 'bandit', 'star', 'tiger', 'skull', 'whiskers'] as const;
export const WILD_HAIR = ['spikes', 'bowl', 'skullet', 'bolt', 'tips'] as const;
export const WILD_BEARDS = ['soulPatch', 'bushy'] as const;
export const WILD_EYES = ['odd', 'shiner', 'liner', 'wink'] as const;

export interface Flair {
  hat?: typeof HATS[number];
  glasses?: typeof GLASSES[number];
  piercings?: readonly typeof PIERCINGS[number][];
  paint?: typeof PAINTS[number];
  hair?: typeof WILD_HAIR[number];
  whiskers?: typeof WILD_BEARDS[number];
  eyes?: typeof WILD_EYES[number];
}

export type LookGroup = 'Hats' | 'Glasses' | 'Piercings' | 'Face paint' | 'Hair' | 'Beards' | 'Eyes';
export interface LookEntry {
  id: string;
  group: LookGroup;
  name: string;
  flair: Flair;
  /** A dyed head of hair replaces the player's own colour. */
  hair?: number;
}

const entry = (group: LookGroup, id: string, name: string, flair: Flair, hair?: number): LookEntry =>
  ({ id, group, name, flair, ...(hair === undefined ? {} : { hair }) });

export const LOOKBOOK: readonly LookEntry[] = [
  entry('Hats', 'backwards', 'Backwards cap', { hat: 'backwards' }),
  entry('Hats', 'trucker', 'Schooner trucker', { hat: 'trucker' }),
  entry('Hats', 'bucket', 'Bucket hat', { hat: 'bucket' }),
  entry('Hats', 'beanie', 'Pom-pom beanie', { hat: 'beanie' }),
  entry('Hats', 'bush', 'Bush hat', { hat: 'akubra' }),
  entry('Hats', 'surf', 'Surf club cap', { hat: 'surf' }),
  entry('Hats', 'bandana', 'Bandana', { hat: 'bandana' }),
  entry('Hats', 'visor', 'Sun visor', { hat: 'visor' }),
  entry('Hats', 'crown', 'Christmas cracker crown', { hat: 'paperCrown' }),
  entry('Hats', 'cone', 'Mad Monday cone', { hat: 'cone' }),
  entry('Hats', 'santa', 'Santa hat', { hat: 'santa' }),
  entry('Hats', 'melon', 'Watermelon helmet', { hat: 'melon' }),
  entry('Hats', 'headphones', 'Big headphones', { hat: 'headphones' }),
  entry('Glasses', 'round', 'Gold rounds', { glasses: 'round' }),
  entry('Glasses', 'square', 'Thick frames', { glasses: 'square' }),
  entry('Glasses', 'aviators', 'Aviators', { glasses: 'aviators' }),
  entry('Glasses', 'servo', 'Servo wraparounds', { glasses: 'servo' }),
  entry('Glasses', 'three-d', '3D glasses', { glasses: 'threeD' }),
  entry('Glasses', 'goggles', 'Sports goggles', { glasses: 'goggles' }),
  entry('Glasses', 'patch', 'Eye patch', { glasses: 'patch' }),
  entry('Piercings', 'stud', 'Gold stud', { piercings: ['stud'] }),
  entry('Piercings', 'diamond', 'Big diamond', { piercings: ['diamond'] }),
  entry('Piercings', 'hoop', 'Gold hoop', { piercings: ['hoop'] }),
  entry('Piercings', 'double', 'Two rings', { piercings: ['double'] }),
  entry('Piercings', 'cross', 'Dangly cross', { piercings: ['cross'] }),
  entry('Piercings', 'tunnel', 'Ear tunnel', { piercings: ['tunnel'] }),
  entry('Piercings', 'septum', 'Bull ring', { piercings: ['septum'] }),
  entry('Piercings', 'brow', 'Eyebrow bar', { piercings: ['brow'] }),
  entry('Face paint', 'eye-black', 'Eye black', { paint: 'eyeBlack' }),
  entry('Face paint', 'pink-zinc', 'Pink zinc', { paint: 'zinc' }),
  entry('Face paint', 'stripes', 'Club stripes', { paint: 'stripes' }),
  entry('Face paint', 'halves', 'Club halves', { paint: 'halves' }),
  entry('Face paint', 'bandit', 'Bandit mask', { paint: 'bandit' }),
  entry('Face paint', 'star', 'Star eye', { paint: 'star' }),
  entry('Face paint', 'tiger', 'Fete tiger', { paint: 'tiger' }),
  entry('Face paint', 'skull', 'Skull', { paint: 'skull' }),
  entry('Face paint', 'whiskers', 'Cat whiskers', { paint: 'whiskers' }),
  entry('Hair', 'spikes', 'Spikes', { hair: 'spikes' }),
  entry('Hair', 'bowl', 'Bowl cut', { hair: 'bowl' }),
  entry('Hair', 'skullet', 'Skullet', { hair: 'skullet' }),
  entry('Hair', 'bolt', 'Shaved bolt', { hair: 'bolt' }),
  entry('Hair', 'tips', 'Frosted tips', { hair: 'tips' }),
  entry('Hair', 'pink', 'Dyed pink', {}, 0xe85a9b),
  entry('Hair', 'blue', 'Dyed blue', {}, 0x3b78d8),
  entry('Hair', 'green', 'Dyed green', {}, 0x55a844),
  entry('Beards', 'soul', 'Soul patch', { whiskers: 'soulPatch' }),
  entry('Beards', 'bushy', 'Bushranger', { whiskers: 'bushy' }),
  entry('Eyes', 'odd', 'Odd eyes', { eyes: 'odd' }),
  entry('Eyes', 'shiner', 'Black eye', { eyes: 'shiner' }),
  entry('Eyes', 'liner', 'Eyeliner', { eyes: 'liner' }),
  entry('Eyes', 'wink', 'Permanent wink', { eyes: 'wink' }),
];

/** What a look needs before it can wear any of this. */
type Wearer = HeadLook & FaceDetails & { flair?: Flair };

/** Put one or more entries on a player. A later entry replaces the same slot; piercings add up. */
export function wear<T extends Wearer>(look: T, entries: readonly LookEntry[]): T {
  let out = look;
  for (const { flair, hair } of entries) {
    const piercings = [...out.flair?.piercings ?? [], ...flair.piercings ?? []];
    const worn: Flair = { ...out.flair, ...flair, ...(piercings.length ? { piercings } : {}) };
    out = { ...out, ...(hair === undefined ? {} : { hair }), ...(Object.keys(worn).length ? { flair: worn } : {}) };
    // Peroxide would hide the dye.
    if (hair !== undefined && out.cut === 'bleach') {
      out = { ...out };
      delete out.cut;
    }
    if (flair.whiskers) {
      // The new beard replaces his own.
      out = { ...out, beard: false };
      delete out.facialHair;
      delete out.whiskers;
    }
  }
  return out;
}

/** One loud thing at most. A cap, band or beard he already has rules some of them out. */
function suits(look: Wearer, { group, flair, hair }: LookEntry) {
  const covered = look.head === 'headgear' || !!look.headwear;
  if (group === 'Hats' || group === 'Hair') return !covered && !(look.head === 'bald' && (hair !== undefined || flair.hair));
  if (group === 'Piercings') return look.head !== 'headgear';
  return group !== 'Beards' || !look.beard && !look.facialHair;
}

/**
 * `share` of players (0–1) wear something from `from`. The same key gives the same answer,
 * and a bigger share only adds players.
 */
export function flairEntries(key: string, look: Wearer, share: number, from: readonly LookEntry[] = LOOKBOOK): LookEntry[] {
  const roll = (salt: string) => {
    let h = hashString(`${key}/${salt}`);
    h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
    h = Math.imul(h ^ h >>> 12, 0x297a2d39);
    return (h ^ h >>> 15) >>> 0;
  };
  if (roll('flair') % 1000 >= share * 1000) return [];
  const open = from.filter(e => suits(look, e));
  // Choose the kind first, or the longest list would win most of the time.
  const groups = [...new Set(open.map(e => e.group))];
  if (!groups.length) return [];
  const group = groups[roll('group') % groups.length]!;
  const options = open.filter(e => e.group === group);
  const picked = [options[roll('entry') % options.length]!];
  const ears = open.filter(e => e.group === 'Piercings');
  if (group !== 'Piercings' && ears.length && roll('extra') % 4 === 0) picked.push(ears[roll('ear') % ears.length]!);
  return picked;
}

/** Heaps: about eight players in ten wear something. */
export const FLAIR_SHARE = .8;

export function dress<T extends Wearer>(id: string, look: T): T {
  return FIXED.has(id) ? look : wear(look, flairEntries(id, look, FLAIR_SHARE));
}
