import type { Kit } from '../../../art/match/kit';
import { resolveKits } from '../../../art/match/kitClash';
import { castLooks } from '../../../art/prototype/player';
import type { Side } from '../../../match/core/snapshot';
import type { TeamSheet } from '../../../sim/events';
import { drawCarry, reflected, type CarryPose } from '../chibi/carry';
import { chibiLook, type ChibiLook, type Subject } from '../chibi/identity';
import { head } from '../chibi/head';
import { palette, type PixelBuffer } from '../chibi/ink';
import type { FrameStore } from './store';
import { isCheer } from './finish';
import { tee } from './moments';
import { centreOffset, matchPose, type PitchPicture } from './pose';

export type Size = 44 | 88;
export interface Uniform {
  kit: Kit;
  look: ChibiLook;
  id: string;
  /** A short stand-in for id in frame keys. Equal ids share a tag; different ids never do. */
  tag: string;
}

// One tag per art identity for the life of the page: a season of fixtures adds a
// few hundred, and each previewed strip one more.
// The worker receives the tag with the uniform, so its keys match the main thread's.
const tags = new Map<string, string>();

/** Freeze the fixture's art identity independently on each side, including the bench numbers. */
export function uniform(side: Side, who: string, kit: Kit, look: ChibiLook): Uniform {
  const id = JSON.stringify(['chibi/1', side, who, kit, look]);
  let tag = tags.get(id);
  if (tag === undefined) tags.set(id, tag = '#' + tags.size.toString(36));
  return { kit, look, id, tag };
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
  return person.tag + JSON.stringify([size, p.who, p.action, p.frame, p.strideFrame, p.facing, p.left,
    p.possession, p.movement, p.tired, p.lookUp, p.teeFlip, half, p.turn, p.release?.x, p.release?.y,
    p.blink, p.breathe, p.stand, p.jump, p.stop, p.jink, p.lowEscape, p.followThrough, p.restartKick, p.kickLanding, p.runUp, p.scoreAge, p.scoreEntry, p.reducedDive, p.cheer, p.showBall, p.sole?.[0], p.sole?.[1]]);
}

export function hand(person: Uniform, p: PitchPicture, half: number) {
  return centreOffset(matchPose(person.look, p, half), p.left !== !!p.turn);
}

export type HeadStore = FrameStore<{ pixels: PixelBuffer; bytes: number }>;

/** Contact uses its own braced drawing. Fatigue is painted after mounting the head. */
function actorHead(store: HeadStore, person: Uniform, p: PitchPicture, pose: CarryPose) {
  const facing = pose.look ? 'side' : p.facing;
  const key = person.id + '/' + facing + (p.blink ? '/blink' : '') + '/' + (pose.mouth ?? '') + '/' + (pose.hairSway ?? 0);
  const hit = store.get(key);
  if (hit) return hit.pixels;
  const pixels = head(person.look, palette(person.look, person.kit), facing, pose.hairSway, !!p.blink, false, pose.mouth);
  store.put(store.epoch, key, { pixels, bytes: pixels.data.byteLength });
  return pixels;
}

/** Phaser mirrors the actor. Undo the study viewer's mirror after lettering so the number reads correctly. */
export function drawFrame(person: Uniform, p: PitchPicture, half: number, size: Size, heads?: HeadStore) {
  const mirrorPrint = p.facing === 'back' && p.left;
  const pose = matchPose(person.look, p, half);
  // Keep the card expression between reactions, including on a direct seek.
  if (isCheer(p.action) || p.action === 'chestBump') pose.mouth = p.cheer === 'cupEar' ? 'parted' : 'smile';
  else if (p.action === 'handsOnHead' || p.action === 'call') pose.mouth = 'parted';
  else if (p.action === 'armsFolded' || p.action === 'handsOnHips') pose.mouth = 'closed';
  const { pixels } = drawCarry(person.look, {
    ...(heads && size === 88 ? { face: actorHead(heads, person, p, pose) } : {}),
    pose, kit: person.kit, resolution: size,
    facing: p.facing, left: mirrorPrint, reverseLegs: !!p.turn, blink: !!p.blink,
    possession: p.possession && p.action !== 'goalRoutine' && p.action !== 'teeKick' && p.action !== 'highReach',
  });
  const frame = mirrorPrint ? reflected(pixels) : pixels;
  tee(frame, p);
  return frame;
}
