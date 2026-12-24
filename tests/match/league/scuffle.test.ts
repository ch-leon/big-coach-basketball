import { describe, expect, it } from 'vitest';
import { sideSheet } from '../../../src/match/balance/measure';
import { SCUFFLE, autoScuffle, isScuffleRecord, scuffleChance, type ScuffleRecord } from '../../../src/match/league/scuffle';
import { LiveSim } from '../../../src/match/league/live';
import { runMatch } from '../../../src/match/league/match';
import { applyTuning } from '../../../src/match/league/tuning';
import { foldMomentum } from '../../../src/match/view/momentum';

const home = sideSheet('H', {rating:60});
const away = sideSheet('A', {rating:60});
const knobs = { 'scuffle.high':1, 'scuffle.bigHit':1, 'scuffle.ruck':1 };

describe('Automatic BIFF decisions (#329)', () => {
  it('automatic decisions repeat, take strength and legs into account and can draw', () => {
    const strong = {name:'Strong', key:'A', strength:90, energy:1};
    const tired = {name:'Tired', key:'B', strength:30, energy:.15};
    const outcomes = new Set<string>();
    let changes = 0;
    for (let seed=0; seed<100; seed++) {
      const winner = autoScuffle(seed, 30, strong, tired);
      outcomes.add(winner);
      expect(autoScuffle(seed,30,strong,tired)).toBe(winner);
      if (winner !== autoScuffle(seed,30,tired,strong)) changes++;
    }
    expect(outcomes).toEqual(new Set(['home','away','draw']));
    expect(changes).toBeGreaterThan(0);
    expect(scuffleChance('high',1,0,0)).toBeGreaterThan(scuffleChance('high',0,0,16));
  });

  it('rejects impossible recorded outcomes', () => {
    expect(isScuffleRecord({mode:'occasional',decision:{tick:1,winner:'away'}})).toBe(true);
    for (const decision of [null,{}, {tick:-1,winner:'draw'}, {tick:4,winner:'neither'}]) {
      expect(isScuffleRecord({mode:'occasional',decision})).toBe(false);
    }
  });
});

describe('the referee, the two bins and the original restart', () => {
  it.each(['home','away','draw'] as const)('records %s once and retains the penalty even if the offender wins', winner => {
    const undo = applyTuning(knobs);
    try {
      const log: ScuffleRecord = {mode:'occasional'};
      const sim = new LiveSim(home,away,54,{scuffles:log});
      while (!sim.finished && !sim.pendingScuffle) sim.step();
      const prompt = sim.pendingScuffle!;
      expect(prompt).toBeTruthy();
      expect(sim.binnedOf('home') + sim.binnedOf('away')).toBe(0);
      log.decision = {tick:prompt.tick,winner};
      const clock = sim.matchSeconds;
      sim.step();
      expect(sim.pendingScuffle).toBeNull();
      expect(sim.matchSeconds).toBeCloseTo(clock, 1);
      expect(sim.binnedOf('home')).toBe(1);
      expect(sim.binnedOf('away')).toBe(1);
      const events = [...sim.tickEvents];
      expect(events.filter(e => e.kind === 'sin-bin').map(e => e.player).sort()).toEqual([prompt.home.name,prompt.away.name].sort());
      expect(events.find(e => e.kind === 'penalty')?.side).toBe(prompt.offender);
      expect(events.find(e => e.kind === 'penalty-choice')?.side).not.toBe(prompt.offender);
      if (winner !== 'draw') expect(events.find(e => e.kind === 'scuffle-win')?.side).toBe(winner);
      else expect(events.find(e => e.kind === 'scuffle-win')).toBeUndefined();
      const played = runMatch(home,away,{seed:54,scuffles:log});
      expect(played.events.filter(e => e.kind === 'scuffle')).toHaveLength(1);
      expect(played.events.filter(e => e.kind === 'scuffle-win' || e.kind === 'scuffle-draw')).toHaveLength(1);
      expect(played.events.find(e => e.kind === 'scuffle-win')?.teamId).toBe(winner === 'draw' ? undefined : winner === 'home' ? 'H' : 'A');
      expect(runMatch(home,away,{seed:54,scuffles:structuredClone(log)})).toEqual(played);
    } finally { undo(); }
  }, 30_000);

  it('leaves all ordinary fingerprints untouched, including a declined opportunity', () => {
    const ordinary = runMatch(home,away,{seed:5});
    const undo = applyTuning({'scuffle.high':0,'scuffle.bigHit':0,'scuffle.ruck':0});
    try {
      expect(runMatch(home,away,{seed:5,scuffles:{mode:'occasional'}})).toEqual(ordinary);
    } finally { undo(); }
    expect(foldMomentum(0,'scuffle-win',true)).toBe(foldMomentum(0,'big-hit',true));
    expect(foldMomentum(0,'scuffle-win',false)).toBeLessThan(0);
    expect(foldMomentum(0,'scuffle-draw',true)).toBe(0);
  });
});

describe('the launch demo\'s semi (#1321)', () => {
  it('finds one real opening after the match settles, then plays by the ordinary verdict', () => {
    let found = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const log: ScuffleRecord = {mode:'certain'};
      const sim = new LiveSim(home,away,seed,{scuffles:log});
      let half = 1;
      while (!sim.finished && !sim.pendingScuffle) { sim.step(); if (sim.tickEvents.some(e => e.kind === 'half-time')) half = 2; }
      const prompt = sim.pendingScuffle;
      if (!prompt) continue;
      found++;
      expect(sim.matchSeconds).toBeGreaterThanOrEqual(SCUFFLE.settle);
      if (prompt.cause === 'ruck') expect(half).toBe(2);
      const played = runMatch(home,away,{seed,scuffles:{mode:'certain'}});
      expect(played.events.filter(e => e.kind === 'scuffle')).toHaveLength(1);
      expect(runMatch(home,away,{seed,scuffles:{mode:'certain'}})).toEqual(played);
    }
    expect(found).toBe(4);
    expect(isScuffleRecord({mode:'certain'})).toBe(true);
  }, 30_000);
});
