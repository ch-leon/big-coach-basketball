// tests/match/hoops/exact.test.ts — the sim's own sine, exp and powers are right, and nothing
// that decides a match uses a Math function browsers are free to round differently.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { exp, ln, pow, sinCos } from '../../../src/match/hoops/exact';
import { stripLineComments } from '../../qa/moduleSpecifiers';

const ROOT = fileURLToPath(new URL('../../../src/match/', import.meta.url));

describe('exact maths', () => {
  it('sine and cosine are right over a few turns', () => {
    for (let a = -9; a <= 9; a += 0.0137) {
      const { sin, cos } = sinCos(a);
      expect(Math.abs(sin - Math.sin(a))).toBeLessThan(1e-11);
      expect(Math.abs(cos - Math.cos(a))).toBeLessThan(1e-11);
    }
  });

  it('exp, ln and pow are right, at the ends too', () => {
    for (let x = -40; x <= 20; x += 0.173) expect(Math.abs(exp(x) / Math.exp(x) - 1)).toBeLessThan(1e-11);
    for (const x of [1e-6, 0.3, 0.75, 1, 1.5, 2, 97.3]) expect(Math.abs(ln(x) - Math.log(x))).toBeLessThan(1e-11);
    for (const p of [0, 1, 2, 3, 2.5, 0.5, 11]) for (const x of [0.02, 0.8, 1, 1.4]) expect(Math.abs(pow(x, p) / x ** p - 1)).toBeLessThan(1e-10);
    expect(pow(0, 2.5)).toBe(0);
    expect(pow(0, 0)).toBe(1);
    expect(exp(-2000)).toBe(0);
    expect(exp(0)).toBe(1);
  });
});

describe('the same seed on every device', () => {
  it('no sim file calls a Math function a browser may round its own way, or **', () => {
    const sim = [
      ...readdirSync(`${ROOT}hoops`).filter((f) => f.endsWith('.ts')).map((f) => `hoops/${f}`),
      ...readdirSync(`${ROOT}hoops/phases`).map((f) => `hoops/phases/${f}`),
      ...readdirSync(`${ROOT}hoops/plays`).map((f) => `hoops/plays/${f}`),
      // What turns a club into a match's sheets. quickFit.ts and quickBoxCheck.ts only measure, and minutes.ts only guesses for the Minutes screen.
      ...readdirSync(`${ROOT}club`).filter((f) => !['quickFit.ts', 'quickBoxCheck.ts', 'minutes.ts'].includes(f)).map((f) => `club/${f}`),
      // The shared code the basketball sim runs on. core/ball.ts is not: it has its own flights.
      ...['body', 'vec', 'engine'].map((f) => `core/${f}.ts`),
    ];
    expect(sim.length).toBeGreaterThan(30);
    const loose = /\bMath\.(?!abs\b|ceil\b|floor\b|imul\b|max\b|min\b|round\b|sign\b|sqrt\b|trunc\b|PI\b|LN2\b)\w+|\*\*/g;
    const found = sim.flatMap((f) => {
      const code = stripLineComments(readFileSync(ROOT + f, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
      return [...code.matchAll(loose)].map((m) => `${f}: ${m[0]}`);
    });
    expect(found).toEqual([]);
  });
});
