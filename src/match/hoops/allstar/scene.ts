// src/match/hoops/allstar/scene.ts — an All-Star contest on the court: the match's own scene
// (view/hoopsScene.ts) playing a contest's show, with the racks put out for a shootout and the
// contest's panel in place of the match's. It knows nothing of the club: whoever starts it is
// handed each pick as it is made, and the result.
import Phaser from 'phaser';
import { toTexture } from '../../../art/pixel';
import { Runner } from '../../core/engine';
import type { HoopsSnapshot } from '../snapshot';
import type { SoundBooth } from '../sound/booth';
import type { Venue } from '../view/art/hall';
import type { LookFor } from '../view/art/hooper/cast';
import { HoopsScene, type HoopsSceneData } from '../view/hoopsScene';
import { courtToWorld, type HoopsLayout } from '../view/layout';
import { outcome, type StarOutcome, type StarPicks, type StarSetup } from './contest';
import { dunkContest } from './dunks';
import { StarHud, type StarName, type StarResult } from './hud';
import { ALLSTAR, type Tier } from './knobs';
import { paintRacks, MONEY, RACK_CELL, rackFrame } from './racks';
import { DunkShow, rackSpots, ThreeShow, type StarSheets } from './show';
import type { ThreePick } from './threes';

export const ALL_STAR_KEY = 'AllStar';

export interface StarSceneData {
  setup: StarSetup;
  sheets: StarSheets;
  names: readonly StarName[];
  picks: StarPicks;
  venue?: Venue;
  lookFor?: LookFor;
  booth: SoundBooth;
  muted(): boolean;
  toggleMute(): void;
  /** A pick, with all of them so far. False when it could not be kept: he is asked again. */
  onPick(picks: StarPicks): boolean;
  /** It is over, watched or skipped: what it was worth, a line each. */
  onResult(result: StarOutcome, skipped: boolean): readonly string[];
  onLeave(): void;
}

/** A shootout is seen a little quicker than it is shot. */
const THREES_SPEED = 1.5;
const RACK_TEX = 'hoops-star-racks';

export class AllStarScene extends HoopsScene {
  private night!: StarSceneData;
  private runner!: Runner<HoopsSnapshot>;
  private hud!: StarHud;
  private dunks: Tier[] = [];
  private pick: ThreePick | null = null;
  private result: StarResult | null = null;
  private racks: Phaser.GameObjects.Image[] = [];

  constructor() {
    super(ALL_STAR_KEY);
  }

  override init(data: StarSceneData | HoopsSceneData): void {
    const night = data as StarSceneData;
    const { setup, sheets, picks } = night;
    this.night = night;
    this.result = null;
    this.racks = [];
    this.dunks = picks.event === 'dunk' ? [...picks.dunks] : [];
    this.pick = picks.event === 'threes' ? picks.threes : null;
    const from = this.comeInAt();
    this.runner = new Runner<HoopsSnapshot>(() => (picks.event === 'dunk' ? new DunkShow(sheets, setup, this.dunks, from) : new ThreeShow(sheets, setup, () => this.pick, from)), setup.seed);
    this.runner.setSpeed(picks.event === 'dunk' ? 1 : THREES_SPEED);
    super.init({ controller: { runner: this.runner }, ...(night.venue ? { venue: night.venue } : {}), ...(night.lookFor ? { lookFor: night.lookFor } : {}), onLayout: (l: HoopsLayout) => this.hud.place(l) });
  }

  /** Where a contest that was left half way is picked up: at the coach's next pick, or at what came of his last. */
  private comeInAt(): number {
    const { setup, picks } = this.night;
    if (picks.event === 'threes') return picks.threes ? setup.field.length - 1 : 0;
    if (!picks.dunks.length) return 0;
    const c = dunkContest(setup.seed, setup.field, setup.ours, picks.dunks);
    return c.waiting ? c.goes.length : c.goes.map((g) => g.man).lastIndexOf(setup.ours!);
  }

  override create(): void {
    const { night } = this;
    this.hud = new StarHud({
      dunk: (tier) => this.picked({ event: 'dunk', dunks: [...this.dunks, tier] }),
      threes: (threes) => this.picked({ event: 'threes', threes }),
      skip: () => this.finish(true),
      mute: () => night.toggleMute(),
      leave: () => night.onLeave(),
    });
    night.booth.reset();
    super.create();
    if (night.picks.event === 'threes') this.putOutRacks();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      night.booth.reset();
      this.hud.destroy();
    });
    this.runner.play();
  }

  private picked(picks: StarPicks): boolean {
    if (this.result || !this.night.onPick(picks)) return false;
    if (picks.event === 'dunk') this.dunks.splice(0, this.dunks.length, ...picks.dunks);
    else this.pick = picks.threes;
    return true;
  }

  private finish(skipped: boolean): void {
    if (this.result) return;
    const picks: StarPicks = this.night.picks.event === 'dunk' ? { event: 'dunk', dunks: this.dunks } : { event: 'threes', threes: this.pick };
    const out = outcome(this.night.setup, picks, true)!;
    if (skipped) this.runner.pause();
    this.result = { ...out, prizes: this.night.onResult(out, skipped) };
  }

  private putOutRacks(): void {
    if (!this.textures.exists(RACK_TEX)) {
      toTexture(this, RACK_TEX, paintRacks());
      const tex = this.textures.get(RACK_TEX);
      for (let f = 0; f < 2 * (ALLSTAR.threes.balls + 1); f++) tex.add(f, 0, f * RACK_CELL.w, 0, RACK_CELL.w, RACK_CELL.h);
    }
    this.racks = rackSpots().map(({ rack }) => {
      const w = courtToWorld(rack.x, rack.y);
      return this.add.image(Math.round(w.x), Math.round(w.y), RACK_TEX, 0).setOrigin(0.5, 1).setScale(0.75).setDepth(w.y);
    });
  }

  override update(time: number, delta: number): void {
    super.update(time, delta);
    const { night, runner } = this;
    const show = runner.current as unknown as DunkShow | ThreeShow;
    if (show.part === 'podium') this.finish(false);
    night.booth.frame(runner, this.stage, delta / 1000);
    const facts = { event: night.picks.event, names: night.names, ours: night.setup.ours, muted: night.muted(), result: this.result };
    if (show instanceof DunkShow) return this.hud.syncDunks(show, facts);
    this.hud.syncThrees(show, facts, night.setup);
    const money = show.current?.pick.rack;
    this.racks.forEach((image, r) => image.setFrame(rackFrame(show.left(r), r === money)));
    // (A ball on the rack is painted on it.)
    const ball = runner.cur.ball;
    const inAir = ball.kind === 'shot' || (ball.kind === 'loose' && ball.ticks < 100);
    if (!inAir) this.ball.setVisible(false);
    const last = show.current?.balls[ball.kind === 'loose' ? Math.max(0, show.ballNo - 1) : show.ballNo];
    if (last?.money) this.ball.setTint(MONEY);
    else this.ball.clearTint();
  }
}
