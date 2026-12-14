import { describe, expect, it } from 'vitest';
import { inFront, soften, type Surface } from '../../../src/labs/art/trial/sight';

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
