import { GRID_H, GRID_W, TILE_H, TILE_W } from '../../config';
import { onClubPitch, onGroundsWalkway } from '../../data/grounds';
import { gridToScreen, inBounds } from '../../world/iso';
import { onWalkway } from '../../world/path';
import { surroundPaths } from './decor';
import { grassVariantKey, pathEdgeKey, SIDES, type Side } from './tiles';

const SIDE_STEP: Record<Side, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const FLOOR_OFFSET_X = GRID_H * (TILE_W / 2);
const corner = gridToScreen(-1, GRID_H);
export const FLOOR_LEFT = corner.x + FLOOR_OFFSET_X - TILE_W / 2;
export const FLOOR_TOP = gridToScreen(-1, -1).y;
export const FLOOR_WIDTH = (GRID_W + GRID_H + 4) * TILE_W / 2;
export const FLOOR_HEIGHT = (GRID_W + GRID_H + 4) * TILE_H / 2;

const surround = surroundPaths(GRID_W, GRID_H, true);
const paving = new Set(surround.map(({ gx, gy }) => `${gx},${gy}`));
const entranceRoad = surround.filter(({ gx, gy }) => !onWalkway(gx, gy));

function paved(gx: number, gy: number, links: ReadonlySet<string>): boolean {
  return inBounds(gx, gy) ? onGroundsWalkway(gx, gy) || links.has(`${gx},${gy}`) : paving.has(`${gx},${gy}`);
}

interface Stamp { key: string; x: number; y: number; edge: boolean }

function* tileStamps(gx: number, gy: number, links: ReadonlySet<string>): Generator<Stamp> {
  const point = gridToScreen(gx, gy);
  const x = point.x + FLOOR_OFFSET_X;
  const y = point.y;
  const path = paved(gx, gy, links);
  yield { key: path ? 'tile-path' : grassVariantKey(gx, gy), x, y, edge: false };
  if (path) for (const side of SIDES) {
    const [dx, dy] = SIDE_STEP[side];
    if (!paved(gx + dx, gy + dy, links)) yield { key: pathEdgeKey(side), x, y, edge: true };
  }
}

const noLinks = new Set<string>();

export function* entranceStamps(): Generator<Stamp> {
  for (const { gx, gy } of entranceRoad) yield* tileStamps(gx, gy, noLinks);
}

/** Stamp the lawn and walkway, with all curbs over the base diamonds. */
export function* floorStamps(links: ReadonlySet<string> = noLinks): Generator<Stamp> {
  const edges: Stamp[] = [];
  for (let gy = -1; gy <= GRID_H; gy++) {
    for (let gx = -1; gx <= GRID_W; gx++) {
      if (inBounds(gx, gy) ? onClubPitch(gx, gy) : !onWalkway(gx, gy)) continue;
      for (const stamp of tileStamps(gx, gy, links)) {
        if (stamp.edge) edges.push(stamp);
        else yield stamp;
      }
    }
  }
  yield* edges;
}

export function floorContext(): CanvasRenderingContext2D | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = FLOOR_WIDTH;
  canvas.height = FLOOR_HEIGHT;
  return canvas.getContext('2d') ?? undefined;
}

export function paintFloorStamp(ctx: CanvasRenderingContext2D, stamp: Stamp, source: HTMLCanvasElement): void {
  ctx.drawImage(source, stamp.x - FLOOR_LEFT - TILE_W / 2, stamp.y - FLOOR_TOP);
}
