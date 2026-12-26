// src/match/hoops/view/hoopsScene.ts — the basketball lab's Phaser scene. The art is
// pixel art painted in code (art/*): the arena, a hoop at each end, ten players drawn with
// the rugby match's chibi painters and the ball, with the rugby match's crowd and benches
// round them. World units are art px, in layout.ts's isometric projection; the camera shows
// the court window at a whole number of canvas px per art px and follows play. The floor,
// hoops, crowd and ball are textures uploaded once; each player has a small canvas that
// takes his next picture when it changes, painted the first time it is wanted and kept
// (art/hooper/frames.ts). Every frame the scene reads the Runner's two snapshots, asks
// stage.ts where everyone and the ball are and what they show, and puts them there. The
// scoreboard, the panel and the full-time card are DOM.
import Phaser from 'phaser';
import { TICK_S, type Runner } from '../../core/engine';
import { screenDensity } from '../../../world/viewport';
import { PixelBuffer, toTexture } from '../../../art/pixel';
import { buildCrowdAtlas, CROWD_VIEWS, crowdFrameName, fanSpot, type CrowdFrame, type CrowdView } from '../../../art/match/crowd';
import { FAN_PX } from '../../../art/match/fans';
import { fineBlitter } from '../../../scenes/fineBlitter';
import { hoopAt, type Dir } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { cameraTarget, courtToWorld, FIGURE_ART_PX, guardBall, hoopsLayout, keepInWindow, LIFT_PX, panCamera, popupClearOf, snapPx, type HoopsLayout, type Insets, type Rect } from './layout';
import { dunkLine, popupFor } from './popups';
import { PlayMarks } from './playMarks';
import { crowdMood, isDunk, netFrame, readMoments, rimBend, rimShake } from './anim';
import { HOOPER_SCALE, Stage, tipped } from './stage';
import type { Show } from './show/choreo';
import { bigShot, calmDevice, playback, slowMotion, type Playback } from './moment';
import { ShowFx, type ShowSight } from './show/fx';
import { callFor, isDunkMake, STYLES } from './show/styles';
import { KIT_BASE } from './art/look';
import { arenaMap, paintArena } from './art/arena';
import { HOUSE, type Venue } from './art/hall';
import { HallLights } from './lights';
import { paintRing, paintShadow } from './art/floorMarks';
import { crowd, CROWD_HZ, fanPose, paintCourtside, standShirts, type Courtside, type Fan } from './art/crowd';
import { paintHoop, type HoopPart } from './art/hoop';
import { BALL_CELL, BALL_TURNS, FRAME_H, FRAME_W, ORIGIN_X, ORIGIN_Y, paintBasketball, type Hooper } from './art/hooper/body';
import type { HooperPicture } from './art/hooper/picture';
import { HooperFrames, type Worn } from './art/hooper/frames';
import type { LookFor } from './art/hooper/cast';

