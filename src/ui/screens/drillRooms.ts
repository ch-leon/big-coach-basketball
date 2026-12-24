import { buildKit } from '../../art/match/kit';
import { plainAppearance } from '../../art/prototype/player';
import { createDrillSceneActor, type SceneActor } from './drillActor';
import { frame, lerp, smooth, station } from './drillBeats';
import { rect, room, shadow } from './drillSet';

const gazLook = plainAppearance('coach-gaz-video');
const gazKit = buildKit(0xb06c34, 0xf8cf75, 'sleeves');
const coaches = new WeakMap<CanvasRenderingContext2D, SceneActor>();

/** A back-door cut. Pause the film, trace the gap, then let the cutter through to the ring. */
function replay(ctx: CanvasRenderingContext2D, t: number): void {
  const r = (c: string, x: number, y: number, w: number, h: number) => rect(ctx, c, x, y, w, h);
  r('#16253a', 74, 5, 197, 71);
  r('#344a60', 76, 7, 193, 67);
  r('#101e35', 78, 8, 189, 63);
  // Half a court from above, its ring at the right.
  r('#c58d50', 81, 11, 183, 57);
  for (let y = 15; y < 68; y += 5) r('#b57e44', 81, y, 183, 1);
  r('#a8423a', 214, 28, 48, 23);
  for (const [x, y, w, h] of [[83, 12, 180, 1], [83, 66, 180, 1], [83, 12, 1, 55], [262, 12, 1, 55], [214, 28, 48, 1], [214, 50, 48, 1], [214, 28, 1, 23]] as const) r('#f3e6c6', x, y, w, h);
  for (let y = 16; y < 63; y++) r('#f3e6c6', 238 - Math.sqrt(Math.max(0, 1 - ((y - 39) / 24) ** 2)) * 52, y, 1, 1);
  r('#f3eedd', 256, 34, 1, 11);
  r('#ef5a2a', 251, 37, 5, 5);
  r('#a8423a', 252, 38, 3, 3);
  const paused = t >= 890 && t < 2240;
  const play = Math.min(890, t) + Math.max(0, t - 2240);
  const run = smooth(play / 890);
  const breakaway = smooth((play - 890) / 940);
  const shirt = (x: number, y: number, home: boolean) => {
    const foot = Math.floor(play / 105 + y) % 2;
    r('#8a5c30', x - 4, y + 2, 9, 2);
    r('#24283a', x - 2, y + foot, 1, 3);
    r('#24283a', x + 1, y - foot, 1, 3);
    r('#243145', x - 3, y - 4, 6, 5);
    r(home ? '#5483da' : '#f77d4e', x - 3, y - 4, 6, 3);
    r(home ? '#f4e7b4' : '#982f37', x - 2, y - 3, 4, 1);
    r('#352638', x - 2, y - 7, 4, 3);
    r('#ecc28b', x - 1, y - 6, 3, 2);
  };
  const runner = 119 + run * 48 + breakaway * 78;
  for (const y of [27, 44, 57]) shirt(202 + y / 4 - 18 * run + breakaway * 23, y + run * 3, false);
  shirt(105 + run * 47 + breakaway * 25, 53, true);
  shirt(119 + run * 58 + breakaway * 19, 40, true);
  shirt(runner, 24 + breakaway * 15, true);
  const pass = smooth((play - 890) / 250);
  const bx = lerp(123 + run * 57, runner + 3, pass), by = lerp(37, 21 + breakaway * 15, pass);
  r('#7a3a12', bx, by, 4, 4);
  r('#ff8a2e', bx, by, 3, 3);
  if (paused) {
    r('#14243b', 251, 54, 10, 9);
    for (const x of [253, 257]) r('#f8eabb', x, 56, 2, 5);
    const draw = smooth((t - 1190) / 485);
    const at = (p: number) => ({ x: 172 + 70 * p, y: 24 + 14 * p - Math.sin(p * Math.PI) * 9 });
    for (let i = 0; i <= draw * 35; i++) {
      const p = at(i / 35);
      r('#5b3a1c', p.x, p.y + 1, 2, 2);
      r('#ffef6b', p.x, p.y, 2, 2);
    }
    if (draw === 1) for (let i = 0; i < 5; i++) {
      r('#ffef6b', 242 - i, 38 - i, 2, 2);
      r('#ffef6b', 242 - i, 38 + Math.floor(i / 3), 2, 2);
    }
    const tip = at(draw);
    if (draw > 0) r('#ff5a3c', tip.x, tip.y - 1, 3, 3);
  }
  r('#ecad55', 81, 69, Math.round(play / 1950 * 183), 1);
  r('#aab6bb', 166, 72, 11, 1);
}

