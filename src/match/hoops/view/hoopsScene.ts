// src/match/hoops/view/hoopsScene.ts — the basketball lab's Phaser scene. The art is
// pixel art painted in code (art/*): the arena, a hoop at each end, ten chibi players and
// the ball, with the rugby match's crowd and benches round them, uploaded as textures
// once and drawn as images. World units are art px, in layout.ts's isometric projection;
// the camera shows the court window at a whole number of canvas px per art px and follows
// play. Every frame the scene reads the Runner's two snapshots, asks anim.ts what each body
// is doing, and moves, flips and re-frames the images: nothing is drawn in the loop. The scoreboard, the panel and the full-time card are DOM.
import Phaser from 'phaser';
import { TICK_S } from '../../core/engine';
import { screenDensity } from '../../../world/viewport';
import { toTexture, type PixelBuffer } from '../../../art/pixel';
import { buildCrowdAtlas, CROWD_VIEWS, crowdFrameName, fanSpot, type CrowdFrame, type CrowdView } from '../../../art/match/crowd';
import { FAN_PX } from '../../../art/match/fans';
import { fineBlitter } from '../../../scenes/fineBlitter';
import { hoopAt, type Dir } from '../court';
import { HOOPS } from '../knobs';
import type { HoopLabController } from '../lab/controller';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { cameraTarget, courtToWorld, FIGURE_ART_PX, headingToScreen, hoopsLayout, keepInWindow, LIFT_PX, panCamera, popupClearOf, snapPx, type HoopsLayout, type Insets, type Rect } from './layout';
import { popupFor } from './popups';
import { crowdMood, cycleRate, dribbleHeight, emptyMoments, faceToward, lookAt, netFrame, newPick, pickAnim, readMoments, rimShake, spriteView, type AnimContext, type Facing, type Motion } from './anim';
import { arenaMap, paintArena } from './art/arena';
import { BALL_FRAMES, BALL_PX, paintBall, paintRing, paintShadow } from './art/ball';
import { BENCH_FRAMES, benchFrame, crowd, CROWD_HZ, fanPose, paintCourtside, standShirts, type Courtside, type Fan } from './art/crowd';
import { paintHoop, type HoopPart } from './art/hoop';
import { atlasKey, kitFor, teamLooks, type HoopsLook } from './art/look';
import { ATLAS_FRAMES, cellOf, chestOf, dribbleHand, FRAME_H, FRAME_W, frameIndex, ORIGIN_X, ORIGIN_Y, paintAtlas } from './art/players';

export interface HoopsSceneData {
  controller: HoopLabController;
  /** Told the layout whenever it changes, so the DOM panel can take its rectangle. */
  onLayout: (l: HoopsLayout) => void;
}

export const HOOPS_SCENE_KEY = 'HoopLab';

/** The scene's own colours: the dark over the stands, the ball-handler's ring (red in the last seconds of the shot clock). */
export const HOOPS_COLOURS = {
  outside: 0x161a2a,
  ring: 0xffe14d,
  urgent: 0xff4a3d,
  bound: 0xffffff,
} as const;

/** How long a pop-up stays up, ms, and how far it rises, world px. */
const POPUP_MS = 1400;
const POPUP_RISE = 9;
/** The ring and the air a shot drops through, world px about the rim's centre: pop-ups keep off it. */
const RING_CLEAR = { w: 20, up: 16, h: 28 } as const;
/** More ticks than this between two frames is a seek, not play. */
const MOST_TICKS = 12;
/** The shot clock turns the ring red at this many seconds. */
const URGENT_S = 3;
/** Draw order: the arena, the far crowd, shadows and rings, then bodies and hoops by where they stand (world y); the near side's people and the pop-ups on top. */
const DEPTH = { arena: -10_000, farCrowd: -9_000, shadow: -5_000, ring: -4_999, ballShadow: -4_998, courtside: 1e5, nearCrowd: 1e5 + 1, popup: 1e6 } as const;
/** Shadows and rings lie on the floor: twice as wide as they are high. World px. */
const SHADOW = { w: 18, h: 9 } as const;
const RING = { w: 26, h: 13 } as const;

