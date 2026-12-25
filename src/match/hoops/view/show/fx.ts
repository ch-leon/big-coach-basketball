// src/match/hoops/view/show/fx.ts — everything round a dunk that isn't a body: the lights
// going down and cameras going off in the stands, a tail on the ball, streaks as he comes
// down, the burst and the shake at the ring, dust where he lands, and the word for it.
// It is told where the show has got to (choreo.ts) and draws; it keeps no opinion on the
// match. Everything is square pixels in the world, so it sits with the art.
//
// It is also the scene's camera director: `lean` (how far in) and `shake` (where it is
// knocked to). Anything else that wants a zoom or a knock should ask here.
import Phaser from 'phaser';
import { calmDevice } from '../moment';
import { SHOW, type Show } from './choreo';
import { STYLES } from './styles';

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Falls this fast, px/s². */
  g: number;
  age: number;
  life: number;
  size: number;
  colour: number;
}

export interface ShowSight {
  show: Show | null;
  /** How far the camera should lean in, 0..1 (moment.ts). */
  focus: number;
  /** The ball, and the dunker's feet and middle, world px. */
  ball: { x: number; y: number };
  man: { x: number; ground: number; up: number };
  /** The middle of the ring he is going to. */
  rim: { x: number; y: number };
  /** The dunker's own picture. */
  sprite: Phaser.GameObjects.Image | null;
  /** The window. */
  window: { x: number; y: number; w: number; h: number };
  colour: number;
}