export function pauseItThereGaz(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], t: number): void {
  room(ctx, '#384662', '#42485a', '#202e43', '#51607a');
  for (const x of [32, 338]) {
    rect(ctx, '#233449', x, 18, 17, 33);
    for (const y of [26, 41]) {
      rect(ctx, '#111f32', x + 3, y - 5, 11, 11);
      rect(ctx, '#526078', x + 5, y - 3, 7, 7);
      rect(ctx, '#1b263c', x + 7, y - 1, 3, 3);
    }
  }
  replay(ctx, t);
  let gaz = coaches.get(ctx);
  if (!gaz) {
    gaz = createDrillSceneActor(ctx, gazLook, gazKit);
    coaches.set(ctx, gaz);
  }
  const point = smooth((t - 920) / 240) * (1 - smooth((t - 2110) / 220));
  gaz({ x: 300 - point * 7, y: 87 }, -1, 'point', frame(point));
  actors.forEach((paint, i) => {
    // Stand in a shallow arc below the screen. Each player nods once as Gaz draws the run.
    const x = station(i, actors.length, actors.length > 3 ? 62 : 95) - 42;
    const y = x < 74 ? 119 : 127;
    const nod = smooth((t - 1510 - i * 175) / 250) * (1 - smooth((t - 1820 - i * 175) / 275));
    paint({ x, y }, x < 174 ? 1 : -1, 'watch', frame(nod));
  });
}

function bathHouse(ctx: CanvasRenderingContext2D): void {
  room(ctx, '#648b94', '#436879', '#314d61', '#9cbab7');
  for (let y = 12; y < 70; y += 12) {
    rect(ctx, '#537887', 0, y + 10, 384, 1);
    for (let x = 0; x < 384; x += 24) {
      rect(ctx, '#577c86', x, y, 1, 11);
      rect(ctx, '#7b9da1', x + 1, y, 21, 1);
    }
  }
  for (const x of [26, 338]) {
    rect(ctx, '#325265', x + 2, 11, 5, 44);
    rect(ctx, '#97b6be', x + 3, 11, 2, 42);
    rect(ctx, '#2c4b5b', x, 23, 21, 6);
    rect(ctx, '#b5c9c5', x + 1, 23, 19, 2);
    rect(ctx, '#29475a', x + 12, 27, 12, 5);
    rect(ctx, '#acd1ce', x + 14, 27, 8, 2);
    rect(ctx, '#344b5c', x, 49, 11, 5);
    rect(ctx, '#d47150', x + 1, 48, 8, 3);
  }
  for (const x of [93, 244]) {
    rect(ctx, '#294958', x, 18, 47, 5);
    rect(ctx, '#b1c7c2', x, 18, 47, 2);
    for (const dx of [6, 25]) {
      rect(ctx, '#496c7e', x + dx + 1, 21, 16, 29);
      rect(ctx, dx === 6 ? '#dde5cd' : '#548597', x + dx, 17, 15, 30);
      rect(ctx, dx === 6 ? '#abc4bb' : '#416778', x + dx + 9, 19, 5, 28);
      rect(ctx, dx === 6 ? '#568599' : '#adccc9', x + dx, 41, 15, 2);
    }
  }
}

function splash(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  for (let i = 0; i < 12; i++) {
    const age = (time - 17 * (i % 6)) / (400 + (i * 61) % 350);
    if (age < 0 || age > 1) continue;
    const dx = (i % 2 ? 1 : -1) * (12 + (17 + i % 5 * 4) * age);
    const dy = (24 + (i * 19) % 33) * 4 * age * (age - 1);
    rect(ctx, '#51b8da', x + dx, y + dy, 4, 5);
    rect(ctx, '#cdfff4', x + dx, y + dy, 3, 3);
    rect(ctx, '#b1ede9', x + dx * .91, y + dy * .76, 2, 2);
  }
}

