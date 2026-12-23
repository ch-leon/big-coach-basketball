// src/scenes/fineBlitter.ts — a Blitter whose art is finer than a world pixel (#1617).
//
// A Blitter ignores its own scale, so its bobs and frames always count in world pixels.
// Its renderers do take a parent's matrix, which is all a Container would give it: hand
// them one that shrinks by `px`, and bobs are placed (and frames cut) at `px` texels to a
// world pixel, still one batch of quads.
import Phaser from 'phaser';

type Draw = (renderer: unknown, src: unknown, camera: unknown, parent?: Phaser.GameObjects.Components.TransformMatrix) => void;
type Drawn = { renderWebGL: Draw; renderCanvas: Draw };

export function fineBlitter(scene: Phaser.Scene, texture: string, px: number): Phaser.GameObjects.Blitter {
  const blitter = scene.add.blitter(0, 0, texture);
  const shrink = new Phaser.GameObjects.Components.TransformMatrix(1 / px, 0, 0, 1 / px, 0, 0);
  const drawn = blitter as unknown as Drawn;
  const { renderWebGL, renderCanvas } = drawn;
  drawn.renderWebGL = (renderer, src, camera) => renderWebGL.call(blitter, renderer, src, camera, shrink);
  drawn.renderCanvas = (renderer, src, camera) => renderCanvas.call(blitter, renderer, src, camera, shrink);
  // The canvas renderer scrolls after the matrix, in the finer pixels; WebGL before it.
  if (scene.game.renderer.type === Phaser.CANVAS) blitter.setScrollFactor(px);
  return blitter;
}
