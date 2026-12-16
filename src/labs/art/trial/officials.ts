import { SIX_AGAIN_ARMS } from '../../../art/match/bench';
import type { OfficialFrame } from '../../../scenes/matchOfficials';
import { drawCarry, type CarryPose } from '../chibi/carry';
import { ink, sum, tools, type P, type PixelBuffer } from '../chibi/ink';
import type { Size } from './frame';
import { matchPose } from './pose';

type Judge = Extract<OfficialFrame, { role: 'judge' }>;
type Referee = Extract<OfficialFrame, { role: 'referee' }>;

// Keep the signalling hand in front of the shirt through a wave across goal.
function signalArm(q: CarryPose, elbow: P, wrist: P) {
  const shoulder = q.free.shoulder;
  q.free = q.carry;
  q.freeAngle = q.nearAngle ?? 180;
  q.farHand = 'fist';
  q.carry = { shoulder, elbow: sum(shoulder, ...elbow), wrist: sum(shoulder, ...wrist) };
  q.nearAngle = 90 + Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]) * 180 / Math.PI;
}

function referee(q: CarryPose, frame: Referee) {
  const circle = frame.arm === undefined ? undefined : SIX_AGAIN_ARMS[frame.arm];
  if (circle) {
    // Follow the recorded seven beats around a high elbow, clear of the larger head.
    const { elbow, hand } = circle;
    signalArm(q, [elbow[0] * 2.5, elbow[1] * 2], [11 + hand[0] * 2.1, hand[1] * 2.2]);
  } else if (frame.signal === 'try') {
    signalArm(q, [18, -10], [20, -34]);
  } else if (frame.signal === 'advantage' || frame.signal === 'penalty') {
    const high = frame.signal === 'advantage';
    q.free.elbow = sum(q.free.shoulder, 21, high ? -8 : 2);
    q.free.wrist = sum(q.free.shoulder, 41, high ? -19 : 1);
    q.farHand = high ? 'palm' : 'point';
    q.freeAngle = high ? -25 : 90;
  }
}

// Offsets in the 4× master. The last point is the tip of the staff relative
// to the fist. Holding it low, lifting it and sweeping it use one attachment.
type Carry = [elbow: P, wrist: P, staff: P];
const jogs: Carry[] = [
  [[-6, 17], [3, 31], [23, 10]], [[-4, 17], [6, 30], [25, 8]],
  [[1, 18], [13, 25], [27, 5]], [[8, 17], [22, 20], [29, 2]],
  [[6, 18], [19, 23], [28, 5]], [[0, 18], [10, 28], [26, 7]],
];

// Bend the opposite elbow through the six flag beats. Keep the fist outside
// the hip on the backswing and let it travel across the chest on the return.
const swing: [elbow: P, wrist: P][] = [
  [[-4, 18], [12, 13]], [[-8, 17], [8, 18]], [[-15, 13], [-2, 24]],
  [[-19, 7], [-13, 23]], [[-16, 12], [-5, 24]], [[-9, 16], [7, 18]],
];

function runningArm(q: CarryPose, step: number, back: boolean) {
  const [elbow, wrist] = swing[step]!;
  const arm = q.free;
  // In the rear view the forward swing is foreshortened alongside the ribs.
  arm.elbow = sum(arm.shoulder, back ? elbow[0] * .6 - 10 : elbow[0], elbow[1]);
  arm.wrist = sum(arm.shoulder, back ? wrist[0] * .5 - 10 : wrist[0], wrist[1]);
  q.freeAngle = 90 + Math.atan2(arm.wrist[1] - arm.elbow[1], arm.wrist[0] - arm.elbow[0]) * 180 / Math.PI;
  q.freeArmOverShirt = true;
}

const low: Carry = [[4, 17], [8, 31], [19, 13]];
const poses: Record<Judge['pose'], Carry> = {
  ready: low, watch: low, sideline: [[6, 17], [16, 26], [29, 3]],
  raise: [[16, 6], [28, -9], [13, -29]],
  up: [[18, -11], [21, -30], [0, -26]],
  waveOut: [[16, 13], [28, 18], [33, -4]],
  waveMidOut: [[14, 17], [19, 21], [22, -7]],
  waveAcross: [[9, 18], [-5, 23], [-15, -7]],
  waveMidIn: [[2, 19], [-16, 20], [-35, -6]],
  waveIn: [[-11, 17], [-31, 19], [-42, -4]],
};

function flag(b: PixelBuffer, at: P, staff: P) {
  const [dx, dy] = staff;
  const length = Math.hypot(dx, dy);
  const u = dx / length, v = dy / length;
  const side = dx < 0 ? -1 : 1;
  const { f, g, l } = tools(b, ...at, (x, y) => [u * x - v * y * side, v * x + u * y * side]);
  const a = length - 23, z = length;
  // Two panels, a folded fly edge and a narrow highlight along the pole.
  g(0xdd3c31, ink, a, 0, z, 0, z - 2, 12, z + 1, 26, a + 3, 24, a, 11);
  f(0xffca39, a + 1, 2, z - 1, 2, z - 2, 9, a + 3, 23);
  l(0xfff382, a + 2, 4, z - 3, 4);
  l(0xff7751, a + 6, 22, z - 4, 13, z - 3, 23);
  g(0xffecb0, ink, -9, -2, z + 2, -2, z + 2, 2, -9, 2);
  l(0xfff8df, -6, -1, z, -1);
}

/** Use the player's head, kit shading and stride, with no shirt number or ball. */
export function drawOfficial(frame: OfficialFrame, size: Size) {
  const { facing, look, kit } = frame;
  const stride = frame.role === 'referee' ? frame.stride : frame.jog === undefined ? undefined : frame.jog + 6;
  const q = matchPose(look, { who: frame.role, facing, left: false, possession: false,
    action: stride === undefined ? 'idle' : 'run', frame: frame.role === 'referee' ? frame.frame : frame.jog ?? 0,
    ...(stride !== undefined && { strideFrame: stride }) }, 0);
  let staff: P | undefined;
  if (frame.role === 'referee') referee(q, frame);
  else {
    const [elbow, wrist, pole] = frame.jog === undefined ? poses[frame.pose] : jogs[frame.jog]!;
    signalArm(q, elbow, wrist);
    if (frame.jog !== undefined) runningArm(q, frame.jog, facing === 'back');
    staff = pole;
    if (frame.pose === 'watch') {
      q.face = [q.neck[0] + (facing === 'front' ? 6 : 3), Math.max(42, q.neck[1] - 21)];
      q.headAngle = -14;
    }
  }
  q.equipment = b => {
    // A dark whistle cord and silver clip distinguish the referee from a spare runner.
    if (facing === 'front' && frame.role === 'referee') {
      const { g, l } = tools(b, ...q.neck);
      l(ink, -8, 6, 1, 24, 11, 6);
      l(ink, -7, 6, 2, 24, 12, 6);
      g(0xc0cdd7, ink, 0, 22, 7, 23, 7, 26, 4, 26, 3, 29, -2, 28, -2, 24);
    }
    if (staff) flag(b, q.carry.wrist, staff);
  };
  return drawCarry(look, { resolution: size, pose: q, facing, kit, possession: false }).pixels;
}
