import type { KitPreviewArt } from '../../../art/kitPreview';
import { encodeCanvas, type PortraitEncoder } from '../../../art/portrait';
import { drawFrame, uniform, type Size } from './frame';

/** A still from the fixture renderer, with the unsaved strip supplied by the screen. */
export function kitPreviewRenderer(size: Size, encode: PortraitEncoder = encodeCanvas): KitPreviewArt {
  return (look, kit, number, facing) => {
    const who = 'preview';
    const player = uniform('home', who, kit, { ...look, number });
    return encode(drawFrame(player, {
      who, action: 'idle', frame: 0, strideFrame: -1, facing, left: false, possession: false,
    }, 0, size));
  };
}
