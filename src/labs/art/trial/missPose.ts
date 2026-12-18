import { drawCarry, reflected, type CarryPose } from '../chibi/carry';
import { sum, type P } from '../chibi/ink';
import { turn } from '../chibi/limbs';
import type { Uniform } from './frame';
import type { MissFrame, Reaction } from './miss';

// Hip height, spine and head roll, then two legs and two arms.
// Each limb is a pair of joint offsets and a boot or hand rotation.
// Offsets use the 4x chibi rig. Legs start at the hip, arms at the shoulder.
const ready = [38, 13, 0,  -11, 16, -19, 27, 0,  20, 14, 22, 26, 0,  -6, 20, 10, 24, -28, 14, 14, 30, 6, -50];
const grab = [39, 24, 9,  1, 18, -15, 28, 7,  24, 14, 30, 26, -9,  11, 19, 28, 9, -47, 17, 11, 32, 0, -62];
const reach = [32, 42, 22,  -16, 18, -36, 17, 43,  27, 5, 32, 21, 5,  19, 13, 37, 3, -58, 20, 6, 39, -2, -74];
const skid = [22, 58, 35,  -24, 10, -42, 0, 67,  24, 1, 41, 9, -25,  18, 16, 38, 13, -65, 19, 2, 39, 7, -82];
const kneel = [26, 39, 11,  -2, 18, -25, 14, 65,  27, -4, 32, 15, 0,  5, 22, 23, 35, -14, 19, 15, 38, 6, -61];
const kneel2 = [29, 19, -6,  -1, 20, -25, 16, 62,  27, -2, 29, 18, 0,  -6, 20, 10, 33, -22, 12, 18, 26, 27, -28];
const dive = [42, 72, 45,  -26, -10, -46, -2, 59,  -6, 13, -28, 26, 54,  20, 13, 41, 14, -86, 21, -4, 40, -11, -118];
const splat = [17, 99, 84,  -26, -7, -40, -24, 105,  -12, 7, -32, 0, 82,  20, 11, 41, 10, -78, 20, -4, 41, -11, -110];
const flat = [15, 99, 79,  -25, 3, -46, 5, 91,  -10, 6, -32, 6, 83,  20, 10, 41, 11, -82, 20, -5, 39, -13, -117];
const prop = [15, 73, 14,  -26, 4, -46, 4, 96,  -9, 6, -31, 4, 77,  -6, 17, 16, 21, -6, 14, 14, 29, 28, -27];
const hit = [41, 9, -9,  -4, 18, -15, 30, 7,  24, 12, 29, 29, -9,  -5, 22, 12, 32, -28, 17, 10, 32, 0, -62];
const shock = [43, -17, -29,  -9, 17, -19, 32, 0,  28, 7, 41, 22, -35,  -20, 11, -34, -3, -178, 12, 17, 31, 9, -29];
const slip = [36, -41, -37,  -1, 20, -12, 25, 6,  25, -7, 46, -6, -65,  -21, -2, -38, -15, -140, 19, 5, 35, -8, -65];
const reel = [38, -25, -22,  14, 6, 35, 8, -44,  1, 15, -15, 26, 7,  -19, 13, -38, 8, -177, 15, -14, 17, -34, -18];
const seat = [15, -29, -8,  10, -9, 30, 1, -45,  31, -4, 51, 3, -66,  -10, 18, -19, 33, 49, 21, 5, 38, 12, -54];
const sit = [15, -9, -2,  9, -13, 27, 3, -23,  29, -2, 49, 4, -64,  -13, 19, -19, 33, 47, 20, 11, 32, 26, -41];
const toss = [42, -72, -57,  4, -18, 18, -33, -106,  30, -3, 49, 3, -61,  -21, 0, -34, -15, -134, 13, -17, 25, -33, -33];
const slam = [15, -103, -83,  -3, -23, 5, -43, -138,  30, -12, 40, -30, -107,  -17, 13, -37, 11, 159, 18, -14, 32, -27, -39];
const supine = [16, -101, -88,  7, -11, 28, 4, -39,  29, 1, 50, 3, -67,  -22, 8, -41, 4, 161, 21, -4, 40, -1, -80];
const dazed = [17, -59, -23,  8, -11, 26, 4, -37,  27, 1, 48, 3, -64,  -10, 17, -18, 26, 45, 17, -9, 33, -21, -19];
const stumble = [40, 29, 3,  -13, 17, -29, 27, 12,  26, 11, 36, 28, -4,  20, 12, 39, 7, -64, 20, -4, 38, -16, -76];
const recoil = [36, -21, -25, -15, 15, -24, 23, 4,  26, 4, 39, 20, -27, -18, 4, -31, -13, -179, 21, 4, 37, -7, -55];

