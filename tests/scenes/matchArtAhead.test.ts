// N10.5 (#154): the next fixture's match art is painted ahead, in the art worker,
// and kept by kit design until the match scene takes it.
import { describe, it, expect, afterEach } from 'vitest';
import { bus } from '../../src/core/events';
import { createNewGame, getState, loadState, setState } from '../../src/core/state';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { leagueSlotState } from '../helpers/leagueSlot';
import { getCurrentFixture, initLeague, PLAYER_ID } from '../../src/systems/fixtures';
import { fixtureArtKey, fixtureArtBuffers, fixtureArtPieces, paintFixtureArt, type FixtureKits } from '../../src/art/match/fixtureArt';
import type { GroundLook } from '../../src/art/match/stadium';
import { groundForMatch } from '../../src/art/match/ground';
import { setKitDesign } from '../../src/art/match/kit';
import { nextFixture } from '../../src/systems/league';
import { clearFixtureArt, fixtureArtFor, fixtureKits, initMatchArtAhead, nextFixtureSides, takeFixtureArt } from '../../src/scenes/matchArtAhead';
import { fieldOffsetX } from '../../src/scenes/matchField';

const g = globalThis as { Worker?: unknown; window?: unknown };
let built = 0;
let posted = 0;
let warmed = 0;

/** A Worker that paints as artWorker.ts does and transfers the buffers back, one task later (or fails). */
function stubWorker(mode: 'paint' | 'error'): void {
  g.window ??= {};
  g.Worker = class {
    constructor() { built++; }
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    postMessage(msg: { offsetX: number; kits: FixtureKits; ground?: GroundLook } | { warm: number }): void {
      if ('warm' in msg) { warmed++; return; }
      posted++;
      setTimeout(() => {
        if (mode === 'error') return this.onerror?.();
        const art = paintFixtureArt(msg.offsetX, msg.kits, msg.ground);
        this.onmessage?.({ data: structuredClone(art, { transfer: fixtureArtBuffers(art) }) });
      }, 0);
    }
    terminate(): void {}
  };
}

const offsetX = fieldOffsetX();
const kitsA = fixtureKits({ clubId: 'aa', colors: ['#1e3a8a', '#ffffff'] }, { clubId: 'bb', colors: ['#b91c1c', '#facc15'] });
const kitsB = fixtureKits({ clubId: 'aa', colors: ['#1e3a8a', '#ffffff'] }, { clubId: 'cc', colors: ['#14532d', '#f0abfc'] });
const sameBytes = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => {
  if (a.length !== b.length) return false;
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length >> 2);
  const y = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

afterEach(() => {
  delete g.Worker;
  delete g.window;
  built = 0;
  posted = 0;
  warmed = 0;
  clearFixtureArt();
  bus.clear();
});

