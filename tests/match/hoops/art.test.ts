// tests/match/hoops/art.test.ts — the basketball art, painted in node: who a player looks
// like (deterministic from who he is), his atlas (every frame painted, both views, the
// number reading the right way round facing left), the ball, the arena on its isometric floor,
// the hoops with their net frames, and the crowd and benches with their moods. Pixels
// are checked where a mistake would show; whether it looks right is for the lab.
import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../../../src/art/pixel';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { courtToWorld, FIGURE_ART_PX, keepInWindow, LIFT_PX, worldToCourt } from '../../../src/match/hoops/view/layout';
import { atlasKey, CHALK, HAIR_STYLES, hashKey, kitFor, lookFor, teamLooks, type Identity } from '../../../src/match/hoops/view/art/look';
import {
  ANIM_FRAMES,
  ANIM_ORDER,
  ATLAS_FRAMES,
  cellOf,
  FRAME_H,
  FRAME_W,
  frameIndex,
  ORIGIN_X,
  ORIGIN_Y,
  paintAtlas,
  paintFrame,
  paintNumber,
  VIEWS,
} from '../../../src/match/hoops/view/art/players';
import { BALL_FRAMES, BALL_PX, paintBall, paintRing, paintShadow } from '../../../src/match/hoops/view/art/ball';
import { arenaMap, arenaSeats, courtToTexel, paintArena, texelToCourt, WOOD } from '../../../src/match/hoops/view/art/arena';
import { NET, NET_FRAMES, paintHoop, RIM_RX, rimOffset } from '../../../src/match/hoops/view/art/hoop';
import { BENCH_FRAMES, benchFrame, crowd, fanPose, paintCourtside, standShirts, type Mood } from '../../../src/match/hoops/view/art/crowd';

const rgb = (b: PixelBuffer, x: number, y: number): number => {
  const i = (y * b.w + x) * 4;
  return (b.data[i]! << 16) | (b.data[i + 1]! << 8) | b.data[i + 2]!;
};
const alphaAt = (b: PixelBuffer, x: number, y: number): number => b.data[(y * b.w + x) * 4 + 3]!;
/** Opaque pixels in a rectangle of a buffer. */
function opaqueIn(b: PixelBuffer, x0: number, y0: number, w: number, h: number): number {
  let n = 0;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (alphaAt(b, x, y) > 0) n++;
  return n;
}
const same = (a: PixelBuffer, b: PixelBuffer): boolean => a.w === b.w && a.h === b.h && a.data.every((v, i) => v === b.data[i]);

function sides(): Identity[] {
  const t = labSides('red', 'blue');
  return (['home', 'away'] as const).flatMap((side) => t[side].players.map((p) => ({ side, name: p.name, num: p.num, pos: p.pos })));
}

describe('player looks', () => {
  it('are the same for the same player every time, and vary across players', () => {
    const all = sides();
    for (const id of all) expect(lookFor({ ...id })).toEqual(lookFor(id));
    expect(hashKey('Ashley')).toBe(hashKey('Ashley'));
    const keys = new Set(all.map((p) => { const l = lookFor(p); return `${l.skin}${l.hair}${l.style}`; }));
    expect(keys.size).toBeGreaterThanOrEqual(6);
    // Over many names, every skin tone and hairstyle turns up.
    const many = Array.from({ length: 200 }, (_, i) => lookFor({ side: 'home', name: `Player ${i}`, num: i % 99, pos: 'SF' }));
    expect(new Set(many.map((l) => l.skin)).size).toBe(5);
    expect(new Set(many.map((l) => l.style)).size).toBe(HAIR_STYLES.length);
  });

  it('a side never has two players with the same face, and bigs are drawn taller than guards', () => {
    const all = sides();
    for (const side of ['home', 'away'] as const) {
      const five = all.filter((p) => p.side === side);
      const looks = teamLooks(five);
      expect(new Set(looks.map((l) => `${l.skin}|${l.hair}|${l.style}`)).size).toBe(5);
      expect(teamLooks(five)).toEqual(looks);
      expect(looks[4]!.tall).toBeGreaterThan(looks[0]!.tall);
    }
    // Two players sharing every feature still get different looks within a side.
    const twins = teamLooks([0, 1, 2].map(() => ({ side: 'home' as const, name: 'Twin', num: 4, pos: 'SG' as const })));
    expect(new Set(twins.map((l) => l.style)).size).toBe(3);
  });

  it('the atlas key changes with anything painted into it', () => {
    const id = sides()[0]!;
    const look = lookFor(id);
    expect(atlasKey(look, 'home', 7)).not.toBe(atlasKey(look, 'home', 8));
    expect(atlasKey(look, 'home', 7)).not.toBe(atlasKey(look, 'away', 7));
    expect(atlasKey(look, 'home', 7)).not.toBe(atlasKey({ ...look, style: look.style === 'afro' ? 'buzz' : 'afro' }, 'home', 7));
  });
});

