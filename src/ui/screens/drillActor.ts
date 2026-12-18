import { drawDrillPlayer, type DrillPlayerPose } from '../../art/drillPlayer';
import type { Kit } from '../../art/match/kit';
import { CENTRE, FOOT, HEIGHT, WIDTH, type Appearance } from '../../art/prototype/player';
import { shadow } from './drillSet';

const SCALE = 1.5;

/** The match renderer changes raster detail only. Scene coordinates and timers stay fixed. */
let render = drawDrillPlayer;
export let drillPixelRatio = 1;

export function setDrillRenderer(draw = drawDrillPlayer, ratio: 1 | 2 = 1): void {
  render = draw;
  drillPixelRatio = ratio;
}
export interface Mark { x: number; y: number }
export type Facing = 1 | -1;
export type SceneActor = (mark: Mark, facing: Facing, pose: DrillPlayerPose, frame: number, offsetY?: number, groundShadow?: boolean) => Mark | undefined;

/** The same raster and origin drive the picture and the point a prop touches. */
export function createDrillSceneActor(ctx: CanvasRenderingContext2D, look: Appearance, kit: Kit, onPosition?: (x: number) => void): SceneActor {
  const frames = new Map<string, { canvas: HTMLCanvasElement; anchor: Mark | undefined }>();
  return ({ x, y }, facing, pose, frame, offsetY = 0, groundShadow = true) => {
    x = Math.round(x);
    y = Math.round(y);
    offsetY = Math.round(offsetY);
    onPosition?.(x);
    if (groundShadow) shadow(ctx, x, y, offsetY < -3 ? 11 : 15);
    const key = `${pose}/${frame}`;
    let art = frames.get(key);
    if (!art) {
      const { pixels, anchor } = render(look, kit, pose, frame);
      const canvas = ctx.canvas.ownerDocument.createElement('canvas');
      canvas.width = pixels.w;
      canvas.height = pixels.h;
      const painter = canvas.getContext('2d')!;
      const image = painter.createImageData(pixels.w, pixels.h);
      image.data.set(pixels.data);
      painter.putImageData(image, 0, 0);
      art = { canvas, anchor: anchor ? { x: anchor[0] * SCALE, y: anchor[1] * SCALE } : undefined };
      frames.set(key, art);
    }
    ctx.save();
    ctx.translate(x, y + offsetY);
    ctx.scale(facing, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(art.canvas, -CENTRE * SCALE, -FOOT * SCALE, WIDTH * SCALE, HEIGHT * SCALE);
    ctx.restore();
    return art.anchor ? { x: x + facing * art.anchor.x, y: y + offsetY + art.anchor.y } : undefined;
  };
}
