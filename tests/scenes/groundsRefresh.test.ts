import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAR_DIRS } from '../../src/art/grounds/figure';
import { CHAR_H, CHAR_W, personFrameName, personFrameX, personKey, personLook, PERSON_FRAMES } from '../../src/art/grounds/people';
import { lifePlayerLookKey } from '../../src/world/groundsLife';
import { kitFromDesign, setKitDesign } from '../../src/art/match/kit';
import { DEFAULT_PLAYER_COLORS, GRID_H, GRID_W } from '../../src/config';
import { bus } from '../../src/core/events';
import * as advance from '../../src/core/advance';
import { createNewGame, getState, setState, type PlacedFacility } from '../../src/core/state';
import { FACILITY_PLOTS, STADIUM_SITE } from '../../src/data/grounds';
import { GroundsScene } from '../../src/scenes/GroundsScene';
import { registerFinanceSystem } from '../../src/systems/economy';
import { commitUndo, demolishWithUndo, undoNow } from '../../src/systems/undo';
import { syncKitDesign } from '../../src/ui/screens/kit';
import { findPath, type PathNode } from '../../src/world/path';
import { moveFacility, onPlacementAim, upgradeFacility } from '../../src/world/placement';
import { competitions, progress } from '../data/leagueCareerFixtures';

const fx = vi.hoisted(() => ({ construct: vi.fn(), demolish: vi.fn(), upgrade: vi.fn() }));
vi.mock('../../src/world/buildFx', () => ({ BuildFx: class { constructor() { Object.assign(this, fx); } } }));
vi.mock('../../src/fx/particles', () => ({ attachGroundsFx: vi.fn() }));
vi.mock('../../src/world/camera', () => ({
  CameraController: class { destroy() {} },
  fitZoom: () => 0.5,
}));
vi.mock('../../src/scenes/groundsOccasion', () => ({ GroundsOccasion: class { show() {} update() {} destroy() {} } }));

// Run the real scene lifecycle and refresh subscribers with headless display objects.
vi.mock('phaser', () => ({
  default: {
    Scenes: { Events: { SHUTDOWN: 'shutdown' } },
    Scene: class {
      events = new EventEmitter();
      input = new EventEmitter();
      textures = { exists: () => true };
      cameras = { main: {
        width: 390, height: 844,
        worldView: { x: 0, y: 0, width: 10000, height: 10000, right: 10000, bottom: 10000 },
        setBackgroundColor() {}, setZoom() {}, centerOn() {}, pan() {},
      } };
      add = {
        image: (x: number, y: number, key: string) => display(x, y, key),
        sprite: (x: number, y: number, key: string) => display(x, y, key),
        graphics: () => display(0, 0, ''),
        text: (x: number, y: number, key: string) => display(x, y, key),
      };
    },
  },
}));