export interface HoopsSceneData {
  /** Whatever drives the match: the lab's controller or a club fixture's. */
  controller: { readonly runner: Runner<HoopsSnapshot> };
  /** The players' own looks, when they have them. */
  lookFor?: LookFor;
  /** The home court it is played in, for a club match. It changes the picture only. */
  venue?: Venue;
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
/** A dunk: the camera leans in to this many times its zoom at most and never to a window shorter than `tall` world px, on a point this far over the floor under the ring (metres), and time stops this long at the ring (ms, by how big a moment it is). */
const LEAN = { most: 2, tall: 145, up: 3.7, stop: [70, 95, 125] } as const;
/** The shot clock turns the ring red at this many seconds. */
const URGENT_S = 3;
/** Draw order: the arena, the far crowd, a set play's routes, shadows and rings, then bodies and hoops by where they stand (world y); the near side's people and the pop-ups on top. */
const DEPTH = { arena: -10_000, farCrowd: -9_000, shadow: -5_000, play: -5_001, ring: -4_999, ballShadow: -4_998, courtside: 1e5, nearCrowd: 1e5 + 1, popup: 1e6 } as const;
/** Shadows and rings lie on the floor: twice as wide as they are high. World px. */
const SHADOW = { w: 18, h: 9 } as const;
const RING = { w: 26, h: 13 } as const;

const BALL_TEX = 'hoops-ball';
const PLAYER_TEX = 'hoops-player-';
const BENCH_TEX = 'hoops-bench-';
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

interface Body extends Worn {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  /** His own small canvas, and the pixels waiting to go on it. */
  canvas: Phaser.Textures.CanvasTexture;
  image: ImageData;
  pixels: PixelBuffer;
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
  private ctrl!: HoopsSceneData['controller'];
  private lookFor: LookFor | undefined;
  private venue: Venue = HOUSE;
  private hallLights: HallLights | null = null;
  private onLayout!: (l: HoopsLayout) => void;
  private layout!: HoopsLayout;
  private hoops: HoopView[] = [];
  private fans: SeatedFan[] = [];
  private courtside: Courtside[] = [];
  protected stage!: Stage;
  private bodies: Body[] = [];
  /** The ten off the court, by their seats. */
  private bench: Body[] = [];
  /** How to play what was on screen last frame, and the point the camera leans in on. */
  private how: Playback = { pace: 1, focus: 0 };
  private readonly aim = { x: 0, y: 0 };
  /** Every picture painted so far, bounded; it outlives a restart. */
  private readonly frames = new HooperFrames();
  protected ball!: Phaser.GameObjects.Image;
  private ballShadow!: Phaser.GameObjects.Image;
  private ring!: Phaser.GameObjects.Image;
  private boundRing!: Phaser.GameObjects.Image;
  private popups: LivePopup[] = [];
  /** The world point at the middle of the court window, as it eases along. */
  private readonly cam = { x: 0, y: 0 };
  /** The window in the world this frame. */
  private readonly window: Rect = { x: 0, y: 0, w: 0, h: 0 };
  /** Extra space above a flight eases away as the ball comes down. */
  private headroom = 0;
  private lastTick = -1;
  /** The court knobs and colours the arena and hoops on file were painted to. */
  private courtKey = '';
  private crowdShown = NaN;
  /** The device asks for less motion: the stands stand and sit without jumping, and pop-ups stay where they come up. */
  private calm = false;
  private spin = 0;
  private playMarks!: PlayMarks;
  private fx!: ShowFx;
  private readonly sight: ShowSight = { show: null, focus: 0, ball: { x: 0, y: 0 }, man: { x: 0, ground: 0, up: 0 }, rim: { x: 0, y: 0 }, window: this.window, sprite: null, colour: 0xffffff };
  private lastShow: Show | null = null;
  private shownTick = -1;
  /** The time on screen last frame, ticks. */
  private lastTime = NaN;
  // Scratch, reused every frame.
  private readonly pt = { x: 0, y: 0 };
  private readonly ringBox = { x: 0, y: 0, w: RING_CLEAR.w, h: RING_CLEAR.h };
  private readonly target = { x: 0, y: 0 };
  private readonly pose: { frame: CrowdFrame; lift: number } = { frame: 0, lift: 0 };

  constructor(key: string = HOOPS_SCENE_KEY) {
    super(key);
  }

  init(data: HoopsSceneData): void {
    this.ctrl = data.controller;
    this.lookFor = data.lookFor;
    this.venue = data.venue ?? HOUSE;
    // The lab's court is lit flat; a club's has its own lights.
    this.hallLights = data.venue ? new HallLights(this, data.venue.level) : null;
    this.onLayout = data.onLayout;
    this.popups = [];
    this.bodies = [];
    this.hoops = [];
    this.fans = [];
    this.bench = [];
    this.how = { pace: 1, focus: 0 };
    this.lastTick = -1;
    this.crowdShown = NaN;
    this.calm = calmDevice();
  }

