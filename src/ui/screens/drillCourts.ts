// The places the drills are run in: the outdoor court, the road beside it and the shooting cage. Canvas pixels.
import type { Mark } from './drillActor';
import { DRILL_SCENE_HEIGHT as HEIGHT, DRILL_SCENE_WIDTH as WIDTH, outside, rect, shadow } from './drillSet';

/** Diamond wire: two sets of one-pixel diagonals. */
function mesh(ctx: CanvasRenderingContext2D, color: string, top: number, bottom: number, scroll = 0, gap = 8): void {
  const shift = Math.round(scroll) % gap;
  for (let y = top; y < bottom; y++) {
    const d = (y - top) % gap;
    for (let x = -gap - shift; x < WIDTH; x += gap) {
      rect(ctx, color, x + d, y, 1, 1);
      rect(ctx, color, x + gap - d, y, 1, 1);
    }
  }
}

/** A hoop on a pole seen from the side, its ring to the left. `x` and `y` are the pole's foot, `rim` the ring's height over it. */
function hoop(ctx: CanvasRenderingContext2D, x: number, y: number, rim: number): void {
  rect(ctx, '#263a4d', x - 2, y - rim - 8, 5, rim + 8);
  rect(ctx, '#7d93a3', x - 1, y - rim - 8, 1, rim + 7);
  rect(ctx, '#263a4d', x - 6, y - 5, 13, 6);
  rect(ctx, '#3d5a78', x - 5, y - 4, 11, 4);
  rect(ctx, '#263a4d', x - 10, y - rim - 6, 10, 3);
  board(ctx, x - 13, y - rim);
}

/** The board's edge and the ring in front of it; `y` is the ring. */
function board(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  rect(ctx, '#263a4d', x, y - 19, 5, 24);
  rect(ctx, '#f3eedd', x + 1, y - 18, 3, 22);
  rect(ctx, '#d9482b', x + 1, y - 10, 1, 8);
  rect(ctx, '#8b2c1f', x - 17, y, 18, 3);
  rect(ctx, '#ef6a35', x - 17, y, 17, 2);
}

/** The net under a ring that ends at `x`. `swish` is 0 at rest and 1 as a ball goes through. */
function net(ctx: CanvasRenderingContext2D, x: number, y: number, swish = 0): void {
  const flare = Math.round(swish * 2);
  for (let row = 0; row < 11 + flare; row++) {
    const inset = Math.min(4, Math.floor(row / 2.5)) - (row > 6 ? flare : 0);
    for (let col = inset + row % 2; col <= 15 - inset; col += 3) rect(ctx, '#f3eedd', x - 16 + col, y + 3 + row, 1, 1);
  }
}

/** The outdoor court on the grounds: painted asphalt, a wire fence and the bush behind it. */
export function outdoorCourt(ctx: CanvasRenderingContext2D): void {
  outside(ctx);
  fence(ctx, 0);
  rect(ctx, '#4d7d5c', 0, 53, WIDTH, HEIGHT - 53);
  rect(ctx, '#3f6b4e', 0, 53, WIDTH, 2);
  rect(ctx, '#4f7f9c', 0, 66, WIDTH, HEIGHT - 66);
  rect(ctx, '#f3eedd', 0, 65, WIDTH, 2);
  // The key and its line under the hoop, then half-way.
  rect(ctx, '#c9683a', 292, 80, WIDTH - 292, 34);
  for (const [x, y, w, h] of [[292, 80, WIDTH - 292, 1], [292, 113, WIDTH - 292, 2], [292, 80, 2, 34], [30, 67, 2, HEIGHT - 67]] as const) rect(ctx, '#f3eedd', x, y, w, h);
  // The arc, in steps.
  for (let y = 72; y < HEIGHT; y++) rect(ctx, '#f3eedd', 262 - Math.sqrt(Math.max(0, 1 - ((y - 97) / 46) ** 2)) * 46, y, 2, 1);
  for (let i = 0; i < 90; i++) rect(ctx, i % 3 ? '#44708b' : '#6592ab', i * 67 % WIDTH, 69 + i * 23 % 62, i % 3 + 1, 1);
  shadow(ctx, 370, 79, 11);
  hoop(ctx, 371, 78, 46);
  net(ctx, 358, 32);
}

function fence(ctx: CanvasRenderingContext2D, scroll: number): void {
  mesh(ctx, '#dfe8dc66', 24, 54, scroll);
  rect(ctx, '#5a6b6e', 0, 23, WIDTH, 2);
  rect(ctx, '#c4cfc8', 0, 23, WIDTH, 1);
  for (let x = 14 - Math.round(scroll) % 64; x < WIDTH; x += 64) {
    rect(ctx, '#4b5b5f', x, 21, 3, 33);
    rect(ctx, '#aebbb6', x, 21, 1, 33);
  }
}

