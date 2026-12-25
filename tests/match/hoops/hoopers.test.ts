// tests/match/hoops/hoopers.test.ts — the basketball players drawn with the rugby match's
// chibi painters: who looks like whom, every frame of every action in every view, the
// ball in the hands, the number reading forwards both ways, and the bounded store.
// Whether they look right is for the review page (src/match/hoops/view/review.html).
import { describe, expect, it, vi } from 'vitest';
import { PixelBuffer } from '../../../src/art/pixel';
import { CUTS as FINER, cutOf, EYES, NOSES } from '../../../src/art/prototype/details';
import { FIGURE_ART_PX } from '../../../src/match/hoops/view/layout';
import { labSides } from '../../../src/match/hoops/sheets';
import { BALL_CELL, BALL_TURNS, FRAME_H, FRAME_W, hooperAnchors, ORIGIN_X, ORIGIN_Y, paintBasketball, paintHooper, type Hooper } from '../../../src/match/hoops/view/art/hooper/body';
import { CUTS, hooperLook, hooperTeam } from '../../../src/match/hoops/view/art/hooper/cast';
import { HooperFrames, pictureKey } from '../../../src/match/hoops/view/art/hooper/frames';
import { dunking, FRAMES, GATHERED, holding, reel, RELEASED, VIEWS, type HooperPicture, type HoopsAnim } from '../../../src/match/hoops/view/art/hooper/picture';
import { bounce } from '../../../src/match/hoops/view/art/hooper/poses';
import type { Identity } from '../../../src/match/hoops/view/art/look';

// Two of these paint about a thousand frames each: room for a slow or busy machine.
vi.setConfig({ testTimeout: 60_000 });

const ANIMS = Object.keys(FRAMES) as HoopsAnim[];
const five = (side: 'home' | 'away'): Identity[] => {
  const team = labSides('red', 'blue')[side];
  return team.players.map((p, i) => ({ ...p, side, rosterKey: `${team.id}/${i}` }));
};
const home = hooperTeam(five('home'));
const away = hooperTeam(five('away'));

const picture = (anim: HoopsAnim, frame: number, more: Partial<HooperPicture> = {}): HooperPicture => ({ anim, frame, view: 'front', left: false, moving: false, ball: true, ...more });
const alphaAt = (b: PixelBuffer, x: number, y: number): number => b.data[(y * b.w + x) * 4 + 3]!;
const rgb = (b: PixelBuffer, x: number, y: number): number => {
  const i = (y * b.w + x) * 4;
  return (b.data[i]! << 16) | (b.data[i + 1]! << 8) | b.data[i + 2]!;
};
const same = (a: PixelBuffer, b: PixelBuffer): boolean => Buffer.compare(Buffer.from(a.data.buffer), Buffer.from(b.data.buffer)) === 0;
/** The opaque pixels' bounds. */
function bounds(b: PixelBuffer): { left: number; right: number; top: number; bottom: number; n: number } {
  const o = { left: b.w, right: -1, top: b.h, bottom: -1, n: 0 };
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++)
      if (alphaAt(b, x, y)) {
        o.left = Math.min(o.left, x);
        o.right = Math.max(o.right, x);
        o.top = Math.min(o.top, y);
        o.bottom = Math.max(o.bottom, y);
        o.n++;
      }
  return o;
}
/** Is this the ball's leather: strongly orange, unlike any skin? */
const leather = (c: number): boolean => [0xb84d18, 0xe8761f, 0xfb9a3c].includes(c);

