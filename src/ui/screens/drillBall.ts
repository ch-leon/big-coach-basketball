import { ballPixels } from '../../art/prototype/player';
import type { Facing, Mark, SceneActor } from './drillActor';
import { clamp, dust, frame, lerp, smooth, station } from './drillBeats';
import { paddock, rect, shadow, DRILL_SCENE_WIDTH as WIDTH } from './drillSet';

const BALL_PIXELS = ballPixels();
const balls = new WeakMap<CanvasRenderingContext2D, HTMLCanvasElement>();
const FULL_TURN = Math.PI * 2;

function ball(ctx: CanvasRenderingContext2D, { x, y }: Mark, angle: number, squash = 0): void {
  let image = balls.get(ctx);
  if (!image) {
    image = ctx.canvas.ownerDocument.createElement('canvas');
    image.width = BALL_PIXELS.w;
    image.height = BALL_PIXELS.h;
    const painter = image.getContext('2d')!;
    const pixels = painter.createImageData(image.width, image.height);
    pixels.data.set(BALL_PIXELS.data);
    painter.putImageData(pixels, 0, 0);
    balls.set(ctx, image);
  }
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(1 - squash, 1 + squash / 2);
  ctx.rotate(angle);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, -6, -4, 12, 9);
  ctx.restore();
}

function onArc(from: Mark, to: Mark, progress: number, height: number): Mark {
  return { x: lerp(from.x, to.x, progress), y: lerp(from.y, to.y, progress) - 4 * height * progress * (1 - progress) };
}

function impact(ctx: CanvasRenderingContext2D, mark: Mark, time: number, direction: Facing): void {
  const p = time / 124;
  if (p < 0 || p >= 1) return;
  for (let i = 0; i < 5; i++) {
    rect(ctx, p < .57 ? '#f4e2a0' : '#d7d399a6', mark.x + direction * (4 + p * (7 + i)),
      mark.y + (i - 2) * (2 + 3 * p) - 2 * p, i % 2 + 1, 1);
  }
}

const TARGET: Mark = { x: 309, y: 77 };

function reboundWall(ctx: CanvasRenderingContext2D, hitAge: number): void {
  const x = TARGET.x - 26;
  const y = TARGET.y + 37;
  const r = (color: string, left: number, top: number, w: number, h: number) => rect(ctx, color, x + left, y + top, w, h);
  shadow(ctx, x + 37, y, 41);
  r('#3d4844', 0, -65, 70, 64);
  r('#626d64', 53, -63, 15, 60);
  r('#727e72', 54, -62, 3, 37);
  r('#a4ab93', 2, -61, 51, 57);
  r('#929b86', 3, -33, 48, 27);
  for (let row = 0; row < 6; row++) {
    const t = -60 + row * 9;
    r('#7f8a79', 2, t + 8, 66, 1);
    r('#b9bca0', 3, t + 9, 48, 1);
    for (let col = 0; col < 3; col++) {
      const seam = 8 + col * 16 + row % 2 * 7;
      if (seam < 52) r('#828d79', seam, t, 1, 8);
      r('#b8bda235', 5 + col * 15 + row % 3, t + 2 + col % 2, 6, 2);
    }
  }
  r('#45574b', 1, -6, 68, 4);
  r('#788573', 3, -7, 50, 2);
  r('#5b6d5f', 0, -66, 71, 5);
  r('#d2c6a4', 3, -68, 65, 3);
  r('#a8ac91', 2, -65, 51, 2);
  r('#8b9683', 54, -65, 15, 3);
  r('#c5ba99', 1, -55, 2, 23);
  r('#c3c3a5', 46, -27, 4, 1);
  r('#667663', 7, -15, 5, 1);
  r('#abb296', 42, -14, 7, 2);

  // Faded, stepped rings painted over the brick joints.
  const fresh = hitAge >= 0 && hitAge < 72;
  for (let row = -13; row <= 13; row++) {
    const outer = Math.round(Math.sqrt(14 ** 2 - row ** 2));
    const inner = Math.round(Math.sqrt(Math.max(0, 10 ** 2 - row ** 2)));
    r('#d8caa5', 26 - outer, -37 + row, 2 * outer + 1, 1);
    if (inner > 0) r(fresh ? '#bb7551' : '#9e5e4a', 26 - inner, -37 + row, 2 * inner + 1, 1);
  }
  r('#ead0a2', 21, -39, 11, 5);
  r('#ead0a2', 24, -42, 5, 11);
  r('#a4ab93', 17, -43, 2, 1);
  r('#9a9f89', 30, -27, 3, 1);
  r('#707b68', 13, -24, 2, 1);
}

