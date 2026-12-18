import Phaser from 'phaser';
import { GRID_W, GRID_H, TILE_W, TILE_H } from '../config';
import { gridToScreen, screenToGrid, depth, inBounds } from '../world/iso';
import { CameraController, fitZoom } from '../world/camera';
import { WalkGrid, autoPaths, findPath, nearestWalkable, onWalkway, type PathNode } from '../world/path';
import { CLUB_PITCH, FACILITY_PLOTS, PLOT_SIZE, onClubPitch, onGroundsWalkway, plotAt, type GroundCell } from '../data/grounds';
import { CLUB_POST_ANCHOR, CLUB_STAND_ANCHOR, clubPitchArt, clubPostArt, clubStandArt, type StandCrowd } from '../art/grounds/clubPitch';
import { plotMarkerArt, stadiumMarkerArt } from '../art/grounds/markers';
import { toTexture } from '../art/pixel';
import {
  PlacementController,
  footprintTiles,
  onPlacementMode,
  setActiveGroundsScene,
  suggestSpot,
} from '../world/placement';
import { FACILITY_CATALOG, type FacilityDefId } from '../data/facility';
import { getState, type PlacedFacility } from '../core/state';
import { bus } from '../core/events';
import { openBuildScreen, openFacilityPopup, openStadiumPopup } from '../ui/screens/build';
import { attachGroundsFx } from '../fx/particles';
import { BuildFx } from '../world/buildFx';
import {
  grassVariantKey,
  pathEdgeKey,
  dirtEdgeKey,
  SIDES,
  SURROUND_KEY,
  SURROUND_SIZE,
  type Side,
} from '../art/grounds/tiles';
import { CHAR_H, CHAR_FOOT_Y, facesCamera, idleFigureFrame } from '../art/grounds/figure';
import { facilityOrigin } from '../art/grounds/facilities';
import { ensureFacilityTexture } from '../art/grounds';
import {
  decorLayout,
  gateArch,
  surroundPaths,
  SURROUND_DEPTH,
} from '../art/grounds/decor';
import { ROUGH } from '../art/grounds/palette';
import { leagueTitleRewards } from '../systems/leagueTitleRewards';
import { GroundsLife } from './groundsLife';

type Dir = 'n' | 'e' | 's' | 'w';

// grid +x = 'e', +y = 's' — on screen +gx runs right-down and +gy left-down;
// the manager's frames face those diagonals (src/art/grounds/manager.ts).
function stepDir(dx: number, dy: number): Dir {
  if (dx > 0) return 'e';
  if (dx < 0) return 'w';
  if (dy > 0) return 's';
  return 'n';
}

const CHAR_SPEED = 120; // px/s
// Feet stand on the tile centre: half a tile below the cell's top vertex.
const CHAR_FOOT_DY = TILE_H / 2;
// Characters sort one layer above facilities (layer 1) so that on a depth tie
// (standing just in front of a building's front row) they draw in front.
const CHAR_LAYER = 2;
const OCCUPIED_STAND = 'club-stand-occupied';
const PLOT_MARKER = 'club-plot-marker';
const STADIUM_MARKER = 'club-stadium-marker';
const MARKER_DEPTH = 10000;

// Tile ids -> generated texture keys (BAK-158). Grass picks a lawn variant per cell.
enum Tile {
  Grass = 0,
  Dirt = 1,
  Path = 2,
}
const KEY: Record<Exclude<Tile, Tile.Grass>, string> = {
  [Tile.Dirt]: 'tile-dirt',
  [Tile.Path]: 'tile-path',
};

// Neighbour offset for each cell side (n = -gy, e = +gx, s = +gy, w = -gx).
const SIDE_STEP: Record<Side, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

// Material of a cell anywhere on the map: grid tiles, the paved surround, or rough grass.
type Material = Tile | 'rough';
type FloorStamp = (key: string, x: number, y: number, edge: boolean) => void;
const FLOOR_KEY = 'club-ground-floor';

/**
 * GroundsScene renders the isometric club grounds from an in-memory tile
 * array (ARCHITECTURE.md §4 — no Tiled/JSON tilemaps). Depth-sorted via iso.depth
 * so later sprites (characters, facilities) layer correctly.
 */
export class GroundsScene extends Phaser.Scene {
  // Exposed for later WUs (placement, pathing) to read. Indexed [gy][gx].
  private tiles: Tile[][] = [];
  // Paved cells outside the grid (walkway ring + entrance road), as "gx,gy" keys.
  private pavedSurround = new Set<string>();
  private floorImages: Phaser.GameObjects.Image[] = [];
  private pathsFor: string | undefined;
  private floor: Phaser.Textures.CanvasTexture | undefined;
  // The facilities the placement tint was computed against (re-tint if they change, #395).
  private placedFor: readonly PlacedFacility[] | null = null;
  // A press that started on the placement ghost drags the ghost, not the camera (#395).
  private draggingGhost = false;
  // X offset applied to every rendered tile so negative-screenX cells stay on canvas.
  private offsetX = GRID_H * (TILE_W / 2);
  private camController!: CameraController;