describe('player atlas', () => {
  const id = sides()[2]!;
  const art = { look: lookFor(id), kit: kitFor(id.side), num: 13 };
  const atlas = paintAtlas(art);

  it('has a cell for every frame of every animation, both views, both ways, none shared', () => {
    expect(atlas.w).toBeGreaterThanOrEqual(FRAME_W * 2);
    const cells = new Set<number>();
    for (const left of [false, true]) for (const view of VIEWS) for (const anim of ANIM_ORDER) for (let f = 0; f < ANIM_FRAMES[anim]; f++) cells.add(frameIndex(anim, f, view, left));
    expect(cells.size).toBe(ATLAS_FRAMES);
    expect(Math.max(...cells)).toBe(ATLAS_FRAMES - 1);
    // Loops wrap.
    expect(frameIndex('run', 5, 'front')).toBe(frameIndex('run', 1, 'front'));
    for (const i of cells) {
      const c = cellOf(i);
      expect(c.x + c.w).toBeLessThanOrEqual(atlas.w);
      expect(c.y + c.h).toBeLessThanOrEqual(atlas.h);
      // Something is painted in every cell, and it stands on the ground contact row.
      expect(opaqueIn(atlas, c.x, c.y, c.w, c.h), `cell ${i}`).toBeGreaterThan(150);
    }
  });

  it('is the same pixels every time it is painted', () => {
    expect(same(paintAtlas(art), atlas)).toBe(true);
  });

  it('a standing player has his soles on the ground row and is FIGURE_ART_PX tall, his number on his chest', () => {
    const b = new PixelBuffer(FRAME_W, FRAME_H);
    paintFrame(b, { ...art, look: { ...art.look, tall: 0, style: 'buzz' } }, 'idle', 0, 'front');
    let top = FRAME_H;
    let bottom = 0;
    for (let y = 0; y < FRAME_H; y++) for (let x = 0; x < FRAME_W; x++) if (alphaAt(b, x, y) > 0) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
    // The ink outline adds a row above the crown and below the soles.
    expect(bottom).toBe(ORIGIN_Y);
    expect(bottom - top - 1).toBe(FIGURE_ART_PX);
    let chalk = 0;
    for (let y = ORIGIN_Y - 17; y < ORIGIN_Y - 12; y++) for (let x = ORIGIN_X - 5; x < ORIGIN_X + 5; x++) if (rgb(b, x, y) === CHALK) chalk++;
    expect(chalk).toBeGreaterThan(10);
  });

  it('a left-facing frame is the right-facing one mirrored, with the number still reading forwards', () => {
    const right = new PixelBuffer(FRAME_W, FRAME_H);
    const left = new PixelBuffer(FRAME_W, FRAME_H);
    for (const anim of ['run', 'jumpShot', 'celebrate'] as const) {
      paintFrame(right, art, anim, 0, 'back');
      paintFrame(left, art, anim, 0, 'back', true);
      let diff = 0;
      for (let y = 0; y < FRAME_H; y++)
        for (let x = 0; x < FRAME_W; x++) {
          expect(alphaAt(left, x, y) > 0, `${anim} ${x},${y}`).toBe(alphaAt(right, FRAME_W - 1 - x, y) > 0);
          if (rgb(left, x, y) !== rgb(right, FRAME_W - 1 - x, y)) diff++;
        }
      // Only the number differs from a plain mirror.
      expect(diff).toBeGreaterThan(0);
      expect(diff).toBeLessThan(30);
    }
  });

  it('paints numbers in a 3 × 5 font, mirrored on request', () => {
    const a = new PixelBuffer(9, 7);
    const b = new PixelBuffer(9, 7);
    paintNumber(a, 13, 4.5, 1, 0xffffff);
    paintNumber(b, 13, 4.5, 1, 0xffffff, true);
    expect(a.opaqueCount()).toBe(b.opaqueCount());
    for (let y = 0; y < 7; y++) for (let x = 1; x < 8; x++) expect(alphaAt(b, x, y)).toBe(alphaAt(a, 8 - x, y));
  });
});

