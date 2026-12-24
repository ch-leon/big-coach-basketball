import { buildKit } from '../../art/match/kit';
import { drawCarry } from '../../labs/art/chibi/carry';
import { matchPose } from '../../labs/art/trial/pose';
import type { Fight, Profile } from './fight';
import type { ChibiLook } from '../../labs/art/chibi/identity';
import type { PixelBuffer } from '../../art/pixel';
import type { Kit } from '../../art/match/kit';

import { appearanceFor, plainAppearance } from '../../art/prototype/player';
import { drawText, textWidth } from '../../art/match/font';
import { clinchPose, mid, soles } from './poses';
import { clinchLayer } from './clinch';

const refereeKit = buildKit(0xffd52f, 0x302340, 'sleeves');


function surface(width:number, height:number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function sprite(buffer:PixelBuffer) {
  const canvas = surface(buffer.w, buffer.h);
  const ctx = canvas.getContext('2d')!;
  const data = ctx.createImageData(buffer.w,buffer.h);
  data.data.set(buffer.data);
  ctx.putImageData(data,0,0);
  return canvas;
}

function box(ctx:CanvasRenderingContext2D, x:number, y:number, w:number, h:number, color:string|CanvasGradient) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function ellipse(ctx:CanvasRenderingContext2D, x:number, y:number, rx:number, ry:number, color:string) {
  for (let row = -ry; row <= ry; row++) {
    const width = Math.round(rx * Math.sqrt(1 - (row / ry) ** 2));
    box(ctx, x - width, y + row, width * 2 + 1, 1, color);
  }
}

function sign(ctx:CanvasRenderingContext2D, label:string, center:number, y:number, color:string) {
  const start = Math.round(center - textWidth(label) / 2);
  drawText(label, (x, dy) => box(ctx, start + x, y + dy, 1, 1, color));
}

function stadium(w:number, h:number, colours:string[]) {
  const canvas = surface(w, h);
  const ctx = canvas.getContext('2d')!;
  let seed = 463;
  const random = () => {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  };
  const sky = ctx.createLinearGradient(0, 0, 0, 80);
  ['#211d51', '#583b88', '#b45288', '#ff886b', '#ffcf80'].forEach((c, i) => sky.addColorStop(i / 4, c));
  box(ctx, 0, 0, w, 103, sky);
  ellipse(ctx, w * .71, 59, 15, 15, '#ffdc85');
  for (let i = 0; i < w / 4; i++) {
    const x = random() * w, y = random() * 64;
    if (y < 26) box(ctx, x, y, 1, 1, '#fff2b784');
    else {
      box(ctx, x, y, random() * 31, 2, '#ffbb915c');
      box(ctx, x + 6, y - 1, random() * 13, 1, '#ffca9f66');
    }
  }
  for (let x = 0; x < w; x += 2) {
    const ridge = 8 * Math.sin(x / 31) + 4 * Math.sin(x / 12);
    box(ctx, x, 64 + ridge - random() * 2, 2, 29, '#82456a');
    box(ctx, x, 68 + ridge * .6 - random() * 5, 2, 22, '#462f5b');
  }
  for (const anchor of [.135, .865]) {
    const x = Math.round(w * anchor);
    box(ctx, x - 2, 37, 5, 49, '#272644');
    box(ctx, x + 1, 37, 1, 49, '#887095');
    for (let i = 0; i < 7; i++) box(ctx, x - 3, 41 + i * 5, 7, 1, '#201e39');
    box(ctx, x - 15, 26, 31, 14, '#18182e');
    for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
      box(ctx, x - 13 + i * 4, 28 + j * 4, 3, 3, '#fffbd2');
    }
    const glow = ctx.createRadialGradient(x, 33, 3, x, 33, 39);
    glow.addColorStop(0, '#fff6c798');
    glow.addColorStop(1, '#ffdea300');
    box(ctx, x - 39, 0, 78, 75, glow);
  }
  for (let x = 6; x < w; x += 37) {
    const y = 55 + Math.round(random() * 7);
    box(ctx, x, y, 1, 16, '#342546');
    box(ctx, x + 1, y, 10, 6, colours[x < w / 2 ? 0 : 1]);
    box(ctx, x + 1, y + 2, 10, 2, '#fff1be');
  }
  box(ctx, 0, 70, w, 35, '#262240');
  box(ctx, 0, 69, w, 1, '#ffc17a');
  for (let row = 0; row < 4; row++) {
    const y = 71 + row * 6;
    box(ctx, 0, y + 5, w, 1, '#130f28');
    for (let x = 1; x < w; x += 4) {
      if (x % 65 < 5 || random() < .07) continue;
      const team = colours[x < w / 2 ? 0 : 1];
      const shirt = [team, team, '#bd8a76', '#5a4b7b', '#f8c77c', '#584862'][Math.floor(random() * 6)];
      box(ctx, x, y + 2, 3, 3, shirt);
      box(ctx, x, y, 2, 2, random() > .5 ? '#df9a72' : '#9a605d');
      box(ctx, x, y, 2, 1, '#39283d');
      if (random() < .35) box(ctx, x + 3, y + 1, 1, 2, shirt);
    }
  }
  for (let x = Math.round(w / 2) - 29 - Math.ceil(w / 116) * 58; x < w; x += 58) {
    const home = x < w / 2;
    box(ctx, x, 95, 57, 9, home ? '#12485b' : '#802839');
    sign(ctx, home ? 'GO TEAM!' : 'DIG IN!', x + 28, 97, '#ffecb5');
  }
  const turf = ctx.createLinearGradient(0, 105, 0, h);
  turf.addColorStop(0, '#479461');
  turf.addColorStop(.46, '#328354');
  turf.addColorStop(1, '#103b3b');
  box(ctx, 0, 104, w, h, turf);
  for (let y = 104; y < h; y++) {
    const spacing = 30 + (y - 104) * .63;
    for (let i = -12; i < 13; i += 2) box(ctx, w / 2 + (i - .5) * spacing, y, spacing, 1, '#c1e27016');
    for (const d of [-1, 1]) box(ctx, w / 2 + d * spacing * 1.5, y, 1 + (y - 104) / 25, 1, '#fff5cda1');
  }
  for (let i = 0; i < w * 4; i++) {
    const x = random() * w, y = 106 + random() * (h - 106);
    box(ctx, x, y, 1 + random() * 2, 1, random() > .5 ? '#e0ff9623' : '#0e302832');
  }
  box(ctx, 0, 110, w, 1, '#fff6c2a8');
  box(ctx, 0, 172, w, 3, '#fff6c289');
  for (let x = 0; x < w; x += 15) box(ctx, x, 130, 6, 1, '#fff6c275');
  // Keep the faces readable against the far stand and light the centre of the pitch.
  const shade = ctx.createLinearGradient(0, 44, 0, 121);
  shade.addColorStop(0, '#0b122000');
  shade.addColorStop(.5, '#0b122070');
  shade.addColorStop(.78, '#0b12206b');
  shade.addColorStop(1, '#0b122000');
  box(ctx, 0, 44, w, 77, shade);
  const spot = ctx.createRadialGradient(w / 2, h * .75, 0, w / 2, h * .75, w * .53);
  spot.addColorStop(0, '#d6ff802b');
  spot.addColorStop(1, '#050f2638');
  box(ctx, 0, 104, w, h - 104, spot);
  return canvas;
}