function display(x: number, y: number, key: string) {
  return {
    x, y, texture: { key }, height: 40, originX: 0, originY: 0, depth: 0, visible: true,
    setTexture(key: string) { this.texture.key = key; return this; },
    setVisible(visible: boolean) { this.visible = visible; return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setOrigin(x: number, y = x) { this.originX = x; this.originY = y; return this; },
    setDepth(depth: number) { this.depth = depth; return this; },
    setAlpha() { return this; }, setTint() { return this; }, setScale() { return this; },
    setAngle() { return this; }, setFrame() { return this; }, setCrop() { return this; },
    destroy() {}, clear() { return this; }, lineStyle() { return this; },
    lineBetween() { return this; }, strokePoints() { return this; },
  };
}

const CELLS = GRID_W * GRID_H;
const first = FACILITY_PLOTS[0]!;
const second = FACILITY_PLOTS[1]!;
const canteen = (): PlacedFacility => ({ id: 'a', defId: 'canteen', level: 1, ...first });
const stand = (): PlacedFacility => ({ id: 'stand', defId: 'grandstand', level: 1, ...STADIUM_SITE });

let scene: GroundsScene;
let view: {
  life: { update(delta: number, time: number): void };
  charCell: { gx: number; gy: number };
  path: PathNode[];
  char: ReturnType<typeof display>;
  stand: ReturnType<typeof display>;
  entrance: ReturnType<typeof display>;
  facilitySprites: Map<string, ReturnType<typeof display>>;
  plotMarkers: { icon: ReturnType<typeof display> }[];
};

beforeEach(() => {
  createNewGame('Refresh FC', 1405, { openAll: true });
  setState({ money: 500_000 });
  scene = new GroundsScene();
  view = scene as unknown as typeof view;
});

afterEach(() => {
  scene.events.emit('shutdown');
  commitUndo();
  setKitDesign('player', null);
  bus.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Grounds walk grid refresh', () => {
  it('uploads complete player atlases before the first sprite and reuses them during motion', () => {
    const frames = new Map<string, Map<string, number[]>>();
    const uploads = new Map<object, Uint8ClampedArray>();
    const create = vi.fn((key: string, canvas: HTMLCanvasElement) => {
      expect(uploads.get(canvas)?.some((channel, i) => i % 4 === 3 && channel === 255)).toBe(true);
      const registered = new Map<string, number[]>();
      frames.set(key, registered);
      return { add: (name: string, ...geometry: number[]) => registered.set(name, geometry) };
    });
    const remove = vi.fn((key: string) => frames.delete(key));
    Object.assign(scene.textures, { create, remove, exists: (key: string) => !key.startsWith('life-player-') || frames.has(key) });
    vi.stubGlobal('document', { createElement: () => {
      const canvas = { getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (image: ImageData) => uploads.set(canvas, image.data),
      }) };
      return canvas;
    } });
    const addSprite = scene.add.sprite.bind(scene.add);
    vi.spyOn(scene.add, 'sprite').mockImplementation((x, y, key, frame) => {
      if (typeof key === 'string' && key.startsWith('life-player-')) {
        const registered = frames.get(key);
        expect(registered?.has(String(frame))).toBe(true);
        for (const dir of CHAR_DIRS) {
          for (const pose of PERSON_FRAMES) {
            expect(registered?.get(personFrameName(dir, pose))).toEqual([0, personFrameX(dir, pose), 0, CHAR_W, CHAR_H]);
          }
        }
      }
      return addSprite(x, y, key, frame);
    });

    scene.create();
    const keys = [...frames.keys()];
    expect(keys.length).toBeGreaterThan(0);
    expect(uploads.size).toBe(keys.length);
    for (let time = 125; time <= 10_000; time += 125) view.life.update(125, time);
    expect(create).toHaveBeenCalledTimes(keys.length);
    scene.events.emit('shutdown');
    for (const key of keys) expect(remove).toHaveBeenCalledWith(key);
    expect(frames.size).toBe(0);
  });

  it('keeps the cast through intermediate weeks and redraws the settled roster once', () => {
    const advancing = vi.spyOn(advance, 'advanceInProgress').mockReturnValue(false);
    scene.create();
    const sprites = vi.spyOn(scene.add, 'sprite');
    advancing.mockReturnValue(true);
    setState({ week: 2 });
    view.life.update(16, 16);
    setState({ week: 3 });
    advancing.mockReturnValue(false);
    bus.emit('state:changed', getState());
    expect(sprites).not.toHaveBeenCalled();
    view.life.update(16, 32);
    expect(sprites).toHaveBeenCalled();
    sprites.mockClear();
    view.life.update(16, 48);
    setState({ money: 1234 });
    expect(sprites).not.toHaveBeenCalled();
    setState({ week: 4 });
    expect(sprites).toHaveBeenCalled();
  });

  it('reuses the floor until paths change and releases it at shutdown', () => {
    const drawImage = vi.fn(), clearRect = vi.fn(), update = vi.fn(), remove = vi.fn();
    const canvas = { width: 0, height: 0, getContext: () => ({ canvas, drawImage, clearRect }) };
    vi.stubGlobal('document', { createElement: () => canvas });
    const create = vi.fn(() => {
      expect(drawImage.mock.calls.length).toBeGreaterThan(500);
      return { source: [{ update }], add: vi.fn() };
    });
    Object.assign(scene.textures, { create, remove, get: (key: string) => ({ getSourceImage: () => key }) });
    setState({ facilities: [] });
    scene.create();
    expect(create).toHaveBeenCalledWith('club-ground-floor', canvas);
    expect([canvas.width, canvas.height]).toEqual([1952, 976]);
    expect(update).not.toHaveBeenCalled();
    setState({ money: 2345 });
    expect(update).not.toHaveBeenCalled();
    setState({ facilities: [canteen()] });
    expect(create).toHaveBeenCalledTimes(1);
    expect(clearRect).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    scene.events.emit('shutdown');
    expect(remove).toHaveBeenCalledWith('club-ground-floor');
  });

  it('skips event duplicates and irrelevant changes with equal footprints', () => {
    setState({ facilities: [canteen(), stand()] });
    scene.create();
    const grid = scene.getWalkGrid();
    const writes = vi.spyOn(grid, 'setBlocked');
    const costs: number[] = [];

    setState({ money: getState().money - 1 });
    costs.push(writes.mock.calls.length);
    writes.mockClear();
    bus.emit('facility:placed', getState().facilities[0]!);
    costs.push(writes.mock.calls.length);
    writes.mockClear();
    setState({ facilities: structuredClone(getState().facilities).reverse() });
    costs.push(writes.mock.calls.length);
    writes.mockClear();
    expect(upgradeFacility('a')).toBe(true);
    expect(upgradeFacility('stand')).toBe(true);
    costs.push(writes.mock.calls.length);

    expect(view.facilitySprites.get('a')?.texture.key).toBe('facility-canteen-2');
    expect(view.stand.texture.key).toBe('club-stand-2');
    expect(fx.upgrade).toHaveBeenCalledTimes(1);
    expect(grid.isWalkable(first.x, first.y)).toBe(false);
    expect(grid.isWalkable(STADIUM_SITE.x, STADIUM_SITE.y)).toBe(false);
    expect(costs).toEqual([0, 0, 0, 0]);
  });

  it('refreshes the kit and gate pennant while retaining the grid', () => {
    const career = competitions(2, false);
    career.leagueCareer = progress();
    setState({ competitions: career });
    bus.on('state:changed', syncKitDesign);
    const sprites = vi.spyOn(scene.add, 'sprite');
    scene.create();
    const writes = vi.spyOn(scene.getWalkGrid(), 'setBlocked');

    const { clubId, league, squad } = getState();
    const colors = league.clubs.find(c => c.id === clubId)?.colors ?? DEFAULT_PLAYER_COLORS;
    const kit = { pattern: 'hoops', trim: '#abcdef', alt: { pattern: 'plain', jersey: '#ffffff', trim: '#222222' } } as const;
    const strip = kitFromDesign(colors[0], kit);
    const dressed = new Set(squad.map(player => personKey(personLook('player', lifePlayerLookKey(player), strip))));
    const hasNewStrip = () => sprites.mock.calls.some(([, , key]) => typeof key === 'string' && dressed.has(key));
    expect(hasNewStrip()).toBe(false);
    sprites.mockClear();
    setState({ kit });
    expect(hasNewStrip()).toBe(true);

    const leagueId = career.world!.divisions.find(division => division.rank === 1)!.id;
    expect(view.entrance.texture.key).toBe('decor-gate');
    setState({ history: [{ season: 1, ladderPosition: 1, premiership: true, league: {
      leagueId, closeId: 'previous-close', instanceId: 'previous-fixtures', startInterval: 0,
      endingInterval: 25, slotCount: 25, fieldSize: 8, regularRounds: 14, finalsSize: 4, championId: getState().clubId,
    } }] });
    expect(view.entrance.texture.key).toBe('decor-gate-pennant-s1');
    expect(writes).not.toHaveBeenCalled();
  });

  it('renders build, move, demolish and Undo through the regular notifications', () => {
    registerFinanceSystem();
    scene.create();
    scene.enterPlacementMode('canteen', first);
    const grid = scene.getWalkGrid();
    const writes = vi.spyOn(grid, 'setBlocked');
    scene.confirmPlacement();
    const buildWrites = writes.mock.calls.length;
    const [built] = getState().facilities;
    expect(built).toMatchObject(first);
    expect(fx.construct).toHaveBeenCalledTimes(1);
    expect(grid.isWalkable(first.x, first.y)).toBe(false);
    expect(view.plotMarkers[0]?.icon.visible).toBe(false);

    expect(moveFacility(built!.id, second.x, second.y).ok).toBe(true);
    expect(grid.isWalkable(first.x, first.y)).toBe(true);
    expect(grid.isWalkable(second.x, second.y)).toBe(false);
    expect(view.plotMarkers[0]?.icon.visible).toBe(true);
    expect(view.plotMarkers[1]?.icon.visible).toBe(false);
    expect(fx.construct).toHaveBeenCalledTimes(2);
    expect(fx.demolish).toHaveBeenCalledTimes(1);

    const aim = vi.fn();
    const off = onPlacementAim(aim);
    scene.enterPlacementMode('weightsRoom', second);
    expect(aim.mock.lastCall?.[0]?.v).toEqual({ ok: false, reason: 'overlap' });
    expect(demolishWithUndo(built!.id)).not.toBeNull();
    expect(grid.isWalkable(second.x, second.y)).toBe(true);
    expect(aim.mock.lastCall?.[0]?.v).toEqual({ ok: true });
    expect(undoNow()).toBe(true);
    expect(grid.isWalkable(second.x, second.y)).toBe(false);
    expect(aim.mock.lastCall?.[0]?.v).toEqual({ ok: false, reason: 'overlap' });
    expect(fx.construct).toHaveBeenCalledTimes(3);
    expect(fx.demolish).toHaveBeenCalledTimes(2);
    off();

    // One sync of the changed layout plus the PlacementController's footprint write.
    expect(buildWrites).toBe(CELLS + 4);
  });

  it('detects in-place changes and refreshes the new grid after a scene restart', () => {
    const building = canteen();
    const facilities = [building, stand()];
    setState({ facilities });
    scene.create();
    const grid = scene.getWalkGrid();
    const writes = vi.spyOn(grid, 'setBlocked');

    building.defId = 'sponsorBoard';
    setState({ facilities });
    expect(grid.isWalkable(building.x, building.y + 1)).toBe(true);
    building.x = second.x;
    building.y = second.y + 1;
    setState({ facilities });
    expect(grid.isWalkable(first.x, first.y)).toBe(true);
    expect(grid.isWalkable(building.x, building.y)).toBe(false);
    building.id = 'replacement';
    setState({ facilities });
    facilities[1]!.x--;
    setState({ facilities });
    expect(grid.isWalkable(STADIUM_SITE.x - 1, STADIUM_SITE.y)).toBe(false);
    expect(writes).toHaveBeenCalledTimes(4 * CELLS);

    scene.events.emit('shutdown');
    scene.create();
    expect(scene.getWalkGrid()).not.toBe(grid);
    expect(scene.getWalkGrid().isWalkable(building.x, building.y)).toBe(false);
    expect(scene.getWalkGrid().isWalkable(STADIUM_SITE.x - 1, STADIUM_SITE.y)).toBe(false);
  });

  it('rebuilds even when a failed sync partially overwrote the previous layout', () => {
    const building = canteen();
    setState({ facilities: [building] });
    scene.create();
    const grid = scene.getWalkGrid();
    const setBlocked = grid.setBlocked.bind(grid);
    const writes = vi.spyOn(grid, 'setBlocked').mockImplementation((x, y, blocked) => {
      if (x === building.x + 1 && y === building.y) throw Error('grid write interrupted');
      setBlocked(x, y, blocked);
    });
    expect(() => setState({ facilities: [] })).toThrow('grid write interrupted');
    expect(grid.isWalkable(building.x, building.y)).toBe(true);
    writes.mockRestore();

    setState({ facilities: [building] });
    expect(grid.isWalkable(building.x, building.y)).toBe(false);
  });

  it('reroutes a path and moves the manager out of a new footprint', () => {
    scene.create();
    const grid = scene.getWalkGrid();
    const start = { x: first.x, y: first.y - 1 };
    const goal = { x: first.x, y: first.y + 2 };
    view.charCell = { gx: start.x, gy: start.y };
    view.path = findPath(grid, start, goal);
    expect(view.path).toContainEqual(first);
    const building = canteen();
    setState({ facilities: [building] });
    expect(view.path[view.path.length - 1]).toEqual(goal);
    expect(view.path.every(p => grid.isWalkable(p.x, p.y))).toBe(true);

    building.x = start.x;
    building.y = start.y;
    const { x, y } = view.char;
    setState({ facilities: [building] });
    expect(view.charCell).not.toEqual({ gx: start.x, gy: start.y });
    expect(grid.isWalkable(view.charCell.gx, view.charCell.gy)).toBe(true);
    expect(view.path).toEqual([]);
    expect({ x: view.char.x, y: view.char.y }).not.toEqual({ x, y });
  });
});