const HELD_ANGLE = -.25;
const RELEASE_ANGLE = .3;
// The two compact poses share a prop centre three canvas pixels in front of the shirt.
const CHEST_OFFSET = 3;

function passReady(paint: SceneActor, mark: Mark, facing: Facing, progress: number): Mark {
  const lean = smooth(progress);
  const base = { x: mark.x + facing * lerp(-CHEST_OFFSET, 5, lean), y: mark.y };
  return paint(base, facing, 'pass', frame(lean)) ?? { x: base.x + facing * lerp(CHEST_OFFSET, 17, lean), y: base.y - 20 };
}

function receiving(paint: SceneActor, mark: Mark, facing: Facing, reach: number, gather: number): Mark {
  const base = { x: mark.x + facing * (4 * reach * (1 - gather) - CHEST_OFFSET * gather), y: mark.y };
  return paint(base, facing, 'catch', frame(1 - reach * (1 - gather)))
    ?? { x: base.x + facing * lerp(CHEST_OFFSET, 16, reach * (1 - gather)), y: base.y - 20 };
}

function soloPass(ctx: CanvasRenderingContext2D, paint: SceneActor, elapsed: number): void {
  const beat = 755;
  const time = elapsed - Math.min(3, Math.floor(elapsed / beat)) * beat;
  const release = 143;
  const ricochet = 384;
  const catchTime = 601;
  const mark = { x: 98, y: 111 };
  const hitAge = time - ricochet;
  reboundWall(ctx, hitAge);
  if (time < ricochet) {
    const windup = clamp(time / release);
    const start = passReady(paint, mark, 1, windup);
    const flight = clamp((time - release) / (ricochet - release));
    ball(ctx, onArc(start, TARGET, flight, 18), lerp(lerp(HELD_ANGLE, RELEASE_ANGLE, windup), .65 + FULL_TURN, flight));
    return;
  }
  const gather = smooth((time - catchTime) / (beat - catchTime));
  const end = receiving(paint, mark, 1, smooth(hitAge / 126), gather);
  const flight = clamp(hitAge / (catchTime - ricochet));
  impact(ctx, TARGET, hitAge, -1);
  ball(ctx, onArc(TARGET, end, flight, 12), lerp(.65, HELD_ANGLE - FULL_TURN, flight), .15 * (1 - smooth(hitAge / 42)));
}

export function hotPotato(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  paddock(ctx);
  if (actors.length === 0) return;
  if (actors.length === 1) {
    soloPass(ctx, actors[0]!, elapsed);
    return;
  }

  const pair = actors.length === 2;
  const route = pair ? [0, 1, 0, 1, 0, 1, 0] : [0, 1, 2, 1, 0, 1, 2, 1];
  const beat = pair ? 489 : 437;
  const release = 131;
  const arrival = pair ? 364 : 314;
  const leg = Math.min(route.length - 2, Math.floor(elapsed / beat));
  const time = elapsed - leg * beat;
  const from = route[leg]!;
  const to = route[leg + 1]!;
  const direction: Facing = from < to ? 1 : -1;
  const windup = clamp(time / release);
  const flight = clamp((time - release) / (arrival - release));
  const gather = smooth((time - arrival) / (beat - arrival));
  const follow = smooth((time - arrival) / 102);
  const reach = smooth((time - 62) / (arrival - 152));
  let start: Mark = { x: 0, y: 0 };
  let end = start;
  actors.forEach((paint, i) => {
    const mark = { x: station(i, actors.length, pair ? 174 : 110), y: i % 2 ? 117 : 107 };
    if (i === from && time < arrival) {
      start = passReady(paint, mark, direction, windup);
    } else if (i === from && follow < 1) {
      paint({ x: mark.x + direction * 5 * (1 - follow), y: mark.y }, direction, 'pass', frame(1 - follow));
    } else if (i === to) {
      end = receiving(paint, mark, direction === 1 ? -1 : 1, reach, gather);
    } else {
      paint(mark, i <= from ? 1 : -1, 'idle', Math.floor(elapsed / 240 + i) % 2);
    }
  });
  if (flight === 1) {
    ball(ctx, end, HELD_ANGLE);
  } else {
    const spin = lerp(lerp(HELD_ANGLE, RELEASE_ANGLE * direction, windup), HELD_ANGLE + FULL_TURN * direction, flight);
    ball(ctx, onArc(start, end, flight, pair ? 11 : 7), spin);
  }
}

