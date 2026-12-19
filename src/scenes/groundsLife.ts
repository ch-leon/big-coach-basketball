// src/scenes/groundsLife.ts — renders the grounds' cast (GitHub #23).
//
// The pure plan comes from src/world/groundsLife.ts. Here each agent is one
// sprite that walks A* paths over the scene's WalkGrid (so nobody crosses a
// building), plays its activity at each stop, and depth-sorts exactly like the
// manager (ARCHITECTURE §7: layer 2, forward cell while in transit). Presentation
// only: this reads game state and never writes it. GroundsScene just constructs
// it after the facilities render; it rebuilds itself when the week, facilities or
// the squad's injury/morale bands change.
import Phaser from 'phaser';
import { DEFAULT_PLAYER_COLORS, TILE_H } from '../config';
import { PITCH_COACH, PITCH_DRILL_LANES, PITCH_PASS_PAIR } from '../data/grounds';
import { depth } from '../world/iso';
import { findPath, type PathNode, type WalkGrid } from '../world/path';
import { bus } from '../core/events';
import { advanceInProgress } from '../core/advance';
import { getState, type Fixture, type GameState, type Player, type RivalClub } from '../core/state';
import { getCurrentFixture } from '../systems/fixtures';
import { awayPlayerIds } from '../systems/playerAvailability';
import { resolveLineup } from '../systems/lineup';
import { kitFromColors, type Kit } from '../art/match/kit';
import { resolveKits } from '../art/match/kitClash';
import type { StandCrowd } from '../art/grounds/clubPitch';
import { drawBall } from '../art/match/props';
import { toTexture } from '../art/pixel';
import { CHAR_DIRS, CHAR_FOOT_Y, CHAR_H, CHAR_W, CHAR_WALK_FRAMES, idleFigureFrame } from '../art/grounds/figure';
import {
  LIFE_PROPS,
  PERSON_FRAMES,
  lifePropTextures,
  personAtlas,
  personFrameName,
  personFrameX,
  personKey,
  personLook,
} from '../art/grounds/people';
import { lifePlayerLookKey, planLife, type Dir, type LifeAgent, type Stop } from '../world/groundsLife';
import { groundsMatchWeek, type GroundsMatchWeek } from '../world/groundsMatchWeek';
import { GroundsOccasion } from './groundsOccasion';

const CHAR_LAYER = 2;
const WALK_SPEED = 80; // px/s — an amble; the manager's tap-to-move is 120
const DRILL_MUL = 1.7;
const FRAME_MS = 125; // 8fps walk, as the manager
const FALLBACK_COLORS = DEFAULT_PLAYER_COLORS;
const TRAINING_BALL = 'grounds-training-ball';

interface Hooks {
  scene: Phaser.Scene;
  walkGrid: () => WalkGrid;
  cellToWorld: (gx: number, gy: number) => { x: number; y: number };
  crowd: (crowd: StandCrowd | undefined) => void;
  dusk: () => Phaser.GameObjects.GameObject;
}

interface Live {
  agent: LifeAgent;
  sprite: Phaser.GameObjects.Sprite;
  emote?: Phaser.GameObjects.Image | undefined;
  prop?: Phaser.GameObjects.Image | undefined;
  bed?: Phaser.GameObjects.Image | undefined;
  stopIdx: number;
  mode: 'act' | 'walk';
  path: PathNode[];
  /** True foot position, also used to place props. */
  px: number;
  py: number;
  cell: { x: number; y: number };
  dir: Dir;
  timer: number;
  clock: number;
}

export class GroundsLife {
  private live: Live[] = [];
  private atlases = new Set<string>();
  private usedAtlases = new Set<string>();
  private props = new Set<string>();
  private signature = '';
  private refreshPending = false;
  private offs: (() => void)[] = [];
  private passers: Live[] = [];
  private passingBall: Phaser.GameObjects.Image;
  private passingClock = 0;
  private occasion: GroundsOccasion;
  private occasionKey = '';
  private preview: GroundsMatchWeek | undefined;
  private readonly motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;