const rebound = [26, 88, 63, -27,-6,-42,-21,99, -10,6,-32,2,81, 19,11,41,11,-75, 20,-5,39,-13,-117];
const up = [18, 67,-9, -26,3,-46,3,96, -9,6,-31,4,77, -5,15,13,26,-6, 14,14,28,27,-27];

// The hands converge beyond the missing receiver and fold back to an empty chest.
const spread = [37, 49, 18, -19, 14, -38, 7, 52, 21, 4, 33, 25, -9, 13, 18, 36, 21, -66, 18, -8, 35, -21, -126];
const clutch = [35, 71, 37, -25, 3, -43, -10, 72, -7, 16, -30, 18, 57, 21, 8, 31, -10, -154, 22, -8, 31, 11, -29];
const empty = [26, 84, 59, -26, -7, -45, -18, 87, -11, 10, -33, 9, 82, 17, 14, 7, -4, -197, 18, -7, 5, 7, 41];

type Track = [frame: number, pose: number[]][];
const tracks: Record<Reaction, Track> = {
  // Rock off the shoulder in one direction and land on the back. No spin or rebound.
  shoulder: [[0, grab], [3, shock], [6, slip], [11, supine], [24, supine], [30, dazed], [35, seat], [40, ready]],
  // The grip slips to the knees, then the elbows give way under his weight.
  collapse: [[0, reach], [5, kneel], [10, prop], [15, flat], [24, flat], [30, prop], [35, kneel2], [40, ready]],
  airWrap: [[0, ready], [4, grab], [9, spread], [13, clutch], [17, empty], [21, splat], [24, flat], [29, up], [34, kneel2], [40, ready]],
  skid: [[0, grab], [5, reach], [12, skid], [17, kneel], [21, skid], [29, kneel2], [40, ready]],
  knee: [[0, grab], [6, stumble], [12, reach], [16, kneel], [25, kneel2], [34, grab], [40, ready]],
  dive: [[0, grab], [4, reach], [10, dive], [14, dive], [18, splat], [21, rebound], [25, flat], [30, prop], [35, kneel], [40, ready]],
  sprawl: [[0, grab], [6, stumble], [10, skid], [14, splat], [17, flat], [23, prop], [27, flat], [33, prop], [36, kneel2], [40, ready]],
  boot: [[0, grab], [4, reach], [8, dive], [12, splat], [15, rebound], [18, flat], [22, up], [24, up], [26, flat], [30, prop], [35, kneel], [40, ready]],
  stagger: [[0, grab], [4, hit], [9, shock], [13, slip], [18, reel], [23, slip], [30, shock], [40, ready]],
  sit: [[0, grab], [4, hit], [9, shock], [15, slip], [19, seat], [25, sit], [29, seat], [34, sit], [40, ready]],
  toss: [[0, grab], [4, hit], [7, shock], [11, slip], [15, toss], [19, slam], [24, supine], [28, dazed], [34, sit], [40, ready]],
  bounce: [[0, grab], [3, hit], [7, shock], [11, toss], [15, slam], [19, dazed], [22, supine], [26, dazed], [31, seat], [36, sit], [40, ready]],
  glass: [[0, grab], [5, stumble], [28, stumble], [40, ready]],
  crater: [[0, grab], [4, hit], [7, recoil], [25, recoil], [31, seat], [35, sit], [40, ready]],
};

