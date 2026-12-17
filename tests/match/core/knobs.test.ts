// tests/match/core/knobs.test.ts — the knob registry over a small table that is
// not rugby league (#1597): list, check, apply and restore, a sparse path the
// sport lets it create, and a bad set refused before anything changes.
import { describe, it, expect } from 'vitest';
import { knobRegistry } from '../../../src/match/core/knobs';

function court() {
  const tables = {
    shot: { three: 0.35, rim: 0.6, foul: { rate: 0.1 } },
    pace: { possessions: 98 },
    plays: { pickAndRoll: { weight: 2 } } as Record<string, Record<string, number>>,
  };
  // Only a play's weights may be created: plays.<name>.weight.
  const creatable = (parts: readonly string[]): boolean =>
    parts.length === 3 && parts[0] === 'plays' && parts[2] === 'weight';
  return { tables, reg: knobRegistry(tables, { creatable, hint: 'see the list' }) };
}

describe('knobRegistry', () => {
  it('lists every numeric knob by path in table order', () => {
    const { reg } = court();
    expect(reg.list()).toEqual([
      { path: 'shot.three', value: 0.35 },
      { path: 'shot.rim', value: 0.6 },
      { path: 'shot.foul.rate', value: 0.1 },
      { path: 'pace.possessions', value: 98 },
      { path: 'plays.pickAndRoll.weight', value: 2 },
    ]);
  });

  it('checks paths and values, one line each', () => {
    const { reg } = court();
    expect(reg.check({ 'shot.three': 0.4, 'plays.isolation.weight': 1 })).toEqual([]);
    expect(
      reg.check({
        'shot.dunk': 1,
        shot: 1,
        'shot.three.x': 1,
        'pace.possessions': Number.NaN,
        'plays.isolation.speed': 1,
      }),
    ).toEqual([
      'shot.dunk: no such knob (see the list)',
      'shot: no such knob (see the list)',
      'shot.three.x: no such knob (see the list)',
      'pace.possessions: value must be a number',
      'plays.isolation.speed: no such knob (see the list)',
    ]);
    expect(knobRegistry({ a: 1 }).check({ b: 1 })).toEqual(['b: no such knob']);
  });

  it('applies overrides and restores them exactly', () => {
    const { tables, reg } = court();
    const restore = reg.apply({ 'shot.three': 0.5, 'shot.foul.rate': 0.2 });
    expect(tables.shot.three).toBe(0.5);
    expect(tables.shot.foul.rate).toBe(0.2);
    restore();
    expect(tables.shot).toEqual({ three: 0.35, rim: 0.6, foul: { rate: 0.1 } });
  });

  it('creates a sparse path and removes it on restore', () => {
    const { tables, reg } = court();
    const restore = reg.apply({ 'plays.isolation.weight': 3, 'plays.pickAndRoll.weight': 4 });
    expect(tables.plays).toEqual({ pickAndRoll: { weight: 4 }, isolation: { weight: 3 } });
    expect(reg.list().map((k) => k.path)).toContain('plays.isolation.weight');
    restore();
    expect(tables.plays).toEqual({ pickAndRoll: { weight: 2 } });
    expect('isolation' in tables.plays).toBe(false);
  });

  it('throws before changing anything when one path is bad', () => {
    const { tables, reg } = court();
    const before = JSON.stringify(tables);
    expect(() => reg.apply({ 'shot.three': 0.9, 'shot.dunk': 1 })).toThrow(
      'Bad tuning:\n  shot.dunk: no such knob (see the list)',
    );
    expect(JSON.stringify(tables)).toBe(before);
  });
});
