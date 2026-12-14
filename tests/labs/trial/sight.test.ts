import { describe, expect, it } from 'vitest';
import { inFront, overlap, reveal, soften, type Surface } from '../../../src/labs/art/trial/sight';

const player: Surface = { width: 44, height: 42, x: 500, y: 250, depth: 251, scaleX: 1, scaleY: 1,
  originX: 19 / 44, originY: 37 / 42, visible: true, flipX: false };
const ball = { x: 504, y: 236, depth: 250 };

describe('keeping the lab ball in sight', () => {
  it('leaves the owner and every surface behind it alone', () => {
    expect(inFront(player, { ...ball, depth: 251 })).toBeUndefined();
    expect(inFront(player, { ...ball, depth: 252 })).toBeUndefined();
    expect(inFront({ ...player, visible: false }, ball)).toBeUndefined();
    expect(inFront({ ...player, y: 300 }, ball)).toBeUndefined();
    expect(inFront({ ...player, x: 456 }, ball)).toBeUndefined();
  });

  it('locates only the nearer shirt, reversing the texture about its feet at either size', () => {
    for (const k of [1,2]) for (const flipX of [false,true]) {
      const s = { ...player, width:44*k, height:42*k, scaleX:1/k, scaleY:1/k, flipX, originX:(flipX?25:19)/44 };
      expect(inFront(s, ball)).toEqual({x:(flipX?15:23)*k, y:23*k, scale:k});
    }
  });

  it('lets both receiving hands show through a nearer shirt during the tuck', () => {
    const data = new Uint8ClampedArray(4 * 44 * 42).fill(255);
    const out = new Uint8ClampedArray(data.length);
    expect(soften(data, out, 44, inFront(player, { ...ball, gathering: true })!)).toBe(true);
    const alpha = (x: number) => out[(44 * 23 + x) * 4 + 3]!;
    expect(alpha(29)).toBeLessThan(180);
    expect(alpha(34)).toBe(255);
    expect(data.every(x => x === 255)).toBe(true);
  });

  it('softens a tiny local patch without moving the figure or changing its stored pixels', () => {
    const data = new Uint8ClampedArray(4*44*42);
    const original = data.slice();
    const out = new Uint8ClampedArray(data.length).fill(112);
    const reach=inFront(player, ball)!;
    expect(soften(data, out, 44, reach)).toBe(false);
    expect(out.every(x=>x===112)).toBe(true);
    data.fill(255);
    original.set(data);
    expect(soften(data, out, 44, reach)).toBe(true);
    expect(data.every((x,i)=>x===original[i])).toBe(true);
    const alpha=(x:number,y:number)=>out[(44*y+x)*4+3]!;
    expect(alpha(23,23)).toBeLessThan(20);
    expect(alpha(27,23)).toBeGreaterThan(20);
    expect(alpha(27,23)).toBeLessThan(255);
    expect(alpha(29,23)).toBe(255);
    expect(out.every((x,i)=>i%4===3||x===255)).toBe(true);
  });
});

describe('player visibility at the ruck', () => {
  it('leaves distant players, the holder and every shirt behind him unchanged', () => {
    expect(overlap(player, player)).toBeUndefined();
    expect(overlap(player, { ...player, depth: 260 })).toBeUndefined();
    expect(overlap(player, { ...player, depth: 250, x: player.x - 16 })).toBeUndefined();
    expect(overlap(player, { ...player, depth: 250, y: player.y - 9 })).toBeUndefined();
    expect(overlap(player, { ...player, depth: 250, visible: false })).toBeUndefined();
  });

  it('reveals exactly the occupied pixels in either direction and resolution', () => {
    for (const k of [1, 2]) for (const nearLeft of [true, false]) for (const farLeft of [true, false]) {
      const w = 44 * k, h = 42 * k;
      const shirt = (flipX: boolean) => ({ ...player, width: w, height: h, scaleX: 1 / k, scaleY: 1 / k,
        originX: (flipX ? 25 : 19) / 44, flipX });
      const near = shirt(nearLeft), far = { ...shirt(farLeft), depth: 250, x: 496, y: 244 };
      const at = overlap(near, far)!;
      const first = new Uint8ClampedArray(w * h * 4).fill(255);
      const back = new Uint8ClampedArray(first.length), out = new Uint8ClampedArray(first.length);
      const alpha = (x: number, y: number, left: boolean) => (y * w + (left ? w - 1 - x : x)) * 4 + 3;
      // One opaque pixel and a translucent edge above and to the right of both studs.
      back[alpha((farLeft ? 25 : 19) * k + 6 * k, 28 * k, farLeft)] = 255;
      back[alpha((farLeft ? 25 : 19) * k + 7 * k, 28 * k, farLeft)] = 128;
      expect(reveal(first, out, w, back, at)).toBe(true);
      expect(out[alpha((nearLeft ? 25 : 19) * k + 2 * k, 22 * k, nearLeft)]).toBe(0);
      expect(out[alpha((nearLeft ? 25 : 19) * k + 3 * k, 22 * k, nearLeft)]).toBe(127);
      expect(out.filter(v => v !== 255)).toHaveLength(2);
      expect(first.every(v => v === 255)).toBe(true);
      expect(overlap(near, far)).toEqual(at);
    }
  });
});
