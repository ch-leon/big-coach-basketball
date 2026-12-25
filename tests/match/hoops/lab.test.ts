// tests/match/hoops/lab.test.ts — the basketball lab's controller on a hoops sim: play,
// step, seek, reseed, and the `#hooplab` hash and Flag code round trip.
import { describe, expect, it } from 'vitest';
import { decodeFlag } from '../../../src/match/core/flag';
import { replayTo } from '../../../src/match/core/engine';
import { HoopLabController, hoopLabHash, isHoopLabHash, labMatch, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';
import { hoopsFactory } from '../../../src/match/hoops/sim';

const at = (seed: number, tick: number, home = 'red', away = 'blue') => {
  const t = labMatch(home, away);
  return replayTo(hoopsFactory(t.home, t.away), seed, tick);
};

describe('hoops lab controller', () => {
  it('plays, pauses and steps', () => {
    const c = new HoopLabController(parseHoopLabHash('#hooplab?seed=4'));
    c.play();
    c.update(1000);
    expect(c.tick).toBe(20);
    c.pause();
    c.update(1000);
    expect(c.tick).toBe(20);
    c.step();
    expect(c.tick).toBe(21);
    expect(c.runner.cur).toEqual(at(4, 21));
    c.setSpeed(4);
    c.play();
    c.update(500);
    expect(c.tick).toBe(61);
  });

  it('seeks backwards and forwards to the same pictures, and reseeds from tick 0', () => {
    const c = new HoopLabController(parseHoopLabHash('#hooplab?seed=4'));
    c.seek(400);
    expect(c.runner.cur).toEqual(at(4, 400));
    c.seek(120);
    expect(c.runner.cur).toEqual(at(4, 120));
    expect(c.runner.history.length).toBeGreaterThan(0);
    c.reseed(9);
    expect(c.tick).toBe(0);
    expect(c.params.seed).toBe(9);
    c.seek(300);
    expect(c.runner.cur).toEqual(at(9, 300));
    expect(c.feed(3).length).toBeGreaterThan(0);
  });

  it('reads and writes the hash in the rugby league lab shape', () => {
    expect(isHoopLabHash('#hooplab')).toBe(true);
    expect(isHoopLabHash('#hooplab?seed=3')).toBe(true);
    expect(isHoopLabHash('#lab?seed=3')).toBe(false);
    const p = parseHoopLabHash('#hooplab?seed=7&home=red&away=blue72&tick=120&knobs=shot.three:40');
    expect(p).toMatchObject({ seed: 7, home: 'red', away: 'blue72', tick: 120, knobs: { 'shot.three': 40 } });
    expect(parseHoopLabHash(hoopLabHash(p))).toEqual(p);
    const c = new HoopLabController(p);
    expect(c.tick).toBe(120);
    expect(c.runner.cur).toEqual(at(7, 120, 'red', 'blue72'));
    expect(c.hash(true)).toBe('#hooplab?seed=7&home=red&away=blue72&tick=120&knobs=shot.three%3A40');
    expect(c.hash()).toBe('#hooplab?seed=7&home=red&away=blue72&knobs=shot.three%3A40');
  });

  it('the address it writes on opening keeps the loaded tick, as the rugby league lab does', () => {
    const c = new HoopLabController(parseHoopLabHash('#hooplab?seed=7&tick=120'));
    expect(c.tick).toBe(120);
    expect(c.address()).toBe('#hooplab?seed=7&home=red&away=blue&tick=120');
    // Copied while paused there, it reopens on the same picture.
    const again = new HoopLabController(parseHoopLabHash(c.address()));
    expect(again.runner.cur).toEqual(c.runner.cur);
    // A Flag code becomes its seed, teams and tick.
    const flagged = new HoopLabController(parseHoopLabHash(`#hooplab?flag=${encodeURIComponent(c.flag(''))}`));
    expect(flagged.address()).toBe('#hooplab?seed=7&home=red&away=blue&tick=120');
    expect(new HoopLabController(parseHoopLabHash('#hooplab?seed=7')).address()).toBe('#hooplab?seed=7&home=red&away=blue');
  });

  it('a Flag code rebuilds the same moment, teams and rating included', () => {
    const c = new HoopLabController(parseHoopLabHash('#hooplab?seed=13&away=blue72'));
    c.seek(333);
    const code = c.flag('who had it?');
    expect(decodeFlag(code)).toMatchObject({ seed: 13, tick: 333, home: 'red', away: 'blue72', note: 'who had it?' });
    const back = new HoopLabController(parseHoopLabHash(`#hooplab?flag=${encodeURIComponent(code)}`));
    expect(back.params.note).toBe('who had it?');
    expect(back.runner.cur).toEqual(c.runner.cur);
  });

  it('keeps the calls: a Flag, an address and a wind back replay them, and a call made earlier drops the later ones', () => {
    const c = new HoopLabController(parseHoopLabHash('#hooplab?seed=13'));
    c.seek(1500);
    c.make({ call: 'timeout', plan: { offence: 'inside' }, five: [5, 1, 2, 3, 4] });
    c.seek(4000);
    c.make({ call: 'double', man: c.runner.cur.players[7]!.man });
    c.seek(4400);
    const seen = c.runner.cur;
    expect(c.runner.history.map((e) => e.kind)).toEqual(expect.arrayContaining(['timeout', 'call']));
    for (const back of [c.flag('see; this'), c.hash(true)]) {
      const again = new HoopLabController(parseHoopLabHash(back.startsWith('#') ? back : `#hooplab?flag=${encodeURIComponent(back)}`));
      expect(again.runner.cur).toEqual(seen);
      if (!back.startsWith('#')) expect(again.params.note).toBe('see; this');
    }
    c.seek(2000);
    c.make({ call: 'pace' });
    c.seek(4400);
    expect(c.runner.history.filter((e) => e.kind === 'call').map((e) => e.detail)).toEqual(['pace']);
    c.reseed(13);
    c.seek(4400);
    expect(c.runner.history.some((e) => e.kind === 'call' || e.kind === 'timeout')).toBe(false);
  });
});
