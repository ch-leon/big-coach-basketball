// src/match/hoops/view/hoopsScene.ts — the basketball lab's Phaser scene, placeholder art
// drawn in code (spec §10): the court and its lines, ten numbered discs in two colours,
// the ball (a ring on the holder; a shadow and a lift in flight), a pop-up at each shot,
// make, miss and rebound, and the scoreboard. It is told the frame and draws: the
// sim, the Runner and the controls live elsewhere. World units are CSS px (the camera
// is zoomed by the screen's density), so layout.ts's numbers are what is drawn.
import Phaser from 'phaser';
import { lerp, type Vec } from '../../core/vec';
import { screenDensity } from '../../../world/viewport';
import { HOOPS } from '../knobs';
import { cornerDepth, fromBaseline, hoopAt } from '../court';
import type { HoopLabController } from '../lab/controller';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { cameraTarget, clampPopup, hoopsLayout, toScreen, type HoopsLayout } from './layout';
import { popupFor } from './popups';

export interface HoopsSceneData {
  controller: HoopLabController;
  /** Told the layout whenever it changes, so the DOM panel can take its rectangle. */
  onLayout: (l: HoopsLayout) => void;
}

export const HOOPS_SCENE_KEY = 'HoopLab';

/** Placeholder colours: two sides far apart in hue and lightness, a ball neither side wears. */
export const HOOPS_COLOURS = {
  floor: 0xc8925a,
  paint: 0xa86a3c,
  line: 0xffffff,
  outside: 0x22283a,
  home: 0xc62828,
  away: 0x1e4fa8,
  number: '#ffffff',
  ball: 0xff8a00,
  ballEdge: 0x1a1a1a,
  ring: 0xffe14d,
  shadow: 0x000000,
} as const;

/** How long a pop-up stays up, ms, and how far it rises. */
const POPUP_MS = 1400;
const POPUP_RISE = 18;
/** The window eases toward the ball over about this long, ms. */
const CAMERA_EASE_MS = 300;

interface LivePopup {
  text: Phaser.GameObjects.Text;
  player: number;
  age: number;
}

export class HoopsScene extends Phaser.Scene {
  private ctrl!: HoopLabController;
  private onLayout!: (l: HoopsLayout) => void;
  private layout!: HoopsLayout;
  private floor!: Phaser.GameObjects.Graphics;
  private ink!: Phaser.GameObjects.Graphics;
  private cover!: Phaser.GameObjects.Graphics;
  private nums: Phaser.GameObjects.Text[] = [];
  private board!: Phaser.GameObjects.Text;
  private popups: LivePopup[] = [];
  private centreX = HOOPS.court.length / 2;
  private lastTick = -1;
  private density = 1;

  constructor() {
    super(HOOPS_SCENE_KEY);
  }

  init(data: HoopsSceneData): void {
    this.ctrl = data.controller;
    this.onLayout = data.onLayout;
    this.popups = [];
    this.nums = [];
    this.lastTick = -1;
  }

  create(): void {
    this.floor = this.add.graphics();
    this.ink = this.add.graphics().setDepth(4);
    this.cover = this.add.graphics().setDepth(6);
    this.board = this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5, 0.5);
    for (let i = 0; i < 10; i++) this.nums.push(this.add.text(0, 0, '', { fontFamily: 'sans-serif', fontStyle: 'bold', color: HOOPS_COLOURS.number }).setOrigin(0.5, 0.5));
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

  private relayout(): void {
    this.density = screenDensity();
    const cam = this.cameras.main;
    cam.setOrigin(0, 0);
    cam.setZoom(this.density);
    this.layout = hoopsLayout({ w: this.scale.gameSize.width / this.density, h: this.scale.gameSize.height / this.density });
    const l = this.layout;
    this.board.setFontSize(l.boardPx).setResolution(this.density);
    for (const t of this.nums) t.setFontSize(l.numberPx).setResolution(this.density);
    this.onLayout(l);
  }