/** What it looks like. Seconds and world px. */
const FX = {
  dark: 0.62,
  /** Copies of him left behind on the way up, and how far apart, seconds of real time. */
  ghosts: 4,
  apart: 0.05,
  /** The camera's ease, per second. */
  lean: 6,
  shake: [2.2, 3, 4],
  shakeFor: 0.4,
  /** Sparks at the ring. */
  sparks: [26, 38, 54],
  tail: 16,
  word: 1.35,
  /** Camera flashes a second in the stands while he hangs. */
  flashes: 45,
} as const;
const GOLD = 0xffd84a;
const HOT = 0xff8a1f;
const WHITE = 0xffffff;
const DUST = 0xe8d3ad;
const EDGE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const UNDER = -8_000;
const FLOOR = -4_997;
const OVER = 5e4;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export class ShowFx {
  /** How far the camera is leaning in, 0..1, eased. */
  lean = 0;
  /** Where the camera is knocked to, world px. */
  readonly shake = { x: 0, y: 0 };
  private readonly under: Phaser.GameObjects.Graphics;
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly over: Phaser.GameObjects.Graphics;
  /** A light round his edge, then the copies behind him. */
  private readonly edge: Phaser.GameObjects.Image[];
  private readonly ghosts: Phaser.GameObjects.Image[];
  private trail: { x: number; y: number; angle: number; age: number }[] = [];
  private bits: Bit[] = [];
  private flashes: { x: number; y: number; age: number }[] = [];
  private tail: { x: number; y: number; age: number }[] = [];
  private rings: { x: number; y: number; age: number; size: number; flat: boolean }[] = [];
  private word: { text: Phaser.GameObjects.Text; back: Phaser.GameObjects.Text; who: Phaser.GameObjects.Text; age: number; fit: number } | null = null;
  private knock = 0;
  private knockFor = 0;
  private knockAge = 1;
  private hit = 1;
  private lastS = -1;
  private owed = 0;
  private readonly calm: boolean;

  constructor(private readonly scene: Phaser.Scene, private readonly seats: readonly { x: number; y: number }[]) {
    this.under = scene.add.graphics().setDepth(UNDER);
    this.floor = scene.add.graphics().setDepth(FLOOR);
    this.over = scene.add.graphics().setDepth(OVER);
    const copy = (): Phaser.GameObjects.Image => scene.add.image(0, 0, '__WHITE').setVisible(false);
    this.edge = EDGE.map(copy);
    this.ghosts = Array.from({ length: FX.ghosts }, copy);
    this.calm = calmDevice();
  }

  /** Knock the camera: `size` world px, dying away over `s` seconds. */
  jolt(size: number, s: number = FX.shakeFor): void {
    if (this.calm) return;
    this.knock = size;
    this.knockFor = s;
    this.knockAge = 0;
  }

  /** The seek or the restart was past all this. */
  clear(): void {
    this.bits = [];
    this.flashes = [];
    this.tail = [];
    this.trail = [];
    this.rings = [];
    this.dropWord();
    this.knockAge = this.knockFor;
    this.hit = 1;
    this.lastS = -1;
    this.lean = 0;
  }

  /**
   * One frame: `dt` real seconds (none while paused). True on the frame the ball goes
   * through, for the scene to stop time on.
   */
  update(sight: ShowSight, dt: number, call: (show: Show) => readonly [word: string, who: string], textPx: { density: number; artPx: number }): boolean {
    const { show, rim, man } = sight;
    const big = show ? STYLES[show.style].big : 1;
    const want = this.calm ? 0 : sight.focus;
    this.lean += (want - this.lean) * (1 - Math.exp(-dt * (want > this.lean ? FX.lean : FX.lean * 0.6)));
    if (want === 0 && this.lean < 0.004) this.lean = 0;

    let struck = false;
    if (show && dt > 0) {
      if (!this.calm && (show.part === 'air' || show.part === 'catch')) this.tail.push({ x: sight.ball.x, y: sight.ball.y, age: 0 });
      if (show.part === 'air' && show.a < 0.12 && this.lastS < -1e3) this.puff(man.x, man.ground, 7);
      const s = show.part === 'after' ? show.s : show.part === 'air' ? show.s : -1;
      if (this.lastS < 0 && this.lastS > -1e3 && s >= 0 && s < 0.2) {
        struck = true;
        this.strike(rim, big, sight.colour);
        this.say(call(show), sight, textPx);
      }
      if (this.lastS < SHOW.land && s >= SHOW.land && s < SHOW.land + 0.2) {
        this.puff(man.x, man.ground, 12);
        this.rings.push({ x: man.x, y: man.ground, age: 0, size: 26, flat: true });
        this.jolt(1.3, 0.2);
      }
      this.lastS = s;
      if (!this.calm && (show.part === 'air' || show.part === 'catch' || show.part === 'lob')) this.twinkle(sight.window, dt);
    } else if (!show) this.lastS = -1e4;

    this.step(dt);
    this.drawMan(sight, dt);
    this.draw(sight);
    this.drawWord(sight, dt);
    return struck;
  }

  private strike(rim: { x: number; y: number }, big: 1 | 2 | 3, colour: number): void {
    // Asked for less motion: the light and the word say it went in, and nothing flies.
    const n = this.calm ? 0 : FX.sparks[big - 1]!;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.3;
      const v = 60 + Math.random() * 150;
      this.bits.push({ x: rim.x, y: rim.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8 - 30, g: 210, age: 0, life: 0.35 + Math.random() * 0.45, size: 1.5 + Math.floor(Math.random() * 3), colour: [GOLD, WHITE, HOT, colour][k % 4]! });
    }
    this.rings.push({ x: rim.x, y: rim.y, age: 0, size: 30 + 10 * big, flat: false });
    this.hit = 0;
    this.jolt(FX.shake[big - 1]!);
  }

  private puff(x: number, y: number, n: number): void {
    if (this.calm) return;
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1;
      this.bits.push({ x: x + side * 4, y, vx: side * (18 + Math.random() * 40), vy: -6 - Math.random() * 18, g: 30, age: 0, life: 0.3 + Math.random() * 0.3, size: 2 + Math.floor(Math.random() * 2), colour: DUST });
    }
  }

  private twinkle(w: { x: number; y: number; w: number; h: number }, dt: number): void {
    this.owed += dt * FX.flashes;
    if (this.owed < 1) return;
    const near = this.seats.filter((s) => s.x > w.x && s.x < w.x + w.w && s.y > w.y && s.y < w.y + w.h);
    for (; this.owed >= 1; this.owed--) {
      const s = near[Math.floor(Math.random() * near.length)];
      if (s) this.flashes.push({ x: s.x + 4, y: s.y + 4, age: 0 });
    }
  }

  private step(dt: number): void {
    for (const b of this.bits) {
      b.age += dt;
      b.vy += b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    this.bits = this.bits.filter((b) => b.age < b.life);
    for (const f of this.flashes) f.age += dt;
    this.flashes = this.flashes.filter((f) => f.age < 0.13);
    for (const t of this.tail) t.age += dt;
    this.tail = this.tail.filter((t) => t.age < 0.26).slice(-FX.tail);
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < 0.4);
    this.hit += dt;
    this.knockAge += dt;
    const left = this.knockFor > 0 ? Math.max(0, 1 - this.knockAge / this.knockFor) : 0;
    const size = this.knock * left * left;
    this.shake.x = size * Math.sin(this.knockAge * 71);
    this.shake.y = size * Math.cos(this.knockAge * 53 + 0.4);
  }

  /** Lit up round the edge while he's in the air, with copies of him behind where he has just been. */
  private drawMan({ show, sprite, colour }: ShowSight, dt: number): void {
    const up = !!sprite && !!show && (show.part === 'air' || show.part === 'catch');
    for (const t of this.trail) t.age += dt;
    if (up && dt > 0) this.trail.unshift({ x: sprite.x, y: sprite.y, angle: sprite.angle, age: 0 });
    this.trail = this.trail.filter((t) => t.age < FX.apart * (FX.ghosts + 1));
    const as = (o: Phaser.GameObjects.Image, of: Phaser.GameObjects.Image): Phaser.GameObjects.Image =>
      o.setTexture(of.texture.key).setOrigin(of.originX, of.originY).setScale(of.scaleX, of.scaleY).setDepth(of.depth - 1e-4);
    this.edge.forEach((o, k) => {
      o.setVisible(up);
      if (up) as(o, sprite).setPosition(sprite.x + EDGE[k]![0], sprite.y + EDGE[k]![1]).setAngle(sprite.angle).setTintFill(k % 2 ? GOLD : HOT);
    });
    this.ghosts.forEach((o, k) => {
      const t = up && !this.calm ? this.trail.find((p) => p.age >= FX.apart * (k + 1)) : undefined;
      const far = !!t && Math.hypot(t.x - sprite!.x, t.y - sprite!.y) > 3;
      o.setVisible(far);
      if (far) as(o, sprite!).setPosition(t.x, t.y).setAngle(t.angle).setTintFill(colour).setAlpha(0.5 * (1 - k / FX.ghosts)).setDepth(sprite!.depth - 1e-3);
    });
  }

  private draw({ show, rim, man, window: w, colour }: ShowSight): void {
    const { under, floor, over } = this;
    under.clear();
    floor.clear();
    over.clear();
    if (this.lean > 0) under.fillStyle(0x0a0c1c, FX.dark * this.lean).fillRect(w.x - 20, w.y - 20, w.w + 40, w.h + 40);
    for (const f of this.flashes) {
      const a = 1 - f.age / 0.13;
      under.fillStyle(WHITE, a).fillRect(f.x - 1, f.y - 6, 2, 12).fillRect(f.x - 6, f.y - 1, 12, 2);
      under.fillStyle(0xbfe3ff, a * 0.35).fillRect(f.x - 4, f.y - 4, 8, 8);
    }
    for (const r of this.rings) {
      const u = r.age / 0.4;
      const g = r.flat ? floor : over;
      const rx = r.size * (0.25 + 0.75 * (1 - (1 - u) ** 2));
      g.lineStyle(Math.max(1, 3 * (1 - u)), r.flat ? DUST : WHITE, 1 - u).strokeEllipse(r.x, r.y, rx * 2, rx * (r.flat ? 1 : 1.5));
    }
    // The tail: hot near the ball, cooling behind it.
    for (let k = 1; k < this.tail.length; k++) {
      const [p, q] = [this.tail[k - 1]!, this.tail[k]!];
      const a = 1 - q.age / 0.26;
      if (Math.hypot(p.x - q.x, p.y - q.y) > 40) continue;
      over.lineStyle(7 * a, colour, 0.3 * a).lineBetween(p.x, p.y, q.x, q.y);
      over.lineStyle(4 * a, k % 2 ? HOT : GOLD, 0.6 * a).lineBetween(p.x, p.y, q.x, q.y);
    }
    // Coming down: streaks in the air above him.
    if (show?.part === 'air' && show.a > SHOW.slam && !this.calm) {
      const u = clamp01((show.a - SHOW.slam) / (1 - SHOW.slam));
      for (let k = -3; k <= 3; k++) {
        const h = (26 - Math.abs(k) * 5) * u;
        over.fillStyle(WHITE, 0.55 * u).fillRect(man.x + k * 5, man.ground - man.up - 40 - h - (k % 2 ? 6 : 0), 1, h);
      }
    }
    for (const b of this.bits) over.fillStyle(b.colour, Math.min(1, 2 * (1 - b.age / b.life))).fillRect(Math.round(b.x * 2) / 2, Math.round(b.y * 2) / 2, b.size, b.size);
    // The hit: a star of light behind the sparks, and one pale blink of the whole picture.
    if (this.hit < 0.26) {
      const u = this.hit / 0.26;
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + 0.2;
        const [r0, r1] = [8 + 30 * u, (k % 2 ? 44 : 66) * (0.6 + 0.6 * u)];
        const wide = 0.11 * (1 - u);
        over.fillStyle(k % 2 ? GOLD : WHITE, 0.95 * (1 - u));
        over.fillTriangle(rim.x + Math.cos(a - wide) * r0, rim.y + Math.sin(a - wide) * r0, rim.x + Math.cos(a + wide) * r0, rim.y + Math.sin(a + wide) * r0, rim.x + Math.cos(a) * r1, rim.y + Math.sin(a) * r1);
      }
      if (!this.calm && this.hit < 0.07) over.fillStyle(WHITE, 0.28).fillRect(w.x - 20, w.y - 20, w.w + 40, w.h + 40);
    }
  }

  private say([words, name]: readonly [string, string], sight: ShowSight, px: { density: number; artPx: number }): void {
    this.dropWord();
    const make = (colour: string, stroke: string, thick: number): Phaser.GameObjects.Text =>
      this.scene.add
        .text(0, 0, words, { fontFamily: '"Arial Black", Impact, sans-serif', fontStyle: 'italic 900', fontSize: '44px', color: colour, stroke, strokeThickness: thick, padding: { x: 8, y: 6 } })
        .setOrigin(0.5)
        .setResolution(px.density)
        .setAngle(-5)
        .setDepth(1e6 + 1);
    const team = '#' + sight.colour.toString(16).padStart(6, '0');
    const back = make(team, team, 16);
    const text = make('#ffe14d', '#1a1020', 9);
    const who = this.scene.add
      .text(0, 0, name, { fontFamily: 'sans-serif', fontStyle: 'bold', fontSize: '20px', color: '#ffffff', stroke: '#1a1020', strokeThickness: 5 })
      .setOrigin(0.5)
      .setResolution(px.density)
      .setAngle(-5)
      .setDepth(1e6 + 1);
    // As big as it can be and still fit, but no bigger than it needs to be.
    const fit = Math.min(1 / px.artPx, (sight.window.w * 0.88) / text.width);
    this.word = { text, back, who, age: 0, fit };
    this.drawWord(sight, 0);
  }

  private drawWord({ window: w }: ShowSight, dt: number): void {
    const o = this.word;
    if (!o) return;
    o.age += dt;
    if (o.age >= FX.word) return this.dropWord();
    const t = o.age;
    const pop = this.calm ? 1 : t < 0.1 ? 0.4 + (t / 0.1) * 0.95 : 1 + 0.35 * Math.exp(-(t - 0.1) * 14) * Math.cos((t - 0.1) * 30);
    const alpha = clamp01((FX.word - t) / 0.25);
    // The window's size on this frame, not the one it was made on: the camera is still moving.
    const size = Math.min(o.fit, (w.w * 0.9) / o.text.width) * pop;
    const x = w.x + w.w / 2;
    const y = w.y + w.h * 0.16;
    o.text.setPosition(x, y).setScale(size).setAlpha(alpha);
    o.back.setPosition(x + 1.5, y + 2).setScale(size).setAlpha(alpha);
    const small = Math.min(o.fit, (w.w * 0.9) / o.text.width);
    // Whose it was can be longer than the word is.
    o.who.setPosition(x + 2, y + 42 * small).setScale(Math.min(small, (w.w * 0.9) / o.who.width)).setAlpha(t < 0.12 ? 0 : alpha);
  }

  private dropWord(): void {
    this.word?.text.destroy();
    this.word?.back.destroy();
    this.word?.who.destroy();
    this.word = null;
  }
}