  create(): void {
    this.makeSharedTextures();
    this.dropStaleCourt();
    this.makeArena();
    this.makeCrowd();
    this.makeHoops();
    this.makeBodies();
    this.hallLights?.create();
    this.ballShadow = this.add.image(0, 0, SHADOW_TEX).setDepth(DEPTH.ballShadow);
    this.ball = this.add.image(0, 0, BALL_TEX, 0).setScale(HOOPER_SCALE);
    this.ring = this.add.image(0, 0, RING_TEX).setDepth(DEPTH.ring);
    this.boundRing = this.add.image(0, 0, RING_THIN_TEX).setDepth(DEPTH.ring).setTint(HOOPS_COLOURS.bound).setAlpha(0.75);
    this.playMarks = new PlayMarks(this, DEPTH.play);
    this.fx = new ShowFx(this, this.fans.map((f) => ({ x: f.bob.x / FAN_PX, y: f.y / FAN_PX })));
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
    if (!this.textures.exists(BALL_TEX)) upload(this, BALL_TEX, paintBasketball(), BALL_TURNS, BALL_CELL, BALL_CELL);
    if (!this.textures.exists(SHADOW_TEX)) toTexture(this, SHADOW_TEX, paintShadow(SHADOW.w, SHADOW.h));
    if (!this.textures.exists(RING_TEX)) toTexture(this, RING_TEX, paintRing(RING.w, RING.h, 2));
    if (!this.textures.exists(RING_THIN_TEX)) toTexture(this, RING_THIN_TEX, paintRing(RING.w, RING.h, 1));
  }

  /** The ten places on the floor: a sprite with a small canvas of its own, and a shadow, each. The stage says who is in them. */
  private makeBodies(): void {
    this.stage = new Stage(this.ctrl.runner.cur, this.lookFor);
    const body = (key: string): Body => {
      const canvas = (this.textures.exists(key) ? this.textures.get(key) : this.textures.createCanvas(key, FRAME_W, FRAME_H)) as Phaser.Textures.CanvasTexture;
      const image = canvas.getContext().createImageData(FRAME_W, FRAME_H);
      const sprite = this.add.image(0, 0, key).setOrigin(ORIGIN_X / FRAME_W, ORIGIN_Y / FRAME_H).setScale(HOOPER_SCALE);
      const shadow = this.add.image(0, 0, SHADOW_TEX).setDepth(DEPTH.shadow);
      return { sprite, shadow, canvas, image, pixels: new PixelBuffer(FRAME_W, FRAME_H, image.data), shown: '', man: null, ball: false, waited: 0 };
    };
    this.bodies = this.stage.bodies.map((_, i) => body(PLAYER_TEX + i));
    this.bench = this.stage.bench.seats.map((_, i) => body(BENCH_TEX + i));
  }

  /** A Flag can carry its own court (a wider arc, a deeper hoop) and every club match its own colours: when either has changed, what was painted to the old ones goes. */
  private dropStaleCourt(): void {
    const key = JSON.stringify([HOOPS.court, KIT_BASE, this.venue.level, this.venue.signs, this.venue.cups]);
    if (key === this.courtKey) return;
    this.courtKey = key;
    for (const k of this.textures.getTextureKeys()) if (k === ARENA_TEX || k.startsWith(COURTSIDE_TEX) || k.startsWith(HOOP_TEX) || k === CROWD_TEX.front || k === CROWD_TEX.back) this.textures.remove(k);
  }

