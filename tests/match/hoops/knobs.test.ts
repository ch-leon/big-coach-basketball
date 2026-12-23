// tests/match/hoops/knobs.test.ts — every basketball knob is registered by name and listed in
// docs/specs/basketball-tuning.md; overrides check, apply and put back.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyHoops, checkHoops, HOOPS, listHoops } from '../../../src/match/hoops/knobs';

const DOC = readFileSync(new URL('../../../docs/specs/basketball-tuning.md', import.meta.url), 'utf8');

describe('hoops knobs', () => {
  it('lists every number by path, each in the tuning reference with its value', () => {
    const knobs = listHoops();
    expect(knobs.length).toBeGreaterThan(100);
    const missing = knobs.filter((k) => !DOC.includes(`\`${k.path}\` | ${k.value} |`));
    expect(missing.map((k) => `${k.path} = ${k.value}`)).toEqual([]);
  });

  it('checks names and values, applies and restores', () => {
    expect(checkHoops({ 'shot.three': 40 })).toEqual([]);
    expect(checkHoops({ 'shot.nope': 1 })[0]).toMatch(/no such knob/);
    const was = HOOPS.shot.three;
    const undo = applyHoops({ 'shot.three': was - 5, 'rebound.offence': 30 });
    expect(HOOPS.shot.three).toBe(was - 5);
    undo();
    expect(HOOPS.shot.three).toBe(was);
    expect(HOOPS.rebound.offence).toBe(26);
  });
});
