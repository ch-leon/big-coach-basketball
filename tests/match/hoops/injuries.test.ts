// tests/match/hoops/injuries.test.ts — men getting hurt and changes of plan at the breaks (spec §13).
import { describe, expect, it } from 'vitest';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides, type HoopsTeamSheet } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';

const { home: RED, away: BLUE } = labSides('red', 'blue');
/** `sheet` with a chance of being hurt for every man, or for the one at `place`. */
const risky = (sheet: HoopsTeamSheet, injury: number, place?: number): HoopsTeamSheet => {
  const at = (p: HoopsTeamSheet['players'][number], i: number): typeof p => (place === undefined || i === place ? { ...p, injury } : p);
  return { ...sheet, players: sheet.players.map(at), bench: sheet.bench.map((p, i) => at(p, i + 5)) };
};

describe('getting hurt', () => {
  it('nobody is hurt without a chance of it, and a chance of none changes nothing', () => {
    for (const seed of [1, 2, 3]) {
      const plain = runMatch(RED, BLUE, { seed });
      expect(plain.injuries).toEqual([]);
      expect(runMatch(risky(RED, 0), BLUE, { seed })).toEqual(plain);
    }
  }, 60_000);

  it('he limps, is replaced at the next whistle, never comes back, and the result names him', () => {
    let seen = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const sim = new HoopsSim(risky(RED, 1, 2), BLUE, seed);
      let hurtAt: number | null = null, offAt: number | null = null;
      while (!sim.finished) {
        sim.step();
        const him = sim.state.men[2]!;
        const on = sim.state.players.some((p) => p.man === him);
        if (him.hurt) hurtAt ??= sim.tick;
        if (hurtAt !== null && !on) offAt ??= sim.tick;
        if (offAt !== null) expect(on).toBe(false);
        expect(sim.state.men.filter((m) => m.hurt && m !== him)).toEqual([]);
      }
      const r = runMatch(risky(RED, 1, 2), BLUE, { seed });
      if (hurtAt === null) { expect(r.injuries).toEqual([]); continue; }
      seen++;
      expect(r.injuries).toMatchObject([{ id: 2, side: 'home' }]);
      // Within a quarter of a minute of play: the whistle comes as soon as the ball is in hand.
      if (offAt !== null) expect(offAt - hurtAt).toBeLessThan(20 * 20);
      const sub = r.events.find((e) => e.kind === 'substitution' && e.off === 2 && e.detail === 'hurt');
      expect(sub !== undefined).toBe(offAt !== null);
      expect(sim.snapshot().men[2]).toMatchObject({ hurt: true });
    }
    expect(seen).toBeGreaterThan(1);
  }, 60_000);

  it('is as likely as the sheet says for the minutes he plays', () => {
    let hurt = 0, due = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const r = runMatch(risky(RED, 0.3), risky(BLUE, 0.3), { seed });
      hurt += r.injuries.length;
      due += r.men.reduce((n, m) => n + 0.3 * Math.min(1, m.played / (HOOPS.match.quarters * HOOPS.clock.quarter)), 0);
      expect(runMatch(risky(RED, 0.3), risky(BLUE, 0.3), { seed }).score).toEqual(r.score);
    }
    // A man who is hurt plays no more, so `due` already counts what he missed: about 2 a match, and luck of about 11 over sixty.
    expect(Math.abs(hurt - due)).toBeLessThan(3.5 * Math.sqrt(due));
  }, 60_000);

  it('with the whole bench gone he plays on', () => {
    const sim = new HoopsSim(risky(RED, 1), BLUE, 4);
    for (const m of sim.state.men) if (m.side === 'home') m.hurtAt = 1;
    while (!sim.finished) sim.step();
    expect(sim.state.players.filter((p) => p.side === 'home').length).toBe(5);
    expect(sim.finished).toBe(true);
  }, 60_000);
});

describe('changes of plan at the breaks (§6.3)', () => {
  /** The plan and rotation each side is on in each quarter. */
  const byQuarter = (home: HoopsTeamSheet, seed: number, score?: (q: number) => number): string[] => {
    const sim = new HoopsSim(home, BLUE, seed);
    const out: string[] = [];
    while (!sim.finished) {
      const { clock, plan, rotation } = sim.state;
      out[clock.quarter - 1] ??= '';
      if (clock.running) out[clock.quarter - 1] = `${plan.home.offence} ${plan.home.defence} ${rotation.home}`;
      if (score) sim.state.score.home = sim.state.score.away - score(clock.quarter);
      sim.step();
    }
    return out.slice(0, HOOPS.match.quarters);
  };

  it('a sheet carries a plan for each break, and what it leaves out stays', () => {
    const sheet: HoopsTeamSheet = { ...RED, breaks: [{ defence: 'zone' }, null, { offence: 'gun', rotation: 'tight' }] };
    expect(byQuarter(sheet, 3)).toEqual(['balanced man standard', 'balanced zone standard', 'balanced zone standard', 'gun zone tight']);
  });

  it('behind by enough at a break, it goes to that plan instead', () => {
    const sheet: HoopsTeamSheet = { ...RED, breaks: [{ defence: 'zone' }, { defence: 'zone' }], behind: { by: 6, defence: 'press' } };
    expect(byQuarter(sheet, 3, (q) => (q === 2 ? 6 : 5))).toEqual(['balanced man standard', 'balanced zone standard', 'balanced press standard', 'balanced press standard']);
  });

  it('says so as play starts again, once, and only when the plan is a new one', () => {
    const turns = (behind: NonNullable<HoopsTeamSheet['behind']>): unknown[] => runMatch({ ...RED, behind }, BLUE, { seed: 9 }).events.flatMap((e) => (e.change ? [[e.kind, e.change]] : []));
    expect(turns({ by: -99, offence: 'perimeter', defence: 'press' })).toEqual([['quarter-start', { side: 'home', offence: 'perimeter', defence: 'press' }]]);
    expect(turns({ by: -99, offence: 'balanced' })).toEqual([]);
    expect(turns({ by: 99, offence: 'perimeter' })).toEqual([]);
  }, 60_000);

  it('changes to what it plays already leave the match as it was, and a replay is the same match', () => {
    const same: HoopsTeamSheet = { ...RED, breaks: [{ offence: 'balanced' }, { defence: 'man' }, { rotation: 'standard' }], behind: { by: 1, offence: 'balanced' } };
    expect(runMatch(same, BLUE, { seed: 9 })).toEqual(runMatch(RED, BLUE, { seed: 9 }));
    const moves: HoopsTeamSheet = { ...RED, breaks: [{ defence: 'press' }], behind: { by: 1, offence: 'perimeter' } };
    expect(runMatch(moves, BLUE, { seed: 9 })).toEqual(runMatch(moves, BLUE, { seed: 9 }));
  }, 60_000);
});