interface WheelieBin {
  x: number;
  y: number;
  front: string;
  side: string;
  ribs: string;
  lid: string;
  gloss: string;
}

const BINS: readonly WheelieBin[] = [
  { x: 266, y: 110, front: '#465f51', side: '#344e44', ribs: '#638274', lid: '#cfa250', gloss: '#edd084' },
  { x: 303, y: 113, front: '#496879', side: '#354e61', ribs: '#6c8f9a', lid: '#6fa5b4', gloss: '#aed2d3' },
  { x: 341, y: 108, front: '#665c52', side: '#514941', ribs: '#877762', lid: '#b36250', gloss: '#d79570' },
];

function wheelieBin(ctx: CanvasRenderingContext2D, bin: WheelieBin, age: number): void {
  const hit = age >= 0 ? 1 - smooth(age / 400) : 0;
  const sway = Math.sin(age / 37) * hit * 3.2;
  const flap = Math.round(Math.max(0, Math.sin(age / 28)) * hit * 5);
  const { x, y } = bin;
  const r = (color: string, left: number, top: number, w: number, h: number) =>
    rect(ctx, color, x + left + sway * (-top / 46), y + top, w, h);
  shadow(ctx, x + 15, y + 1, 20);
  for (const wheel of [5, 23]) {
    r('#253739', wheel - 2, -8, 8, 8);
    r('#253739', wheel - 1, -9, 6, 10);
    r('#4d5b57', wheel, -6, 4, 4);
    r('#808882', wheel + 1, -5, 2, 2);
  }
  r('#243b39', 4, -39, 27, 17);
  r('#243b39', 5, -23, 25, 12);
  r('#243b39', 6, -12, 23, 6);
  r(bin.side, 8, -37, 21, 26);
  r(bin.side, 9, -12, 18, 4);
  r(bin.front, 6, -37, 17, 18);
  r(bin.front, 7, -20, 16, 9);
  r(bin.front, 8, -12, 15, 4);
  r(bin.ribs, 7, -35, 2, 13);
  r(bin.ribs, 8, -21, 2, 8);
  r(bin.ribs, 10, -11, 10, 1);
  r('#283d385e', 19, -34, 2, 26);
  r('#b5b8a5', 11, -30, 7, 8);
  r(bin.front, 13, -29, 3, 6);
  r(bin.front, 12, -27, 5, 2);
  r('#d8d2b1', 12, -25, 1, 1);
  r('#d1c5a86b', 17, -15, 2, 1);
  r('#263c3a', 2, -40, 31, 4);
  r('#243735', 26, -43, 7, 3);
  r('#63746a', 28, -43, 5, 1);

  // The hinge stays against the back of the cart while the front lip hops.
  r('#293b38', 1, -44 - flap, 11, 5 + flap);
  r('#293b38', 12, -45 - Math.round(flap / 2), 13, 6 + Math.round(flap / 2));
  r('#293b38', 25, -43, 6, 4);
  r(bin.lid, 2, -44 - flap, 10, 4);
  r(bin.lid, 12, -45 - Math.round(flap / 2), 13, 5);
  r(bin.lid, 25, -43, 5, 3);
  r(bin.gloss, 3, -44 - flap, 9, 1);
  r(bin.gloss, 12, -45 - Math.round(flap / 2), 13, 1);
  r('#4b504a88', 9, -41 - flap, 3, 1);
  r('#4b504a88', 12, -41 - Math.round(flap / 2), 6, 1);
}

