// src/match/hoops/view/hoopsScene.ts — the basketball lab's Phaser scene. The art is
// pixel art painted in code (art/*): the arena floor and its lines, the stand and the
// benches, a hoop at each end, ten chibi players and the ball, uploaded as textures once
// (the floor, hoops and crowd again only when the layout's scale changes) and drawn as
// images. Every frame it reads the Runner's two snapshots, asks anim.ts what each body
// is doing, and moves, flips and re-frames the images: no drawing, and no allocation in
// the loop. The scoreboard, the panel and the full-time card are DOM. World units are
// CSS px (the camera is zoomed by the screen's density); every art pixel is a whole
// number of canvas pixels (layout.artPx) and every image sits on the canvas pixel grid.
import Phaser from 'phaser';
import { TICK_S } from '../../core/engine';
import { screenDensity } from '../../../world/viewport';
import { toTexture, type PixelBuffer } from '../../../art/pixel';
import { HOOPS } from '../knobs';
import { hoopAt, type Dir } from '../court';
import type { HoopLabController } from '../lab/controller';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { cameraTarget, clampPopup, hoopsLayout, keepInWindow, snapPx, toScreenInto, type HoopsLayout, type Insets } from './layout';
import { popupFor } from './popups';
import { crowdMood, cycleRate, dribbleHeight, emptyMoments, faceToward, lookAt, netFrame, newPick, pickAnim, planToScreen, readMoments, rimShake, type AnimContext, type Facing, type Motion } from './anim';
import { arenaCorner, arenaMap, paintArena } from './art/arena';
import { BALL_FRAMES, BALL_PX, paintBall, paintRing, paintShadow } from './art/ball';
import { CROWD_FRAMES, crowdFrame, paintBenches, paintStand, type Strip } from './art/crowd';
import { paintHoop, type HoopPart } from './art/hoop';
import { atlasKey, kitFor, teamLooks, type HoopsLook } from './art/look';
import { ATLAS_FRAMES, cellOf, chestOf, dribbleHand, FRAME_H, FRAME_W, frameIndex, ORIGIN_X, ORIGIN_Y, paintAtlas } from './art/players';

export interface HoopsSceneData {
  controller: HoopLabController;
  /** Told the layout whenever it changes, so the DOM panel can take its rectangle. */
  onLayout: (l: HoopsLayout) => void;
}

export const HOOPS_SCENE_KEY = 'HoopLab';

/** The scene's own colours: the surround, the ball-handler's ring (red in the last seconds of the shot clock). */
export const HOOPS_COLOURS = {
  outside: 0x22283a,
  ring: 0xffe14d,
  urgent: 0xff4a3d,
  bound: 0xffffff,
} as const;

/** How long a pop-up stays up, ms, and how far it rises. */
const POPUP_MS = 1400;
const POPUP_RISE = 18;
/** The window eases toward the ball over about this long, ms. */
const CAMERA_EASE_MS = 300;
/** The shot clock turns the ring red at this many seconds. */
const URGENT_S = 3;
/** Draw order: the floor, the crowd, shadows and rings, then bodies by where they stand; the cover and pop-ups on top. */
const DEPTH = { arena: -1000, people: -900, shadow: -500, ring: -499, ballShadow: -498, cover: 1e6, popup: 1e6 + 1 } as const;

const BALL_TEX = 'hoops-ball';
const SHADOW_TEX = 'hoops-shadow';
const RING_TEX = 'hoops-ring';
const RING_THIN_TEX = 'hoops-ring-thin';
const ARENA_TEX = 'hoops-arena';
const STAND_TEX = 'hoops-stand';
const BENCH_TEX = 'hoops-bench';

interface LivePopup {
  text: Phaser.GameObjects.Text;
  player: number;
  age: number;
}

interface Body {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  look: HoopsLook;
  motion: Motion;
  facing: Facing;
  /** The tick (with fraction) his gather began, or NaN. */
  gatherFrom: number;
  frame: number;
}

interface HoopView {
  dir: Dir;
  parts: { part: HoopPart; image: Phaser.GameObjects.Image }[];
  front: Phaser.GameObjects.Image;
  net: number;
}

/** The notch and home-bar insets the browser reports (`viewport-fit=cover` puts the page under them). */
function safeInsets(): Insets {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(probe);
  const c = getComputedStyle(probe);
  const px = (v: string): number => parseFloat(v) || 0;
  const out = { top: px(c.paddingTop), right: px(c.paddingRight), bottom: px(c.paddingBottom), left: px(c.paddingLeft) };
  probe.remove();
  return out;
}