describe('ball, shadow and rings', () => {
  it('the ball spins: its frames differ, each a round, inked ball', () => {
    const b = paintBall();
    expect(b.w).toBe(BALL_PX * BALL_FRAMES);
    const frames = Array.from({ length: BALL_FRAMES }, (_, f) => {
      let key = '';
      for (let y = 0; y < BALL_PX; y++) for (let x = 0; x < BALL_PX; x++) key += rgb(b, f * BALL_PX + x, y).toString(16);
      return key;
    });
    expect(new Set(frames).size).toBeGreaterThan(2);
    for (let f = 0; f < BALL_FRAMES; f++) {
      expect(opaqueIn(b, f * BALL_PX, 0, BALL_PX, BALL_PX)).toBeGreaterThan(40);
      // Corners stay clear: it is round.
      expect(alphaAt(b, f * BALL_PX, 0)).toBe(0);
    }
  });

  it('shadows and rings are ellipses, empty at the corners', () => {
    const s = paintShadow(16, 6);
    const r = paintRing(20, 8, 2);
    expect(alphaAt(s, 8, 3)).toBeGreaterThan(0);
    expect(alphaAt(s, 0, 0)).toBe(0);
    expect(alphaAt(r, 10, 4)).toBe(0);
    expect(alphaAt(r, 10, 0)).toBeGreaterThan(0);
  });
});