describe('who they are', () => {
  it('the same player always looks the same, and no two on a side share a cut', () => {
    for (const side of ['home', 'away'] as const) {
      const ids = five(side);
      expect(hooperTeam(ids)).toEqual(hooperTeam(ids.map((p) => ({ ...p }))));
      expect(new Set(hooperTeam(ids).map((h) => h.look.head)).size).toBe(5);
    }
    const twins = hooperTeam(Array.from({ length: 5 }, () => ({ side: 'home' as const, name: 'Twin', num: 4, pos: 'SG' as const })));
    expect(new Set(twins.map((h) => h.look.head)).size).toBe(5);
  });

  it('every cut and skin turns up, and nobody wears a scrum cap', () => {
    const many = Array.from({ length: 300 }, (_, i) => hooperLook({ side: 'away', rosterKey: `demo/${i}`, name: `Player ${i}`, num: i % 99, pos: 'SF' }));
    expect(new Set(many.map((l) => l.head)).size).toBe(CUTS.length);
    expect(new Set(many.map((l) => l.skin)).size).toBe(5);
    expect(many.some((l) => l.head === 'headgear')).toBe(false);
  });

  it('the rugby game\'s finer faces and cuts all turn up, but for a scrummager\'s ear', () => {
    const many = Array.from({ length: 1500 }, (_, i) => hooperLook({ side: i % 2 ? 'home' : 'away', rosterKey: `demo/${i}`, name: `Player ${i}`, num: i % 99, pos: 'SF' }));
    const seen = <T>(of: (l: (typeof many)[number]) => T | undefined): Set<T> => new Set(many.map(of).filter((v) => v !== undefined));
    expect(seen((l) => l.cut)).toEqual(new Set(Object.values(FINER).flat()));
    expect(seen((l) => l.eyes)).toEqual(new Set(EYES));
    expect(seen((l) => l.nose)).toEqual(new Set(NOSES));
    expect(seen((l) => l.whiskers)).toEqual(new Set(['goatee', 'chops', 'handlebar']));
    expect(seen((l) => l.mark)).toEqual(new Set(['freckles', 'scar', 'gap']));
    expect(many.some((l) => l.capPanel !== undefined || l.capHair !== undefined)).toBe(false);
    // Plain cuts are still about, and a finer one belongs to the haircut he ended up with.
    expect(many.some((l) => l.cut === undefined && l.head === 'short')).toBe(true);
    const twins = hooperTeam(Array.from({ length: 5 }, (_, k) => ({ side: 'home' as const, name: 'Twin', num: 4, pos: k ? ('SG' as const) : ('C' as const) })));
    for (const { look } of twins) expect(cutOf(look)).toBe(look.cut);
  });

  it('every cut fits the frame on the tallest man, reaching up and running', () => {
    const tallest = new Map<string, Hooper>();
    for (let i = 0; i < 1500; i++) {
      const h = hooperTeam([{ side: 'home', rosterKey: `demo/${i}`, name: `Player ${i}`, num: 8, pos: 'C', heightCm: 216 }])[0]!;
      if (h.look.stature === 6) tallest.set(`${h.look.head}/${h.look.cut ?? 'plain'}`, h);
    }
    expect(tallest.size).toBe(CUTS.length + Object.values(FINER).flat().length);
    for (const [name, h] of tallest)
      for (const [anim, frame] of [['idle', 0], ['dunk', 3], ['rebound', 3], ['contest', 3], ['run', 4], ['celebrate', 4]] as const)
        for (const view of VIEWS) {
          const b = bounds(paintHooper(h, picture(anim, frame, { view })));
          expect(Math.min(b.left, b.top, FRAME_W - 1 - b.right, FRAME_H - 1 - b.bottom), `${name} ${anim} ${view}`).toBeGreaterThan(0);
        }
  });

  it('a cut that leaves no room for a headband never gets one, even when it was handed on', () => {
    let moved = 0;
    for (let i = 0; i < 400; i++) {
      const ids = Array.from({ length: 5 }, (_, k) => ({ side: 'home' as const, rosterKey: `demo/${i}/${k}`, name: `Player ${i}-${k}`, num: k, pos: 'SF' as const }));
      hooperTeam(ids).forEach((h, k) => {
        if (h.look.head !== hooperLook(ids[k]!).head) moved++;
        if (['headband', 'curls', 'ponytail'].includes(h.look.head!)) expect(h.look.headwear, ids[k]!.name).toBeUndefined();
        expect(h.look.hairTie !== undefined, ids[k]!.name).toBe(h.look.head === 'braids' || h.look.head === 'ponytail');
      });
    }
    expect(moved).toBeGreaterThan(200);
  });

  it('207 cm stands taller than 198 cm, and 198 cm taller than 186 cm', () => {
    const tall = (h: Hooper): number => {
      const { headwear: _off, ...look } = h.look;
      const b = bounds(paintHooper({ ...h, look: { ...look, head: 'bald' } }, picture('idle', 0)));
      return b.bottom - b.top;
    };
    for (const which of ['home', 'away'] as const) {
      const side = hooperTeam(five(which).map((p, i) => ({ ...p, heightCm: [186, 191, 198, 202, 207][i]! })));
      expect(tall(side[4]!)).toBeGreaterThan(tall(side[2]!));
      expect(tall(side[2]!)).toBeGreaterThan(tall(side[0]!));
      // The size the camera and the pop-ups are set for (two painted pixels to a world px).
      for (const h of side) expect(Math.abs(tall(h) / 2 - FIGURE_ART_PX)).toBeLessThanOrEqual(4);
    }
  });
});

