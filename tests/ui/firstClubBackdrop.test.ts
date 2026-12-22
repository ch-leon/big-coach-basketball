import { EventEmitter } from 'node:events';
import type Phaser from 'phaser';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { firstClubBackdrop, onFirstGroundsFrame } from '../../src/ui/firstClubBackdrop';

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
});
afterEach(() => vi.unstubAllGlobals());

function rig(pending?: () => boolean) {
  const original = vi.fn((_t: number, _d: number) => {});
  const groundsEvents = new EventEmitter();
  const g = {
    loop: { running: true, callback: original as typeof original | ((t: number, d: number) => void) },
    input: { pointers: [{ isDown: false }] },
    isPaused: false, events: new EventEmitter(), scale: new EventEmitter(), canvas: new EventTarget(),
    scene: { isActive: (name: string): boolean => name === 'Grounds', getScene: () => ({ events: groundsEvents, cameras: { main: { renderList: list } } }) },
  };
  const list: number[] = [];
  const hold = firstClubBackdrop(g as unknown as Phaser.Game, pending);
  return { g, list, groundsEvents, hold, original, paint: () => g.events.emit('postrender') };
}

it('waits for the first populated grounds frame; it does not take a paused or sleeping clock', async () => {
  const { g, list, hold, original, paint } = rig();
  const release = hold();
  paint();
  expect(g.loop.callback).toBe(original);
  list.push(1);
  g.loop.running = false; paint();
  expect(g.loop.callback).toBe(original);
  g.loop.running = true; g.isPaused = true; paint();
  expect(g.loop.callback).toBe(original);
  release(); await Promise.resolve(); g.isPaused = false; paint();
  expect(g.loop.callback).toBe(original);
});

it('samples the backdrop, services invalidations, and leaves immediately after the last owner', async () => {
  const { g, list, hold, original, paint } = rig();
  const picker = hold(); list.push(1); paint();
  const throttled = g.loop.callback;
  expect(throttled).not.toBe(original);
  const t = performance.now() + 1;
  throttled(t, 16); expect(original).not.toHaveBeenCalled();
  throttled(t + 510, 16); expect(original).toHaveBeenLastCalledWith(t + 510, 16);
  for (const [target, event] of [[window,'resize'],[window,'pageshow'],[document,'visibilitychange'],[g.canvas,'webglcontextrestored']] as const) {
    original.mockClear(); target.dispatchEvent(new Event(event)); throttled(t + 520, 16);
    expect(original).toHaveBeenCalledOnce();
  }
  original.mockClear(); g.scale.emit('resize'); throttled(t + 521, 16);
  expect(original).toHaveBeenCalledOnce();
  picker(); picker(); const welcome = hold(); await Promise.resolve();
  expect(g.loop.callback).toBe(throttled);
  // A portrait/background owner may have slept/paused in the meantime.
  g.loop.running = false; g.isPaused = true;
  welcome(); await Promise.resolve();
  expect(g.loop.callback).toBe(original);
  expect(g.loop.running).toBe(false); expect(g.isPaused).toBe(true);
});

it('does not overwrite a newer callback and cannot reacquire a destroyed game', async () => {
  const { g, list, hold, paint } = rig(); list.push(1);
  const release = hold(); paint();
  const nextOwner = vi.fn(); g.loop.callback = nextOwner;
  g.events.emit('destroy'); release(); hold()(); await Promise.resolve(); paint();
  expect(g.loop.callback).toBe(nextOwner);
  expect(g.scale.listenerCount('resize')).toBe(0);
  expect(g.events.listenerCount('postrender')).toBe(0);
});

it('never throttles the next scene if the grounds sleeps with a sheet still open', () => {
  const { g, list, groundsEvents, hold, original, paint } = rig();
  list.push(1); hold(); paint(); expect(g.loop.callback).not.toBe(original);
  groundsEvents.emit('sleep'); expect(g.loop.callback).toBe(original);
  expect(groundsEvents.listenerCount('shutdown')).toBe(0);
});

it('hands off loading only on a populated grounds render and cleans up on destruction', () => {
  const { g, list, paint } = rig();
  const ready = vi.fn();
  onFirstGroundsFrame(g as unknown as Phaser.Game, ready);
  paint();
  list.push(1);
  g.scene.isActive = () => false;
  paint();
  expect(ready).not.toHaveBeenCalled();
  g.scene.isActive = () => true;
  paint();
  paint();
  expect(ready).toHaveBeenCalledOnce();
  expect(g.events.listenerCount('postrender')).toBe(0);

  onFirstGroundsFrame(g as unknown as Phaser.Game, ready);
  g.events.emit('destroy');
  paint();
  expect(ready).toHaveBeenCalledOnce();
  expect(g.events.listenerCount('postrender')).toBe(0);
});

it('samples the grounds only during a pending simulation and restores on the first free frame', () => {
  let pending = false;
  const { g, list, original, paint } = rig(() => pending);
  list.push(1);
  paint();
  expect(g.loop.callback).toBe(original);
  pending = true;
  paint();
  const t = performance.now() + 1;
  g.loop.callback(t, 16);
  expect(original).not.toHaveBeenCalled();
  g.loop.callback(t + 151, 16);
  expect(original).toHaveBeenCalledOnce();
  g.canvas.dispatchEvent(new Event('pointerdown'));
  g.loop.callback(t + 160, 16);
  expect(original).toHaveBeenCalledTimes(2);
  pending = false;
  g.loop.callback(t + 170, 16);
  expect(original).toHaveBeenCalledTimes(3);
  expect(g.loop.callback).toBe(original);
  g.events.emit('destroy');
  expect(g.events.listenerCount('postrender')).toBe(0);
});

it('leaves a live match, a contest and an active drag at full rate', () => {
  const { g, list, original, paint } = rig(() => true);
  list.push(1);
  for (const scene of ['Match', 'IndividualChallenge']) {
    g.scene.isActive = name => name === 'Grounds' || name === scene;
    paint();
    expect(g.loop.callback).toBe(original);
  }
  g.scene.isActive = name => name === 'Grounds';
  paint();
  expect(g.loop.callback).not.toBe(original);
  g.input.pointers[0]!.isDown = true;
  g.loop.callback(performance.now(), 16);
  expect(g.loop.callback).toBe(original);
  paint();
  expect(g.loop.callback).toBe(original);
});
