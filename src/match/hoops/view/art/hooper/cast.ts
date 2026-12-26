// src/match/hoops/view/art/hooper/cast.ts — which face, hair and body each basketball
// player has, chosen from the rugby players' own options (labs/art/chibi/head.ts). A look
// is a pure function of who he is, so he is the same in every match, on every seed and
// after every seek, and it never touches the match's dice.
import { faceDetails } from '../../../../../art/prototype/details';
import type { ChibiLook } from '../../../../../labs/art/chibi/identity';
import { courtStature, motionFor, shotFormFor, statureFor } from '../../../../../art/playerFigure';
import type { ManView } from '../../../snapshot';
import { KIT_BASE, hashKey, type Identity } from '../look';
import { stripFor, type Hooper } from './body';

const SKIN = [0xf3c9a0, 0xd59a68, 0xb97a4e, 0x8a5636, 0x6d4334] as const;
/** Hair for the lightest skins, and for the rest. */
const FAIR_HAIR = [0x16141c, 0x3a2416, 0x3a2416, 0x9c4a2b, 0xc9973f] as const;
const DARK_HAIR = [0x16141c, 0x16141c, 0x16141c, 0x3a2416] as const;
/** Every rugby cut but the scrum cap, which nobody wears on a basketball court. */
export const CUTS = ['short', 'buzz', 'curls', 'braids', 'mohawk', 'bald', 'ponytail', 'flatTop', 'headband', 'mullet'] as const;
const JAW = ['round', 'square', 'narrow', 'broad', 'long', 'soft'] as const;
const FEATURES = ['soft', 'strong', 'fine'] as const;
const MOUTH = ['closed', 'smirk', 'parted', 'smile'] as const;
/** White, black, gold and fluoro sneakers. */
const SHOES = [0xf3eee0, 0x293449, 0xe6be57, 0x8fd93f] as const;

const BUILDS = ['lean', 'athletic', 'stocky'] as const;

const pick = <T>(from: readonly T[], h: number): T => from[h % from.length]!;

type Cut = (typeof CUTS)[number];
// A lab team is generated in a fixed order. Only legacy pictures lack its key.
const keyFor = (p: Identity): string => p.rosterKey ?? `legacy/${p.id ?? 0}`;
const rollFor = (p: Identity, what: string): number => hashKey(`${keyFor(p)}/${what}`);
const ownCut = (p: Identity): Cut => pick(CUTS, rollFor(p, 'cut'));

/** One player's look, in his own cut unless given another. What goes with a cut (a tie, room for a headband) follows it. */
export function hooperLook(p: Identity, cut: Cut = ownCut(p)): ChibiLook {
  const roll = (what: string): number => rollFor(p, what);
  const beard = roll('beard') % 5 === 0;
  const whiskers = roll('whiskers') % 6;
  const band = cut !== 'headband' && cut !== 'curls' && cut !== 'ponytail' && roll('band') % 5 === 0;
  const skin = pick(SKIN, roll('skin'));
  const look: ChibiLook = {
    skin, hair: pick(skin === SKIN[0] || skin === SKIN[1] ? FAIR_HAIR : DARK_HAIR, roll('hair')), head: cut, jaw: pick(JAW, roll('jaw')), features: pick(FEATURES, roll('features')),
    beard, restingMouth: pick(MOUTH, roll('mouth')), build: pick(BUILDS, roll('build')), tape: roll('wrist') % 3 === 0,
    shotForm: shotFormFor(p.rosterKey), motion: motionFor(p.rosterKey),
    boots: pick(SHOES, roll('shoes')), stature: courtStature(statureFor(p.heightCm)), number: p.num,
    ...(!beard && whiskers < 2 && { facialHair: whiskers === 0 ? ('moustache' as const) : ('stubble' as const) }),
    ...(band && { headwear: { kind: 'band' as const, color: KIT_BASE[p.side].trim } }),
    ...((cut === 'braids' || cut === 'ponytail') && { hairTie: KIT_BASE[p.side].trim }),
  };
  return { ...look, ...finer(p, look) };
}

/** The rugby players' finer details (the cut within a haircut, eyes, nose, a scar or freckles), less the ear that twenty seasons of scrums leave. */
function finer(p: Identity, look: ChibiLook): ReturnType<typeof faceDetails> {
  const { mark, ...rest } = faceDetails(keyFor(p), look);
  return mark === undefined || mark === 'ear' ? rest : { ...rest, mark };
}

/**
 * A side's players, the starters first. Hair is what tells players apart at match size, so no
 * two on a side share a cut (there is one each for a squad of ten): a player whose cut is
 * taken gets the next one along.
 */
export function hooperTeam(squad: readonly Identity[]): Hooper[] {
  const taken = new Set<Cut>();
  return squad.map((p) => {
    let cut = ownCut(p);
    for (let i = 1; i < CUTS.length && taken.has(cut); i++) cut = CUTS[(CUTS.indexOf(cut) + 1) % CUTS.length]!;
    taken.add(cut);
    return { look: hooperLook(p, cut), number: p.num, strip: stripFor(p.side) };
  });
}

/** His own portrait and training look, with the court's larger shin scale. */
export function clubLook(own: ChibiLook, number: number): ChibiLook {
  return { ...own, stature: courtStature(own.stature), number };
}

/** Whoever has a look of his own (a club match's players, who are known at the club); null for one made up here. */
export type LookFor = (man: ManView) => ChibiLook | null;

/** Every man in the match, by id, each with the one look he keeps on the floor or off it. A side's bench picks its cuts after its starters. */
export function hooperMen(men: readonly ManView[], lookFor?: LookFor): Hooper[] {
  const out: Hooper[] = [];
  for (const side of ['home', 'away'] as const) {
    const squad = men.filter((m) => m.side === side);
    hooperTeam(squad).forEach((h, k) => {
      const man = squad[k]!;
      const own = lookFor?.(man);
      out[man.id] = own ? { ...h, look: clubLook(own, man.num) } : h;
    });
  }
  return out;
}
