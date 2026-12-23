// Finished art on a card. Each picture is painted once, after its screen has opened, then
// copied to every later card. Painting while the screen opens would hold up the first frame.
import type { PixelBuffer } from '../../art/pixel';
import { el } from '../dom';

export interface CardPicture {
  /** One cached painting per slot, such as `drill:iceBaths`. */
  slot: string;
  /** Anything that changes the painting: a level, a kit, the cast. A new version replaces the old. */
  version: string;
  paint: () => HTMLCanvasElement | null;
  /** A scene fills the frame, losing its edges around this height (0 top, 1 bottom). A building on its lot is shown whole. */
  focus?: number;
}

/** Enlarge pixel art before the browser fits it to the frame, so its edges stay sharp. */
const ART_SCALE = 2;
/** Start no new picture after this long, so the screen can draw and take taps between them. */
const SLICE_MS = 6;

const painted = new Map<string, { version: string; art: HTMLCanvasElement }>();
let waiting: { canvas: HTMLCanvasElement; picture: CardPicture }[] = [];
let scheduled = false;

/** Pixel art as a canvas the card can use. */
export function pixelCanvas(buf: PixelBuffer): HTMLCanvasElement | null {
  const native = document.createElement('canvas');
  native.width = buf.w;
  native.height = buf.h;
  const pixels = native.getContext('2d');
  const canvas = document.createElement('canvas');
  canvas.width = buf.w * ART_SCALE;
  canvas.height = buf.h * ART_SCALE;
  const ctx = canvas.getContext('2d');
  if (!pixels || !ctx) return null;
  const image = pixels.createImageData(buf.w, buf.h);
  image.data.set(buf.data);
  pixels.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(native, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function show(canvas: HTMLCanvasElement, art: HTMLCanvasElement): void {
  canvas.width = art.width;
  canvas.height = art.height;
  canvas.getContext('2d')?.drawImage(art, 0, 0);
  canvas.setAttribute('data-painted', '');
}

function ready({ slot, version }: CardPicture): HTMLCanvasElement | undefined {
  const known = painted.get(slot);
  return known?.version === version ? known.art : undefined;
}

function schedule(): void {
  if (scheduled || typeof requestAnimationFrame !== 'function') return;
  scheduled = true;
  // The timer runs after this frame has been drawn.
  requestAnimationFrame(() => setTimeout(paintWaiting));
}

function paintWaiting(): void {
  scheduled = false;
  const started = performance.now();
  try {
    while (waiting.length && performance.now() - started < SLICE_MS) {
      const { canvas, picture } = waiting.shift()!;
      // The screen closed or redrew its cards. A redrawn card has its own place in the queue.
      if (!canvas.isConnected) continue;
      let art = ready(picture) ?? null;
      if (!art) {
        art = picture.paint();
        if (art) painted.set(picture.slot, { version: picture.version, art });
      }
      if (art) show(canvas, art);
    }
  } finally {
    // One picture that fails must not leave the rest of the screen blank.
    if (waiting.length) schedule();
  }
}

export function pictureCanvas(picture: CardPicture): HTMLCanvasElement {
  const canvas = el('canvas', {
    class: 'nrl-cardpart-picture',
    attrs: { 'aria-hidden': 'true', 'data-picture': picture.slot, ...(picture.focus === undefined ? {} : { 'data-fill': '' }) },
  });
  if (picture.focus !== undefined) canvas.style.objectPosition = `50% ${picture.focus * 100}%`;
  const art = ready(picture);
  if (art) show(canvas, art);
  else {
    waiting = waiting.filter(entry => entry.canvas.isConnected || entry.picture.slot !== picture.slot);
    waiting.push({ canvas, picture });
    schedule();
  }
  return canvas;
}
