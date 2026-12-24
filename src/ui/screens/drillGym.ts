import type { Mark, SceneActor } from './drillActor';
import { clamp, frame, smooth, station } from './drillBeats';
import { DRILL_SCENE_HEIGHT as HEIGHT, DRILL_SCENE_WIDTH as WIDTH, rect, room, shadow, window } from './drillSet';

function gymWindow(ctx: CanvasRenderingContext2D, x: number): void {
  const y = 19;
  window(ctx, x, y, 84, 38);
  rect(ctx, '#d4debd', x + 3, y + 3, 78, 5);
  rect(ctx, '#a4c0a3', x + 3, y + 8, 78, 10);
  rect(ctx, '#86a490', x + 3, y + 18, 78, 9);
  rect(ctx, '#6c9184', x + 3, y + 27, 78, 8);
  // Eucalypts beyond the two upper panes.
  for (const [left, height, width] of [[8, 9, 18], [31, 15, 21], [55, 11, 26]] as const) {
    rect(ctx, '#789582', x + left + 4, y + 29 - height, width - 7, height);
    rect(ctx, '#789582', x + left, y + 32 - height, width, height - 2);
  }
  for (const left of [27, 55]) {
    rect(ctx, '#324c49', x + left, y + 3, 2, 32);
    rect(ctx, '#c2c3a4', x + left + 2, y + 3, 1, 32);
  }
  rect(ctx, '#324c49', x + 3, y + 23, 78, 2);
  rect(ctx, '#c2c3a4', x + 3, y + 25, 78, 1);
  rect(ctx, '#bdac8b', x - 2, y + 38, 88, 2);
  rect(ctx, '#42534d', x - 2, y + 40, 88, 2);
}

function plateRack(ctx: CanvasRenderingContext2D): void {
  // A low welded rack with overlapping iron discs and an uncapped bar.
  rect(ctx, '#3a4b49', 138, 47, 108, 30);
  rect(ctx, '#536058', 140, 49, 104, 21);
  for (const [x, top, size] of [[146, 54, 15], [160, 51, 18], [176, 49, 20], [197, 52, 17], [214, 54, 15], [229, 57, 12]] as const) {
    rect(ctx, '#253836', x + 3, top, size - 6, size);
    rect(ctx, '#253836', x, top + 3, size, size - 6);
    rect(ctx, '#66726a', x + 3, top + 2, size - 7, 2);
    rect(ctx, '#556560', x + 2, top + 4, 2, size - 7);
    rect(ctx, '#93998a', x + (size >> 1) - 2, top + (size >> 1) - 1, 4, 3);
    rect(ctx, '#384d48', x + (size >> 1) - 1, top + (size >> 1), 3, 2);
  }
  rect(ctx, '#72847a', 133, 47, 118, 2);
  rect(ctx, '#a5ae97', 131, 46, 28, 2);
  rect(ctx, '#a5ae97', 226, 46, 28, 2);
  rect(ctx, '#212f31', 137, 71, 110, 3);
  rect(ctx, '#8d9181', 139, 70, 106, 1);
  for (const x of [138, 187, 242]) {
    rect(ctx, '#283c3d', x, 73, 4, 12);
    rect(ctx, '#78817a', x + 1, 75, 1, 7);
    rect(ctx, '#334441', x - 2, 84, 8, 2);
  }
}