function joints({ frame, reaction, fend }: MissFrame) {
  const keys = tracks[reaction];
  // The signature effect can belong to either move. Freeze the correct contact.
  const at = (p: number[]) => {
    if (reaction === 'glass' && fend && p === stumble) return shock;
    if (reaction === 'crater' && !fend && (p === hit || p === recoil)) return reach;
    return p;
  };
  const i = keys.findIndex(([t], j) => j > 0 && frame <= t);
  const [a, from] = keys[i - 1]!, [b, to] = keys[i]!;
  const target = at(to);
  return at(from).map((v, j) => {
    const delta = target[j] - v;
    // The last value of each limb is its angle. Take the shorter arc across ±180°.
    const travel = j >= 3 && (j - 3) % 5 === 4 ? (delta + 540) % 360 - 180 : delta;
    return v + travel * (frame - a) / (b - a);
  });
}

export function launchHeight(m: MissFrame) {
  const t = m.frame;
  if (m.reaction === 'toss' || m.reaction === 'bounce') {
    const end = m.reaction === 'toss' ? 19 : 15;
    const u = (t - 4) / (end - 4);
    return Math.round(Math.max(0, u * (1 - u)) * 49);
  }
  if (m.reaction === 'airWrap') {
    const u = (t - 5) / 16;
    return Math.round(Math.max(0, u * (1 - u)) * 32);
  }
  if (m.reaction === 'dive' || m.reaction === 'boot') {
    const u = (t - 4) / (m.reaction === 'boot' ? 8 : 14);
    return Math.round(Math.max(0, u * (1 - u)) * 22);
  }
  return 0;
}

/** Re-centre the rig so a horizontal reach still fits the existing drawing window. */
export function missedPose(m: MissFrame) {
  const [height, tilt, headAngle, ...j] = joints(m);
  const shift = Math.round(-Math.sin(tilt * Math.PI / 180) * (tilt < 0 ? 6 : 12));
  // Leave room below the shoulders for a sideways head. Restore this offset
  // when placing the finished player on the wider effects canvas.
  const horizontal = Math.max(0, Math.min(1, (Math.abs(tilt) - 30) / 30));
  const inset = m.reaction === 'crater' ? 0 : Math.round(Math.min(17, 50 - height) * horizontal);
  const hip: P = [88 + shift * 2, 148 - height - 2 * inset];
  const neck = turn(hip, tilt)(0, -38);
  const face = turn(neck, headAngle)(5, -22);
  const leg = (i: number) => ({
    hip: sum(hip, i ? 8 : -8, 0), knee: sum(hip, j[i], j[i+1]),
    ankle: sum(hip, j[i+2], j[i+3]), angle: j[i+4],
    sockOnly: (m.highlight && m.reaction === 'shoulder' && m.frame >= 5 && m.frame < 34)
      || !i && m.reaction === 'boot' && m.frame >= 9 && m.frame < 35,
  });
  function arm(i: number) {
    const side = 1 - 2 * Math.max(0, Math.min(1, (tilt - 45) / 26));
    const shoulder = turn(neck, tilt)((i === 10 ? -17 : 17) * side, 10 - 13 * Math.max(0, Math.min(1, (tilt - 52) / 23)));
    return { shoulder, elbow: sum(shoulder, j[i], j[i+1]), wrist: sum(shoulder, j[i+2], j[i+3]) };
  }
  const pose: CarryPose = {
    hip, neck, face, centre: hip, tilt, headAngle, near: leg(0), far: leg(5),
    carry: arm(10), free: arm(15), nearHand: 'palm', farHand: 'palm',
    nearAngle: j[14], freeAngle: j[19], mouth: 'parted',
  };
  return { pose, inset, origin: 44 + shift };
}

export function missedPlayer(person: Uniform, m: MissFrame) {
  const { pose, origin, inset } = missedPose(m);
  const blink = m.frame >= 15 && m.frame <= 21 || m.reaction === 'boot' && m.frame >= 24 && m.frame <= 28;
  const { pixels } = drawCarry(person.look, {
    pose, kit: person.kit, resolution: 88, blink, possession: false, facing: m.back ? 'back' : 'front',
    left: m.back && m.left,
  });
  return { pixels: m.back && m.left ? reflected(pixels) : pixels, origin, inset };
}
