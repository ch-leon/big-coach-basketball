import type Phaser from 'phaser';
import type { PixelBuffer } from '../pixel';

/** Upload once, after painting. A plain Texture avoids CanvasTexture's pixel readback. */
export function registerGroundsCanvas(
  textures: Phaser.Textures.TextureManager,
  key: string,
  canvas: HTMLCanvasElement,
): Phaser.Textures.Texture {
  const texture = textures.create(key, canvas)!;
  texture.add('__BASE', 0, 0, 0, canvas.width, canvas.height);
  return texture;
}

export function paintGroundsTexture(
  { textures }: Phaser.Scene,
  key: string,
  buf: PixelBuffer,
): Phaser.Textures.Texture {
  return uploadGroundsCanvas(textures, key, paintGroundsCanvas(buf));
}

/** Paint without a Phaser game so static art can be prepared on the title. */
export function paintGroundsCanvas(buf: PixelBuffer): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = buf.w;
  canvas.height = buf.h;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(buf.w, buf.h);
  image.data.set(buf.data);
  context.putImageData(image, 0, 0);
  return canvas;
}

export function uploadGroundsCanvas(textures: Phaser.Textures.TextureManager, key: string, canvas: HTMLCanvasElement): Phaser.Textures.Texture {
  if (textures.exists(key)) textures.remove(key);
  return registerGroundsCanvas(textures, key, canvas);
}
