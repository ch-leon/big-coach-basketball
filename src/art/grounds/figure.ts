// Shared body rig for the 16×32 grounds sprites. All poses keep a planted shoe
// on the same contact row. Only the upper body rises during a passing step.
import { PixelBuffer, mix, shade, type Palette } from '../pixel';
import type { Kit } from '../match/kit';
import { OUTLINE } from './palette';

export const CHAR_DIRS = ['n', 'e', 's', 'w'] as const;
export type CharDir = (typeof CHAR_DIRS)[number];
export const CHAR_WALK_FRAMES = 4;
export const CHAR_W = 16;
export const CHAR_H = 32;
/** Outline row under the planted shoes. */
export const CHAR_FOOT_Y = 28;
/** The collar: every head's last row sits here on a standing figure. */
const CHIN_Y = 17;

export type FigureFrame = number | null | 'blink' | 'work';

export interface FigureLook {
  role: 'manager' | 'player' | 'coach' | 'physio' | 'groundskeeper' | 'fan';
  skin: number;
  shirt: number;
  shirtShade: number;
  trim: number;
  legs: number;
  legsShade: number;
  supporter?: 'cap' | 'scarf';
  player?: Pick<Kit, 'pattern' | 'sock' | 'sockHoop'> & { boots: number };
}

export const facesCamera = (dir: CharDir): boolean => dir === 'e' || dir === 's';

/** Brief blinks and hand gestures, separated by longer holds. The phase is in ms. */
export function idleFigureFrame(clock: number, work: boolean, reduced: boolean): null | 'blink' | 'work' {
  if (reduced) return null;
  if (work && clock % 1600 >= 1180) return 'work';
  return clock % 3200 >= 3070 ? 'blink' : null;
}

const POLO_FRONT = ['.HLnnH..', 'HccccHHd', 'HHHHHHdd', 'HbhHHHdd', 'HHHHHHd.', '.ddddd..'];
const POLO_BACK = ['.Hnnnn..', 'HccccHHd', 'HHHHHHdd', 'HHHHHHdd', 'hHHHHHd.', '.ddddd..'];
const JERSEY = ['.HLnnH..', 'HLLLLHHd', 'HHHHHHdd', 'HhHHHHdd', 'HHHHHHd.', '.ddddd..'];
const TUNIC = ['.HcncH..', 'HHHHHHHd', 'HHcHHHdd', 'HcbcHHdd', 'HHcHHHd.', '.ddddd..'];
const VEST = ['.cHnnc..', 'HcHHHcHd', 'HcHHHcdd', 'Hccccccd', 'HhHHHhd.', '.ddddd..'];
const SCARF_FRONT = ['.ccncc..', 'HbcbbHHd', 'HHHccHdd', 'HHHbcHdd', 'HHHccHd.', '.ddddd..'];
const SCARF_BACK = ['.ccccH..', 'HbbccHHd', 'HHHHHHdd', 'HHHHHHdd', 'HHHHHHd.', '.ddddd..'];

function torsoGrid(look: FigureLook, front: boolean): readonly string[] {
  if (look.role === 'groundskeeper') return VEST;
  if (look.role === 'physio') return front ? TUNIC : POLO_BACK;
  if (look.supporter === 'scarf') return front ? SCARF_FRONT : SCARF_BACK;
  if (look.role === 'player' || look.role === 'fan') return JERSEY;
  return front ? POLO_FRONT : POLO_BACK;
}

function jerseyTrim(pattern: Kit['pattern'], x: number, y: number, front: boolean): boolean {
  switch (pattern) {
    case 'v': return front && ((y === 2 && (x === 1 || x === 6)) || (y === 3 && (x === 2 || x === 5)) || (y === 4 && (x === 3 || x === 4)));
    case 'hoops': return y === 2 || y === 4;
    case 'stripes': return y > 1 && (x === 1 || x === 4);
    case 'sleeves':
    case 'plain': return false;
  }
}

