import type { Kit } from '../../../art/match/kit';
import { resolveKits } from '../../../art/match/kitClash';
import { castLooks } from '../../../art/prototype/player';
import type { Side } from '../../../match/core/snapshot';
import type { TeamSheet } from '../../../sim/events';
import { drawCarry, reflected } from '../chibi/carry';
import { chibiLook, type ChibiLook, type Subject } from '../chibi/identity';
import { head } from '../chibi/head';
import { palette, type PixelBuffer } from '../chibi/ink';
import type { FrameStore } from './store';
import { tee } from './moments';
import { centreOffset, matchPose, type PitchPicture } from './pose';

export type Size = 44 | 88;
export interface Uniform {
  kit: Kit;
  look: ChibiLook;
  id: string;
}

/** Freeze the fixture's art identity independently on each side, including the bench numbers. */
export function uniform(side: Side, who: string, kit: Kit, look: ChibiLook): Uniform {
  return { kit, look, id: JSON.stringify(['chibi/1', side, who, kit, look]) };
}

export interface ClubCast {
  clubId: string;
  squad: readonly Subject[];
}

export function matchCast(sheets: Record<Side, TeamSheet>, club?: ClubCast) {
  const kits = resolveKits(sheets.home, sheets.away);
  const team = (side: Side) => {
    const sheet = sheets[side];
    const cast = castLooks([sheet]);
    // A career sheet uses the coach's tactical slot. The player's own position
    // determines his build. Keep the shirt number and identity from this fixture.
    const squad = club?.clubId === sheet.clubId ? club.squad : undefined;
    const people = new Map<string, Uniform>();
    for (const entry of [...sheet.roster ?? [], ...sheet.bench ?? []]) {
      const who = entry.id ?? entry.name;
      if (people.has(who)) throw new Error('Ambiguous player on a team sheet');
      const player = entry.id && squad?.find(p => p.id === entry.id);
      const look = player ? chibiLook({ ...entry, position: player.position }, cast) : cast(who);
      const position = player ? player.position : entry.position;
      const runner = position === 'hooker' || position === 'halfback' ? { ...look, runningRole: position } : look;
      people.set(who, uniform(side, who, kits[side], runner));
    }
    return people;
  };
  return { home: team('home'), away: team('away') };
}

/** Both the CPU frame and the per-slot last upload use this exact comparison. Lift is a transform. */
export function frameKey(person: Uniform, p: PitchPicture, half: number, size: Size) {
  return person.id + JSON.stringify([size, p.who, p.action, p.frame, p.strideFrame, p.facing, p.left,
    p.possession, p.movement, p.tired, p.lookUp, p.teeFlip, half, p.turn, p.release?.x, p.release?.y,
    p.blink, p.breathe, p.jump, p.stop, p.jink, p.followThrough, p.restartKick, p.kickLanding, p.runUp, p.scoreAge, p.scoreEntry, p.sole?.[0], p.sole?.[1]]);
}

export function hand(person: Uniform, p: PitchPicture, half: number) {
  return centreOffset(matchPose(person.look, p, half), p.left !== !!p.turn);
}

export type HeadStore = FrameStore<{ pixels: PixelBuffer; bytes: number }>;

/** Only ordinary actor tiles use this path. The uniform ID includes the full
 * look and kit. Sway and brace are always off here, and the tilt is applied
 * later to the body. Shared contact faces have their own expressions. */
function actorHead(store: HeadStore, person: Uniform, p: PitchPicture) {
  const key = person.id + '/' + p.facing + (p.blink ? '/blink' : '');
  const hit = store.get(key);
  if (hit) return hit.pixels;
  const pixels = head(person.look, palette(person.look, person.kit), p.facing, 0, !!p.blink);
  store.put(store.epoch, key, { pixels, bytes: pixels.data.byteLength });
  return pixels;
}

/** Phaser mirrors the actor. Undo the study viewer's mirror after lettering so the number reads correctly. */
export function drawFrame(person: Uniform, p: PitchPicture, half: number, size: Size, heads?: HeadStore) {
  const mirrorPrint = p.facing === 'back' && p.left;
  const { pixels } = drawCarry(person.look, {
    ...(heads && size === 88 ? { face: actorHead(heads, person, p) } : {}),
    pose: matchPose(person.look, p, half), kit: person.kit, resolution: size,
    facing: p.facing, left: mirrorPrint, reverseLegs: !!p.turn, blink: !!p.blink,
    possession: p.possession && p.action !== 'goalRoutine' && p.action !== 'teeKick' && p.action !== 'highReach',
  });
  const frame = mirrorPrint ? reflected(pixels) : pixels;
  tee(frame, p);
  return frame;
}
