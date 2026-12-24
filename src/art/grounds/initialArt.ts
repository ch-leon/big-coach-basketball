import type Phaser from 'phaser';
import type { PixelBuffer } from '../pixel';
import { clubPitchArt } from './clubPitch';
import { homeCourtArt } from './homeCourt';
import { floorContext, floorStamps, paintFloorStamp } from './floor';
import { paintGroundsCanvas, uploadGroundsCanvas } from './texture';
import { tilePainters } from './tiles';

const prepared = new Map<string, HTMLCanvasElement>();
let preparedFloor: CanvasRenderingContext2D | undefined;

function* paintInitialGrounds(): Generator<void> {
  const pieces: [string, () => PixelBuffer][] = [
    ['club-pitch', clubPitchArt],
    ['home-court-0', () => homeCourtArt(0)],
  ];
  for (const [key, paint] of pieces) {
    prepared.set(key, paintGroundsCanvas(paint()));
    yield;
  }
  for (const { key, paint } of tilePainters()) {
    prepared.set(key, paintGroundsCanvas(paint()));
    yield;
  }
  const ctx = floorContext();
  if (!ctx) return;
  for (const stamp of floorStamps()) {
    paintFloorStamp(ctx, stamp, prepared.get(stamp.key)!);
    yield;
  }
  preparedFloor = ctx;
}

/** Paint the large, career-independent textures in idle slices while the title is open. */
export function warmInitialGroundsArt(): () => void {
  const work = paintInitialGrounds();
  let stopped = false;
  const schedule = (): void => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(deadline => paintNext(() => deadline.timeRemaining()));
    } else setTimeout(() => {
      const end = performance.now() + 16;
      paintNext(() => end - performance.now());
    }, 50);
  };
  const paintNext = (timeRemaining: () => number): void => {
    if (stopped) return;
    try {
      while (timeRemaining() >= 12) {
        if (work.next().done) return;
      }
      schedule();
    } catch { /* The scene can still paint it on demand. */ }
  };
  // The title still needs to inspect the save slots and mount the setup form.
  // An idle callback can run during that async gap, delaying the first input.
  const start = setTimeout(schedule, 500);
  return () => {
    clearTimeout(start);
    stopped = true;
    work.return(undefined);
  };
}

/** Upload the same completed canvas, whether it was prepared on the title or in the scene. */
export function uploadInitialGroundsTexture(scene: Phaser.Scene, key: string, paint: () => PixelBuffer): void {
  const canvas = prepared.get(key) ?? paintGroundsCanvas(paint());
  prepared.delete(key);
  uploadGroundsCanvas(scene.textures, key, canvas);
}

/** A floor is transferable only once and only after all curbs have been painted. */
export function takeInitialGroundsFloor(): CanvasRenderingContext2D | undefined {
  const floor = preparedFloor;
  preparedFloor = undefined;
  return floor;
}

/** A loaded grounds can have a different stand level. Do not retain unused art. */
export function clearInitialGroundsArt(): void {
  prepared.clear();
  preparedFloor = undefined;
}