describe('every frame', () => {
  const bodies = [home[0]!, home[2]!, away[4]!];

  it('fits its cell, is itself every time, and stands on the floor when his feet are down', () => {
    for (const h of bodies)
      for (const anim of ANIMS)
        for (const view of VIEWS)
          for (const moving of anim === 'dribble' || anim === 'defend' ? [false, true] : [false])
            for (let f = 0; f < FRAMES[anim]; f++) {
              const p = picture(anim, f, { view, moving });
              const b = bounds(paintHooper(h, p));
              const name = `${h.number} ${pictureKey(p)}`;
              // Nothing touches the edge, so nothing was cut off.
              expect(b.left, name).toBeGreaterThan(0);
              expect(b.right, name).toBeLessThan(FRAME_W - 1);
              expect(b.top, name).toBeGreaterThan(0);
              expect(b.bottom, name).toBeLessThan(FRAME_H - 1);
              expect(b.n, name).toBeGreaterThan(1200);
              if (['idle', 'hold', 'defend'].includes(anim) || (anim === 'dribble' && !moving)) {
                expect(Math.abs(b.bottom - ORIGIN_Y), name).toBeLessThanOrEqual(1);
              }
            }
    const p = picture('dunk', 3);
    expect(same(paintHooper(bodies[2]!, p), paintHooper(bodies[2]!, p))).toBe(true);
  });

  it('moves: no action holds one drawing for two frames running', () => {
    for (const anim of ANIMS)
      for (const view of VIEWS) {
        let still = 0;
        for (let f = 1; f < FRAMES[anim]; f++) if (same(paintHooper(home[2]!, picture(anim, f, { view })), paintHooper(home[2]!, picture(anim, f - 1, { view })))) still++;
        // A standing dribble waits with the ball in the hand for a beat.
        expect(still, `${anim} ${view}`).toBeLessThanOrEqual(anim === 'dribble' ? 1 : 0);
      }
  });

  it('facing left is the mirror of facing right, except that the number still reads forwards', () => {
    for (const view of VIEWS) {
      const right = paintHooper(home[2]!, picture('idle', 0, { view }));
      const left = paintHooper(home[2]!, picture('idle', 0, { view, left: true }));
      let changed = 0;
      for (let y = 0; y < FRAME_H; y++)
        for (let x = 0; x < FRAME_W; x++) {
          expect(alphaAt(left, x, y)).toBe(alphaAt(right, FRAME_W - 1 - x, y));
          if (rgb(left, x, y) !== rgb(right, FRAME_W - 1 - x, y)) {
            changed++;
            // Only on the shirt.
            expect(y).toBeGreaterThan(ORIGIN_Y - 48);
            expect(y).toBeLessThan(ORIGIN_Y - 24);
          }
        }
      expect(changed, view).toBeGreaterThan(8);
    }
  });

  it('the two sides are apart in colour from every view', () => {
    // The same man in each kit: whatever differs is the kit, and it differs by a lot.
    for (const view of VIEWS) {
      const p = picture('idle', 0, { view });
      const [h, a] = [paintHooper(home[2]!, p), paintHooper({ ...home[2]!, strip: away[2]!.strip }, p)];
      let [kit, far] = [0, 0];
      for (let y = 0; y < FRAME_H; y++)
        for (let x = 0; x < FRAME_W; x++) {
          expect(alphaAt(a, x, y)).toBe(alphaAt(h, x, y));
          const [c, d] = [rgb(h, x, y), rgb(a, x, y)];
          if (!alphaAt(h, x, y) || c === d) continue;
          kit++;
          if (Math.hypot((c >> 16) - (d >> 16), ((c >> 8) & 255) - ((d >> 8) & 255), (c & 255) - (d & 255)) > 100) far++;
        }
      expect(kit, view).toBeGreaterThan(250);
      expect(far / kit, view).toBeGreaterThan(0.6);
    }
  });
});

