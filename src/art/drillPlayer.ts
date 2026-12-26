import type { Player } from '../core/state';
import { OUTLINE, type Kit } from './match/kit';
import { bentContactArm, fitLegs } from './match/limbs';
import { drawMomentPlayer } from './match/moments';
import { PixelBuffer, shade } from './pixel';
import { head } from '../labs/art/chibi/head';
import { palette } from '../labs/art/chibi/ink';
import { reduce } from '../labs/art/chibi/scale';
import { playerFigure } from './playerFigure';
import { CENTRE, drawPrototypePlayer, PAINT_FOOT, PAINT_H, stand, WIDTH, type Appearance, type Facing } from './prototype/player';
import { add, blend, blendBody, body, contactPainter, type Body, type Point } from './prototype/tackle';

export type DrillPlayerPose = 'idle' | 'run' | 'launch' | 'stair' | 'winded' | 'pass' | 'catch' | 'lift' | 'liftSetup' | 'watch' | 'point' | 'bath' | 'shoot';
export interface DrillPlayerFrame { pixels: PixelBuffer; anchor?: Point }

export function drillPlayerAppearance(id: string, player?: Pick<Player, 'appearanceKey' | 'position'> & { heightCm?: number }): Appearance {
  return playerFigure(player?.appearanceKey ?? id, player?.heightCm);
}

export interface DrillPose {
  body: Body;
  near: Point;
  far: Point;
  prop?: Point;
  gaze?: number;
  facing?: Facing;
  effort?: 'tired' | 'spent' | 'exhale';
  blink?: boolean;
}

const standing = (crouch = 0, lean = 0) => body([19, 27 + crouch], [19 + lean, 20 + crouch], [12 + lean, 3 + crouch],
  [22, 31], [23, 34], [16, 31], [15, 34]);

function pass(progress: number, catching: boolean): DrillPose {
  // Load low at the hip, rotate into the throw, and cushion the return against the chest.
  const reach = catching ? 1 - progress : progress;
  const load = Math.sin(reach * Math.PI);
  const hand: Point = [21 + 10 * reach, 25 - 2 * reach + load * (catching ? .5 : 2)];
  return { body: standing(2 - 2 * reach + load, 4 * reach - 1 - (catching ? 0 : load)),
    near: hand, far: add(hand, -4, -2 - load), prop: add(hand, 0, -2) };
}

const readyLift = body([19, 27], [19, 20], [12, 3], [23, 31], [25, 34], [15, 31], [14, 34]);
const lowLift = body([17, 31], [23, 25], [17, 10], [24, 32], [25, 34], [13, 32], [14, 34]);
const lowGrip: Point = [31, 33];

function lift(frame: number): DrillPose {
  const progress = Math.min(1, frame / 8);
  const middle = readyLift;
  const high = body([19, 26], [18, 19], [11, 2], [23, 30], [25, 34], [15, 30], [14, 34]);
  const arms = (p: Point): [Point, Point] => [add(p, 0, 1), add(p, -5, 0)];
  const overhead: Point = frame === 9 ? [29, 5] : frame === 10 ? [31, 4] : [30, 4];
  const prop = progress < .5 ? blend(lowGrip, [29, 22], 2 * progress) : blend([29, 22], overhead, 2 * progress - 1);
  const [near, far] = arms(prop);
  return { body: progress < .5 ? blendBody(lowLift, middle, 2 * progress) : blendBody(middle, high, 2 * progress - 1),
    near, far, prop, gaze: Math.round(progress * 2), effort: frame > 8 ? 'spent' : 'exhale', blink: frame === 9 };
}

/** The set, the dip, the rise past his face, the release at the top and the follow-through. */
function shoot(frame: number, form: Appearance['shotForm']): DrillPose {
  const f = Math.max(0, Math.min(5, frame));
  const dip = [1, 3, 1, 0, 0, 0][f]!;
  const prop: Point = ([[25, 24], [25, 25], [25, 12], [26, 1]] as Point[])[Math.min(f, 3)]!;
  // The shooting hand is under the ball and the other beside it; after it has gone the wrist stays folded over.
  if (f >= 4 && form === 'snap') {
    return { body: standing(0, 2), near: [32, f === 4 ? 4 : 7], far: [24, 18], gaze: 2 };
  }
  if (f >= 4 && form === 'high') {
    return { body: standing(), near: [24, 1], far: [f === 4 ? 29 : 31, f === 4 ? 6 : 15], gaze: 2 };
  }
  const near: Point = f < 4 ? add(prop, -1, 3) : f === 4 ? [28, 3] : [27, 6];
  const far: Point = f < 4 ? add(prop, -3, 1) : f === 4 ? [23, 5] : [22, 9];
  return { body: standing(dip, f === 3 ? 1 : 0), near, far, ...(f < 4 ? { prop } : {}), gaze: f > 1 ? 2 : 1 };
}

