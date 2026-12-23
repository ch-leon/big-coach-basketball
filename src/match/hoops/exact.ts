// src/match/hoops/exact.ts — sine, cosine, e to a power and powers, worked out with
// +, −, × and ÷ alone. JavaScript fixes those four and Math.sqrt to the last bit, but it
// leaves Math.sin, exp, pow, hypot and the like to each browser, and Node and Safari
// differ in the last one. One bit is enough to turn a roll, and then a seed is another
// match on another device. The sim uses these instead (tests/match/hoops/exact.test.ts
// keeps the others out of it). Good to about 1e-12, which is far finer than it needs.

const HALF_PI = Math.PI / 2;

/** Sine and cosine of a small angle (up to π/4 either side of 0), from their series. */
function small(r: number): { s: number; c: number } {
  const q = r * r;
  const s = r * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - q / 156))))));
  const c = 1 - (q / 2) * (1 - (q / 12) * (1 - (q / 30) * (1 - (q / 56) * (1 - (q / 90) * (1 - (q / 132) * (1 - q / 182))))));
  return { s, c };
}

/** The sine and cosine of `a` radians (a few turns at most). */
export function sinCos(a: number): { sin: number; cos: number } {
  const k = Math.round(a / HALF_PI);
  const { s, c } = small(a - k * HALF_PI);
  switch (((k % 4) + 4) % 4) {
    case 0:
      return { sin: s, cos: c };
    case 1:
      return { sin: c, cos: -s };
    case 2:
      return { sin: -s, cos: -c };
    default:
      return { sin: -c, cos: s };
  }
}

/** 2 to a whole power. */
function two(k: number): number {
  let v = 1;
  const by = k < 0 ? 0.5 : 2;
  for (let i = Math.min(1100, Math.abs(k)); i > 0; i--) v *= by;
  return v;
}

/** e to the power `x`. */
export function exp(x: number): number {
  const k = Math.round(x / Math.LN2);
  const r = x - k * Math.LN2;
  let sum = 1;
  for (let n = 14; n > 0; n--) sum = 1 + (r / n) * sum;
  return sum * two(k);
}

/** The natural logarithm of `x`, which is over 0. */
export function ln(x: number): number {
  let m = x;
  let k = 0;
  for (; m > 1.5; k++) m /= 2;
  for (; m < 0.75; k--) m *= 2;
  const z = (m - 1) / (m + 1);
  const q = z * z;
  let sum = 0;
  for (let n = 21; n > 0; n -= 2) sum = 1 / n + q * sum;
  return 2 * z * sum + k * Math.LN2;
}

/** `x` to the power `p`, for `x` of 0 or more: multiplied out when `p` is a small whole number. */
export function pow(x: number, p: number): number {
  if (Number.isInteger(p) && p >= 0 && p <= 8) {
    let v = 1;
    for (let i = 0; i < p; i++) v *= x;
    return v;
  }
  return x > 0 ? exp(p * ln(x)) : 0;
}