  constructor(private readonly h: Hooks) {
    this.ensureProps();
    this.occasion = new GroundsOccasion({ ...h, atlas: look => this.ensureAtlas(look) });
    if (!h.scene.textures.exists(TRAINING_BALL)) toTexture(h.scene, TRAINING_BALL, drawBall());
    this.passingBall = h.scene.add.image(0, 0, TRAINING_BALL).setScale(0.55).setVisible(false);
    // Registered after GroundsScene's own handlers, so walk-grid blocking is up to date.
    this.offs.push(bus.on('facility:placed', () => this.refresh()));
    this.offs.push(bus.on('state:changed', () => {
      // Fast-forward publishes several provisional lineups and fixtures. Keep
      // animating the current cast, then paint the settled week once, outside
      // the save task. A stopped run follows the same path as a completed one.
      if (advanceInProgress()) this.refreshPending = true;
      else if (!this.refreshPending) this.refresh();
    }));
    this.refresh();
  }

  /** Cast size — for debugging and QA. */
  count(): number {
    return this.live.length;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.occasion.destroy();
    this.clear();
    this.passingBall.destroy();
    for (const key of [...this.props, ...this.atlases]) {
      if (this.h.scene.textures.exists(key)) this.h.scene.textures.remove(key);
    }
    this.atlases.clear();
    this.usedAtlases.clear();
    this.props.clear();
  }

  // ── Planning ──

  private currentSignature(s: GameState, available: readonly Player[], fixture: Fixture | undefined,
      homeColors: readonly [string, string], opponent: RivalClub | undefined, visitors: readonly string[]): string {
    const facs = s.facilities.map((f) => `${f.id}:${f.defId}:${f.level}@${f.x},${f.y}`).join('|');
    const squad = available.map(p =>
      [p.id, lifePlayerLookKey(p), p.injuredWeeks > 0 ? '!' : p.morale < 40 ? 'l' : p.morale >= 75 ? 'h' : '', !!p.suspendedWeeks]);
    // The kit design (#79) re-dresses the cast when it changes.
    const kit = s.kit ? `${s.kit.pattern}${s.kit.trim}` : '';
    const tie = fixture ? [fixture.competitionId, fixture.id ?? fixture.round, fixture.homeId, fixture.awayId, !!fixture.result, !!fixture.unplayed].join('/') : '';
    return JSON.stringify([s.season, s.week, tie, facs, squad, s.clubId, homeColors, kit, opponent?.id, opponent?.colors, visitors, s.reputation,
      s.lineup.starters, s.lineup.bench, s.eventDeck.flags]);
  }

  /** The local playtest uses the same cast as the career, without changing any save. */
  previewMatchWeek(kind: 'home' | 'away' | 'final' | 'auto'): void {
    if (!import.meta.env.DEV) return;
    const s = getState();
    const opponentId = s.league.clubs.find(c => c.id !== s.clubId)?.id ?? 'visitor';
    this.preview = kind === 'auto' ? undefined : kind === 'away' ? { kind, opponentId }
      : { kind, opponentId, occupancy: kind === 'home' ? 0.25 : 0.94 };
    this.signature = '';
    this.occasionKey = '';
    this.refresh();
  }

