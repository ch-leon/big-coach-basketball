import type { SceneActor } from './drillActor';
import { clamp, dust, lerp, smooth } from './drillBeats';
import { road } from './drillCourts';
import { rect, shadow } from './drillSet';

const UTE_GROUND = 93;
const STOP = 2190;

type Brush = (color: string, x: number, y: number, width: number, height: number) => void;

const ink = '#302e2a';
const gold = '#d49354';
const darkGold = '#a75b3c';
const paleGold = '#fac686';

function trayLoad(r: Brush, hop: number): void {
  // Cooler, ball and a slumped kit bag against the headboard.
  r(ink, 12, -37, 17, 14);
  r('#ba5541', 13, -34, 15, 10);
  r('#e17e61', 14, -33, 11, 8);
  r('#f3dfa9', 11, -37, 19, 3);
  r('#fff0ca', 12, -38, 16, 1);
  r('#ffd89a', 20, -33, 3, 2);
  // The loose club ball hops over the tray rim.
  const y = -39 - hop;
  r(ink, 33, y, 7, 9);
  r(ink, 32, y + 1, 9, 7);
  r('#e2761f', 33, y + 1, 7, 7);
  r('#f79a4b', 34, y + 1, 3, 2);
  r(ink, 36, y + 1, 1, 7);
  r(ink, 33, y + 4, 7, 1);
  r('#6a4034', 13, -33, 2, 5);
  r('#fff0ca', 20, -33, 3, 3);
  r(ink, 42, -35, 11, 12);
  r('#364b4a', 40, -32, 13, 9);
  r('#657c72', 41, -32, 9, 2);
  r('#9aaa87', 43, -34, 2, 8);
  r('#9aaa87', 48, -34, 2, 8);
}

function cab(r: Brush): void {
  // One door and a stepped windscreen above a long, low bonnet.
  r(ink, 54, -50, 26, 22);
  r(ink, 57, -53, 19, 4);
  r(ink, 80, -47, 4, 19);
  r(ink, 84, -43, 3, 15);
  r(ink, 87, -39, 3, 11);
  r(ink, 90, -35, 4, 7);
  r('#f5d49c', 57, -51, 21, 3);
  r(paleGold, 55, -48, 26, 3);
  r(gold, 55, -45, 27, 16);
  r(gold, 81, -43, 4, 14);
  r(gold, 85, -39, 3, 10);
  r(gold, 88, -35, 3, 6);
  r('#3a5458', 59, -45, 21, 15);
  r('#3a5458', 80, -42, 3, 12);
  r('#3a5458', 83, -38, 3, 8);
  r('#3a5458', 86, -34, 3, 4);
  r('#7a9b9a', 60, -45, 19, 2);
  r('#648b8c', 60, -43, 6, 10);
  r('#96afaa', 61, -42, 2, 7);
  r('#97b5ae', 80, -42, 1, 4);
  r('#97b5ae', 83, -38, 1, 4);
  // Driver profile, hand and steering wheel inside the window.
  r('#253d42', 66, -35, 13, 5);
  r('#aa6a55', 69, -37, 8, 6);
  r('#e6a977', 71, -42, 6, 7);
  r('#ecbb85', 76, -39, 2, 2);
  r('#54413a', 70, -43, 7, 2);
  r('#54413a', 69, -41, 3, 4);
  r('#143345', 69, -44, 8, 3);
  r('#236078', 70, -44, 6, 1);
  r('#e4c457', 74, -42, 6, 1);
  r('#352835', 74, -40, 3, 2);
  r('#ffc891', 77, -38, 2, 1);
  r('#684133', 75, -36, 2, 1);
  r('#144658', 66, -34, 8, 4);
  r('#d7be67', 67, -34, 6, 1);
  r('#ce875c', 76, -34, 6, 2);
  r('#233637', 82, -36, 2, 6);
  r('#719496', 87, -34, 3, 2);
  // Mirror stands proud of the glass.
  r(ink, 86, -34, 7, 3);
  r('#a0a69b', 90, -35, 4, 2);
}