// Six beats in the chase drill. The two styles share the same foot
// contacts. The driving runner folds the heel up as the other foot lands.
function practiceRun(frame: number, drive: boolean): DrillPose {
  const beat = frame % 6;
  const dip = drive ? [1, 2, -1][beat % 3]! : 0;
  const hip: Point = [19, 27 + dip];
  const shoulder = add(hip, drive ? 5 : 0, drive ? -6 : -7);
  function step(i: number, side: number): [Point, Point] {
    const x = [4, 0, -4, -6, 0, 5][i]!;
    const lift = (drive ? [0, 0, 2, 6, 5, 3] : [0, 0, 1, 2, 2, 1])[i]!;
    const foot: Point = [hip[0] + side + x, 34 - lift];
    return [add(hip, side + x * 0.5 + 2, 3 - lift * 0.6), foot];
  }
  const swing = [1, 0.5, -0.5, -1, -0.5, 0.5][beat]!;
  const hand = (u: number) => add(shoulder, 3 + (drive ? 5 : 2) * u, drive ? 4 - 3 * u : 6 - u);
  return {
    body: body(hip, shoulder, add(shoulder, -7, -17), ...step(beat, 2), ...step((beat + 3) % 6, -2)),
    near: hand(-swing), far: hand(swing),
  };
}

function stair(frame: number): DrillPose {
  const f = frame % 6;
  // One boot pushes off while the other lands on the next tread.
  const high = [0, 3, 6, 7, 6, 4][f]!;
  const sweep = [-8, -5, -1, 3, 7, 8][f]!;
  const planted = [6, 3, 0, -3, -6, -9][f]!;
  const forward = (f < 3 ? 1 : -1) * (frame < 6 ? 1 : -1);
  const lead: Point = [18 + sweep, 34 - high];
  const leadKnee: Point = [22 + Math.round(sweep / 2), 31 - high];
  const support: Point = [18 + planted, 34];
  const supportKnee: Point = [21 + Math.round(planted / 2), 30];
  const p = frame < 6 ? body([18, 27], [22, 20], [15, 3], leadKnee, lead, supportKnee, support)
    : body([18, 27], [22, 20], [15, 3], supportKnee, support, leadKnee, lead);
  return { body: p, near: [24 + forward * 5, 23 - forward * 3], far: [21 - forward * 5, 23 + forward * 3], gaze: 1 };
}

function watch(progress: number): DrillPose {
  const pose = standing(0, progress);
  return { body: { ...pose, head: add(pose.head, 0, 2 * progress) },
    near: [20, 23], far: [24, 25], gaze: 1 - progress, blink: progress > .85 };
}

function bath(progress: number): DrillPose {
  const tuck = 1 - progress;
  return { body: body([19, 29], [19, 22], [12, 5], [25, 30 - 5 * tuck], [24, 34 - 6 * tuck], [15, 30 - 4 * tuck], [14, 34 - 5 * tuck]),
    near: blend([33, 11], [23, 20], progress), far: blend([5, 12], [14, 20], progress), facing: 'front',
    effort: progress > .75 ? 'spent' : 'exhale', blink: progress > .35 && progress < .7 };
}

/** Body and hand targets in logical paint pixels, shared with the larger trial figure. */
export function drillPose(pose: DrillPlayerPose, frame: number, form?: Appearance['shotForm'], stride?: NonNullable<Appearance['motion']>['stride']): DrillPose | undefined {
  const progress = frame / 8;
  switch (pose) {
    case 'run': return stride && stride !== 'standard' ? practiceRun(frame, stride === 'drive') : undefined;
    case 'pass': return pass(progress, false);
    case 'catch': return pass(progress, true);
    case 'lift': return lift(frame);
    case 'liftSetup': return { body: blendBody(readyLift, lowLift, progress),
      near: blend([24, 26], add(lowGrip, 0, 1), progress), far: blend([15, 27], add(lowGrip, -5, 0), progress), prop: lowGrip };
    case 'shoot': return shoot(frame, form);
    case 'watch': return watch(progress);
    case 'bath': return bath(progress);
    case 'stair': return stair(frame);
    case 'point': return { body: standing(1 - progress, 3 * progress), near: blend([24, 27], [34, 15], progress),
      far: blend([15, 24], [11, 26], progress), ...(progress > .65 ? { effort: 'exhale' as const } : {}) };
    default: return undefined;
  }
}

