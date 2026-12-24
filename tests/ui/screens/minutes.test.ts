import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubDocument, type StubNode } from '../stubDom';
import { createNewGame, getState, setState } from '../../../src/core/state';
import { bus } from '../../../src/core/events';
import { initLeague } from '../../../src/systems/fixtures';
import { MATCHDAY_SEGS } from '../../../src/ui/dockTabs';
import { MINUTES, validMinutes } from '../../../src/match/club/minutes';
import { boardRows, openMinutesScreen } from '../../../src/ui/screens/minutes';
import { resolveLineup } from '../../../src/systems/lineup';

beforeEach(() => { bus.clear(); stubDocument(); createNewGame('Board Test', 600); initLeague(getState()); });
afterEach(() => { bus.clear(); vi.unstubAllGlobals(); });

const body = (): StubNode => document.body as unknown as StubNode;
const at = (selector: string): StubNode => body().querySelector(selector)!;
const key = (node: StubNode, k: string): void => {
  const e = { key: k, preventDefault() {}, stopPropagation() {} };
  for (const fn of (node as unknown as { listeners: Record<string, ((e: unknown) => void)[]> }).listeners.keydown!) fn(e);
};
const shown = (slot: number): number => Number(at(`[data-minutes-bar="${slot}"]`).attrs['aria-valuenow']);

const fire = (slot: number, ev: string, pointerId: number, clientX: number): void => {
  const bar = Object.assign(at(`[data-minutes-bar="${slot}"]`), { setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, width: 480 }) });
  for (const fn of (bar as unknown as { listeners: Record<string, ((e: unknown) => void)[]> }).listeners[ev]!) fn({ button: 0, pointerId, clientX });
};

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

  it('gives a starter with nobody behind him the whole match, and no bar to share', () => {
    const s = getState(), side = resolveLineup(s.lineup, s.squad);
    const fit = new Set([...side.starters.map((p) => p!.id), ...side.bench.slice(0, 4).map((p) => p.id)]);
    setState({ squad: s.squad.map((p) => (fit.has(p.id) ? p : { ...p, injuredWeeks: 3 })), lineup: { ...s.lineup, minutes: [300, 300, 300, 300, 300] } });
    openMinutesScreen();
    const alone = [0, 1, 2, 3, 4].filter((slot) => 'inert' in at(`[data-minutes-bar="${slot}"]`).attrs);
    expect(alone).toHaveLength(1);
    expect([0, 1, 2, 3, 4].map(shown)).toEqual([0, 1, 2, 3, 4].map((slot) => (slot === alone[0] ? 480 : 300)));
  });

  it('Do it for me fills the board', () => {
    openMinutesScreen();
    at('[data-minutes-auto]').click();
    expect(validMinutes(getState().lineup.minutes)).toBe(true);
    expect(getState().lineup.starters.every(Boolean)).toBe(true);
  });

  it('two bars slid at once each keep their own minutes, and a second finger on a bar is ignored', () => {
    openMinutesScreen();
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

  describe('with a promise to keep', () => {
    /** The first position's backup, promised Rotation minutes. */
    const promise = (): string => {
      openMinutesScreen();
      const s = getState(), id = boardRows(s, resolveLineup(s.lineup, s.squad), s.lineup)[0]!.backup!.player.id;
      setState({ squad: s.squad.map((p) => (p.id === id ? { ...p, deal: { ...p.deal!, promise: 'rotation' as const } } : p)) });
      return id;
    };

    it('shows it, and asks before a plan that breaks it is saved', () => {
      promise();
      expect(at('[data-minutes-man="backup-0"]').textContent).toContain('min 20%');
      expect(at('[data-minutes-anyway]').hidden).toBe(true);
      const { lineup } = getState();
      at('[data-rotation="tight"]').click();
      expect(getState().lineup).toBe(lineup);
      expect(shown(0)).toBe(MINUTES.preset.tight);
      expect(body().textContent).toContain('was promised 20% of the match. This gives him 19%.');
      at('[data-minutes-putback]').click();
      expect(getState().lineup).toBe(lineup);
      expect(shown(0)).toBe(MINUTES.preset.standard);
      at('[data-rotation="tight"]').click();
      at('[data-minutes-anyway]').click();
      expect(getState().lineup.rotation).toBe('tight');
      expect(at('[data-minutes-anyway]').hidden).toBe(true);
    });

    it('says nothing again about one already broken as badly, and Do it for me keeps it', () => {
      const id = promise();
      key(at('[data-minutes-bar="0"]'), 'End');
      expect(at('[data-minutes-anyway]').hidden).toBe(false);
      at('[data-minutes-anyway]').click();
      key(at('[data-minutes-bar="1"]'), 'ArrowRight');
      expect(getState().lineup.minutes).toEqual([480, 390, 360, 360, 360]);
      at('[data-minutes-auto]').click();
      const s = getState(), rows = boardRows(s, resolveLineup(s.lineup, s.squad), s.lineup);
      const slot = rows.findIndex((r) => r.backup?.player.id === id);
      if (slot >= 0) expect(480 - s.lineup.minutes![slot]!).toBeGreaterThanOrEqual(96);
    });

    it('asks again when a broken promise gets worse, and for a man due back this week', () => {
      const id = promise();
      setState({ squad: getState().squad.map((p) => (p.id === id ? { ...p, injuredWeeks: 1 } : p)) });
      at('[data-rotation="tight"]').click();
      expect(at('[data-minutes-anyway]').hidden).toBe(false);
      at('[data-minutes-anyway]').click();
      key(at('[data-minutes-bar="0"]'), 'End');
      expect(at('[data-minutes-anyway]').hidden).toBe(false);
    });

    it('names a promised man left out of the side', () => {
      openMinutesScreen();
      const s = getState(), shownMen = boardRows(s, resolveLineup(s.lineup, s.squad), s.lineup).flatMap((r) => [r.starter?.player.id, r.backup?.player.id]);
      const out = { ...s.squad[0]!, id: 'spare', name: 'Zed Spare', stats: { speed: 1, strength: 1, stamina: 1, handling: 1, shooting: 1, hoopsIQ: 1 } };
      expect(shownMen).not.toContain('spare');
      setState({ squad: [...s.squad, { ...out, deal: { ...out.deal!, promise: 'starter' as const } }] });
      expect(body().textContent).toContain('Z. Spare was promised 55% of the match and is not in the side.');
    });

    it('drops a held plan when the side changes under it', () => {
      promise();
      at('[data-rotation="tight"]').click();
      const { lineup } = getState();
      setState({ lineup: { ...lineup, captain: lineup.starters[1]! } });
      expect(at('[data-minutes-anyway]').hidden).toBe(true);
      expect(shown(0)).toBe(MINUTES.preset.standard);
      at('[data-minutes-anyway]').click();
      expect(getState().lineup.captain).toBe(lineup.starters[1]);
      expect(getState().lineup.rotation).toBe('standard');
    });

    it('a finger lifted while a plan waits adds to it', () => {
      promise();
      fire(1, 'pointerdown', 1, 360);
      fire(1, 'pointermove', 1, 300);
      fire(0, 'pointerdown', 2, 360);
      fire(0, 'pointermove', 2, 480);
      fire(0, 'pointerup', 2, 480);
      expect(at('[data-minutes-anyway]').hidden).toBe(false);
      fire(1, 'pointerup', 1, 300);
      expect(at('[data-minutes-anyway]').hidden).toBe(false);
      at('[data-minutes-anyway]').click();
      expect(getState().lineup.minutes).toEqual([480, 300, 360, 360, 360]);
    });
  });
});
