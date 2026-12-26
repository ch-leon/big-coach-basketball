// src/match/hoops/view/review.ts — the review sheet for the basketball players' art. With
// the dev server running, open /src/match/hoops/view/review.html: both sides standing in
// a row, then one player doing every action in all three views, facing right and left,
// moving. Step it a frame at a time, slow it down, or pick another player. A page of its
// own, outside the game and the build, so it needs no route.
//
// ?player=0..9 picks the player, ?frame=n opens it paused on that frame, ?zoom=1..4.
import { motionFor } from '../../../art/playerFigure';
import { PixelBuffer } from '../../../art/pixel';
import { labSides } from '../sheets';
import { FRAME_H, FRAME_W, ORIGIN_Y, type Hooper } from './art/hooper/body';
import { hooperTeam } from './art/hooper/cast';
import { HooperFrames } from './art/hooper/frames';
import { FRAMES, LOOPS, VIEWS, type HooperPicture, type HoopsAnim } from './art/hooper/picture';

const neutral = motionFor();
type Motion = typeof neutral;

/** A row of the sheet: an action, with feet still or moving. */
const ROWS: readonly { name: string; anim: HoopsAnim; moving: boolean; form?: Hooper['look']['shotForm']; motion?: Partial<Motion> }[] = [
  { name: 'idle', anim: 'idle', moving: false },
  ...(['standard', 'glide', 'drive'] as const).map(stride => ({
    name: 'run · ' + stride, anim: 'run' as const, moving: true, motion: { stride },
  })),
  { name: 'dribble', anim: 'dribble', moving: false },
  ...(['standard', 'low', 'hang'] as const).map(handle => ({
    name: 'dribble · ' + handle, anim: 'dribble' as const, moving: true, motion: { handle },
  })),
  { name: 'hold', anim: 'hold', moving: false },
  { name: 'pass', anim: 'pass', moving: false },
  { name: 'jump shot · standard', form: 'standard', anim: 'jumpShot', moving: false },
  { name: 'jump shot · snap', form: 'snap', anim: 'jumpShot', moving: false },
  { name: 'jump shot · high', form: 'high', anim: 'jumpShot', moving: false },
  { name: 'layup', anim: 'layup', moving: false },
  { name: 'dunk', anim: 'dunk', moving: false },
  { name: 'rebound · standard', anim: 'rebound', moving: false, motion: {} },
  { name: 'rebound · power', anim: 'rebound', moving: false, motion: { action: 'power' } },
  { name: 'defend', anim: 'defend', moving: false },
  { name: 'defend, sliding', anim: 'defend', moving: true },
  { name: 'contest · standard', anim: 'contest', moving: false, motion: {} },
  { name: 'contest · spring', anim: 'contest', moving: false, motion: { action: 'spring' } },
  { name: 'steal', anim: 'steal', moving: false },
  { name: 'celebrate · standard', anim: 'celebrate', moving: false, motion: {} },
  { name: 'celebrate · chest tap', anim: 'celebrate', moving: false, motion: { action: 'power' } },
  { name: 'celebrate · skip', anim: 'celebrate', moving: false, motion: { action: 'spring' } },
  { name: 'celebrate · spark', anim: 'celebrate', moving: false, motion: { action: 'spark' } },
  ...(['dunkOne', 'dunkTwo', 'dunkMill', 'dunkLegs', 'dunkBack', 'dunkHang', 'lob', 'cower', 'floored', 'swagger'] as const).map((anim) => ({ name: anim, anim, moving: false })),
];
const COLUMNS = VIEWS.flatMap((view) => [false, true].map((left) => ({ view, left })));
/** Rows share a line in blocks, so the whole sheet fits a laptop screen. */
const BLOCKS = 3;
/** Frames a second; a play-through action rests on its last frame before it starts again. */
const FPS = 12;
const REST = 6;
const WOOD = '#d9a566';
const INK = '#191629';

const sides = labSides('red', 'blue');
const cast = (['home', 'away'] as const).flatMap((side) => {
  const five = sides[side].players;
  return hooperTeam(five.map((p, i) => ({ ...p, side, rosterKey: `${sides[side].id}/${i}` }))).map((hooper, i) => ({ hooper, label: `${side} ${five[i]!.pos} ${five[i]!.num} ${five[i]!.name}` }));
});
const frames = new HooperFrames();
const image = new ImageData(FRAME_W, FRAME_H);
const pixels = new PixelBuffer(FRAME_W, FRAME_H, image.data);
const cell = document.createElement('canvas');
cell.width = FRAME_W;
cell.height = FRAME_H;

