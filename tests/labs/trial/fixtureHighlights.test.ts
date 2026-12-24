import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { applyTuning } from '../../../src/match/league/tuning';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));

import { requestedPlayerArt } from '../../../src/labs/playerArt';
import { fixtureArt } from '../../../src/labs/art/trial/playerArtTrial';
import { Tiles } from '../../../src/labs/art/trial/tiles';
import { TrialView } from '../../../src/labs/art/trial/view';
import { labSheet, withPlays } from '../../../src/match/lab/sheets';
import { DEFAULT_ROTATION } from '../../../src/match/league/bench';
import { LEGS_ENERGY } from '../../../src/match/league/fatigue';
import { LiveSim } from '../../../src/match/league/live';
import { scene } from './scene';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Found with the kick-off chase as it was before engine revision 51.
let restoreChase = (): void => {};
beforeAll(() => { restoreChase = applyTuning({ 'live.restartChaseOn': 0 }); });
afterAll(() => restoreChase());

it('rebuilds a naturally selected tackle bag on seek and respects reduced motion in a normal fixture', () => {
  const team = (id: string) => withPlays({ ...labSheet(id), rotation: DEFAULT_ROTATION }, undefined);
  const sheets = { home: team('rival-reapers'), away: team('rival-wolves') };
  const sim = new LiveSim(sheets.home, sheets.away, 8, {
    touchJudges: true, energy: LEGS_ENERGY.fresh, weather: 'clear', calls: [],
  });
  // Revision 41. The defender bites on tick 220. Seek straight into his dive.
  while (sim.tick < 230 && !sim.finished) sim.step();
  const frame = sim.snapshot();
  expect(frame.players.some(p => p.dummyBite)).toBe(true);
  const size = requestedPlayerArt('', false);
  if (size !== 88) throw new Error('Expected the default 88 px artwork');
  const miss = vi.spyOn(Tiles.prototype, 'miss');
  const preference = { matches: false };
  vi.stubGlobal('window', { matchMedia: () => preference });
  const view = fixtureArt(size, false).createView!(scene({ contact: true }).surface, sheets);
  if (!(view instanceof TrialView)) throw new Error('Fixture fell back to the old artwork');
  try {
    const seek = () => {
      miss.mockClear();
      view.draw(frame, frame, 1);
      const report = view.drawing.report();
      expect(report.reason).toBe('trial');
      expect(report.heads?.misses).toBeGreaterThan(0);
      return miss.mock.calls.map(([, , m]) => m).find(m => m.reaction === 'airWrap');
    };
    const live = seek();
    expect(live?.highlight).toBe(true);
    // Toggling the OS setting while paused must affect the same fixture on its next draw.
    preference.matches = true;
    expect(seek()).toBeUndefined();
    preference.matches = false;
    expect(seek()).toEqual(live);
  } finally {
    view.drawing.dispose(false);
  }
});