describe('the next fixture painted ahead (N10.5)', () => {
  it('keeps one painting by kit key: asked twice it paints once; taken, it is gone', async () => {
    stubWorker('paint');
    const [a, b] = await Promise.all([fixtureArtFor(offsetX, kitsA), fixtureArtFor(offsetX, kitsA)]);
    expect(a).toBe(b);
    expect(posted).toBe(1);
    expect(takeFixtureArt(fixtureArtKey(offsetX, kitsB))).toBeNull(); // another fixture's kits
    expect(takeFixtureArt(a.key)).toBe(a);
    expect(takeFixtureArt(a.key)).toBeNull();
  }, 30_000);

  it("the worker's painting equals painting here, byte for byte", async () => {
    stubWorker('paint');
    const art = await fixtureArtFor(offsetX, kitsA);
    const here = paintFixtureArt(offsetX, kitsA);
    expect(art.bg.every((c, i) => sameBytes(c.buf.data, here.bg[i]!.buf.data))).toBe(true);
    for (const view of ['front', 'back'] as const) {
      expect(sameBytes(art.crowd[view].buf.data, here.crowd[view].buf.data)).toBe(true);
      expect(art.crowd[view].frames).toEqual(here.crowd[view].frames);
    }
  }, 30_000);

  it('a different opponent paints again, after the first, on the same worker', async () => {
    stubWorker('paint');
    const [a, b] = await Promise.all([fixtureArtFor(offsetX, kitsA), fixtureArtFor(offsetX, kitsB)]);
    expect(a.key).not.toBe(b.key);
    expect(built).toBe(1);
    expect(posted).toBe(2);
    expect(takeFixtureArt(a.key)).toBeNull(); // only the latest is kept
    expect(takeFixtureArt(b.key)).toBe(b);
  }, 30_000);

  it('keeps a superseded kit out of the prepared textures when its worker finishes', async () => {
    const home = { clubId: 'edited-home', colors: ['#1e3a8a', '#ffffff'] } as const;
    const away = { clubId: 'same-opponent', colors: ['#b91c1c', '#facc15'] } as const;
    stubWorker('paint');
    try {
      const original = fixtureKits(home, away);
      const first = fixtureArtFor(offsetX, original);
      await Promise.resolve(); // the original strip is already in the worker
      expect(posted).toBe(1);
      setKitDesign(home.clubId, {
        pattern: 'stripes', trim: '#78cef0', alt: { jersey: '#ffffff', trim: '#1e3a8a', pattern: 'v' },
      });
      const edited = fixtureKits(home, away);
      const newest = fixtureArtFor(offsetX, edited);
      expect(fixtureArtKey(offsetX, edited)).not.toBe(fixtureArtKey(offsetX, original));
      const superseded = await first;
      expect(superseded.key).toBe(fixtureArtKey(offsetX, original));
      expect(takeFixtureArt(superseded.key)).toBeNull();
      const current = await newest;
      expect(takeFixtureArt(fixtureArtKey(offsetX, edited))).toBe(current);
    } finally {
      setKitDesign(home.clubId, null);
    }
  }, 30_000);

  it('keeps the prepared kit when a replacement finishes after reverting to it', async () => {
    stubWorker('paint');
    const original = await fixtureArtFor(offsetX, kitsA);
    const replacement = fixtureArtFor(offsetX, kitsB);
    await Promise.resolve();
    expect(posted).toBe(2);
    expect(await fixtureArtFor(offsetX, kitsA)).toBe(original);
    const late = await replacement;
    expect(takeFixtureArt(late.key)).toBeNull();
    expect(takeFixtureArt(original.key)).toBe(original);
  }, 30_000);

  it('a failing worker: the art is painted here, the same pixels', async () => {
    stubWorker('error');
    const art = await fixtureArtFor(offsetX, kitsA);
    expect(posted).toBe(1);
    const here = paintFixtureArt(offsetX, kitsA);
    expect(art.bg.every((c, i) => sameBytes(c.buf.data, here.bg[i]!.buf.data))).toBe(true);
  }, 30_000);

  it("looks up the player's next fixture and paints it once the week is in", async () => {
    createNewGame('Ahead FC', 5);
    initLeague(getState());
    const sides = nextFixtureSides(getState());
    expect(sides).not.toBeNull();
    const [home, away] = sides!;
    expect([home.clubId, away.clubId]).toContain(PLAYER_ID);
    const state = getState();
    const fixture = nextFixture(state.league.fixtures, state.week, PLAYER_ID)!;
    const kits = fixtureKits(home, away);
    const ground = groundForMatch(state, fixture);
    stubWorker('paint');
    const off = initMatchArtAhead({ textures: () => null, busy: () => false });
    await new Promise((r) => setTimeout(r, 0)); // the look is scheduled, not inside the tap
    const key = fixtureArtKey(offsetX, kits, ground);
    await fixtureArtFor(offsetX, kits, ground); // the painting already under way
    expect(warmed).toBe(1); // the ground first, then the fixture
    expect(posted).toBe(1);
    expect(takeFixtureArt(key)).not.toBeNull();
    off();
  }, 30_000);

  it('prepares the actual scheduled League ground and strips, not the empty Classic schedule', async () => {
    const opening = await leagueSlotState();
    const preview = previewLeagueEntry(opening, opening.competitions!.leagueCareer!.access[0]!.leagueId);
    if (!preview.ok) throw new Error(preview.message);
    const active = acceptLeagueEntry(opening, preview.preview);
    if (!active.ok) throw new Error(active.message);
    loadState(opening);
    stubWorker('paint');
    const off = initMatchArtAhead({ textures: () => null, busy: () => false, schedule: () => {} });
    const look = () => new Promise((r) => setTimeout(r, 0)); // the look is scheduled, not inside the tap
    const expectedArt = () => {
      const state = getState();
      expect(state.league.fixtures).toEqual([]);
      const fixture = getCurrentFixture(state, state.clubId)!;
      expect(fixture.id).toBeTruthy();
      const [home, away] = [fixture.homeId, fixture.awayId].map(id => {
        const { colors } = state.league.clubs.find(club => club.id === id)!;
        return { clubId: id, colors };
      });
      const kits = fixtureKits(home!, away!);
      const ground = groundForMatch(state, fixture);
      return { key: fixtureArtKey(offsetX, kits, ground), kits, ground };
    };
    try {
      await look();
      expect(posted).toBe(0); // league selection pending, not a playable fixture
      loadState(active.state);
      const first = expectedArt();
      await look();
      expect(posted).toBe(1); // itself started the exact painting before the match asks
      const firstArt = await fixtureArtFor(offsetX, first.kits, first.ground);
      expect(firstArt.key).toBe(first.key);
      expect(posted).toBe(1); // scene's exact key reuses the initial painting
      setState({ week: 4 }); // next scheduled fixture: different ground and/or strips
      const next = expectedArt();
      expect(next.key).not.toBe(first.key);
      await look();
      expect(posted).toBe(2);
      await look();
      expect(takeFixtureArt(first.key)).toBeNull();
      expect(takeFixtureArt(next.key)?.key).toBe(next.key);
    } finally {
      off();
    }
  }, 30_000);

  it('uploads the painting one texture per slice, never under a match; another fixture frees them', async () => {
    const live = new Set<string>();
    const textures = {
      exists: (k: string) => live.has(k),
      remove: (k: string) => live.delete(k),
      createCanvas: (k: string, w: number, h: number) => {
        live.add(k);
        return { getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} }) as unknown as CanvasRenderingContext2D, refresh: () => {} };
      },
    };
    const slices: (() => void)[] = [];
    let matchOn = true;
    stubWorker('paint');
    const off = initMatchArtAhead({ textures: () => textures, busy: () => matchOn, schedule: (fn) => slices.push(() => fn()), settleMs: 0 });
    const art = await fixtureArtFor(offsetX, kitsA);
    const pieces = fixtureArtPieces(art);
    slices.shift()!(); // a match is on: nothing goes up
    expect(live.size).toBe(0);
    matchOn = false;
    let n = 0;
    while (slices.length) { slices.shift()!(); n++; }
    expect(live.size).toBe(pieces.length);
    expect(n).toBe(pieces.length); // one per slice
    expect(pieces.every((p) => p.texKey && live.has(p.texKey) && p.buf.w === 1)).toBe(true);
    await fixtureArtFor(offsetX, kitsB); // the next fixture: the old textures go
    expect(pieces.some((p) => live.has(p.texKey!))).toBe(false);
    const b = takeFixtureArt(fixtureArtKey(offsetX, kitsB))!;
    while (slices.length) slices.shift()!(); // taken: its match uploads the rest itself
    expect(fixtureArtPieces(b).some((p) => p.texKey)).toBe(false);
    off();
  }, 30_000);

  it('after a match, nothing goes up until the club screens have settled', async () => {
    const live = new Set<string>();
    const textures = {
      exists: (k: string) => live.has(k),
      remove: (k: string) => live.delete(k),
      createCanvas: (k: string, w: number, h: number) => {
        live.add(k);
        return { getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} }) as unknown as CanvasRenderingContext2D, refresh: () => {} };
      },
    };
    const slices: (() => void)[] = [];
    let matchOn = true;
    stubWorker('paint');
    const off = initMatchArtAhead({ textures: () => textures, busy: () => matchOn, schedule: (fn) => slices.push(() => fn()), settleMs: 200 });
    await fixtureArtFor(offsetX, kitsA);
    slices.shift()!(); // under the match
    matchOn = false; // Back to Club
    slices.shift()!();
    expect(live.size).toBe(0); // still settling
    await new Promise((r) => setTimeout(r, 250));
    while (slices.length && live.size === 0) slices.shift()!(); // settled: the next slice uploads
    expect(live.size).toBe(1);
    off();
  }, 30_000);
});
