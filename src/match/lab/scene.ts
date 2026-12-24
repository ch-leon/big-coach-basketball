// src/match/lab/scene.ts — the lab's Phaser scene: the match stadium (reused
// from MatchScene) with the live sim drawn on its sprites instead of the
// event-log playback, plus the readability layer (BAK-208 §6): pop-ups over
// players, a slow-motion beat and a close-up on big moments, and the stadium
// FX / crowd reactions driven through the same MatchEvents a real match emits.
import Phaser from 'phaser';
import { MatchScene } from '../../scenes/MatchScene';
import { bus } from '../../core/events';
import type { TeamSheet, WeatherKind } from '../../sim/events';
import { cssZoom } from '../../world/viewport';
import type { Side, SimEvent } from '../core/snapshot';
import type { MatchSim } from '../core/engine';
import { toMatchEvent } from '../league/events';
import { LiveView } from '../view/liveView';
import { toFieldPt } from '../core/field';
import { BreakClock } from '../view/walkOff';
import { PopupLayer } from '../view/popupLayer';
import { ContestLayer } from '../view/contestLayer';
import { SetPlayLayer } from '../view/setPlayLayer';
import { DuelLayer } from '../view/duelLayer';
import { HALF_BREAK, shownBreak } from '../view/lineBreak';
import { popupFor } from '../view/popups';
import { kickCaught } from '../view/kickLayer';
import { cardFactsFor, sheetPortrait, specialCardView, specialFired } from '../view/specialCard';
import { impactTier, playImpact, reducedMotion, saveKind } from '../view/impact';
import { shotHeld, tryShot, type TryShot } from '../view/tryShot';
import { WrestleBar } from '../view/wrestleBar';
import { GroundMarks, SprintLayer } from '../view/sprintLayer';
import { TRAIT_FAST_FROM, TRAIT_SLOW_FACTOR, TRAIT_SLOW_MS, TraitLayer, TraitRoster } from '../view/traitLayer';
import { LegsLayer } from '../view/legsLayer';
import { FATIGUE } from '../league/fatigue';
import type { LabController } from './controller';
import { MATCH_PREVIEW } from '../preview';
import { blendPace, KeyMoments, playbackPace } from '../view/livePlayback';
import { NINES } from '../league/rules';
import { showBiff, type BiffHandle } from '../biff/dialog';
import type { LiveSim } from '../league/live';
import type { WindDirection } from '../league/weather';

export interface LabSceneData {
  home: TeamSheet;
  away: TeamSheet;
  controller: LabController;
  createView?: (scene: LabScene, sheets: Record<Side, TeamSheet>) => LiveView;
  /** Rain or wind on the stadium (2f), as the sim plays it. */
  weather?: WeatherKind;
}

/** Pop-ups sit above the name tag (73k) and below the weather (80k). */
const DEPTH_POPUP = 74_000;
/** A big moment's close-up lasts this long before easing back out. */
const CLOSEUP_MS = 1500;

export class LabScene extends MatchScene {
  private controller!: LabController;
  private view: LiveView | null = null;
  private createView: LabSceneData['createView'];
  private popups: PopupLayer | null = null;
  private contest: ContestLayer | null = null;
  private setPlayInk: SetPlayLayer | null = null;
  private duelLayer: DuelLayer | null = null;
  private duelSim: MatchSim | null = null;
  private traits: TraitLayer | null = null;
  private wrestleBar: WrestleBar | null = null;
  private sprintLayer: SprintLayer | null = null;
  /** Allocated only for large-player art; shared by the under-player movement cues. */
  private readonly groundMarks = new GroundMarks();
  private legsLayer: LegsLayer | null = null;
  private ids!: Record<Side, string>;
  private sheets!: Record<Side, TeamSheet>;
  private closeupUntil = 0;
  /** The walk-off plays on after the full-time whistle stops the sim (#675). */
  private readonly breakClock = new BreakClock();
  private previewPace = 1;
  private previewMoments = new KeyMoments();
  private previewTick = 0;
  private previewAt = 0;