const BALL_TEX = 'hoops-ball';
const SHADOW_TEX = 'hoops-shadow';
const RING_TEX = 'hoops-ring';
const RING_THIN_TEX = 'hoops-ring-thin';
const ARENA_TEX = 'hoops-arena';
const COURTSIDE_TEX = 'hoops-courtside-';
const HOOP_TEX = 'hoops-hoop-';
const CROWD_TEX: Readonly<Record<CrowdView, string>> = { front: 'hoops-crowd-front', back: 'hoops-crowd-back' };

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
  /** Its floor point in the world. */
  x: number;
  y: number;
  parts: { part: HoopPart; image: Phaser.GameObjects.Image }[];
  front: Phaser.GameObjects.Image;
  net: number;
}

interface SeatedFan {
  fan: Fan;
  bob: Phaser.GameObjects.Bob;
  y: number;
  frame: CrowdFrame;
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
  private hoops: HoopView[] = [];
  private fans: SeatedFan[] = [];
  private courtside: Courtside[] = [];
  private benches: { side: 'home' | 'away'; image: Phaser.GameObjects.Image }[] = [];
  private bodies: Body[] = [];
  private ball!: Phaser.GameObjects.Image;
  private ballShadow!: Phaser.GameObjects.Image;
  private ring!: Phaser.GameObjects.Image;
  private boundRing!: Phaser.GameObjects.Image;
  private popups: LivePopup[] = [];
  /** The world point at the middle of the court window, as it eases along. */
  private readonly cam = { x: 0, y: 0 };
  /** The window in the world this frame. */
  private readonly window: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private lastTick = -1;
  /** The court knobs the arena and hoops on file were painted to. */
  private courtKey = '';
  private crowdShown = NaN;
  private spin = 0;
  // Scratch, reused every frame.
  private readonly pt = { x: 0, y: 0 };
  private readonly ringBox = { x: 0, y: 0, w: RING_CLEAR.w, h: RING_CLEAR.h };
  private readonly vec = { x: 0, y: 0 };
  private readonly target = { x: 0, y: 0 };
  private readonly pose: { frame: CrowdFrame; lift: number } = { frame: 0, lift: 0 };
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
    this.fans = [];
    this.benches = [];
    this.lastTick = -1;
    this.crowdShown = NaN;
  }

  create(): void {
    this.makeSharedTextures();
    this.dropStaleCourt();
    this.makeArena();
    this.makeCrowd();
    this.makeHoops();
    this.makeBodies();
    this.ballShadow = this.add.image(0, 0, SHADOW_TEX).setDepth(DEPTH.ballShadow);
    this.ball = this.add.image(0, 0, BALL_TEX, 0);
    this.ring = this.add.image(0, 0, RING_TEX).setDepth(DEPTH.ring);
    this.boundRing = this.add.image(0, 0, RING_THIN_TEX).setDepth(DEPTH.ring).setTint(HOOPS_COLOURS.bound).setAlpha(0.75);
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

  /** The ball, shadows and rings, made once per game. */
  private makeSharedTextures(): void {
    if (!this.textures.exists(BALL_TEX)) upload(this, BALL_TEX, paintBall(), BALL_FRAMES, BALL_PX, BALL_PX);
    if (!this.textures.exists(SHADOW_TEX)) toTexture(this, SHADOW_TEX, paintShadow(SHADOW.w, SHADOW.h));
    if (!this.textures.exists(RING_TEX)) toTexture(this, RING_TEX, paintRing(RING.w, RING.h, 2));
    if (!this.textures.exists(RING_THIN_TEX)) toTexture(this, RING_THIN_TEX, paintRing(RING.w, RING.h, 1));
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
        this.bodies[p.id] = { sprite, shadow, look, motion: { speed: 0, cycle: p.id * 0.29, gather: -1 }, facing: { view: side === 'home' ? 'front' : 'back', left: side === 'away' }, gatherFrom: NaN, frame: -1 };
      });
    }
    // Atlases of players no longer on the floor (another pair of sides) are let go.
    for (const key of this.textures.getTextureKeys()) if (key.startsWith('hoops-p-') && !keep.has(key)) this.textures.remove(key);
  }

  /** A Flag can carry its own court (a wider arc, a deeper hoop): when the knobs have moved, what was painted to the old ones goes. */
  private dropStaleCourt(): void {
    const key = JSON.stringify(HOOPS.court);
    if (key === this.courtKey) return;
    this.courtKey = key;
    for (const k of this.textures.getTextureKeys()) if (k === ARENA_TEX || k.startsWith(COURTSIDE_TEX) || k.startsWith(HOOP_TEX)) this.textures.remove(k);
  }

  /** The floor and everything built round it: one picture, kept across restarts. */
  private makeArena(): void {
    const map = arenaMap();
    if (!this.textures.exists(ARENA_TEX)) toTexture(this, ARENA_TEX, paintArena().buf);
    this.add.image(map.x, map.y, ARENA_TEX).setOrigin(0, 0).setDepth(DEPTH.arena);
  }

  /** The crowd in its seats, one blitter a view as the rugby match has it, and the people beyond the near sideline. */
  private makeCrowd(): void {
    const blitters = {} as Record<CrowdView, Phaser.GameObjects.Blitter>;
    for (const view of CROWD_VIEWS) {
      const key = CROWD_TEX[view];
      if (!this.textures.exists(key)) {
        const { buf, frames } = buildCrowdAtlas(standShirts(), view);
        toTexture(this, key, buf);
        const tex = this.textures.get(key);
        for (const f of frames) tex.add(f.name, 0, f.x, f.y, f.w, f.h);
      }
      blitters[view] = fineBlitter(this, key, FAN_PX).setDepth(view === 'front' ? DEPTH.farCrowd : DEPTH.nearCrowd);
    }
    for (const fan of crowd()) {
      const at = fanSpot(fan);
      const bob = blitters[fan.view].create(at.x, at.y, crowdFrameName(fan.member, 0));
      bob.setFlipX(fan.flip);
      this.fans.push({ fan, bob, y: at.y, frame: 0 });
    }
    const missing = !this.textures.exists(COURTSIDE_TEX + 'table');
    if (missing) this.courtside = paintCourtside();
    for (const c of this.courtside) {
      const key = COURTSIDE_TEX + c.name;
      if (missing) upload(this, key, c.buf, c.frames, c.cellW, c.buf.h);
      const image = this.add.image(c.x, c.y, key, 0).setOrigin(0, 0).setDepth(DEPTH.courtside);
      if (c.side && c.frames === BENCH_FRAMES) this.benches.push({ side: c.side, image });
    }
  }

  private makeHoops(): void {
    for (const dir of [1, -1] as const) {
      const at = hoopAt(dir);
      const w = courtToWorld(at.x, at.y);
      const x = Math.round(w.x);
      const y = Math.round(w.y);
      const parts = paintHoop(dir).map((part) => {
        const key = `${HOOP_TEX}${dir}-${part.name}`;
        if (!this.textures.exists(key)) upload(this, key, part.buf, part.frames, part.cellW, part.buf.h);
        // By where each piece stands: the stanchion and the board by their own floor point; the rim's halves either side of the ball.
        const depth = y + part.floorDy + (part.name === 'rimBack' ? -0.01 : part.name === 'rimFront' ? 0.01 : 0);
        return { part, image: this.add.image(x - part.ax, y - part.ay, key, 0).setOrigin(0, 0).setDepth(depth) };
      });
      this.hoops.push({ dir, x, y, parts, front: parts.find((p) => p.part.name === 'rimFront')!.image, net: 0 });
    }
  }

  private relayout(): void {
    const density = screenDensity();
    this.layout = hoopsLayout({ w: this.scale.gameSize.width / density, h: this.scale.gameSize.height / density }, safeInsets(), density);
    const l = this.layout;
    // The camera covers the court window alone, so nothing it shows runs under the scoreboard or the panel.
    const cam = this.cameras.main;
    cam.setViewport(Math.round(l.court.x * density), Math.round(l.court.y * density), Math.round(l.court.w * density), Math.round(l.court.h * density));
    cam.setOrigin(0, 0);
    cam.setZoom(l.zoom);
    // Positions are snapped to the canvas grid here (snapPx); Phaser's own rounding is to whole art px, coarser.
    cam.setRoundPixels(false);
    cam.setBackgroundColor(HOOPS_COLOURS.outside);
    // The next frame frames play afresh.
    this.lastTick = -1;
    this.onLayout(l);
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
        .setScale(1 / this.layout.artPx)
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
    // Seconds of match time this frame: it drives the strides, the dribbles and the camera (none while paused).
    const dt = r.playing ? (delta / 1000) * r.speed : 0;
    // A seek, a step or a new layout jumps the window; play eases it, and a pause or full time leaves it where it is.
    cameraTarget(l, cur, this.target);
    const jumped = this.lastTick < 0 || cur.tick < this.lastTick || cur.tick - this.lastTick > MOST_TICKS || (!r.playing && !cur.finished && cur.tick !== this.lastTick);
    if (jumped) {
      this.cam.x = this.target.x;
      this.cam.y = this.target.y;
    } else panCamera(this.cam, this.target, dt);
    // After a seek the old pop-ups are about another moment; one from this very frame is not.
    if (cur.tick < this.lastTick || cur.tick - this.lastTick > MOST_TICKS) for (const p of this.popups) if (p.age > 0) p.age = POPUP_MS;
    this.lastTick = cur.tick;
    this.placeCamera();
    const time = prev.tick + (cur.tick - prev.tick) * alpha;
    readMoments(r.history, cur.tick, this.moments);
    this.drawHoops(time);
    this.drawCrowd(cur, time);
    this.drawBodies(prev, cur, alpha, time, dt);
    this.drawPopups(delta, prev, cur, alpha);
  }

  private placeCamera(): void {
    const l = this.layout;
    const w = this.window;
    w.w = l.view.w;
    w.h = l.view.h;
    w.x = snapPx(l, this.cam.x - w.w / 2);
    w.y = snapPx(l, this.cam.y - w.h / 2);
    this.cameras.main.setScroll(w.x, w.y);
  }

  private drawHoops(time: number): void {
    for (const h of this.hoops) {
      const shake = rimShake(this.moments, time, h.dir);
      for (const { part, image } of h.parts) if (part.name === 'rimFront' || part.name === 'rimBack') image.setX(h.x - part.ax + shake);
      const f = netFrame(this.moments, time, h.dir);
      if (f !== h.net) {
        h.net = f;
        h.front.setFrame(f);
      }
    }
  }

  private drawCrowd(cur: HoopsSnapshot, time: number): void {
    const m = crowdMood(cur, this.moments, time);
    for (const b of this.benches) b.image.setFrame(benchFrame(b.side, m.mood, m.beat));
    // The stands move on their own slower beat.
    const tick = Math.floor(time * TICK_S * CROWD_HZ);
    const key = tick * 3 + (m.mood === 'calm' ? 0 : m.mood === 'home' ? 1 : 2);
    if (key === this.crowdShown) return;
    this.crowdShown = key;
    for (const s of this.fans) {
      fanPose(s.fan, tick, m.mood, this.pose);
      s.bob.y = s.y - this.pose.lift * FAN_PX;
      if (this.pose.frame === s.frame) continue;
      s.frame = this.pose.frame;
      s.bob.setFrame(crowdFrameName(s.fan.member, this.pose.frame));
    }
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
        headingToScreen(this.vec.x, this.vec.y, this.vec);
        faceToward(this.vec.x, this.vec.y, b.facing);
      }
      const frame = frameIndex(pick.anim, pick.frame, spriteView(b.facing.view), b.facing.left);
      if (frame !== b.frame) {
        b.frame = frame;
        b.sprite.setFrame(frame);
      }
      const s = courtToWorld(x, y, 0, this.pt);
      const sx = snapPx(l, s.x);
      const sy = snapPx(l, s.y);
      const up = snapPx(l, pick.lift * LIFT_PX);
      const depth = sy + i * 1e-3;
      b.sprite.setPosition(sx, sy - up).setDepth(depth);
      const shrink = 1 / (1 + pick.lift * 0.9);
      b.shadow.setPosition(sx, sy).setScale(shrink).setAlpha(0.6 + 0.4 * shrink);
      if (i === holder) {
        holderX = sx;
        holderY = sy;
        holderDepth = depth;
        holderBack = b.facing.view === 'back';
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
      const s = courtToWorld(q.at.x + (p.at.x - q.at.x) * alpha, q.at.y + (p.at.y - q.at.y) * alpha, 0, this.pt);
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
    const r = BALL_PX / 2;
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
        const top = -hand.y;
        height = r + (top - r) * dribbleHeight(hCycle);
        x = hx + side * hand.x;
        this.spin = Math.floor(hCycle * BALL_FRAMES * 0.5);
      } else if (hAnim === 'jumpShot' || hAnim === 'rebound' || hAnim === 'dunk') {
        height = (hAnim === 'rebound' ? 26 : 30) + hTall + hLift;
        x = hx + side;
      } else {
        const chest = chestOf(hTall);
        height = -chest.y + hLift;
        x = hx + side * chest.x;
      }
      y = groundY - height;
      // Behind him when we see his back.
      depth = hDepth + (hBack ? -0.0005 : 0.0005);
    } else {
      const bx = prev.ballAt.x + (cur.ballAt.x - prev.ballAt.x) * alpha;
      const by = prev.ballAt.y + (cur.ballAt.y - prev.ballAt.y) * alpha;
      const lift = prev.ballLift + (cur.ballLift - prev.ballLift) * alpha;
      const s = courtToWorld(bx, by, 0, this.pt);
      x = s.x;
      groundY = s.y;
      height = lift * LIFT_PX;
      y = groundY - height;
      depth = groundY + 0.5;
      // At a rim, between its back and its front (through the net on a make).
      if (lift > 2.2) for (const h of this.hoops) if (Math.hypot(x - h.x, groundY - h.y) < 9) depth = h.y;
      const k = cur.ball.kind;
      this.spin += dt * (k === 'shot' ? 9 : k === 'loose' ? 14 : k === 'pass' ? 11 : 4) * BALL_FRAMES * 0.25;
    }
    // A high arc would leave the window: its top is eased flatter instead.
    height = keepInWindow(height, groundY - this.window.y - r);
    y = groundY - height;
    this.ball.setPosition(snapPx(l, x), snapPx(l, y)).setDepth(depth).setFrame(((Math.floor(this.spin) % BALL_FRAMES) + BALL_FRAMES) % BALL_FRAMES);
    const shrink = 1 / (1 + (height / LIFT_PX) * 0.55);
    this.ballShadow.setPosition(snapPx(l, x), snapPx(l, groundY)).setScale(0.6 * shrink).setAlpha(Math.max(0.25, shrink));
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
      const s = courtToWorld(o.at.x + (q.at.x - o.at.x) * alpha, o.at.y + (q.at.y - o.at.y) * alpha, 0, this.pt);
      const rise = (Math.min(p.age, POPUP_MS) / POPUP_MS) * POPUP_RISE;
      const h = p.text.displayHeight;
      const x = s.x;
      const y = s.y - FIGURE_ART_PX - 4 - rise - h / 2;
      // Over his head, but never over the ring: a close shot is still seen going in.
      const hoop = hoopAt(q.at.x > HOOPS.court.length / 2 ? 1 : -1);
      const rim = courtToWorld(hoop.x, hoop.y, HOOPS.court.rimHeight, this.pt);
      this.ringBox.x = rim.x - RING_CLEAR.w / 2;
      this.ringBox.y = rim.y - RING_CLEAR.up;
      const pos = popupClearOf(this.window, this.ringBox, x, y, p.text.displayWidth, h);
      p.text.setPosition(snapPx(l, pos.x), snapPx(l, pos.y + h / 2)).setAlpha(Math.max(0, 1 - Math.max(0, p.age - POPUP_MS * 0.7) / (POPUP_MS * 0.3)));
    }
    this.popups.length = keep;
  }
}