/** Upload a buffer under `key` and cut it into `frames` cells of w × h, left to right then down. */
function upload(scene: Phaser.Scene, key: string, buf: PixelBuffer, frames: number, w: number, h: number): void {
  toTexture(scene, key, buf);
  const tex = scene.textures.get(key);
  const cols = Math.max(1, Math.floor(buf.w / w));
  for (let f = 0; f < frames; f++) tex.add(f, 0, (f % cols) * w, Math.floor(f / cols) * h, w, h);
}

export class HoopsScene extends Phaser.Scene {
  private ctrl!: HoopLabController;
  private onLayout!: (l: HoopsLayout) => void;
  private layout!: HoopsLayout;
  private artKey = '';
  private arena!: Phaser.GameObjects.Image;
  private stand!: Phaser.GameObjects.Image;
  private bench!: Phaser.GameObjects.Image;
  private standStrip: Strip | null = null;
  private benchStrip: Strip | null = null;
  private hoops: HoopView[] = [];
  private cover!: Phaser.GameObjects.Graphics;
  private bodies: Body[] = [];
  private ball!: Phaser.GameObjects.Image;
  private ballShadow!: Phaser.GameObjects.Image;
  private ring!: Phaser.GameObjects.Image;
  private boundRing!: Phaser.GameObjects.Image;
  private popups: LivePopup[] = [];
  private centreX = HOOPS.court.length / 2;
  private lastTick = -1;
  private crowdShown = -1;
  private spin = 0;
  // Scratch, reused every frame.
  private readonly pt = { x: 0, y: 0 };
  private readonly vec = { x: 0, y: 0 };
  private readonly moments = emptyMoments();
  private readonly pick = newPick();
  private readonly ctx: AnimContext = { snap: null as unknown as HoopsSnapshot, time: 0, moments: this.moments };

  constructor() {
    super(HOOPS_SCENE_KEY);
  }

  init(data: HoopsSceneData): void {
    this.ctrl = data.controller;
    this.onLayout = data.onLayout;
    this.popups = [];
    this.bodies = [];
    this.hoops = [];
    this.lastTick = -1;
    this.crowdShown = -1;
    this.artKey = '';
  }