  protected override get largePlayers(): boolean { return this.view?.largePlayers ?? false; }

  constructor() {
    super('Lab');
  }

  override init(data: LabSceneData): void {
    super.init({ home: data.home, away: data.away, ...(data.weather ? { weather: data.weather } : {}) });
    this.controller = data.controller;
    this.createView = data.createView;
    this.ids = { home: data.home.clubId, away: data.away.clubId };
    this.sheets = { home: data.home, away: data.away };
  }

  override create(): void {
    super.create();
    // No club to go back to from the lab.
    this.backBtn?.remove();
    this.backBtn = null;
    this.view = this.createView?.(this, this.sheets) ?? new LiveView(this);
    this.popups = new PopupLayer(this, DEPTH_POPUP);
    this.contest = new ContestLayer(this, DEPTH_POPUP - 3, -79_999);
    this.setPlayInk = new SetPlayLayer(this, (fx, fy) => this.fieldToWorld(fx, fy));
    this.duelLayer = new DuelLayer(this, DEPTH_POPUP - 3);
    this.traits = new TraitLayer(this, DEPTH_POPUP - 0.5);
    this.traits.setRoster(new TraitRoster({ home: this.sheets.home, away: this.sheets.away }));
    this.wrestleBar = new WrestleBar(this, DEPTH_POPUP);
    this.sprintLayer = new SprintLayer(this, DEPTH_POPUP - 1);
    this.sprintLayer.setRoster(new TraitRoster({ home: this.sheets.home, away: this.sheets.away }));
    this.legsLayer = new LegsLayer(this, DEPTH_POPUP - 2, FATIGUE);
    const r = this.controller.runner;
    this.duelSim = r.current;
    const record = this.controller.scuffles;
    let scuffle: BiffHandle | undefined;
    // Only live events open a dialog. Seeking and skipping leave onStep for the art observer.
    r.onEvents = events => {
      this.onSimEvents(events);
      if (!record) return;
      const prompt = (r.current as LiveSim).pendingScuffle;
      if (!prompt || scuffle || record.decision?.tick === prompt.tick) return;
      const playing = r.playing;
      r.pause();
      scuffle = showBiff({
        ...this.sheets, side:'home', prompt,
        save:winner => { record.decision = {tick:prompt.tick, winner}; return true; },
        resume:() => { scuffle = undefined; if (playing) r.play(); },
      });
    };
    const onVisibility = (): void => {
      if (MATCH_PREVIEW && document.hidden && r.playing) {
        this.controller.watchClock?.invalidate();
        r.pause();
      }
    };
    const onResize = (): void => {
      if (MATCH_PREVIEW && innerHeight > innerWidth && r.playing) {
        this.controller.watchClock?.invalidate();
        r.pause();
      }
    };
    if (MATCH_PREVIEW) document.addEventListener('visibilitychange', onVisibility);
    if (MATCH_PREVIEW) window.addEventListener('resize', onResize);
    this.view.draw(r.prev, r.cur, 0, 1);
    if (this.controller.params.scrum) {
      // The corner fixture starts at the touchline. Frame the spill on the first
      // playable frame, including when the visitor just rotated out of portrait.
      this.cut();
      this.scale.on(Phaser.Scale.Events.RESIZE, this.cut, this);
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.cut, this);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      r.onStep = null;
      scuffle?.close();
      r.onEvents = null;
      this.popups?.destroy();
      this.popups = null;
      this.contest?.destroy();
      this.contest = null;
      this.setPlayInk?.destroy();
      this.setPlayInk = null;
      this.duelLayer?.destroy();
      this.duelLayer = null;
      this.duelSim = null;
      this.traits?.destroy();
      this.traits = null;
      this.wrestleBar?.destroy();
      this.wrestleBar = null;
      this.sprintLayer?.destroy();
      this.sprintLayer = null;
      this.groundMarks.destroy();
      this.legsLayer?.destroy();
      this.legsLayer = null;
    });
  }

  private onSimEvents(events: readonly SimEvent[]): void {
    const r = this.controller.runner;
    this.checkDuelSource(r.current);
    this.controller.duels.sync(r.history);
    for (const sim of events) {
      const e = shownBreak(sim, r.cur);
      this.duelLayer?.note(this.controller.duels.result(sim));
      if (MATCH_PREVIEW) this.previewMoments.note(e);
      this.contest?.note(e, r.cur);
      // The trait cues (#654): the same layer a real match draws, so the lab can sign each one off.
      const cue = this.traits?.note(e, r.cur);
      if (cue && !cue.ordinary && r.speed >= TRAIT_FAST_FROM) r.slowMo(TRAIT_SLOW_MS, TRAIT_SLOW_FACTOR);
      if (cue?.tier && playImpact(cue.tier, { runner: r, camera: this.cameras.main })) this.closeupUntil = this.time.now + CLOSEUP_MS;
      // A special fired (specials.md): the player's card, as a real match shows it. The home side is the lab's own.
      const special = specialFired(e);
      if (special && e.side !== undefined && e.slot !== undefined) {
        const sheet = this.sheets[e.side];
        const who = r.cur.players.find((q) => q.side === e.side && q.slot === e.slot)?.who;
        const v = this.cameras.main.worldView;
        const ball = this.ball?.sprite?.x ?? v.x + v.width / 2;
        const ev = { ...special, name: e.player ?? '', ...(who ? { who } : {}), tick: e.tick };
        this.specialCards.show(specialCardView(cardFactsFor(sheet, ev, e.side === 'home'), v.width > 0 ? (ball - v.x) / v.width : 0.5), sheetPortrait(sheet, who, e.player));
      }
      const p = popupFor(e, events);
      if (p && e.side !== undefined && e.slot !== undefined) {
        this.popups?.show(p, e.side, e.slot);
        const tier = impactTier(e, p);
        if (tier && playImpact(tier, { runner: r, camera: this.cameras.main })) this.closeupUntil = this.time.now + CLOSEUP_MS;
      }
      // Light up the stadium the way a real match does: particles, crowd,
      // camera. The subscribers pick what they react to by event kind.
      const ev = toMatchEvent(sim, r.cur, this.ids);
      if (ev) bus.emit('match:event', ev);
      if (e.kind === 'penalty') bus.emit('match:penalty', { tick: e.tick });
      if (kickCaught(sim, r.cur)) bus.emit('match:kick-caught', { tick: e.tick });
      if (e.kind === 'line-break' && e.detail !== HALF_BREAK) bus.emit('match:clean-break', { tick: e.tick });
      if (saveKind(e) && e.side) bus.emit('match:try-saved', { side: e.side, teamId: this.ids[e.side] });
      if (e.kind === 'goal-line-stand' && e.side) bus.emit('match:goal-line-stand', { side: e.side, x: toFieldPt(r.cur.ball).fx });
    }
  }

  protected override stadiumWind(): WindDirection {
    return (this.controller.runner.current as LiveSim).wind;
  }

  /** The lab reads its own runner, wherever it has been scrubbed to. */
  protected override get celebration(): TryShot | null {
    const r = this.controller.runner;
    const shot = reducedMotion() ? null : tryShot(r.cur);
    return shotHeld(shot, r.speed) ? shot : null;
  }

  /** The lab's own clock: its runner's speed. */
  protected override playSpeed(): number {
    return this.controller.runner.speed;
  }

  override update(time: number, delta: number): void {
    const r = this.controller.runner;
    this.checkDuelSource(r.current);
    let shownSpeed = r.speed;
    if (MATCH_PREVIEW) {
      const now = performance.now();
      const viewingDelta = this.previewAt ? now - this.previewAt : 0;
      this.previewAt = now;
      if (r.tick < this.previewTick) { this.previewMoments = new KeyMoments(); this.previewPace = 1; }
      const phase = (r.current as LiveSim).phaseKind;
      const chosen = r.speed;
      this.previewMoments.phase(phase);
      this.previewPace = blendPace(this.previewPace, playbackPace(phase), delta);
      const cap = this.previewMoments.cap(r.cur.clock, NINES.halfMinutes);
      shownSpeed = Math.min(chosen * this.previewPace, cap ?? Infinity);
      this.controller.watchClock?.advance(viewingDelta, r.cur.clock?.half ?? 1, chosen, phase, r.playing);
      r.setSpeed(shownSpeed);
      r.update(delta);
      r.setSpeed(chosen);
      this.previewTick = r.tick;
    } else r.update(delta);
    // Step and seek select a whole snapshot. A pause between ticks keeps its fractional frame.
    const alpha = !r.playing && r.alpha === 0 ? 1 : r.alpha;
    this.view?.draw(r.prev, r.cur, alpha, r.playing ? shownSpeed : 0.001, this.breakClock.advance(r.cur, delta, shownSpeed, r.finished));
    // The close-up MatchScene picked for a big moment eases back out after a beat.
    if (this.closeupUntil && time > this.closeupUntil) {
      this.closeupUntil = 0;
      this.endCloseUp();
    }
    super.update(time, delta); // camera follows the ball the view just placed
    const feet = (side: Side, slot: number): { x: number; y: number } | null => {
      const a = this.players[side][slot];
      return a ? { x: a.sprite.x, y: a.sprite.y } : null;
    };
    const cam = this.cameras.main;
    // The layers are screen-sized in CSS px: they take the camera's zoom in CSS terms (#627).
    const zoom = cssZoom(cam);
    const ground = this.groundMarks.frame(this, !!this.view?.largePlayers);
    this.setPlayInk?.update(r.cur, zoom, (side, slot) => {
      const a = this.players[side][slot];
      return a ? { x: a.sprite.x, y: a.groundY } : null;
    });
    if (this.popups?.active) {
      const { view, obstacles } = this.popupFrame();
      this.popups.update(delta, zoom, feet, view, !!this.view?.largePlayers, obstacles);
    }
    this.contest?.update(delta, zoom, (fx, fy) => this.fieldToWorld(fx, fy), feet);
    this.duelLayer?.update(delta, zoom, r.cur, (side, slot) => {
      const actor = this.players[side][slot];
      return actor ? { x: actor.sprite.x, y: actor.groundY } : null;
    });
    this.traits?.update(delta, zoom, (fx, fy) => this.fieldToWorld(fx, fy), feet, r.speed, ground);
    // The wrestle bar: the fight left in the carrier while he is in a tackle (§8.1).
    this.wrestleBar?.update(r.cur.wrestle, zoom, (w) => feet(w.side, w.slot));
    // Legs (§8): a bar under everyone, green → amber once tired → red once spent.
    this.legsLayer?.update(r.cur, zoom, (side, slot) => {
      const actor = this.players[side][slot];
      return actor ? { x: actor.sprite.x, y: actor.groundY } : null;
    });
    // Sprint and gas (§8.2): streaks behind anyone flat out, gas bars on the carrier and his chasers.
    this.sprintLayer?.update(r.cur, zoom, (side, slot) => {
      const a = this.players[side][slot];
      return a ? { x: a.sprite.x, y: a.sprite.y, faceLeft: a.sprite.flipX } : null;
    }, ground);
  }

  private checkDuelSource(sim: MatchSim): void {
    if (sim === this.duelSim) return;
    this.duelSim = sim;
    this.popups?.clear();
    this.duelLayer?.clear();
    this.traits?.clear();
    this.contest?.clear();
  }
}
