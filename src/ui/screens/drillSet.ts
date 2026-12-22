// Scenery and props for the club's training vignettes, in canvas pixels.
export const DRILL_SCENE_WIDTH = 384;
export const DRILL_SCENE_HEIGHT = 132;
const WIDTH = DRILL_SCENE_WIDTH;
const HEIGHT = DRILL_SCENE_HEIGHT;

export function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

export function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  rect(ctx, '#1228203d', x - radius, y - 1, radius * 2, 3);
  rect(ctx, '#12282056', x - radius + 3, y, radius * 2 - 6, 3);
}

export function room(ctx: CanvasRenderingContext2D, wall: string, floor: string, beam: string, light: string): void {
  rect(ctx, wall, 0, 0, WIDTH, 78);
  rect(ctx, floor, 0, 78, WIDTH, HEIGHT - 78);
  rect(ctx, beam, 0, 0, WIDTH, 9);
  rect(ctx, light, 0, 9, WIDTH, 2);
  rect(ctx, beam, 0, 71, WIDTH, 8);
  rect(ctx, light, 0, 71, WIDTH, 2);
  rect(ctx, '#182a353d', 0, 78, WIDTH, 7);
  for (const x of [10, 125, 251, 368]) {
    rect(ctx, beam, x, 11, 5, 60);
    rect(ctx, light, x + 5, 11, 1, 60);
  }
  for (const y of [93, 109, 130]) rect(ctx, '#15273326', 0, y, WIDTH, 1);
}

export function window(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  rect(ctx, '#273e40', x, y, w, h);
  rect(ctx, '#88b6ab', x + 3, y + 3, w - 6, h - 6);
  rect(ctx, '#c9d6bb', x + 3, y + 3, w - 6, 8);
  rect(ctx, '#64978f', x + 3, y + h - 12, w - 6, 9);
  rect(ctx, '#415b56', x + Math.floor(w / 2), y + 3, 2, h - 6);
  rect(ctx, '#99ada0', x - 2, y + h, w + 4, 3);
}

// A low-contrast ridgeline, gum trees, a post-and-rail fence and close turf.
// The chase tracks the runners, so each layer wraps at its own speed.
function gum(ctx: CanvasRenderingContext2D, x: number, base: number, h: number): void {
  const y = base - h;
  const gumBark = '#617467';
  rect(ctx, gumBark, x, y + 8, 3, h - 8);
  rect(ctx, '#b0ad83', x, y + 13, 1, h - 13);
  for (let k = 0; k < 6; k++) {
    rect(ctx, gumBark, x - k, y + 16 - k, 2, 2);
    rect(ctx, gumBark, x + k, y + 19 - k, 2, 2);
  }
  for (const [dx, dy, w] of [[-11, 5, 13], [3, 7, 11], [-6, 0, 14]] as const) {
    rect(ctx, '#527e6c', x + dx, y + dy + 3, w, 6);
    rect(ctx, '#527e6c', x + dx + 2, y + dy + 9, w - 5, 2);
    rect(ctx, '#719979', x + dx + 1, y + dy + 1, w - 2, 5);
    rect(ctx, '#95af7c', x + dx + 3, y + dy, w - 6, 2);
    rect(ctx, '#95af7c', x + dx, y + dy + 3, 4, 2);
  }
}

export function paddock(ctx: CanvasRenderingContext2D, scroll = 0): void {
  rect(ctx, '#99c9d3', 0, 0, WIDTH, 48);
  rect(ctx, '#b5d9d7', 0, 10, WIDTH, 33);
  rect(ctx, '#d5e5cf', 0, 23, WIDTH, 18);
  for (const [x, y, w] of [[14, 5, 70], [176, 2, 51], [301, 9, 64]] as const) {
    rect(ctx, '#e9edd8', x, y + 7, w, 3);
    rect(ctx, '#edf0da', x + 9, y + 4, w - 18, 4);
    rect(ctx, '#f5f3da', x + 15, y, 15, 6);
    rect(ctx, '#f5f3da', x + 26, y + 2, 12, 4);
    rect(ctx, '#d8e5d4', x + 5, y + 9, w - 9, 2);
  }
  const horizon = Math.round(scroll * .12) % 96;
  for (let x = -96 - horizon; x < WIDTH; x += 96) {
    for (const [dx, h] of [[0, 9], [12, 12], [23, 16], [32, 19], [43, 17], [54, 13], [67, 11], [78, 9]] as const) {
      rect(ctx, '#8db3a7', x + dx, 41 - h, 18, h);
      rect(ctx, '#76a391', x + dx, 42 - Math.floor(h * .55), 18, Math.floor(h / 2) + 1);
    }
  }
  rect(ctx, '#48795f', 0, 39, WIDTH, 14);
  for (let x = -Math.round(scroll * .28) % 148 - 15; x < WIDTH + 16; x += 148) {
    gum(ctx, x + 6, 45, 26);
    gum(ctx, x + 27, 46, 32);
    gum(ctx, x + 95, 46, 21);
    gum(ctx, x + 109, 45, 25);
  }
  rect(ctx, '#80a363', 0, 52, WIDTH, HEIGHT - 52);
  for (const [y, h] of [[60, 7], [78, 10], [101, 14], [127, 6]] as const) rect(ctx, '#759b58', 0, y, WIDTH, h);
  for (const y of [43, 49]) {
    rect(ctx, '#354e47', 0, y + 1, WIDTH, 2);
    rect(ctx, '#c6c3a6', 0, y, WIDTH, 1);
  }
  for (let x = -Math.round(scroll * .52) % 32; x < WIDTH; x += 32) {
    rect(ctx, '#415946', x, 41, 4, 13);
    rect(ctx, '#ada887', x, 41, 2, 11);
    rect(ctx, '#e1d4a2', x, 40, 3, 1);
    rect(ctx, '#618947', x - 2, 53, 9, 2);
  }
  for (let i = 0; i < 82; i++) {
    const y = 56 + i * 11 % 76;
    const x = ((i * 47 - Math.round(scroll * (y / 125))) % WIDTH + WIDTH) % WIDTH;
    rect(ctx, i % 4 ? '#658b50' : '#a7bc70', x, y, i % 5 + 1, 1);
    if (i % 3 === 1) rect(ctx, '#61884f', x + 1, y - 1, 1, 1);
  }
  for (let x = -Math.round(scroll) % 48; x < WIDTH; x += 48) {
    rect(ctx, '#a5b881', x, 90, 24, 1);
    rect(ctx, '#c9d791', x + 5, 120, 26, 1);
  }
  for (let x = 16 - Math.round(scroll) % 352; x <= WIDTH + 8; x += 352) {
    shadow(ctx, x, 123, 9);
    rect(ctx, '#533d35', x - 7, 120, 15, 3);
    rect(ctx, '#f6a341', x - 6, 120, 12, 1);
    for (let i = 0; i < 5; i++) {
      rect(ctx, '#ac4e33', x - i - 1, 110 + i * 2, 3 + i * 2, 2);
      rect(ctx, i === 2 ? '#fff1c1' : '#fc8a37', x - i, 110 + i * 2, 2 * i + 1, 2);
      rect(ctx, '#f9c260', x - i, 110 + i * 2, 1, 2);
    }
  }
}