function torso(buf: PixelBuffer, look: FigureLook, y: number, front: boolean): void {
  const colors: Palette = {
    H: look.shirt,
    h: mix(look.shirt, 0xffedcd, 0.23),
    L: mix(look.shirt, 0xfff3dd, 0.14),
    d: look.shirtShade,
    n: shade(look.skin, 0.76),
    c: look.trim,
    b: look.role === 'physio' ? look.trim : mix(look.trim, 0xffeaa7, 0.37),
  };
  const grid = torsoGrid(look, front);
  buf.sprite(grid, colors, 4, y);
  if (!look.player) return;
  for (let row = 2; row <= 4; row++) {
    for (let x = 0; x < grid[row]!.length; x++) {
      if (grid[row]![x] !== '.' && jerseyTrim(look.player.pattern, x, row, front)) {
        buf.set(4 + x, y + row, x > 5 ? shade(look.trim, 0.76) : look.trim);
      }
    }
  }
}

function leg(buf: PixelBuffer, look: FigureLook, hipX: number, hipY: number, x: number, foot: number, far: boolean): void {
  const pants = far ? look.legsShade : look.legs;
  const boots = look.player?.boots ?? 0x494055;
  const shoe = far ? shade(boots, 0.76) : boots;
  // A slightly bent knee connects each hip to the stepping shoe.
  buf.fillRect(hipX, hipY, 3, 2, pants);
  buf.fillRect(x, hipY + 1, 3, foot - hipY - 2, pants);
  if (look.player) {
    buf.fillRect(x, hipY + 2, 3, 1, far ? shade(look.skin, 0.76) : look.skin);
    buf.fillRect(x, hipY + 3, 3, 1, far ? shade(look.player.sockHoop, 0.75) : look.player.sockHoop);
    buf.fillRect(x, hipY + 4, 3, foot - hipY - 5, far ? shade(look.player.sock, 0.72) : look.player.sock);
  } else {
    buf.set(x, foot - 2, mix(pants, 0xf3ddcf, 0.2));
  }
  buf.fillRect(x, foot - 1, 3, 2, shoe);
  buf.set(x + 3, foot, shoe);
  buf.set(x + 1, foot - 1, mix(shoe, 0xf7ead9, 0.35));
  buf.set(x + 2, foot, shade(shoe, 0.72));
}

function arm(buf: PixelBuffer, look: FigureLook, x: number, y: number, swing: number, far: boolean): void {
  const sleeve = look.player?.pattern === 'sleeves' ? look.trim : look.shirt;
  const side = far ? shade(sleeve, 0.78) : sleeve;
  const skin = far ? shade(look.skin, 0.8) : look.skin;
  const handX = x + swing;
  buf.fillRect(x, y, 2, 3, side);
  buf.set(x, y + 2, look.trim);
  buf.fillRect(handX, y + 3, 2, 2, skin);
  buf.set(handX + 1, y + 5, shade(skin, 0.86));
}

function staffProp(buf: PixelBuffer, role: FigureLook['role'], y: number, work: boolean): void {
  switch (role) {
    case 'coach':
      // Brown clipboard with an ivory sheet and a steel clip.
      buf.sprite(['.kb.', 'bwwb', 'bwmb', 'bwwb', '.bb.'],
        { b: 0x936142, w: 0xe1d2ac, m: 0xa5987c, k: 0x727987 }, work ? 9 : 10, y + (work ? 0 : 3));
      break;
    case 'physio':
      // Dark teal first-aid satchel, carried high while checking supplies.
      buf.sprite(['.hhh.', 'bmmmb', 'bmxmb', 'bxxxb', 'bmxmb', '.bbb.'],
        { b: 0x286966, m: 0x438681, x: 0xe8ded0, h: 0x27464b }, 10, y + (work ? 2 : 4));
      break;
    case 'groundskeeper': {
      const brushX = work ? 10 : 12;
      buf.line(14, y - 1, brushX + 1, y + 8, 0x745232);
      buf.line(14, y, brushX + 1, y + 6, 0xb98d52);
      buf.sprite(['.dd.', 'dttd', '.lb.'],
        { d: 0x69462e, t: 0xd2ab61, l: 0x907047, b: 0xbd9c5d }, brushX - 1, y + 7);
      break;
    }
    default:
      break;
  }
}