export function iceBaths(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  bathHouse(ctx);
  // Four or five baths stand in two rows, the back one first.
  const crowd = actors.length > 3;
  const back = (i: number) => crowd && i % 2 === 1;
  const baths = actors.map((paint, i) => ({ paint, i })).sort((a, b) => Number(back(b.i)) - Number(back(a.i)));
  baths.forEach(({ paint, i }) => {
    ctx.save();
    ctx.translate(0, back(i) ? -14 : crowd ? 5 : 0);
    const x = station(i, actors.length, crowd ? 296 / (actors.length - 1) : 114);
    const t = elapsed - i * 185;
    const entry = smooth((t - 280) / 440);
    const plunge = smooth((t - 560) / 210);
    const surface = smooth((t - 830) / 360);
    const shiver = surface * (1 - smooth((t - 2320) / 420));
    const shake = Math.round(shiver * Math.sin(t / 33) * 1.7);
    const wave = Math.sin((t - 710) / 52) * plunge * (1 - smooth((t - 860) / 900));
    const lip = Math.round(96 + wave * 2);
    shadow(ctx, x, 123, 44);
    rect(ctx, '#1f3f54', x - 41, 82, 82, 34);
    rect(ctx, '#a3cad3', x - 39, 83, 78, 18);
    rect(ctx, '#497b94', x - 36, 85, 72, 15);
    rect(ctx, '#429bc4', x - 36, 88, 72, 12);
    // The hop starts behind the bath. Keep the whole lower body behind the front wall.
    const hop = Math.sin(Math.PI * entry) * 24;
    const depth = plunge * 17 - surface * 21;
    const bodyX = x + (i % 2 ? 1 : -1) * 22 * (1 - entry) + shake;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 47, 0, 94, lip + 2);
    ctx.clip();
    const pose = t < 275 ? 'idle' : 'bath';
    const brace = smooth((t - 530) / 210) * (1 - .82 * surface) + .66 * smooth((t - 1550) / 280);
    paint({ x: bodyX, y: 115 }, i % 2 ? -1 : 1, pose, pose === 'idle' ? 0 : frame(brace),
      depth - hop + Math.abs(shake), false);
    ctx.restore();
    rect(ctx, '#6bd0e1', x - 39, lip, 78, 6);
    for (let k = 0; k < 7; k++) {
      const px = x - 34 + k * 10 + Math.round(2 * Math.sin(t / 300 + k));
      const py = lip - (k % 3) + Math.round(wave * Math.sin(k) * 3);
      rect(ctx, '#89cce0', px, py, 6, 5);
      rect(ctx, '#e1ffef', px, py, 5, 3);
      rect(ctx, '#b3eced', px + 1, py + 3, 3, 1);
    }
    // Rolled rim, ribbed steel, foot ring and a little enamel snowflake badge.
    rect(ctx, '#1c374b', x - 40, 100, 80, 22);
    rect(ctx, '#42697e', x - 38, 102, 76, 17);
    rect(ctx, '#6591a2', x - 33, 103, 64, 15);
    for (let k = -30; k <= 30; k += 6) rect(ctx, '#8fb4bc', x + k, 103, 2, 14);
    rect(ctx, '#284457', x - 42, 98, 84, 5);
    rect(ctx, '#c2dcdb', x - 41, 98, 82, 2);
    rect(ctx, '#8caeb6', x - 37, 118, 74, 2);
    rect(ctx, '#24475f', x - 8, 104, 17, 13);
    rect(ctx, '#64bad4', x - 6, 105, 13, 11);
    for (let j = -4; j <= 4; j++) {
      rect(ctx, '#eeffed', x, 110 + j, 1, 1);
      rect(ctx, '#eeffed', x + j, 110 + Math.round(j / 2), 1, 1);
      rect(ctx, '#eeffed', x + j, 110 - Math.round(j / 2), 1, 1);
    }
    splash(ctx, x, lip, t - 640);
    const breath = (t - 1830) / 780;
    if (breath > 0 && breath < 1) {
      const dx = (i % 2 ? -1 : 1) * (15 + 18 * breath);
      ctx.save();
      ctx.globalAlpha = Math.sin(breath * Math.PI) * .8;
      rect(ctx, '#d8f9f6', x + dx - 5, 79 - 15 * breath, 11, 5);
      rect(ctx, '#d8f9f6', x + dx - 2, 77 - 15 * breath, 5, 8);
      ctx.restore();
    }
    ctx.restore();
  });
}
