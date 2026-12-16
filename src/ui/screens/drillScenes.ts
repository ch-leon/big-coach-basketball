// Pixel-art scenes for the saved drill session. Time and player identity come from the dialog.
import type { DrillPlayerPose } from '../../art/drillPlayer';
import type { DrillId } from '../../data/drills';

export const DRILL_SCENE_WIDTH = 384;
export const DRILL_SCENE_HEIGHT = 132;
export const DRILL_DURATION_MS = 2100;
const WIDTH = DRILL_SCENE_WIDTH;
const HEIGHT = DRILL_SCENE_HEIGHT;

type Mark = { x: number; y: number };
export type SceneActor = (mark: Mark, facing: 1 | -1, pose: DrillPlayerPose, elapsed: number, offsetY?: number) => void;
type DrillScene = (ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number) => void;

const scenes: Record<DrillId, DrillScene> = {
  chaseTheUte, hotPotato, milkCrateMaxOut, stairwellOfRegret, pauseItThereGaz, puntItPastTheBins, iceBaths,
};

export function paintDrillScene(ctx: CanvasRenderingContext2D, drill: DrillId, actors: readonly SceneActor[], elapsed: number): void {
  scenes[drill](ctx, actors, elapsed);
}

function chaseTheUte(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  paddock(ctx);
  const progress = elapsed / DRILL_DURATION_MS;
  ute(ctx, 205 + 98 * progress, 100, elapsed);
  actors.forEach((paint, index) => {
    const y = 97 + (index % 2) * 12;
    const x = 50 + index * 48 + (80 + index * 8) * progress;
    paint({ x, y }, 1, 'run', elapsed + index * 83);
  });
}

/** Passes travel between hand positions, or to a wall and back for a solo drill. */
function hotPotato(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  paddock(ctx);
  const solo = actors.length === 1;
  const marks: Mark[] = solo ? [{ x: 122, y: 108 }, { x: 290, y: 100 }]
    : [{ x: 71, y: 99 }, { x: 313, y: 99 }, { x: 192, y: 109 }].slice(0, actors.length);
  if (solo) reboundWall(ctx, marks[1]!);

  const beat = DRILL_DURATION_MS / 4;
  const pass = Math.floor(elapsed / beat);
  const inBeat = elapsed % beat;
  const from = pass % marks.length;
  const to = (pass + 1) % marks.length;
  const a = marks[from]!;
  const b = marks[to]!;
  const movingRight = a.x < b.x;
  const direction = movingRight ? 1 : -1;
  const receiving = movingRight ? -1 : 1;

  actors.forEach((paint, i) => {
    const facing = i === from ? direction : i === to ? receiving : marks[i]!.x < WIDTH / 2 ? 1 : -1;
    if (i === from && inBeat < 235) paint(marks[i]!, facing, 'pass', inBeat);
    else if (i === to && inBeat >= 260) paint(marks[i]!, facing, 'catch', inBeat - 260);
    else paint(marks[i]!, facing, 'idle', inBeat);
  });

  const release = solo && from === 1 ? 0 : 115;
  const landing = solo && to === 1 ? beat : 365;
  const flight = Math.min(1, Math.max(0, (inBeat - release) / (landing - release)));
  const startX = a.x + (solo && from === 1 ? 0 : 16 * direction);
  const endX = b.x - (solo && to === 1 ? 0 : 16 * direction);
  const x = startX + (endX - startX) * flight;
  const y = a.y + (b.y - a.y) * flight - 31 - Math.sin(Math.PI * flight) * 14;
  ball(ctx, x, y, flight > 0 && flight < 1 ? direction * flight * Math.PI * 2 : -0.32);
}

function ball(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);
  ctx.fillStyle = '#253028';
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 4.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe3ae';
  ctx.beginPath();
  ctx.ellipse(0, -0.5, 6.7, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ad5446';
  ctx.fillRect(-2, -3, 2, 5);
  ctx.restore();
}

export function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.fillStyle = '#1e3a2f80';
  ctx.beginPath();
  ctx.ellipse(x, y, radius, 3, 0, 0, Math.PI * 2);
  ctx.fill();
}

