import { describe, expect, it } from 'vitest';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning, type Overrides } from '../../../src/match/league/tuning';
import { labSheet, DEFAULT_HOME, DEFAULT_AWAY } from '../../../src/match/lab/sheets';
import { playerPicture } from '../../../src/match/view/playerPicture';
import { REACT_SNAP_TICKS, type SimEvent } from '../../../src/match/core/snapshot';

describe('moment presentation facts', () => {
  it('reports actual kicks, successful high takes and the scored try, without render reads affecting play', () => {
    const home = labSheet(DEFAULT_HOME); const away = labSheet(DEFAULT_AWAY);
    const opts = { length: { halves: 2 as const, halfMinutes: 7 } };
    const sim = new LiveSim(home, away, 2, opts); const control = new LiveSim(home, away, 2, opts);
    const found = new Set<string>();
    const restarts = new Map<number, number>();
    // Seed 2 under current rules (engine revision 27) has every kind below. Seed 1 now hits a penalty punt struck while the ball is still held, which this check does not cover.
    while (!sim.finished) {
      sim.step(); control.step();
      const s = sim.snapshot(); sim.snapshot();
      expect(s).toEqual(control.snapshot());
      for (const p of s.players) {
        const picture = playerPicture(p, p, s.tick, s.ball.holder, 1);
        if (p.kick) {
          found.add(p.kick.kind);
          const k = p.kick;
          if (s.phase?.kind === 'restart') {
            expect(k.restartDir).toBeDefined();
            restarts.set(k.strikeTick, k.restartDir!);
          }
          expect(k.restartDir).toBe(restarts.get(k.strikeTick));
          if (s.tick === k.strikeTick && k.restartDir) {
            expect(Math.sign(s.ball.flight!.to.x - s.ball.flight!.from.x)).toBe(k.restartDir);
          }
          if (s.tick === p.kick.strikeTick) {
            expect(s.ball.holder).toBeNull(); expect(picture.frame).toBe(3);
          }
        }
        if (p.aerialCatchTick === s.tick) {
          found.add('high'); expect(s.ball.holder).toMatchObject({ side: p.side, slot: p.slot });
          expect(picture.action).toBe('airCatch');
        }
        if (p.tryTick !== undefined) {
          found.add('try'); expect(s.ball.holder).toMatchObject({ side: p.side, slot: p.slot });
          expect(s.players.filter(q => q.tryTick !== undefined)).toHaveLength(1);
          expect(s.players.filter(q => q.celebrationTick !== undefined).every(q => q.side === p.side)).toBe(true);
          if (s.tick === p.tryTick + 10) { expect(p.pose).toBe('celebrate'); expect(picture.action).toBe('tryRise'); found.add('rise'); }
        }
      }
    }
    expect(restarts.size).toBeGreaterThan(0);
    expect(found).toEqual(new Set(['punt', 'high', 'grubber', 'try', 'rise', 'drop']));
    const facts = (seed: number): Set<string> => {
      const match = new LiveSim(home, away, seed, opts);
      const got = new Set<string>();
      while (!match.finished) {
        match.step();
        const s = match.snapshot();
        for (const p of s.players) {
          if (p.kick) got.add(p.kick.kind);
          if (p.aerialCatchTick === s.tick) got.add('high');
          if (p.tryTick !== undefined) {
            got.add('try');
            if (s.tick === p.tryTick + 10 && p.pose === 'celebrate') got.add('rise');
          }
        }
      }
      return got;
    };
    // Keep the earlier matches under the rules that produced their kicks and scoring reactions.
    const historical: { seed: number; overrides: Overrides }[] = [
      { seed: 1, overrides: {} },
      { seed: 3, overrides: { 'shapes.openSide.on': 0 } },
      { seed: 1, overrides: { 'shapes.openSide.on': 0, 'live.dummyChance': 0 } },
    ];
    for (const { seed, overrides } of historical) {
      // Rev 41 bigger tank and second wind: put the old gas back too.
      const restore = applyTuning({ 'scrum.on': 0, 'live.holdGoalLine': 0, 'live.shortLineBust': 0, 'gas.tankBase': 0.5, 'gas.breakRefill': 0, ...overrides });
      try { expect(facts(seed)).toEqual(found); } finally { restore(); }
    }
  }, 60_000);
  it('stamps the man behind an error, a missed goal or a sin bin, on the tick the sim says so (#667)', () => {
    const home = labSheet(DEFAULT_HOME); const away = labSheet(DEFAULT_AWAY);
    const found = new Set<string>();
    const kindOf = (e: SimEvent): 'error' | 'miss' | 'bin' | null => ['error', 'drop', 'strip'].includes(e.kind) ? 'error'
      : e.kind === 'sin-bin' ? 'bin' : ['conversion', 'penalty-goal', 'field-goal'].includes(e.kind) && e.detail === 'missed' ? 'miss' : null;
    // Matches until each kind has turned up: a sin bin is rare enough that one match need not have one.
    // To seed 200: since the weighted receiver (#649) and the scrum exit pass (revision 27) the first sin bin from seed 11 is later.
    for (let seed = 11; seed < 201 && found.size < 3; seed++) {
      const sim = new LiveSim(home, away, seed);
      for (let i = 0; i < 9000 && !sim.finished; i++) {
        sim.step();
        const s = sim.snapshot();
        for (const e of s.events) {
          const kind = kindOf(e);
          if (!kind) continue;
          // A strip is told about the tackler; the reaction is the stripped carrier's, on the other side.
          const who = e.kind === 'strip' ? s.players.find(p => p.reactTick === s.tick && p.side !== e.side) : e;
          const p = s.players.find(q => q.side === who!.side && q.slot === who!.slot)!;
          expect(p).toMatchObject({ reactTick: s.tick, react: kind });
          found.add(kind);
        }
        // Reported for a short while only.
        for (const p of s.players) if (p.reactTick !== undefined) expect(s.tick - p.reactTick).toBeLessThan(REACT_SNAP_TICKS);
      }
    }
    expect(found).toEqual(new Set(['error', 'miss', 'bin']));
  }, 30_000);
});