function body(r: Brush, hop: number): void {
  // Tray rails are broken by uprights and leave the load visible above the side.
  r(ink, 6, -36, 3, 19);
  r(ink, 51, -41, 3, 23);
  r('#b09d77', 52, -40, 1, 9);
  trayLoad(r, hop);
  cab(r);
  r(ink, 5, -29, 105, 17);
  r(ink, 50, -19, 32, 8);
  r(ink, 107, -26, 7, 14);
  r(paleGold, 7, -28, 45, 2);
  r('#51483a', 9, -26, 43, 2);
  r('#ebac65', 7, -24, 45, 3);
  r(gold, 7, -21, 45, 7);
  r(darkGold, 7, -15, 45, 3);
  r('#725440', 12, -22, 1, 6);
  r('#725440', 47, -22, 1, 6);
  r(gold, 54, -28, 54, 13);
  r(paleGold, 54, -29, 33, 2);
  r(paleGold, 89, -29, 19, 2);
  r('#e8a76a', 56, -27, 50, 4);
  r(darkGold, 54, -18, 56, 4);
  r(darkGold, 57, -14, 24, 2);
  r('#8e5139', 55, -26, 1, 12);
  r('#8e5139', 84, -27, 1, 13);
  r('#75513c', 60, -24, 7, 2);
  r('#f3cd9a', 61, -24, 5, 1);
  r('#b7744c', 64, -16, 8, 1);
  r('#b7744c', 103, -18, 5, 1);
  // Wheel arches, the steel bumpers and the horizontal grille.
  for (const axle of [25, 94]) {
    r('#704939', axle - 9, -21, 18, 5);
    r('#4f3c32', axle - 12, -18, 24, 6);
    r(ink, axle - 8, -20, 16, 8);
    r(ink, axle - 10, -17, 20, 5);
  }
  r('#5b3d36', 5, -23, 5, 8);
  r('#dc6c57', 5, -22, 4, 4);
  r('#f0a17b', 5, -22, 3, 1);
  r('#efbf79', 5, -18, 3, 1);
  r('#6e756e', 3, -15, 11, 4);
  r('#b5b6a3', 3, -15, 10, 1);
  r(ink, 1, -12, 8, 2);
  r('#959b90', 0, -13, 3, 2);
  r('#594b38', 106, -26, 8, 8);
  r('#fff0b6', 107, -25, 6, 4);
  r('#d6ac69', 108, -21, 4, 2);
  r('#969d93', 108, -18, 6, 1);
  r('#68736d', 105, -15, 11, 4);
  r('#d3ceae', 105, -15, 10, 1);
  r('#ece1ad', 112, -12, 3, 2);
  // Two-tone door stripe, scuffed side step, steel bull bar and sun visor.
  r('#593831', 57, -20, 26, 3);
  r('#fff0b0', 57, -21, 26, 2);
  for (const x of [58, 62, 66]) {
    r(darkGold, x, -21, 2, 1);
    r(darkGold, x + 1, -20, 2, 1);
  }
  r(ink, 49, -12, 31, 4);
  r('#c2c1a6', 50, -11, 29, 1);
  r('#737b76', 54, -10, 25, 1);
  r(ink, 110, -29, 6, 3);
  r(ink, 114, -29, 3, 17);
  r('#b2bdb0', 111, -28, 5, 1);
  r('#858578', 115, -27, 1, 13);
  r(ink, 72, -49, 13, 2);
  r(paleGold, 72, -50, 12, 1);
  // The driver's elbow rests on the open window.
  r('#653f37', 66, -32, 12, 4);
  r('#f5af76', 67, -32, 10, 2);
  r('#d98a54', 67, -30, 5, 1);
}

function wheel(r: Brush, axle: number, spin: number): void {
  r('#282e2c', axle - 6, -18, 12, 18);
  r('#282e2c', axle - 10, -14, 20, 10);
  r('#282e2c', axle - 8, -16, 16, 14);
  r('#3f4946', axle - 7, -15, 14, 11);
  r('#46514d', axle - 5, -16, 10, 3);
  r('#1d2728', axle - 6, -5, 12, 4);
  r('#526061', axle - 5, -13, 10, 9);
  r('#a6ab9a', axle - 4, -12, 8, 7);
  r('#758478', axle - 4, -6, 8, 2);
  for (const angle of [spin, spin + Math.PI * 2 / 3, spin + Math.PI * 4 / 3]) {
    r('#d9ceac', axle - 1 + Math.cos(angle) * 3, -9 + Math.sin(angle) * 3, 2, 2);
  }
  r('#3e4d4a', axle - 1, -9, 2, 2);
}