function paddock(ctx: CanvasRenderingContext2D): void {
  const rect = (colour: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  };
  rect('#cce3c5', 0, 0, WIDTH, 34);
  rect('#e4eed0', 250, 8, 70, 4);
  rect('#e4eed0', 266, 5, 32, 3);
  const treeLine = [[0, 19, 50], [43, 23, 56], [98, 27, 87], [306, 22, 82], [353, 16, 31]] as const;
  for (const [x, y, w] of treeLine) rect('#7aa48b', x, y, w, 38 - y);
  rect('#608951', 0, 33, WIDTH, HEIGHT - 33);
  for (let y = 48; y < HEIGHT; y += 24) rect('#69945a', 0, y, WIDTH, 12);
  rect('#9aa881', 0, 28, WIDTH, 3);
  rect('#aabb96', 0, 37, WIDTH, 2);
  for (let x = 12; x < WIDTH; x += 44) rect('#d7d7aa', x, 25, 2, 16);
  for (let x = 14; x < WIDTH; x += 45) rect('#a4bf83', x, 84, 21, 1);
  for (const x of [16, 365]) {
    rect('#484332', x - 5, 91, 10, 2);
    rect('#e58749', x - 3, 87, 6, 4);
    rect('#ffe4a4', x - 2, 85, 4, 2);
  }
}

function ute(ctx: CanvasRenderingContext2D, x: number, y: number, elapsed: number): void {
  shadow(ctx, x + 31, y, 34);
  ctx.save();
  ctx.translate(Math.round(x), y);
  const rect = (colour: string, left: number, top: number, w: number, h: number) => {
    ctx.fillStyle = colour;
    ctx.fillRect(left, top, w, h);
  };
  for (let i = 0; i < 4; i++) {
    const drift = (elapsed / 14 + i * 8) % 30;
    rect(i % 2 ? '#acb879' : '#c0c38c', -6 - Math.floor(drift), -4 - i * 3, 6, 2);
  }
  rect('#263b34', 0, -24, 67, 19);
  rect('#263b34', 30, -39, 23, 19);
  rect('#263b34', 51, -34, 7, 14);
  rect('#d6a14d', 31, -37, 20, 15);
  rect('#719b9f', 35, -34, 15, 9);
  rect('#9fbfc0', 35, -34, 3, 9);
  rect('#c18540', 2, -20, 63, 12);
  rect('#eac368', 2, -22, 62, 3);
  rect('#ffe2a0', 61, -19, 5, 4);
  rect('#e48c6d', 1, -18, 4, 3);
  for (const left of [11, 52]) {
    rect('#29332d', left - 4, -12, 11, 4);
    rect('#29332d', left - 6, -9, 15, 6);
    rect('#29332d', left - 4, -3, 11, 3);
    rect('#a1a191', left - 2, -8, 7, 5);
    rect('#dad0b5', left + (Math.floor(elapsed / 55) % 2 ? 0 : 2), -7, 2, 3);
  }
  ctx.restore();
}

function reboundWall(ctx: CanvasRenderingContext2D, { x, y }: Mark): void {
  shadow(ctx, x + 21, y, 27);
  ctx.fillStyle = '#39483e';
  ctx.fillRect(x, y - 58, 45, 56);
  ctx.fillStyle = '#adab8d';
  ctx.fillRect(x + 3, y - 54, 41, 48);
  ctx.fillStyle = '#777d69';
  for (let row = 0; row < 5; row++) {
    ctx.fillRect(x + 3, y - 47 + 9 * row, 41, 1);
    ctx.fillRect(x + 15 + (row % 2) * 10, y - 54 + 9 * row, 1, 8);
  }
  ctx.fillStyle = '#e6d6a5';
  ctx.fillRect(x, y - 58, 45, 4);
}


// Five facilities use their own backgrounds and motions. Each draws the selected
// actors in pick order so the name tags follow their sprites throughout.
function milkCrateMaxOut(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  room(ctx, '#485652', '#626a63', '#354743');
  for (const x of [27, 320]) {
    rect(ctx, '#262f2c', x, 24, 38, 25);
    rect(ctx, '#839183', x + 3, 27, 32, 19);
    rect(ctx, '#b8c4aa', x + 5, 29, 4, 17);
  }
  actors.forEach((paint, index) => {
    const x = station(index, actors.length);
    const t = elapsed - index * 110;
    const up = smooth((t - 300) / 460) * (1 - smooth((t - 1040) / 510));
    const y = 103;
    rect(ctx, '#283f39', x - 33, y - 4, 68, 14);
    const pose = up > 0.47 ? 'pass' : t > 1500 ? 'idle' : 'dummyHalf';
    paint({ x: x - 6, y }, 1, pose, up > 0.47 ? 140 : Math.max(0, t - 130), Math.round(4 - up * 4));
    const top = y - 17 - Math.round(up * 21);
    rect(ctx, '#263732', x + 7, top - 1, 26, 18);
    rect(ctx, '#bd7144', x + 8, top, 24, 16);
    rect(ctx, '#ecaa63', x + 8, top, 24, 3);
    rect(ctx, '#724931', x + 15, top + 4, 10, 3);
    for (let bar = 0; bar < 4; bar++) rect(ctx, '#85523a', x + 11 + bar * 5, top + 9, 2, 5);
  });
}