/** The road beside the court. The fence and road pass with `scroll`, and the court's hoops go by behind the wire. */
export function road(ctx: CanvasRenderingContext2D, scroll: number): void {
  outside(ctx, scroll);
  rect(ctx, '#4f7f9c', 0, 46, WIDTH, 8);
  for (let x = 300 - Math.round(scroll * .8) % 230; x > -30; x -= 230) {
    hoop(ctx, x, 51, 30);
    net(ctx, x - 13, 21);
  }
  for (let x = 530 - Math.round(scroll * .8) % 230; x < WIDTH + 30; x += 230) {
    hoop(ctx, x, 51, 30);
    net(ctx, x - 13, 21);
  }
  fence(ctx, scroll);
  // Footpath, kerb and bitumen.
  rect(ctx, '#b9b5a4', 0, 54, WIDTH, 9);
  rect(ctx, '#d3cfbd', 0, 54, WIDTH, 1);
  for (let x = -Math.round(scroll) % 24; x < WIDTH; x += 24) rect(ctx, '#98947f', x, 55, 1, 8);
  rect(ctx, '#ded9c6', 0, 63, WIDTH, 2);
  rect(ctx, '#7f7c6e', 0, 65, WIDTH, 2);
  rect(ctx, '#5d626a', 0, 67, WIDTH, HEIGHT - 67);
  rect(ctx, '#535860', 0, 67, WIDTH, 3);
  for (let i = 0; i < 90; i++) {
    const y = 70 + i * 11 % 60;
    const x = ((i * 47 - Math.round(scroll)) % WIDTH + WIDTH) % WIDTH;
    rect(ctx, i % 3 ? '#52575f' : '#757a81', x, y, i % 3 + 1, 1);
  }
  for (let x = -Math.round(scroll) % 56; x < WIDTH; x += 56) rect(ctx, '#e9e4cf', x, 99, 28, 2);
}

/** The ring in the shooting cage, where every shot is going. */
export const RING: Mark = { x: 346, y: 46 };

/** Inside the Shooting Cage: navy cladding, a gold stripe, netting down the walls and a timber floor. */
export function shootingCage(ctx: CanvasRenderingContext2D): void {
  rect(ctx, '#34425f', 0, 0, WIDTH, 80);
  for (let x = 0; x < WIDTH; x += 6) rect(ctx, '#2c3852', x, 0, 1, 80);
  rect(ctx, '#1b2436', 0, 0, WIDTH, 6);
  for (const x of [58, 176, 294]) {
    rect(ctx, '#1b2436', x - 1, 5, 34, 4);
    rect(ctx, '#fff3b0', x, 6, 32, 2);
  }
  rect(ctx, '#e6b93a', 0, 59, WIDTH, 3);
  rect(ctx, '#a9822a', 0, 62, WIDTH, 1);
  mesh(ctx, '#cfd9e238', 9, 80, 0, 10);
  for (const x of [4, 128, 252, 376]) {
    rect(ctx, '#1b2436', x, 6, 4, 74);
    rect(ctx, '#66789a', x, 6, 1, 74);
  }
  rect(ctx, '#1b2436', 0, 76, WIDTH, 4);
  rect(ctx, '#c08a50', 0, 80, WIDTH, HEIGHT - 80);
  rect(ctx, '#9c6c3c', 0, 80, WIDTH, 2);
  for (const [i, y] of [87, 95, 104, 114, 125].entries()) {
    rect(ctx, '#a97640', 0, y, WIDTH, 1);
    for (let x = i * 37 % 60; x < WIDTH; x += 60) rect(ctx, '#a97640', x, y - 7, 1, 7);
  }
  // The free-throw line, and the lane it closes.
  rect(ctx, '#f3eedd', 222, 82, 2, HEIGHT - 82);
  rect(ctx, '#f3eedd', 222, 82, WIDTH - 222, 1);
  // A rack of balls against the wall.
  rect(ctx, '#1b2436', 142, 63, 2, 21);
  rect(ctx, '#1b2436', 190, 63, 2, 21);
  for (const y of [72, 82]) {
    rect(ctx, '#7d8aa3', 141, y, 52, 2);
    for (let x = 145; x < 188; x += 9) {
      rect(ctx, '#8b4a1c', x, y - 8, 8, 8);
      rect(ctx, '#e07a24', x + 1, y - 8, 6, 7);
      rect(ctx, '#f5a55f', x + 2, y - 7, 2, 2);
      rect(ctx, '#8b4a1c', x + 4, y - 8, 1, 7);
    }
  }
  shadow(ctx, 372, 88, 9);
  rect(ctx, '#1b2436', 370, 30, 5, 58);
  rect(ctx, '#66789a', 371, 30, 1, 57);
  rect(ctx, '#1b2436', 358, 36, 13, 3);
  board(ctx, RING.x + 9, RING.y);
}

/** The cage's net, drawn over a ball that is dropping through it. */
export function cageNet(ctx: CanvasRenderingContext2D, swish: number): void {
  net(ctx, RING.x + 9, RING.y, swish);
}