/** The club's colours as basketball wears them: a singlet with no cuffs, and bare shins where the long socks were. */
function onCourt(kit: Kit, look: Appearance): Kit {
  const shin = shade(look.skin, .92);
  return { ...kit, pattern: kit.pattern === 'sleeves' ? 'plain' : kit.pattern, sock: shin, sockHoop: shin };
}

/** Below every collar and above every shin, in the finished frame. */
const WAIST = 28;

/** A match picture in this kit, without the coloured band it paints on each shin. In a plain kit the
 * band is the only trim below the waist, so that is where the band's pixels are found. */
function bareLegged(kit: Kit, draw: (kit: Kit) => PixelBuffer): PixelBuffer {
  const out = draw(kit);
  const banded = draw({ ...kit, pattern: 'plain' });
  const bare = draw({ ...kit, pattern: 'plain', trim: kit.sock });
  for (let i = WAIST * out.w * 4; i < out.data.length; i++) {
    if (banded.data[i] !== bare.data[i]) out.data[i] = bare.data[i]!;
  }
  return out;
}

/** Draw the same head, build and kit as a match, with training poses sampled at explicit scene beats.
 * Prop anchors come from the painted pose and use the same baseline and height adjustment as the sprite.
 */
export function drawDrillPlayer(look: Appearance, club: Kit, pose: DrillPlayerPose, frame: number): DrillPlayerFrame {
  const kit = onCourt(club, look);
  const sample = drillPose(pose, frame, look.shotForm, look.motion?.stride);
  // Keep finer cuts and accessories when the very same match head is reduced
  // to the drill sprite's 17 × 18 mount. Paint once even for the three kit passes.
  const face = new PixelBuffer(17, 18);
  const master = head(look, palette(look, kit), sample?.facing ?? 'side', 0, sample?.blink);
  const gaze = Math.round(sample?.gaze ?? 0);
  face.blit(reduce(master, 4), 1, 2 - gaze);
  const actor = { ...look, headPixels: face };
  if (pose === 'idle' || (pose === 'run' && !sample) || pose === 'launch') {
    return { pixels: bareLegged(kit, k => drawPrototypePlayer(actor, k, pose === 'idle' ? 'idle' : 'run', frame, 'side', false,
      undefined, 0, pose === 'launch' ? 'drive' : undefined)) };
  }
  if (pose === 'winded') return { pixels: bareLegged(kit, k => drawMomentPlayer(actor, k, 'blowing', frame, 'side', false)) };

  if (!sample) throw new Error(`Missing drill pose ${pose}`);
  const b = new PixelBuffer(WIDTH, PAINT_H);
  const brush = contactPainter(b);
  const p = fitLegs(sample.body);
  const arm = (shoulder: Point, hand: Point, far: boolean) => {
    // Keep the elbow behind the hand as it swings past the hip.
    const reverse = pose === 'run' ? hand[0] <= shoulder[0] : hand[1] < shoulder[1];
    const points = bentContactArm(shoulder, hand, reverse ? -1 : 1);
    brush.arm(points.shoulder, points.elbow, points.hand, look, far);
  };
  brush.legs(p, look, { ...kit, trim: kit.sock });
  // The runner turns side-on. A paired grip turns both shoulders towards the crate.
  arm(add(p.shoulder, pose === 'run' ? 1 : sample.prop ? 0 : -4, 0), sample.far, true);
  // The chin lifts with the gaze. Keep the neck joined to the shoulders.
  b.fillRect(p.shoulder[0], p.shoulder[1] - 4, 3, 5, shade(look.skin, .72));
  brush.torso(p, look, kit);
  const front = sample.facing === 'front';
  if (sample.effort) {
    const x = front ? 8 : 11;
    face.fillRect(x, 14 - gaze, 3, 2, 0x481e2e);
    face.set(x + 1, 15 - gaze, 0xe6756b);
  }
  b.blit(face, Math.round(p.head[0]), Math.round(p.head[1]));
  arm(add(p.shoulder, pose === 'run' ? -1 : 4, 0), sample.near, false);
  b.outline(OUTLINE);
  const stature = pose === 'bath' ? 0 : look.stature;
  return { pixels: stand(b, stature),
    ...(sample.prop ? { anchor: [sample.prop[0] - CENTRE, sample.prop[1] - PAINT_FOOT - stature] } : {}) };
}