  // Character + pathing state (BAK-161).
  private walkGrid!: WalkGrid;
  private walkGridFor: Map<string, Pick<PlacedFacility, 'defId' | 'x' | 'y'>> | undefined;
  private char!: Phaser.GameObjects.Sprite;
  private charCell: { gx: number; gy: number } = { gx: 0, gy: 0 };
  private path: PathNode[] = [];
  private lastDir: Dir = 's';
  private idleClock = 0;
  private readonly motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;

  // Facility placement (WU-8 / BAK-178).
  private placement!: PlacementController;
  // Rendered facility sprites keyed by PlacedFacility instance id (for re-render).
  private facilitySprites = new Map<string, Phaser.GameObjects.Image>();
  // Last rendered grid origin per facility, to spot moves and removals (#78).
  private facilitySpots = new Map<string, { x: number; y: number; defId: FacilityDefId }>();
  // The facility picked up in move mode, drawn faded until it lands (#78).
  private dimmedId: string | null = null;
  private offPlacementMode: (() => void) | null = null;
  // Construction / upgrade animations (GitHub #24); created after the first render
  // so facilities already in the save don't animate on load.
  private buildFx: BuildFx | undefined;
  private offFacilityPlaced: (() => void) | null = null;
  private offStateChanged: (() => void) | null = null;
  // Players, staff and fans using the facilities (#23).
  private life: GroundsLife | null = null;
  private entrance: Phaser.GameObjects.Image | undefined;
  private stand!: Phaser.GameObjects.Image;
  private stadiumMarker!: Phaser.GameObjects.Image;
  private plotMarkers: { plot: GroundCell; icon: Phaser.GameObjects.Image }[] = [];
  private standPreview: 0 | 1 | 2 | 3 | null = null;
  private standCrowd: StandCrowd | undefined;
  private crowdStandLevel: number | undefined;

  constructor() {
    super('Grounds'); // scene key per ARCHITECTURE.md §7
  }