describe('a shirt number', () => {
  const CREAM = 0xfff9df;
  /** The chest from the straps to the waistband on a man in this singlet: its pixels in the shirt's own colour, and in cream. */
  const chest = (jersey: number, view: HooperPicture['view'], number: number | ''): { own: number; cream: number } => {
    const { strip } = home[2]!;
    const h = { ...home[2]!, number: (number || ' ') as number, strip: { ...strip, kit: { ...strip.kit, jersey, jerseyShade: jersey, jerseyLight: jersey, trim: 0x222222 } } };
    const b = paintHooper(h, picture('idle', 0, { view, ball: false }));
    const out = { own: 0, cream: 0 };
    for (let y = ORIGIN_Y - 48; y < ORIGIN_Y - 28; y++)
      for (let x = 0; x < FRAME_W; x++) {
        if (!alphaAt(b, x, y)) continue;
        if (rgb(b, x, y) === jersey) out.own++;
        if (rgb(b, x, y) === CREAM) out.cream++;
      }
    return out;
  };
  /** How much of the shirt's colour is left on the chest with this number on it. */
  const share = (jersey: number, view: HooperPicture['view'], number: number): number => chest(jersey, view, number).own / chest(jersey, view, '').own;

  it('leaves a light singlet its own colour, two digits and all, from every side', () => {
    for (const jersey of [0xffd447, 0xf3efe6, 0xff8a1f]) for (const view of VIEWS) {
      const at = `${jersey.toString(16)} ${view}`;
      expect(share(jersey, view, 48), at).toBeGreaterThan(0.6);
      expect(share(jersey, view, 48), `${at}: the number is there`).toBeLessThan(0.95);
      expect(chest(jersey, view, 48).cream, at).toBe(0);
    }
  });

  it('stays cream on a dark backing on a dark singlet', () => {
    for (const jersey of [0x1c2f5c, 0xc62828]) for (const view of VIEWS) {
      const at = `${jersey.toString(16)} ${view}`;
      expect(chest(jersey, view, 48).cream, at).toBeGreaterThan(20);
      expect(share(jersey, view, 48), at).toBeLessThan(0.6);
    }
  });
});

describe('the ball', () => {
  it('is in his hands, where the anchor says, in every frame he has it', () => {
    let held = 0;
    for (const h of [home[0]!, away[4]!])
      for (const anim of ANIMS)
        for (const view of VIEWS)
          for (const left of [false, true])
            for (let f = 0; f < FRAMES[anim]; f++) {
              const p = picture(anim, f, { view, left });
              if (!holding(p)) continue;
              held++;
              const at = hooperAnchors(h.look, p);
              const b = paintHooper(h, p);
              let seen = 0;
              for (let y = -8; y < 8; y++)
                for (let x = -8; x < 8; x++) if (leather(rgb(b, Math.round(ORIGIN_X + at.ball.x) + x, Math.round(ORIGIN_Y + at.ball.y) + y))) seen++;
              const name = `${h.number} ${pictureKey(p)}`;
              // (Going up to dunk with his back to us, some of it is behind his head.)
              expect(seen, name).toBeGreaterThan(dunking(anim) ? 8 : 24);
              // A hand on it, except while a dribble is on its way to the floor and back.
              const reach = Math.min(...[at.nearHand, at.farHand].map((q) => Math.hypot(q.x - at.ball.x, q.y - at.ball.y)));
              if (anim !== 'dribble' || bounce(f) === 0) expect(reach, name).toBeLessThan(11);
            }
    expect(held).toBeGreaterThan(200);
  });

  it('is gone from the hands once released, or when he never had it', () => {
    for (const anim of ['pass', 'jumpShot', 'layup', 'dunk'] as const) {
      expect(holding(picture(anim, RELEASED[anim]! - 1))).toBe(true);
      expect(holding(picture(anim, RELEASED[anim]!))).toBe(false);
      expect(holding(picture(anim, 0, { ball: false }))).toBe(false);
    }
    expect(holding(picture('rebound', GATHERED.rebound! - 1))).toBe(false);
    expect(holding(picture('rebound', GATHERED.rebound!))).toBe(true);
    for (const anim of ['idle', 'run', 'defend', 'contest', 'steal', 'celebrate'] as const) expect(holding(picture(anim, 0))).toBe(false);
  });

  it('a dribble goes from the hand to the floor and back once in the twelve beats', () => {
    const beats = Array.from({ length: 12 }, (_, i) => bounce(i));
    expect(beats[0]).toBe(0);
    expect(Math.max(...beats)).toBeGreaterThan(0.9);
    const low = beats.indexOf(Math.max(...beats));
    for (let i = 1; i <= low; i++) expect(beats[i]!).toBeGreaterThanOrEqual(beats[i - 1]!);
    for (let i = low + 1; i < 12; i++) expect(beats[i]!).toBeLessThan(beats[i - 1]!);
    // On the floor its lowest edge is at his soles.
    const at = hooperAnchors(home[0]!.look, picture('dribble', low));
    expect(at.ball.y).toBeGreaterThan(-11);
    expect(at.ball.y).toBeLessThan(-5);
  });

  it('loose, it is the same ball, turning', () => {
    const strip = paintBasketball();
    expect([strip.w, strip.h]).toEqual([BALL_CELL * BALL_TURNS, BALL_CELL]);
    const cells = Array.from({ length: BALL_TURNS }, (_, i) => {
      const c = new PixelBuffer(BALL_CELL, BALL_CELL);
      c.blit(strip, -i * BALL_CELL, 0);
      const b = bounds(c);
      expect(b.right - b.left).toBe(b.bottom - b.top);
      expect(b.left).toBeGreaterThan(0);
      return Buffer.from(c.data).toString('base64');
    });
    expect(new Set(cells).size).toBe(BALL_TURNS);
  });
});