describe('arena', () => {
  const { map, buf } = paintArena();
  const at = (x: number, y: number): number => {
    const t = courtToTexel(map, x, y);
    return rgb(buf, Math.floor(t.i), Math.floor(t.j));
  };
  /** Is this colour within a px of a court point? A line a px or two wide falls either side of it. */
  const near = (x: number, y: number, colour: number): boolean => {
    const t = courtToTexel(map, x, y);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (rgb(buf, Math.floor(t.i) + i, Math.floor(t.j) + j) === colour) return true;
    return false;
  };
  const c = HOOPS.court;

  it('covers the court and its surrounds, every floor px painted', () => {
    expect(buf.w).toBe(map.w);
    expect(buf.h).toBe(map.h);
    // The court, corner to corner, with room round it for the hoops behind the baselines and the benches.
    const p = { x: 0, y: 0 };
    let floor = 0;
    for (let j = 0; j < map.h; j += 3) {
      for (let i = 0; i < map.w; i += 3) {
        texelToCourt(map, i + 0.5, j + 0.5, p);
        if (p.x < -2 || p.x > c.length + 2 || p.y < -2 || p.y > c.width + 2) continue;
        floor++;
        expect(alphaAt(buf, i, j), `${p.x.toFixed(1)}, ${p.y.toFixed(1)}`).toBe(255);
      }
    }
    expect(floor).toBeGreaterThan(5000);
    for (const [x, y] of [[-2, -2], [c.length + 2, -2], [-2, c.width + 2], [c.length + 2, c.width + 2]] as const) {
      const t = courtToTexel(map, x, y);
      expect(t.i).toBeGreaterThanOrEqual(0);
      expect(t.i).toBeLessThan(map.w);
      expect(t.j).toBeGreaterThanOrEqual(0);
      expect(t.j).toBeLessThan(map.h);
    }
  });

  it('maps art pixels to metres and back, on the court\'s own projection', () => {
    const p = { x: 0, y: 0 };
    for (const [x, y] of [[0, 0], [14, 7.5], [27.5, 3]] as const) {
      const t = courtToTexel(map, x, y);
      texelToCourt(map, t.i, t.j, p);
      expect(p.x).toBeCloseTo(x, 6);
      expect(p.y).toBeCloseTo(y, 6);
      const w = courtToWorld(x, y);
      expect(t.i + map.x).toBeCloseTo(w.x, 6);
      expect(t.j + map.y).toBeCloseTo(w.y, 6);
    }
  });

  it('lines on the sidelines, the baselines, half-way and both three-point arcs; wood between; both keys painted', () => {
    for (const [x, y] of [
      [7, 0],
      [7, c.width],
      [0, 3],
      [c.length, 3],
      [c.length / 2, 3],
      [c.hoopIn + c.threeArc, c.width / 2],
      [c.length - c.hoopIn - c.threeArc, c.width / 2],
    ] as const)
      expect(near(x, y, CHALK), `line at ${x}, ${y}`).toBe(true);
    // A plank between the lines: warm and light, close to one of the maple tones.
    const plank = at(10.3, 2.3);
    expect(plank).not.toBe(CHALK);
    expect((plank >> 16) & 0xff).toBeGreaterThan(150);
    expect(WOOD.some((w) => Math.abs(((w >> 16) & 0xff) - ((plank >> 16) & 0xff)) < 60)).toBe(true);
    // The keys: redder than the wood beside them.
    for (const x of [3, c.length - 3]) {
      const key = at(x, c.width / 2 - 1.3);
      expect((key >> 16) & 0xff).toBeGreaterThan(((key >> 8) & 0xff) + 50);
    }
    // The emblem at centre court isn't wood.
    expect(WOOD as readonly number[]).not.toContain(at(c.length / 2 + 0.5, c.width / 2 + 0.3));
  });

  it('repaints identically', () => {
    expect(same(paintArena().buf, buf)).toBe(true);
  });
});