export function pitch(canvas:HTMLCanvasElement, kits:Kit[]) {
  const looks = new Map<string, HTMLCanvasElement>();
  function matchSprite(key:string, look:ChibiLook, kit:Kit, action:'idle'|'handsOnHead'|'armsFolded'|'call'|'handsOnHips'|'down') {
    if (!looks.has(key)) {
      const facing = action === 'down' ? 'side' : 'front';
      const pose = matchPose(look, { who:key, action, facing, frame: 0, strideFrame: -1, left: false, possession: false }, 0);
      if (action === 'handsOnHead') pose.mouth = 'parted';
      const resolution = action === 'down' ? 176 : 88;
      looks.set(key, sprite(drawCarry(look, { pose, kit, resolution, facing, possession: false }).pixels));
    }
    return looks.get(key)!;
  }

  function spectator(index:number, side:number) {
    const key = 'fan' + index + side;
    if (looks.has(key)) return looks.get(key)!;
    const action = (['idle', 'handsOnHead', 'armsFolded', 'call', 'handsOnHips', 'call'] as const)[index];
    return index === 0
      ? matchSprite(key, plainAppearance(key), refereeKit, action)
      : matchSprite(key, appearanceFor(key), kits[side], action);
  }

  function grounded(profile:Profile, side:number) {
    return matchSprite('ground' + profile.name + side, profile, kits[side], 'down');
  }


  const ctx = canvas.getContext('2d')!;
  const paint = clinchLayer(kits);
  let background:HTMLCanvasElement;
  const narrow = matchMedia('(max-aspect-ratio: 23/20)');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    const ratio = canvas.clientWidth / canvas.clientHeight;
    const h = Math.max(200, Math.round(154 / ratio));
    const w = Math.round(h * ratio);
    background = stadium(w, h, kits.map(k => '#' + k.jersey.toString(16).padStart(6, '0')));
    canvas.width = w * 2;
    canvas.height = h * 2;
    ctx.scale(2, 2);
    ctx.imageSmoothingEnabled = false;
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  function draw(f:Fight, mode:string, now:number, ending:number, elapsed:number) {
    const reduced = motion.matches;
    if (!background) return;
    const w = background.width, h = background.height, center = w / 2;
    const menu = mode === 'intro';
    const portrait = narrow.matches;
    const play = !menu && !f.result;
    const zoom = reduced || menu ? 0 : Math.min(1, elapsed / .37) * Math.max(0, 1 - ending * 2.7);
    const feet = Math.round(h * (portrait ? (menu ? .715 : .665) : .745 + zoom * .062));
    const scale = Math.min(w / (66 - zoom * 5), h / (portrait ? 122 - zoom * 11 : 87 - zoom * 10));
    const effect = f.effect;
    const age = effect ? effect.age + ending : Infinity;
    const stopped = effect?.effect === 'Parry' || effect?.effect === 'Block';
    const impact = effect && age < .22 && effect.effect !== 'Miss';
    const big = effect?.kind === 'heavy' || effect?.effect === 'Counter';
    const shake = !reduced && impact && big && !stopped ? Math.round(2 * Math.sin(age * 102)) : 0;
    ctx.drawImage(background, 0, 0);
    ctx.save();
    ctx.translate(shake, 0);
    const crowdY = portrait ? feet - 26 : 119;
    const shift = Math.min(1, ending * 2.2);
    // Reserve one sideline spot for the official and keep the portrait crop clear.
    const refSlot = Math.min(4, Math.floor((center - 72) / 24));
    for (let side = 0; side < 2; side++) {
      const dir = side ? 1 : -1;
      for (let i = 1; i < 6; i++) {
        const x = Math.round(center + dir * (57 + i * 24));
        if (x < 15 || x > w - 15 || (side && i === refSlot)) continue;
        const y = crowdY + i * 3;
        ellipse(ctx, x, y, 11, 2, '#1025326e');
        ctx.save();
        const cheer = big && !reduced && age < .45 ? Math.sin(age * 7) * (i % 3 + 2) : 0;
        ctx.translate(x, y + (reduced ? 0 : Math.round(Math.sin(i * 6 + now * 8 + side * 2) - cheer)));
        ctx.scale(-dir, 1);
        ctx.globalAlpha = .82;
        ctx.drawImage(spectator(i, side), -19, -37, 44, 42);
        ctx.restore();
      }
    }
    const refX = center + (1 - shift) * (refSlot < 1 ? center + 24 : 57 + refSlot * 24);
    const refY = crowdY + (1 - shift) * 12 + shift * (feet - crowdY - 3);
    ctx.drawImage(spectator(0, 0), Math.round(refX - 19 - shift * 10), Math.round(refY - 37 - shift * 18), 44 + shift * 22, 42 + shift * 21);
    const players = [f.you, f.cpu];
    const reach = mode === 'ready' && !reduced ? Math.min(1, elapsed / .36) : 1;
    const pair = clinchPose(f, reduced ? 0 : now, ending, reach);
    const unit = scale / 2;
    const base = Math.round(center - mid * unit);
    const top = Math.round(feet - soles * unit);
    for (const p of pair) {
      ellipse(ctx, base + p.hip.x * unit, feet + 2, Math.round(scale * 13), 4, '#112c3796');
    }
    const drawPair = (only:number|null = null) => {
      const frame = paint(players, pair, reach >= .95 && !f.result, only);
      ctx.drawImage(frame, base, top, frame.width * unit / 2, frame.height * unit / 2);
    };
    const down = players.findIndex(p => !p.balance);
    if (down < 0) drawPair();
    else {
      drawPair(1 - down);
      const body = pair[down];
      const x = base + body.hip.x * unit;
      ctx.save();
      if (ending >= .26 || reduced) {
        const size = Math.min(scale * 1.15, (w / 2 - 8) / 40);
        const bounce = reduced ? 0 : Math.max(0, 1 - (ending - .26) / .17);
        ctx.translate(center - body.dir * 5, feet - Math.sin(bounce * Math.PI) * 4);
        ctx.scale(-body.dir * size, size);
        ctx.drawImage(grounded(players[down].profile, down), 0, -37, 44, 42);
      } else {
        const fall = ending / .26;
        ctx.translate(x + body.dir * scale * 10 * fall, feet);
        ctx.rotate(-body.dir * 1.05 * fall * fall);
        ctx.translate(-x, -feet);
        drawPair(down);
      }
      ctx.restore();
    }
    const action = f.cpu.action;
    if (play && action && !action.landed) {
      const label = action.counter ? 'COUNTER!' : { heavy: 'HEAVY!', tug: 'TUG!', jab: 'JAB!' }[action.kind];
      const x = Math.min(w - 24, base + (pair[1].head.x + 17) * unit);
      const y = Math.min(feet - Math.round(scale * 40), top + (pair[1].head.y - 31) * unit);
      const width = textWidth(label) + 6;
      box(ctx, x - width / 2, y - 2, width, 9, '#281836');
      sign(ctx, label, x, y, '#fff276');
    }
    if (impact && effect && !reduced) {
      const tug = effect.kind === 'tug';
      const at = tug ? pair[effect.side].collar : pair[effect.side].cheek;
      const x = base + at.x * unit;
      const y = top + at.y * unit;
      const radius = big ? 16 : 10;
      const accent = stopped ? '#57fff6' : '#ffad36';
      ctx.globalAlpha = Math.min(1, (.22 - age) * 9);
      for (let i = 0; i < 10; i++) {
        const angle = i * Math.PI / 5;
        const length = radius * (i % 2 ? .65 : 1);
        for (let d = length * age * 8; d < length * (1 + age * 5); d += 2) {
          box(ctx, x + Math.cos(angle) * d, y + Math.sin(angle) * d, 2, 2, i % 2 ? '#fff8b7' : accent);
        }
      }
    }
    ctx.restore();
  }
  return { draw, close: () => observer.disconnect() };
}
