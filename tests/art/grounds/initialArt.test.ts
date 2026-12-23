import type Phaser from 'phaser';
import { afterEach, expect, it, vi } from 'vitest';
import { clearInitialGroundsArt, takeInitialGroundsFloor, uploadInitialGroundsTexture, warmInitialGroundsArt } from '../../../src/art/grounds/initialArt';
import { FLOOR_HEIGHT, FLOOR_WIDTH } from '../../../src/art/grounds/floor';
import { PixelBuffer } from '../../../src/art/pixel';

afterEach(() => {
  clearInitialGroundsArt();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('uploads a completed warm texture and publishes the painted floor once', () => {
  const slices: IdleRequestCallback[] = [];
  const draws = vi.fn();
  const painted: object[] = [];
  vi.useFakeTimers();
  vi.stubGlobal('document', { createElement: () => {
    const canvas = { width: 0, height: 0, getContext: () => ({
      canvas, drawImage: draws,
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => painted.push(canvas),
    }) };
    return canvas;
  } });
  vi.stubGlobal('requestIdleCallback', (fn: IdleRequestCallback) => slices.push(fn));
  const cancel = warmInitialGroundsArt();
  expect(slices).toHaveLength(0);
  vi.runOnlyPendingTimers();
  slices.shift()!({ didTimeout: false, timeRemaining: () => 0 });
  expect(painted).toEqual([]);
  expect(takeInitialGroundsFloor()).toBeUndefined();
  let remaining = 23;
  slices.shift()!({ didTimeout: false, timeRemaining: () => remaining-- > 0 ? 50 : 0 });
  expect(draws.mock.calls.length).toBeGreaterThan(0);
  expect(takeInitialGroundsFloor()).toBeUndefined();
  slices.shift()!({ didTimeout: false, timeRemaining: () => 50 });

  const create = vi.fn(() => ({ add: vi.fn() }));
  const scene = { textures: { exists: () => false, create } } as unknown as Phaser.Scene;
  const fallback = vi.fn(() => new PixelBuffer(1, 1));
  uploadInitialGroundsTexture(scene, 'club-pitch', fallback);
  expect(create).toHaveBeenCalledWith('club-pitch', painted[0]);
  expect(fallback).not.toHaveBeenCalled();
  const floor = takeInitialGroundsFloor();
  expect([floor?.canvas.width, floor?.canvas.height]).toEqual([FLOOR_WIDTH, FLOOR_HEIGHT]);
  expect(draws.mock.calls.length).toBeGreaterThan(500);
  expect(takeInitialGroundsFloor()).toBeUndefined();
  cancel();
});

it('stops incomplete work and lets the scene paint the original texture', () => {
  const slices: IdleRequestCallback[] = [];
  vi.useFakeTimers();
  vi.stubGlobal('requestIdleCallback', (fn: IdleRequestCallback) => slices.push(fn));
  const cancel = warmInitialGroundsArt();
  expect(slices).toHaveLength(0);
  vi.runOnlyPendingTimers();
  cancel();
  const timeRemaining = vi.fn(() => 50);
  slices.shift()!({ didTimeout: false, timeRemaining });
  expect(timeRemaining).not.toHaveBeenCalled();
  expect(takeInitialGroundsFloor()).toBeUndefined();

  const putImageData = vi.fn();
  const canvas = { width: 0, height: 0, getContext: () => ({
    createImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData,
  }) };
  vi.stubGlobal('document', { createElement: () => canvas });
  const create = vi.fn(() => ({ add: vi.fn() }));
  const scene = { textures: { exists: () => false, create } } as unknown as Phaser.Scene;
  const fallback = vi.fn(() => new PixelBuffer(1, 1));
  uploadInitialGroundsTexture(scene, 'club-pitch', fallback);
  expect(fallback).toHaveBeenCalledOnce();
  expect(putImageData).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith('club-pitch', canvas);
});

it('leaves a fast start alone when the title closes before preparation begins', () => {
  vi.useFakeTimers();
  const idle = vi.fn();
  vi.stubGlobal('requestIdleCallback', idle);
  const cancel = warmInitialGroundsArt();
  cancel();
  vi.runAllTimers();
  expect(idle).not.toHaveBeenCalled();
  expect(takeInitialGroundsFloor()).toBeUndefined();
});
