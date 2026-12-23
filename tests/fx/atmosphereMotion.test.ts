// tests/fx/atmosphereMotion.test.ts: the weather follows Reduce Motion during a match (#1613).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1, MULTIPLY: 2 },
    Scenes: { Events: { UPDATE: 'update', SHUTDOWN: 'shutdown' } },
    Textures: { FilterMode: { LINEAR: 0 } },
  },
}));
vi.mock('../../src/art/pixel', async (original) => ({
  ...(await original<typeof import('../../src/art/pixel')>()),
  toTexture: vi.fn(),
}));

import { attachMatchAtmosphere } from '../../src/fx/atmosphere';
import { SEASON_ROUNDS } from '../../src/config';
import { ATMOS_CAPS } from '../../src/art/match/atmosphere';
import type { Fixture, WeatherKind } from '../../src/core/state';

/** A media query the test can flip, as the phone's setting does. */
function motionQuery(matches: boolean) {
  const listeners = new Set<() => void>();
  return {
    matches,
    listeners,
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
    set(to: boolean) {
      this.matches = to;
      listeners.forEach((fn) => fn());
    },
  };
}

function fakeScene() {
  const live: { key: string; max: number; alpha?: number }[] = [];
  const updates = new Set<() => void>();
  const object = (key: string, max = 0) => {
    const entry: (typeof live)[number] = { key, max };
    live.push(entry);
    const o: Record<string, unknown> = {};
    for (const m of ['setOrigin', 'setScale', 'setDepth', 'setBlendMode', 'setDisplaySize', 'setTint', 'setAlpha', 'setRotation', 'setScrollFactor']) o[m] = () => o;
    o.setAlpha = (alpha: number) => { entry.alpha = alpha; return o; };
    o.destroy = () => {
      const at = live.indexOf(entry);
      if (at >= 0) live.splice(at, 1);
    };
    return o;
  };
  const data = new Map<string, unknown>();
  const scene = {
    data: { get: (k: string) => data.get(k), set: (k: string, v: unknown) => data.set(k, v), remove: (k: string) => data.delete(k) },
    cameras: { main: { width: 568, height: 320, zoom: 2, worldView: { x: 0, y: 0, width: 284, height: 160 } } },
    textures: { exists: () => true, get: () => ({ setFilter: () => undefined }), remove: () => undefined },
    events: {
      on: (_: string, fn: () => void) => void updates.add(fn),
      once: () => undefined,
      off: (_: string, fn: () => void) => void updates.delete(fn),
    },
    time: { now: 0, addEvent: () => ({ remove: () => undefined }) },
    add: {
      image: (_x: number, _y: number, key: string) => object(key),
      particles: (_x: number, _y: number, key: string, cfg: { maxAliveParticles: number }) => object(key, cfg.maxAliveParticles),
    },
  };
  /** The live weather emitters and their caps. */
  const weather = () => Object.fromEntries(live.filter((o) => /^atm-(rain|splash|leaf|gust)$/.test(o.key)).map((o) => [o.key, o.max]));
  const update = () => [...updates].forEach((fn) => fn());
  return { scene, live, weather, update };
}

let query: ReturnType<typeof motionQuery>;
const attach = (weather: WeatherKind, reducedMotion?: boolean, fixture?: Fixture) => {
  const f = fakeScene();
  const handle = attachMatchAtmosphere(f.scene as never, { weather, season: 1, ...(fixture ? { fixture } : {}), ...(reducedMotion === undefined ? {} : { reducedMotion }) });
  return { ...f, handle };
};

beforeEach(() => {
  query = motionQuery(false);
  vi.stubGlobal('window', { matchMedia: () => query });
});
afterEach(() => vi.unstubAllGlobals());

describe('match weather and Reduce Motion', () => {
  it('thins the rain and stops the splashes when it comes on mid-match, and back', () => {
    const { weather } = attach('rain');
    const full = { 'atm-rain': ATMOS_CAPS.rain, 'atm-splash': ATMOS_CAPS.splash };
    expect(weather()).toEqual(full);
    query.set(true);
    expect(weather()).toEqual({ 'atm-rain': ATMOS_CAPS.rain / 2 });
    query.set(false);
    expect(weather()).toEqual(full);
  });

  it('halves the leaves and gusts', () => {
    const { weather } = attach('wind');
    query.set(true);
    expect(weather()).toEqual({ 'atm-leaf': ATMOS_CAPS.leaves / 2, 'atm-gust': ATMOS_CAPS.gusts / 2 });
  });

  it('brings the floodlights straight to full when it comes on as they warm up', () => {
    const final = { round: SEASON_ROUNDS + 1, homeId: 'a', awayId: 'b' } as Fixture;
    const { live, update } = attach('clear', undefined, final);
    const glows = () => live.filter((o) => o.key === 'atm-glow').map((o) => o.alpha);
    expect(glows().length).toBeGreaterThan(0);
    expect(glows().every((a) => a === 0)).toBe(true);
    query.set(true);
    update();
    expect(glows().every((a) => a! > 0)).toBe(true);
    const full = glows();
    query.set(false);
    update();
    expect(glows()).toEqual(full);
  });

  it('leaves nothing behind when the match ends', () => {
    const { live, handle } = attach('rain');
    query.set(true);
    handle.destroy();
    expect(live).toEqual([]);
    expect(query.listeners.size).toBe(0);
  });

  it('keeps an explicit override whatever the phone says', () => {
    const { weather } = attach('rain', true);
    expect(query.listeners.size).toBe(0);
    expect(weather()).toEqual({ 'atm-rain': ATMOS_CAPS.rain / 2 });
  });
});