const STAIR_LEFT = 20;
const STAIR_TREAD = 25;
const STAIR_RISE = 5;
const stairHeight = (step: number): number => 110 - step * STAIR_RISE;

function stairwellOfRegret(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  room(ctx, '#6a7374', '#879091', '#455452');
  rect(ctx, '#9ba3a0', 25, 13, 51, 35);
  rect(ctx, '#bad3cc', 29, 17, 43, 27);
  rect(ctx, '#899f9d', 49, 17, 3, 27);
  ctx.strokeStyle = '#444e50';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(STAIR_LEFT, 86);
  ctx.lineTo(WIDTH - 7, 16);
  ctx.stroke();
  for (let step = 0; step < 15; step++) {
    const x = STAIR_LEFT + step * STAIR_TREAD;
    const y = stairHeight(step);
    if (step % 2 === 0) rect(ctx, '#505a5d', x + 2, y - 25, 3, 25);
    rect(ctx, '#555f60', x, y, STAIR_TREAD, HEIGHT - y);
    rect(ctx, '#afb8b2', x, y, STAIR_TREAD, 2);
    rect(ctx, '#737e7d', x, y + 2, STAIR_TREAD, 3);
  }
  actors.forEach((paint, index) => {
    const movement = Math.min(1, elapsed / (1510 + index * 125));
    const x = 54 + index * 68 + Math.round(movement * 92);
    const y = stairHeight(Math.floor((x - STAIR_LEFT) / STAIR_TREAD));
    if (movement < 1) paint({ x, y }, 1, 'run', elapsed + index * 90);
    else paint({ x, y }, 1, 'dummyHalf', 0, Math.round(Math.sin(elapsed / 150) * 2));
  });
}

function pauseItThereGaz(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  room(ctx, '#3a4555', '#525564', '#303942');
  const paused = elapsed >= 750;
  // The dots advance up the field, then Gaz points out the gap when playback freezes.
  rect(ctx, '#222d39', 105, 9, 166, 65);
  rect(ctx, '#6d9987', 110, 14, 156, 54);
  rect(ctx, '#8fba9c', 112, 16, 152, 50);
  for (const x of [124, 153, 182, 211, 240]) rect(ctx, '#d8e4ba', x, 17, 1, 48);
  const drive = 18 * smooth(elapsed / 750);
  for (let index = 0; index < 4; index++) {
    rect(ctx, '#294657', 131 + 12 * index + drive, 45 - 6 * (index % 2), 6, 6);
    rect(ctx, '#edbf76', 213 + 10 * index - drive / 2, 27 + 7 * (index % 2), 6, 6);
  }
  if (paused) {
    const highlight = 19 + Math.sin((elapsed - 750) / 150) * 3;
    ctx.strokeStyle = '#fff1b7';
    ctx.lineWidth = 2;
    ctx.strokeRect(212 - highlight / 2, 40 - highlight / 2, highlight, highlight);
    rect(ctx, '#32463f', 246, 52, 15, 13);
    rect(ctx, '#fff1b7', 249, 54, 2, 8);
    rect(ctx, '#fff1b7', 254, 54, 2, 8);
  }
  // Gaz stands beside the screen so the selected players keep the foreground.
  const pointer = smooth((elapsed - 690) / 290);
  rect(ctx, '#d8b193', 298, 36, 13, 13);
  rect(ctx, '#26343f', 296, 34, 15, 5);
  rect(ctx, '#d4ab74', 296, 49, 18, 18);
  rect(ctx, '#26343f', 297, 67, 6, 19);
  rect(ctx, '#26343f', 307, 67, 6, 19);
  ctx.strokeStyle = '#d8b193';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(298, 53);
  ctx.lineTo(295 - 21 * pointer, 65 - 24 * pointer);
  ctx.stroke();
  actors.forEach((paint, index) => {
    const x = station(index, actors.length);
    rect(ctx, '#27343e', x - 17, 99, 34, 8);
    rect(ctx, '#604b44', x - 16, 97, 32, 5);
    const nod = paused && Math.floor((elapsed - 750 + index * 190) / 200) === 3 ? 3 : 0;
    paint({ x, y: 109 }, x < WIDTH / 2 ? 1 : -1, 'idle', elapsed + index * 103, nod);
  });
}