describe('hoops', () => {
  const orange = (v: number): boolean => ((v >> 16) & 0xff) > 200 && (v & 0xff) < 120;
  for (const dir of [1, -1] as const) {
    const parts = paintHoop(dir);
    const [stanchion, board, rimBack, front] = parts as [(typeof parts)[0], (typeof parts)[0], (typeof parts)[0], (typeof parts)[0]];

    it(`the ${dir > 0 ? 'near' : 'far'} end: stanchion, board, both halves of the rim and a net that swishes`, () => {
      expect(parts.map((p) => p.name)).toEqual(['stanchion', 'board', 'rimBack', 'rimFront']);
      for (const p of parts) {
        expect(p.buf.opaqueCount(), p.name).toBeGreaterThan(5);
        expect(p.cellW * p.frames).toBe(p.buf.w);
      }
      expect(front.frames).toBe(NET_FRAMES);
      const cell = (f: number): string => {
        let s = '';
        for (let y = 0; y < front.buf.h; y++) for (let x = 0; x < front.cellW; x++) s += alphaAt(front.buf, f * front.cellW + x, y) ? 1 : 0;
        return s;
      };
      expect(cell(NET.swish)).not.toBe(cell(NET.rest));
      expect(cell(NET.swayA)).not.toBe(cell(NET.swayB));
    });

    it(`the ${dir > 0 ? 'near' : 'far'} ring is at the rim's height, where a shot's flight ends, with the net below it`, () => {
      expect(rimOffset()).toBeCloseTo(-HOOPS.court.rimHeight * LIFT_PX, 9);
      for (const half of [rimBack, front]) {
        const y = Math.round(half.ay + rimOffset());
        let ring = 0;
        for (let j = y - 4; j <= y + 4; j++) for (let i = half.ax - RIM_RX - 1; i <= half.ax + RIM_RX + 1; i++) if (alphaAt(half.buf, i, j) && orange(rgb(half.buf, i, j))) ring++;
        expect(ring, half.name).toBeGreaterThan(4);
      }
      // Net below the ring, and floor clear beneath it: it hangs in the air.
      const rim = Math.round(front.ay + rimOffset());
      expect(opaqueIn(front.buf, 0, rim + 5, front.cellW, 4)).toBeGreaterThan(10);
      expect(opaqueIn(front.buf, 0, rim + 20, front.cellW, front.buf.h - rim - 20)).toBe(0);
    });

    it(`the ${dir > 0 ? 'near' : 'far'} ring is never hidden by its own hoop: the board sorts behind it, and the stanchion and boom miss it`, () => {
      expect(board.floorDy).toBeLessThan(0);
      expect(rimBack.floorDy).toBeGreaterThan(board.floorDy);
      // The stanchion stands off the end of the court: up the screen at the far end, down it at the near one.
      expect(Math.sign(stanchion.floorDy)).toBe(dir);
      const y = Math.round(stanchion.ay + rimOffset());
      for (let j = y - 3; j <= y + 3; j++) for (let i = stanchion.ax - RIM_RX + 1; i < stanchion.ax + RIM_RX; i++) {
        if (i < 0 || j < 0 || i >= stanchion.cellW || j >= stanchion.buf.h) continue;
        if (stanchion.floorDy > 0) expect(alphaAt(stanchion.buf, i, j), `${i},${j}`).toBe(0);
      }
      // The glass is seen through.
      const mid = alphaAt(board.buf, Math.round(board.cellW / 2) + 4, Math.round(board.buf.h / 2));
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(200);
    });
  }
});

describe('a court with other knobs', () => {
  it('is painted to them: the arc moves, and the board keeps its distance behind the ring', () => {
    const c = HOOPS.court;
    const was = { arc: c.threeArc, hoopIn: c.hoopIn };
    const gap = (): number => paintHoop(-1)[1]!.floorDy;
    const before = { gap: gap(), buf: paintArena().buf };
    try {
      (c as { threeArc: number }).threeArc = 7.24;
      expect(same(paintArena().buf, before.buf)).toBe(false);
      (c as { hoopIn: number }).hoopIn = was.hoopIn + 0.5;
      expect(gap()).toBeCloseTo(before.gap, 9);
    } finally {
      (c as { threeArc: number }).threeArc = was.arc;
      (c as { hoopIn: number }).hoopIn = was.hoopIn;
    }
  });
});

