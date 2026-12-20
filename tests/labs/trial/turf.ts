import { expect } from 'vitest';

/** A planted boot steps on a 2 px grid: through one contact it stays within 1 px of its turf point. */
export function expectSameTurf(marks: readonly (readonly number[])[]) {
  for (const axis of [0, 1]) {
    const at = marks.map(mark => mark[axis]!);
    expect(Math.max(...at) - Math.min(...at), `axis ${axis}: ${at.join(' ')}`).toBeLessThanOrEqual(2);
  }
}