  private refresh(): void {
    this.refreshPending = false;
    const s = getState();
    const away = awayPlayerIds(s);
    const fixture = getCurrentFixture(s, s.clubId);
    const available = s.squad.filter(p => !away.has(p.id));
    const club = s.league.clubs.find(c => c.id === s.clubId);
    const homeColours = club?.colors ?? FALLBACK_COLORS;
    const fixtureOpponent = fixture?.homeId === s.clubId ? fixture.awayId : fixture?.homeId;
    const opponentId = this.preview && this.preview.kind !== 'training' ? this.preview.opponentId : fixtureOpponent;
    const opponent = s.league.clubs.find(c => c.id === opponentId);
    const visitors = opponent?.squad?.length
      ? opponent.squad.filter(p => !p.injuredWeeks && !p.suspendedWeeks).slice(0, 8).map(lifePlayerLookKey)
      : Array.from({ length: 8 }, (_, i) => `${opponent?.id ?? 'visitor'}-${i}`);
    const sig = this.currentSignature(s, available, fixture, homeColours, opponent, visitors);
    if (sig === this.signature) return;
    this.signature = sig;
    this.clear();
    this.usedAtlases.clear();
    const week = this.preview ?? groundsMatchWeek(s, fixture);
    const travelling = week.kind === 'away';
    const kit = kitFromColors(homeColours, s.clubId);
    const agents = planLife({
      season: s.season,
      week: s.week,
      grid: this.h.walkGrid(),
      facilities: s.facilities.map((f) => ({ id: f.id, defId: f.defId, x: f.x, y: f.y })),
      squad: travelling ? available.filter(p => p.injuredWeeks > 0) : available,
      matchWeek: false,
      ...(!travelling && {
        fieldLanes: week.kind === 'final' ? PITCH_DRILL_LANES.slice(0, 2) : PITCH_DRILL_LANES,
        passPair: PITCH_PASS_PAIR,
        pitchCoach: PITCH_COACH,
      }),
    });
    for (const a of agents) this.spawn(a, kit);

    const visitor = opponent && week.kind !== 'training'
      ? resolveKits({ clubId: s.clubId, colors: homeColours }, { clubId: opponent.id, colors: opponent.colors }).away
      : kitFromColors(['#942446', '#ead5b9'], 'visitor');
    const selected = travelling ? resolveLineup(s.lineup, s.squad, away) : undefined;
    const travellers = selected ? [...selected.starters, ...selected.bench].flatMap(p => p ? [lifePlayerLookKey(p)] : []) : [];
    const key = `${s.season}/${s.week}/${week.kind}/${week.kind === 'training' ? '' : week.opponentId}`;
    this.occasion.show(week, kit, visitor, travellers, visitors, this.occasionKey !== key);
    this.occasionKey = key;
    // Both casts have released their old sprites. Keep only textures still in use.
    for (const atlas of this.atlases) {
      if (this.usedAtlases.has(atlas)) continue;
      this.h.scene.textures.remove(atlas);
      this.atlases.delete(atlas);
    }
  }

  private clear(): void {
    for (const l of this.live) {
      l.sprite.destroy();
      l.emote?.destroy();
      l.prop?.destroy();
      l.bed?.destroy();
    }
    this.live = [];
    this.passers = [];
    this.passingClock = 0;
    this.passingBall.setVisible(false);
  }

  // ── Textures ──

  private ensureProps(): void {
    for (const { key, buf } of lifePropTextures()) {
      if (!this.h.scene.textures.exists(key)) {
        toTexture(this.h.scene, key, buf);
        this.props.add(key);
      }
    }
  }

  /** One strip atlas per distinct look, generated on first use. */
  private ensureAtlas(look: ReturnType<typeof personLook>): string {
    const key = personKey(look);
    const tm = this.h.scene.textures;
    if (!tm.exists(key)) {
      const atlas = personAtlas(look);
      const canvas = document.createElement('canvas');
      canvas.width = atlas.w;
      canvas.height = atlas.h;
      const context = canvas.getContext('2d')!;
      const image = context.createImageData(atlas.w, atlas.h);
      image.data.set(atlas.data);
      context.putImageData(image, 0, 0);
      // The strip never changes. Register it after painting so Phaser needs
      // neither CanvasTexture's pixel readback nor a second WebGL upload.
      const tex = tm.create(key, canvas)!;
      tex.add('__BASE', 0, 0, 0, atlas.w, atlas.h);
      for (const dir of CHAR_DIRS) {
        for (const f of PERSON_FRAMES) tex.add(personFrameName(dir, f), 0, personFrameX(dir, f), 0, CHAR_W, CHAR_H);
      }
      this.atlases.add(key);
    }
    this.usedAtlases.add(key);
    return key;
  }

  // ── Agents ──

