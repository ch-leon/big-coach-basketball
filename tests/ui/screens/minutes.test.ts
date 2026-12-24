import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubDocument, type StubNode } from '../stubDom';
import { createNewGame, getState } from '../../../src/core/state';
import { bus } from '../../../src/core/events';
import { initLeague } from '../../../src/systems/fixtures';
import { MATCHDAY_SEGS } from '../../../src/ui/dockTabs';
import { MINUTES, validMinutes } from '../../../src/match/club/minutes';
import { openMinutesScreen } from '../../../src/ui/screens/minutes';

beforeEach(() => { bus.clear(); stubDocument(); createNewGame('Board Test', 600); initLeague(getState()); });
afterEach(() => { bus.clear(); vi.unstubAllGlobals(); });

const body = (): StubNode => document.body as unknown as StubNode;
const at = (selector: string): StubNode => body().querySelector(selector)!;
const key = (node: StubNode, k: string): void => {
  const e = { key: k, preventDefault() {}, stopPropagation() {} };
  for (const fn of (node as unknown as { listeners: Record<string, ((e: unknown) => void)[]> }).listeners.keydown!) fn(e);
};
const shown = (slot: number): number => Number(at(`[data-minutes-bar="${slot}"]`).attrs['aria-valuenow']);

describe('MATCHDAY ▸ Minutes', () => {
  it('sits between Lineup and Game plan, and opens on the preset', () => {
    expect(MATCHDAY_SEGS.map((s) => s.id)).toEqual(['lineup', 'minutes', 'plan']);
    openMinutesScreen();
    expect([0, 1, 2, 3, 4].map(shown)).toEqual(Array(5).fill(MINUTES.preset.standard));
    expect(at('[data-rotation="standard"]').attrs['aria-pressed']).toBe('true');
    expect(getState().lineup.minutes).toBeUndefined();
  });

  it('moves one bar, saves it, and keeps both men\'s minutes adding up', () => {
    openMinutesScreen();
    key(at('[data-minutes-bar="2"]'), 'ArrowRight');
    expect(getState().lineup.minutes).toEqual([360, 360, 390, 360, 360]);
    expect(at('[data-minutes-bar="2"]').attrs['aria-valuetext']).toBe('Starter 6:30, backup 1:30');
    expect(at('[data-rotation="standard"]').attrs['aria-pressed']).toBe('false');
    key(at('[data-minutes-bar="2"]'), 'End');
    key(at('[data-minutes-bar="2"]'), 'ArrowRight');
    expect(shown(2)).toBe(480);
  });

  it('a preset takes over from the coach\'s minutes, the same one included', () => {
    openMinutesScreen();
    key(at('[data-minutes-bar="0"]'), 'Home');
    expect(shown(0)).toBe(MINUTES.step);
    at('[data-rotation="standard"]').click();
    expect(getState().lineup.minutes).toBeUndefined();
    expect(shown(0)).toBe(MINUTES.preset.standard);
  });

  it('two taps swap two men; the same man twice changes nothing', () => {
    openMinutesScreen();
    const { lineup } = getState();
    at('[data-minutes-man="starter-0"]').click();
    expect(at('[data-minutes-man="starter-0"]').attrs['aria-pressed']).toBe('true');
    at('[data-minutes-man="starter-0"]').click();
    expect(getState().lineup).toBe(lineup);
    at('[data-minutes-man="starter-0"]').click();
    at('[data-minutes-man="starter-1"]').click();
    expect(getState().lineup.starters.slice(0, 2)).toEqual([lineup.starters[1], lineup.starters[0]]);
  });

  it('Do it for me fills the board', () => {
    openMinutesScreen();
    at('[data-minutes-auto]').click();
    expect(validMinutes(getState().lineup.minutes)).toBe(true);
    expect(getState().lineup.starters.every(Boolean)).toBe(true);
  });

  it('two bars slid at once each keep their own minutes, and a second finger on a bar is ignored', () => {
    openMinutesScreen();
    const fire = (slot: number, ev: string, pointerId: number, clientX: number): void => {
      const bar = Object.assign(at(`[data-minutes-bar="${slot}"]`), { setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, width: 480 }) });
      for (const fn of (bar as unknown as { listeners: Record<string, ((e: unknown) => void)[]> }).listeners[ev]!) fn({ button: 0, pointerId, clientX });
    };
    fire(0, 'pointerdown', 1, 360);
    fire(1, 'pointerdown', 2, 360);
    fire(0, 'pointermove', 1, 420);
    fire(1, 'pointermove', 2, 240);
    fire(0, 'pointerdown', 3, 100);
    fire(0, 'pointerup', 3, 100);
    fire(0, 'pointerup', 1, 420);
    fire(1, 'pointerup', 2, 240);
    expect(getState().lineup.minutes).toEqual([420, 240, 360, 360, 360]);
  });
});