  private onSimEvents(events: readonly HoopsEvent[]): void {
    const cur = this.ctrl.runner.cur;
    for (const e of events) {
      const p = popupFor(e, cur.players);
      if (!p) continue;
      // One pop-up at a time over a player; the newest replaces his last.
      for (const old of this.popups.filter((q) => q.player === p.player)) old.age = POPUP_MS;
      const text = this.add
        .text(0, 0, p.text, { fontFamily: 'sans-serif', fontStyle: 'bold', fontSize: `${p.big ? Math.round(this.layout.popupPx * 1.25) : this.layout.popupPx}px`, color: p.big ? '#ffe14d' : '#ffffff', stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5, 1)
        .setResolution(this.density)
        .setDepth(10);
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
    const ballAt = lerp(prev.ballAt, cur.ballAt, alpha);
    const target = cameraTarget(l, ballAt.x, cur.dir);
    // A seek or a step jumps the window; play eases it.
    const jumped = Math.abs(cur.tick - this.lastTick) > 1 || !r.playing;
    this.centreX = jumped ? target : this.centreX + (target - this.centreX) * Math.min(1, delta / CAMERA_EASE_MS);
    this.lastTick = cur.tick;
    this.drawCourt();
    this.drawPlay(prev, cur, alpha, ballAt);
    this.drawBoard(cur);
    this.drawPopups(delta, prev, cur, alpha);
  }

  private at(p: Vec): { x: number; y: number } {
    return toScreen(this.layout, this.centreX, p);
  }

  private drawCourt(): void {
    const g = this.floor;
    const l = this.layout;
    const c = HOOPS.court;
    const k = l.scale;
    g.clear();
    g.fillStyle(HOOPS_COLOURS.outside, 1).fillRect(0, 0, l.vp.w, l.vp.h);
    g.fillStyle(HOOPS_COLOURS.floor, 1);
    this.poly(g, [{ x: 0, y: 0 }, { x: c.length, y: 0 }, { x: c.length, y: c.width }, { x: 0, y: c.width }], true);
    g.lineStyle(Math.max(1.5, 0.06 * k), HOOPS_COLOURS.line, 1);
    this.poly(g, [{ x: 0, y: 0 }, { x: c.length, y: 0 }, { x: c.length, y: c.width }, { x: 0, y: c.width }], false);
    this.poly(g, [{ x: c.length / 2, y: 0 }, { x: c.length / 2, y: c.width }], false, false);
    const centre = this.at({ x: c.length / 2, y: c.width / 2 });
    g.strokeCircle(centre.x, centre.y, c.centreCircle * k);
    for (const dir of [1, -1] as const) {
      // The key, painted, and the free-throw line.
      const key = [fromBaseline(dir, 0, -c.keyWidth / 2), fromBaseline(dir, c.freeThrowLine, -c.keyWidth / 2), fromBaseline(dir, c.freeThrowLine, c.keyWidth / 2), fromBaseline(dir, 0, c.keyWidth / 2)];
      g.fillStyle(HOOPS_COLOURS.paint, 1);
      this.poly(g, key, true);
      this.poly(g, key, false);
      // The three-point line: straight in the corners, then the arc.
      const cd = cornerDepth();
      const hoop = hoopAt(dir);
      const pts: Vec[] = [fromBaseline(dir, 0, -c.threeCorner), fromBaseline(dir, cd, -c.threeCorner)];
      const a0 = Math.asin(c.threeCorner / c.threeArc);
      for (let i = 0; i <= 24; i++) {
        const a = -a0 + (2 * a0 * i) / 24;
        pts.push({ x: hoop.x - dir * Math.cos(a) * c.threeArc, y: hoop.y + dir * Math.sin(a) * c.threeArc });
      }
      pts.push(fromBaseline(dir, cd, c.threeCorner), fromBaseline(dir, 0, c.threeCorner));
      this.poly(g, pts, false, false);
      // Backboard and rim.
      const h = this.at(hoop);
      const bb = [fromBaseline(dir, 1.2, -0.9), fromBaseline(dir, 1.2, 0.9)];
      g.lineStyle(Math.max(2, 0.1 * k), HOOPS_COLOURS.line, 1);
      this.poly(g, bb, false, false);
      g.lineStyle(Math.max(2, 0.08 * k), 0xff5a1f, 1);
      g.strokeCircle(h.x, h.y, 0.23 * k + 1);
      g.lineStyle(Math.max(1.5, 0.06 * k), HOOPS_COLOURS.line, 1);
    }
    // Outside the court window (upright, it pans): covered, bodies and all, so the scoreboard reads clean.
    const cv = this.cover;
    cv.clear();
    cv.fillStyle(HOOPS_COLOURS.outside, 1);
    cv.fillRect(0, 0, l.vp.w, l.court.y);
    cv.fillRect(0, l.court.y + l.court.h, l.vp.w, l.vp.h - l.court.y - l.court.h);
  }

  private poly(g: Phaser.GameObjects.Graphics, pts: readonly Vec[], fill: boolean, close = true): void {
    const s = pts.map((p) => this.at(p));
    g.beginPath();
    g.moveTo(s[0]!.x, s[0]!.y);
    for (const p of s.slice(1)) g.lineTo(p.x, p.y);
    if (close) g.closePath();
    if (fill) g.fillPath();
    else g.strokePath();
  }

  private drawPlay(prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number, ballAt: Vec): void {
    const g = this.ink;
    const l = this.layout;
    const r = l.markerR;
    g.clear();
    const holder = cur.ball.kind === 'held' ? cur.ball.by : -1;
    // Who the ball is going to (a pass) or who is going for it (loose): a thin ring.
    const bound = cur.ball.kind === 'pass' ? cur.ball.receiver : cur.ball.kind === 'loose' ? cur.ball.chaser : -1;
    cur.players.forEach((p, i) => {
      const s = this.at(lerp(prev.players[i]!.at, p.at, alpha));
      if (i === holder) {
        g.lineStyle(Math.max(3, r * 0.35), HOOPS_COLOURS.ring, 1);
        g.strokeCircle(s.x, s.y, r + Math.max(3, r * 0.3));
      } else if (i === bound) {
        g.lineStyle(2, HOOPS_COLOURS.ring, 0.8);
        g.strokeCircle(s.x, s.y, r + 3);
      }
      g.fillStyle(p.side === 'home' ? HOOPS_COLOURS.home : HOOPS_COLOURS.away, 1);
      g.fillCircle(s.x, s.y, r);
      // Away wears a white edge, so the sides differ in more than colour.
      if (p.side === 'away') {
        g.lineStyle(2, 0xffffff, 1);
        g.strokeCircle(s.x, s.y, r - 1);
      }
      const t = this.nums[i]!;
      t.setText(String(p.num)).setPosition(s.x, s.y).setDepth(5);
    });
    // The ball: its shadow on the floor, the ball lifted above it by its height.
    const lift = prev.ballLift + (cur.ballLift - prev.ballLift) * alpha;
    const ground = this.at(ballAt);
    const br = Math.max(5, 0.24 * l.scale) * (1 + lift * 0.06);
    const up = lift * l.scale * 0.35;
    g.fillStyle(HOOPS_COLOURS.shadow, 0.35);
    g.fillEllipse(ground.x, ground.y, br * 1.8, br);
    g.fillStyle(HOOPS_COLOURS.ball, 1);
    g.fillCircle(ground.x, ground.y - up, br);
    g.lineStyle(2, HOOPS_COLOURS.ballEdge, 1);
    g.strokeCircle(ground.x, ground.y - up, br);
  }

  private drawBoard(cur: HoopsSnapshot): void {
    const l = this.layout;
    // A dot beside the side with the ball.
    const arrowH = cur.offence === 'home' ? '● ' : '';
    const arrowA = cur.offence === 'away' ? ' ●' : '';
    this.board
      .setText(`${arrowH}${cur.teams.home} ${cur.score.home} – ${cur.score.away} ${cur.teams.away}${arrowA}   ·   ${Math.min(cur.possession, cur.possessions)}/${cur.possessions}`)
      .setPosition(l.board.x + l.board.w / 2, l.board.y + l.board.h / 2)
      .setColor('#ffffff')
      .setDepth(20);
  }

  private drawPopups(delta: number, prev: HoopsSnapshot, cur: HoopsSnapshot, alpha: number): void {
    const l = this.layout;
    for (const p of this.popups) {
      p.age += delta;
      const q = cur.players[p.player]!;
      const s = this.at(lerp(prev.players[p.player]!.at, q.at, alpha));
      const rise = (Math.min(p.age, POPUP_MS) / POPUP_MS) * POPUP_RISE;
      const pos = clampPopup(l, s.x, s.y - l.markerR - 6 - rise, p.text.width, p.text.height);
      p.text.setPosition(pos.x, pos.y + p.text.height / 2).setAlpha(Math.max(0, 1 - Math.max(0, p.age - POPUP_MS * 0.7) / (POPUP_MS * 0.3)));
    }
    for (const p of this.popups.filter((q) => q.age >= POPUP_MS)) p.text.destroy();
    this.popups = this.popups.filter((q) => q.age < POPUP_MS);
  }
}