  create(): void {
    // Phaser reuses this instance when the scene restarts (Grounds → Match →
    // Grounds), so per-run bookkeeping must start empty: stale entries point at
    // sprites the last run destroyed, and the facilities would never be redrawn.
    this.facilitySprites.clear();
    this.facilitySpots.clear();
    this.floorImages = [];
    this.plotMarkers = [];
    this.pathsFor = undefined;
    this.dimmedId = null;
    this.standPreview = null;
    this.standCrowd = undefined;
    this.crowdStandLevel = undefined;
    this.entrance = undefined;
    this.path = [];
    this.lastDir = 's';
    this.idleClock = 0;
    // The last run's BuildFx is detached from the update loop: with it, the first
    // render would start a build animation (alpha 0) that never plays out.
    this.buildFx = undefined;
    this.tiles = this.buildTileArray();
    this.renderGround();
    this.renderClubPitch();
    this.setupCamera();
    this.setupCharacter();
    this.setupPlacement();
    this.setupTapToMove();
    this.renderFacilities();

    // Register with the DOM ↔ scene bridge so build.ts can start placement mode.
    setActiveGroundsScene(this);
    this.buildFx = new BuildFx(this);
    attachGroundsFx(this); // BAK-201: pooled coin/dust/confetti particle FX (WU-14)

    // Re-render facilities whenever one is placed or state otherwise changes
    // (e.g. an upgrade bumps a level). Kept unsubscribed on shutdown.
    this.offFacilityPlaced = bus.on('facility:placed', () => this.renderFacilities());
    this.offStateChanged = bus.on('state:changed', () => {
      this.renderFacilities();
      this.refreshPennant();
    });
    this.life = new GroundsLife({
      scene: this,
      walkGrid: () => this.walkGrid,
      cellToWorld: (gx, gy) => this.cellToWorld(gx, gy),
      crowd: crowd => this.setStandCrowd(crowd),
      dusk: () => {
        const { minX, minY, maxX, maxY } = this.worldBounds();
        const { x, y, w, h } = CLUB_PITCH;
        return this.add.graphics().setDepth(9000)
          .fillStyle(0x102745, 0.42).fillRect(minX, minY, maxX - minX, maxY - minY)
          .fillStyle(0xf5eec0, 0.17).fillPoints([
            this.cellToWorld(x, y), this.cellToWorld(x + w, y),
            this.cellToWorld(x + w, y + h), this.cellToWorld(x, y + h),
          ], true);
      },
    });
    // Leaving move mode (placed or cancelled) restores the picked-up facility.
    this.offPlacementMode = onPlacementMode((mode) => {
      if (!mode) this.undim();
      this.refreshGroundMarkers();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.cancelPlacement());

    // Detach camera listeners + bus subs when the scene shuts down (Grounds -> Match).
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.floor) this.textures.remove(FLOOR_KEY);
      this.floor = undefined;
      this.camController.destroy();
      this.offFacilityPlaced?.();
      this.offStateChanged?.();
      this.offPlacementMode?.();
      this.placement.cancel();
      this.life?.destroy();
      this.life = null;
      setActiveGroundsScene(null);
    });
  }

  private setupPlacement(): void {
    this.placement = new PlacementController(this, this.walkGrid, {
      cellToWorld: (gx, gy) => this.cellToWorld(gx, gy),
      depth,
    });
  }

  /**
   * Enter facility placement mode (called from the DOM build menu via the
   * registry). The ghost starts on the free spot nearest the middle of the screen
   * and the camera eases there if it is off screen (#395).
   */
  enterPlacementMode(defId: FacilityDefId, plot?: GroundCell): void {
    if (defId === 'grandstand') {
      openStadiumPopup(this);
      return;
    }
    this.undim();
    const spot = plot ?? suggestSpot(getState(), defId, this.viewCentreCell());
    if (!spot) {
      bus.emit('ui:notify', { text: 'There are no open plots for this facility.', kind: 'info' });
      return;
    }
    this.placedFor = getState().facilities;
    this.placement.enterPlacementMode(defId, spot);
    this.easeToFootprint(spot.x, spot.y, FACILITY_CATALOG[defId].footprint);
  }

  /** Build or move at the aimed spot: the placement bar's Build here button (#395). */
  confirmPlacement(): void {
    this.placement.confirm();
  }

  /** The grid point (fractional) under the middle of the camera view. */
  private viewCentreCell(): { x: number; y: number } {
    const mid = this.cameras.main.midPoint;
    const a = (mid.x - this.offsetX) / (TILE_W / 2);
    const b = (mid.y - TILE_H / 2) / (TILE_H / 2);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }

  /** Pan the camera (eased) to a footprint if it isn't comfortably on screen (#395). */
  private easeToFootprint(gx: number, gy: number, fp: { w: number; h: number }): void {
    const cam = this.cameras.main;
    const top = this.cellToWorld(gx, gy);
    const centre = { x: top.x + ((fp.w - fp.h) * TILE_W) / 4, y: top.y + ((fp.w + fp.h) * TILE_H) / 4 };
    const view = cam.worldView;
    // Keep clear of the placement bar on top and the dock along the bottom.
    const mx = view.width * 0.15;
    const my = view.height * 0.25;
    const inside =
      centre.x > view.x + mx && centre.x < view.right - mx && centre.y > view.y + my && centre.y < view.bottom - my;
    if (!inside) cam.pan(centre.x, centre.y, 350, 'Sine.easeInOut');
  }

  /** Pick up a placed facility to move it (#78): the original fades until it lands. */
  enterMoveMode(facilityId: string): void {
    const f = getState().facilities.find((x) => x.id === facilityId);
    if (!f || f.defId === 'grandstand') return;
    this.undim();
    this.placedFor = getState().facilities;
    this.placement.enterMoveMode(f);
    this.dimmedId = f.id;
    this.facilitySprites.get(f.id)?.setAlpha(0.35);
  }

  /** Leave build/move mode without changing anything. */
  cancelPlacement(): void {
    this.placement.cancel();
  }

  private undim(): void {
    if (this.dimmedId === null) return;
    this.facilitySprites.get(this.dimmedId)?.setAlpha(1);
    this.dimmedId = null;
  }

  payoutPoint(facilityId: string): { x: number; y: number } | undefined {
    const sprite = this.facilitySprites.get(facilityId);
    if (!sprite) return;
    const bounds = sprite.getBounds();
    const camera = this.cameras.main;
    const canvas = this.game.canvas.getBoundingClientRect();
    return {
      x: canvas.left + (camera.centerX + (bounds.centerX - camera.midPoint.x) * camera.zoom) * canvas.width / this.scale.width,
      y: canvas.top + (camera.centerY + (bounds.top - camera.midPoint.y) * camera.zoom) * canvas.height / this.scale.height,
    };
  }

  bumpPayout(facilityId: string, duration: number): (() => void) | undefined {
    const sprite = this.facilitySprites.get(facilityId);
    if (!this.sys.isActive() || !sprite?.active || sprite.alpha < 1) return;
    const { scaleX, scaleY } = sprite;
    const { UPDATE, SHUTDOWN } = Phaser.Scenes.Events;
    let elapsed = 0;
    let running = true;
    const stop = () => {
      if (!running) return;
      running = false;
      this.events.off(UPDATE, step);
      this.events.off(SHUTDOWN, stop);
      if (sprite.active) sprite.setScale(scaleX, scaleY);
    };
    const step = (_time: number, delta: number) => {
      elapsed += delta;
      if (!sprite.active || elapsed >= duration) {
        stop();
        return;
      }
      const squash = 1 - Math.abs(2 * elapsed / duration - 1);
      sprite.setScale(scaleX * (1 + .06 * squash), scaleY * (1 - .06 * squash));
    };
    // The production Phaser bundle omits the tween plugin.
    this.events.on(UPDATE, step);
    this.events.once(SHUTDOWN, stop);
    return stop;
  }

  /** Grid -> world (screen) point with the centering offset baked in. */
  private cellToWorld(gx: number, gy: number): { x: number; y: number } {
    const p = gridToScreen(gx, gy);
    return { x: p.x + this.offsetX, y: p.y };
  }

  private setupCharacter(): void {
    // All cells walkable initially; facilities (WU-8) will call setBlocked.
    this.walkGrid = new WalkGrid(GRID_W, GRID_H);
    this.walkGridFor = undefined;

    const startGx = Math.floor(GRID_W / 2);
    const startGy = GRID_H - 1;
    this.charCell = { gx: startGx, gy: startGy };
    const w = this.cellToWorld(startGx, startGy);
    this.char = this.add.sprite(w.x, w.y + CHAR_FOOT_DY, 'char-idle-s');
    // Anchor on the ground-contact row so the feet sit on the tile centre.
    this.char.setOrigin(0.5, (CHAR_FOOT_Y + 1) / CHAR_H);
    this.char.setDepth(depth(startGx, startGy, CHAR_LAYER));
  }

  /** Grid cell under a pointer. Tiles anchor at their top vertex, so shift by half a tile. */
  private pointerCell(pointer: Phaser.Input.Pointer): { gx: number; gy: number } {
    return screenToGrid(pointer.worldX - this.offsetX, pointer.worldY - TILE_H / 2);
  }

  /** Expose the walkability grid so later WUs can block facility footprints. */
  getWalkGrid(): WalkGrid {
    return this.walkGrid;
  }

  private setupTapToMove(): void {
    // Aim, then build (#395). While placing, a press on the ghost can drag it;
    // a tap elsewhere aims it there; a tap on the ghost (or the bar's Build here)
    // builds. A mouse hovering only previews: the ghost stays where it was aimed.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.draggingGhost = false;
      if (!this.placement.active || this.input.manager.pointers.filter((p) => p.isDown).length > 1) return;
      const cell = this.pointerCell(pointer);
      if (this.placement.hitsGhost(cell.gx, cell.gy, pointer.worldX, pointer.worldY)) {
        this.draggingGhost = true;
        this.camController.holdPan(true);
      }
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.placement.active) return;
      const cell = this.pointerCell(pointer);
      const plot = plotAt(cell.gx, cell.gy);
      if (this.draggingGhost && pointer.isDown) {
        const aim = this.placement.aim;
        if (plot && (aim.x !== plot.x || aim.y !== plot.y)) this.placement.moveGhost(plot.x, plot.y);
        return;
      }
      if (!pointer.isDown && !pointer.wasTouch) {
        if (plot) this.placement.hover(plot.x, plot.y);
        else this.placement.clearHover();
      }
    });
    this.input.on('gameout', () => this.placement.clearHover());

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const onGhost = this.draggingGhost;
      this.draggingGhost = false;
      this.camController.holdPan(false);
      // BAK-159 contract: ignore taps that were actually pans (or ghost drags).
      if (this.camController.wasDragging()) return;
      const cell = this.pointerCell(pointer);
      const plot = plotAt(cell.gx, cell.gy);

      // Placement mode: a tap on the ghost builds; anywhere else it aims.
      if (this.placement.active) {
        if (onGhost) this.placement.confirm(); // refuses with a notice if the spot is bad
        else if (plot) this.placement.moveGhost(plot.x, plot.y);
        return;
      }

      const stadiumSide = cell.gy < CLUB_PITCH.y && cell.gy >= -4 && cell.gx >= 5 && cell.gx < GRID_W - 5;
      if (stadiumSide || this.stadiumMarker.getBounds().contains(pointer.worldX, pointer.worldY)) {
        openStadiumPopup(this);
        return;
      }

      // Tapping a placed facility opens its upgrade/info popup.
      const hit = plot ? this.facilityAt(plot.x, plot.y) : this.facilityAt(cell.gx, cell.gy);
      if (hit) {
        openFacilityPopup(hit);
        return;
      }
      if (plot) {
        openBuildScreen(this, 'all', plot);
        return;
      }

      if (!inBounds(cell.gx, cell.gy)) return;
      if (!this.walkGrid.isWalkable(cell.gx, cell.gy)) return;
      this.path = findPath(
        this.walkGrid,
        { x: this.charCell.gx, y: this.charCell.gy },
        { x: cell.gx, y: cell.gy },
      );
    });
  }

  /** The placed facility whose footprint covers (gx, gy), if any. */
  private facilityAt(gx: number, gy: number): PlacedFacility | undefined {
    return getState().facilities.find((f) => {
      const def = FACILITY_CATALOG[f.defId];
      return gx >= f.x && gx < f.x + def.footprint.w && gy >= f.y && gy < f.y + def.footprint.h;
    });
  }

  /**
   * Render every placed facility from state as a `facility-<defId>-<level>` sprite and
   * block its footprint tiles for pathing. Idempotent: existing sprites are
   * reused/updated (levels can change on upgrade); removed facilities are culled.
   */
  private renderFacilities(): void {
    const facilities = getState().facilities;
    const seen = new Set<string>();

    for (const f of facilities) {
      if (f.defId === 'grandstand') continue;
      seen.add(f.id);
      const def = FACILITY_CATALOG[f.defId];
      // Anchor the sprite at the top vertex of the footprint's origin (x, y) tile
      // — the same top-vertex convention the tile images use. Facility textures
      // rise above their footprint diamond, so the origin comes from
      // facilityOrigin() (diamond top vertex within the texture).
      const world = this.cellToWorld(f.x, f.y);
      // Depth uses the footprint's FRONT tile (max gx+gy) so it layers above
      // tiles/characters standing behind it (ARCHITECTURE §7).
      const frontGx = f.x + def.footprint.w - 1;
      const frontGy = f.y + def.footprint.h - 1;
      const d = depth(frontGx, frontGy, 1);

      const key = ensureFacilityTexture(this, f.defId, f.level); // painted now if boot left it (N10.6)
      let sprite = this.facilitySprites.get(f.id);
      const isNew = !sprite;
      const was = this.facilitySpots.get(f.id);
      const moved = !isNew && !!was && (was.x !== f.x || was.y !== f.y);
      this.facilitySpots.set(f.id, { x: f.x, y: f.y, defId: f.defId });
      if (moved) {
        // Knock down a copy at the old spot while the real one goes up at the new one.
        const old = this.cellToWorld(was.x, was.y);
        const ghost = this.add.image(old.x, old.y, key).setOrigin(sprite!.originX, sprite!.originY).setDepth(sprite!.depth);
        this.buildFx?.demolish(ghost, def, old);
        if (this.dimmedId === f.id) this.dimmedId = null;
        sprite!.setAlpha(1);
      }
      if (!sprite) {
        sprite = this.add.image(world.x, world.y, key);
        this.facilitySprites.set(f.id, sprite);
      }
      // Level art differs in height, so the swap re-derives the origin too.
      const upgraded = !isNew && sprite.texture.key !== key;
      if (sprite.texture.key !== key) sprite.setTexture(key);
      const o = facilityOrigin(def.footprint, sprite.height);
      sprite.setOrigin(o.x, o.y);
      sprite.setPosition(world.x, world.y);
      sprite.setDepth(d);
      if (isNew || moved) this.buildFx?.construct(sprite, def, world);
      else if (upgraded) this.buildFx?.upgrade(sprite, def, world);
    }

    // Facilities no longer in state were demolished (#78): play it in reverse.
    for (const [id, sprite] of this.facilitySprites) {
      if (seen.has(id)) continue;
      this.facilitySprites.delete(id);
      const spot = this.facilitySpots.get(id);
      this.facilitySpots.delete(id);
      if (spot) this.buildFx?.demolish(sprite, FACILITY_CATALOG[spot.defId], this.cellToWorld(spot.x, spot.y));
      else sprite.destroy();
    }
    if (this.dimmedId !== null && !this.facilitySprites.has(this.dimmedId)) this.dimmedId = null;

    this.syncWalkGrid(facilities);
    this.syncFootpaths(facilities);
    this.refreshStand();
    this.refreshGroundMarkers();
    // Facilities changed under the ghost (an Undo, a demolish): re-tint the valid spots.
    if (this.placement.active && this.placedFor !== facilities) {
      this.placedFor = facilities;
      this.placement.refresh();
    }
  }

  private refreshGroundMarkers(): void {
    const show = !this.placement.active;
    this.stadiumMarker.setVisible(show);
    for (const { plot, icon } of this.plotMarkers) icon.setVisible(show && !this.facilityAt(plot.x, plot.y));
  }

  private syncFootpaths(facilities: readonly PlacedFacility[]): void {
    const buildings = facilities.filter(f => f.defId !== 'grandstand');
    const layout = buildings.map(f => `${f.defId}@${f.x},${f.y}`).join('|');
    if (layout === this.pathsFor) return;
    this.pathsFor = layout;
    const links = autoPaths(buildings, GRID_W, GRID_H, onGroundsWalkway);
    this.tiles = this.buildTileArray(new Set(links.map(c => `${c.x},${c.y}`)));
    this.renderFloor();
  }

  /** Preview a stadium tier in the landscape without changing the saved Grandstand. */
  previewStadium(level: 0 | 1 | 2 | 3 | null): void {
    this.standPreview = level;
    this.refreshStand();
  }

  /**
   * Dev-only playtest hook (never in a release build), same pattern as previewStadium. With `?e2e` in a
   * dev build, run `__nrlGame.scene.getScene('Grounds').previewMatchWeek('final')` ('home' | 'away' | 'final' | 'auto').
   */
  previewMatchWeek(kind: 'home' | 'away' | 'final' | 'auto'): void {
    if (import.meta.env.DEV) this.life?.previewMatchWeek(kind);
  }

  private setStandCrowd(crowd: StandCrowd | undefined): void {
    if (!crowd && !this.standCrowd) return;
    this.standCrowd = crowd;
    this.crowdStandLevel = undefined;
    if (this.stand.scene) this.refreshStand();
    if (!crowd && this.textures.exists(OCCUPIED_STAND)) this.textures.remove(OCCUPIED_STAND);
  }

  private refreshStand(): void {
    const level = this.standPreview ?? getState().facilities.find(f => f.defId === 'grandstand')?.level ?? 0;
    const key = `club-stand-${level}`;
    if (!this.textures.exists(key)) toTexture(this, key, clubStandArt(level));
    if (!this.standCrowd) {
      this.stand.setTexture(key);
      return;
    }
    if (this.crowdStandLevel !== level) {
      this.stand.setTexture(key);
      toTexture(this, OCCUPIED_STAND, clubStandArt(level, this.standCrowd));
      this.crowdStandLevel = level;
    }
    this.stand.setTexture(OCCUPIED_STAND);
  }

  private renderClubPitch(): void {
    const pitch = this.cellToWorld(CLUB_PITCH.x, CLUB_PITCH.y);
    if (!this.textures.exists('club-pitch')) toTexture(this, 'club-pitch', clubPitchArt());
    this.add.image(pitch.x - CLUB_PITCH.h * TILE_W / 2, pitch.y, 'club-pitch').setOrigin(0).setDepth(-1);

    if (!this.textures.exists('club-pitch-posts')) toTexture(this, 'club-pitch-posts', clubPostArt());
    const postY = CLUB_PITCH.y + CLUB_PITCH.h / 2 - 1;
    for (const x of [CLUB_PITCH.x + 2, CLUB_PITCH.x + CLUB_PITCH.w - 2]) {
      const p = this.cellToWorld(x, postY);
      this.add.image(p.x - CLUB_POST_ANCHOR.x, p.y - CLUB_POST_ANCHOR.y, 'club-pitch-posts')
        .setOrigin(0).setDepth(depth(x, postY + 2, 1));
    }
    const mid = CLUB_PITCH.x + CLUB_PITCH.w / 2;
    const anchor = this.cellToWorld(mid, CLUB_PITCH.y);
    this.stand = this.add.image(anchor.x - CLUB_STAND_ANCHOR.x, anchor.y - CLUB_STAND_ANCHOR.y, '__WHITE')
      .setOrigin(0).setDepth(depth(mid, CLUB_PITCH.y - 1, 1));
    this.refreshStand();
    if (!this.textures.exists(STADIUM_MARKER)) toTexture(this, STADIUM_MARKER, stadiumMarkerArt());
    const marker = this.cellToWorld(mid + 3, CLUB_PITCH.y - 1);
    this.stadiumMarker = this.add.image(marker.x, marker.y - 19, STADIUM_MARKER).setDepth(MARKER_DEPTH);
  }

  /**
   * Block exactly the tiles under facilities (moves and demolitions free tiles),
   * then step the manager out of any footprint and re-route a path that now
   * crosses one. Grounds life re-plans on the same state change (#78).
   */
  private syncWalkGrid(facilities: readonly PlacedFacility[]): void {
    const previous = this.walkGridFor;
    if (previous?.size === facilities.length && facilities.every(({ id, defId, x, y }) => {
      const spot = previous.get(id);
      return spot?.defId === defId && spot.x === x && spot.y === y;
    })) return;

    // A partially written grid must retry even if state reverts to the previous layout.
    this.walkGridFor = undefined;
    const blocked = new Set<string>();
    for (const f of facilities) {
      for (const t of footprintTiles(FACILITY_CATALOG[f.defId], f.x, f.y)) blocked.add(`${t.x},${t.y}`);
    }
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) this.walkGrid.setBlocked(x, y, blocked.has(`${x},${y}`));
    }
    this.reconcileManagerPath();
    this.walkGridFor = new Map(facilities.map(({ id, defId, x, y }) => [id, { defId, x, y }]));
  }

  private reconcileManagerPath(): void {
    if (!this.char) return;
    const here = { x: this.charCell.gx, y: this.charCell.gy };
    if (!this.walkGrid.isWalkable(here.x, here.y)) {
      const out = nearestWalkable(this.walkGrid, here);
      if (out) {
        const w = this.cellToWorld(out.x, out.y);
        this.char.setPosition(w.x, w.y + CHAR_FOOT_DY).setDepth(depth(out.x, out.y, CHAR_LAYER));
        this.charCell = { gx: out.x, gy: out.y };
      }
      this.path = [];
      return;
    }
    if (this.path.some((n) => !this.walkGrid.isWalkable(n.x, n.y))) {
      const goal = this.path[this.path.length - 1]!;
      this.path = this.walkGrid.isWalkable(goal.x, goal.y) ? findPath(this.walkGrid, here, goal) : [];
    }
  }

  update(time: number, delta: number): void {
    this.stepCharacter(delta);
    this.life?.update(delta, time);
  }

  private stepCharacter(delta: number): void {
    const reduced = !!this.motion?.matches;
    if (this.path.length === 0) {
      if (this.char.anims.isPlaying) this.char.anims.stop();
      this.idleClock += delta;
      const blink = facesCamera(this.lastDir) && idleFigureFrame(this.idleClock, false, reduced) === 'blink';
      const key = `char-${blink ? 'blink' : 'idle'}-${this.lastDir}`;
      if (this.char.texture.key !== key) this.char.setTexture(key);
      return;
    }

    this.idleClock = 0;
    const next = this.path[0]!;
    const target = this.cellToWorld(next.x, next.y);
    const targetY = target.y + CHAR_FOOT_DY;
    const dx = target.x - this.char.x;
    const dy = targetY - this.char.y;
    const dist = Math.hypot(dx, dy);
    const move = (CHAR_SPEED * delta) / 1000;

    if (dist <= move || dist === 0) {
      // Arrived at the node: snap, advance, update facing/depth.
      this.char.setPosition(target.x, targetY);
      const stepped = this.path.shift()!;
      const dir = stepDir(stepped.x - this.charCell.gx, stepped.y - this.charCell.gy);
      this.charCell = { gx: stepped.x, gy: stepped.y };
      this.char.setDepth(depth(this.charCell.gx, this.charCell.gy, CHAR_LAYER));
      this.setFacing(dir, reduced);
    } else {
      const dir = stepDir(next.x - this.charCell.gx, next.y - this.charCell.gy);
      this.setFacing(dir, reduced);
      this.char.x += (dx / dist) * move;
      this.char.y += (dy / dist) * move;
      // In transit, sort with whichever of the two cells is further forward so
      // the floor tile being stepped onto never draws over the feet.
      const fwd = next.x + next.y > this.charCell.gx + this.charCell.gy ? { gx: next.x, gy: next.y } : this.charCell;
      this.char.setDepth(depth(fwd.gx, fwd.gy, CHAR_LAYER));
    }
  }

  private setFacing(dir: Dir, reduced: boolean): void {
    this.lastDir = dir;
    if (reduced) {
      if (this.char.anims.isPlaying) this.char.anims.stop();
      const key = `char-idle-${dir}`;
      if (this.char.texture.key !== key) this.char.setTexture(key);
      return;
    }
    const animKey = `walk-${dir}`;
    if (this.char.anims.currentAnim?.key !== animKey || !this.char.anims.isPlaying) {
      this.char.play(animKey, true);
    }
  }

  /**
   * Pannable world bounds: the iso extent of the scenery field, i.e. the grid
   * plus SURROUND_DEPTH cells of decor on every side. The camera never shows past
   * the outermost trees, and the fitView zoom floor keeps the view inside this box.
   */
  private worldBounds(): { minX: number; minY: number; maxX: number; maxY: number } {
    const lo = -SURROUND_DEPTH;
    const hiX = GRID_W - 1 + SURROUND_DEPTH;
    const hiY = GRID_H - 1 + SURROUND_DEPTH;
    // Cell corners span the projected extent. Diamonds add half a tile on each
    // side (left/right) and the bottom diamond adds a full tile height.
    const corners = [
      gridToScreen(lo, lo),
      gridToScreen(hiX, lo),
      gridToScreen(lo, hiY),
      gridToScreen(hiX, hiY),
    ];
    const xs = corners.map((c) => c.x + this.offsetX);
    const ys = corners.map((c) => c.y);
    return {
      minX: Math.min(...xs) - TILE_W / 2,
      maxX: Math.max(...xs) + TILE_W / 2,
      minY: Math.min(...ys),
      maxY: Math.max(...ys) + TILE_H,
    };
  }

  private setupCamera(): void {
    const { minX, minY, maxX, maxY } = this.worldBounds();
    this.camController = new CameraController(this, {
      world: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      // Zoom floor = the viewport fit for the world, so zooming out can never
      // reveal the edge of the scenery (re-applied on canvas resize).
      fitView: true,
    });

    // Open on the whole club before the player pans or zooms in.
    const cam = this.cameras.main;
    cam.setBackgroundColor(ROUGH.mid);
    const left = this.cellToWorld(0, GRID_H), right = this.cellToWorld(GRID_W, -3);
    const top = this.cellToWorld(0, -3), bottom = this.cellToWorld(GRID_W, GRID_H);
    const floor = fitZoom(cam, { width: maxX - minX, height: maxY - minY });
    const zoom = Math.max(floor, Math.min(cam.width * 0.95 / (right.x - left.x), cam.height * 0.79 / (bottom.y - top.y)));
    cam.setZoom(zoom);
    cam.centerOn((left.x + right.x) / 2, (top.y + bottom.y) / 2 + cam.height * 0.035 / zoom);
  }

  /** Permanent paths around the plots, from the gate to the near touchline. */
  private buildTileArray(links: ReadonlySet<string> = new Set()): Tile[][] {
    const tiles: Tile[][] = [];
    for (let gy = 0; gy < GRID_H; gy++) {
      const row: Tile[] = [];
      for (let gx = 0; gx < GRID_W; gx++) {
        const path = onGroundsWalkway(gx, gy) || links.has(`${gx},${gy}`);
        row.push(path ? Tile.Path : Tile.Grass);
      }
      tiles.push(row);
    }
    return tiles;
  }

  /** Material at any cell: grid tiles inside, paved walkway/road around, rough beyond. */
  private materialAt(gx: number, gy: number): Material {
    if (inBounds(gx, gy)) return this.tiles[gy]![gx]!;
    return this.pavedSurround.has(`${gx},${gy}`) ? Tile.Path : 'rough';
  }

  /**
   * Draw the ground: rough grass under everything, the grid's tiles (lawn
   * variant per cell), the paved surround, curb/fringe overlays where materials
   * meet, then the scenery outside the grid. Nothing outside the grid touches
   * placement or the walk grid — it is purely visual.
   */
  private renderGround(): void {
    const surround = surroundPaths(GRID_W, GRID_H, true);
    this.pavedSurround = new Set(surround.map((c) => `${c.gx},${c.gy}`));
    this.renderSurroundFill();

    // The grid and the walkway ring are drawn by renderFloor (their curbs follow
    // the footpaths); the entrance road beyond the ring never changes.
    for (const c of surround) {
      if (!onWalkway(c.gx, c.gy)) this.placeTile(c.gx, c.gy, KEY[Tile.Path]);
    }

    for (const d of decorLayout(GRID_W, GRID_H, true)) {
      const w = this.cellToWorld(d.gx, d.gy);
      const img = this.add.image(w.x, w.y, d.key);
      // Decor textures' bottom TILE_H rows are the cell diamond (decor.ts convention).
      img.setOrigin(0.5, (img.height - TILE_H) / img.height);
      img.setDepth(depth(d.gx, d.gy, 1));
      if (d.key === 'decor-gate') this.entrance = img;
    }
    this.refreshPennant();
    // Paint once with the actual starting footpaths, including an empty layout.
    this.syncFootpaths(getState().facilities);
    if (!this.textures.exists(PLOT_MARKER)) toTexture(this, PLOT_MARKER, plotMarkerArt());
    for (const plot of FACILITY_PLOTS) {
      const border = this.add.graphics().lineStyle(2, 0xbac999, 0.75).setDepth(-0.5);
      border.strokePoints([
        this.cellToWorld(plot.x, plot.y),
        this.cellToWorld(plot.x + PLOT_SIZE, plot.y),
        this.cellToWorld(plot.x + PLOT_SIZE, plot.y + PLOT_SIZE),
        this.cellToWorld(plot.x, plot.y + PLOT_SIZE),
      ], true);
      const center = this.cellToWorld(plot.x + PLOT_SIZE / 2, plot.y + PLOT_SIZE / 2);
      const icon = this.add.image(center.x, center.y - 4, PLOT_MARKER).setDepth(MARKER_DEPTH);
      this.plotMarkers.push({ plot, icon });
    }
  }

  private refreshPennant(): void {
    const { pennantSeason } = leagueTitleRewards(getState());
    if (!this.entrance) return;
    const key = pennantSeason === undefined ? 'decor-gate' : `decor-gate-pennant-s${pennantSeason}`;
    if (this.entrance.texture.key === key) return;
    if (!this.textures.exists(key)) toTexture(this, key, gateArch(pennantSeason));
    this.entrance.setTexture(key);
  }

  /** The tiles and curbs never move relative to one another. Keep one
   * world-resolution canvas for this scene, redrawn only on path changes.
   * Outer tiles run from (-1,-1) to (GRID_W,GRID_H), including the walkway.
   */
  private renderFloor(): void {
    const left = this.cellToWorld(-1, GRID_H).x - TILE_W / 2;
    const top = this.cellToWorld(-1, -1).y;
    const span = GRID_W + GRID_H + 4;
    const width = span * TILE_W / 2, height = span * TILE_H / 2;
    if (!this.floor && this.textures.createCanvas && width <= 2048 && height <= 2048) {
      this.floor = this.textures.createCanvas(FLOOR_KEY, width, height) ?? undefined;
      if (this.floor) this.add.image(left, top, FLOOR_KEY).setOrigin(0).setDepth(-2);
    }
    for (const image of this.floorImages) image.destroy();
    this.floorImages = [];
    const ctx = this.floor?.getContext();
    ctx?.clearRect(0, 0, width, height);
    const edges: { key: string; x: number; y: number }[] = [];
    const stamp: FloorStamp = (key, x, y, edge) => {
      if (!ctx) {
        this.floorImages.push(this.add.image(x, y, key).setOrigin(.5, 0).setDepth(edge ? -1.5 : -2));
      } else if (edge) {
        edges.push({ key, x, y });
      } else {
        ctx.drawImage(this.textures.get(key).getSourceImage() as HTMLCanvasElement, x - left - TILE_W / 2, y - top);
      }
    };
    for (let gy = -1; gy <= GRID_H; gy++) {
      for (let gx = -1; gx <= GRID_W; gx++) {
        if (!inBounds(gx, gy)) {
          if (onWalkway(gx, gy)) this.placeTile(gx, gy, KEY[Tile.Path], stamp);
          continue;
        }
        if (!onClubPitch(gx, gy)) {
          const t = this.tiles[gy]![gx]!;
          this.placeTile(gx, gy, t === Tile.Grass ? grassVariantKey(gx, gy) : KEY[t], stamp);
        }
      }
    }
    // All curbs sit above every base diamond, independent of tile order.
    for (const e of edges) stamp(e.key, e.x, e.y, false);
    this.floor?.refresh();
  }

  /** One floor tile (top vertex at the projected point) plus any edge overlays. */
  private placeTile(gx: number, gy: number, key: string, into?: FloorStamp): void {
    const w = this.cellToWorld(gx, gy);
    if (into) into(key, w.x, w.y, false);
    else this.add.image(w.x, w.y, key).setOrigin(.5, 0).setDepth(-2);

    const m = this.materialAt(gx, gy);
    for (const side of SIDES) {
      const [dx, dy] = SIDE_STEP[side];
      const n = this.materialAt(gx + dx, gy + dy);
      let edge: string | null = null;
      if (m === Tile.Path && n !== Tile.Path) edge = pathEdgeKey(side);
      else if (m === Tile.Dirt && n === Tile.Grass) edge = dirtEdgeKey(side);
      if (!edge) continue;
      if (into) into(edge, w.x, w.y, true);
      else this.add.image(w.x, w.y, edge).setOrigin(.5, 0).setDepth(-1.5);
    }
  }

  /**
   * Cover the pannable world with the seamless rough-grass texture, plus one
   * tile of margin. The camera's fit-zoom floor keeps every view inside this box,
   * so the fill never depends on the canvas size.
   */
  private renderSurroundFill(): void {
    const b = this.worldBounds();
    const size = SURROUND_SIZE;
    for (let y = b.minY - size; y < b.maxY + size; y += size) {
      for (let x = b.minX - size; x < b.maxX + size; x += size) {
        this.add.image(x, y, SURROUND_KEY).setOrigin(0, 0).setDepth(-1e6);
      }
    }
  }
}