function gym(ctx: CanvasRenderingContext2D): void {
  room(ctx, '#68736a', '#7f7767', '#3e4d49', '#8c9580');
  rect(ctx, '#788072', 0, 11, WIDTH, 49);
  rect(ctx, '#596a61', 0, 62, WIDTH, 10);
  for (let course = 0; course < 5; course++) {
    const y = 17 + 11 * course;
    rect(ctx, '#5a6c63', 0, y, WIDTH, 1);
    for (let x = course % 2 * 18; x < WIDTH; x += 36) rect(ctx, '#6a766b', x, y + 1, 1, 10);
  }
  for (const x of [12, 119, 259, 369]) {
    rect(ctx, '#4a5950', x, 11, 5, 61);
    rect(ctx, '#828a74', x + 5, 11, 2, 61);
  }
  for (const x of [47, 307]) {
    rect(ctx, '#293d3d', x, 3, 30, 4);
    rect(ctx, '#c3bd9d', x + 2, 4, 26, 2);
    rect(ctx, '#e5d4a8', x + 5, 4, 20, 1);
  }
  for (const x of [25, 276]) gymWindow(ctx, x);
  rect(ctx, '#424f4a', 0, 72, WIDTH, 5);
  rect(ctx, '#a39a7d', 0, 77, WIDTH, 1);
  for (const x of [26, 278]) {
    // Stepped bands of afternoon light spill across the worn floor.
    for (let y = 86; y < HEIGHT; y += 3) {
      const shift = Math.floor((y - 86) / 3);
      for (const [left, width] of [[0, 19], [23, 20], [47, 20]] as const) {
        rect(ctx, '#a08b6d', x + left + shift, y, width + Math.floor(shift / 3), 3);
      }
    }
  }
  for (const y of [86, 96, 111, 129]) rect(ctx, '#504d4390', 0, y, WIDTH, 1);
  for (let i = 0; i < 74; i++) {
    rect(ctx, i % 3 ? '#56554a58' : '#bea28088', i * 47 % WIDTH, 87 + i * 13 % 44, i % 5 + 1, 1);
  }
  plateRack(ctx);
  // A rolled mat and straps sit under the right windowsill.
  rect(ctx, '#465751', 326, 64, 27, 9);
  rect(ctx, '#768171', 328, 62, 23, 3);
  rect(ctx, '#78876f', 326, 66, 5, 3);
  rect(ctx, '#334744', 331, 63, 2, 10);
  rect(ctx, '#334744', 346, 63, 2, 10);
  // A small wall fan above the rack.
  rect(ctx, '#435651', 185, 19, 14, 15);
  rect(ctx, '#435651', 183, 22, 18, 9);
  rect(ctx, '#919987', 186, 21, 12, 11);
  rect(ctx, '#596d63', 188, 22, 8, 9);
  rect(ctx, '#b1ad93', 191, 25, 3, 3);
  rect(ctx, '#45544c', 191, 34, 3, 5);
}

function liftingMat(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  rect(ctx, '#4b473b', x - 43, y + 3, 90, 9);
  rect(ctx, '#29383a', x - 41, y - 6, 86, 16);
  rect(ctx, '#3d4b47', x - 39, y - 5, 82, 12);
  rect(ctx, '#596059', x - 38, y - 5, 80, 1);
  rect(ctx, '#1e2c2d', x - 39, y + 8, 82, 2);
  for (let i = 0; i < 20; i++) {
    rect(ctx, i % 3 ? '#52574e' : '#687065', x - 36 + i * 13 % 76, y - 3 + i * 7 % 10, i % 3 + 1, 1);
  }
  for (const edge of [-39, 34]) {
    rect(ctx, '#988464', x + edge, y + 5, 9, 2);
    rect(ctx, '#b8a47a', x + edge, y + 4, 9, 1);
  }
}

const crateInks = [
  { outline: '#522b2a', dark: '#864033', light: '#f3a66f', face: '#d16b45', rib: '#e68850' },
  { outline: '#203e3b', dark: '#2b5d54', light: '#9bc17e', face: '#58865e', rib: '#789e68' },
  { outline: '#31394b', dark: '#3e5269', light: '#99b9b9', face: '#597e93', rib: '#75a2ab' },
] as const;

function milkCrate(ctx: CanvasRenderingContext2D, grip: Mark, index: number): void {
  const { outline, dark, light, face, rib } = crateInks[index % crateInks.length]!;
  // The cutouts leave the floor and jersey visible through the injection-moulded sides.
  const r = (ink: string, dx: number, dy: number, w: number, h: number) =>
    rect(ctx, ink, grip.x + dx, grip.y + dy, w, h);
  r(outline, 4, -11, 25, 4); r(dark, 6, -10, 21, 3);
  r(outline, 2, -9, 4, 5); r(outline, 26, -9, 4, 14);
  r(face, 5, -11, 23, 1); r(light, 7, -11, 13, 1);
  r(dark, 5, -8, 20, 2);
  r(dark, 24, -7, 5, 12); r(rib, 26, -8, 2, 4);
  r(face, 24, 3, 5, 2); r(outline, 22, 5, 6, 2);
  // Front rim and handle cutout, then the open three-by-two grid underneath.
  r(outline, 0, -8, 25, 4); r(light, 1, -8, 23, 1); r(face, 1, -7, 22, 2);
  r(outline, 0, -5, 6, 12); r(outline, 18, -5, 7, 12);
  r(face, 1, -5, 3, 11); r(face, 20, -5, 3, 11);
  r(rib, 4, -5, 3, 2); r(rib, 17, -5, 3, 2);
  r(outline, 3, -3, 4, 9); r(outline, 17, -3, 4, 9);
  r(dark, 5, -3, 2, 8); r(dark, 17, -3, 2, 8);
  r(outline, 3, -2, 20, 2); r(light, 5, -2, 15, 1);
  r(outline, 4, 1, 19, 2); r(face, 5, 1, 16, 1);
  for (const x of [8, 14]) {
    r(outline, x, 0, 2, 6);
    r(rib, x, 0, 1, 6);
  }
  r(outline, 0, 6, 25, 2); r(face, 1, 5, 22, 2);
  r(light, 2, 6, 4, 1); r(rib, 20, 5, 3, 1);
  r('#fff1ca85', 20, -7, 2, 1); r('#fff1ca65', 2, -4, 1, 2);
}