describe('the store', () => {
  const out = new PixelBuffer(FRAME_W, FRAME_H);

  it('paints a frame once, when it is first asked for, and gives back the same pixels', () => {
    const frames = new HooperFrames();
    expect(frames.stats()).toMatchObject({ painted: 0, kept: 0 });
    for (const p of [picture('run', 3), picture('dunk', 4, { view: 'side', left: true }), picture('idle', 0, { blink: true })]) {
      const fresh = paintHooper(home[1]!, p, { blink: !!p.blink });
      frames.read(home[1]!, p, out);
      expect(same(out, fresh)).toBe(true);
      const n = frames.painted;
      out.data.fill(9);
      frames.read(home[1]!, p, out);
      expect(same(out, fresh)).toBe(true);
      expect(frames.painted).toBe(n);
    }
  });

  it('stays inside its limits however much is asked of it', () => {
    const frames = new HooperFrames({ frames: 20, bytes: 60_000, heads: 4 });
    for (const h of home) for (let f = 0; f < 12; f++) frames.read(h, picture('run', f), out);
    const s = frames.stats();
    expect(s.kept).toBeLessThanOrEqual(20);
    expect(s.bytes).toBeLessThanOrEqual(60_000);
    expect(s.heads).toBeLessThanOrEqual(4);
    expect(s.evicted).toBeGreaterThan(0);
  });

  it('keys by what is painted: the same look and kit share, anything else does not', () => {
    const frames = new HooperFrames();
    const p = picture('idle', 0);
    expect(frames.key(home[0]!, p)).toBe(frames.key({ ...home[0]! }, p));
    expect(frames.key(home[0]!, p)).not.toBe(frames.key(home[1]!, p));
    expect(frames.key(home[0]!, p)).not.toBe(frames.key({ ...home[0]!, number: 99 }, p));
    // Moving, holding the ball and blinking each change the drawing, so each changes the key.
    const differs = (a: HooperPicture, b: HooperPicture): void => {
      expect(pictureKey(a)).not.toBe(pictureKey(b));
      for (const x of [a, b]) {
        frames.read(home[0]!, x, out);
        expect(same(out, paintHooper(home[0]!, x, { blink: !!x.blink }))).toBe(true);
      }
    };
    for (const view of VIEWS) {
      differs(picture('dribble', 3, { view }), picture('dribble', 3, { view, moving: true }));
      differs(picture('defend', 3, { view }), picture('defend', 3, { view, moving: true }));
      differs(picture('dunk', 2, { view }), picture('dunk', 2, { view, ball: false }));
    }
    differs(p, picture('idle', 0, { blink: true }));
    // A loop wraps, a play-through holds its last frame.
    expect(pictureKey(picture('run', 14))).toBe(pictureKey(picture('run', 2)));
    expect(reel('dunk', 40)).toBe(FRAMES.dunk - 1);
    const keys = new Set(ANIMS.flatMap((anim) => VIEWS.flatMap((view) => [false, true].flatMap((left) => Array.from({ length: FRAMES[anim] }, (_, f) => pictureKey(picture(anim, f, { view, left })))))));
    expect(keys.size).toBe(6 * ANIMS.reduce((n, a) => n + FRAMES[a], 0));
  });
});