  private spawn(agent: LifeAgent, kit: Kit): void {
    const { scene } = this.h;
    const first = agent.stops[0]!;
    const atlas = this.ensureAtlas(personLook(agent.role, agent.lookKey, kit));
    const w = this.h.cellToWorld(first.cell.x, first.cell.y);
    const sprite = scene.add.sprite(w.x, w.y + TILE_H / 2, atlas, personFrameName(first.face, null));
    sprite.setOrigin(0.5, (CHAR_FOOT_Y + 1) / CHAR_H);
    const live: Live = {
      agent,
      sprite,
      stopIdx: 0,
      mode: 'act',
      path: [],
      px: w.x,
      py: w.y + TILE_H / 2,
      cell: { ...first.cell },
      dir: first.face,
      timer: first.dwell * agent.phase,
      clock: agent.phase * 1000,
    };
    if (agent.mood.emote) {
      live.emote = scene.add.image(w.x, w.y, agent.mood.emote === 'cloud' ? LIFE_PROPS.cloud : LIFE_PROPS.cross).setOrigin(0.5, 1);
    }
    if (agent.mood.slump) sprite.setScale(1, 0.9);
    this.live.push(live);
    if (first.kind === 'pass') this.passers.push(live);
    this.beginStop(live);
    this.place(live, !!this.motion?.matches);
  }

  update(deltaMs: number, timeMs: number): void {
    if (this.refreshPending && !advanceInProgress()) this.refresh();
    const reduced = !!this.motion?.matches;
    for (const l of this.live) {
      if (!reduced) {
        l.clock += deltaMs;
        if (l.mode === 'walk') this.stepWalk(l, deltaMs);
        else this.stepAct(l, deltaMs);
      }
      this.place(l, reduced);
    }
    if (reduced) this.passingBall.setVisible(false);
    else this.updatePass(deltaMs);
    this.occasion.update(timeMs);
  }

  private updatePass(deltaMs: number): void {
    const [left, right] = this.passers;
    if (!left || !right) return;
    this.passingClock = (this.passingClock + deltaMs) % 2400;
    const phase = (this.passingClock % 1200) / 1200;
    const flight = Math.max(0, Math.min(1, (phase - 0.22) / 0.64));
    const t = this.passingClock < 1200 ? flight : 1 - flight;
    const fromX = left.px + 6, toX = right.px - 6;
    this.passingBall.setVisible(true).setPosition(
      fromX + (toX - fromX) * t,
      left.py + (right.py - left.py) * t - 14 - Math.sin(t * Math.PI) * 13,
    ).setDepth(Math.max(this.depthAt(left), this.depthAt(right)) + 0.2);
  }

  private stop(l: Live): Stop {
    return l.agent.stops[l.stopIdx % l.agent.stops.length]!;
  }

  private stepWalk(l: Live, deltaMs: number): void {
    const next = l.path[0];
    if (!next) {
      this.beginStop(l);
      return;
    }
    const { mood } = l.agent;
    const drill = this.stop(l).kind === 'drill';
    const move = (WALK_SPEED * mood.speedMul * (drill ? DRILL_MUL : 1) * deltaMs) / 1000;
    const target = this.h.cellToWorld(next.x, next.y);
    const ty = target.y + TILE_H / 2;
    const dx = target.x - l.px;
    const dy = ty - l.py;
    const dist = Math.hypot(dx, dy);
    l.dir = stepDirOf(next.x - l.cell.x, next.y - l.cell.y);
    if (dist <= move || dist === 0) {
      l.px = target.x;
      l.py = ty;
      l.cell = { x: next.x, y: next.y };
      l.path.shift();
      if (l.path.length === 0) this.beginStop(l);
    } else {
      l.px += (dx / dist) * move;
      l.py += (dy / dist) * move;
    }
  }

  /** Arrived (or spawned): take the stop's pose. */
  private beginStop(l: Live): void {
    const stop = this.stop(l);
    l.mode = 'act';
    l.dir = stop.face;
    // `timer` is pre-seeded (phase) on spawn; later stops start a full dwell.
    if (l.timer <= 0) l.timer = stop.dwell;
    this.applyPose(l, stop);
  }