export function milkCrateMaxOut(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  gym(ctx);
  // Four or five lift in two rows, the back one first.
  const crowd = actors.length > 3;
  const back = (index: number) => crowd && index % 2 === 1;
  const lifters = actors.map((paint, index) => ({ paint, index })).sort((a, b) => Number(back(b.index)) - Number(back(a.index)));
  lifters.forEach(({ paint, index }) => {
    const x = station(index, actors.length, actors.length === 2 ? 126 : crowd ? 290 / (actors.length - 1) : 110);
    const y = crowd ? back(index) ? 99 : 121 : 116;
    const mark = { x: x - 14, y };
    const t = elapsed - index * 105;
    const approach = smooth((t - 110) / 410);
    const rising = .5 * smooth((t - 685) / 560) + .5 * smooth((t - 1300) / 300);
    const lowering = smooth((t - 1930) / 390);
    const heave = rising * (1 - lowering);
    const release = smooth((t - 2360) / 300);
    const shake = t > 1620 && t < 1920;
    liftingMat(ctx, x, y);
    let grip: Mark | undefined;
    if (t < 520 || (t >= 2320 && t < 2640)) {
      paint(mark, 1, 'liftSetup', frame(t < 520 ? approach : 1 - release));
    } else if (t < 2320) {
      const repFrame = shake ? [8, 9, 8, 10][Math.floor((t - 1620) / 47) % 4]! : frame(heave);
      grip = paint(mark, 1, 'lift', repFrame);
    } else {
      paint(mark, 1, 'winded', Math.floor((t - 2640) / 190) % 2);
    }
    const resting = { x: mark.x + 18, y: y - 4 };
    const gripMark = grip ? { x: grip.x, y: Math.min(resting.y, grip.y) } : resting;
    shadow(ctx, gripMark.x + 13, y + 4, 16);
    milkCrate(ctx, gripMark, index);
    const impact = clamp((t - 2275) / 135);
    if (impact > 0 && impact < 1) {
      rect(ctx, '#c8b38d', resting.x + 31 + 7 * impact, y + 2 - 4 * impact, 4, 1);
      rect(ctx, '#9c957b', resting.x + 28 + 8 * impact, y + 5, 5, 1);
      rect(ctx, '#baaa8a', resting.x - 3 - 5 * impact, y + 3, 2, 1);
    }
  });
}

const STAIR_LEFT = 12;
const TREAD = 26;
const RISE = 6;
const stairY = (step: number) => 122 - step * RISE;