/** Copy a head's pixels whole: they are all opaque, and every walk frame takes one. */
function drawHead(buf: PixelBuffer, head: PixelBuffer, top: number): void {
  const from = new Uint32Array(head.data.buffer);
  const to = new Uint32Array(buf.data.buffer);
  const start = top * CHAR_W;
  for (let i = 0; i < from.length; i++) if (from[i]) to[start + i] = from[i]!;
}

export function figureFrame(look: FigureLook, dir: CharDir, frame: FigureFrame, head: PixelBuffer): PixelBuffer {
  const buf = new PixelBuffer(CHAR_W, CHAR_H);
  const pose = typeof frame === 'number' ? ((frame % CHAR_WALK_FRAMES) + CHAR_WALK_FRAMES) % CHAR_WALK_FRAMES : -1;
  const passing = pose === 1 || pose === 3;
  const work = frame === 'work';
  const bob = passing ? -1 : 0;
  const swing = pose === 0 || pose === 3 ? 1 : pose === 1 || pose === 2 ? -1 : 0;
  const hipY = 21 + bob;
  const foot = CHAR_FOOT_Y - 1;

  // Far foot plants on the first contact. Near foot plants on the opposite
  // contact, with a bent knee on each passing frame.
  const farX = pose === 0 ? 3 : pose === 1 ? 6 : 5;
  const nearX = pose === 2 ? 10 : pose === 3 ? 7 : 8;
  leg(buf, look, 5, hipY, farX, foot - (pose === 2 ? 2 : pose === 3 ? 1 : 0), true);
  leg(buf, look, 8, hipY, nearX, foot - (pose === 0 ? 2 : pose === 1 ? 1 : 0), false);

  const activeHands = work && (look.role === 'fan' || look.role === 'player');
  if (activeHands) {
    const armShade = shade(look.skin, 0.82);
    buf.sprite(['s..........s', 'ss........ss', '.ss......ss.', '..hh....hh..', '...hh..hh...'],
      { s: armShade, h: look.shirt }, 2, 13);
  } else {
    arm(buf, look, 2, 17 + bob - swing, -1, true);
  }
  torso(buf, look, 16 + bob, facesCamera(dir));
  if (!activeHands) arm(buf, look, 11, 17 + bob + swing, 1, false);
  staffProp(buf, look.role, 16 + bob, work);
  buf.outline(OUTLINE);
  // The head art carries its own outline, as it does in a match.
  drawHead(buf, head, CHIN_Y - head.h + bob);

  // Ground shadow uses the same anchor in every direction and pose.
  buf.fillRect(4, CHAR_FOOT_Y + 1, 8, 1, 0x162621, 0.27);
  for (const x of [3, 12]) if (!buf.get(x, CHAR_FOOT_Y).alpha) buf.set(x, CHAR_FOOT_Y, 0x162621, 0.18);

  if (dir !== 's' && dir !== 'w') return buf;
  const mirror = new PixelBuffer(CHAR_W, CHAR_H);
  for (let y = 0; y < CHAR_H; y++) {
    for (let x = 0; x < CHAR_W; x++) {
      const i = (y * CHAR_W + x) * 4;
      const j = (y * CHAR_W + CHAR_W - 1 - x) * 4;
      for (let channel = 0; channel < 4; channel++) mirror.data[j + channel] = buf.data[i + channel]!;
    }
  }
  return mirror;
}