  private stepAct(l: Live, deltaMs: number): void {
    l.timer -= deltaMs / 1000;
    if (l.timer > 0) return;
    const nextIdx = (l.stopIdx + 1) % l.agent.stops.length;
    const next = l.agent.stops[nextIdx]!;
    this.clearPose(l);
    l.stopIdx = nextIdx;
    l.timer = 0;
    if (next.cell.x === l.cell.x && next.cell.y === l.cell.y) {
      this.beginStop(l);
      return;
    }
    const path = findPath(this.h.walkGrid(), l.cell, next.cell);
    if (path.length === 0) {
      this.beginStop(l); // unreachable right now — just stay put and carry on
      return;
    }
    l.path = path;
    l.mode = 'walk';
  }

  private applyPose(l: Live, stop: Stop): void {
    const { scene } = this.h;
    l.sprite.setVisible(true);
    if (stop.kind === 'video') {
      l.sprite.setVisible(false); // inside, watching the footage
      l.emote?.setVisible(false);
    } else if (stop.kind === 'sit') {
      l.sprite.setCrop(0, 0, CHAR_W, CHAR_FOOT_Y - 6); // legs tucked behind the table
    } else if (stop.kind === 'lift' && !l.prop) {
      l.prop = scene.add.image(l.px, l.py, LIFE_PROPS.barbell).setOrigin(0.5, 1);
    } else if (stop.kind === 'treat' && !l.bed) {
      l.bed = scene.add.image(l.px, l.py, LIFE_PROPS.bed).setOrigin(0.5, 0.7);
    }
  }

  private clearPose(l: Live): void {
    l.sprite.setVisible(true);
    l.sprite.setCrop();
    l.sprite.setAngle(0);
    l.sprite.setOrigin(0.5, (CHAR_FOOT_Y + 1) / CHAR_H);
    l.prop?.destroy();
    l.prop = undefined;
    l.bed?.destroy();
    l.bed = undefined;
    l.emote?.setVisible(true);
  }

  /** Draw the current animation cell at the route's existing foot position. */
  private place(l: Live, reduced: boolean): void {
    const s = l.sprite;
    const { mood, role } = l.agent;
    const stop = this.stop(l);
    const walking = l.mode === 'walk';
    const d = this.depthAt(l);
    let yOff = 0;

    if (walking) {
      const stepMs = mood.limp ? FRAME_MS * 2 : FRAME_MS - mood.bounce * 10;
      const step = Math.floor(l.clock / stepMs) % CHAR_WALK_FRAMES;
      s.setFrame(personFrameName(l.dir, reduced ? null : step));
    } else {
      const working = stop.kind === 'lift' || stop.kind === 'pass' || stop.kind === 'cheer' ||
        (stop.kind === 'drill' && mood.bounce > 0) || role === 'groundskeeper' ||
        ((role === 'coach' || role === 'physio') && stop.kind === 'meet');
      const frame = idleFigureFrame(l.clock, working, reduced);
      s.setFrame(personFrameName(l.dir, frame));
      switch (stop.kind) {
        case 'lift':
          l.prop?.setPosition(l.px, l.py - (frame === 'work' ? 14 : 6)).setDepth(d + 0.1);
          break;
        case 'sit':
          yOff = 3;
          break;
        case 'treat':
          // Lying on the table: tip the body over (about its middle) onto a bed.
          s.setOrigin(0.5, 0.5);
          s.setAngle(l.agent.injured ? -90 : 90);
          yOff = -(CHAR_FOOT_Y - CHAR_H / 2) - 4;
          l.bed?.setPosition(l.px, l.py - 2).setDepth(d - 0.1);
          break;
        default:
          break;
      }
    }

    s.setPosition(l.px, l.py + yOff);
    s.setDepth(d);
    l.emote?.setPosition(l.px, l.py - CHAR_H + 6 + Math.min(0, yOff)).setDepth(d + 0.2);
  }

  private depthAt(l: Live): number {
    const here = l.cell;
    const next = l.mode === 'walk' ? l.path[0] : undefined;
    // In transit, sort with whichever of the two cells is further forward so the
    // floor tile being stepped onto never draws over the feet.
    const fwd = next && next.x + next.y > here.x + here.y ? next : here;
    return depth(fwd.x, fwd.y, CHAR_LAYER);
  }
}

function stepDirOf(dx: number, dy: number): Dir {
  if (dx > 0) return 'e';
  if (dx < 0) return 'w';
  if (dy > 0) return 's';
  return 'n';
}