const DROP_AT = 334;
const STRIKE_AT = 474;
const SKIM: Mark = { x: 305, y: 64 };
const KICK_ANGLE = 1.19;

function kickFlight(origin: Mark, time: number, skim: boolean, index: number): { mark: Mark; spin: number; hitAge: number } {
  const speed = .42;
  const hitAge = time - (SKIM.x - origin.x) / speed;
  if (skim && hitAge >= 0) {
    return { mark: { x: SKIM.x + hitAge * .35, y: SKIM.y - hitAge * .31 + hitAge ** 2 * .00125 },
      spin: KICK_ANGLE + (time - hitAge) * .019 - hitAge * .022, hitAge };
  }
  const end = skim ? SKIM : { x: WIDTH + 10, y: 64 + index * 4 };
  const progress = clamp(time * speed / (end.x - origin.x));
  return { mark: onArc(origin, end, progress, skim ? 52 : 66 - 8 * index),
    spin: KICK_ANGLE + time * .019, hitAge: -1 };
}

export function puntItPastTheBins(ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number): void {
  paddock(ctx);
  const solo = actors.length === 1;
  const chase = actors.length <= 2 ? elapsed - (solo ? 1280 : 2180) : -1;
  const chaseDuration = solo ? 1430 : 850;
  const kicks = actors.map((paint, index) => {
    const time = elapsed - 100 - index * 896;
    const runUp = 13 * smooth((time - 72) / 250);
    const recovery = 5 * smooth((time - STRIKE_AT - 78) / 245);
    const pursuit = smooth(chase / chaseDuration) * (solo ? 108 : 94 - 11 * index);
    const x = solo ? 105 : 41 + index * 83;
    const y = solo ? 114 : [110, 123, 112][index]!;
    const mark = { x: x + runUp + recovery + pursuit, y };
    const contact = { x: x + 28, y: y - 9 };
    const skim = solo || index === 1;
    const launch = time - STRIKE_AT;
    const flight = launch >= 0 ? kickFlight(contact, launch, skim, index) : undefined;
    return { paint, mark, contact, time, launch, flight };
  });

  const hitAge = kicks.find(kick => kick.flight && kick.flight.hitAge >= 0)?.flight?.hitAge ?? -1;
  BINS.forEach((bin, i) => wheelieBin(ctx, bin, i === 1 ? hitAge : -1));
  impact(ctx, { x: SKIM.x + 6, y: SKIM.y + 2 }, hitAge, 1);

  // Paint the players in depth order, including the held or dropped ball in their own lane.
  kicks.sort((a, b) => a.mark.y - b.mark.y).forEach(({ paint, mark, contact, time, launch, flight }) => {
    if (chase >= 0 && chase < chaseDuration) {
      const stride = Math.floor(chase / 77) % 6;
      paint(mark, 1, 'run', stride, stride === 2 || stride === 5 ? -1 : 0);
      return;
    }
    const beat = time < 137 ? 0 : time < DROP_AT ? 1 : launch < 0 ? 2 : launch < 87 ? 3 : launch < 208 ? 4 : 5;
    if (launch >= 0 && launch < 145) dust(ctx, mark.x + 5, mark.y + 1, launch, 3);
    const anchor = launch > 465 ? paint(mark, 1, 'idle', 0) : paint(mark, 1, 'kick', beat);
    if (!flight) {
      const hold = anchor ?? { x: mark.x + 10, y: mark.y - 25 };
      const fall = clamp((time - DROP_AT) / (STRIKE_AT - DROP_AT));
      ball(ctx, { x: lerp(hold.x, contact.x, fall), y: lerp(hold.y, contact.y, fall ** 2) }, lerp(.28, KICK_ANGLE, fall));
    }
  });

  for (const { flight } of kicks) {
    if (flight && flight.mark.x < WIDTH + 7) ball(ctx, flight.mark, flight.spin);
  }
}