describe('crowd and benches', () => {
  const map = arenaMap();
  const inMap = (x: number, y: number): boolean => x >= map.x && x <= map.x + map.w && y >= map.y && y <= map.y + map.h;

  it('seats are in the stands: inside the picture, off the court, fronts beyond the far lines and backs beyond the near', () => {
    const seats = arenaSeats();
    expect(seats.length).toBeGreaterThan(200);
    const { length, width } = HOOPS.court;
    for (const s of seats) {
      expect(inMap(s.x, s.y)).toBe(true);
      const f = worldToCourt(s.x, s.y);
      if (s.view === 'front') expect(f.x < 0 || f.y < 0, `front seat over ${f.x.toFixed(1)}, ${f.y.toFixed(1)}`).toBe(true);
      else expect(f.x > length || f.y > width, `back seat over ${f.x.toFixed(1)}, ${f.y.toFixed(1)}`).toBe(true);
    }
    expect(new Set(seats.map((s) => s.view)).size).toBe(2);
  });

  it('is the same crowd every time, farthest first, with fans of both sides and neither', () => {
    const fans = crowd();
    expect(crowd()).toEqual(fans);
    for (let i = 1; i < fans.length; i++) expect(fans[i]!.y).toBeGreaterThanOrEqual(fans[i - 1]!.y);
    expect(new Set(fans.map((f) => f.side))).toEqual(new Set(['home', 'away', null]));
    expect(standShirts().length).toBeGreaterThan(2);
  });

  it('a side\'s own fans get up when it scores and the other\'s do not; calm, nearly everyone sits', () => {
    const fans = crowd();
    const out = { frame: 0, lift: 0 } as Parameters<typeof fanPose>[3];
    const up = (side: 'home' | 'away', mood: Mood): number => {
      const mine = fans.filter((f) => f.side === side);
      let n = 0;
      for (const f of mine) for (let t = 0; t < 8; t++) if (fanPose(f, t, mood, out).lift > 0) n++;
      return n / (mine.length * 8);
    };
    for (const [side, other] of [['home', 'away'], ['away', 'home']] as const) {
      expect(up(side, side)).toBeGreaterThan(0.3);
      expect(up(side, side)).toBeGreaterThan(up(side, 'calm') * 3);
      expect(up(side, other)).toBeLessThan(up(side, side) / 3);
    }
  });

  it('a bench for each side with its coach, either side of the scorer\'s table, that gets up for its own basket', () => {
    const list = paintCourtside();
    expect(list.map((c) => c.name)).toEqual(['bench-home', 'coach-home', 'table', 'bench-away', 'coach-away']);
    const { width } = HOOPS.court;
    for (const c of list) {
      expect(c.buf.w).toBe(c.cellW * c.frames);
      expect(inMap(c.x, c.y)).toBe(true);
      expect(inMap(c.x + c.cellW, c.y + c.buf.h)).toBe(true);
      expect(opaqueIn(c.buf, 0, 0, c.cellW, c.buf.h), c.name).toBeGreaterThan(50);
      // Its foot is beyond the near sideline, so nobody on court is behind it.
      expect(worldToCourt(c.x + c.cellW / 2, c.y + c.buf.h).y).toBeGreaterThan(width);
    }
    for (const c of list.filter((k) => k.frames > 1)) {
      expect(c.frames).toBe(BENCH_FRAMES);
      const frame = (f: number): string => {
        let s = '';
        for (let y = 0; y < c.buf.h; y++) for (let x = 0; x < c.cellW; x++) s += `${rgb(c.buf, f * c.cellW + x, y)},`;
        return s;
      };
      expect(new Set([0, 1, 2].map(frame)).size).toBe(3);
    }
    expect(benchFrame('home', 'calm', 1)).toBe(0);
    expect(benchFrame('home', 'away', 1)).toBe(0);
    expect(new Set([0, 1].map((k) => benchFrame('home', 'home', k)))).toEqual(new Set([1, 2]));
  });
});

describe('sizes', () => {
  it('a standing player is between about one and a half and two and a half metres tall, and the rim well over his head', () => {
    expect(FIGURE_ART_PX / LIFT_PX).toBeGreaterThan(1.3);
    expect(FIGURE_ART_PX / LIFT_PX).toBeLessThan(2.6);
    expect(-rimOffset()).toBeGreaterThan(FIGURE_ART_PX * 1.4);
  });

  it('a ball arc is eased to stay in the window, keeping its order', () => {
    expect(keepInWindow(10, 100)).toBe(10);
    let last = 0;
    for (let h = 0; h < 400; h += 5) {
      const k = keepInWindow(h, 100);
      expect(k).toBeLessThanOrEqual(100);
      expect(k).toBeGreaterThanOrEqual(last);
      last = k;
    }
    expect(keepInWindow(50, -5)).toBe(0);
  });
});