function uteX(time: number): number {
  return 183 + 38 * smooth((time - 85) / 850) + 9 * clamp(time / 2800) + 33 * smooth((time - 1370) / 1280);
}

function scrollAt(time: number): number {
  return 72 * smooth((time - 90) / 960) + 55 * smooth((time - 680) / 990) + 71 * smooth((time - 1390) / 1250);
}

function tyreDust(ctx: CanvasRenderingContext2D, elapsed: number, scroll: number): void {
  for (let fired = 160; fired < 2580; fired += 115) {
    const life = (elapsed - fired) / 420;
    if (life < 0 || life >= 1) continue;
    const kick = fired < 680 || (fired > 1390 && fired < 2010) ? 1 : 0;
    const x = uteX(fired) + 15 - (scroll - scrollAt(fired)) - life * 16;
    const y = UTE_GROUND - life * (8 + 5 * kick);
    const spread = Math.floor(life * 5);
    const glow = life < .6 ? '#e6cf9cbd' : '#dfc28764';
    rect(ctx, '#b6a06978', x - spread, y - 1, 9 + spread + 2 * kick, 3);
    rect(ctx, glow, x - spread + 1, y - 3 - kick, 7 + spread, 3);
    rect(ctx, glow, x - spread + 4, y - 4 - 2 * kick, 4 + spread, 2);
    rect(ctx, '#d9ba7c83', x - spread - 3, y - 1 + life * 5, 3, 1);
  }
}

function driveUte(ctx: CanvasRenderingContext2D, elapsed: number, scroll: number): void {
  const x = uteX(elapsed);
  const travel = x + scroll;
  const bounce = Math.round(Math.sin(travel / 4.8) * 1.15 * smooth((elapsed - 85) / 220) * (1 - smooth((elapsed - 2240) / 550)));
  tyreDust(ctx, elapsed, scroll);
  shadow(ctx, x + 58, UTE_GROUND + 1, 53);
  const r: Brush = (color, left, top, width, height) => rect(ctx, color, x + left, UTE_GROUND + top, width, height);
  r('#3b3d33', 17, -10, 84, 4);
  r('#72624b', 52, -11, 24, 2);
  const hop = Math.round(3 * Math.abs(Math.sin(travel / 13)) * (1 - smooth((elapsed - 2160) / 500)));
  body((color, left, top, width, height) => r(color, left, top + bounce, width, height), hop);
  wheel(r, 25, travel / 9);
  wheel(r, 94, travel / 9 + 1);
}

export function chaseTheUte(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  const scroll = scrollAt(elapsed);
  road(ctx, scroll);
  driveUte(ctx, elapsed, scroll);
  actors.forEach((paint, index) => {
    const trail = actors.length - 1 - index;
    const t = Math.max(0, elapsed - trail * 75);
    // Four or five run closer together, so the last man is still in the picture.
    const crowd = actors.length > 3;
    const y = 122 - trail * (crowd ? 8 : 10);
    const x = 130 - trail * (crowd ? 29 : 46) - 4 * smooth(t / 130)
      + 40 * smooth((t - 100) / 910) + 49 * smooth((t - 730) / 1160)
      + lerp(9, 0, clamp(trail / 2)) * smooth((t - 1730) / 460);
    const stride = Math.floor(t / 75 - 3 * clamp((t - 1630) / 560) ** 2) % 6;
    if (t >= STOP) {
      paint({ x, y }, 1, 'winded', Math.floor((t - STOP) / 150) % 2);
      return;
    }
    if (t > 220 && (stride === 1 || stride === 4 || t > 1860)) dust(ctx, x - 9, y, t, 2);
    if (t < 245) paint({ x, y }, 1, 'launch', stride);
    else paint({ x, y }, 1, 'run', stride, stride === 2 || stride === 5 ? -2 : 0);
  });
}