function puntItPastTheBins(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  paddock(ctx);
  for (const [x, colour] of [[277, '#4c6757'], [313, '#556279'], [349, '#7c6353']] as const) {
    rect(ctx, '#34453b', x, 74, 23, 28);
    rect(ctx, colour, x + 2, 75, 20, 24);
    rect(ctx, '#b0b495', x - 2, 72, 27, 4);
    rect(ctx, '#2f3b38', x + 3, 99, 5, 5);
    rect(ctx, '#2f3b38', x + 16, 99, 5, 5);
  }
  actors.forEach((paint, index) => {
    const x = 55 + index * 83;
    const t = elapsed - (120 + index * 235);
    const y = 105 - (index % 2) * 9;
    const flight = Math.max(0, (t - 145) / 1060);
    paint({ x, y }, 1, t >= 0 && t < 540 ? 'kick' : 'idle', t >= 0 && t < 540 ? t : elapsed);
    if (flight <= 1) {
      const px = x + 19 + (WIDTH + 14 - x - 19) * flight;
      const py = y - 14 - 68 * Math.sin(Math.PI * flight) - 23 * flight;
      ball(ctx, px, py, -0.42 + flight * 8);
    }
  });
}

function iceBaths(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  room(ctx, '#52757b', '#779195', '#405c65');
  for (let y = 17; y < 75; y += 13) rect(ctx, '#608189', 0, y, WIDTH, 1);
  for (let x = 10; x < WIDTH; x += 24) rect(ctx, '#608189', x, 10, 1, 61);
  actors.forEach((paint, index) => {
    const x = station(index, actors.length);
    const t = elapsed - 100 * index;
    const y = 108;
    rect(ctx, '#344e59', x - 34, y - 28, 68, 32);
    rect(ctx, '#67b1b7', x - 30, y - 25, 60, 20);
    rect(ctx, '#b4e0db', x - 30, y - 24, 60, 2);
    const submerge = smooth((t - 345) / 150);
    const hop = Math.sin(Math.PI * clamp((t - 160) / 225)) * 6;
    const shiver = submerge * Math.sin(t / 36) * (1 - smooth((t - 700) / 600)) * 3;
    // As the actor sinks, the tub hides anything that would pass below its base.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 34, 0, 68, y + 4);
    ctx.clip();
    paint({ x, y }, index % 2 ? -1 : 1, submerge > 0.75 ? 'catch' : 'idle',
      submerge > 0.75 ? Math.max(0, t - 480) : elapsed, Math.round(submerge * 18 - hop + shiver));
    ctx.restore();
    rect(ctx, '#87bcc1', x - 34, y - 13, 68, 4);
    rect(ctx, '#44858f', x - 32, y - 9, 64, 13);
    rect(ctx, '#2f6573', x - 32, y + 2, 64, 2);
    const splash = (t - 410) / 380;
    if (splash >= 0 && splash < 1) {
      for (let droplet = 0; droplet < 8; droplet++) {
        const spread = droplet - 3.5;
        const rise = Math.sin(Math.PI * splash) * (12 + (droplet % 3) * 7);
        const px = x + spread * (5 + splash * 5);
        const py = y - 16 - rise;
        rect(ctx, droplet % 2 ? '#d7f2e8' : '#a3dcdf', Math.round(px), Math.round(py), 3, 2);
      }
    }
  });
}

function room(ctx: CanvasRenderingContext2D, wall: string, floor: string, beam: string): void {
  rect(ctx, wall, 0, 0, WIDTH, 72);
  rect(ctx, floor, 0, 72, WIDTH, HEIGHT - 72);
  rect(ctx, beam, 0, 69, WIDTH, 4);
  rect(ctx, beam, 0, 124, WIDTH, 1);
  for (const x of [12, 88, 296, 372]) rect(ctx, beam, x, 0, 3, 69);
}

function station(index: number, count: number): number {
  return WIDTH / 2 + (index - (count - 1) / 2) * 100;
}

function rect(ctx: CanvasRenderingContext2D, colour: string, x: number, y: number, width: number, height: number): void {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, width, height);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smooth(value: number): number {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}
