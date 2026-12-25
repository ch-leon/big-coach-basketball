// tests/match/hoops/hall.test.ts — the four home courts a club match is played in: a picture and
// a crowd for each level, a fuller house for a bigger gate, and the lab's arena left as it was.
import { describe, expect, it } from 'vitest';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { textWidth } from '../../../src/art/match/font';
import { COURTSIDE_SIGNS } from '../../../src/data/sponsors';
import { arenaMap, arenaSeats, FAR_SIGNS, farStrip, paintArena, SIGN_PX } from '../../../src/match/hoops/view/art/arena';
import { crowd } from '../../../src/match/hoops/view/art/crowd';
import { HOUSE } from '../../../src/match/hoops/view/art/hall';
import { courtToWorld, worldToCourt } from '../../../src/match/hoops/view/layout';
import { lamp, spotlight } from '../../../src/match/hoops/view/lights';

const LEVELS = [0, 1, 2, 3] as const;
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer)) === 0;

describe('the four home courts', () => {
  const arts = LEVELS.map((level) => paintArena({ level, fill: 0.5 }));

  it('are four different pictures of one size, the lab playing in the biggest', () => {
    for (const a of arts) expect(a.map).toEqual(arenaMap());
    for (const a of LEVELS) for (const b of LEVELS) if (a < b) expect(same(arts[a]!.buf.data, arts[b]!.buf.data)).toBe(false);
    expect(same(paintArena().buf.data, arts[3]!.buf.data)).toBe(true);
    expect(HOUSE.level).toBe(3);
  });

  it('distinguishes each level in the sideline visible at half court, even without a crowd', () => {
    const at = courtToWorld(HOOPS.court.length * 0.7, -1);
    const colours = arts.map(({ map, buf }) => buf.get(Math.floor(at.x - map.x), Math.floor(at.y - map.y)).color);
    expect(new Set(colours).size).toBe(4);
  });

  it('removes the canteen queue at a closed gate without repainting the court or signs', () => {
    const empty = paintArena({ level: 2, fill: 0 });
    const full = paintArena({ level: 2, fill: 1 });
    const { map, buf } = empty;
    const canteen = courtToWorld(HOOPS.court.length, 0);
    let changed = 0;
    for (let i = 0; i < buf.data.length; i += 4) {
      if (buf.data[i] === full.buf.data[i] && buf.data[i + 1] === full.buf.data[i + 1] && buf.data[i + 2] === full.buf.data[i + 2]) continue;
      const x = (i / 4) % buf.w + map.x;
      const y = Math.floor(i / 4 / buf.w) + map.y;
      expect(x).toBeGreaterThan(canteen.x);
      expect(y).toBeLessThan(canteen.y);
      changed++;
    }
    expect(changed).toBeGreaterThan(100);
    expect(same(paintArena({ level: 2, fill: 0 }).buf.data, buf.data)).toBe(true);
  });

  it('keeps the original sign intact when the hall changes or sponsors buy the boards', () => {
    const letterPixels = (data: Uint8ClampedArray): number => {
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 0x9d && data[i + 1] === 0x3f && data[i + 2] === 0x2c) count++;
      }
      return count;
    };
    const shed = letterPixels(arts[0]!.buf.data);
    expect(shed).toBeGreaterThan(100);
    for (const level of LEVELS) {
      const { buf } = paintArena({ level, fill: 1, signs: Object.values(COURTSIDE_SIGNS).slice(0, 8), cups: 3 });
      expect(letterPixels(buf.data)).toEqual(shed);
    }
  });

  it('have room for every far sign whole', () => {
    expect(FAR_SIGNS * SIGN_PX).toBeLessThanOrEqual(farStrip());
    for (const text of Object.values(COURTSIDE_SIGNS)) expect(textWidth(text), text).toBeLessThan(SIGN_PX - 4);
  });

  it('put up the signs that are paid for, however few or many, off the floor', () => {
    const eight = Array.from({ length: 8 }, (_, i) => `SIGN ${i + 1}`);
    for (const level of LEVELS) for (const signs of [eight.slice(0, 1), eight]) {
      const { map, buf } = paintArena({ level, fill: 0.5, signs });
      expect(map).toEqual(arenaMap());
      expect(same(buf.data, arts[level]!.buf.data)).toBe(false);
      const mid = courtToWorld(HOOPS.court.length / 2, 3);
      expect(buf.get(Math.floor(mid.x - map.x), Math.floor(mid.y - map.y))).toEqual(arts[level]!.buf.get(Math.floor(mid.x - map.x), Math.floor(mid.y - map.y)));
    }
  });

  it('stand the cups won in the far corner, three at most, off the floor', () => {
    for (const level of LEVELS) {
      const cups = [1, 2, 3, 4].map((n) => paintArena({ level, fill: 0.5, cups: n }));
      expect(same(cups[0]!.buf.data, arts[level]!.buf.data)).toBe(false);
      expect(same(cups[1]!.buf.data, cups[2]!.buf.data)).toBe(false);
      expect(same(cups[2]!.buf.data, cups[3]!.buf.data)).toBe(true);
      const { map, buf } = cups[2]!;
      for (const [x, y] of [[0, 0], [2, 0], [0, 2]] as const) {
        const w = courtToWorld(x, y);
        expect(buf.get(Math.floor(w.x - map.x), Math.floor(w.y - map.y))).toEqual(arts[level]!.buf.get(Math.floor(w.x - map.x), Math.floor(w.y - map.y)));
      }
    }
  });

  it('keep the same court: a floor under every corner of it and the lines where they were', () => {
    const { length, width } = HOOPS.court;
    for (const { map, buf } of arts) {
      for (const [x, y] of [[0, 0], [length, 0], [0, width], [length, width], [length / 2, 3]] as const) {
        const w = courtToWorld(x, y);
        const p = buf.get(Math.floor(w.x - map.x), Math.floor(w.y - map.y));
        expect(p.alpha).toBe(255);
        expect((p.color >> 16) & 255, `line at ${x}, ${y}`).toBeGreaterThan(200);
      }
    }
  });

  it('seat more people at every level, off the court and inside the picture', () => {
    const { length, width } = HOOPS.court;
    const map = arenaMap();
    let last = 0;
    for (const level of LEVELS) {
      const seats = arenaSeats({ level, fill: 0.9 });
      expect(seats.length).toBeGreaterThan(last * 1.5);
      last = seats.length;
      for (const s of seats) {
        expect(s.x >= map.x && s.x <= map.x + map.w && s.y >= map.y && s.y <= map.y + map.h).toBe(true);
        const f = worldToCourt(s.x, s.y);
        expect(f.x < 0 || f.y < 0 || f.x > length || f.y > width).toBe(true);
      }
    }
  });

  it('fill by the gate: a bigger crowd is the same people and more, and a closed gate is empty', () => {
    for (const level of LEVELS) {
      expect(crowd({ level, fill: 0 })).toEqual([]);
      const few = crowd({ level, fill: 0.3 });
      const many = crowd({ level, fill: 0.8 });
      expect(many.length).toBeGreaterThan(few.length * 1.5);
      expect(many).toEqual(expect.arrayContaining(few));
    }
    expect(crowd()).toEqual(crowd(HOUSE));
  });
});

describe('the lights', () => {
  it('spotlights before the tip, house lights soon after, wherever a seek lands', () => {
    expect(spotlight(0)).toBe(1);
    expect(spotlight(1e4)).toBe(0);
    let last = 1;
    for (let t = 0; t < 60; t++) {
      expect(spotlight(t)).toBeLessThanOrEqual(last);
      last = spotlight(t);
    }
  });

  it('the lamp dips at most twice in any second, and never with reduced motion', () => {
    for (let from = 0; from < 15_000; from += 100) {
      let dips = 0;
      for (let ms = from; ms < from + 1000; ms += 10) if (lamp(ms, false) < 1 && lamp(ms - 10, false) === 1) dips++;
      expect(dips).toBeLessThanOrEqual(2);
    }
    for (let ms = 0; ms < 15_000; ms += 50) expect(lamp(ms, true)).toBe(1);
  });
});