  create(): void {
    this.makeSharedTextures();
    this.arena = this.add.image(0, 0, '__WHITE').setOrigin(0, 0).setDepth(DEPTH.arena);
    this.stand = this.add.image(0, 0, '__WHITE').setOrigin(0, 0).setDepth(DEPTH.people);
    this.bench = this.add.image(0, 0, '__WHITE').setOrigin(0, 0).setDepth(DEPTH.people);
    this.makeBodies();
    this.ballShadow = this.add.image(0, 0, SHADOW_TEX).setDepth(DEPTH.ballShadow);
    this.ball = this.add.image(0, 0, BALL_TEX, 0);
    this.ring = this.add.image(0, 0, RING_TEX).setDepth(DEPTH.ring);
    this.boundRing = this.add.image(0, 0, RING_THIN_TEX).setDepth(DEPTH.ring).setTint(HOOPS_COLOURS.bound).setAlpha(0.75);
    this.cover = this.add.graphics().setDepth(DEPTH.cover);
    this.relayout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    const r = this.ctrl.runner;
    r.onEvents = (events) => this.onSimEvents(events);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
      r.onEvents = null;
      for (const p of this.popups) p.text.destroy();
      this.popups = [];
    });
  }

  /** The ball, shadows and rings: the same at every layout, made once per game. */
  private makeSharedTextures(): void {
    if (!this.textures.exists(BALL_TEX)) upload(this, BALL_TEX, paintBall(), BALL_FRAMES, BALL_PX, BALL_PX);
    if (!this.textures.exists(SHADOW_TEX)) toTexture(this, SHADOW_TEX, paintShadow(16, 6));
    if (!this.textures.exists(RING_TEX)) toTexture(this, RING_TEX, paintRing(20, 8, 2));
    if (!this.textures.exists(RING_THIN_TEX)) toTexture(this, RING_THIN_TEX, paintRing(20, 8, 1));
  }

  /** One atlas per player (painted once per look and kept across restarts), a sprite and a shadow each. */
  private makeBodies(): void {
    const cur = this.ctrl.runner.cur;
    const keep = new Set<string>();
    for (const side of ['home', 'away'] as const) {
      const five = cur.players.filter((p) => p.side === side);
      const looks = teamLooks(five.map((p) => ({ side, name: p.name, num: p.num, pos: p.pos })));
      five.forEach((p, k) => {
        const look = looks[k]!;
        const key = atlasKey(look, side, p.num);
        keep.add(key);
        if (!this.textures.exists(key)) {
          upload(this, key, paintAtlas({ look, kit: kitFor(side), num: p.num }), ATLAS_FRAMES, FRAME_W, FRAME_H);
          // Sanity: the upload's grid matches the atlas's (cellOf is the painter's own map).
          const c = cellOf(ATLAS_FRAMES - 1);
          if (c.x + c.w > this.textures.get(key).getSourceImage().width) throw new Error('hoops atlas grid mismatch');
        }
        const sprite = this.add.image(0, 0, key, 0).setOrigin(ORIGIN_X / FRAME_W, ORIGIN_Y / FRAME_H);
        const shadow = this.add.image(0, 0, SHADOW_TEX).setDepth(DEPTH.shadow);
        this.bodies[p.id] = { sprite, shadow, look, motion: { speed: 0, cycle: p.id * 0.29, gather: -1 }, facing: { left: side === 'away', back: false }, gatherFrom: NaN, frame: -1 };
      });
    }
    // Atlases of players no longer on the floor (another pair of sides) are let go.
    for (const key of this.textures.getTextureKeys()) if (key.startsWith('hoops-p-') && !keep.has(key)) this.textures.remove(key);
  }

  private relayout(): void {
    const density = screenDensity();
    const cam = this.cameras.main;
    cam.setOrigin(0, 0);
    cam.setZoom(density);
    cam.setRoundPixels(true);
    this.layout = hoopsLayout({ w: this.scale.gameSize.width / density, h: this.scale.gameSize.height / density }, safeInsets(), density);
    const l = this.layout;
    const key = `${l.orientation}|${l.scale.toFixed(4)}|${l.artPx}|${l.liftPx.toFixed(4)}`;
    if (key !== this.artKey) {
      this.artKey = key;
      this.paintLayoutArt();
    }
    for (const b of this.bodies) {
      b.sprite.setScale(l.artPx);
      b.shadow.setScale(l.artPx);
    }
    this.ball.setScale(l.artPx);
    this.ballShadow.setScale(l.artPx);
    this.ring.setScale(l.artPx);
    this.boundRing.setScale(l.artPx);
    this.drawCover();
    this.onLayout(l);
  }

  /** The floor, the crowd and the hoops, for this layout's scale and way up. */
  private paintLayoutArt(): void {
    const l = this.layout;
    toTexture(this, ARENA_TEX, paintArena(l).buf);
    this.arena.setTexture(ARENA_TEX).setScale(l.artPx);
    this.standStrip = paintStand(l);
    this.benchStrip = paintBenches(l);
    upload(this, STAND_TEX, this.standStrip.buf, CROWD_FRAMES, this.standStrip.cellW, this.standStrip.cellH);
    upload(this, BENCH_TEX, this.benchStrip.buf, CROWD_FRAMES, this.benchStrip.cellW, this.benchStrip.cellH);
    this.stand.setTexture(STAND_TEX, 0).setScale(l.artPx);
    this.bench.setTexture(BENCH_TEX, 0).setScale(l.artPx);
    this.crowdShown = -1;
    for (const h of this.hoops) for (const p of h.parts) p.image.destroy();
    this.hoops = [];
    for (const dir of [1, -1] as const) {
      const parts = paintHoop(l, dir).map((part) => {
        const key = `hoops-hoop-${dir}-${part.name}`;
        upload(this, key, part.buf, part.frames, part.cellW, part.buf.h);
        const image = this.add.image(0, 0, key, 0).setOrigin(0, 0).setScale(l.artPx);
        return { part, image };
      });
      this.hoops.push({ dir, parts, front: parts.find((p) => p.part.name === 'rimFront')!.image, net: 0 });
    }
  }

  /** Outside the court window: covered (bodies, the ball's arc and all), so the scoreboard and panel read clean. */
  private drawCover(): void {
    const l = this.layout;
    const g = this.cover;
    g.clear();
    g.fillStyle(HOOPS_COLOURS.outside, 1);
    g.fillRect(0, 0, l.vp.w, l.court.y);
    g.fillRect(0, l.court.y + l.court.h, l.vp.w, l.vp.h - l.court.y - l.court.h);
    g.fillRect(0, l.court.y, l.court.x, l.court.h);
    g.fillRect(l.court.x + l.court.w, l.court.y, l.vp.w - l.court.x - l.court.w, l.court.h);
  }

  private onSimEvents(events: readonly HoopsEvent[]): void {
    const cur = this.ctrl.runner.cur;
    for (const e of events) {
      const p = popupFor(e, cur.players);
      if (!p) continue;
      // One pop-up at a time over a player; the newest replaces his last.
      for (const old of this.popups) if (old.player === p.player) old.age = POPUP_MS;
      const text = this.add
        .text(0, 0, p.text, { fontFamily: 'sans-serif', fontStyle: 'bold', fontSize: `${p.big ? Math.round(this.layout.popupPx * 1.25) : this.layout.popupPx}px`, color: p.big ? '#ffe14d' : '#ffffff', stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5, 1)
        .setResolution(this.layout.density)
        .setDepth(DEPTH.popup);
      this.popups.push({ text, player: p.player, age: 0 });
    }
  }

  override update(_time: number, delta: number): void {
    const r = this.ctrl.runner;
    r.update(delta);
    const alpha = !r.playing && r.alpha === 0 ? 1 : r.alpha;
    const prev = r.prev;
    const cur = r.cur;
    const l = this.layout;
    const bx = prev.ballAt.x + (cur.ballAt.x - prev.ballAt.x) * alpha;
    const target = cameraTarget(l, bx, cur.dir);
    // A seek or a step jumps the window; play eases it.
    const jumped = Math.abs(cur.tick - this.lastTick) > 1 || !r.playing;
    this.centreX = jumped ? target : this.centreX + (target - this.centreX) * Math.min(1, delta / CAMERA_EASE_MS);
    this.lastTick = cur.tick;
    const time = prev.tick + (cur.tick - prev.tick) * alpha;
    // Seconds of match time this frame drives the strides and dribbles (none while paused).
    const dt = r.playing ? (delta / 1000) * r.speed : 0;
    readMoments(r.history, cur.tick, this.moments);
    this.placeArena();
    this.drawHoops(time);
    this.drawCrowd(cur, time);
    this.drawBodies(prev, cur, alpha, time, dt);
    this.drawPopups(delta, prev, cur, alpha);
  }

  private placeArena(): void {
    const l = this.layout;
    const corner = arenaCorner(arenaMap(l));
    const o = toScreenInto(l, this.centreX, corner.x, corner.y, this.pt);
    const x = snapPx(l, o.x);
    const y = snapPx(l, o.y);
    this.arena.setPosition(x, y);
    if (this.standStrip) this.stand.setPosition(x + this.standStrip.i0 * l.artPx, y + this.standStrip.j0 * l.artPx);
    if (this.benchStrip) this.bench.setPosition(x + this.benchStrip.i0 * l.artPx, y + this.benchStrip.j0 * l.artPx);
  }

  private drawHoops(time: number): void {
    const l = this.layout;
    for (const h of this.hoops) {
      const hoop = hoopAt(h.dir);
      const a = toScreenInto(l, this.centreX, hoop.x, hoop.y, this.pt);
      const ax = snapPx(l, a.x);
      const ay = snapPx(l, a.y);
      const shake = rimShake(this.moments, time, h.dir) * l.artPx;
      for (const { part, image } of h.parts) {
        const wobble = part.name === 'rimFront' || part.name === 'rimBack' ? shake : 0;
        image.setPosition(ax - part.ax * l.artPx + wobble, ay - part.ay * l.artPx);
        // By where each piece stands: the stanchion and the board by their own floor point; the rim's halves either side of the ball.
        const base = ay + part.floorDy;
        image.setDepth(part.name === 'stanchion' ? base - 0.03 : part.name === 'board' ? base - 0.02 : part.name === 'rimBack' ? base - 0.01 : base + 0.01);
      }
      const f = netFrame(this.moments, time, h.dir);
      if (f !== h.net) {
        h.net = f;
        h.front.setFrame(f);
      }
    }
  }

  private drawCrowd(cur: HoopsSnapshot, time: number): void {
    const m = crowdMood(cur, this.moments, time);
    const f = crowdFrame(m.mood, m.beat);
    if (f === this.crowdShown) return;
    this.crowdShown = f;
    this.stand.setFrame(f);
    this.bench.setFrame(f);
  }

  private drawBodies(prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, time: number, dt: number): void {
    const l = this.layout;
    const pick = this.pick;
    const ctx = this.ctx;
    ctx.snap = cur;
    ctx.time = time;
    const span = (cur.tick - prev.tick) * TICK_S;
    const holder = cur.ball.kind === 'held' ? cur.ball.by : -1;
    let holderX = 0;
    let holderY = 0;
    let holderDepth = 0;
    let holderBack = false;
    let holderLeft = false;
    let holderLift = 0;
    let holderAnim = pick.anim;
    let holderFrame = 0;
    let holderTall = 0;
    let holderCycle = 0;
    for (let i = 0; i < cur.players.length; i++) {
      const p = cur.players[i]!;
      const q = prev.players[i]!;
      const b = this.bodies[i]!;
      const x = q.at.x + (p.at.x - q.at.x) * alpha;
      const y = q.at.y + (p.at.y - q.at.y) * alpha;
      b.motion.speed = span > 0 ? Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y) / span : 0;
      // A shooter's gather, timed from when it was first seen.
      const gathering = cur.phase === 'shot' && holder === i;
      if (!gathering) b.gatherFrom = NaN;
      else if (Number.isNaN(b.gatherFrom) || time < b.gatherFrom) b.gatherFrom = time;
      b.motion.gather = gathering ? (time - b.gatherFrom) * TICK_S : -1;
      pickAnim(i, b.motion, ctx, pick);
      b.motion.cycle += dt * cycleRate(pick.anim, b.motion.speed);
      if (lookAt(cur, i, pick, this.vec)) {
        planToScreen(l.orientation, this.vec.x, this.vec.y, this.vec);
        faceToward(this.vec.x, this.vec.y, b.facing);
      }
      const frame = frameIndex(pick.anim, pick.frame, b.facing.back ? 'back' : 'front', b.facing.left);
      if (frame !== b.frame) {
        b.frame = frame;
        b.sprite.setFrame(frame);
      }
      const s = toScreenInto(l, this.centreX, x, y, this.pt);
      const sx = snapPx(l, s.x);
      const sy = snapPx(l, s.y);
      const up = snapPx(l, pick.lift * l.liftPx);
      const depth = sy + i * 1e-3;
      b.sprite.setPosition(sx, sy - up).setDepth(depth);
      const shrink = 1 / (1 + pick.lift * 0.9);
      b.shadow.setPosition(sx, sy).setScale(l.artPx * shrink).setAlpha(0.6 + 0.4 * shrink);
      if (i === holder) {
        holderX = sx;
        holderY = sy;
        holderDepth = depth;
        holderBack = b.facing.back;
        holderLeft = b.facing.left;
        holderLift = up;
        holderAnim = pick.anim;
        holderFrame = pick.frame;
        holderTall = b.look.tall;
        holderCycle = b.motion.cycle;
      }
    }
    this.drawRings(prev, cur, alpha, holder, holderX, holderY);
    this.drawBall(prev, cur, alpha, dt, holder, holderX, holderY, holderDepth, holderBack, holderLeft, holderLift, holderAnim, holderFrame, holderTall, holderCycle);
  }

  private drawRings(prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, holder: number, hx: number, hy: number): void {
    const l = this.layout;
    this.ring.setVisible(holder >= 0);
    if (holder >= 0) {
      const urgent = cur.clock.shot !== null && cur.clock.shot <= URGENT_S && cur.phase !== 'interval' && cur.phase !== 'over';
      this.ring.setPosition(hx, hy).setTint(urgent ? HOOPS_COLOURS.urgent : HOOPS_COLOURS.ring);
    }
    // Who the ball is going to (a pass) or who is going for it (loose): a thin ring.
    const bound = cur.ball.kind === 'pass' ? cur.ball.receiver : cur.ball.kind === 'loose' ? cur.ball.chaser : -1;
    this.boundRing.setVisible(bound >= 0);
    if (bound >= 0) {
      const p = cur.players[bound]!;
      const q = prev.players[bound]!;
      const s = toScreenInto(l, this.centreX, q.at.x + (p.at.x - q.at.x) * alpha, q.at.y + (p.at.y - q.at.y) * alpha, this.pt);
      this.boundRing.setPosition(snapPx(l, s.x), snapPx(l, s.y));
    }
  }

  private drawBall(
    prev: HoopsSnapshot,
    cur: HoopsSnapshot,
    alpha: number,
    dt: number,
    holder: number,
    hx: number,
    hy: number,
    hDepth: number,
    hBack: boolean,
    hLeft: boolean,
    hLift: number,
    hAnim: string,
    hFrame: number,
    hTall: number,
    hCycle: number,
  ): void {
    const l = this.layout;
    const a = l.artPx;
    const r = (BALL_PX / 2) * a;
    let x: number;
    let y: number;
    let groundY: number;
    let depth: number;
    let height: number;
    const side = hLeft ? -1 : 1;
    if (holder >= 0) {
      // In his hands: where the animation puts them.
      groundY = hy;
      if (hAnim === 'dribble') {
        const hand = dribbleHand(hFrame, hTall);
        const top = -hand.y * a;
        height = r + (top - r) * dribbleHeight(hCycle);
        x = hx + side * hand.x * a;
        this.spin = Math.floor(hCycle * BALL_FRAMES * 0.5);
      } else if (hAnim === 'jumpShot' || hAnim === 'rebound' || hAnim === 'dunk') {
        height = (hAnim === 'rebound' ? 26 : 30) * a + hTall * a + hLift;
        x = hx + side * a;
      } else {
        const chest = chestOf(hTall);
        height = -chest.y * a + hLift;
        x = hx + side * chest.x * a;
      }
      y = groundY - height;
      // Behind him when we see his back.
      depth = hDepth + (hBack ? -0.0005 : 0.0005);
    } else {
      const bx = prev.ballAt.x + (cur.ballAt.x - prev.ballAt.x) * alpha;
      const by = prev.ballAt.y + (cur.ballAt.y - prev.ballAt.y) * alpha;
      const lift = prev.ballLift + (cur.ballLift - prev.ballLift) * alpha;
      const s = toScreenInto(l, this.centreX, bx, by, this.pt);
      x = s.x;
      groundY = s.y;
      height = lift * l.liftPx;
      y = groundY - height;
      depth = groundY + 0.5;
      // At a rim, between its back and its front (through the net on a make).
      for (const dir of [1, -1] as const) {
        const h = hoopAt(dir);
        if (lift > 2.2 && Math.hypot(bx - h.x, by - h.y) < 0.9) depth = snapPx(l, toScreenInto(l, this.centreX, h.x, h.y, this.vec).y);
      }
      const k = cur.ball.kind;
      this.spin += dt * (k === 'shot' ? 9 : k === 'loose' ? 14 : k === 'pass' ? 11 : 4) * BALL_FRAMES * 0.25;
    }
    // A high arc near the far sideline would leave the window: its top is eased flatter instead.
    height = keepInWindow(height, groundY - l.court.y - r);
    y = groundY - height;
    this.ball.setPosition(snapPx(l, x), snapPx(l, y)).setDepth(depth).setFrame(((Math.floor(this.spin) % BALL_FRAMES) + BALL_FRAMES) % BALL_FRAMES);
    const shrink = 1 / (1 + (height / l.liftPx) * 0.55);
    this.ballShadow.setPosition(snapPx(l, x), snapPx(l, groundY)).setScale(a * 0.6 * shrink).setAlpha(Math.max(0.25, shrink));
  }

  private drawPopups(delta: number, prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number): void {
    const l = this.layout;
    let keep = 0;
    for (let k = 0; k < this.popups.length; k++) {
      const p = this.popups[k]!;
      p.age += delta;
      if (p.age >= POPUP_MS) {
        p.text.destroy();
        continue;
      }
      this.popups[keep++] = p;
      const q = cur.players[p.player]!;
      const o = prev.players[p.player]!;
      const s = toScreenInto(l, this.centreX, o.at.x + (q.at.x - o.at.x) * alpha, o.at.y + (q.at.y - o.at.y) * alpha, this.pt);
      const rise = (Math.min(p.age, POPUP_MS) / POPUP_MS) * POPUP_RISE;
      const pos = clampPopup(l, s.x, s.y - l.figureH - 4 - rise, p.text.width, p.text.height);
      p.text.setPosition(pos.x, pos.y + p.text.height / 2).setAlpha(Math.max(0, 1 - Math.max(0, p.age - POPUP_MS * 0.7) / (POPUP_MS * 0.3)));
    }
    this.popups.length = keep;
  }
}