const query = new URLSearchParams(location.search);
const number = (name: string, fallback: number, low: number, high: number): number => {
  const n = Number(query.get(name) ?? fallback);
  return Number.isFinite(n) ? Math.max(low, Math.min(high, Math.floor(n))) : fallback;
};
let player = number('player', 0, 0, cast.length - 1);
let zoom = number('zoom', 1, 1, 4);
let tick = number('frame', 0, 0, 1e6);
let playing = !query.has('frame');
let speed = 1;

function draw(ctx: CanvasRenderingContext2D, who: Hooper, p: HooperPicture, x: number, y: number): void {
  frames.read(who, p, pixels);
  cell.getContext('2d')!.putImageData(image, 0, 0);
  ctx.drawImage(cell, x, y);
}

function surface(id: string, w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.getElementById(id) as HTMLCanvasElement;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  canvas.style.width = `${w * zoom}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = WOOD;
  ctx.fillRect(0, 0, w, h);
  return ctx;
}

function paintCast(): void {
  const ctx = surface('cast', cast.length * FRAME_W, FRAME_H);
  cast.forEach(({ hooper }, i) => draw(ctx, hooper, { anim: 'idle', frame: 0, view: 'front', left: i >= 5, moving: false, ball: false }, i * FRAME_W, 0));
}

function paintSheet(): void {
  const label = 14;
  const perBlock = Math.ceil(ROWS.length / BLOCKS);
  const blockW = COLUMNS.length * FRAME_W;
  const rowH = FRAME_H + label;
  const ctx = surface('sheet', BLOCKS * blockW, perBlock * rowH);
  ctx.font = '11px system-ui, sans-serif';
  ROWS.forEach((row, r) => {
    const x0 = Math.floor(r / perBlock) * blockW;
    const y0 = (r % perBlock) * rowH;
    const n = FRAMES[row.anim];
    const f = LOOPS.has(row.anim) ? tick % n : Math.min(n - 1, tick % (n + REST));
    ctx.fillStyle = 'rgba(25, 22, 41, 0.18)';
    ctx.fillRect(x0, y0 + ORIGIN_Y, blockW, 1);
    const { hooper } = cast[player]!;
    const model = row.motion ? { ...hooper, look: { ...hooper.look, motion: { ...neutral, ...row.motion } } }
      : row.form ? { ...hooper, look: { ...hooper.look, shotForm: row.form } } : hooper;
    COLUMNS.forEach(({ view, left }, c) => draw(ctx, model, { anim: row.anim, frame: f, view, left, moving: row.moving, ball: true }, x0 + c * FRAME_W, y0));
    ctx.fillStyle = INK;
    ctx.fillText(`${row.name}  ${f + 1}/${n}`, x0 + 4, y0 + FRAME_H + 9);
  });
}

function controls(): void {
  const form = document.getElementById('controls') as HTMLFormElement;
  form.addEventListener('submit', (e) => e.preventDefault());
  const choose = (name: string, options: readonly [string, string][], value: string, set: (v: string) => void): void => {
    const label = document.createElement('label');
    const select = document.createElement('select');
    for (const [v, text] of options) select.add(new Option(text, v, false, v === value));
    select.addEventListener('change', () => {
      set(select.value);
      paintCast();
      paintSheet();
    });
    label.append(name, select);
    form.append(label);
  };
  choose('Player', cast.map(({ label, hooper }, i) => {
    const { motion, shotForm } = hooper.look;
    const styles = [motion?.stride, motion?.handle, shotForm, motion?.action];
    return [String(i), label + ' · ' + styles.join(' / ')];
  }), String(player), (v) => (player = Number(v)));
  choose('Zoom', [1, 2, 3, 4].map((z) => [String(z), `${z}x`]), String(zoom), (v) => (zoom = Number(v)));
  choose('Speed', [['0.25', 'quarter'], ['0.5', 'half'], ['1', 'full']], String(speed), (v) => (speed = Number(v)));
  const button = (text: () => string, act: () => void): void => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text();
    b.addEventListener('click', () => {
      act();
      form.querySelectorAll('button').forEach((x) => x.dispatchEvent(new Event('refresh')));
      paintSheet();
    });
    b.addEventListener('refresh', () => (b.textContent = text()));
    form.append(b);
  };
  button(() => (playing ? 'Pause' : 'Play'), () => (playing = !playing));
  button(() => 'Next frame', () => {
    playing = false;
    tick++;
  });
}

controls();
paintCast();
paintSheet();
let last = performance.now();
let owed = 0;
const loop = (now: number): void => {
  owed += playing ? ((now - last) / 1000) * FPS * speed : 0;
  last = now;
  if (owed >= 1) {
    tick += Math.floor(owed);
    owed %= 1;
    paintSheet();
  }
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