function stairwell(ctx: CanvasRenderingContext2D): void {
  room(ctx, '#798481', '#4d5d60', '#4c6468', '#a4ada0');
  rect(ctx, '#82908b', 0, 11, WIDTH, 68);
  rect(ctx, '#6f8581', 0, 56, WIDTH, 66);
  rect(ctx, '#b1b298', 0, 53, WIDTH, 3);
  rect(ctx, '#5e7576', 0, 57, WIDTH, 2);
  for (const x of [24, 139, 255]) {
    rect(ctx, '#627673', x, 12, 4, 96);
    rect(ctx, '#a0a999', x + 4, 12, 2, 94);
  }
  for (const x of [51, 169]) {
    window(ctx, x, 15, 65, 29);
    rect(ctx, '#d2d7bb', x + 3, 18, 59, 4);
    rect(ctx, '#aac4b1', x + 3, 22, 59, 3);
    rect(ctx, '#638e88', x + 3, 36, 59, 5);
    rect(ctx, '#4a6965', x + 3, 29, 59, 2);
    rect(ctx, '#c5c9ad', x, 44, 64, 1);
  }
  // Fire reel tucked back into the lower landing wall.
  rect(ctx, '#576961', 13, 55, 24, 32);
  rect(ctx, '#ab8974', 15, 56, 20, 28);
  rect(ctx, '#645650', 17, 59, 16, 22);
  rect(ctx, '#975846', 20, 62, 10, 15);
  rect(ctx, '#b9795c', 19, 65, 12, 9);
  rect(ctx, '#e5bf92', 23, 67, 4, 5);
  rect(ctx, '#3a4f50', 34, 70, 2, 3);
  // Recessed door, glazed slot and a small emergency lamp at the top landing.
  rect(ctx, '#41595c', 340, 8, 31, 42);
  rect(ctx, '#69807e', 343, 11, 25, 38);
  rect(ctx, '#546e70', 345, 13, 21, 36);
  rect(ctx, '#aab5a1', 350, 15, 10, 13);
  rect(ctx, '#7b9f9a', 351, 19, 8, 8);
  rect(ctx, '#adbcab', 361, 32, 4, 2);
  rect(ctx, '#d5d2a6', 349, 4, 12, 3);
  rect(ctx, '#79976d', 361, 4, 3, 3);

  for (let i = 0; i <= 12; i++) {
    const x = STAIR_LEFT + i * TREAD;
    const y = stairY(i);
    const tread = i === 12 ? WIDTH - x : TREAD;
    if (i % 2 === 0 || i === 11) {
      const post = x + 4;
      rect(ctx, '#425d63', post, y - 29, 4, 26);
      rect(ctx, '#8b9d93', post, y - 29, 1, 26);
      rect(ctx, '#475f63', post - 2, y - 4, 8, 2);
      rect(ctx, '#a7afa1', post + 3, y - 6, 2, 2);
    }
    rect(ctx, '#57696d', x, y, tread, HEIGHT - y);
    // The rail and the lower stringer trace the same pitch between landings.
    const bands = i === 12 ? 1 : RISE;
    for (let band = 0; band < bands; band++) {
      const left = Math.ceil(band * tread / bands);
      const width = Math.ceil((band + 1) * tread / bands) - left;
      const railY = y - 32 - band;
      rect(ctx, '#3a5359', x + left, railY, width, 4);
      rect(ctx, '#afb7a5', x + left, railY, width, 1);
      rect(ctx, '#697b7c', x + left, y + 4, width, 13 - band);
      rect(ctx, '#42575e', x + left, y + 17 - band, width, 5);
      rect(ctx, '#788482', x + left, y + 16 - band, width, 1);
    }
    rect(ctx, '#89948b', x, y, tread, 2);
    rect(ctx, '#b0b3a1', x + 1, y, tread - 1, 1);
    rect(ctx, '#364d54', x, y + 2, tread, 2);
    rect(ctx, '#d1be93', x + 2, y + 1, 3, 1);
    if (i < 12) {
      rect(ctx, '#526468', x, y + 4, 1, 13);
      rect(ctx, '#506165', x + 6, y + 7, 6 + i % 5, 1);
      rect(ctx, '#738381', x + 18, y + 6, 4, 1);
    }
  }
  rect(ctx, '#36494e', 0, 122, STAIR_LEFT, 10);
  rect(ctx, '#aeb1a0', 0, 122, STAIR_LEFT, 1);
  // Board-form marks and a conduit along the concrete side of the stairs.
  for (let i = 0; i < 45; i++) {
    const x = 90 + i * 73 % (WIDTH - 90);
    const y = 77 + i * 13 % 53;
    const step = Math.min(12, Math.floor((x - STAIR_LEFT) / TREAD));
    if (y > stairY(step) + 25) rect(ctx, i % 3 ? '#526569' : '#657579', x, y, i % 5 + 1, 1);
  }
  rect(ctx, '#495e64', 254, 119, 130, 2);
  rect(ctx, '#697c7b', 254, 118, 130, 1);
  for (const x of [259, 311, 367]) rect(ctx, '#7e8982', x, 117, 2, 5);
}

const STEP_TIME = [375, 460, 615, 775] as const;
const STAIR_SUPPORT_X = [7.5, 3, -1.5, -6, -10.5, -15] as const;
const climbStart = (index: number, count: number) => count === 1 ? 3 : count === 2 ? 2 + index * 4 : count === 3 ? 1 + index * 3 : index * 2;

export function stairwellOfRegret(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  stairwell(ctx);
  actors.forEach((paint, index) => {
    const start = climbStart(index, actors.length);
    let t = Math.max(0, elapsed - 150 - index * 100);
    for (const [step, duration] of STEP_TIME.entries()) {
      if (t < duration) {
        const stride = Math.min(5, Math.floor(t / duration * 6));
        const plantedAt = STAIR_LEFT + (start + step) * TREAD + 13;
        const y = stairY(start + step);
        // Subtract the planted boot's sprite offset so the joint rotates over one fixed point.
        shadow(ctx, plantedAt, y, 10);
        paint({ x: plantedAt - STAIR_SUPPORT_X[stride]!, y }, 1, 'stair', stride + (step % 2) * 6, 0, false);
        return;
      }
      t -= duration;
    }
    const finish = start + STEP_TIME.length;
    const x = STAIR_LEFT + finish * TREAD + 12;
    const y = stairY(finish);
    shadow(ctx, x, y, 11);
    paint({ x, y }, 1, 'winded', Math.floor(t / 165) % 2, 0, false);
  });
}