  /** The floor and everything built round it: one picture, kept across restarts. */
  private makeArena(): void {
    const map = arenaMap();
    if (!this.textures.exists(ARENA_TEX)) toTexture(this, ARENA_TEX, paintArena(this.venue).buf);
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
    for (const fan of crowd(this.venue)) {
      const at = fanSpot(fan);
      const bob = blitters[fan.view].create(at.x, at.y, crowdFrameName(fan.member, 0));
      bob.setFlipX(fan.flip);
      this.fans.push({ fan, bob, y: at.y, frame: 0 });
    }
    const missing = !this.textures.exists(COURTSIDE_TEX + 'table');
    if (missing) this.courtside = paintCourtside();
    for (const c of this.courtside) {
      const key = COURTSIDE_TEX + c.name;
      if (missing) toTexture(this, key, c.buf);
      this.add.image(c.x, c.y, key).setOrigin(0, 0).setDepth(DEPTH.courtside);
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
      // A shot blocked as it goes up is only the block.
      if (e.kind === 'shot' && events.some((x) => x.kind === 'block' && x.tick === e.tick && x.to === e.player)) continue;
      const p = popupFor(e, cur.players, e.kind === 'shot' ? isDunk(cur) : isDunkMake(e, cur));
      if (!p) continue;
      // One pop-up at a time over a player; the newest replaces his last.
      for (const old of this.popups) if (old.player === p.player) old.age = POPUP_MS;
      // Canvas takes the texture resolution at creation. Setting it later leaves the drawn call wider than its measured bounds.
      const text = this.add
        .text(0, 0, p.text, { resolution: this.layout.density, fontFamily: 'sans-serif', fontStyle: 'bold', fontSize: `${p.big ? Math.round(this.layout.popupPx * 1.25) : this.layout.popupPx}px`, color: p.big ? '#ffe14d' : '#ffffff', stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5, 1)
        .setScale(1 / this.layout.artPx)
        .setDepth(DEPTH.popup);
      this.popups.push({ text, player: p.player, age: 0 });
    }
  }

  override update(clock: number, delta: number): void {
    const r = this.ctrl.runner;
    // A big moment is played slowly; skimming through a match, it isn't.
    r.update(delta * (r.playing && r.speed <= 1 ? this.how.pace : 1));
    const alpha = !r.playing && r.alpha === 0 ? 1 : r.alpha;
    const prev = r.prev;
    const cur = r.cur;
    const l = this.layout;
    const time = prev.tick + (cur.tick - prev.tick) * alpha;
    // Seconds of match time this frame, as played (slowed, or stopped): it drives the strides, the dribbles and the camera. None while paused.
    const dt = r.playing && time > this.lastTime ? Math.min((time - this.lastTime) * TICK_S, (delta / 1000) * r.speed) : 0;
    this.lastTime = time;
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
    readMoments(r.history, cur.tick, this.stage.moments, cur.men);
    this.stage.update(prev, cur, alpha, dt, jumped, r.history);
    // A highlight cut or a seek drops the previous zoom before drawing the new frame.
    if (jumped && Math.abs(cur.tick - this.shownTick) !== 1) {
      this.fx.clear();
      this.lastShow = null;
    }
    this.shownTick = cur.tick;
    if (jumped) this.headroom = 0;
    this.placeCamera(dt);
    this.hallLights?.update(time, clock, r.playing);
    this.drawHoops(cur, time);
    this.drawCrowd(cur, time);
    // After a jump or a step every picture is the right one at once.
    this.frames.begin(jumped || !r.playing);
    this.drawBodies();
    this.drawBench();
    this.drawRings();
    this.playMarks.draw(cur, this.stage.bodies);
    this.drawBall(dt);
    this.drawShow(cur, jumped, r.playing || cur.finished ? Math.min(delta, 50) / 1000 : 0);
    this.drawPopups(delta, prev, cur, alpha);
  }

  private placeCamera(dt: number): void {
    const l = this.layout;
    const w = this.window;
    const { lean, shake } = this.fx;
    // Leaning in on a dunk, to a whole zoom where there is one, so the art is square again once it is there.
    const close = Math.max(l.zoom, Math.min(l.zoom * LEAN.most, (l.view.h * l.zoom) / LEAN.tall));
    const zoom = l.zoom + (Math.max(Math.floor(close), Math.min(close, l.zoom + 0.5)) - l.zoom) * lean;
    w.w = (l.view.w * l.zoom) / zoom;
    w.h = (l.view.h * l.zoom) / zoom;
    const { aim } = this;
    const x = this.cam.x + (aim.x - this.cam.x) * lean;
    const y = this.cam.y + (aim.y - this.cam.y) * lean;
    w.x = x - w.w / 2 + shake.x;
    const top = y - w.h / 2 + shake.y;
    w.y = top - this.headroom * Math.exp(-6 * dt);
    const { show, bodies, ball } = this.stage;
    guardBall(l, w, ball, show ? bodies[show.who] : undefined);
    this.headroom = Math.max(0, top - w.y);
    w.x = snapPx(l, w.x);
    w.y = snapPx(l, w.y);
    this.cameras.main.setZoom(zoom).setScroll(w.x, w.y);
  }

  /** What goes on round a dunk, and time stopping as it goes in. */
  private drawShow(cur: HoopsSnapshot, jumped: boolean, dt: number): void {
    const { stage, sight, fx } = this;
    let show = stage.show;
    // In at the buzzer: nobody hangs about on the ring, but it still counts.
    const last = this.lastShow;
    if (!show && cur.finished && last?.part === 'air' && stage.moments.makeTick === cur.tick) show = { ...last, part: 'after', a: 1, s: 0 };
    // Stepped past the end of it: nothing plays while paused, so the camera is put back at once.
    if (jumped && !show && !cur.finished) fx.clear();
    this.lastShow = show && { ...show };
    sight.show = show;
    const shot = show ? null : bigShot(stage.ctx.snap, stage.moments, stage.ctx.time);
    this.how = playback(show, shot, slowMotion.on);
    sight.focus = this.how.focus;
    if (shot) {
      // Between the ball and the ring, so both are in it.
      const at = hoopAt(shot.by === 'home' ? 1 : -1);
      courtToWorld(at.x, at.y, LEAN.up, this.aim);
      this.aim.x += (stage.ball.x - this.aim.x) / 2;
      this.aim.y += (stage.ball.ground - stage.ball.height - this.aim.y) / 2;
    }
    if (show) {
      const side = cur.players[show.who]!.side;
      const hoop = hoopAt(side === 'home' ? 1 : -1);
      courtToWorld(hoop.x, hoop.y, LEAN.up, sight.rim);
      this.aim.x = sight.rim.x;
      this.aim.y = sight.rim.y;
      const b = stage.bodies[show.who]!;
      sight.sprite = this.bodies[show.who]!.sprite;
      sight.man.x = b.x;
      sight.man.ground = b.ground;
      sight.man.up = b.up;
      sight.ball.x = stage.ball.x;
      sight.ball.y = stage.ball.ground - stage.ball.height;
      sight.colour = KIT_BASE[side].jersey;
    }
    const struck = fx.update(sight, dt, (s) => {
      const { makeTick } = stage.moments;
      const { num, name } = cur.players[s.who]!;
      const fouled = this.ctrl.runner.history.some((e) => e.tick === makeTick && e.kind === 'make' && e.fouled === true);
      return [callFor(s.style, s.oop, makeTick), dunkLine(num, name, fouled)];
    }, this.layout);
    // The word has the screen to itself.
    if (struck) for (const p of this.popups) p.age = POPUP_MS;
    if (struck && show && slowMotion.on && this.ctrl.runner.speed <= 1) this.ctrl.runner.freeze(LEAN.stop[STYLES[show.style].big - 1]!);
  }

  private drawHoops(cur: HoopsSnapshot, time: number): void {
    for (const h of this.hoops) {
      const shake = rimShake(this.stage.moments, time, h.dir);
      const bend = snapPx(this.layout, rimBend(cur, this.stage.moments, time, h.dir) * LIFT_PX);
      for (const { part, image } of h.parts) {
        if (part.name === 'rimFront' || part.name === 'rimBack') image.setPosition(h.x - part.ax + shake, h.y - part.ay + bend);
        else if (part.name === 'board') image.setY(h.y - part.ay + snapPx(this.layout, bend * 0.35));
      }
      const f = netFrame(this.stage.moments, time, h.dir);
      if (f !== h.net) {
        h.net = f;
        h.front.setFrame(f);
      }
    }
  }

  private drawCrowd(cur: HoopsSnapshot, time: number): void {
    const m = crowdMood(cur, this.stage.moments, time);
    // The stands move on their own slower beat.
    const tick = Math.floor(time * TICK_S * CROWD_HZ);
    const key = tick * 3 + (m.mood === 'calm' ? 0 : m.mood === 'home' ? 1 : 2);
    if (key === this.crowdShown) return;
    this.crowdShown = key;
    for (const s of this.fans) {
      fanPose(s.fan, tick, m.mood, this.pose);
      s.bob.y = s.y - (this.calm ? 0 : this.pose.lift * FAN_PX);
      if (this.pose.frame === s.frame) continue;
      s.frame = this.pose.frame;
      s.bob.setFrame(crowdFrameName(s.fan.member, this.pose.frame));
    }
  }

  /** Put a picture of a man on his canvas, uploading it only when it changes. */
  private dress(b: Body, hooper: Hooper, picture: HooperPicture): void {
    const key = this.frames.next(b, hooper, picture);
    if (key === null) return;
    this.frames.read(hooper, picture, b.pixels, key);
    b.canvas.getContext().putImageData(b.image, 0, 0);
    b.canvas.refresh();
  }

  private drawBench(): void {
    const l = this.layout;
    this.stage.bench.seats.forEach((t, i) => {
      const b = this.bench[i]!;
      const man = this.stage.men[t.man];
      b.sprite.setVisible(!!man);
      // Seated, the plank is what he is on.
      b.shadow.setVisible(!!man && t.doing !== 'sat');
      if (!man) return;
      this.dress(b, man, t.picture);
      const [x, y] = [snapPx(l, t.x), snapPx(l, t.ground)];
      b.sprite.setPosition(x, y).setDepth(t.ground + i * 1e-3);
      b.shadow.setPosition(x, y);
    });
  }

  private drawBodies(): void {
    const l = this.layout;
    for (let i = 0; i < this.bodies.length; i++) {
      const at = this.stage.bodies[i]!;
      const b = this.bodies[i]!;
      this.dress(b, at.hooper, at.picture);
      const x = snapPx(l, at.x);
      const y = snapPx(l, at.ground);
      tipped(at.roll, this.pt);
      b.sprite.setPosition(x + this.pt.x, y - snapPx(l, at.up) + this.pt.y).setAngle(at.roll).setDepth(at.ground + i * 1e-3);
      const shrink = 1 / (1 + (at.up / LIFT_PX) * 0.9);
      b.shadow.setPosition(x, y).setScale(shrink).setAlpha(0.6 + 0.4 * shrink);
    }
  }

  private drawRings(): void {
    const l = this.layout;
    const cur = this.stage.ctx.snap;
    // (In a contest only a man on his way in with it is marked: everybody knows who is up.)
    const holder = cur.ball.kind === 'held' && (!cur.exhibition || cur.ball.dribbling) ? cur.ball.by : -1;
    this.ring.setVisible(holder >= 0);
    if (holder >= 0) {
      const urgent = cur.clock.shot !== null && cur.clock.shot <= URGENT_S && cur.phase !== 'interval' && cur.phase !== 'over';
      this.ring.setPosition(snapPx(l, this.stage.bodies[holder]!.x), snapPx(l, this.stage.bodies[holder]!.ground)).setTint(urgent ? HOOPS_COLOURS.urgent : HOOPS_COLOURS.ring);
    }
    // Who the ball is going to (a pass) or who is going for it (loose): a thin ring.
    const bound = cur.exhibition ? -1 : cur.ball.kind === 'pass' ? cur.ball.receiver : cur.ball.kind === 'loose' ? cur.ball.chaser : -1;
    this.boundRing.setVisible(bound >= 0);
    if (bound >= 0) {
      const at = this.stage.bodies[bound]!;
      this.boundRing.setPosition(snapPx(l, at.x), snapPx(l, at.ground));
    }
  }

  /** The ball in the air, and its shadow. In someone's hands it is painted into his picture. */
  private drawBall(dt: number): void {
    const l = this.layout;
    const b = this.stage.ball;
    this.ball.setVisible(b.loose);
    let height = b.height;
    if (b.loose) {
      // A high arc would leave the window: its top is eased flatter instead.
      height = keepInWindow(height, b.ground - this.window.y - (BALL_CELL * HOOPER_SCALE) / 2);
      const k = this.stage.ctx.snap.ball.kind;
      this.spin += dt * (k === 'shot' ? 9 : k === 'loose' ? 14 : k === 'pass' ? 11 : 4) * BALL_TURNS * 0.25;
      this.ball.setPosition(snapPx(l, b.x), snapPx(l, b.ground - height)).setDepth(b.depth).setFrame(Math.floor(this.spin) % BALL_TURNS);
    }
    const shrink = 1 / (1 + (height / LIFT_PX) * 0.55);
    this.ballShadow.setPosition(snapPx(l, b.x), snapPx(l, b.ground)).setScale(0.6 * shrink).setAlpha(Math.max(0.25, shrink));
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
      const rise = this.calm ? 0 : (Math.min(p.age, POPUP_MS) / POPUP_MS) * POPUP_RISE;
      // The same size on the page however far the camera is leaning in, and never wider than the window.
      p.text.setScale(Math.min(1 / (l.artPx * (this.cameras.main.zoom / l.zoom)), (this.window.w * 0.96) / p.text.width));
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
